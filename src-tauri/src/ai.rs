use crate::models::{AiChatMessage, AiTestResult, CalendarEventItem, Lesson, UserProfile, WeatherForecast};
use chrono::Local;
use reqwest::Client;
use serde_json::json;
use std::time::{Duration, Instant};

pub fn resolve_ai_endpoint_and_model(profile: &UserProfile) -> (String, String, bool) {
    let custom_base = profile.ai_base_url.trim().trim_end_matches('/');
    let raw_model = profile.ai_model.trim();

    let (default_base, default_model, is_local) = match profile.ai_provider.as_str() {
        "openrouter" => ("https://openrouter.ai/api/v1", "deepseek/deepseek-chat", false),
        "deepseek" => ("https://api.deepseek.com/v1", "deepseek-chat", false),
        "groq" => ("https://api.groq.com/openai/v1", "llama-3.3-70b-versatile", false),
        "gemini" => (
            "https://generativelanguage.googleapis.com/v1beta/openai",
            "gemini-2.0-flash",
            false,
        ),
        "openai" => ("https://api.openai.com/v1", "gpt-4o-mini", false),
        "mistral" => ("https://api.mistral.ai/v1", "mistral-small-latest", false),
        "together" => (
            "https://api.together.xyz/v1",
            "meta-llama/Llama-3.3-70B-Instruct-Turbo",
            false,
        ),
        "fireworks" => (
            "https://api.fireworks.ai/inference/v1",
            "accounts/fireworks/models/llama-v3p3-70b-instruct",
            false,
        ),
        "cerebras" => ("https://api.cerebras.ai/v1", "llama-3.3-70b", false),
        "xai" => ("https://api.x.ai/v1", "grok-2-latest", false),
        "vsegpt" => ("https://api.vsegpt.ru/v1", "openai/gpt-4o-mini", false),
        "proxyapi" => ("https://api.proxyapi.ru/openai/v1", "gpt-4o-mini", false),
        "ollama" => ("http://127.0.0.1:11434/v1", "llama3.2", true),
        "lmstudio" => ("http://127.0.0.1:1234/v1", "local-model", true),
        "custom" => ("https://api.openai.com/v1", "gpt-4o-mini", false),
        _ => ("https://openrouter.ai/api/v1", "deepseek/deepseek-chat", false),
    };

    let base_to_use = if (profile.ai_provider == "custom"
        || profile.ai_provider == "ollama"
        || profile.ai_provider == "lmstudio")
        && !custom_base.is_empty()
    {
        custom_base
    } else if !custom_base.is_empty()
        && profile.ai_provider != "openrouter"
        && !custom_base.contains("openrouter.ai")
    {
        custom_base
    } else {
        default_base
    };

    let endpoint = if base_to_use.ends_with("/chat/completions") {
        base_to_use.to_string()
    } else {
        format!("{}/chat/completions", base_to_use)
    };

    let model = if raw_model.is_empty() {
        default_model.to_string()
    } else {
        raw_model.to_string()
    };

    (endpoint, model, is_local)
}

const NEUTRAL_PERSONA: &str = "Ты — лаконичный и точный учебный ИИ-ассистент в приложении SXUni. Обращайся к пользователю ({{user_name}}, пол: {{user_gender}}) в режиме: {{address_mode}}. Отвечай чётко, структурированно и по делу.";
const BUNDLED_PERSONA: &str = include_str!(concat!(env!("OUT_DIR"), "/aria-persona.txt"));

#[cfg(test)]
#[test]
fn custom_persona_takes_priority_and_expands_user_name() {
    let mut profile = crate::db::default_fallback_profile();
    profile.user_name = "Synthetic Student".into();
    profile.ai_persona = "neutral".into();
    profile.custom_system_prompt = "QA persona {{user_name}}".into();
    let prompt = build_system_prompt(&profile, &[], None, &[]);
    assert!(prompt.contains("QA persona Synthetic Student"));
    assert!(!prompt.contains("QA persona {{user_name}}"));
    profile.custom_system_prompt.clear();
    let neutral = build_system_prompt(&profile, &[], None, &[]);
    assert!(neutral.contains("лаконичный и точный учебный ИИ-ассистент"));
}

