mod spbstu;
mod kuzstu;

use crate::models::{CustomParserConfig, Lesson, UniGroupItem, UserProfile};
use chrono::{Datelike, Duration, Local, NaiveDate};
use reqwest::Client;
use scraper::{ElementRef, Html, Node, Selector};
use std::collections::{HashMap, HashSet};
use std::time::Duration as StdDuration;
use tokio::task::JoinSet;

pub struct ProviderEngine {
    client: Client,
}

impl ProviderEngine {
    pub fn new() -> Self {
        let client = Client::builder()
            .timeout(StdDuration::from_secs(10))
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36")
            .build()
            .unwrap_or_default();
        Self { client }
    }

    pub async fn fetch_spbstu_groups(&self, query: &str) -> Vec<UniGroupItem> {
        spbstu::groups(&self.client, query).await
    }

    pub async fn fetch_kuzstu_groups(&self, query: &str) -> Vec<UniGroupItem> {
        kuzstu::groups(&self.client, query).await
    }

    pub async fn fetch_tsuab_groups(&self, search_query: &str) -> Vec<UniGroupItem> {
        let mut results: Vec<UniGroupItem> = Vec::new();
        let mut seen_ids: HashSet<String> = HashSet::new();

        if let Some(uuid) = extract_uuid_from_str(search_query) {
            results.push(UniGroupItem {
                id: uuid.clone(),
                name: format!("Группа ({})", &uuid[0..8]),
                url: format!("https://rasp.tsuab.ru/groups/{}", uuid),
                faculty: "ТГАСУ (Прямая ссылка)".to_string(),
            });
            seen_ids.insert(uuid);
        }

        let query = normalize_group_name(search_query);
        if results.is_empty() {
            if let Ok(response) = self.client
                .get("https://rasp.tsuab.ru/schedule/getgroups")
                .query(&[("Name", query.as_str()), ("FacultyId", "")])
                .send().await
            {
                if let Ok(response) = response.error_for_status() {
                    if let Ok(html) = response.text().await {
                        results.extend(parse_groups_from_tsuab_page(&html));
                    }
                }
            }
        }
        results.sort_by_key(|group| normalize_group_name(&group.name) != query);
        if !query.is_empty() && seen_ids.is_empty() {
            results.retain(|group| normalize_group_name(&group.name).contains(&query));
        }
        results.into_iter().take(60).collect()
    }

    pub async fn fetch_schedule(
        &self,
        profile: &UserProfile,
        custom_parsers: &[CustomParserConfig],
    ) -> (Vec<Lesson>, bool, String, Vec<String>) {
        match profile.uni_provider.as_str() {
            "tsuab" => self.fetch_tsuab(profile).await,
            "spbstu" => spbstu::schedule(&self.client, profile).await,
            "kuzstu" => kuzstu::schedule(&self.client, profile).await,
            "custom_css" => {
                let (lessons, offline, message) = self.fetch_custom_css(profile, custom_parsers).await;
                (lessons, offline, message, Vec::new())
            },
            "manual" => (
                Vec::new(),
                false,
                "Ручной режим: добавляй пары вручную или через .ICS/.CSV".to_string(),
                Vec::new(),
            ),
            _ => (
                Vec::new(),
                true,
                format!(
                    "Выбран провайдер {} — укажи прямую ссылку или импортируй .ICS/.CSV",
                    profile.uni_name
                ),
                Vec::new(),
            ),
        }
    }

    async fn fetch_tsuab(&self, profile: &UserProfile) -> (Vec<Lesson>, bool, String, Vec<String>) {
        let mut target_url = extract_uuid_from_str(&profile.uni_endpoint)
            .map(|uuid| format!("https://rasp.tsuab.ru/groups/{uuid}"))
            .unwrap_or_default();

        if target_url.is_empty() && !profile.group_name.trim().is_empty() {
            let groups = self.fetch_tsuab_groups(&profile.group_name).await;
            let query = normalize_group_name(&profile.group_name);
            let mut exact = groups.iter().filter(|group| normalize_group_name(&group.name) == query);
            if let Some(group) = exact.next().filter(|_| exact.next().is_none()) {
                target_url = group.url.clone();
            }
        }

        if target_url.is_empty() {
            return (
                Vec::new(),
                true,
                "Не найден UUID группы ТГАСУ. Выбери группу из списка или вставь ссылку rasp.tsuab.ru/groups/...".to_string(),
                Vec::new(),
            );
        }

        let today = Local::now().date_naive();
        let current_monday =
            today - Duration::days(today.weekday().num_days_from_monday() as i64);

        let mut set = JoinSet::new();
        for week_offset in -1i64..=4i64 {
            let client = self.client.clone();
            let base = target_url.clone();
            let grp = profile.group_name.clone();
            let monday = current_monday + Duration::weeks(week_offset);

            set.spawn(async move {
                let date_param = monday.format("%m%%2F%d%%2F%Y").to_string();
                let list_url = format!("{}?date={}&mode=List", base, date_param);

                let mut failures = [0usize; 4];
                for (url, list) in [(list_url, true), (format!("{}?date={}&mode=Table", base, date_param), false)] {
                    let response = match client.get(&url).send().await {
                        Ok(response) if response.status().is_success() => response,
                        Ok(_) => { failures[2] += 1; continue; }
                        Err(error) => { failures[usize::from(!error.is_timeout())] += 1; continue; }
                    };
                    let html = match response.text().await {
                        Ok(html) => html,
                        Err(error) => { failures[usize::from(!error.is_timeout())] += 1; continue; }
                    };
                    let (parsed, empty_days) = if list {
                        (parse_tsuab_list_html(&html, &grp, monday), confirmed_empty_tsuab_days(&html, monday))
                    } else {
                        (parse_tsuab_table_html(&html, &grp, monday), Vec::new())
                    };
                    if !parsed.is_empty() || !empty_days.is_empty() {
                        return (Some((parsed, empty_days)), failures);
                    }
                    failures[3] += 1;
                }
                (None, failures)
            });
        }

        let mut all_lessons = Vec::new();
        let mut confirmed_empty_days = Vec::new();
        let mut succeeded_weeks = 0usize;
        let mut failures = [0usize; 4];
        while let Some(result) = set.join_next().await {
            if let Ok((week, counts)) = result {
                for (total, count) in failures.iter_mut().zip(counts) { *total += count; }
                if let Some((mut lessons, mut empty_days)) = week {
                    succeeded_weeks += 1;
                    all_lessons.append(&mut lessons);
                    confirmed_empty_days.append(&mut empty_days);
                }
            }
        }
        let details = format!("ТГАСУ · недель: {succeeded_weeks}/6 · тайм-ауты: {} · сеть: {} · HTTP-отказы: {} · нераспознанные или пустые ответы: {}",
            failures[0], failures[1], failures[2], failures[3]);

        all_lessons.sort_by(|a, b| {
            a.date
                .cmp(&b.date)
                .then_with(|| a.start_time.cmp(&b.start_time))
                .then_with(|| a.lesson_number.cmp(&b.lesson_number))
        });

        if succeeded_weeks == 0 {
            return (
                Vec::new(),
                true,
                details,
                Vec::new(),
            );
        }

        (
            all_lessons,
            succeeded_weeks < 6,
            details,
            confirmed_empty_days,
        )
    }

