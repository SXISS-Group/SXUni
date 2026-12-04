use crate::{db::AppDatabase, models::{CacheMetadata, UserProfile}, providers::ProviderEngine};

static REFRESH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static LAST_ATTEMPT: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

pub fn interval(profile: &UserProfile) -> Option<i64> {
    let minutes = profile.schedule_refresh_minutes.unwrap_or(60);
    (minutes > 0 && matches!(profile.uni_provider.as_str(), "tsuab" | "spbstu" | "custom_css" | "kuzstu"))
        .then(|| i64::from(minutes.clamp(15, 1440)) * 60)
}

pub async fn refresh(db: &AppDatabase, engine: &ProviderEngine, automatic: bool) -> Result<CacheMetadata, String> {
    let _guard = REFRESH.lock().await;
    let Some(profile) = db.get_profile().map_err(|error| error.to_string())? else {
        return db.get_cache_meta().map_err(|error| error.to_string());
    };
    if automatic {
        let meta = db.get_cache_meta().map_err(|error| error.to_string())?;
        if interval(&profile).is_none_or(|seconds| {
            !meta.is_offline_fallback
                && (0..seconds).contains(&(chrono::Utc::now().timestamp() - meta.last_sync_timestamp))
        }) {
            return Ok(meta);
        }
        let last = LAST_ATTEMPT.lock().map_err(|error| error.to_string())?;
        if last.is_some_and(|at| at.elapsed() < std::time::Duration::from_secs(30)) {
            return Ok(meta);
        }
    }
    *LAST_ATTEMPT.lock().map_err(|error| error.to_string())? = Some(std::time::Instant::now());
    let parsers = db.get_custom_parsers().map_err(|error| error.to_string())?;
    let (lessons, offline, status, empty_days) = engine.fetch_schedule(&profile, &parsers).await;
    db.save_refreshed_schedule(&profile, &lessons, offline, &status, &empty_days)
        .map_err(|error| error.to_string())?
        .map_or_else(|| db.get_cache_meta().map_err(|error| error.to_string()), Ok)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interval_requires_a_network_provider_and_respects_manual_mode() {
        let mut profile = crate::db::default_fallback_profile();
        profile.uni_provider = "kuzstu".into();
        profile.schedule_refresh_minutes = None;
        assert_eq!(interval(&profile), Some(3600));
        profile.schedule_refresh_minutes = Some(5);
        assert_eq!(interval(&profile), Some(900));
        profile.schedule_refresh_minutes = Some(0);
        assert_eq!(interval(&profile), None);
        profile.schedule_refresh_minutes = Some(15);
        profile.uni_provider = "manual".into();
        assert_eq!(interval(&profile), None);
    }

    #[test]
    fn delayed_background_result_cannot_replace_another_group() {
        let db = AppDatabase::new(":memory:".into()).unwrap();
        let mut profile = crate::db::default_fallback_profile();
        profile.group_name = "Old".into();
        db.save_profile(&profile).unwrap();
        let mut next = profile.clone();
        next.group_name = "New".into();
        db.save_profile(&next).unwrap();
        assert!(db.save_refreshed_schedule(&profile, &[], true, "old response", &[]).unwrap().is_none());
        assert_ne!(db.get_cache_meta().unwrap().status_message, "old response");
    }
}

#[cfg(target_os = "android")]
mod android {
    use super::*;
    use jni::{objects::{JObject, JString}, sys::jstring, JNIEnv};
    use serde_json::json;

    fn run(path: String) -> Result<serde_json::Value, String> {
        let database = AppDatabase::new(path.into()).map_err(|error| error.to_string())?;
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build()
            .map_err(|error| error.to_string())?;
        let meta = runtime.block_on(async { refresh(&database, &ProviderEngine::new(), true).await })?;
        let Some(profile) = database.get_profile().map_err(|error| error.to_string())? else {
            return Ok(json!({ "enabled": false }));
        };
        if interval(&profile).is_none() { return Ok(json!({ "enabled": false })); }
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        let mut lessons = Vec::new();
        let mut changes = Vec::new();
        for lesson in database.get_lessons().map_err(|error| error.to_string())? {
            if lesson.group_name != profile.group_name || lesson.date < today { continue; }
            if let Some(detail) = lesson.diff_details.as_ref().filter(|_| {
                lesson.is_changed && chrono::Utc::now().timestamp() - lesson.updated_at < 7 * 86400
            }) {
                changes.push(json!({ "id": format!("{}:{detail}", lesson.id),
                    "title": format!("{} · {detail}", lesson.subject) }));
            }
            if lesson.diff_details.as_deref() != Some(crate::providers::TSUAB_CANCELLATION) {
                lessons.push(json!({
                    "id": lesson.id, "subject": lesson.subject, "date": lesson.date, "start_time": lesson.start_time,
                    "end_time": lesson.end_time, "classroom": lesson.classroom, "teacher": lesson.teacher,
                    "lesson_number": lesson.lesson_number, "day_of_week": lesson.day_of_week,
                    "lesson_type": lesson.lesson_type, "group_name": lesson.group_name, "building": lesson.building,
                }));
            }
        }
        changes.truncate(100);
        Ok(json!({ "enabled": true, "offline": meta.is_offline_fallback,
            "group": profile.group_name, "lessons": lessons, "changes": changes }))
    }

    #[no_mangle]
    pub extern "system" fn Java_com_sxgroup_sxuni_ScheduleRefreshJob_refresh(
        mut env: JNIEnv<'_>, _service: JObject<'_>, path: JString<'_>,
    ) -> jstring {
        let Ok(path) = env.get_string(&path) else { return std::ptr::null_mut() };
        let path: String = path.into();
        match std::panic::catch_unwind(|| run(path)).ok().and_then(Result::ok) {
            Some(payload) => env.new_string(payload.to_string()).map_or(std::ptr::null_mut(), JString::into_raw),
            None => std::ptr::null_mut(),
        }
    }
}
