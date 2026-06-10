// Aero Snap desktop — Tauri command surface.
//
// Mirrors the iOS port's repository methods (1:1 with `aero.rs`) plus
// the cross-cutting plumbing reused from the LOINC Snap base: `store`
// for JSON KV (favorites / collections / notes / settings), `pdf` for
// renderer, `license` for Lemon-Squeezy entitlement.

mod aero;
mod license;
mod menu;
mod pdf;
mod store;

use std::collections::HashMap;
use std::path::PathBuf;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Resolved at startup so commands never re-resolve paths.
struct AppState {
    db_path: PathBuf,
    data_dir: PathBuf,
}

// ===================== Aero domain commands =====================

#[tauri::command]
fn search_ad_by_number(
    state: tauri::State<'_, AppState>,
    prefix: String,
    limit: Option<usize>,
) -> Result<Vec<aero::ADSummary>, String> {
    aero::search_ad_by_number(&state.db_path, &prefix, limit.unwrap_or(50))
}

#[tauri::command]
fn search_ad_by_make_model(
    state: tauri::State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<aero::ADSummary>, String> {
    aero::search_ad_by_make_model(&state.db_path, &query, limit.unwrap_or(50))
}

#[tauri::command]
fn search_ad_by_ata(
    state: tauri::State<'_, AppState>,
    chapter: String,
    limit: Option<usize>,
) -> Result<Vec<aero::ADSummary>, String> {
    aero::search_ad_by_ata(&state.db_path, &chapter, limit.unwrap_or(50))
}

#[tauri::command]
fn search_ad_fts(
    state: tauri::State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<aero::ADSummary>, String> {
    aero::search_ad_fts(&state.db_path, &query, limit.unwrap_or(50))
}

#[tauri::command]
fn search_far(
    state: tauri::State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<aero::FARSection>, String> {
    aero::search_far(&state.db_path, &query, limit.unwrap_or(50))
}

#[tauri::command]
fn search_tcds(
    state: tauri::State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<aero::TCDSummary>, String> {
    aero::search_tcds(&state.db_path, &query, limit.unwrap_or(50))
}

#[tauri::command]
fn search_ac(
    state: tauri::State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<aero::ACEntry>, String> {
    aero::search_ac(&state.db_path, &query, limit.unwrap_or(50))
}

#[tauri::command]
fn get_ad_detail(
    state: tauri::State<'_, AppState>,
    ad_number: String,
) -> Result<Option<aero::ADDetail>, String> {
    aero::get_ad_detail(&state.db_path, &ad_number)
}

#[tauri::command]
fn get_applicability(
    state: tauri::State<'_, AppState>,
    ad_number: String,
) -> Result<Vec<aero::ADApplicability>, String> {
    aero::get_applicability(&state.db_path, &ad_number)
}

#[tauri::command]
fn database_meta(state: tauri::State<'_, AppState>) -> Result<HashMap<String, String>, String> {
    aero::database_meta(&state.db_path)
}

#[tauri::command]
fn list_ata_chapters(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<aero::BrowseEntry>, String> {
    aero::list_ata_chapters(&state.db_path)
}

#[tauri::command]
fn list_manufacturers(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<aero::BrowseEntry>, String> {
    aero::list_manufacturers(&state.db_path)
}

#[tauri::command]
fn get_emergency_ads(
    state: tauri::State<'_, AppState>,
    limit: Option<usize>,
) -> Result<Vec<aero::ADSummary>, String> {
    aero::get_emergency_ads(&state.db_path, limit.unwrap_or(500))
}

// ===================== Cross-cutting plumbing =====================

#[tauri::command]
fn store_read(state: tauri::State<'_, AppState>, name: String) -> Result<Option<String>, String> {
    store::read(&state.data_dir, &name)
}

#[tauri::command]
fn store_write(
    state: tauri::State<'_, AppState>,
    name: String,
    content: String,
) -> Result<(), String> {
    store::write(&state.data_dir, &name, &content)
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content).map_err(|e| format!("failed to write file: {e}"))
}

#[tauri::command]
fn export_pdf(
    path: String,
    title: String,
    entries: Vec<pdf::ExportEntry>,
) -> Result<(), String> {
    pdf::export(&path, &title, &entries)
}

#[tauri::command]
fn license_status(state: tauri::State<'_, AppState>) -> license::LicenseState {
    license::status(&state.data_dir)
}

#[tauri::command]
fn license_activate(
    state: tauri::State<'_, AppState>,
    key: String,
) -> Result<license::LicenseState, String> {
    license::activate(&state.data_dir, &key)
}

#[tauri::command]
fn license_validate(state: tauri::State<'_, AppState>) -> license::LicenseState {
    license::validate(&state.data_dir)
}

#[tauri::command]
fn license_deactivate(
    state: tauri::State<'_, AppState>,
) -> Result<license::LicenseState, String> {
    license::deactivate(&state.data_dir)
}

#[tauri::command]
fn license_toggle_override(
    state: tauri::State<'_, AppState>,
) -> Result<license::LicenseState, String> {
    license::toggle_override(&state.data_dir)
}

/// Show the main window if hidden, then bring it to front + focus it.
/// Shared by the tray click handler and the global-shortcut handler so
/// they behave identically.
fn show_and_focus(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Cmd+Shift+A (macOS) / Ctrl+Shift+A (Win/Linux) from anywhere.
    // `KeyA` + Modifiers::SHIFT — the runtime adds the platform-native
    // primary modifier automatically when we use Modifiers::SUPER on
    // macOS / Modifiers::CONTROL elsewhere via the cross-platform
    // shortcut string, but the builder API wants explicit modifiers.
    // We use SUPER everywhere; on Linux/Windows the runtime maps it
    // to the Windows/Meta key, which is also fine as a global-hotkey
    // hand. Users who want a different combo can rebind in Settings
    // (future polish).
    #[cfg(target_os = "macos")]
    let primary_mod = Modifiers::SUPER;
    #[cfg(not(target_os = "macos"))]
    let primary_mod = Modifiers::CONTROL;
    let hotkey = Shortcut::new(Some(primary_mod | Modifiers::SHIFT), Code::KeyA);

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if shortcut == &hotkey && event.state == ShortcutState::Pressed {
                        show_and_focus(app);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            // --- System tray ----------------------------------------
            let show_item = MenuItem::with_id(app, "show", "Show Aero Snap", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Aero Snap", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().cloned().unwrap_or_else(|| {
                    panic!("default window icon missing — tray needs it as a fallback")
                }))
                .tooltip("Aero Snap")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "show" => show_and_focus(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = e
                    {
                        show_and_focus(tray.app_handle());
                    }
                })
                .build(app)?;

            // --- Register the global hotkey -------------------------
            app.global_shortcut()
                .register(hotkey)
                .map_err(|e| format!("failed to register global hotkey: {e}"))?;

            // --- Existing setup -------------------------------------
            let db_path = app
                .path()
                .resolve(
                    "resources/aero_snap_v1.sqlite",
                    tauri::path::BaseDirectory::Resource,
                )
                .expect("bundled Aero Snap SQLite resource is missing");
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("could not resolve app data directory");
            app.manage(AppState { db_path, data_dir });
            // Phase D — install the native macOS / Windows menu bar.
            menu::install(app.handle())?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            menu::handle(app, event.id().as_ref());
        })
        .invoke_handler(tauri::generate_handler![
            search_ad_by_number,
            search_ad_by_make_model,
            search_ad_by_ata,
            search_ad_fts,
            search_far,
            search_tcds,
            search_ac,
            get_ad_detail,
            get_applicability,
            database_meta,
            list_ata_chapters,
            list_manufacturers,
            get_emergency_ads,
            store_read,
            store_write,
            write_text_file,
            export_pdf,
            license_status,
            license_activate,
            license_validate,
            license_deactivate,
            license_toggle_override,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
