use super::{imported_lesson, normalize_group_name};
use crate::models::{Lesson, UniGroupItem, UserProfile};
use chrono::{Datelike, Duration, Local, NaiveDate};
use reqwest::Client;
use serde_json::Value;

const SITE: &str = "https://ruz.spbstu.ru";

pub async fn groups(client: &Client, query: &str) -> Vec<UniGroupItem> {
    let query = normalize_group_name(query);
    if query.is_empty() { return Vec::new(); }
    let Ok(response) = client.get(format!("{SITE}/api/v1/ruz/search/groups"))
        .query(&[("q", &query)]).send().await.and_then(reqwest::Response::error_for_status) else {
        return Vec::new();
    };
    let Ok(data) = response.json::<Value>().await else { return Vec::new(); };
    let mut groups: Vec<_> = data["groups"].as_array().into_iter().flatten().filter_map(|row| {
        let id = row["id"].as_u64()?;
        let name = row["name"].as_str()?.to_owned();
        Some(UniGroupItem {
            id: id.to_string(),
            name,
            url: format!("{SITE}/scheduler/{id}"),
            faculty: row["faculty"]["name"].as_str().unwrap_or_default().to_owned(),
        })
    }).take(60).collect();
    groups.sort_by_key(|group| normalize_group_name(&group.name) != query);
    groups
}

pub async fn schedule(client: &Client, profile: &UserProfile) -> (Vec<Lesson>, bool, String, Vec<String>) {
    let id = if let Some(id) = profile.uni_endpoint.trim().trim_end_matches('/')
        .strip_prefix(&format!("{SITE}/scheduler/")).and_then(|value| value.parse::<u64>().ok())
    {
        id
    } else {
        let query = normalize_group_name(&profile.group_name);
        let matches = groups(client, &query).await;
        let mut exact = matches.iter().filter(|group| normalize_group_name(&group.name) == query);
        match exact.next().filter(|_| exact.next().is_none()).and_then(|group| group.id.parse().ok()) {
            Some(id) => id,
            None => return (Vec::new(), true, "Выбери группу СПбПУ из результатов поиска".into(), Vec::new()),
        }
    };
    let today = Local::now().date_naive();
    let monday = today - Duration::days(i64::from(today.weekday().num_days_from_monday()));
    let mut weeks = tokio::task::JoinSet::new();
    for offset in -1..=4 {
        let date = monday + Duration::weeks(offset);
        let client = client.clone();
        let group = profile.group_name.clone();
        weeks.spawn(async move {
            let response = client.get(format!("{SITE}/api/v1/ruz/scheduler/{id}"))
                .query(&[("date", date.to_string())]).send().await.ok()?.error_for_status().ok()?;
            parse_week(&response.json::<Value>().await.ok()?, &group, date)
        });
    }
    let mut lessons = Vec::new();
    let mut covered = Vec::new();
    let mut count = 0;
    while let Some(result) = weeks.join_next().await {
        if let Ok(Some(mut week)) = result {
            count += 1;
            lessons.append(&mut week.0);
            covered.append(&mut week.1);
        }
    }
    lessons.sort_by(|first, second| first.id.cmp(&second.id));
    lessons.dedup_by(|first, second| first.id == second.id);
    (lessons, count == 0, format!("СПбПУ · Загружено недель: {count} из 6"), covered)
}

fn parse_week(data: &Value, group: &str, monday: NaiveDate) -> Option<(Vec<Lesson>, Vec<String>)> {
    if data["week"]["date_start"].as_str()? != monday.format("%Y.%m.%d").to_string() {
        return None;
    }
    let odd = data["week"]["is_odd"].as_bool()?;
    let days = data["days"].as_array()?;
    let mut lessons = Vec::new();
    let mut covered = Vec::new();
    for day in days {
        let date = day["date"].as_str()?;
        let day_date = NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?;
        if day_date < monday || day_date >= monday + Duration::days(7) { return None; }
        let mut valid = true;
        for row in day["lessons"].as_array()? {
            let lesson = row["subject"].as_str().zip(row["time_start"].as_str()).zip(row["time_end"].as_str())
                .and_then(|((subject, start), end)| imported_lesson(date, start, end, subject, group, Local::now().timestamp()));
            let Some(mut lesson) = lesson else { valid = false; continue; };
            lesson.id = format!("spbstu:{}", lesson.id);
            lesson.week_parity = if odd { "odd" } else { "even" }.into();
            lesson.lesson_type = row["typeObj"]["name"].as_str().unwrap_or("Занятие").to_owned();
            lesson.teacher = joined_names(&row["teachers"], |teacher| teacher["full_name"].as_str());
            lesson.classroom = joined_names(&row["auditories"], |room| room["name"].as_str());
            lesson.building = joined_names(&row["auditories"], |room| room["building"]["name"].as_str());
            lessons.push(lesson);
        }
        if valid { covered.push(date.to_owned()); }
    }
    Some((lessons, covered))
}

fn joined_names(values: &Value, name: impl Fn(&Value) -> Option<&str>) -> String {
    values.as_array().into_iter().flatten().filter_map(name).collect::<Vec<_>>().join(", ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn rejects_wrong_week_and_preserves_partial_day_coverage() {
        let monday = NaiveDate::from_ymd_opt(2026, 11, 30).unwrap();
        let week = json!({
            "week": {"date_start":"2026.11.30","is_odd":false},
            "days": [
                {"date":"2026-11-30","lessons":[{"subject":"Test","time_start":"10:00","time_end":"11:40"}]},
                {"date":"2026-12-01","lessons":[{}]},
                {"date":"2026-12-02","lessons":[]}
            ]
        });
        let (lessons, covered) = parse_week(&week, "Group", monday).unwrap();
        assert_eq!(lessons.len(), 1);
        assert_eq!(covered, ["2026-11-30", "2026-12-02"]);
        assert!(parse_week(&week, "Group", monday + Duration::weeks(1)).is_none());
    }
}
