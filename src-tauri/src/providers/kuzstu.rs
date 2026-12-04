use super::{imported_lesson, normalize_group_name};
use crate::models::{Lesson, UniGroupItem, UserProfile};
use chrono::{Local, NaiveDate};
use reqwest::Client;
use serde::Deserialize;
use std::collections::{BTreeSet, HashSet};

const API: &str = "https://portal.kuzstu.ru/api";
const CLASS_TIMES: [(&str, &str); 7] = [
    ("09:00", "10:35"), ("10:50", "12:25"), ("13:20", "14:55"), ("15:10", "16:45"),
    ("17:00", "18:35"), ("18:45", "20:20"), ("20:25", "22:00"),
];

#[derive(Deserialize)]
struct Group { dept_id: String, name: String }

#[derive(Deserialize)]
struct Row {
    id: String,
    education_group_id: String,
    date_lesson: String,
    lesson_number: String,
    subject: String,
    #[serde(default)] subgroup: String,
    #[serde(default)] teacher_name: String,
    #[serde(default)] place: String,
    #[serde(rename = "type")] kind: String,
}

pub async fn groups(client: &Client, query: &str) -> Vec<UniGroupItem> {
    let query = query.trim();
    if query.chars().count() < 2 { return Vec::new(); }
    let Ok(response) = client.get(format!("{API}/group")).query(&[("group", query)])
        .send().await.and_then(reqwest::Response::error_for_status) else { return Vec::new() };
    let Ok(rows) = response.json::<Vec<Group>>().await else { return Vec::new() };
    rows.into_iter().filter(|row| row.dept_id.parse::<u64>().is_ok()).take(60).map(|row| UniGroupItem {
        url: format!("{API}/student_schedule?group_id={}", row.dept_id),
        id: row.dept_id, name: row.name, faculty: "КузГТУ".into(),
    }).collect()
}

pub async fn schedule(client: &Client, profile: &UserProfile) -> (Vec<Lesson>, bool, String, Vec<String>) {
    let fallback = |message: &str| (Vec::new(), true, message.to_owned(), Vec::new());
    let id = match profile.uni_endpoint.trim().strip_prefix(&format!("{API}/student_schedule?group_id="))
        .and_then(|value| value.parse::<u64>().ok()) {
        Some(id) => id.to_string(),
        None => {
            let query = normalize_group_name(&profile.group_name);
            let mut matching = groups(client, &profile.group_name).await.into_iter()
                .filter(|item| normalize_group_name(&item.name) == query);
            let Some(group) = matching.next().filter(|_| matching.next().is_none()) else {
                return fallback("КузГТУ · Выбери группу из результатов поиска");
            };
            group.id
        }
    };
    let Ok(response) = client.get(format!("{API}/student_schedule")).query(&[("group_id", &id)])
        .send().await.and_then(reqwest::Response::error_for_status) else {
        return fallback("КузГТУ · Источник расписания недоступен");
    };
    let Ok(rows) = response.json::<Vec<serde_json::Value>>().await else { return fallback("КузГТУ · Ответ не распознан") };
    let (lessons, days, rejected) = parse(rows, &id, &profile.group_name);
    if lessons.is_empty() { return fallback("КузГТУ · Источник не вернул подтверждённых занятий"); }
    let count = lessons.len();
    (lessons, false, format!("КузГТУ · Занятий: {count}, пропущено строк: {rejected}"), days)
}

fn parse(rows: Vec<serde_json::Value>, group_id: &str, group: &str) -> (Vec<Lesson>, Vec<String>, usize) {
    let mut lessons = Vec::new();
    let mut covered = BTreeSet::new();
    let mut incomplete = BTreeSet::new();
    let mut seen = HashSet::new();
    let mut rejected = 0;
    let mut unknown_date = false;
    let now = Local::now().timestamp();
    for data in rows {
        let valid_date = data["date_lesson"].as_str().filter(|value| NaiveDate::parse_from_str(value, "%Y-%m-%d").is_ok()).map(str::to_owned);
        let item = serde_json::from_value::<Row>(data).ok().and_then(|row| {
            if row.education_group_id != group_id || row.id.parse::<u64>().is_err() { return None; }
            let number = row.lesson_number.parse::<usize>().ok()?;
            let (start, end) = CLASS_TIMES.get(number.checked_sub(1)?)?;
            let mut lesson = imported_lesson(&row.date_lesson, start, end, &row.subject, group, now)?;
            lesson.id = format!("kuzstu:{group_id}:{}", row.id);
            lesson.lesson_number = number as u8;
            lesson.subgroup = row.subgroup.parse().unwrap_or_default();
            lesson.lesson_type = row.kind;
            lesson.teacher = row.teacher_name;
            lesson.classroom = row.place;
            Some(lesson)
        });
        if let Some(lesson) = item {
            covered.insert(lesson.date.clone());
            if seen.insert(lesson.id.clone()) { lessons.push(lesson); }
        } else {
            rejected += 1;
            if let Some(date) = valid_date { incomplete.insert(date); } else { unknown_date = true; }
        }
    }
    let days = if unknown_date { Vec::new() } else { covered.difference(&incomplete).cloned().collect() };
    (lessons, days, rejected)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn incomplete_payload_keeps_valid_rows_without_removal_coverage() {
        let row = serde_json::json!({
            "id": "42", "education_group_id": "7300", "date_lesson": "2026-12-01",
            "lesson_number": "2", "subject": "Math", "subgroup": "2", "type": "л."
        });
        let (lessons, days, rejected) = parse(vec![row.clone(), row, serde_json::json!({})], "7300", "Synthetic");
        assert_eq!(lessons.len(), 1);
        assert_eq!(lessons[0].start_time, "10:50");
        assert_eq!(lessons[0].subgroup, 2);
        assert_eq!(rejected, 1);
        assert!(days.is_empty());
    }

    #[tokio::test]
    #[ignore = "queries the public university API"]
    async fn kuzstu_live_ist_251() {
        let client = Client::builder().timeout(std::time::Duration::from_secs(12)).build().unwrap();
        let group = groups(&client, "ИСт-251").await.into_iter().find(|row| row.id == "7300").unwrap();
        let mut profile = crate::db::default_fallback_profile();
        profile.uni_provider = "kuzstu".into();
        profile.uni_endpoint = group.url;
        profile.group_name = group.name;
        let (lessons, offline, status, _) = schedule(&client, &profile).await;
        assert!(!offline && !lessons.is_empty(), "{status}");
        assert!(lessons.iter().all(|lesson| lesson.id.starts_with("kuzstu:7300:")));
    }
}
