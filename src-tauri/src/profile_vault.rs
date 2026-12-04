use crate::{db::AppDatabase, models::UserProfile};
use sx_vault::Vault;

pub const STORED: &str = "••••••••";
const PREFIX: &str = "sx-vault:";

pub fn hide(profile: &mut UserProfile) {
    for value in [&mut profile.ai_api_key, &mut profile.calendar_ics_url] {
        if !value.is_empty() {
            *value = STORED.into();
        }
    }
}

pub fn resolve(vault: Option<&Vault>, value: &str) -> Result<String, String> {
    let Some(id) = value.strip_prefix(PREFIX) else { return Ok(value.to_owned()) };
    vault.ok_or("Защищённое хранилище недоступно")?.get(id)
        .map_err(|_| "Не удалось прочитать защищённое хранилище".to_string())?
        .ok_or_else(|| "Секрет отсутствует в защищённом хранилище".into())
}

pub fn save(db: &AppDatabase, vault: Option<&Vault>, mut profile: UserProfile) -> Result<(), String> {
    let old = db.get_profile().map_err(|e| e.to_string())?;
    if profile.ai_api_key == STORED {
        profile.ai_api_key = old.as_ref()
            .filter(|old| old.ai_provider == profile.ai_provider && old.ai_base_url == profile.ai_base_url)
            .map_or_else(String::new, |old| old.ai_api_key.clone());
    } else if profile.ai_api_key.starts_with(PREFIX) {
        return Err("Некорректное значение ключа".into());
    }
    if profile.calendar_ics_url == STORED {
        profile.calendar_ics_url = old.as_ref().map_or_else(String::new, |old| old.calendar_ics_url.clone());
    } else if profile.calendar_ics_url.starts_with(PREFIX) {
        return Err("Некорректная ссылка календаря".into());
    }
    persist(db, vault, profile, old.as_ref())
}

pub fn migrate(db: &AppDatabase, vault: &Vault) -> Result<(), String> {
    let Some(profile) = db.get_profile().map_err(|e| e.to_string())? else { return Ok(()) };
    if [&profile.ai_api_key, &profile.calendar_ics_url].into_iter()
        .any(|value| !value.is_empty() && !value.starts_with(PREFIX))
    {
        persist(db, Some(vault), profile, None)?;
        db.conn.lock().map_err(|_| "SQLite недоступна".to_string())?
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|_| "Миграция завершена, требуется очистка прежних страниц SQLite".to_string())?;
    }
    Ok(())
}

pub fn delete(vault: Option<&Vault>, value: &str) {
    if let (Some(vault), Some(id)) = (vault, value.strip_prefix(PREFIX)) {
        let _ = vault.remove(id);
    }
}

fn persist(db: &AppDatabase, vault: Option<&Vault>, mut profile: UserProfile, old: Option<&UserProfile>) -> Result<(), String> {
    let mut created = Vec::new();
    let result = (|| {
        for value in [&mut profile.ai_api_key, &mut profile.calendar_ics_url] {
            if value.is_empty() || value.starts_with(PREFIX) {
                continue;
            }
            let vault = vault.ok_or("Защищённое хранилище недоступно")?;
            let id = uuid::Uuid::new_v4().to_string();
            vault.put(&id, value).map_err(|_| "Не удалось сохранить секрет".to_string())?;
            created.push(id.clone());
            if vault.get(&id).ok().flatten().as_deref() != Some(value.as_str()) {
                return Err("Не удалось проверить сохранённый секрет".into());
            }
            *value = format!("{PREFIX}{id}");
        }
        db.save_profile(&profile).map_err(|_| "Не удалось сохранить профиль".to_string())
    })();
    if let Some(vault) = vault {
        if result.is_err() {
            for id in created { let _ = vault.remove(&id); }
        } else if let Some(old) = old {
            if old.ai_api_key != profile.ai_api_key { delete(Some(vault), &old.ai_api_key); }
            if old.calendar_ics_url != profile.calendar_ics_url { delete(Some(vault), &old.calendar_ics_url); }
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::default_fallback_profile;

    #[test]
    fn migrates_existing_secrets_and_keeps_masked_edits_bound_to_provider() {
        let db = AppDatabase::new(":memory:".into()).unwrap();
        let mut profile = default_fallback_profile();
        profile.ai_api_key = "synthetic ai credential".into();
        profile.calendar_ics_url = "https://example.invalid/synthetic.ics".into();
        db.save_profile(&profile).unwrap();
        assert!(save(&db, None, profile).is_err());
        assert_eq!(db.get_profile().unwrap().unwrap().ai_api_key, "synthetic ai credential");

        let vault = Vault::with_store("synthetic.testing", keyring_core::mock::Store::new().unwrap());
        migrate(&db, &vault).unwrap();
        let saved = db.get_profile().unwrap().unwrap();
        assert!(saved.ai_api_key.starts_with(PREFIX));
        assert_eq!(resolve(Some(&vault), &saved.ai_api_key).unwrap(), "synthetic ai credential");
        assert!(db.export_backup().unwrap().profile.ai_api_key.is_empty());

        let mut masked = saved.clone();
        hide(&mut masked);
        save(&db, Some(&vault), masked.clone()).unwrap();
        assert_eq!(db.get_profile().unwrap().unwrap().ai_api_key, saved.ai_api_key);
        masked.ai_base_url = "https://other.invalid".into();
        save(&db, Some(&vault), masked).unwrap();
        assert!(db.get_profile().unwrap().unwrap().ai_api_key.is_empty());
        assert!(resolve(Some(&vault), &saved.ai_api_key).is_err());
    }
}
