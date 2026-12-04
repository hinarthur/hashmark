#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow, WindowEvent};

#[derive(Serialize)]
struct Entry { name: String, path: String, #[serde(rename = "isDir")] is_dir: bool }
#[derive(Serialize)]
struct Stat { #[serde(rename = "mtimeMs")] mtime_ms: f64, size: u64 }

#[derive(Clone, Copy)]
struct Bounds { x: i32, y: i32, w: u32, h: u32 }

#[derive(Default)]
struct AppState {
    settings: Mutex<Map<String, Value>>,
    bounds: Mutex<Option<Bounds>>,
    force_close: AtomicBool,
}

fn is_md(n: &str) -> bool {
    let l = n.to_lowercase();
    ["md", "markdown", "mdown", "txt"].iter().any(|e| l.ends_with(&format!(".{e}")))
}

fn settings_file(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("settings.json")
}
fn load_settings(app: &AppHandle) -> Map<String, Value> {
    fs::read_to_string(settings_file(app)).ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default()
}
fn persist(app: &AppHandle, s: &Map<String, Value>) {
    let f = settings_file(app);
    if let Some(d) = f.parent() { let _ = fs::create_dir_all(d); }
    let _ = fs::write(f, Value::Object(s.clone()).to_string());
}

fn valid_name(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".." && !name.chars().any(|c| "\\/:*?\"<>|".contains(c))
}
fn has_ext(name: &str) -> bool {
    match name.rfind('.') { Some(i) => i + 1 < name.len(), None => false }
}

/* ---------- settings ---------- */
#[tauri::command]
fn set_setting(app: AppHandle, state: State<AppState>, key: String, value: Value) {
    let mut s = state.settings.lock().unwrap();
    s.insert(key, value);
    persist(&app, &s);
}

/* ---------- files ---------- */
#[tauri::command]
fn read_dir(dir: String) -> Result<Vec<Entry>, String> {
    let mut v: Vec<Entry> = fs::read_dir(&dir).map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let is_dir = e.file_type().ok()?.is_dir();
            if name.starts_with('.') || name == "node_modules" || !(is_dir || is_md(&name)) { return None; }
            Some(Entry { name, path: e.path().to_string_lossy().to_string(), is_dir })
        }).collect();
    v.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(v)
}
#[tauri::command]
fn create_entry(dir: String, name: String, is_dir: bool) -> Result<String, String> {
    let mut name = name.trim().to_string();
    if !valid_name(&name) { return Err("invalid name".into()); }
    if !is_dir && !has_ext(&name) { name.push_str(".md"); }
    let p = Path::new(&dir).join(&name);
    if p.exists() { return Err("exists".into()); }
    if is_dir { fs::create_dir(&p) } else { fs::write(&p, "") }.map_err(|e| e.to_string())?;
    Ok(p.to_string_lossy().to_string())
}
#[tauri::command]
fn rename_entry(old_path: String, name: String) -> Result<String, String> {
    let mut name = name.trim().to_string();
    if !valid_name(&name) { return Err("invalid name".into()); }
    let old = Path::new(&old_path);
    let is_dir = fs::metadata(old).map_err(|e| e.to_string())?.is_dir();
    if !is_dir && !has_ext(&name) { name.push_str(".md"); }
    let p = old.parent().unwrap_or(Path::new("")).join(&name);
    let case_only = p.to_string_lossy().to_lowercase() == old_path.to_lowercase();
    if !case_only && p.exists() { return Err("exists".into()); }
    fs::rename(old, &p).map_err(|e| e.to_string())?;
    Ok(p.to_string_lossy().to_string())
}
#[tauri::command]
fn read_file(path: String) -> Result<String, String> { fs::read_to_string(path).map_err(|e| e.to_string()) }
#[tauri::command]
fn write_file(path: String, content: String) -> Result<bool, String> { fs::write(path, content).map(|_| true).map_err(|e| e.to_string()) }
#[tauri::command]
fn exists(path: String) -> bool { Path::new(&path).exists() }
#[tauri::command]
fn stat(path: String) -> Option<Stat> {
    let m = fs::metadata(path).ok()?;
    let t = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as f64;
    Some(Stat { mtime_ms: t, size: m.len() })
}
// Image bytes arrive as the raw request body; doc path and file name travel in (URI-encoded) headers.
#[tauri::command]
fn save_image(req: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(data) = req.body() else { return Err("expected raw body".into()) };
    let dec = |k: &str| -> String {
        let v = req.headers().get(k).and_then(|h| h.to_str().ok()).unwrap_or("");
        percent_decode(v)
    };
    let (doc, name) = (dec("x-doc-path"), dec("x-name"));
    let dir = Path::new(&doc).parent().unwrap_or(Path::new("")).join("assets");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let np = Path::new(&name);
    let mut ext = np.extension().map(|e| format!(".{}", e.to_string_lossy().to_lowercase())).unwrap_or_default();
    if !["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].iter().any(|e| ext == format!(".{e}")) { ext = ".png".into(); }
    let raw_stem = np.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let mut stem = String::new();
    let mut in_bad = false;
    for c in raw_stem.chars() {
        if c.is_whitespace() || "/\\:*?\"<>|()[]".contains(c) { if !in_bad { stem.push('-'); } in_bad = true; }
        else { stem.push(c); in_bad = false; }
    }
    if stem.is_empty() { stem = "image".into(); }
    let mut file = format!("{stem}{ext}");
    let mut n = 1;
    while dir.join(&file).exists() { file = format!("{stem}-{n}{ext}"); n += 1; }
    fs::write(dir.join(&file), data).map_err(|e| e.to_string())?;
    Ok(format!("assets/{file}"))
}
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) { out.push(v); i += 3; continue; }
        }
        out.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

