//! Desktop shell for CRM POS.
//!
//! The web UI does all encryption itself; this side only stores opaque files in the app's data folder
//! (%APPDATA%\com.crmsyst.pos on Windows), safely:
//!   * names are checked, so nothing can be read or written outside that folder;
//!   * every write goes to a temporary file first, is flushed to disk, then replaces the old file,
//!     so a power cut never leaves a half-written database;
//!   * the previous version of each data file is kept as `<name>.bak`.

use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

/// "vault.json", "photos/ab12.json", "backups/vault-2026-12-14.json" — at most one folder level,
/// only safe characters, no "..".
fn safe_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let parts: Vec<&str> = name.split('/').collect();
    let ok_part = |p: &str| {
        !p.is_empty()
            && p.len() <= 120
            && !p.starts_with('.')
            && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    };
    if parts.is_empty() || parts.len() > 2 || !parts.iter().all(|p| ok_part(p)) {
        return Err(format!("invalid file name: {name}"));
    }
    let mut path = data_dir(app)?;
    for p in parts {
        path.push(p);
    }
    Ok(path)
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

#[tauri::command]
fn store_read(app: AppHandle, name: String) -> Result<Option<String>, String> {
    let path = safe_path(&app, &name)?;
    match fs::read_to_string(&path) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn store_write(app: AppHandle, name: String, contents: String) -> Result<(), String> {
    let path = safe_path(&app, &name)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("tmp");
    {
        let mut f = File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(contents.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    // Keep the previous version of the database files (photos are write-once, no copy needed).
    if path.exists() && !name.starts_with("photos/") {
        let bak = PathBuf::from(format!("{}.bak", path.display()));
        let _ = fs::copy(&path, &bak);
    }
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

#[tauri::command]
fn store_remove(app: AppHandle, name: String) -> Result<(), String> {
    let path = safe_path(&app, &name)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn store_list(app: AppHandle, dir: String) -> Result<Vec<String>, String> {
    let path = safe_path(&app, &dir)?;
    let entries = match fs::read_dir(&path) {
        Ok(e) => e,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e.to_string()),
    };
    Ok(entries
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| !n.ends_with(".tmp") && !n.ends_with(".bak"))
        .collect())
}

#[tauri::command]
fn store_location(app: AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.display().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // A second launch just focuses the open window: two copies must never write the same database.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            store_read,
            store_write,
            store_remove,
            store_list,
            store_location
        ])
        .run(tauri::generate_context!())
        .expect("error while running CRM POS");
}