pub fn build_system_prompt(
    profile: &UserProfile,
    lessons: &[Lesson],
    weather: Option<&WeatherForecast>,
    calendar_events: &[CalendarEventItem],
) -> String {
    let base_persona = if !profile.custom_system_prompt.trim().is_empty() {
        profile.custom_system_prompt.clone()
    } else if profile.ai_persona == "neutral" || BUNDLED_PERSONA.is_empty() {
        NEUTRAL_PERSONA.to_owned()
    } else {
        BUNDLED_PERSONA.to_owned()
    };

    let length_instruction = match profile.ai_response_length.as_str() {
        "short" => "ОБЪЁМ ОТВЕТА — КРАТКО: Выдавай только суть, цифры, время, аудитории и факты. Без вступлений, воды и длинных рассуждений (максимум 3–5 коротких пунктов или 2–3 предложения).",
        "detailed" => "ОБЪЁМ ОТВЕТА — ПОДРОБНО: Давай развёрнутый, структурированный разбор с детализацией по дням, темам, логистике между корпусами, событиям календаря, погоде и практическими рекомендациями.",
        _ => "ОБЪЁМ ОТВЕТА — СРЕДНЕ: Давай сбалансированный, живой и структурированный ответ — по делу, но с характером и полезными деталями.",
    };

    let markdown_instruction = "ОФОРМЛЕНИЕ: Используй чистый Markdown (**жирный**, *курсив*, маркированные списки `- `, цитаты `> ` для акцентов и `---` для разделителей), чтобы текст красиво читался в чате.";

    let personalized = base_persona
        .replace("{{user_name}}", &profile.user_name)
        .replace("{{user_gender}}", &profile.user_gender)
        .replace("{{address_mode}}", &profile.address_mode);

    let now_str = Local::now().format("%Y-%m-%d %H:%M").to_string();
    let today_str = Local::now().format("%Y-%m-%d").to_string();

    let compact_schedule: Vec<serde_json::Value> = lessons
        .iter()
        .filter(|l| l.date >= today_str || l.note.is_some() || l.deadline.is_some())
        .take(35)
        .map(|l| {
            json!({
                "d": l.date,
                "n": l.lesson_number,
                "t": format!("{}-{}", l.start_time, l.end_time),
                "s": l.subject,
                "tp": l.lesson_type,
                "r": format!("{} ({})", l.classroom, l.building),
                "tc": l.teacher,
                "note": l.note,
                "dl": l.deadline,
                "chg": l.diff_details
            })
        })
        .collect();

    let weather_block = match weather {
        Some(w) => format!(
            "\n[АКТУАЛЬНАЯ ПОГОДА JSON]:\n{}",
            serde_json::to_string(&json!({
                "city": w.city,
                "now_c": w.current_temp,
                "feels_c": w.apparent_temp,
                "wind_ms": w.wind_speed,
                "precip_mm": w.precipitation_mm,
                "condition": w.condition_text,
                "today_min_c": w.today_min,
                "today_max_c": w.today_max,
                "today_precip_pct": w.today_precip_prob,
                "tomorrow_min_c": w.tomorrow_min,
                "tomorrow_max_c": w.tomorrow_max,
                "tomorrow_precip_pct": w.tomorrow_precip_prob,
                "tomorrow_condition": w.tomorrow_condition
            }))
            .unwrap_or_else(|_| "null".to_string())
        ),
        None => String::new(),
    };

    let calendar_block = if profile.ai_calendar_enabled && !calendar_events.is_empty() {
        let compact_cal: Vec<serde_json::Value> = calendar_events
            .iter()
            .take(80)
            .map(|ev| {
                json!({
                    "t": ev.title,
                    "s": ev.start,
                    "e": ev.end,
                    "all_day": ev.all_day,
                    "loc": ev.location,
                    "cal": ev.calendar_name
                })
            })
            .collect();
        format!(
            "\n[СОБЫТИЯ КАЛЕНДАРЯ (-1 МЕСЯЦ / +1 МЕСЯЦ) JSON — учитывай встречи, планы и возможные накладки с парами]:\n{}",
            serde_json::to_string(&compact_cal).unwrap_or_else(|_| "[]".to_string())
        )
    } else {
        String::new()
    };

    format!(
        "{}\n\n{}\n{}\n\n[ТЕКУЩЕЕ ВРЕМЯ: {} | ВУЗ: {} | ГРУППА: {}]{}{}\n[СЖАТЫЙ КОНТЕКСТ РАСПИСАНИЯ И ДЕДЛАЙНОВ JSON]:\n{}",
        personalized,
        length_instruction,
        markdown_instruction,
        now_str,
        profile.uni_name,
        profile.group_name,
        weather_block,
        calendar_block,
        serde_json::to_string(&compact_schedule).unwrap_or_else(|_| "[]".to_string())
    )
}