/* ---------- app ---------- */
#[tauri::command]
fn argv_files() -> Vec<String> {
    std::env::args().skip(1).filter(|a| is_md(a) && Path::new(a).exists()).collect()
}
#[tauri::command]
fn quit(state: State<AppState>, window: WebviewWindow) {
    state.force_close.store(true, Ordering::SeqCst);
    let _ = window.close();
}

fn remember_bounds(w: &tauri::Window, state: &AppState) {
    if w.is_maximized().unwrap_or(false) || w.is_minimized().unwrap_or(false) { return; }
    if let (Ok(p), Ok(s)) = (w.outer_position(), w.inner_size()) {
        *state.bounds.lock().unwrap() = Some(Bounds { x: p.x, y: p.y, w: s.width, h: s.height });
    }
}
fn save_bounds(app: &AppHandle, w: &tauri::Window) {
    let state = app.state::<AppState>();
    remember_bounds(w, &state);
    let mut s = state.settings.lock().unwrap();
    if let Some(b) = *state.bounds.lock().unwrap() {
        s.insert("windowBounds".into(), json!({ "x": b.x, "y": b.y, "width": b.w, "height": b.h }));
    }
    s.insert("windowMaximized".into(), json!(w.is_maximized().unwrap_or(false)));
    persist(app, &s);
}
fn saved_bounds(win: &WebviewWindow, s: &Map<String, Value>) -> Option<Bounds> {
    let b = s.get("windowBounds")?;
    let g = |k: &str| b.get(k).and_then(|v| v.as_f64());
    let (x, y, w, h) = (g("x")? as i32, g("y")? as i32, g("width")? as u32, g("height")? as u32);
    let visible = win.available_monitors().ok()?.iter().any(|m| {
        let (p, z) = (m.position(), m.size());
        x < p.x + z.width as i32 - 50 && x + w as i32 > p.x + 50 && y >= p.y - 10 && y < p.y + z.height as i32 - 50
    });
    visible.then_some(Bounds { x, y, w, h })
}

/// Fetch a URL with the system curl (Windows 10+ ships curl.exe). The webview's own fetch()
/// is blocked from the app origin, and this avoids pulling in an HTTP client crate.
#[tauri::command]
fn http_get(url: String) -> Result<String, String> {
    if !url.starts_with("https://api.github.com/") { return Err("url not allowed".into()); }
    let mut cmd = std::process::Command::new("curl");
    cmd.args(["-sS", "-L", "-m", "10", "-H", "User-Agent: Hashmark", "-H", "Accept: application/vnd.github+json", &url]);
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
    let out = cmd.output().map_err(|e| format!("curl: {e}"))?;
    if !out.status.success() { return Err(String::from_utf8_lossy(&out.stderr).trim().to_string()); }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let files: Vec<String> = argv.into_iter().skip(1).filter(|a| is_md(a) && Path::new(a).exists()).collect();
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
                let _ = w.emit("app:open-files", files);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .setup(|app| {
            let handle = app.handle().clone();
            let settings = load_settings(&handle);
            let init = format!(
                "window.__HM_SETTINGS__={};window.__HM_PROD__={};{}",
                Value::Object(settings.clone()),
                !cfg!(debug_assertions),
                include_str!("../shim.js")
            );
            let win = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::App("index.html".into()))
                .title("Hashmark")
                .inner_size(1280.0, 800.0)
                .min_inner_size(700.0, 450.0)
                .visible(false)
                .initialization_script(init)
                .build()?;
            if let Some(b) = saved_bounds(&win, &settings) {
                let _ = win.set_size(PhysicalSize::new(b.w, b.h));
                let _ = win.set_position(PhysicalPosition::new(b.x, b.y));
                *app.state::<AppState>().bounds.lock().unwrap() = Some(b);
                if settings.get("windowMaximized").and_then(|v| v.as_bool()).unwrap_or(false) { let _ = win.maximize(); }
            }
            *app.state::<AppState>().settings.lock().unwrap() = settings;
            win.show()?;
            Ok(())
        })
        .on_window_event(|w, ev| {
            let app = w.app_handle();
            match ev {
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => remember_bounds(w, &app.state::<AppState>()),
                WindowEvent::CloseRequested { api, .. } => {
                    save_bounds(app, w);
                    if !app.state::<AppState>().force_close.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = w.emit("app:request-close", ());
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_setting, read_dir, create_entry, rename_entry, read_file, write_file, exists, stat,
            save_image, argv_files, quit, http_get
        ])
        .run(tauri::generate_context!())
        .expect("error while running");
}
