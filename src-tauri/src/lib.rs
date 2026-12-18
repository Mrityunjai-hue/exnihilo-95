use serde::Serialize;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::async_runtime::Mutex;
use tauri::{AppHandle, Manager, WebviewWindow, Window};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_runtime::ResizeDirection;

const MAX_DESKTOP_FILE_BYTES: u64 = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS: &[&str] = &["sql", "csv", "tsv", "json", "sqlite", "db"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedDesktopFile {
    pub file_name: String,
    pub is_binary: bool,
    pub text_content: Option<String>,
    pub bytes: Option<Vec<u8>>,
}

struct PendingDesktopUpdate {
    version: String,
    notes: Option<String>,
    update: Update,
    bytes: Vec<u8>,
}

struct UpdaterState {
    pending: Mutex<Option<PendingDesktopUpdate>>,
    is_checking: AtomicBool,
}

fn emit_update_event(app: &AppHandle, payload: serde_json::Value) {
    if let Some(win) = app.get_webview_window("main") {
        if let Ok(json_str) = serde_json::to_string(&payload) {
            let js = format!(
                "window.dispatchEvent(new CustomEvent('exnihilo-desktop-update', {{ detail: {} }}));",
                json_str
            );
            let _ = win.eval(&js);
        }
    }
}

async fn perform_update_check(app: AppHandle) -> Result<String, String> {
    let state = app.state::<UpdaterState>();
    {
        let guard = state.pending.lock().await;
        if let Some(ref ready) = *guard {
            emit_update_event(
                &app,
                serde_json::json!({
                    "status": "ready",
                    "version": ready.version,
                    "notes": ready.notes,
                }),
            );
            return Ok("ready".to_string());
        }
    }

    if state
        .is_checking
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Ok("checking".to_string());
    }

    let result = async {
        let updater = app.updater().map_err(|e| e.to_string())?;
        let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
            return Ok::<String, String>("up_to_date".to_string());
        };

        let version = update.version.clone();
        let notes = update.body.clone();
        emit_update_event(
            &app,
            serde_json::json!({
                "status": "downloading",
                "version": version,
                "percent": 0,
                "notes": notes,
            }),
        );

        let app_chunk = app.clone();
        let version_chunk = version.clone();
        let mut downloaded: u64 = 0;
        let mut last_pct: u8 = 0;

        let bytes = update
            .download(
                move |chunk_len, total| {
                    downloaded += chunk_len as u64;
                    if let Some(total_bytes) = total {
                        if total_bytes > 0 {
                            let pct = ((downloaded.saturating_mul(100)) / total_bytes).min(100) as u8;
                            if pct >= last_pct.saturating_add(10) || pct == 100 {
                                last_pct = pct;
                                emit_update_event(
                                    &app_chunk,
                                    serde_json::json!({
                                        "status": "downloading",
                                        "version": version_chunk,
                                        "percent": pct,
                                    }),
                                );
                            }
                        }
                    }
                },
                || {},
            )
            .await
            .map_err(|e| e.to_string())?;

        {
            let mut guard = state.pending.lock().await;
            *guard = Some(PendingDesktopUpdate {
                version: version.clone(),
                notes: notes.clone(),
                update,
                bytes,
            });
        }

        emit_update_event(
            &app,
            serde_json::json!({
                "status": "ready",
                "version": version,
                "notes": notes,
            }),
        );

        Ok("ready".to_string())
    }
    .await;

    state.is_checking.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
async fn desktop_check_update(app: AppHandle) -> Result<String, String> {
    perform_update_check(app).await
}

#[tauri::command]
async fn desktop_install_ready_update(app: AppHandle) -> Result<(), String> {
    let state = app.state::<UpdaterState>();
    let pending_opt = {
        let mut guard = state.pending.lock().await;
        guard.take()
    };

    let Some(item) = pending_opt else {
        return Err("No downloaded update is ready to install.".to_string());
    };

    emit_update_event(
        &app,
        serde_json::json!({
            "status": "installing",
            "version": item.version,
        }),
    );

    if let Err(err) = item.update.install(&item.bytes) {
        let msg = err.to_string();
        let version = item.version.clone();
        let notes = item.notes.clone();
        {
            let mut guard = state.pending.lock().await;
            *guard = Some(item);
        }
        emit_update_event(
            &app,
            serde_json::json!({
                "status": "ready",
                "version": version,
                "notes": notes,
            }),
        );
        return Err(msg);
    }

    #[cfg(not(target_os = "windows"))]
    app.restart();

    Ok(())
}