fn build_http_client(timeout_secs: u64) -> Client {
    Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .connect_timeout(Duration::from_secs(12))
        .user_agent("SXUni/3.1 (SX-Group)")
        .build()
        .unwrap_or_default()
}

pub async fn test_connection(profile: &UserProfile) -> AiTestResult {
    let (endpoint, model, is_local) = resolve_ai_endpoint_and_model(profile);
    if !is_local && profile.ai_api_key.trim().is_empty() {
        return AiTestResult {
            ok: false,
            status_code: 0,
            latency_ms: 0,
            message: "API-ключ пустой. Вставь ключ или выбери локальную Ollama/LM Studio.".to_string(),
            endpoint,
        };
    }

    let started = Instant::now();
    let client = build_http_client(18);
    let mut req = client
        .post(&endpoint)
        .header("HTTP-Referer", "https://sxuni.sx-group.local")
        .header("X-Title", "SXUni")
        .json(&json!({
            "model": model,
            "messages": [{ "role": "user", "content": "Ответь одним словом: ОК" }],
            "max_tokens": 16
        }));

    if !profile.ai_api_key.trim().is_empty() {
        req = req.bearer_auth(profile.ai_api_key.trim());
    }

    match req.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let ms = started.elapsed().as_millis() as u64;
            let body = resp.text().await.unwrap_or_default();
            if (200..300).contains(&status) {
                AiTestResult {
                    ok: true,
                    status_code: status,
                    latency_ms: ms,
                    message: format!("Успешно! Модель {} ответила за {} мс.", model, ms),
                    endpoint,
                }
            } else {
                let snippet: String = body.chars().take(180).collect();
                AiTestResult {
                    ok: false,
                    status_code: status,
                    latency_ms: ms,
                    message: format!("Ошибка HTTP {}: {}", status, snippet),
                    endpoint,
                }
            }
        }
        Err(e) => AiTestResult {
            ok: false,
            status_code: 0,
            latency_ms: started.elapsed().as_millis() as u64,
            message: format!(
                "Нет доступа к серверу ({}). Если провайдер заблокирован в твоей сети — попробуй VseGPT/ProxyAPI, локальную Ollama или включи VPN.",
                e
            ),
            endpoint,
        },
    }
}

// OpenAI-compatible SSE uses UTF-8 data lines. Keep complete line bytes until decoding.
fn read_sse_data(line: &[u8]) -> Option<&str> {
    let line = std::str::from_utf8(line).ok()?.trim_end_matches('\r');
    Some(line.strip_prefix("data:")?.trim_start())
}

