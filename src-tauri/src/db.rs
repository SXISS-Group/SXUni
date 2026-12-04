use crate::models::{CacheMetadata, CustomParserConfig, Lesson, LessonNote, SxUniBackup, UserProfile};
use chrono::Local;
use rusqlite::{params, Connection, OptionalExtension, Result};
use std::path::PathBuf;
use std::sync::Mutex;

pub struct AppDatabase {
    pub conn: Mutex<Connection>,
}

impl AppDatabase {
    pub fn new(db_path: PathBuf) -> Result<Self> {
        Self::from_connection(Connection::open(db_path)?)
    }

    fn from_connection(conn: Connection) -> Result<Self> {
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA temp_store = MEMORY;
             PRAGMA foreign_keys = ON;",
        )?;

        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS user_profile (
                id TEXT PRIMARY KEY,
                json_data TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS lessons (
                id TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                day_of_week INTEGER NOT NULL,
                lesson_number INTEGER NOT NULL,
                start_time TEXT NOT NULL,
                end_time TEXT NOT NULL,
                subject TEXT NOT NULL,
                lesson_type TEXT NOT NULL,
                classroom TEXT NOT NULL,
                building TEXT NOT NULL,
                teacher TEXT NOT NULL,
                group_name TEXT NOT NULL,
                subgroup INTEGER NOT NULL,
                week_parity TEXT NOT NULL,
                is_changed INTEGER NOT NULL DEFAULT 0,
                diff_details TEXT,
                note TEXT,
                deadline TEXT,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_lessons_date ON lessons(date);
            CREATE INDEX IF NOT EXISTS idx_lessons_group ON lessons(group_name);

            CREATE TABLE IF NOT EXISTS cache_meta (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                last_sync_timestamp INTEGER NOT NULL,
                last_sync_human TEXT NOT NULL,
                is_offline_fallback INTEGER NOT NULL,
                status_message TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chat_threads (id TEXT PRIMARY KEY, messages TEXT NOT NULL, updated_at INTEGER NOT NULL);

            CREATE TABLE IF NOT EXISTS custom_parsers (
                id TEXT PRIMARY KEY,
                json_data TEXT NOT NULL
            );",
        )?;

        conn.execute_batch(
            "BEGIN;
             CREATE TABLE IF NOT EXISTS lesson_notes (
                lesson_id TEXT PRIMARY KEY,
                note TEXT,
                deadline TEXT,
                updated_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS lan_history (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, action TEXT NOT NULL, scope TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS chat_titles (id TEXT PRIMARY KEY, title TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS notebook_details (
                lesson_id TEXT PRIMARY KEY,
                details TEXT NOT NULL
             );
             INSERT OR IGNORE INTO lesson_notes
                SELECT id, note, deadline, updated_at FROM lessons
                WHERE note IS NOT NULL OR deadline IS NOT NULL;
             UPDATE lessons SET note = NULL, deadline = NULL
                WHERE note IS NOT NULL OR deadline IS NOT NULL;
             COMMIT;",
        )?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn full_reset(&self) -> Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        tx.execute_batch(
            "DELETE FROM lessons;
             DELETE FROM lesson_notes;
             DELETE FROM notebook_details;
             DELETE FROM chat_threads;
             DELETE FROM chat_titles;
             DELETE FROM lan_history;
             DELETE FROM user_profile;
             DELETE FROM cache_meta;
             DELETE FROM custom_parsers;",
        )?;
        tx.commit()
    }

    pub fn get_profile(&self) -> Result<Option<UserProfile>> {
        let conn = self.conn.lock().unwrap();
        Self::read_profile(&conn)
    }

    fn read_profile(conn: &Connection) -> Result<Option<UserProfile>> {
        let mut stmt = conn.prepare("SELECT json_data FROM user_profile LIMIT 1")?;
        let mut rows = stmt.query([])?;
        if let Some(row) = rows.next()? {
            let raw: String = row.get(0)?;
            if let Ok(profile) = serde_json::from_str::<UserProfile>(&raw) {
                return Ok(Some(profile));
            }
        }
        Ok(None)
    }

    pub fn save_profile(&self, profile: &UserProfile) -> Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        Self::write_profile(&tx, profile)?;
        tx.commit()
    }

    fn write_profile(conn: &Connection, profile: &UserProfile) -> Result<()> {
        let raw = serde_json::to_string(profile).map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?;
        conn.execute("DELETE FROM user_profile", [])?;
        conn.execute(
            "INSERT INTO user_profile (id, json_data, updated_at) VALUES (?1, ?2, ?3)",
            params![profile.id, raw, profile.updated_at],
        )?;
        Ok(())
    }

    pub fn get_lessons(&self) -> Result<Vec<Lesson>> {
        let conn = self.conn.lock().unwrap();
        Self::read_lessons(&conn)
    }

    fn read_lessons(conn: &Connection) -> Result<Vec<Lesson>> {
        let mut stmt = conn.prepare(
            "SELECT l.id, date, day_of_week, lesson_number, start_time, end_time,
                    subject, lesson_type, classroom, building, teacher, group_name,
                    subgroup, week_parity, is_changed, diff_details, n.note, n.deadline,
                    MAX(l.updated_at, COALESCE(n.updated_at, l.updated_at))
             FROM lessons l LEFT JOIN lesson_notes n ON n.lesson_id = l.id
             ORDER BY date ASC, start_time ASC, lesson_number ASC",
        )?;

        let iter = stmt.query_map([], |row| {
            Ok(Lesson {
                id: row.get(0)?,
                date: row.get(1)?,
                day_of_week: row.get(2)?,
                lesson_number: row.get(3)?,
                start_time: row.get(4)?,
                end_time: row.get(5)?,
                subject: row.get(6)?,
                lesson_type: row.get(7)?,
                classroom: row.get(8)?,
                building: row.get(9)?,
                teacher: row.get(10)?,
                group_name: row.get(11)?,
                subgroup: row.get(12)?,
                week_parity: row.get(13)?,
                is_changed: row.get::<_, i32>(14)? != 0,
                diff_details: row.get(15)?,
                note: row.get(16)?,
                deadline: row.get(17)?,
                updated_at: row.get(18)?,
            })
        })?;

        let mut list = Vec::new();
        for item in iter {
            list.push(item?);
        }
        Ok(list)
    }

    /// Сохраняет новое расписание с защитой от падения сайта вуза и Diff-детектором изменений.
    /// Сохраняет локальные записи и кэш других групп.
    pub fn save_lessons_with_diff(
        &self,
        incoming: &[Lesson],
        is_offline: bool,
        status_msg: &str,
    ) -> Result<CacheMetadata> {
        self.save_schedule_with_coverage(incoming, is_offline, status_msg, "", "", &[])
    }

    pub fn save_schedule_with_coverage(
        &self, incoming: &[Lesson], is_offline: bool, status_msg: &str,
        group: &str, provider: &str, empty_days: &[String],
    ) -> Result<CacheMetadata> {
        self.save_schedule(incoming, is_offline, status_msg, group, provider, empty_days, None)?
            .ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    pub(crate) fn save_refreshed_schedule(
        &self, profile: &UserProfile, incoming: &[Lesson], offline: bool, status: &str, empty_days: &[String],
    ) -> Result<Option<CacheMetadata>> {
        self.save_schedule(incoming, offline, status, &profile.group_name, &profile.uni_provider, empty_days, Some(profile))
    }

    fn save_schedule(
        &self, incoming: &[Lesson], is_offline: bool, status_msg: &str,
        group: &str, provider: &str, empty_days: &[String], expected: Option<&UserProfile>,
    ) -> Result<Option<CacheMetadata>> {
        let mut guard = self.conn.lock().unwrap();
        let conn = guard.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        if let Some(expected) = expected {
            let current = Self::read_profile(&conn)?;
            if !current.is_some_and(|p| p.group_name == expected.group_name
                && p.uni_provider == expected.uni_provider && p.uni_endpoint == expected.uni_endpoint
                && p.schedule_refresh_minutes == expected.schedule_refresh_minutes) {
                return Ok(None);
            }
        }
        for day in empty_days {
            match provider {
                "tsuab" => {
                    conn.execute("DELETE FROM lessons WHERE date = ?1 AND group_name = ?2 AND id LIKE 'tsuab-%'", params![day, group])?;
                }
                "spbstu" | "kuzstu" => {
                    let retained: std::collections::HashSet<_> = incoming.iter().filter(|lesson| &lesson.date == day)
                        .map(|lesson| lesson.id.as_str()).collect();
                    let mut query = conn.prepare("SELECT id FROM lessons WHERE date = ?1 AND group_name = ?2 AND id LIKE ?3")?;
                    let ids = query.query_map(params![day, group, format!("{provider}:%")], |row| row.get::<_, String>(0))?
                        .collect::<Result<Vec<_>>>()?;
                    for id in ids.into_iter().filter(|id| !retained.contains(id.as_str())) {
                        conn.execute("DELETE FROM lessons WHERE id = ?1", [id])?;
                    }
                }
                _ => {}
            }
        }
        let existing = Self::read_lessons(&conn)?;
        let now_ts = Local::now().timestamp();
        let now_human = Local::now().format("%d.%m.%Y %H:%M").to_string();

        if incoming.is_empty() && empty_days.is_empty() {
            let (last_sync, last_sync_human) = conn.query_row(
                "SELECT last_sync_timestamp, last_sync_human FROM cache_meta WHERE id = 1",
                [],
                |row| Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?)),
            ).optional()?.unwrap_or((0, String::new()));
            conn.execute(
                "INSERT OR REPLACE INTO cache_meta VALUES (1, ?1, ?2, ?3, ?4)",
                params![last_sync, last_sync_human, is_offline, status_msg],
            )?;
            conn.commit()?;
            let changed_count = existing.iter().filter(|l| l.is_changed).count();
            return Ok(Some(CacheMetadata {
                last_sync_timestamp: last_sync,
                last_sync_human,
                is_offline_fallback: is_offline,
                status_message: status_msg.to_string(),
                changed_lessons_count: changed_count,
            }));
        }


        let mut changed_count = 0usize;

        let mut matched_ids = std::collections::HashSet::new();
        for new_lesson in incoming {
            if new_lesson.id.starts_with("tsuab-")
                && new_lesson.diff_details.as_deref() == Some(crate::providers::TSUAB_CANCELLATION)
            {
                let mut matches = existing.iter().filter(|old| {
                    old.id.starts_with("tsuab-")
                        && old.group_name == new_lesson.group_name
                        && old.date == new_lesson.date
                        && old.start_time == new_lesson.start_time
                        && old.subject == new_lesson.subject
                        && (old.subgroup == 0 || old.subgroup == new_lesson.subgroup)
                });
                if let Some(old) = matches.next().filter(|_| matches.next().is_none()) {
                    conn.execute(
                        "UPDATE lessons SET is_changed = 1, diff_details = ?1, updated_at = ?2 WHERE id = ?3",
                        params![crate::providers::TSUAB_CANCELLATION, now_ts, old.id],
                    )?;
                    matched_ids.insert(old.id.clone());
                    changed_count += 1;
                }
                continue;
            }
            let mut candidates = existing.iter().filter(|old| {
                old.id.starts_with("tsuab-") && new_lesson.id.starts_with("tsuab-")
                    && !matched_ids.contains(&old.id)
                    && old.date == new_lesson.date
                    && old.lesson_number == new_lesson.lesson_number
                    && old.group_name == new_lesson.group_name
                    && (old.subgroup == new_lesson.subgroup || old.subgroup == 0)
                    && subgroup_label(&old.subject) == subgroup_label(&new_lesson.subject)
            });

            let first = candidates.next();
            let prev = if !new_lesson.id.starts_with("tsuab-") || candidates.next().is_some() {
                existing.iter().find(|old| !matched_ids.contains(&old.id)
                    && old.group_name == new_lesson.group_name
                    && old.id == new_lesson.id)
            } else {
                first
            };
            let mut is_changed = false;
            let mut diff_text: Option<String> = None;
            let mut lesson_id = new_lesson.id.clone();
            if new_lesson.id.starts_with("tsuab-") && existing.iter().any(|old| {
                old.id == new_lesson.id && prev.map(|candidate| &candidate.id) != Some(&old.id)
            }) {
                lesson_id = format!("tsuab-stable-{}", uuid::Uuid::new_v4());
            }

            if let Some(old) = prev {
                lesson_id = old.id.clone();
                matched_ids.insert(old.id.clone());

                let mut changes = Vec::new();
                if old.classroom != new_lesson.classroom {
                    changes.push(format!("Ауд: {} -> {}", old.classroom, new_lesson.classroom));
                }
                if old.start_time != new_lesson.start_time || old.end_time != new_lesson.end_time {
                    changes.push(format!("Время: {}–{} → {}–{}", old.start_time, old.end_time, new_lesson.start_time, new_lesson.end_time));
                }
                if old.building != new_lesson.building {
                    changes.push(format!("Корпус: {} → {}", old.building, new_lesson.building));
                }
                if old.lesson_type != new_lesson.lesson_type {
                    changes.push(format!("Тип: {} → {}", old.lesson_type, new_lesson.lesson_type));
                }
                if old.teacher != new_lesson.teacher {
                    changes.push(format!("Препод: {} -> {}", old.teacher, new_lesson.teacher));
                }
                if old.subject != new_lesson.subject {
                    changes.push(format!("Предмет: {} -> {}", old.subject, new_lesson.subject));
                }

                if !changes.is_empty() {
                    is_changed = true;
                    diff_text = Some(changes.join(" | "));
                    changed_count += 1;
                }
            }

            conn.execute(
                "INSERT OR REPLACE INTO lessons (
                    id, date, day_of_week, lesson_number, start_time, end_time,
                    subject, lesson_type, classroom, building, teacher, group_name,
                    subgroup, week_parity, is_changed, diff_details, note, deadline, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)",
                params![
                    lesson_id,
                    new_lesson.date,
                    new_lesson.day_of_week,
                    new_lesson.lesson_number,
                    new_lesson.start_time,
                    new_lesson.end_time,
                    new_lesson.subject,
                    new_lesson.lesson_type,
                    new_lesson.classroom,
                    new_lesson.building,
                    new_lesson.teacher,
                    new_lesson.group_name,
                    new_lesson.subgroup,
                    new_lesson.week_parity,
                    if is_changed { 1 } else { 0 },
                    diff_text,
                    Option::<String>::None,
                    Option::<String>::None,
                    now_ts
                ],
            )?;
        }

        conn.execute(
            "INSERT OR REPLACE INTO cache_meta (id, last_sync_timestamp, last_sync_human, is_offline_fallback, status_message)
             VALUES (1, ?1, ?2, ?3, ?4)",
            params![now_ts, now_human, if is_offline { 1 } else { 0 }, status_msg],
        )?;

        conn.commit()?;
        Ok(Some(CacheMetadata {
            last_sync_timestamp: now_ts,
            last_sync_human: now_human,
            is_offline_fallback: is_offline,
            status_message: status_msg.to_string(),
            changed_lessons_count: changed_count,
        }))
    }

    pub fn upsert_single_lesson(&self, lesson: &Lesson) -> Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        Self::write_lesson(&tx, lesson)?;
        if lesson.note.is_some() || lesson.deadline.is_some() {
            Self::write_note(&tx, &LessonNote {
                details: None,
                lesson_id: lesson.id.clone(),
                note: lesson.note.clone(),
                deadline: lesson.deadline.clone(),
                updated_at: lesson.updated_at,
            }, false)?;
        }
        tx.commit()
    }