    async fn fetch_custom_css(
        &self,
        profile: &UserProfile,
        custom_parsers: &[CustomParserConfig],
    ) -> (Vec<Lesson>, bool, String) {
        let Some(cfg) = custom_parsers.first() else {
            return (Vec::new(), true, "Кастомный парсер не настроен".to_string());
        };
        let target_url = cfg
            .schedule_url_template
            .replace("{group}", &profile.group_name);
        if let Ok(resp) = self.client.get(&target_url).send().await {
            if resp.status().is_success() {
                if let Ok(body) = resp.text().await {
                    let today = Local::now().date_naive();
                    let mon = today - Duration::days(today.weekday().num_days_from_monday() as i64);
                    let lessons = match parse_custom_css(&body, cfg, &profile.group_name) {
                        Ok(lessons) if !lessons.is_empty() => lessons,
                        Ok(_) => parse_tsuab_list_html(&body, &profile.group_name, mon),
                        Err(error) => return (Vec::new(), true, error),
                    };
                    return (
                        lessons,
                        false,
                        format!("Синхронизировано через адаптер {}", cfg.uni_title),
                    );
                }
            }
        }
        (Vec::new(), true, format!("Сайт {} недоступен", cfg.uni_title))
    }
}

fn parse_custom_css(raw: &str, config: &CustomParserConfig, group: &str) -> Result<Vec<Lesson>, String> {
    let parse = |text: &str| Selector::parse(text).map_err(|_| "Некорректный CSS-селектор".to_string());
    let containers = parse(&config.container_selector)?;
    let subject = parse(&config.subject_selector)?;
    let time = parse(&config.time_selector)?;
    let kind = parse(&config.type_selector)?;
    let teacher = parse(&config.teacher_selector)?;
    let room = parse(&config.room_selector)?;
    let html = Html::parse_document(raw);
    let mut out = Vec::new();
    for row in html.select(&containers) {
        let text = |selector: &Selector| {
            row.select(selector).next().map(|element| element.text().collect::<Vec<_>>().join(" "))
                .unwrap_or_default().trim().to_string()
        };
        let Some(date) = row.attr("data-date") else { continue };
        let Some((start, end)) = extract_time_range_safe(&text(&time)) else { continue };
        if let Some(mut item) = imported_lesson(date, &start, &end, &text(&subject), group, Local::now().timestamp()) {
            item.lesson_type = map_lesson_type(&text(&kind)).to_string();
            item.teacher = text(&teacher);
            item.classroom = text(&room);
            item.building = config.uni_title.clone();
            out.push(item);
        }
    }
    Ok(out)
}