async fn read_stream(
    mut response: reqwest::Response,
    updates: &tauri::ipc::Channel<String>,
) -> Result<String, String> {
    let mut buffer = Vec::new();
    let mut answer = String::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.without_url().to_string())? {
        buffer.extend_from_slice(&chunk);
        if buffer.len() > 1024 * 1024 {
            return Err("Слишком большой пакет ответа".into());
        }
        let mut consumed = 0;
        for line in buffer.split_inclusive(|byte| *byte == b'\n') {
            let Some(line_body) = line.strip_suffix(b"\n") else { break; };
            consumed += line.len();
            let Some(data) = read_sse_data(line_body) else { continue; };
            if data == "[DONE]" {
                return Ok(answer);
            }
            let event: serde_json::Value = serde_json::from_str(data)
                .map_err(|_| "Некорректный формат потокового ответа")?;
            if !event["error"].is_null() {
                return Err("Провайдер прервал потоковый ответ".into());
            }
            if let Some(text) = event["choices"][0]["delta"]["content"].as_str() {
                if answer.len() + text.len() > 256 * 1024 {
                    return Err("Ответ превышает 256 КиБ".into());
                }
                answer.push_str(text);
                updates.send(text.to_owned()).map_err(|_| "Чат закрыт")?;
            }
        }
        buffer.drain(..consumed);
    }
    Err("Потоковый ответ оборвался".into())
}

pub async fn query_ai_assistant(
    profile: &UserProfile,
    lessons: &[Lesson],
    history: &[AiChatMessage],
    user_query: &str,
    weather: Option<&WeatherForecast>,
    calendar_events: &[CalendarEventItem],
    notes: &[serde_json::Value],
    updates: Option<&tauri::ipc::Channel<String>>,
) -> String {
    let mut sys_prompt = build_system_prompt(profile, lessons, weather, calendar_events);
    if !notes.is_empty() {
        sys_prompt.push_str(&format!("\n[NOTES AND DEADLINES JSON]:\n{}", json!(notes)));
    }
    let (endpoint, model, is_local) = resolve_ai_endpoint_and_model(profile);

    if profile.ai_api_key.trim().is_empty() && !is_local {
        return generate_local_akriya_response(profile, lessons, user_query, weather, calendar_events);
    }

    let mut messages = vec![json!({
        "role": "system",
        "content": sys_prompt
    })];

    for msg in history.iter().rev().take(10).rev().filter(|msg| matches!(msg.role.as_str(), "user" | "assistant")) {
        messages.push(json!({
            "role": msg.role,
            "content": msg.content
        }));
    }
    messages.push(json!({
        "role": "user",
        "content": user_query
    }));

    let client = build_http_client(35);
    let mut req = client
        .post(&endpoint)
        .header("HTTP-Referer", "https://sxuni.sx-group.local")
        .header("X-Title", "SXUni")
        .json(&json!({
            "model": model,
            "messages": messages,
            "temperature": 0.85,
            "stream": updates.is_some() && profile.ai_provider != "custom"
        }));

    if !profile.ai_api_key.trim().is_empty() {
        req = req.bearer_auth(profile.ai_api_key.trim());
    }

    match req.send().await {
        Ok(resp) => {
            let status = resp.status();
            if let Some(updates) = updates {
                let is_sse = resp.headers().get(reqwest::header::CONTENT_TYPE)
                    .and_then(|value| value.to_str().ok())
                    .is_some_and(|value| value.starts_with("text/event-stream"));
                if status.is_success() && is_sse {
                    return read_stream(resp, updates).await
                        .unwrap_or_else(|error| format!("⚠️ {error}"));
                }
            }
            let raw_text = resp.text().await.unwrap_or_default();
            if status.is_success() {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_text) {
                    if let Some(content) = val["choices"][0]["message"]["content"].as_str() {
                        return content.to_string();
                    }
                }
                return format!(
                    "⚠️ Сервер **{}** вернул нестандартный формат ответа:\n`{}`",
                    profile.ai_provider,
                    raw_text.chars().take(200).collect::<String>()
                );
            }
            let snippet: String = raw_text.chars().take(200).collect();
            format!(
                "⚠️ API (**{}**, модель `{}`) вернул ошибку HTTP {}.\n> {}\n\nПроверь ключ, название модели или нажми **Тест API** в настройках.",
                profile.ai_provider,
                model,
                status.as_u16(),
                snippet
            )
        }
        Err(e) => {
            let offline_hint =
                generate_local_akriya_response(profile, lessons, user_query, weather, calendar_events);
            format!(
                "⚠️ Не удалось достучаться до сервера ИИ (`{}`): {}\n\n---\n\n{}",
                endpoint, e, offline_hint
            )
        }
    }
}