    fn write_lesson(conn: &Connection, lesson: &Lesson) -> Result<()> {
        conn.execute(
            "INSERT OR REPLACE INTO lessons (
                id, date, day_of_week, lesson_number, start_time, end_time,
                subject, lesson_type, classroom, building, teacher, group_name,
                subgroup, week_parity, is_changed, diff_details, note, deadline, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)",
            params![
                lesson.id,
                lesson.date,
                lesson.day_of_week,
                lesson.lesson_number,
                lesson.start_time,
                lesson.end_time,
                lesson.subject,
                lesson.lesson_type,
                lesson.classroom,
                lesson.building,
                lesson.teacher,
                lesson.group_name,
                lesson.subgroup,
                lesson.week_parity,
                if lesson.is_changed { 1 } else { 0 },
                lesson.diff_details,
                Option::<String>::None,
                Option::<String>::None,
                lesson.updated_at
            ],
        )?;
        Ok(())
    }

    pub fn delete_lesson(&self, lesson_id: &str) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM lessons WHERE id = ?1", params![lesson_id])?;
        Ok(())
    }

    pub fn update_note_and_deadline(
        &self,
        lesson_id: &str,
        note: Option<String>,
        deadline: Option<String>,
    ) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        let exists = conn.query_row("SELECT 1 FROM lessons WHERE id = ?1", [lesson_id], |_| Ok(()));
        exists?;
        Self::write_note(&conn, &LessonNote {
            details: None,
            lesson_id: lesson_id.to_string(),
            note,
            deadline,
            updated_at: Local::now().timestamp(),
        }, true)
    }

    fn write_note(conn: &Connection, note: &LessonNote, force: bool) -> Result<()> {
        let written = conn.execute(
            "INSERT INTO lesson_notes VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(lesson_id) DO UPDATE SET note = excluded.note,
                deadline = excluded.deadline, updated_at = CASE WHEN ?5
                  THEN MAX(excluded.updated_at, lesson_notes.updated_at + 1)
                  ELSE excluded.updated_at END
             WHERE ?5 OR excluded.updated_at > lesson_notes.updated_at",
            params![note.lesson_id, note.note, note.deadline, note.updated_at, force],
        )?;
        if let Some(details) = note.details.as_ref().filter(|_| written > 0) {
            let raw = serde_json::to_string(details)
                .map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?;
            conn.execute(
                "INSERT INTO notebook_details VALUES (?1, ?2)
                 ON CONFLICT(lesson_id) DO UPDATE SET details = excluded.details",
                params![note.lesson_id, raw],
            )?;
        } else if written > 0 && note.note.is_none() && note.deadline.is_none() {
            conn.execute("DELETE FROM notebook_details WHERE lesson_id = ?1", [&note.lesson_id])?;
        }
        Ok(())
    }

    pub fn get_cache_meta(&self) -> Result<CacheMetadata> {
        let lessons = self.get_lessons().unwrap_or_default();
        let changed_count = lessons.iter().filter(|l| l.is_changed).count();
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT last_sync_timestamp, last_sync_human, is_offline_fallback, status_message
             FROM cache_meta WHERE id = 1",
        )?;
        let mut rows = stmt.query([])?;
        if let Some(row) = rows.next()? {
            return Ok(CacheMetadata {
                last_sync_timestamp: row.get(0)?,
                last_sync_human: row.get(1)?,
                is_offline_fallback: row.get::<_, i32>(2)? != 0,
                status_message: row.get(3)?,
                changed_lessons_count: changed_count,
            });
        }
        Ok(CacheMetadata {
            last_sync_timestamp: 0,
            last_sync_human: "Локальный режим".to_string(),
            is_offline_fallback: false,
            status_message: "Ожидание первой синхронизации".to_string(),
            changed_lessons_count: changed_count,
        })
    }

    pub fn save_custom_parser(&self, cfg: &CustomParserConfig) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        Self::write_parser(&conn, cfg)
    }

    fn write_parser(conn: &Connection, cfg: &CustomParserConfig) -> Result<()> {
        let raw = serde_json::to_string(cfg).map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?;
        conn.execute(
            "INSERT OR REPLACE INTO custom_parsers (id, json_data) VALUES (?1, ?2)",
            params![cfg.id, raw],
        )?;
        Ok(())
    }

    pub fn get_custom_parsers(&self) -> Result<Vec<CustomParserConfig>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT json_data FROM custom_parsers")?;
        let iter = stmt.query_map([], |row| {
            let s: String = row.get(0)?;
            Ok(s)
        })?;
        let mut out = Vec::new();
        for item in iter.flatten() {
            if let Ok(parsed) = serde_json::from_str::<CustomParserConfig>(&item) {
                out.push(parsed);
            }
        }
        Ok(out)
    }

    pub fn record_lan_exchange(&self, action: &str, scope: &str) -> Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        tx.execute("INSERT INTO lan_history (at, action, scope) VALUES (?1, ?2, ?3)",
            params![Local::now().timestamp_millis(), action, scope])?;
        tx.execute("DELETE FROM lan_history WHERE id NOT IN (SELECT id FROM lan_history ORDER BY id DESC LIMIT 50)", [])?;
        tx.commit()
    }

    pub fn list_lan_history(&self) -> Result<Vec<(i64, String, String)>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT at, action, scope FROM lan_history ORDER BY id DESC")?;
        let rows = stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
        rows.collect()
    }

    pub fn list_chat_threads(&self) -> Result<Vec<crate::models::ChatThread>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT c.id, c.messages, t.title FROM chat_threads c LEFT JOIN chat_titles t ON t.id = c.id ORDER BY c.updated_at DESC LIMIT 50")?;
        let rows = stmt.query_map([], |row| {
            let json: String = row.get(1)?;
            let messages = serde_json::from_str(&json).map_err(|error| rusqlite::Error::FromSqlConversionFailure(1, rusqlite::types::Type::Text, Box::new(error)))?;
            Ok(crate::models::ChatThread { id: row.get(0)?, title: row.get(2)?, messages })
        })?;
        rows.collect()
    }

    pub fn write_chat_thread(&self, thread: &crate::models::ChatThread) -> Result<()> {
        let messages = serde_json::to_string(&thread.messages).map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?;
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        tx.execute("INSERT OR REPLACE INTO chat_threads VALUES (?1, ?2, ?3)", params![thread.id, messages, Local::now().timestamp_millis()])?;
        if let Some(title) = &thread.title {
            let title: String = title.trim().chars().take(100).collect();
            if title.is_empty() {
                tx.execute("DELETE FROM chat_titles WHERE id = ?1", [&thread.id])?;
            } else {
                tx.execute("INSERT OR REPLACE INTO chat_titles VALUES (?1, ?2)", params![thread.id, title])?;
            }
        }
        tx.commit()
    }

    pub fn delete_chat_thread(&self, id: &str) -> Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM chat_threads WHERE id = ?1", [id])?;
        tx.execute("DELETE FROM chat_titles WHERE id = ?1", [id])?;
        tx.commit()
    }

    pub fn list_notes(&self) -> Result<Vec<LessonNote>> {
        let conn = self.conn.lock().unwrap();
        Self::read_notes(&conn, true)
    }

    fn read_notes(conn: &Connection, visible_only: bool) -> Result<Vec<LessonNote>> {
        let mut statement = conn.prepare(
            "SELECT n.lesson_id, n.note, n.deadline, n.updated_at, d.details
             FROM lesson_notes n LEFT JOIN notebook_details d USING (lesson_id)
             WHERE NOT ?1 OR COALESCE(n.note, '') <> '' OR COALESCE(n.deadline, '') <> ''
                OR d.details IS NOT NULL
             ORDER BY n.updated_at DESC, n.lesson_id",
        )?;
        let rows = statement.query_map([visible_only], |row| {
            let details = row.get::<_, Option<String>>(4)?.map(|raw| serde_json::from_str(&raw))
                .transpose().map_err(|error| rusqlite::Error::FromSqlConversionFailure(
                    4, rusqlite::types::Type::Text, Box::new(error),
                ))?;
            Ok(LessonNote {
                lesson_id: row.get(0)?,
                note: row.get(1)?,
                deadline: row.get(2)?,
                updated_at: row.get(3)?,
                details,
            })
        })?;
        rows.collect()
    }

    pub fn save_notebook_note(
        &self, id: Option<String>, body: String, deadline: Option<String>,
        details: Option<crate::models::NotebookDetails>,
    ) -> Result<String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        let id = match id {
            Some(id) if id.strip_prefix("notebook:").is_some_and(|suffix| uuid::Uuid::parse_str(suffix).is_ok()) => id,
            Some(id) => {
                tx.query_row("SELECT 1 FROM lessons WHERE id = ?1 UNION SELECT 1 FROM lesson_notes WHERE lesson_id = ?1", [&id], |_| Ok(()))?;
                id
            }
            None => format!("notebook:{}", uuid::Uuid::new_v4()),
        };
        if let Some(date) = &deadline {
            if chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").is_err() {
                let unchanged = tx.query_row(
                    "SELECT 1 FROM lesson_notes WHERE lesson_id = ?1 AND deadline = ?2",
                    params![id, date], |_| Ok(()),
                ).optional()?.is_some();
                if !unchanged {
                    return Err(rusqlite::Error::InvalidParameterName("Укажи корректную дату дедлайна".into()));
                }
            }
        }
        Self::write_note(&tx, &LessonNote {
            details,
            lesson_id: id.clone(),
            note: Some(body),
            deadline,
            updated_at: Local::now().timestamp(),
        }, true)?;
        tx.commit()?;
        Ok(id)
    }

    pub fn delete_notebook_note(&self, id: &str) -> Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        tx.query_row("SELECT 1 FROM lesson_notes WHERE lesson_id = ?1", [id], |_| Ok(()))?;
        Self::write_note(&tx, &LessonNote {
            lesson_id: id.to_owned(), note: None, deadline: None, details: None,
            updated_at: Local::now().timestamp(),
        }, true)?;
        tx.commit()
    }

    pub fn export_backup(&self) -> Result<SxUniBackup> {
        let mut profile = self.get_profile()?.unwrap_or_else(default_fallback_profile);
        profile.ai_api_key.clear();
        profile.calendar_ics_url.clear();
        let lessons = self.get_lessons()?;
        let custom_parsers = self.get_custom_parsers()?;
        let conn = self.conn.lock().unwrap();
        let notes = Self::read_notes(&conn, false)?;
        Ok(SxUniBackup {
            version: "1.1.0".to_string(),
            exported_at: Local::now().timestamp(),
            device_name: format!("SXUni-{}", profile.user_name),
            profile,
            lessons,
            custom_parsers,
            notes,
        })
    }

    pub fn apply_backup(&self, backup: &SxUniBackup, merge: bool) -> Result<()> {
        self.apply_scoped_backup(backup, merge, true)
    }

    pub(crate) fn apply_scoped_backup(&self, backup: &SxUniBackup, merge: bool, settings: bool) -> Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        if backup.version != "1.1.0" {
            return Err(rusqlite::Error::InvalidParameterName("Неподдерживаемая версия .sxuni".to_string()));
        }
        let mut ids = std::collections::HashSet::new();
        for lesson in &backup.lessons {
            if lesson.id.is_empty() || !ids.insert(&lesson.id)
                || chrono::NaiveDate::parse_from_str(&lesson.date, "%Y-%m-%d").is_err()
                || chrono::NaiveTime::parse_from_str(&lesson.start_time, "%H:%M").is_err()
                || chrono::NaiveTime::parse_from_str(&lesson.end_time, "%H:%M").is_err()
            {
                return Err(rusqlite::Error::InvalidParameterName("Некорректное занятие в .sxuni".to_string()));
            }
        }
        let current = Self::read_profile(&tx)?;
        if settings && (!merge || current.as_ref().map_or(true, |local| backup.profile.updated_at > local.updated_at)) {
            let mut profile = backup.profile.clone();
            profile.ai_api_key = current.as_ref().filter(|local| {
                local.ai_provider == profile.ai_provider && local.ai_base_url == profile.ai_base_url
            }).map_or_else(String::new, |local| local.ai_api_key.clone());
            profile.calendar_ics_url = current.as_ref().map_or_else(String::new, |local| local.calendar_ics_url.clone());
            Self::write_profile(&tx, &profile)?;
        }
        if !merge {
            tx.execute("DELETE FROM lessons", [])?;
        }
        for lesson in &backup.lessons {
            let current_timestamp = tx.query_row(
                "SELECT updated_at FROM lessons WHERE id = ?1",
                [&lesson.id],
                |row| row.get::<_, i64>(0),
            ).optional()?;
            if current_timestamp.map_or(true, |timestamp| lesson.updated_at > timestamp) {
                Self::write_lesson(&tx, lesson)?;
            }
        }
        if backup.notes.is_empty() {
            for lesson in &backup.lessons {
                if lesson.note.is_some() || lesson.deadline.is_some() {
                    Self::write_note(&tx, &LessonNote {
                        details: None,
                        lesson_id: lesson.id.clone(),
                        note: lesson.note.clone(),
                        deadline: lesson.deadline.clone(),
                        updated_at: lesson.updated_at,
                    }, false)?;
                }
            }
        } else {
            for note in &backup.notes {
                Self::write_note(&tx, note, false)?;
            }
        }
        for parser in &backup.custom_parsers {
            Self::write_parser(&tx, parser)?;
        }
        tx.commit()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lesson(id: &str, date: &str, subject: &str) -> Lesson {
        Lesson {
            id: id.into(), date: date.into(), day_of_week: 1, lesson_number: 1,
            start_time: "08:20".into(), end_time: "09:55".into(), subject: subject.into(),
            lesson_type: "lecture".into(), classroom: "101".into(), building: "A".into(),
            teacher: "Test".into(), group_name: "Synthetic".into(), subgroup: 0,
            week_parity: "all".into(), is_changed: false, diff_details: None,
            note: None, deadline: None, updated_at: 1,
        }
    }

    #[test]
    fn deleted_notes_are_hidden_and_reject_stale_backups_on_both_devices() {
        let local = AppDatabase::new(":memory:".into()).unwrap();
        let peer = AppDatabase::new(":memory:".into()).unwrap();
        local.upsert_single_lesson(&lesson("lesson-a", "2026-11-23", "Math")).unwrap();
        local.update_note_and_deadline("lesson-a", Some("legacy".into()), Some("До пятницы".into())).unwrap();
        local.save_notebook_note(
            Some("lesson-a".into()), "updated".into(), Some("До пятницы".into()),
            Some(crate::models::NotebookDetails { title: "Test".into(), ..Default::default() }),
        ).unwrap();
        let stale = local.export_backup().unwrap();
        peer.apply_backup(&stale, true).unwrap();
        local.delete_notebook_note("lesson-a").unwrap();
        local.apply_backup(&stale, true).unwrap();
        peer.apply_backup(&local.export_backup().unwrap(), true).unwrap();
        for db in [&local, &peer] {
            assert!(db.list_notes().unwrap().is_empty());
            let lessons = db.get_lessons().unwrap();
            assert!(lessons[0].note.is_none() && lessons[0].deadline.is_none());
        }
    }

    #[test]
    fn notebook_entries_survive_backup_and_linked_edits_keep_the_same_key() {
        let local = AppDatabase::new(":memory:".into()).unwrap();
        let receiver = AppDatabase::new(":memory:".into()).unwrap();
        local.upsert_single_lesson(&lesson("lesson-a", "2026-11-23", "Math")).unwrap();
        local.update_note_and_deadline("lesson-a", Some("before".into()), None).unwrap();
        local.save_notebook_note(Some("lesson-a".into()), "linked".into(), None, None).unwrap();
        let standalone = local.save_notebook_note(None, "independent".into(), Some("2026-12-01".into()), Some(crate::models::NotebookDetails { pinned: true, ..Default::default() })).unwrap();
        assert!(standalone.starts_with("notebook:"));
        let backup = local.export_backup().unwrap();
        receiver.apply_backup(&backup, true).unwrap();
        let notes = receiver.list_notes().unwrap();
        assert_eq!(notes.len(), 2);
        assert!(notes.iter().any(|note| note.lesson_id == standalone && note.deadline.as_deref() == Some("2026-12-01")));
        assert_eq!(notes.iter().find(|note| note.lesson_id == standalone).unwrap().details.as_ref().unwrap().pinned, true);
        assert_eq!(receiver.get_lessons().unwrap()[0].note.as_deref(), Some("linked"));
    }

    #[test]
    fn scoped_exchange_excludes_unselected_data_and_preserves_receiver_settings() {
        let local = AppDatabase::new(":memory:".into()).unwrap();
        let receiver = AppDatabase::new(":memory:".into()).unwrap();
        local.upsert_single_lesson(&lesson("lesson-a", "2026-11-23", "Math")).unwrap();
        local.update_note_and_deadline("lesson-a", Some("private text".into()), Some("2026-11-24".into())).unwrap();
        let mut backup = local.export_backup().unwrap();
        crate::sync::SyncScope::parse("schedule").unwrap().limit(&mut backup);
        assert!(backup.notes.is_empty());
        assert_eq!(backup.device_name, "SXUni");
        assert!(backup.lessons[0].note.is_none());
        assert!(backup.lessons[0].deadline.is_none());
        receiver.apply_scoped_backup(&backup, true, false).unwrap();
        assert_eq!(receiver.get_lessons().unwrap().len(), 1);
        assert!(receiver.get_profile().unwrap().is_none());
    }

    #[test]
    fn private_chat_threads_are_local_and_removed_by_reset() {
        let db = AppDatabase::new(":memory:".into()).unwrap();
        db.write_chat_thread(&crate::models::ChatThread {
            id: "synthetic".into(),
            title: Some("Синтетический чат".into()),
            messages: vec![crate::models::AiChatMessage { role: "user".into(), content: "private thread fixture".into() }],
        }).unwrap();
        assert_eq!(db.list_chat_threads().unwrap().len(), 1);
        assert!(!serde_json::to_string(&db.export_backup().unwrap()).unwrap().contains("private thread fixture"));
        db.full_reset().unwrap();
        assert!(db.list_chat_threads().unwrap().is_empty());
    }

    #[test]
    fn migrates_existing_lesson_notes() {
        let first = AppDatabase::new(":memory:".into()).unwrap();
        first.upsert_single_lesson(&lesson("legacy", "2026-11-23", "Math")).unwrap();
        let conn = first.conn.into_inner().unwrap();
        conn.execute_batch(
            "DROP TABLE lesson_notes;
             UPDATE lessons SET note='legacy note', deadline='2026-12-01' WHERE id='legacy';"
        ).unwrap();

        let migrated = AppDatabase::from_connection(conn).unwrap();
        let lessons = migrated.get_lessons().unwrap();
        assert_eq!(lessons[0].note.as_deref(), Some("legacy note"));
        assert_eq!(lessons[0].deadline.as_deref(), Some("2026-12-01"));
        migrated.delete_lesson("legacy").unwrap();
        assert_eq!(migrated.export_backup().unwrap().notes.len(), 1);
    }

    #[test]
    fn point_cancellation_preserves_lesson_id_and_note() {
        let db = AppDatabase::new(":memory:".into()).unwrap();
        let original = lesson("tsuab-a", "2026-11-23", "Math");
        db.upsert_single_lesson(&original).unwrap();
        db.update_note_and_deadline("tsuab-a", Some("synthetic note".into()), None).unwrap();
        let mut cancelled = original.clone();
        cancelled.diff_details = Some(crate::providers::TSUAB_CANCELLATION.into());
        db.save_lessons_with_diff(&[cancelled], false, "").unwrap();
        let lessons = db.get_lessons().unwrap();
        assert_eq!(lessons.len(), 1);
        assert!(lessons[0].is_changed);
        assert_eq!(lessons[0].note.as_deref(), Some("synthetic note"));
        db.save_lessons_with_diff(&[original], false, "").unwrap();
        let lessons = db.get_lessons().unwrap();
        assert!(lessons[0].diff_details.is_none());
        assert_eq!(lessons[0].note.as_deref(), Some("synthetic note"));
    }

    #[test]
    fn confirmed_empty_day_preserves_manual_rows_and_detached_notes() {
        let db = AppDatabase::new(":memory:".into()).unwrap();
        db.upsert_single_lesson(&lesson("tsuab-a", "2026-11-23", "Math")).unwrap();
        db.upsert_single_lesson(&lesson("tsuab-b", "2026-11-24", "Math")).unwrap();
        db.upsert_single_lesson(&lesson("manual-a", "2026-11-23", "Manual")).unwrap();
        db.update_note_and_deadline("tsuab-a", Some("synthetic note".into()), None).unwrap();
        db.save_schedule_with_coverage(&[], true, "", "Synthetic", "tsuab", &["2026-11-23".into()]).unwrap();
        let lessons = db.get_lessons().unwrap();
        assert_eq!(lessons.len(), 2);
        assert!(lessons.iter().any(|item| item.id == "manual-a"));
        assert!(lessons.iter().any(|item| item.id == "tsuab-b"));
        assert_eq!(db.export_backup().unwrap().notes.len(), 1);
    }

    #[test]
    fn refresh_retains_other_weeks_and_subgroup_notes() {
        let db = AppDatabase::new(":memory:".into()).unwrap();
        let first = lesson("tsuab-a", "2026-11-23", "Math (подгр. 1)");
        let second = lesson("tsuab-b", "2026-11-23", "Math (подгр. 2)");
        let future = lesson("tsuab-c", "2026-11-30", "Physics");
        db.save_lessons_with_diff(&[first.clone(), second.clone(), future], false, "").unwrap();
        db.update_note_and_deadline("tsuab-b", Some("synthetic note".into()), None).unwrap();
        let mut changed = second;
        changed.id = "tsuab-a".into();
        changed.classroom = "205".into();
        db.save_lessons_with_diff(&[changed], true, "").unwrap();
        let schedule = db.get_lessons().unwrap();
        assert_eq!(schedule.len(), 3);
        assert!(schedule.iter().any(|lesson| lesson.id == "tsuab-b" &&
            lesson.note.as_deref() == Some("synthetic note") && lesson.is_changed));
        assert!(schedule.iter().any(|lesson| lesson.id == first.id && lesson.note.is_none()));
    }

    #[test]
    fn failed_schedule_refresh_preserves_cached_lessons_and_last_success() {
        let db = AppDatabase::new(":memory:".into()).unwrap();
        let mut profile = default_fallback_profile();
        profile.uni_provider = "tsuab".into();
        db.save_profile(&profile).unwrap();
        let mut cached = lesson("tsuab-cached", "2026-11-23", "Math");
        cached.group_name = profile.group_name.clone();
        let success = db.save_refreshed_schedule(&profile, &[cached], false, "Online", &[])
            .unwrap().unwrap();
        db.update_note_and_deadline("tsuab-cached", Some("synthetic note".into()), None).unwrap();

        let fallback = db.save_refreshed_schedule(&profile, &[], true, "Network unavailable", &[])
            .unwrap().unwrap();

        assert!(fallback.is_offline_fallback);
        assert_eq!(fallback.last_sync_timestamp, success.last_sync_timestamp);
        assert_eq!(fallback.last_sync_human, success.last_sync_human);
        let lessons = db.get_lessons().unwrap();
        assert_eq!(lessons.len(), 1);
        assert_eq!(lessons[0].id, "tsuab-cached");
        assert_eq!(lessons[0].note.as_deref(), Some("synthetic note"));
    }

    #[test]
    fn backup_omits_secrets_and_older_notes_do_not_win() {
        let db = AppDatabase::new(":memory:".into()).unwrap();
        let mut profile = default_fallback_profile();
        profile.ai_api_key = "synthetic".into();
        profile.calendar_ics_url = "https://example.invalid/private".into();
        db.save_profile(&profile).unwrap();
        db.upsert_single_lesson(&lesson("manual-a", "2026-11-23", "Math")).unwrap();
        db.update_note_and_deadline("manual-a", Some("local".into()), None).unwrap();
        let mut backup = db.export_backup().unwrap();
        assert!(backup.profile.ai_api_key.is_empty());
        assert!(backup.profile.calendar_ics_url.is_empty());
        backup.notes[0].note = Some("older".into());
        backup.notes[0].updated_at = 1;
        db.apply_backup(&backup, true).unwrap();
        assert_eq!(db.get_lessons().unwrap()[0].note.as_deref(), Some("local"));
    }
}

