use crate::models::CalendarEventItem;
use chrono::{DateTime, Duration, Local, NaiveDate, NaiveDateTime, TimeZone, Utc};
use reqwest::Client;
use std::time::Duration as StdDuration;

fn unfold_ics_lines(raw: &str) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    for line in raw.replace("\r\n", "\n").lines() {
        if (line.starts_with(' ') || line.starts_with('\t')) && !lines.is_empty() {
            if let Some(last) = lines.last_mut() {
                last.push_str(&line[1..]);
            }
        } else {
            lines.push(line.to_string());
        }
    }
    lines
}

fn unescape_ics_text(val: &str) -> String {
    val.replace("\\n", " ")
        .replace("\\N", " ")
        .replace("\\,", ",")
        .replace("\\;", ";")
        .replace("\\\\", "\\")
        .trim()
        .to_string()
}

fn parse_ics_datetime(raw: &str) -> Option<(NaiveDate, String, bool)> {
    let clean = raw.trim();
    if clean.len() == 8 && clean.chars().all(|c| c.is_ascii_digit()) {
        let d = NaiveDate::parse_from_str(clean, "%Y%m%d").ok()?;
        return Some((d, d.format("%Y-%m-%d").to_string(), true));
    }

    if let Some(utc_str) = clean.strip_suffix('Z') {
        if let Ok(ndt) = NaiveDateTime::parse_from_str(utc_str, "%Y%m%dT%H%M%S") {
            let utc_dt = Utc.from_utc_datetime(&ndt);
            let local_dt = utc_dt.with_timezone(&Local);
            return Some((
                local_dt.date_naive(),
                local_dt.format("%Y-%m-%d %H:%M").to_string(),
                false,
            ));
        }
    }

    if let Ok(ndt) = NaiveDateTime::parse_from_str(clean, "%Y%m%dT%H%M%S") {
        return Some((
            ndt.date(),
            ndt.format("%Y-%m-%d %H:%M").to_string(),
            false,
        ));
    }

    if clean.len() >= 8 {
        if let Ok(d) = NaiveDate::parse_from_str(clean.get(..8)?, "%Y%m%d") {
            return Some((d, d.format("%Y-%m-%d").to_string(), true));
        }
    }

    None
}

pub fn parse_ics_around_month(raw: &str, cal_name: &str) -> Vec<CalendarEventItem> {
    let today = Local::now().date_naive();
    let mut events = parse_ics(raw, cal_name, Some((today - Duration::days(31), today + Duration::days(31))));
    events.truncate(120);
    events
}

#[derive(Default)]
struct Event {
    uid: String,
    recurrence_id: Option<String>,
    sequence: u32,
    title: String,
    start: String,
    end: String,
    location: String,
    recurrence: Vec<String>,
    cancelled: bool,
}