fn generate_local_akriya_response(
    profile: &UserProfile,
    lessons: &[Lesson],
    user_query: &str,
    weather: Option<&WeatherForecast>,
    calendar_events: &[CalendarEventItem],
) -> String {
    let today = Local::now().format("%Y-%m-%d").to_string();
    let today_lessons: Vec<&Lesson> = lessons.iter().filter(|l| l.date == today).collect();
    let with_deadlines: Vec<&Lesson> = lessons
        .iter()
        .filter(|l| l.deadline.is_some() || l.note.is_some())
        .collect();

    let q = user_query.to_lowercase();
    let polite = profile.address_mode == "на вы";
    let short_mode = profile.ai_response_length == "short";

    let weather_line = weather.map(|w| {
        format!(
            "> 🌤 **{}:** {:+.0}°C (ощущается {:+.0}°C), {}, ветер {:.1} м/с, осадки {}%",
            w.city, w.current_temp, w.apparent_temp, w.condition_text, w.wind_speed, w.today_precip_prob
        )
    });

    if q.contains("календар") || q.contains("встреч") || q.contains("событ") || q.contains("план") {
        if !profile.ai_calendar_enabled {
            return "Доступ к календарю сейчас выключен. Включи тумблер в **Настройках → ИИ & Погода**, и я буду видеть все твои события за месяц назад и вперёд!".to_string();
        }
        if calendar_events.is_empty() {
            return "В календаре за ближайший месяц (назад и вперёд) событий пока не нашлось — либо календарь пуст, либо не выдано разрешение.".to_string();
        }
        let upcoming: Vec<&CalendarEventItem> = calendar_events
            .iter()
            .filter(|e| e.start >= today)
            .take(8)
            .collect();
        let list = if upcoming.is_empty() {
            calendar_events.iter().rev().take(6).rev().collect::<Vec<_>>()
        } else {
            upcoming
        };
        let formatted = list
            .iter()
            .map(|e| {
                let loc = if e.location.is_empty() {
                    String::new()
                } else {
                    format!(" *({})*", e.location)
                };
                format!("- **{}** — {}{}", e.start, e.title, loc)
            })
            .collect::<Vec<_>>()
            .join("\n");
        return format!(
            "Вот что нашла в твоём календаре (всего в окне ±1 месяц: **{}**):\n\n{}",
            calendar_events.len(),
            formatted
        );
    }

    if q.contains("погод") {
        if let Some(w) = weather {
            return format!(
                "Погода в **{}** сейчас:\n- Температура: **{:+.1}°C** (ощущается {:+.1}°C)\n- Условия: *{}*, ветер **{:.1} м/с**\n- Сегодня: {:+.0}°..{:+.0}°C (осадки {}%)\n- Завтра: {:+.0}°..{:+.0}°C — {}",
                w.city, w.current_temp, w.apparent_temp, w.condition_text, w.wind_speed,
                w.today_min, w.today_max, w.today_precip_prob,
                w.tomorrow_min, w.tomorrow_max, w.tomorrow_condition
            );
        }
        return "Город для погоды ещё не выбран — укажи его в **Настройках → ИИ & Погода**, и я буду знать прогноз на каждый день!".to_string();
    }

    if q.contains("выжимка") || q.contains("сегодня") || q.contains("пар") {
        let today_cal: Vec<&CalendarEventItem> = if profile.ai_calendar_enabled {
            calendar_events
                .iter()
                .filter(|e| e.start.starts_with(&today))
                .take(5)
                .collect()
        } else {
            Vec::new()
        };

        let mut base = if today_lessons.is_empty() {
            if polite {
                "Сегодня в расписании пар нет. Можно спокойно заняться своими задачами или отдохнуть.".to_string()
            } else {
                "Опа, тормози! Сегодня по расписанию вообще пусто — ни одной пары 😎 Выдыхай и кайфуй!".to_string()
            }
        } else {
            let first = today_lessons.first().unwrap();
            let last = today_lessons.last().unwrap();
            let list_str = today_lessons
                .iter()
                .map(|l| format!("- **{}–{}** — {} *(ауд. {}, {})*", l.start_time, l.end_time, l.subject, l.classroom, l.building))
                .collect::<Vec<_>>()
                .join("\n");

            if short_mode {
                format!("**{} пары** ({}–{}):\n{}", today_lessons.len(), first.start_time, last.end_time, list_str)
            } else if polite {
                format!(
                    "На сегодня ({}) запланировано пар: **{}**. Начало в **{}**, окончание в **{}**.\n\n{}",
                    today, today_lessons.len(), first.start_time, last.end_time, list_str
                )
            } else {
                format!(
                    "Расклад на сегодня: **{} пары**, старт в **{}**, финиш в **{}** ⚡\n\n{}",
                    today_lessons.len(), first.start_time, last.end_time, list_str
                )
            }
        };

        if !today_cal.is_empty() {
            let cal_str = today_cal
                .iter()
                .map(|e| format!("- 📅 **{}** — {}", e.start, e.title))
                .collect::<Vec<_>>()
                .join("\n");
            base.push_str(&format!("\n\n**Из календаря на сегодня:**\n{}", cal_str));
        }

        if let Some(wl) = weather_line {
            base.push_str(&format!("\n\n{}", wl));
        }
        return base;
    }

    if q.contains("окн") || q.contains("свободн") || q.contains("поесть") {
        if today_lessons.len() < 2 {
            return "Сегодня окон между парами нет — либо пар мало, либо день свободный 😌☕".to_string();
        }
        let mut gaps = Vec::new();
        for w in today_lessons.windows(2) {
            if w[0].lesson_number + 1 < w[1].lesson_number {
                gaps.push(format!(
                    "- между **{}** и **{}** парой (**{} – {}**)",
                    w[0].lesson_number, w[1].lesson_number, w[0].end_time, w[1].start_time
                ));
            }
        }
        if gaps.is_empty() {
            return "Сегодня пары идут плотняком друг за другом, без окон! Бери кофе и перекус заранее 😂☕".to_string();
        }
        return format!("Нашла тебе окна на сегодня:\n{}", gaps.join("\n"));
    }

    if q.contains("дедлайн") || q.contains("долг") || q.contains("заметк") {
        if with_deadlines.is_empty() {
            return "По твоим заметкам и дедлайнам сейчас чисто — ни одного горящего хвоста! 🔥".to_string();
        }
        let dl_list = with_deadlines
            .iter()
            .map(|l| {
                format!(
                    "- **{}** ({}): заметка *«{}»*, дедлайн: **{}**",
                    l.subject,
                    l.date,
                    l.note.as_deref().unwrap_or("—"),
                    l.deadline.as_deref().unwrap_or("не указан")
                )
            })
            .collect::<Vec<_>>()
            .join("\n");
        return format!("Вот твои записанные задачи и дедлайны:\n\n{}", dl_list);
    }

    format!(
        "Я в автономном режиме и вижу расписание группы **{}** ({} пар в базе) 😏 Спрашивай про пары, окна, календарь, погоду или подключи API-ключ в **Настройках → ИИ & Погода**.",
        profile.group_name,
        lessons.len()
    )
}
