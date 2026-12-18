//! Native shell: runs the Python analysis engine as a child process, streams its JSON-lines
//! events to the UI, keeps projects and settings on disk, and controls which files the
//! webview may read.
//!
//! The engine and FFmpeg are separate executables, never linked into this binary:
//!   release: <resources>/engine/engine[.exe] and ffmpeg/ffprobe next to the app executable
//!   dev:     sidecar/.venv python -m engine, and ffmpeg from binaries/ or PATH

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

const ENGINE_COMMANDS: &[&str] = &["doctor", "assets", "autoedit", "render", "beats"];

#[derive(Default)]
struct Jobs(Mutex<HashMap<String, Arc<Mutex<Child>>>>);

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct AppSettings {
    #[serde(default)]
    anthropic_api_key: String,
    #[serde(default = "default_model")]
    claude_model: String,
    #[serde(default)]
    auto_editor_path: String,
}

fn default_model() -> String {
    "claude-opus-5-5".into()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self { anthropic_api_key: String::new(), claude_model: default_model(), auto_editor_path: String::new() }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct EnginePayload {
    job_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    event: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    exit_code: Option<i32>,
}

fn exe_suffix() -> &'static str {
    if cfg!(windows) { ".exe" } else { "" }
}

fn dev_root() -> PathBuf {
    // video-editor/ in a source checkout (only meaningful in development).
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..")
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

fn load_settings(app: &AppHandle) -> AppSettings {
    settings_path(app)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn projects_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("projects");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Windows can report the install folder as "\\?\C:\...". Such extended-length paths
/// are not normalised by Windows, which breaks paths the engine joins onto them
/// (WinError 123) and FFmpeg filter arguments. Return an ordinary path instead.
fn plain(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        return PathBuf::from(rest.to_string());
    }
    p
}

/// The bundled resource folder, as an ordinary path.
fn resource_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().resource_dir().ok().map(plain)
}

/// Bundled resource if present, else the dev checkout path.
fn resource_or_dev(app: &AppHandle, bundled: &str, dev: PathBuf) -> PathBuf {
    if let Some(res) = resource_dir(app) {
        let p = res.join(bundled);
        if p.exists() {
            return p;
        }
    }
    dev
}

/// FFmpeg next to the app executable (Tauri externalBin), else binaries/ in dev, else PATH.
fn tool_path(name: &str) -> String {
    let file = format!("{name}{}", exe_suffix());
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = plain(exe).parent() {
            let p = dir.join(&file);
            if p.exists() {
                return p.to_string_lossy().into_owned();
            }
        }
    }
    name.to_string()
}

fn engine_command(app: &AppHandle) -> Command {
    if let Some(res) = resource_dir(app) {
        let exe = res.join("engine").join(format!("engine{}", exe_suffix()));
        if exe.exists() {
            return Command::new(exe);
        }
    }
    let sidecar = dev_root().join("sidecar");
    let python = std::env::var("AIVE_PYTHON").map(PathBuf::from).unwrap_or_else(|_| {
        if cfg!(windows) {
            sidecar.join(".venv").join("Scripts").join("python.exe")
        } else {
            sidecar.join(".venv").join("bin").join("python")
        }
    });
    let mut cmd = Command::new(python);
    cmd.arg("-m").arg("engine").current_dir(&sidecar);
    cmd
}

#[tauri::command]
fn create_project(app: AppHandle) -> Result<String, String> {
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_millis();
    let dir = projects_dir(&app)?.join(format!("project-{stamp}"));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("project.json").to_string_lossy().into_owned())
}

#[tauri::command]
fn save_project(app: AppHandle, path: String, contents: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    let root = projects_dir(&app)?;
    let parent = target.parent().ok_or("bad path")?;
    // Only ever write project files inside our own projects folder.
    let parent_c = parent.canonicalize().map_err(|e| e.to_string())?;
    if !parent_c.starts_with(root.canonicalize().map_err(|e| e.to_string())?) || target.file_name() != Some("project.json".as_ref()) {
        return Err("Refusing to write outside the projects folder".into());
    }
    serde_json::from_str::<serde_json::Value>(&contents).map_err(|e| format!("Invalid project JSON: {e}"))?;
    let tmp = parent.join("project.json.tmp");
    std::fs::write(&tmp, contents).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &target).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_settings(app: AppHandle) -> AppSettings {
    load_settings(&app)
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: AppSettings) -> Result<(), String> {
    // Note: plain JSON in the app config folder for now; move the key to the OS keychain
    // (or route Claude calls through your own backend) before launch.
    let json = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    std::fs::write(settings_path(&app)?, json).map_err(|e| e.to_string())
}