pub(crate) fn parse_ics(raw: &str, cal_name: &str, bounds: Option<(NaiveDate, NaiveDate)>) -> Vec<CalendarEventItem> {
    let mut events = Vec::new();
    let mut current = None;
    let mut nested = 0usize;
    for line in unfold_ics_lines(raw) {
        let line = line.trim();
        if line == "BEGIN:VEVENT" {
            current = Some(Event::default());
            nested = 0;
            continue;
        }
        let Some(event) = current.as_mut() else { continue };
        if line.starts_with("BEGIN:") {
            nested += 1;
            continue;
        }
        if line.starts_with("END:") && nested > 0 {
            nested -= 1;
            continue;
        }
        if nested > 0 {
            continue;
        }
        if line == "END:VEVENT" {
            events.push(current.take().expect("event is open"));
            continue;
        }
        let Some((head, value)) = line.split_once(':') else { continue };
        let (key, params) = head.split_once(';').map_or((head, ""), |(key, _)| (key, &head[key.len()..]));
        match key.to_ascii_uppercase().as_str() {
            "UID" => event.uid = value.to_owned(),
            "SEQUENCE" => event.sequence = value.trim().parse().unwrap_or_default(),
            "RECURRENCE-ID" => {
                let mut exdate = String::from("EXDATE");
                for param in params.split(';').filter(|p| !p.is_empty() && !p.to_ascii_uppercase().starts_with("RANGE=")) {
                    exdate.push(';');
                    exdate.push_str(param);
                }
                event.recurrence_id = Some(format!("{exdate}:{value}"));
            }
            "SUMMARY" => event.title = unescape_ics_text(value),
            "DTSTART" => event.start = format!("DTSTART{params}:{value}"),
            "DTEND" => event.end = format!("DTSTART{params}:{value}"),
            "RRULE" | "RDATE" | "EXDATE" => event.recurrence.push(line.to_owned()),
            "STATUS" => event.cancelled = value.trim().eq_ignore_ascii_case("CANCELLED"),
            "LOCATION" => event.location = unescape_ics_text(value),
            _ => {}
        }
    }

    let mut revisions = std::collections::HashMap::new();
    for (index, event) in events.iter().enumerate() {
        if event.uid.is_empty() {
            continue;
        }
        let key = (event.uid.as_str(), event.recurrence_id.as_deref());
        if revisions.get(&key).is_none_or(|&old: &usize| events[old].sequence <= event.sequence) {
            revisions.insert(key, index);
        }
    }
    let mut exclusions = std::collections::HashMap::<&str, Vec<String>>::new();
    for (&(uid, exception), &index) in &revisions {
        if let Some(exception) = exception {
            if events[index].cancelled || !events[index].start.is_empty() {
                exclusions.entry(uid).or_default().push(exception.to_owned());
            }
        }
    }
    let zones = inline_zones(raw);
    let mut resolved = std::collections::HashMap::new();
    let mut out = Vec::new();
    for (index, event) in events.iter().enumerate() {
        let key = (event.uid.as_str(), event.recurrence_id.as_deref());
        if event.cancelled || event.start.is_empty() ||
            revisions.get(&key).is_some_and(|&latest| latest != index) {
            continue;
        }
        let master = revisions.get(&(event.uid.as_str(), None)).map(|&idx| &events[idx]);
        let title = if event.title.is_empty() { master.map_or("", |master| master.title.as_str()) } else { &event.title };
        if title.is_empty() {
            continue;
        }
        let mut rules = event.recurrence.clone();
        if event.recurrence_id.is_none() {
            rules.extend(exclusions.remove(event.uid.as_str()).unwrap_or_default());
        }
        let custom = tzid(&event.start).filter(|id| zones.iter().any(|zone| zone.tzid.as_str() == *id))
            .and_then(|id| resolved.entry(id).or_insert_with(|| mailrs_ical::vtimezone::resolve(id, &zones)).as_ref());
        for (start, end, all_day) in event_occurrences(&event.start, &event.end, &rules, bounds, custom) {
            out.push(CalendarEventItem {
                title: title.to_owned(), start, end, all_day,
                location: event.location.clone(), calendar_name: cal_name.to_owned(),
            });
        }
    }
    out.sort_by(|a, b| a.start.cmp(&b.start));
    out
}

fn tzid(line: &str) -> Option<&str> {
    line.split_once(':')?.0.split(';').skip(1).find_map(|param| {
        let (key, value) = param.split_once('=')?;
        key.eq_ignore_ascii_case("TZID").then(|| value.trim_matches('"'))
    })
}

fn inline_zones(raw: &str) -> Vec<mailrs_ical::VTimezone> {
    if !raw.contains("BEGIN:VTIMEZONE") {
        return Vec::new();
    }
    let Ok(calendar) = mailrs_ical::parse::parse_calendar(raw) else { return Vec::new() };
    calendar.children.into_iter().filter(|component| component.name == "VTIMEZONE")
        .filter_map(|component| {
            let tzid = component.properties.into_iter().find(|prop| prop.name == "TZID")?.value;
            Some(mailrs_ical::VTimezone { tzid: tzid.into(), raw_subs: component.children })
        }).collect()
}