#[tauri::command]
fn desktop_minimize(window: WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
fn desktop_toggle_maximize(window: WebviewWindow) -> Result<bool, String> {
    let currently_max = window.is_maximized().map_err(|e| e.to_string())?;
    if currently_max {
        window.unmaximize().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        window.maximize().map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
fn desktop_close(window: WebviewWindow) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
fn desktop_start_drag(window: WebviewWindow) -> Result<(), String> {
    window.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn desktop_start_resize(window: Window, direction: String) -> Result<(), String> {
    let dir = match direction.as_str() {
        "North" => ResizeDirection::North,
        "South" => ResizeDirection::South,
        "East" => ResizeDirection::East,
        "West" => ResizeDirection::West,
        "NorthEast" => ResizeDirection::NorthEast,
        "NorthWest" => ResizeDirection::NorthWest,
        "SouthEast" => ResizeDirection::SouthEast,
        "SouthWest" => ResizeDirection::SouthWest,
        _ => return Err("Invalid resize direction".to_string()),
    };
    window.start_resize_dragging(dir).map_err(|e| e.to_string())
}

#[tauri::command]
fn desktop_is_maximized(window: WebviewWindow) -> Result<bool, String> {
    window.is_maximized().map_err(|e| e.to_string())
}

#[tauri::command]
fn desktop_open_external(app: AppHandle, url: String) -> Result<bool, String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
        return Err("Blocked non-HTTP external URL".to_string());
    }
    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
fn read_opened_desktop_file(path: String) -> Result<OpenedDesktopFile, String> {
    let p = Path::new(&path);
    if !p.exists() || !p.is_file() {
        return Err("Target file does not exist".to_string());
    }
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    if !ALLOWED_EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!("Unsupported file extension: .{}", ext));
    }

    let meta = fs::metadata(p).map_err(|e| e.to_string())?;
    if meta.len() > MAX_DESKTOP_FILE_BYTES {
        return Err("File exceeds 25 MB desktop safety limit".to_string());
    }

    let file_name = p
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("opened_file")
        .to_string();

    if ext == "sqlite" || ext == "db" {
        let bytes = fs::read(p).map_err(|e| e.to_string())?;
        return Ok(OpenedDesktopFile {
            file_name,
            is_binary: true,
            text_content: None,
            bytes: Some(bytes),
        });
    }

    let text = fs::read_to_string(p).map_err(|e| e.to_string())?;
    Ok(OpenedDesktopFile {
        file_name,
        is_binary: false,
        text_content: Some(text),
        bytes: None,
    })
}

#[tauri::command]
fn set_win11_acrylic(window: WebviewWindow, enabled: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        if enabled {
            window_vibrancy::apply_acrylic(&window, Some((12, 16, 28, 175)))
                .map_err(|e| e.to_string())?;
            return Ok(true);
        } else {
            let _ = window_vibrancy::clear_acrylic(&window);
            return Ok(false);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, enabled);
        Ok(false)
    }
}

fn dispatch_launch_args(window: &WebviewWindow, args: &[String]) {
    let filtered: Vec<&String> = args
        .iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .collect();
    if filtered.is_empty() {
        return;
    }
    if let Ok(json_payload) = serde_json::to_string(&filtered) {
        let js = format!(
            "window.dispatchEvent(new CustomEvent('exnihilo-desktop-launch-arg', {{ detail: {} }}));",
            json_payload
        );
        let _ = window.eval(&js);
    }
}

fn clamp_window_to_monitors(window: &WebviewWindow) {
    let Ok(pos) = window.outer_position() else {
        return;
    };
    let Ok(monitors) = window.available_monitors() else {
        return;
    };
    if monitors.is_empty() {
        return;
    }
    let inside_any = monitors.iter().any(|m| {
        let m_pos = m.position();
        let m_size = m.size();
        pos.x >= m_pos.x - 100
            && pos.y >= m_pos.y - 100
            && pos.x < m_pos.x + (m_size.width as i32) - 80
            && pos.y < m_pos.y + (m_size.height as i32) - 80
    });
    if !inside_any {
        let _ = window.center();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(UpdaterState {
            pending: Mutex::new(None),
            is_checking: AtomicBool::new(false),
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.set_focus();
                dispatch_launch_args(&win, &argv);
            }
        }))
        .invoke_handler(tauri::generate_handler![
            desktop_minimize,
            desktop_toggle_maximize,
            desktop_close,
            desktop_start_drag,
            desktop_start_resize,
            desktop_is_maximized,
            desktop_open_external,
            read_opened_desktop_file,
            set_win11_acrylic,
            desktop_check_update,
            desktop_install_ready_update,
        ])
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                clamp_window_to_monitors(&win);
                let startup_args: Vec<String> = std::env::args().collect();
                dispatch_launch_args(&win, &startup_args);
            }
            let update_handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(3));
                loop {
                    let check_handle = update_handle.clone();
                    tauri::async_runtime::spawn(async move {
                        let _ = perform_update_check(check_handle).await;
                    });
                    std::thread::sleep(Duration::from_secs(6 * 60 * 60));
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running ExNihilo 95 desktop application");
}
