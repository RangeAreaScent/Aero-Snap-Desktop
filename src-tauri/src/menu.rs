//! Phase D (SNAP_DESKTOP_IMPROVEMENT_PLAN.md §11.4) — native menu bar.
//!
//! Aero Snap variant of the Tariff UK reference. The menu is a thin
//! discoverable surface over the keyboard contract already wired in
//! App.tsx — every UI item emits `menu:<id>` and React routes to the
//! existing handler. No duplicated behavior.
//!
//! Menu IDs (the React side hard-codes these strings):
//!   file.new_search            ⌘N    → focus search input
//!   file.command_palette       ⌘K    → open ⌘K palette
//!   file.export_collection     ⌘E    → CollectionsPane export
//!   edit.copy_ad               ⌘⇧C   → copy selected AD number
//!   edit.find                  ⌘F    → focus search input
//!   view.tab_search            ⌘1
//!   view.tab_browse            ⌘2
//!   view.tab_far               ⌘3
//!   view.tab_tcds              ⌘4
//!   view.tab_favorites         ⌘5
//!   view.tab_collections       ⌘6
//!   view.tab_settings          ⌘,
//!   view.toggle_split          ⌘B    → collapse / expand the list pane
//!   view.reset_splitter              → reset list-pane width
//!   help.how_to_use                  → opens Settings → How to Use modal
//!   help.database_details            → opens Settings → Database modal
//!   help.faa_drs                     → opens drs.faa.gov in the browser
//!   help.federal_register            → opens federalregister.gov

use tauri::menu::{
    AboutMetadata, Menu, MenuBuilder, MenuItem, PredefinedMenuItem, SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Runtime, Wry};

/// Build the menu tree and install it on the app. Called from setup() in lib.rs.
pub fn install<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let menu = build_menu(app)?;
    app.set_menu(menu)?;
    Ok(())
}

fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    // App menu (macOS only — Windows ignores; harmless).
    let app_about = AboutMetadata {
        name: Some("Aero Snap".into()),
        version: Some(env!("CARGO_PKG_VERSION").into()),
        copyright: Some("© Ryan".into()),
        ..Default::default()
    };
    let app_submenu = SubmenuBuilder::new(app, "Aero Snap")
        .item(&PredefinedMenuItem::about(app, None, Some(app_about))?)
        .separator()
        .item(&MenuItem::with_id(
            app,
            "view.tab_settings",
            "Preferences…",
            true,
            Some("CmdOrCtrl+,"),
        )?)
        .separator()
        .item(&PredefinedMenuItem::services(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, None)?)
        .item(&PredefinedMenuItem::hide_others(app, None)?)
        .item(&PredefinedMenuItem::show_all(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, None)?)
        .build()?;

    let file_submenu = SubmenuBuilder::new(app, "File")
        .item(&MenuItem::with_id(
            app,
            "file.new_search",
            "New Search",
            true,
            Some("CmdOrCtrl+N"),
        )?)
        .item(&MenuItem::with_id(
            app,
            "file.command_palette",
            "Open Command Palette…",
            true,
            Some("CmdOrCtrl+K"),
        )?)
        .separator()
        .item(&MenuItem::with_id(
            app,
            "file.export_collection",
            "Export Open Collection…",
            true,
            Some("CmdOrCtrl+E"),
        )?)
        .build()?;

    let edit_submenu = SubmenuBuilder::new(app, "Edit")
        .item(&PredefinedMenuItem::undo(app, None)?)
        .item(&PredefinedMenuItem::redo(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .separator()
        .item(&MenuItem::with_id(
            app,
            "edit.copy_ad",
            "Copy AD Number",
            true,
            Some("CmdOrCtrl+Shift+C"),
        )?)
        .item(&MenuItem::with_id(
            app,
            "edit.find",
            "Find…",
            true,
            Some("CmdOrCtrl+F"),
        )?)
        .build()?;

    let view_submenu = SubmenuBuilder::new(app, "View")
        .item(&MenuItem::with_id(
            app,
            "view.tab_search",
            "Search",
            true,
            Some("CmdOrCtrl+1"),
        )?)
        .item(&MenuItem::with_id(
            app,
            "view.tab_browse",
            "Browse",
            true,
            Some("CmdOrCtrl+2"),
        )?)
        .item(&MenuItem::with_id(
            app,
            "view.tab_far",
            "14 CFR (FAR)",
            true,
            Some("CmdOrCtrl+3"),
        )?)
        .item(&MenuItem::with_id(
            app,
            "view.tab_tcds",
            "Type Certificates",
            true,
            Some("CmdOrCtrl+4"),
        )?)
        .item(&MenuItem::with_id(
            app,
            "view.tab_favorites",
            "Favorites",
            true,
            Some("CmdOrCtrl+5"),
        )?)
        .item(&MenuItem::with_id(
            app,
            "view.tab_collections",
            "Collections",
            true,
            Some("CmdOrCtrl+6"),
        )?)
        .separator()
        .item(&MenuItem::with_id(
            app,
            "view.toggle_split",
            "Toggle List Pane",
            true,
            Some("CmdOrCtrl+B"),
        )?)
        .item(&MenuItem::with_id(
            app,
            "view.reset_splitter",
            "Reset List Pane Width",
            true,
            None::<&str>,
        )?)
        .build()?;

    let window_submenu = SubmenuBuilder::new(app, "Window")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    let help_submenu = SubmenuBuilder::new(app, "Help")
        .item(&MenuItem::with_id(
            app,
            "help.how_to_use",
            "How to Use…",
            true,
            None::<&str>,
        )?)
        .item(&MenuItem::with_id(
            app,
            "help.database_details",
            "Database Details…",
            true,
            None::<&str>,
        )?)
        .separator()
        .item(&MenuItem::with_id(
            app,
            "help.faa_drs",
            "FAA Dynamic Regulatory System (web)",
            true,
            None::<&str>,
        )?)
        .item(&MenuItem::with_id(
            app,
            "help.federal_register",
            "Federal Register — Airworthiness Directives (web)",
            true,
            None::<&str>,
        )?)
        .item(&MenuItem::with_id(
            app,
            "help.ecfr",
            "eCFR — 14 CFR (web)",
            true,
            None::<&str>,
        )?)
        .build()?;

    MenuBuilder::new(app)
        .item(&app_submenu)
        .item(&file_submenu)
        .item(&edit_submenu)
        .item(&view_submenu)
        .item(&window_submenu)
        .item(&help_submenu)
        .build()
}

/// Handle a menu click. For UI-routed items we emit `menu:<id>` and let
/// React dispatch. For URL items we open the browser natively.
pub fn handle(app: &AppHandle<Wry>, id: &str) {
    match id {
        "help.faa_drs" => {
            open_url(app, "https://drs.faa.gov/");
        }
        "help.federal_register" => {
            open_url(
                app,
                "https://www.federalregister.gov/agencies/federal-aviation-administration",
            );
        }
        "help.ecfr" => {
            open_url(app, "https://www.ecfr.gov/current/title-14");
        }
        other => {
            // Tauri 2 emit() rejects '.' in event names — replace with '_'.
            // App.tsx on() applies the same replacement so both sides agree.
            let event_name = format!("menu:{}", other.replace('.', "_"));
            match app.emit(&event_name, ()) {
                Ok(()) => eprintln!("[menu] emitted: {event_name}"),
                Err(e) => eprintln!("[menu] EMIT FAILED for {event_name}: {e}"),
            }
        }
    }
}

fn open_url(app: &AppHandle<Wry>, url: &str) {
    use tauri_plugin_opener::OpenerExt;
    let _ = app.opener().open_url(url, None::<&str>);
}
