use serde::Deserialize;

#[derive(Deserialize)]
struct Project { github_organization: String, github_repository: String }

#[tauri::command]
pub async fn check_release_metadata() -> Result<Option<serde_json::Value>, String> {
    let project: Project = serde_json::from_str(include_str!("../../release-config.json"))
        .map_err(|error| error.to_string())?;
    let client = reqwest::Client::builder().user_agent("SXUni")
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(10))
        .build().map_err(|error| error.to_string())?;
    let response = client.get(format!("https://api.github.com/repos/{}/{}/releases/latest",
        project.github_organization, project.github_repository)).send().await
        .map_err(|error| if error.is_timeout() { "GitHub не ответил вовремя" } else { "Не удалось связаться с GitHub" })?;
    if response.status() == reqwest::StatusCode::NOT_FOUND { return Ok(None); }
    let body: serde_json::Value = response.error_for_status().map_err(|error| error.to_string())?
        .json().await.map_err(|error| error.to_string())?;
    if body["draft"] != false || body["prerelease"] != false { return Ok(None); }
    let Some(tag) = body["tag_name"].as_str() else { return Err("GitHub вернул релиз без версии".into()) };
    Ok(Some(serde_json::json!({ "tag": tag, "notes": body["body"].as_str().unwrap_or_default(),
        "assets": body["assets"].as_array().into_iter().flatten().map(|asset| {
            serde_json::json!({ "name": asset["name"], "size": asset["size"] })
        }).collect::<Vec<_>>() })))
}
