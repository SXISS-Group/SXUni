use crate::models::{CityGeoResult, WeatherForecast};
use chrono::Utc;
use reqwest::Client;
use serde_json::Value;
use std::time::Duration;

fn build_client() -> Client {
    Client::builder()
        .timeout(Duration::from_secs(10))
        .connect_timeout(Duration::from_secs(6))
        .user_agent("SXUni/3.0 (SX-Group)")
        .build()
        .unwrap_or_default()
}

pub fn wmo_code_to_ru(code: i32) -> &'static str {
    match code {
        0 => "Ясно",
        1 => "Преимущественно ясно",
        2 => "Переменная облачность",
        3 => "Пасмурно",
        45 | 48 => "Туман",
        51 | 53 | 55 => "Морось",
        56 | 57 => "Ледяная морось",
        61 => "Слабый дождь",
        63 => "Дождь",
        65 => "Сильный дождь",
        66 | 67 => "Ледяной дождь",
        71 => "Небольшой снег",
        73 => "Снег",
        75 => "Сильный снегопад",
        77 => "Снежная крупа",
        80..=82 => "Ливень",
        85 | 86 => "Снежный заряд",
        95 => "Гроза",
        96 | 99 => "Гроза с градом",
        _ => "Облачно",
    }
}

pub async fn search_cities(query: &str) -> Result<Vec<CityGeoResult>, String> {
    let clean = query.trim();
    if clean.chars().count() < 2 {
        return Ok(Vec::new());
    }

    let client = build_client();
    let resp = client
        .get("https://geocoding-api.open-meteo.com/v1/search")
        .query(&[
            ("name", clean),
            ("count", "6"),
            ("language", "ru"),
            ("format", "json"),
        ])
        .send()
        .await
        .map_err(|e| format!("Не удалось подключиться к Open-Meteo: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Open-Meteo ответил кодом {}", resp.status().as_u16()));
    }

    let data: Value = resp.json().await.map_err(|e| e.to_string())?;
    let mut out = Vec::new();

    if let Some(arr) = data.get("results").and_then(|v| v.as_array()) {
        for item in arr {
            let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let region = item
                .get("admin1")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let country = item
                .get("country")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let lat = item.get("latitude").and_then(|v| v.as_f64());
            let lon = item.get("longitude").and_then(|v| v.as_f64());

            if !name.is_empty() {
                if let (Some(latitude), Some(longitude)) = (lat, lon) {
                    out.push(CityGeoResult {
                        name,
                        region,
                        country,
                        latitude,
                        longitude,
                    });
                }
            }
        }
    }

    Ok(out)
}

pub async fn fetch_forecast(city: &str, lat: f64, lon: f64) -> Result<WeatherForecast, String> {
    let client = build_client();
    let resp = client
        .get("https://api.open-meteo.com/v1/forecast")
        .query(&[
            ("latitude", lat.to_string()),
            ("longitude", lon.to_string()),
            (
                "current",
                "temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m"
                    .to_string(),
            ),
            (
                "daily",
                "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
                    .to_string(),
            ),
            ("wind_speed_unit", "ms".to_string()),
            ("timezone", "auto".to_string()),
            ("forecast_days", "2".to_string()),
        ])
        .send()
        .await
        .map_err(|e| format!("Ошибка запроса погоды: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Open-Meteo вернул HTTP {}", resp.status().as_u16()));
    }

    let data: Value = resp.json().await.map_err(|e| e.to_string())?;
    let current = data.get("current").unwrap_or(&Value::Null);
    let daily = data.get("daily").unwrap_or(&Value::Null);

    let current_temp = current
        .get("temperature_2m")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let apparent_temp = current
        .get("apparent_temperature")
        .and_then(|v| v.as_f64())
        .unwrap_or(current_temp);
    let wind_speed = current
        .get("wind_speed_10m")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let precipitation_mm = current
        .get("precipitation")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let weather_code = current
        .get("weather_code")
        .and_then(|v| v.as_i64())
        .unwrap_or(0) as i32;

    let d_min = daily.get("temperature_2m_min").and_then(|v| v.as_array());
    let d_max = daily.get("temperature_2m_max").and_then(|v| v.as_array());
    let d_prob = daily
        .get("precipitation_probability_max")
        .and_then(|v| v.as_array());
    let d_code = daily.get("weather_code").and_then(|v| v.as_array());

    let today_min = d_min
        .and_then(|a| a.first())
        .and_then(|v| v.as_f64())
        .unwrap_or(current_temp);
    let today_max = d_max
        .and_then(|a| a.first())
        .and_then(|v| v.as_f64())
        .unwrap_or(current_temp);
    let today_precip_prob = d_prob
        .and_then(|a| a.first())
        .and_then(|v| v.as_i64())
        .unwrap_or(0) as i32;

    let tomorrow_min = d_min
        .and_then(|a| a.get(1))
        .and_then(|v| v.as_f64())
        .unwrap_or(today_min);
    let tomorrow_max = d_max
        .and_then(|a| a.get(1))
        .and_then(|v| v.as_f64())
        .unwrap_or(today_max);
    let tomorrow_precip_prob = d_prob
        .and_then(|a| a.get(1))
        .and_then(|v| v.as_i64())
        .unwrap_or(0) as i32;
    let tomorrow_code = d_code
        .and_then(|a| a.get(1))
        .and_then(|v| v.as_i64())
        .unwrap_or(weather_code as i64) as i32;

    Ok(WeatherForecast {
        city: city.to_string(),
        current_temp: (current_temp * 10.0).round() / 10.0,
        apparent_temp: (apparent_temp * 10.0).round() / 10.0,
        wind_speed: (wind_speed * 10.0).round() / 10.0,
        precipitation_mm: (precipitation_mm * 10.0).round() / 10.0,
        weather_code,
        condition_text: wmo_code_to_ru(weather_code).to_string(),
        today_min: (today_min * 10.0).round() / 10.0,
        today_max: (today_max * 10.0).round() / 10.0,
        today_precip_prob,
        tomorrow_min: (tomorrow_min * 10.0).round() / 10.0,
        tomorrow_max: (tomorrow_max * 10.0).round() / 10.0,
        tomorrow_precip_prob,
        tomorrow_condition: wmo_code_to_ru(tomorrow_code).to_string(),
        updated_at: Utc::now().timestamp(),
    })
}