#[tauri::command]
fn allow_media(app: AppHandle, paths: Vec<String>) -> Result<(), String> {
    let scope = app.asset_protocol_scope();
    for p in paths {
        let path = Path::new(&p);
        if path.is_file() {
            scope.allow_file(path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn run_engine(app: AppHandle, jobs: State<'_, Jobs>, job_id: String, args: Vec<String>) -> Result<(), String> {
    let first = args.first().map(String::as_str).unwrap_or("");
    if !ENGINE_COMMANDS.contains(&first) {
        return Err(format!("Unknown engine command: {first}"));
    }
    let settings = load_settings(&app);
    let assets = resource_or_dev(&app, "assets", dev_root().join("assets"));
    let models = app.path().app_data_dir().map_err(|e| e.to_string())?.join("models");

    let mut cmd = engine_command(&app);
    cmd.args(&args)
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .env("AIVE_ASSETS", &assets)
        .env("AIVE_MODELS_DIR", &models)
        .env("AIVE_FFMPEG", tool_path("ffmpeg"))
        .env("AIVE_FFPROBE", tool_path("ffprobe"))
        .env("AIVE_CLAUDE_MODEL", &settings.claude_model)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if !settings.anthropic_api_key.trim().is_empty() {
        cmd.env("ANTHROPIC_API_KEY", settings.anthropic_api_key.trim());
    }
    if !settings.auto_editor_path.trim().is_empty() {
        cmd.env("AIVE_AUTO_EDITOR", settings.auto_editor_path.trim());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }

    let mut child = cmd.spawn().map_err(|e| format!("Could not start the analysis engine: {e}"))?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let mut stderr = child.stderr.take().ok_or("no stderr")?;
    let child = Arc::new(Mutex::new(child));
    jobs.0.lock().unwrap().insert(job_id.clone(), child.clone());

    // Drain stderr so the child never blocks on a full pipe; keep the tail for diagnostics.
    let stderr_tail = Arc::new(Mutex::new(String::new()));
    let tail = stderr_tail.clone();
    let stderr_thread = std::thread::spawn(move || {
        let mut buf = String::new();
        let _ = stderr.read_to_string(&mut buf);
        let start = buf.len().saturating_sub(4000);
        let start = (start..buf.len()).find(|i| buf.is_char_boundary(*i)).unwrap_or(buf.len());
        *tail.lock().unwrap() = buf[start..].to_string();
    });

    std::thread::spawn(move || {
        let emit = |event: Option<serde_json::Value>, exit_code: Option<i32>| {
            let _ = app.emit("engine-event", EnginePayload { job_id: job_id.clone(), event, exit_code });
        };
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let event = serde_json::from_str::<serde_json::Value>(&line)
                .unwrap_or_else(|_| serde_json::json!({"type": "log", "level": "debug", "message": line}));
            emit(Some(event), None);
        }
        let code = child.lock().unwrap().wait().ok().and_then(|s| s.code()).unwrap_or(-1);
        let _ = stderr_thread.join();
        if code != 0 {
            let tail = stderr_tail.lock().unwrap().clone();
            if !tail.is_empty() {
                emit(Some(serde_json::json!({"type": "log", "level": "debug", "message": tail})), None);
            }
        }
        app.state::<Jobs>().0.lock().unwrap().remove(&job_id);
        emit(None, Some(code));
    });
    Ok(())
}

#[tauri::command]
fn cancel_engine(jobs: State<'_, Jobs>, job_id: String) -> Result<(), String> {
    if let Some(child) = jobs.0.lock().unwrap().get(&job_id) {
        let _ = child.lock().unwrap().kill();
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Jobs::default())
        .invoke_handler(tauri::generate_handler![
            create_project,
            save_project,
            get_settings,
            save_settings,
            allow_media,
            run_engine,
            cancel_engine
        ])
        .build(tauri::generate_context!())
        .expect("error while building the app")
        .run(|app, event| {
            // Don't leave engine processes running when the app quits.
            if let tauri::RunEvent::Exit = event {
                for (_, child) in app.state::<Jobs>().0.lock().unwrap().drain() {
                    let _ = child.lock().unwrap().kill();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::plain;
    use std::path::PathBuf;

    #[test]
    fn strips_extended_length_prefix() {
        let p = plain(PathBuf::from(r"\\?\C:\Users\Test User\AppData\Local\AI Video Editor"));
        assert_eq!(p, PathBuf::from(r"C:\Users\Test User\AppData\Local\AI Video Editor"));
        let unc = plain(PathBuf::from(r"\\?\UNC\server\share\app"));
        assert_eq!(unc, PathBuf::from(r"\\server\share\app"));
        assert_eq!(plain(PathBuf::from("/opt/app")), PathBuf::from("/opt/app"));
    }
}