fn wall_clock_line(line: &str) -> String {
    let Some((head, value)) = line.split_once(':') else { return line.to_owned() };
    let head = head.split(';').filter(|param| !param.to_ascii_uppercase().starts_with("TZID="))
        .collect::<Vec<_>>().join(";");
    let value = value.split(',').map(|value| {
        if value.len() == 15 { format!("{value}Z") } else { value.to_owned() }
    }).collect::<Vec<_>>().join(",");
    format!("{head}:{value}")
}

fn event_occurrences(
    start: &str,
    end: &str,
    recurrence: &[String],
    bounds: Option<(NaiveDate, NaiveDate)>,
    custom: Option<&mailrs_ical::vtimezone::ResolvedTz>,
) -> Vec<(String, String, bool)> {
    let value = |line: &str| line.split_once(':').map(|(_, raw)| raw.trim().to_owned());
    let Some(raw_start) = value(start) else { return Vec::new() };
    let all_day = raw_start.len() == 8;
    let zoned = start.contains(";TZID=");
    let inside = |date| bounds.is_none_or(|(min, max)| date >= min && date <= max);

    if recurrence.is_empty() && !zoned && !end.contains(";TZID=") {
        let Some((date, start, all_day)) = parse_ics_datetime(&raw_start) else { return Vec::new() };
        return if inside(date) {
            let end = value(end).and_then(|raw| parse_ics_datetime(&raw))
                .map_or_else(|| start.clone(), |(_, formatted, _)| formatted);
            vec![(start, end, all_day)]
        } else {
            Vec::new()
        };
    }

    let mut lines = std::iter::once(start).chain(recurrence.iter().map(String::as_str))
        .map(|line| if custom.is_some() && tzid(line).is_some() { wall_clock_line(line) } else { line.to_owned() })
        .collect::<Vec<_>>().join("\n");
    let end_line = if custom.is_some() && tzid(end).is_some() { wall_clock_line(end) } else { end.to_owned() };
    if recurrence.is_empty() {
        lines.push_str("\nRRULE:FREQ=DAILY;COUNT=1");
    }
    let Ok(mut set) = lines.parse::<rrule::RRuleSet>() else { return Vec::new() };
    let original = *set.get_dt_start();
    let duration = format!("{end_line}\nRRULE:FREQ=DAILY;COUNT=1").parse::<rrule::RRuleSet>().ok()
        .map_or(Duration::zero(), |end_set| *end_set.get_dt_start() - original);
    let timezone = original.timezone();
    if let Some((min, max)) = bounds {
        let boundary = |date: NaiveDate| timezone.from_local_datetime(&date.and_hms_opt(0, 0, 0)?).earliest();
        if let Some(lower) = min.pred_opt().and_then(boundary) {
            set = set.after(lower);
        }
        if let Some(upper) = max.succ_opt().and_then(boundary).and_then(|date| date.checked_add_signed(Duration::days(1))) {
            set = set.before(upper);
        }
    }
    let starts = if recurrence.is_empty() { vec![original] } else { set.all(512).dates };
    let format_date = |date: DateTime<rrule::Tz>| {
        if all_day {
            Some((date.date_naive(), date.format("%Y-%m-%d").to_string()))
        } else {
            let local = (if let Some(zone) = custom {
                let wall = date.naive_utc();
                let offset = mailrs_ical::vtimezone::local_to_utc_offset_seconds(zone, wall)?;
                (wall - Duration::seconds(i64::from(offset))).and_utc()
            } else { date.with_timezone(&Utc) }).with_timezone(&Local);
            Some((local.date_naive(), local.format("%Y-%m-%d %H:%M").to_string()))
        }
    };
    starts.into_iter().filter_map(|start| {
        let (date, start_text) = format_date(start)?;
        let end = start.checked_add_signed(duration)?;
        let (_, end_text) = format_date(end)?;
        inside(date).then_some((start_text, end_text, all_day))
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn moves_and_cancels_individual_recurrence_instances() {
        let calendar = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:class\nSUMMARY:Class\nDTSTART:20260301T090000Z\nDTEND:20260301T100000Z\nRRULE:FREQ=DAILY;COUNT=3\nEND:VEVENT\nBEGIN:VEVENT\nUID:class\nRECURRENCE-ID:20260302T090000Z\nDTSTART:20260302T120000Z\nDTEND:20260302T130000Z\nEND:VEVENT\nBEGIN:VEVENT\nUID:class\nRECURRENCE-ID:20260303T090000Z\nSTATUS:CANCELLED\nEND:VEVENT\nEND:VCALENDAR";
        let events = parse_ics(calendar, "test", None);
        assert_eq!(events.iter().map(|event| event.start.as_str()).collect::<Vec<_>>(), [
            parse_ics_datetime("20260301T090000Z").unwrap().1,
            parse_ics_datetime("20260302T120000Z").unwrap().1,
        ]);
        assert_eq!(events[1].title, "Class");
    }

    #[test]
    fn resolves_inline_vtimezone_for_recurring_events() {
        let calendar = "BEGIN:VCALENDAR\nBEGIN:VTIMEZONE\nTZID:Custom/School\nBEGIN:STANDARD\nDTSTART:20000101T000000\nTZOFFSETFROM:+0530\nTZOFFSETTO:+0530\nEND:STANDARD\nEND:VTIMEZONE\nBEGIN:VEVENT\nUID:class\nSUMMARY:Class\nDTSTART;TZID=Custom/School:20260301T090000\nDTEND;TZID=Custom/School:20260301T100000\nRRULE:FREQ=DAILY;COUNT=2\nEND:VEVENT\nEND:VCALENDAR";
        let events = parse_ics(calendar, "test", None);
        assert_eq!(events.len(), 2);
        assert_eq!(events[0].start, parse_ics_datetime("20260301T033000Z").unwrap().1);
        assert_eq!(events[1].end, parse_ics_datetime("20260302T043000Z").unwrap().1);
    }

    #[test]
    fn expands_zoned_recurrence_with_exception() {
        let start = "DTSTART;TZID=America/New_York:20260301T090000";
        let end = "DTSTART;TZID=America/New_York:20260301T103000";
        let rule = vec!["RRULE:FREQ=WEEKLY;COUNT=3".into(),
            "EXDATE;TZID=America/New_York:20260308T090000".into()];
        let dates = event_occurrences(start, end, &rule, None, None);
        let local = |raw: &str| parse_ics_datetime(raw).unwrap().1;
        assert_eq!(dates, vec![
            (local("20260301T140000Z"), local("20260301T153000Z"), false),
            (local("20260315T130000Z"), local("20260315T143000Z"), false),
        ]);
    }
}

pub async fn fetch_and_parse_ics(url: &str) -> Result<Vec<CalendarEventItem>, String> {
    let clean = url.trim();
    if clean.is_empty() {
        return Ok(Vec::new());
    }
    let normalized = if let Some(rest) = clean.strip_prefix("webcal://") {
        format!("https://{}", rest)
    } else {
        clean.to_string()
    };

    let client = Client::builder()
        .timeout(StdDuration::from_secs(12))
        .connect_timeout(StdDuration::from_secs(6))
        .user_agent("SXUni/3.1 (SX-Group)")
        .build()
        .unwrap_or_default();

    let mut resp = client
        .get(&normalized)
        .send()
        .await
        .map_err(|e| format!("Не удалось загрузить календарь ICS: {}", e.without_url()))?;

    if !resp.status().is_success() {
        return Err(format!("Сервер календаря вернул HTTP {}", resp.status().as_u16()));
    }

    const MAX_CALENDAR_BYTES: usize = 8 * 1024 * 1024;
    let mut body = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|e| e.without_url().to_string())? {
        if chunk.len() > MAX_CALENDAR_BYTES.saturating_sub(body.len()) {
            return Err("Календарь ICS превышает 8 МиБ".into());
        }
        body.extend_from_slice(&chunk);
    }
    let text = String::from_utf8_lossy(&body);
    Ok(parse_ics_around_month(&text, "ICS Календарь"))
}