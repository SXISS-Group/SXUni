use crate::{db::AppDatabase, providers::TSUAB_CANCELLATION};
use chrono::{Duration, Local, NaiveDate, NaiveTime, TimeZone};
use std::collections::{BTreeMap, BTreeSet};
use windows::{
    core::HSTRING,
    Data::Xml::Dom::XmlDocument,
    Foundation::DateTime,
    UI::Notifications::{NotificationSetting, ScheduledToastNotification, ToastNotificationManager},
    Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
};

const PREFIX: &str = "sxuni-";
const APP_ID: &str = "com.sxgroup.sxuni";

fn reconcile(id: &str, mut reminders: BTreeMap<String, (i64, String)>) -> windows::core::Result<bool> {
    // Called on a blocking worker so the WebView's STA is untouched.
    unsafe { RoInitialize(RO_INIT_MULTITHREADED)? };
    struct Apartment;
    impl Drop for Apartment { fn drop(&mut self) { unsafe { RoUninitialize() } } }
    let _apartment = Apartment;
    let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(id))?;
    let scheduled = notifier.GetScheduledToastNotifications()?;
    let enabled = notifier.Setting()? == NotificationSetting::Enabled;
    if reminders.len() > 128 {
        let mut times: Vec<_> = reminders.iter().map(|(tag, (at, _))| (*at, tag.clone())).collect();
        times.sort_unstable();
        for (_, tag) in times.into_iter().skip(128) { reminders.remove(&tag); }
    }
    let mut retained = BTreeSet::new();
    for existing in scheduled {
        let tag = existing.Tag()?.to_string();
        if !tag.starts_with(PREFIX) { continue; }
        if enabled && reminders.contains_key(&tag) && retained.insert(tag) { continue; }
        notifier.RemoveFromSchedule(&existing)?;
    }
    if !enabled { return Ok(false); }
    let mut reminders: Vec<_> = reminders.into_iter().collect();
    reminders.sort_by_key(|(_, (at, _))| *at);
    for (tag, (at, title)) in reminders {
        if retained.contains(&tag) { continue; }
        let xml = XmlDocument::new()?;
        xml.LoadXml(&HSTRING::from("<toast><visual><binding template=\"ToastGeneric\"><text>SXUni</text><text/></binding></visual></toast>"))?;
        xml.GetElementsByTagName(&HSTRING::from("text"))?.Item(1)?.SetInnerText(&HSTRING::from(title))?;
        let time = DateTime { UniversalTime: (at + 11_644_473_600) * 10_000_000 };
        let notification = ScheduledToastNotification::CreateScheduledToastNotification(&xml, time)?;
        notification.SetTag(&HSTRING::from(tag))?;
        notifier.AddToSchedule(&notification)?;
    }
    Ok(true)
}

fn reminders(db: &AppDatabase) -> rusqlite::Result<BTreeMap<String, (i64, String)>> {
    let mut result = BTreeMap::new();
    let Some(profile) = db.get_profile()? else { return Ok(result) };
    let now = Local::now();
    let quiet_start = profile.quiet_hours_start.as_deref().and_then(|value| NaiveTime::parse_from_str(value, "%H:%M").ok());
    let quiet_end = profile.quiet_hours_end.as_deref().and_then(|value| NaiveTime::parse_from_str(value, "%H:%M").ok());
    let mut add = |when: chrono::NaiveDateTime, title: String| {
        let Some(at) = Local.from_local_datetime(&when).earliest() else { return };
        if at <= now || at > now + Duration::days(7) { return; }
        if let (Some(start), Some(end)) = (quiet_start, quiet_end) {
            let time = when.time();
            if (start < end && (start..end).contains(&time)) || (start > end && (time >= start || time < end)) { return; }
        }
        use std::hash::{Hash, Hasher};
        let mut hash = std::collections::hash_map::DefaultHasher::new();
        (at.timestamp(), &title).hash(&mut hash);
        result.insert(format!("{PREFIX}{:010x}", hash.finish() & 0xFF_FFFF_FFFF), (at.timestamp(), title));
    };
    let mut latest_by_day = BTreeMap::new();
    let mut slots = BTreeSet::new();
    for lesson in db.get_lessons()? {
        if lesson.group_name != profile.group_name || lesson.diff_details.as_deref() == Some(TSUAB_CANCELLATION) { continue; }
        let (Ok(day), Ok(start), Ok(end)) = (NaiveDate::parse_from_str(&lesson.date, "%Y-%m-%d"),
            NaiveTime::parse_from_str(&lesson.start_time, "%H:%M"), NaiveTime::parse_from_str(&lesson.end_time, "%H:%M")) else { continue };
        if !slots.insert((day, start, end)) { continue; }
        if profile.notify_before_start {
            add(day.and_time(start) - Duration::minutes(i64::from(profile.notify_start_mins)), format!("Скоро начало пары · {}", lesson.subject));
        }
        if profile.notify_before_end {
            add(day.and_time(end) - Duration::minutes(i64::from(profile.notify_end_mins)), format!("Скоро конец пары · {}", lesson.subject));
        }
        let latest = latest_by_day.entry(day).or_insert(end);
        if profile.notify_windows && start.signed_duration_since(*latest).num_minutes() >= 45 {
            add(day.and_time(*latest), format!("Окно до {}", lesson.start_time));
        }
        *latest = (*latest).max(end);
    }
    for note in db.list_notes()? {
        if let Some(day) = note.deadline.as_deref().and_then(|value| NaiveDate::parse_from_str(value, "%Y-%m-%d").ok()) {
            if let Some(at) = day.and_hms_opt(9, 0, 0) { add(at, "Сегодня дедлайн · открой блокнот SXUni".into()); }
        }
    }
    Ok(result)
}

pub fn update(id: &str, db: &AppDatabase) -> Result<bool, String> {
    static UPDATE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = UPDATE.lock().map_err(|error| error.to_string())?;
    reconcile(id, reminders(db).map_err(|error| error.to_string())?).map_err(|error| error.to_string())
}

pub fn clear() -> windows::core::Result<bool> { reconcile(APP_ID, BTreeMap::new()) }