fn subgroup_label(subject: &str) -> Option<&str> {
    subject.rsplit_once("(подгр. ")?.1.strip_suffix(')')
}

pub fn default_fallback_profile() -> UserProfile {
    UserProfile {
        id: "default".to_string(),
        user_name: "Пользователь".to_string(),
        user_gender: "Мужской".to_string(),
        address_mode: "на ты".to_string(),
        ai_persona: "akriya".to_string(),
        custom_system_prompt: String::new(),
        uni_provider: "tsuab".to_string(),
        uni_name: "ТГАСУ".to_string(),
        uni_endpoint: String::new(),
        group_name: String::new(),
        subgroup: 0,
        theme_id: "lavender_glass".to_string(),
        custom_accent: "#B892FF".to_string(),
        custom_bg: "#09080F".to_string(),
        glow_intensity: 0.8,
        card_radius: 22,
        saved_theme_presets: Vec::new(),
        ai_response_length: "medium".to_string(),
        ai_calendar_enabled: false,
        calendar_ics_url: String::new(),
        weather_city: String::new(),
        weather_lat: None,
        weather_lon: None,
        notify_before_start: false,
        notify_windows: false,
        app_update_auto_check: false,
        app_update_preview: false,
        schedule_refresh_minutes: None,
        schedule_refresh_focus: false,
        quiet_hours_start: None,
        quiet_hours_end: None,
        notify_start_mins: 10,
        notify_before_end: false,
        notify_end_mins: 5,
        live_notification_enabled: false,
        live_alerts_island_enabled: false,
        live_timer_mode: "10min".to_string(),
        haptics_enabled: true,
        ai_provider: "openrouter".to_string(),
        ai_api_key: String::new(),
        ai_model: "deepseek/deepseek-chat".to_string(),
        ai_base_url: "https://openrouter.ai/api/v1".to_string(),
        custom_presets: Vec::new(),
        updated_at: Local::now().timestamp(),
    }
}
