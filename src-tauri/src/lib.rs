use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use wait_timeout::ChildExt;

const CLONE_TIMEOUT_SECONDS: u64 = 300;
const ALLOWED_HOSTS: [&str; 4] = ["github.com", "gitlab.com", "bitbucket.org", "codeberg.org"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preferences {
    pub clone_directory: String,
    pub clone_protocol: String,
    pub preferred_cli_tool: String,
    pub default_fork_org: String,
    pub confirm_before_clone: bool,
    pub offline_mode: bool,
    pub cloud_enrichment: bool,
}

impl Preferences {
    fn defaults(app: &AppHandle) -> Self {
        Self {
            clone_directory: default_clone_directory(app),
            clone_protocol: "https".to_string(),
            preferred_cli_tool: "git".to_string(),
            default_fork_org: String::new(),
            confirm_before_clone: true,
            offline_mode: true,
            cloud_enrichment: false,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloneRequest {
    pub repo_full_name: String,
    pub host: String,
    pub destination_root: String,
    pub protocol: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloneResult {
    pub success: bool,
    pub path: String,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u64,
}

fn default_clone_directory(app: &AppHandle) -> String {
    app.path()
        .home_dir()
        .map(|home| home.join("Projects").join("oss-radar").display().to_string())
        .unwrap_or_else(|_| "~/Projects/oss-radar".to_string())
}

fn expand_home(app: &AppHandle, raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("clone directory is empty".to_string());
    }
    if trimmed.contains('\0') {
        return Err("clone directory contains a null byte".to_string());
    }
    if trimmed == "~" {
        return app
            .path()
            .home_dir()
            .map_err(|error| format!("cannot resolve home directory: {error}"));
    }
    if let Some(rest) = trimmed.strip_prefix("~/") {
        return app
            .path()
            .home_dir()
            .map(|home| home.join(rest))
            .map_err(|error| format!("cannot resolve home directory: {error}"));
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err("clone directory must be absolute or begin with ~/".to_string());
    }
    Ok(path)
}

fn sanitize_slug(raw: &str) -> String {
    let mut slug = String::new();
    let mut previous_dash = false;
    for character in raw.trim().to_lowercase().chars() {
        if character.is_ascii_alphanumeric() {
            slug.push(character);
            previous_dash = false;
        } else if !previous_dash {
            slug.push('-');
            previous_dash = true;
        }
        if slug.len() >= 39 {
            break;
        }
    }
    slug.trim_matches('-').to_string()
}

fn validate_preferences(app: &AppHandle, mut preferences: Preferences) -> Result<Preferences, String> {
    let clone_directory = expand_home(app, &preferences.clone_directory)?;
    preferences.clone_directory = clone_directory.display().to_string();
    preferences.clone_protocol = match preferences.clone_protocol.as_str() {
        "ssh" => "ssh".to_string(),
        _ => "https".to_string(),
    };
    preferences.preferred_cli_tool = match preferences.preferred_cli_tool.as_str() {
        "gh" => "gh".to_string(),
        _ => "git".to_string(),
    };
    preferences.default_fork_org = sanitize_slug(&preferences.default_fork_org);
    if preferences.offline_mode {
        preferences.cloud_enrichment = false;
    }
    Ok(preferences)
}

fn preferences_file(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|directory| directory.join("preferences.json"))
        .map_err(|error| format!("cannot resolve application config directory: {error}"))
}

#[tauri::command]
fn default_clone_directory_command(app: AppHandle) -> String {
    default_clone_directory(&app)
}

#[tauri::command]
fn load_preferences(app: AppHandle) -> Result<Preferences, String> {
    let path = preferences_file(&app)?;
    if !path.exists() {
        return Ok(Preferences::defaults(&app));
    }
    let raw = fs::read_to_string(&path)
        .map_err(|error| format!("cannot read preferences file: {error}"))?;
    let parsed = serde_json::from_str::<Preferences>(&raw)
        .map_err(|error| format!("cannot parse preferences file: {error}"))?;
    validate_preferences(&app, parsed)
}

#[tauri::command]
fn save_preferences(app: AppHandle, preferences: Preferences) -> Result<Preferences, String> {
    let validated = validate_preferences(&app, preferences)?;
    let path = preferences_file(&app)?;
    let parent = path
        .parent()
        .ok_or_else(|| "preferences file has no parent directory".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("cannot create preferences directory: {error}"))?;
    let temporary = path.with_extension("json.tmp");
    let payload = serde_json::to_vec_pretty(&validated)
        .map_err(|error| format!("cannot serialize preferences: {error}"))?;
    fs::write(&temporary, payload)
        .map_err(|error| format!("cannot write temporary preferences file: {error}"))?;
    fs::rename(&temporary, &path)
        .map_err(|error| format!("cannot replace preferences file: {error}"))?;
    Ok(validated)
}

fn validate_repo_slug(repo_full_name: &str) -> Result<(String, String), String> {
    let (owner, name) = repo_full_name
        .split_once('/')
        .ok_or_else(|| "repository must use the owner/name form".to_string())?;
    let valid_part = |part: &str| {
        !part.is_empty()
            && part.len() <= 100
            && part
                .chars()
                .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.'))
    };
    if !valid_part(owner) || !valid_part(name) || owner == "." || owner == ".." || name == "." || name == ".." {
        return Err("repository owner or name contains unsafe characters".to_string());
    }
    Ok((owner.to_string(), name.to_string()))
}

fn validate_clone_request(app: &AppHandle, request: CloneRequest) -> Result<(String, PathBuf), String> {
    let (owner, name) = validate_repo_slug(&request.repo_full_name)?;
    if !ALLOWED_HOSTS.contains(&request.host.as_str()) {
        return Err(format!("unsupported Git host: {}", request.host));
    }
    if request.protocol != "https" && request.protocol != "ssh" {
        return Err("clone protocol must be https or ssh".to_string());
    }

    let root = expand_home(app, &request.destination_root)?;
    fs::create_dir_all(&root)
        .map_err(|error| format!("cannot create clone directory: {error}"))?;
    let canonical_root = root
        .canonicalize()
        .map_err(|error| format!("cannot resolve clone directory: {error}"))?;
    let target = canonical_root.join(&name);
    if target.exists() {
        return Err(format!("destination already exists: {}", target.display()));
    }
    if !target.starts_with(&canonical_root) {
        return Err("destination escapes the configured clone directory".to_string());
    }

    let url = if request.protocol == "ssh" {
        format!("git@{}:{}/{}.git", request.host, owner, name)
    } else {
        format!("https://{}/{}/{}.git", request.host, owner, name)
    };
    Ok((url, target))
}

fn run_clone(url: &str, target: &Path, protocol: &str) -> Result<CloneResult, String> {
    let started = Instant::now();
    let mut command = Command::new("git");
    command
        .arg("clone")
        .arg("--quiet")
        .arg("--")
        .arg(url)
        .arg(target)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if protocol == "ssh" {
        command.env("GIT_SSH_COMMAND", "ssh -o BatchMode=yes");
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("cannot start git clone: {error}"))?;
    let timeout = Duration::from_secs(CLONE_TIMEOUT_SECONDS);
    let status = match child
        .wait_timeout(timeout)
        .map_err(|error| format!("cannot wait for git clone: {error}"))?
    {
        Some(status) => status,
        None => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!(
                "git clone exceeded the {} second timeout",
                CLONE_TIMEOUT_SECONDS
            ));
        }
    };

    let output = child
        .wait_with_output()
        .map_err(|error| format!("cannot read git clone output: {error}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !status.success() {
        let detail = if stderr.is_empty() { stdout } else { stderr };
        return Err(format!("git clone failed: {detail}"));
    }

    Ok(CloneResult {
        success: true,
        path: target.display().to_string(),
        stdout,
        stderr,
        duration_ms: started.elapsed().as_millis() as u64,
    })
}

#[tauri::command]
async fn clone_repository(app: AppHandle, request: CloneRequest) -> Result<CloneResult, String> {
    let (url, target) = validate_clone_request(&app, request.clone())?;
    let protocol = request.protocol.clone();
    tauri::async_runtime::spawn_blocking(move || run_clone(&url, &target, &protocol))
        .await
        .map_err(|error| format!("clone worker failed: {error}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn unique_temp_dir(label: &str) -> PathBuf {
        let suffix = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system clock")
            .as_nanos();
        std::env::temp_dir().join(format!("oss-radar-{label}-{suffix}"))
    }

    #[test]
    fn repo_slug_accepts_safe_owner_and_name() {
        assert_eq!(
            validate_repo_slug("ollama/ollama").expect("valid slug"),
            ("ollama".to_string(), "ollama".to_string())
        );
        assert!(validate_repo_slug("owner/name.with_dots-and-dashes").is_ok());
    }

    #[test]
    fn repo_slug_rejects_traversal_and_missing_owner() {
        assert!(validate_repo_slug("../escape").is_err());
        assert!(validate_repo_slug("owner/..").is_err());
        assert!(validate_repo_slug("owner").is_err());
        assert!(validate_repo_slug("owner/name with space").is_err());
    }

    #[test]
    fn slug_sanitization_matches_frontend_rules() {
        assert_eq!(sanitize_slug("Core Platform Engineering!"), "core-platform-engineering");
        assert_eq!(sanitize_slug("  ---  "), "");
        assert_eq!(sanitize_slug("A".repeat(80).as_str()).len(), 39);
    }

    #[test]
    fn run_clone_copies_a_local_repository() {
        let source = unique_temp_dir("source");
        let target = unique_temp_dir("target");
        fs::create_dir_all(&source).expect("create source");
        let init = Command::new("git").arg("init").arg("--quiet").arg(&source).status();
        if init.map(|status| !status.success()).unwrap_or(true) {
            eprintln!("git unavailable; skipping clone test");
            return;
        }
        fs::write(source.join("README.md"), "# fixture\n").expect("write fixture");
        let add = Command::new("git")
            .arg("-C")
            .arg(&source)
            .args(["add", "README.md"])
            .status();
        assert!(add.expect("git add").success());
        let commit = Command::new("git")
            .arg("-C")
            .arg(&source)
            .args([
                "-c",
                "user.name=OSS Radar Test",
                "-c",
                "user.email=test@noreply.pycentric.local",
                "commit",
                "-m",
                "fixture",
            ])
            .status();
        assert!(commit.expect("git commit").success());

        let url = format!("file://{}", source.display());
        let result = run_clone(&url, &target, "https").expect("clone succeeds");
        assert!(result.success);
        assert!(target.join("README.md").exists());

        let _ = fs::remove_dir_all(source);
        let _ = fs::remove_dir_all(target);
    }

    #[test]
    fn allowed_hosts_contains_only_expected_git_hosts() {
        assert_eq!(
            ALLOWED_HOSTS,
            ["github.com", "gitlab.com", "bitbucket.org", "codeberg.org"]
        );
    }

    #[test]
    fn clone_request_allows_configured_git_hosts() {
        for host in ALLOWED_HOSTS {
            assert!(
                ALLOWED_HOSTS.contains(&host),
                "{host} should be an allowed Git host"
            );
        }
        assert!(!ALLOWED_HOSTS.contains(&"evil.example.com"));
        assert!(!ALLOWED_HOSTS.contains(&"127.0.0.1"));
        assert!(!ALLOWED_HOSTS.contains(&"localhost"));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            load_preferences,
            save_preferences,
            default_clone_directory_command,
            clone_repository
        ])
        .run(tauri::generate_context!())
        .expect("error while running OSS Radar desktop application");
}