/// Карта уникальных CSS-классов и цветов, автоматически извлечённая из легенды на странице ТГАСУ
#[derive(Default)]
struct LegendMap {
    class_to_type: HashMap<String, String>,
    color_to_type: HashMap<String, String>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum LinkKind {
    None,
    Auditory,
    Teacher,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ExpectField {
    None,
    Classroom,
    Teacher,
    Subgroup,
}

enum DomToken {
    Text {
        text: String,
        type_hint: Option<String>,
        link_kind: LinkKind,
    },
    TypeMarker(String),
}

fn build_legend_map(document: &Html) -> LegendMap {
    let mut class_hits: HashMap<String, HashSet<String>> = HashMap::new();
    let mut color_hits: HashMap<String, HashSet<String>> = HashMap::new();

    let Ok(sel) = Selector::parse("div, span, li, p, a, label, td") else {
        return LegendMap::default();
    };

    for el in document.select(&sel) {
        let raw_txt = el
            .text()
            .collect::<String>()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        let lower = raw_txt.to_lowercase();
        let char_len = lower.chars().count();
        if char_len < 4 || char_len > 42 {
            continue;
        }

        let mapped_type = if lower.contains("лекцион") || lower == "лекция" {
            Some("lecture")
        } else if lower.contains("лаборатор") {
            Some("lab")
        } else if lower.contains("практич") || lower.contains("семинар") {
            Some("practice")
        } else if lower.contains("зачёт")
            || lower.contains("зачет")
            || lower.contains("экзамен")
            || lower.contains("консультац")
        {
            Some("exam")
        } else {
            None
        };

        let Some(ltype) = mapped_type else {
            continue;
        };

        let mut candidates: Vec<ElementRef> = vec![el];
        for ch in el.children().filter_map(ElementRef::wrap) {
            candidates.push(ch);
        }
        if let Some(parent) = el.parent().and_then(ElementRef::wrap) {
            let p_txt_len = parent.text().collect::<String>().trim().chars().count();
            if p_txt_len <= 55 {
                candidates.push(parent);
                for sib in parent.children().filter_map(ElementRef::wrap) {
                    candidates.push(sib);
                }
            }
        }

        for cand in candidates {
            for cls in cand.value().classes() {
                let c_low = cls.to_lowercase();
                if !is_generic_css_class(&c_low) {
                    class_hits
                        .entry(c_low)
                        .or_default()
                        .insert(ltype.to_string());
                }
            }
            if let Some(style) = cand.value().attr("style") {
                for color in extract_css_colors(style) {
                    color_hits
                        .entry(color)
                        .or_default()
                        .insert(ltype.to_string());
                }
            }
        }
    }

    let mut legend = LegendMap::default();
    for (cls, types) in class_hits {
        if types.len() == 1 {
            if let Some(only) = types.into_iter().next() {
                legend.class_to_type.insert(cls, only);
            }
        }
    }
    for (col, types) in color_hits {
        if types.len() == 1 {
            if let Some(only) = types.into_iter().next() {
                legend.color_to_type.insert(col, only);
            }
        }
    }
    legend
}

fn is_generic_css_class(c: &str) -> bool {
    matches!(
        c,
        "flex"
            | "d-flex"
            | "inline-flex"
            | "grid"
            | "block"
            | "row"
            | "col"
            | "container"
            | "card"
            | "item"
            | "badge"
            | "rounded"
            | "rounded-full"
            | "rounded-circle"
            | "border"
            | "shadow"
            | "legend"
            | "active"
            | "show"
            | "fade"
            | "small"
            | "bold"
            | "fw-bold"
            | "items-center"
            | "justify-center"
            | "align-items-center"
    ) || c.starts_with("p-")
        || c.starts_with("px-")
        || c.starts_with("py-")
        || c.starts_with("m-")
        || c.starts_with("mt-")
        || c.starts_with("mb-")
        || c.starts_with("me-")
        || c.starts_with("ms-")
        || c.starts_with("mx-")
        || c.starts_with("my-")
        || c.starts_with("gap-")
        || c.starts_with("w-")
        || c.starts_with("h-")
        || c.starts_with("col-")
}

/// Безопасное извлечение hex (#rrggbb) и rgb(...) цветов из inline style
fn extract_css_colors(style: &str) -> Vec<String> {
    let mut colors = Vec::new();
    let chars: Vec<char> = style.to_lowercase().chars().collect();
    let mut i = 0;

    while i < chars.len() {
        if chars[i] == '#' {
            let start = i;
            i += 1;
            while i < chars.len() && chars[i].is_ascii_hexdigit() {
                i += 1;
            }
            let hex: String = chars[start..i].iter().collect();
            if hex.len() == 4 || hex.len() == 7 || hex.len() == 9 {
                colors.push(hex);
            }
            continue;
        }
        if i + 4 < chars.len()
            && chars[i] == 'r'
            && chars[i + 1] == 'g'
            && chars[i + 2] == 'b'
            && (chars[i + 3] == '(' || (chars[i + 3] == 'a' && i + 4 < chars.len() && chars[i + 4] == '('))
        {
            let start = i;
            while i < chars.len() && chars[i] != ')' {
                i += 1;
            }
            if i < chars.len() {
                i += 1;
                let rgb: String = chars[start..i]
                    .iter()
                    .filter(|c| !c.is_whitespace())
                    .collect();
                colors.push(rgb);
            }
            continue;
        }
        i += 1;
    }

    colors
}

fn detect_type_from_element(el: ElementRef, legend: &LegendMap) -> Option<String> {
    // 1. Точное совпадение по динамической легенде страницы
    for cls in el.value().classes() {
        let low = cls.to_lowercase();
        if let Some(t) = legend.class_to_type.get(&low) {
            return Some(t.clone());
        }
    }
    if let Some(style) = el.value().attr("style") {
        for col in extract_css_colors(style) {
            if let Some(t) = legend.color_to_type.get(&col) {
                return Some(t.clone());
            }
        }
    }

    // 2. Атрибуты title / data-type / aria-label
    for attr_name in ["title", "data-type", "data-lesson-type", "aria-label"] {
        if let Some(val) = el.value().attr(attr_name) {
            let low = val.to_lowercase();
            if is_lesson_type_label(&low) {
                return Some(map_lesson_type(&low));
            }
        }
    }

    // 3. Явные семантические CSS-классы
    for cls in el.value().classes() {
        let low = cls.to_lowercase();
        if low.contains("lab") || low.contains("лаб") {
            return Some("lab".to_string());
        }
        if low.contains("pract") || low.contains("sem") || low.contains("прак") {
            return Some("practice".to_string());
        }
        if low.contains("exam") || low.contains("zach") || low.contains("credit") || low.contains("test") || low.contains("consult") {
            return Some("exam".to_string());
        }
        if low.contains("lect") || low.contains("lekc") || low.contains("лекц") {
            return Some("lecture".to_string());
        }
    }

    None
}

fn collect_dom_tokens(
    el: ElementRef,
    legend: &LegendMap,
    inherited_type: Option<&str>,
    inherited_link: LinkKind,
    out: &mut Vec<DomToken>,
) {
    let tag = el.value().name();
    if tag == "script" || tag == "style" || tag == "svg" {
        return;
    }

    let own_type = detect_type_from_element(el, legend);
    let active_type = own_type.as_deref().or(inherited_type);

    let active_link = if tag == "a" {
        if let Some(href) = el.value().attr("href") {
            let h = href.to_lowercase();
            if h.contains("/auditories/") || h.contains("/rooms/") {
                LinkKind::Auditory
            } else if h.contains("/teachers/") {
                LinkKind::Teacher
            } else {
                inherited_link
            }
        } else {
            inherited_link
        }
    } else {
        inherited_link
    };

    if let Some(ref t) = own_type {
        out.push(DomToken::TypeMarker(t.clone()));
    }

    for child in el.children() {
        match child.value() {
            Node::Text(txt) => {
                for line in txt.text.lines() {
                    let clean = line.split_whitespace().collect::<Vec<_>>().join(" ");
                    if !clean.is_empty() {
                        out.push(DomToken::Text {
                            text: clean,
                            type_hint: active_type.map(|s| s.to_string()),
                            link_kind: active_link,
                        });
                    }
                }
            }
            Node::Element(_) => {
                if let Some(child_el) = ElementRef::wrap(child) {
                    collect_dom_tokens(child_el, legend, active_type, active_link, out);
                }
            }
            _ => {}
        }
    }
}

pub fn extract_uuid_from_str(s: &str) -> Option<String> {
    let chars: Vec<char> = s.chars().collect();
    if chars.len() < 36 {
        return None;
    }
    for i in 0..=(chars.len() - 36) {
        let slice: String = chars[i..i + 36].iter().collect();
        let parts: Vec<&str> = slice.split('-').collect();
        if parts.len() == 5
            && parts[0].len() == 8
            && parts[1].len() == 4
            && parts[2].len() == 4
            && parts[3].len() == 4
            && parts[4].len() == 12
            && slice.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
        {
            return Some(slice.to_lowercase());
        }
    }
    None
}

fn extract_time_range_safe(s: &str) -> Option<(String, String)> {
    let chars: Vec<char> = s.chars().filter(|c| !c.is_whitespace()).collect();
    if chars.len() < 11 {
        return None;
    }
    for i in 0..=(chars.len() - 11) {
        let w = &chars[i..i + 11];
        if w[0].is_ascii_digit()
            && w[1].is_ascii_digit()
            && w[2] == ':'
            && w[3].is_ascii_digit()
            && w[4].is_ascii_digit()
            && (w[5] == '-' || w[5] == '–' || w[5] == '—')
            && w[6].is_ascii_digit()
            && w[7].is_ascii_digit()
            && w[8] == ':'
            && w[9].is_ascii_digit()
            && w[10].is_ascii_digit()
        {
            return Some((w[0..5].iter().collect(), w[6..11].iter().collect()));
        }
    }
    None
}

fn extract_single_time_safe(s: &str) -> Option<String> {
    let chars: Vec<char> = s.trim().chars().collect();
    if chars.len() == 5
        && chars[0].is_ascii_digit()
        && chars[1].is_ascii_digit()
        && chars[2] == ':'
        && chars[3].is_ascii_digit()
        && chars[4].is_ascii_digit()
    {
        return Some(chars.iter().collect());
    }
    None
}

fn normalize_group_name(name: &str) -> String {
    name.split_whitespace().collect::<Vec<_>>().join(" ")
        .replace(" /", "/").replace("/ ", "/").to_lowercase()
}

fn parse_groups_from_tsuab_page(html: &str) -> Vec<UniGroupItem> {
    let mut list = Vec::new();
    let mut seen = HashSet::new();
    let document = Html::parse_document(html);

    if let Ok(a_sel) = Selector::parse("a[href*='/groups/']") {
        for el in document.select(&a_sel) {
            if let Some(href) = el.value().attr("href") {
                if let Some(uuid) = extract_uuid_from_str(href) {
                    let name = el
                        .text()
                        .collect::<String>()
                        .split_whitespace()
                        .collect::<Vec<_>>()
                        .join(" ");
                    if !name.is_empty() && name.chars().count() <= 32 && seen.insert(uuid.clone()) {
                        list.push(UniGroupItem {
                            id: uuid.clone(),
                            name,
                            url: format!("https://rasp.tsuab.ru/groups/{}", uuid),
                            faculty: "ТГАСУ".to_string(),
                        });
                    }
                }
            }
        }
    }

    list.sort_by(|a, b| a.name.cmp(&b.name));
    list
}

fn detect_day_index_from_label(text: &str) -> Option<u8> {
    let lower = text.trim().to_lowercase();
    if lower.chars().count() > 28 {
        return None;
    }
    if lower.starts_with("пн") || lower.starts_with("понедельник") {
        Some(1)
    } else if lower.starts_with("вт") || lower.starts_with("вторник") {
        Some(2)
    } else if lower.starts_with("ср") || lower.starts_with("среда") {
        Some(3)
    } else if lower.starts_with("чт") || lower.starts_with("четверг") {
        Some(4)
    } else if lower.starts_with("пт") || lower.starts_with("пятница") {
        Some(5)
    } else if lower.starts_with("сб") || lower.starts_with("суббота") {
        Some(6)
    } else if lower.starts_with("вс") || lower.starts_with("воскресенье") {
        Some(7)
    } else {
        None
    }
}

fn confirmed_empty_tsuab_days(html: &str, monday: NaiveDate) -> Vec<String> {
    let document = Html::parse_document(html);
    let tabs = Selector::parse("[role='tab'][aria-controls], button[data-bs-target], a[data-bs-target]").unwrap();
    let mut ids = HashMap::new();
    for tab in document.select(&tabs) {
        let label = tab.text().collect::<Vec<_>>().join(" ");
        let Some(day) = detect_day_index_from_label(&label) else { continue };
        let Some(id) = tab.attr("aria-controls").or_else(|| tab.attr("data-bs-target")) else { continue };
        ids.entry(day).or_insert(id.trim_start_matches('#'));
    }
    let panels = Selector::parse(".tab-pane[id], [role='tabpanel'][id]").unwrap();
    let panels: HashMap<_, _> = document.select(&panels).filter_map(|panel| Some((panel.attr("id")?, panel))).collect();
    ids.into_iter().filter_map(|(day, id)| {
        let panel = panels.get(id)?;
        let text = panel.text().collect::<Vec<_>>().join(" ");
        let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.trim_end_matches('.').to_lowercase() != "в данный день занятий нет" {
            return None;
        }
        Some((monday + Duration::days(i64::from(day - 1))).to_string())
    }).collect()
}

fn parse_tsuab_list_html(html: &str, group_name: &str, week_monday: NaiveDate) -> Vec<Lesson> {
    let document = Html::parse_document(html);
    let legend = build_legend_map(&document);
    let mut lessons: Vec<Lesson> = Vec::new();

    if let Ok(tab_sel) = Selector::parse("button, a, li, [role='tab']") {
        let mut day_to_panel_id: HashMap<u8, String> = HashMap::new();
        for el in document.select(&tab_sel) {
            let txt = el
                .text()
                .collect::<String>()
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");
            if let Some(dow) = detect_day_index_from_label(&txt) {
                let target_id = el
                    .value()
                    .attr("aria-controls")
                    .or_else(|| el.value().attr("data-bs-target"))
                    .or_else(|| el.value().attr("data-target"))
                    .or_else(|| el.value().attr("href"))
                    .map(|s| s.trim().trim_start_matches('#').to_string())
                    .filter(|s| !s.is_empty() && !s.contains('/'));

                if let Some(pid) = target_id {
                    day_to_panel_id.entry(dow).or_insert(pid);
                }
            }
        }

        if day_to_panel_id.len() >= 6 {
            for dow in 1u8..=7u8 {
                if let Some(pid) = day_to_panel_id.get(&dow) {
                    if let Ok(sel) = Selector::parse(&format!("[id='{}']", pid)) {
                        if let Some(panel) = document.select(&sel).next() {
                            let date = week_monday + Duration::days((dow - 1) as i64);
                            lessons.extend(parse_single_day_element(
                                panel, dow, date, group_name, &legend,
                            ));
                        }
                    }
                }
            }
            return lessons;
        }
    }

    if let Ok(pane_sel) = Selector::parse(".tab-pane, [role='tabpanel']") {
        let panes: Vec<ElementRef> = document.select(&pane_sel).collect();
        if panes.len() == 6 || panes.len() == 7 {
            for (idx, pane) in panes.into_iter().enumerate() {
                let dow = (idx as u8) + 1;
                let date = week_monday + Duration::days(idx as i64);
                lessons.extend(parse_single_day_element(
                    pane, dow, date, group_name, &legend,
                ));
            }
            return lessons;
        }
    }

    if let Ok(container_sel) = Selector::parse("div, section, main, ul") {
        let mut best_children: Option<Vec<ElementRef>> = None;
        let mut best_text_len: usize = usize::MAX;

        for el in document.select(&container_sel) {
            let children: Vec<ElementRef> = el.children().filter_map(ElementRef::wrap).collect();
            if children.len() != 7 && children.len() != 6 {
                continue;
            }

            let header_like_count = children
                .iter()
                .filter(|c| {
                    let t = c.text().collect::<String>();
                    detect_day_index_from_label(&t).is_some()
                })
                .count();
            if header_like_count >= 5 {
                continue;
            }

            let full_text = el.text().collect::<String>();
            let lower = full_text.to_lowercase();
            let has_day_markers = lower.contains("в данный день занятий нет")
                || lower.contains("аудитория")
                || lower.contains("преподаватель")
                || extract_time_range_safe(&full_text).is_some();

            if has_day_markers && full_text.len() < best_text_len {
                best_text_len = full_text.len();
                best_children = Some(children);
            }
        }

        if let Some(day_nodes) = best_children {
            for (idx, node) in day_nodes.into_iter().enumerate() {
                let dow = (idx as u8) + 1;
                let date = week_monday + Duration::days(idx as i64);
                lessons.extend(parse_single_day_element(
                    node, dow, date, group_name, &legend,
                ));
            }
            return lessons;
        }
    }

    parse_tsuab_table_html(html, group_name, week_monday)
}

fn parse_tsuab_table_html(html: &str, group_name: &str, week_monday: NaiveDate) -> Vec<Lesson> {
    let document = Html::parse_document(html);
    let legend = build_legend_map(&document);
    let mut lessons = Vec::new();

    let Ok(tr_sel) = Selector::parse("table tr") else {
        return lessons;
    };
    let Ok(td_sel) = Selector::parse("td") else {
        return lessons;
    };

    let is_even = get_academic_week_number(week_monday) % 2 == 0;
    let parity_str = if is_even { "even" } else { "odd" };
    let now_ts = Local::now().timestamp();

    for row in document.select(&tr_sel) {
        let cells: Vec<ElementRef> = row.select(&td_sel).collect();
        if cells.len() < 7 {
            continue;
        }

        let time_text = cells[0].text().collect::<String>();
        let time_lines: Vec<String> = cells[0]
            .text()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let time_pair = extract_time_range_safe(&time_text).or_else(|| {
            let mut found = Vec::new();
            for tl in &time_lines {
                if let Some(t) = extract_single_time_safe(tl) {
                    found.push(t);
                }
            }
            if found.len() >= 2 {
                Some((found[0].clone(), found[1].clone()))
            } else {
                None
            }
        });

        let Some((st, et)) = time_pair else {
            continue;
        };
        let lesson_num = detect_lesson_number("", &st);

        for (col_idx, cell) in cells.iter().skip(1).take(7).enumerate() {
            let mut tokens = Vec::new();
            collect_dom_tokens(*cell, &legend, None, LinkKind::None, &mut tokens);
            if tokens.is_empty() {
                continue;
            }

            let dow = (col_idx as u8) + 1;
            let date = week_monday + Duration::days(col_idx as i64);
            let date_str = date.format("%Y-%m-%d").to_string();

            let mut cur = new_empty_lesson(
                date_str.clone(),
                dow,
                lesson_num,
                st.clone(),
                et.clone(),
                group_name,
                parity_str,
                now_ts,
            );
            let mut type_locked = false;
            let mut expect = ExpectField::None;

            for tok in tokens {
                match tok {
                    DomToken::TypeMarker(t) => {
                        if !type_locked {
                            cur.lesson_type = t;
                            type_locked = true;
                        }
                    }
                    DomToken::Text {
                        text,
                        type_hint,
                        link_kind,
                    } => {
                        if let Some(t) = type_hint {
                            if !type_locked {
                                cur.lesson_type = t;
                                type_locked = true;
                            }
                        }
                        apply_text_token_to_lesson(&mut cur, &mut expect, &mut type_locked, text, link_kind);
                    }
                }
            }

            if !cur.subject.trim().is_empty() {
                finalize_tsuab_lesson(&mut cur);
                lessons.push(cur);
            }
        }
    }

    lessons
}

fn set_room_and_building(cur: &mut Lesson, raw: &str) {
    let clean = raw.trim().trim_start_matches('-').trim_start_matches('—').trim();
    if clean.is_empty() {
        return;
    }
    if let Some((room, bld)) = clean.split_once('/') {
        let r = room.trim();
        let b = bld.trim().trim_start_matches('.');
        if !r.is_empty() {
            cur.classroom = r.to_string();
        }
        if !b.is_empty() {
            cur.building = format!("Корпус {}", b);
        }
    } else {
        cur.classroom = clean.to_string();
    }
}

pub(crate) const TSUAB_CANCELLATION: &str = "Отменено источником ТГАСУ";

fn apply_text_token_to_lesson(
    cur: &mut Lesson,
    expect: &mut ExpectField,
    type_locked: &mut bool,
    text: String,
    link_kind: LinkKind,
) -> bool {
    let lower = text.to_lowercase();

    if matches!(lower.trim().trim_end_matches('.'), "занятие отменено" | "пара отменена" | "отменено") {
        if !cur.subject.is_empty() {
            cur.is_changed = true;
            cur.diff_details = Some(TSUAB_CANCELLATION.to_owned());
        }
        return true;
    }

    if link_kind == LinkKind::Auditory {
        set_room_and_building(cur, &text);
        *expect = ExpectField::None;
        return true;
    }
    if link_kind == LinkKind::Teacher {
        let clean = text.trim();
        if !clean.is_empty() {
            cur.teacher = clean.to_string();
        }
        *expect = ExpectField::None;
        return true;
    }

    match *expect {
        ExpectField::Classroom => {
            set_room_and_building(cur, &text);
            *expect = ExpectField::None;
            return true;
        }
        ExpectField::Teacher => {
            let clean = text.trim().trim_start_matches('-').trim_start_matches('—').trim();
            if !clean.is_empty() {
                cur.teacher = clean.to_string();
            }
            *expect = ExpectField::None;
            return true;
        }
        ExpectField::Subgroup => {
            let clean = text.trim().trim_start_matches('-').trim_start_matches('—').trim();
            if !clean.is_empty() && !cur.subject.is_empty() && !cur.subject.contains("подгр.") {
                cur.subject = format!("{} (подгр. {})", cur.subject, clean);
            }
            *expect = ExpectField::None;
            return true;
        }
        ExpectField::None => {}
    }

    if lower.starts_with("аудитория") || lower.starts_with("ауд.") || lower == "ауд" {
        let raw = strip_field_prefix(&text);
        if raw.is_empty() {
            *expect = ExpectField::Classroom;
        } else {
            set_room_and_building(cur, &raw);
        }
        return true;
    }

    if lower.starts_with("преподаватель") || lower.starts_with("преп.") {
        let raw = strip_field_prefix(&text);
        if raw.is_empty() {
            *expect = ExpectField::Teacher;
        } else {
            cur.teacher = raw;
        }
        return true;
    }

    if lower.starts_with("подгруппа") {
        let raw = strip_field_prefix(&text);
        if raw.is_empty() {
            *expect = ExpectField::Subgroup;
        } else if !cur.subject.is_empty() && !cur.subject.contains("подгр.") {
            cur.subject = format!("{} (подгр. {})", cur.subject, raw);
        }
        return true;
    }

    if is_lesson_type_label(&lower) {
        cur.lesson_type = map_lesson_type(&lower);
        *type_locked = true;
        return true;
    }

    if is_site_chrome(&lower) || text == "-" || text == "—" || text == "•" {
        return true;
    }

    if cur.subject.is_empty() {
        cur.subject = text;
        return true;
    }

    false
}

fn parse_single_day_element(
    day_el: ElementRef,
    dow: u8,
    date: NaiveDate,
    group_name: &str,
    legend: &LegendMap,
) -> Vec<Lesson> {
    let mut tokens: Vec<DomToken> = Vec::new();
    collect_dom_tokens(day_el, legend, None, LinkKind::None, &mut tokens);
    if tokens.is_empty() {
        return Vec::new();
    }

    let date_str = date.format("%Y-%m-%d").to_string();
    let is_even = get_academic_week_number(date) % 2 == 0;
    let parity_str = if is_even { "even" } else { "odd" };
    let now_ts = Local::now().timestamp();

    let mut out: Vec<Lesson> = Vec::new();
    let mut pending: Option<Lesson> = None;
    let mut type_locked = false;
    let mut buffered_type: Option<String> = None;
    let mut expect = ExpectField::None;

    let flush = |pending_opt: &mut Option<Lesson>, list: &mut Vec<Lesson>| {
        if let Some(mut item) = pending_opt.take() {
            if !item.subject.trim().is_empty() {
                finalize_tsuab_lesson(&mut item);
                list.push(item);
            }
        }
    };

    let mut i = 0usize;
    while i < tokens.len() {
        match &tokens[i] {
            DomToken::TypeMarker(t) => {
                let is_prev_complete = pending
                    .as_ref()
                    .map(|p| !p.subject.is_empty() && (p.classroom != "—" || p.teacher != "—"))
                    .unwrap_or(false);

                if pending.is_none() || is_prev_complete {
                    buffered_type = Some(t.clone());
                } else if let Some(ref mut cur) = pending {
                    if !type_locked {
                        cur.lesson_type = t.clone();
                        type_locked = true;
                    }
                }
                i += 1;
            }
            DomToken::Text {
                text,
                type_hint,
                link_kind,
            } => {
                let lower = text.to_lowercase();
                if lower.contains("в данный день занятий нет") {
                    i += 1;
                    continue;
                }

                // 1. Интервал времени в одной строке ("Первая пара 08:20-09:55")
                if let Some((st, et)) = extract_time_range_safe(text) {
                    flush(&mut pending, &mut out);
                    let num = detect_lesson_number(&lower, &st);
                    let mut lesson = new_empty_lesson(
                        date_str.clone(),
                        dow,
                        num,
                        st,
                        et,
                        group_name,
                        parity_str,
                        now_ts,
                    );
                    if let Some(t) = type_hint.clone().or_else(|| buffered_type.take()) {
                        lesson.lesson_type = t;
                        type_locked = true;
                    } else {
                        type_locked = false;
                    }
                    expect = ExpectField::None;
                    pending = Some(lesson);
                    i += 1;
                    continue;
                }

                // 2. Интервал времени на двух соседних строках ("08:20" + "09:55")
                if let Some(st) = extract_single_time_safe(text) {
                    if let Some(DomToken::Text { text: next_txt, .. }) = tokens.get(i + 1) {
                        if let Some(et) = extract_single_time_safe(next_txt) {
                            flush(&mut pending, &mut out);
                            let num = detect_lesson_number("", &st);
                            let mut lesson = new_empty_lesson(
                                date_str.clone(),
                                dow,
                                num,
                                st,
                                et,
                                group_name,
                                parity_str,
                                now_ts,
                            );
                            if let Some(t) = type_hint.clone().or_else(|| buffered_type.take()) {
                                lesson.lesson_type = t;
                                type_locked = true;
                            } else {
                                type_locked = false;
                            }
                            expect = ExpectField::None;
                            pending = Some(lesson);
                            i += 2;
                            continue;
                        }
                    }
                }

                // 3. Поля внутри текущей пары
                if let Some(ref mut cur) = pending {
                    if let Some(t) = type_hint {
                        if !type_locked {
                            cur.lesson_type = t.clone();
                            type_locked = true;
                        }
                    }

                    let consumed = apply_text_token_to_lesson(
                        cur,
                        &mut expect,
                        &mut type_locked,
                        text.clone(),
                        *link_kind,
                    );

                    // Если пара уже заполнена (есть предмет + аудитория/препод) и пошло название следующей пары в этот же слот
                    if !consumed && (cur.classroom != "—" || cur.teacher != "—") {
                        let next_st = cur.start_time.clone();
                        let next_et = cur.end_time.clone();
                        let next_num = cur.lesson_number;
                        flush(&mut pending, &mut out);

                        let mut second = new_empty_lesson(
                            date_str.clone(),
                            dow,
                            next_num,
                            next_st,
                            next_et,
                            group_name,
                            parity_str,
                            now_ts,
                        );
                        if let Some(t) = type_hint.clone().or_else(|| buffered_type.take()) {
                            second.lesson_type = t;
                            type_locked = true;
                        } else {
                            type_locked = false;
                        }
                        second.subject = text.clone();
                        expect = ExpectField::None;
                        pending = Some(second);
                    }
                }

                i += 1;
            }
        }
    }

    flush(&mut pending, &mut out);
    out
}

fn finalize_tsuab_lesson(lesson: &mut Lesson) {
    if let Some((_, label)) = lesson.subject.rsplit_once("(подгр. ") {
        lesson.subgroup = label.trim_end_matches(')').split_whitespace().next()
            .and_then(|label| label.parse().ok()).unwrap_or_default();
    }
    let identity = (&lesson.group_name, &lesson.date, lesson.lesson_number,
        lesson.subgroup, &lesson.subject, &lesson.teacher, &lesson.start_time, &lesson.classroom);
    lesson.id = format!("tsuab-v2-{}", serde_json::to_string(&identity).expect("serializable lesson identity"));
}

fn new_empty_lesson(
    date: String,
    dow: u8,
    num: u8,
    st: String,
    et: String,
    group_name: &str,
    parity_str: &str,
    now_ts: i64,
) -> Lesson {
    Lesson {
        id: String::new(),
        date,
        day_of_week: dow,
        lesson_number: num,
        start_time: st,
        end_time: et,
        subject: String::new(),
        lesson_type: "lecture".to_string(),
        classroom: "—".to_string(),
        building: "ТГАСУ".to_string(),
        teacher: "—".to_string(),
        group_name: group_name.to_string(),
        subgroup: 0,
        week_parity: parity_str.to_string(),
        is_changed: false,
        diff_details: None,
        note: None,
        deadline: None,
        updated_at: now_ts,
    }
}

fn is_lesson_type_label(lower: &str) -> bool {
    let len = lower.chars().count();
    len <= 36
        && (lower.contains("лекц")
            || lower.contains("практич")
            || lower.contains("семинар")
            || lower.contains("лаборатор")
            || lower.contains("зачёт")
            || lower.contains("зачет")
            || lower.contains("экзамен")
            || lower.contains("консультац")
            || lower == "лаб"
            || lower == "лр"
            || lower == "пр"
            || lower == "лек")
}

fn map_lesson_type(lower: &str) -> String {
    if lower.contains("лаб") || lower == "лр" {
        "lab".to_string()
    } else if lower.contains("прак") || lower.contains("семинар") || lower == "пр" {
        "practice".to_string()
    } else if lower.contains("экз") || lower.contains("зач") || lower.contains("консульт") {
        "exam".to_string()
    } else {
        "lecture".to_string()
    }
}

fn strip_field_prefix(line: &str) -> String {
    if let Some((_, rhs)) = line.split_once('-') {
        return rhs.trim().to_string();
    }
    if let Some((_, rhs)) = line.split_once('—') {
        return rhs.trim().to_string();
    }
    if let Some((_, rhs)) = line.split_once(':') {
        return rhs.trim().to_string();
    }
    String::new()
}

fn is_site_chrome(lower: &str) -> bool {
    lower.contains("предыдущая неделя")
        || lower.contains("следующая неделя")
        || lower.contains("учебный год")
        || lower.contains("распечатать")
        || lower == "группы"
        || lower == "преподаватели"
        || lower == "аудитории"
        || lower == "список"
        || lower == "таблица"
        || lower.starts_with("расписание группы")
        || lower.starts_with("первая пара")
        || lower.starts_with("вторая пара")
        || lower.starts_with("третья пара")
        || lower.starts_with("четвертая пара")
        || lower.starts_with("четвёртая пара")
        || lower.starts_with("пятая пара")
        || lower.starts_with("шестая пара")
}

fn detect_lesson_number(lower: &str, start_time: &str) -> u8 {
    if lower.contains("первая") || start_time.starts_with("08:") {
        1
    } else if lower.contains("вторая") || start_time.starts_with("10:") {
        2
    } else if lower.contains("третья") || start_time.starts_with("12:") {
        3
    } else if lower.contains("четверт")
        || lower.contains("четвёрт")
        || start_time.starts_with("13:")
        || start_time.starts_with("14:")
    {
        4
    } else if lower.contains("пятая") || start_time.starts_with("15:") || start_time.starts_with("16:") {
        5
    } else if lower.contains("шестая") || start_time.starts_with("17:") {
        6
    } else {
        7
    }
}

pub fn get_academic_week_number(date: NaiveDate) -> u32 {
    let year = if date.month() >= 9 {
        date.year()
    } else {
        date.year() - 1
    };
    let sept_first = NaiveDate::from_ymd_opt(year, 9, 1).unwrap_or(date);
    let first_monday =
        sept_first - Duration::days(sept_first.weekday().num_days_from_monday() as i64);
    let diff_days = (date - first_monday).num_days();
    if diff_days < 0 {
        1
    } else {
        ((diff_days / 7) as u32) + 1
    }
}


pub fn parse_imported_schedule(content: &str, format: &str, group_name: &str) -> Vec<Lesson> {
    let source = content.trim_start_matches('\u{feff}');
    let now = Local::now().timestamp();
    let mut lessons = Vec::new();
    if format.eq_ignore_ascii_case("ics") || source.starts_with("BEGIN:VCALENDAR") {
        for event in crate::calendar_ics::parse_ics(source, "Импорт .ICS", None) {
            if event.all_day {
                continue;
            }
            let Some((date, start)) = event.start.split_once(' ') else { continue };
            let Some((end_date, end)) = event.end.split_once(' ') else { continue };
            if date != end_date || start >= end {
                continue;
            }
            if let Some(mut item) = imported_lesson(date, start, end, &event.title, group_name, now) {
                item.classroom = event.location;
                item.building = "Импорт .ICS".into();
                lessons.push(item);
            }
        }
    } else if format.eq_ignore_ascii_case("csv") {
        let semicolon = csv_rows(source, b';').records().next()
            .is_some_and(|record| record.is_ok_and(|fields| fields.len() >= 4));
        let separator = if semicolon { b';' } else { b',' };
        for fields in csv_rows(source, separator).records().flatten() {
            if fields.len() < 4 {
                continue;
            }
            let date = &fields[0];
            let start = &fields[1];
            let end = &fields[2];
            let subject = &fields[3];
            let mut rest = fields.iter().skip(4);
            if let Some(mut item) = imported_lesson(date, start, end, subject, group_name, now) {
                if let Some(kind) = rest.next().filter(|value| !value.is_empty()) {
                    item.lesson_type = kind.to_owned();
                }
                for (target, value) in [&mut item.classroom, &mut item.building, &mut item.teacher]
                    .into_iter().zip(rest) {
                    *target = value.to_owned();
                }
                lessons.push(item);
            }
        }
    }
    lessons.sort_by(|first, second| first.id.cmp(&second.id));
    lessons.dedup_by(|first, second| first.id == second.id);
    lessons
}

#[cfg(test)]
mod import_tests {
    use super::*;

    #[test]
    fn imports_quoted_csv_and_skips_invalid_dates() {
        let rows = "date,start,end,subject\n2026-11-29,08:20,09:55,\"Math, \"\"Lab\"\"\"\ninvalid,08:20,09:55,Skip";
        let lessons = parse_imported_schedule(rows, "csv", "Synthetic");
        assert_eq!(lessons.len(), 1);
        assert_eq!(lessons[0].subject, "Math, \"Lab\"");
        assert_eq!(lessons[0].day_of_week, 7);
    }

    #[test]
    fn only_explicitly_empty_linked_panels_supply_coverage() {
        let html = "<button role='tab' aria-controls='m'>ПН 30.11</button>
            <button role='tab' aria-controls='t'>ВТ 01.12</button>
            <section id='m' role='tabpanel'>В данный день занятий нет</section>
            <section id='t' role='tabpanel'>Сбой загрузки</section>";
        let monday = NaiveDate::from_ymd_opt(2026, 11, 30).unwrap();
        assert_eq!(confirmed_empty_tsuab_days(html, monday), ["2026-11-30"]);
    }

    #[test]
    fn tsuab_search_normalizes_slashes_and_reads_ajax_results() {
        let html = "<a href='/groups/3096b549-99e2-4453-95ac-108694ed4e72'><span>1015/2</span></a>";
        let groups = parse_groups_from_tsuab_page(html);
        assert_eq!(groups.len(), 1);
        assert_eq!(normalize_group_name(" 1015 / 2 "), normalize_group_name(&groups[0].name));
        assert_eq!(groups[0].id, "3096b549-99e2-4453-95ac-108694ed4e72");
    }

    #[tokio::test]
    #[ignore = "queries the public TSUAB website"]
    async fn tsuab_1015_2_loads_without_a_direct_url() {
        let provider = ProviderEngine::new();
        let mut profile = crate::db::default_fallback_profile();
        profile.uni_provider = "tsuab".into();
        profile.group_name = "1015/2".into();
        profile.uni_endpoint = "https://rasp.tsuab.ru/groups".into();
        let matches = provider.fetch_tsuab_groups(&profile.group_name).await;
        assert!(matches.iter().any(|group| group.id == "3096b549-99e2-4453-95ac-108694ed4e72"));
        let (lessons, _, status, _) = provider.fetch_schedule(&profile, &[]).await;
        assert!(!lessons.is_empty(), "{status}");
    }

    #[test]
    fn imports_multiline_csv_fields() {
        let rows = "date;start;end;subject\r\n2026-11-29;08:20;09:55;\"Math\r\n#Lab\"\r\n";
        let lessons = parse_imported_schedule(rows, "csv", "Synthetic");
        assert_eq!(lessons.len(), 1);
        assert_eq!(lessons[0].subject, "Math\r\n#Lab");
    }

    #[test]
    fn unfolds_ics_and_ignores_event_without_times() {
        let raw = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:First\n  Event\nDTSTART:20261129T082000\nDTEND:20261129T095500\nEND:VEVENT\nBEGIN:VEVENT\nSUMMARY:Skip\nEND:VEVENT\nEND:VCALENDAR";
        let lessons = parse_imported_schedule(raw, "ics", "Synthetic");
        assert_eq!(lessons.len(), 1);
        assert_eq!(lessons[0].subject, "First Event");
    }
}

fn imported_lesson(date: &str, start: &str, end: &str, subject: &str, group: &str, now: i64) -> Option<Lesson> {
    let date = NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?;
    let start = chrono::NaiveTime::parse_from_str(start, "%H:%M").ok()?;
    let end = chrono::NaiveTime::parse_from_str(end, "%H:%M").ok()?;
    if end <= start || subject.trim().is_empty() {
        return None;
    }
    let start = start.format("%H:%M").to_string();
    let end = end.format("%H:%M").to_string();
    let slot = detect_lesson_number("", &start);
    let id = serde_json::to_string(&("import", group, date.to_string(), &start, &end, subject)).ok()?;
    let mut lesson = new_empty_lesson(date.to_string(), date.weekday().number_from_monday() as u8, slot, start, end, group, "all", now);
    lesson.id = id;
    lesson.building = "Импорт".into();
    lesson.subject = subject.into();
    Some(lesson)
}

fn csv_rows(source: &str, delimiter: u8) -> csv::Reader<&[u8]> {
    csv::ReaderBuilder::new()
        .delimiter(delimiter)
        .has_headers(false)
        .flexible(true)
        .comment(Some(b'#'))
        .trim(csv::Trim::All)
        .from_reader(source.as_bytes())
}
