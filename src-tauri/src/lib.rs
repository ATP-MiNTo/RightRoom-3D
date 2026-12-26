//! RightRoom 3D desktop app. A Tauri shell around the built web app, which Tauri serves from the
//! binary under one fixed origin, so projects in IndexedDB survive restarts and updates. The page
//! has no plugin or core permission: it reaches only the update commands in `commands`.

mod commands;
mod download;
mod origin;
mod update;

use std::path::PathBuf;
use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const MAIN_WINDOW: &str = "main";

pub fn run() {
    let context = tauri::generate_context!();
    // The updater plugin refuses to start without a complete `plugins.updater` entry, which only
    // the release build overlay carries. Without one (or with the placeholder key) it is not
    // registered and the update commands report "not supported".
    let updater = update::updater_config_enabled(context.config().plugins.0.get("updater"));
    let mut builder = tauri::Builder::default()
        // Registered first: a second launch hands over to the running copy and exits.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .invoke_handler(commands::handler());
    if updater {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    builder
        .setup(move |app| {
            let store = app.path().app_data_dir().ok().map(|d| d.join("update"));
            let service = update::UpdateService::new(
                update::platform_backend(app.handle().clone(), updater),
                update::system_clock(),
                env!("CARGO_PKG_VERSION"),
                store,
            );
            // An update saved for this start is installed before any window exists (15 s at most
            // to look for it; offline starts normally).
            tauri::async_runtime::block_on(service.apply_pending());
            app.manage(service);
            build_window(app)?;
            Ok(())
        })
        .run(context)
        .expect("RightRoom 3D could not start");
}

fn downloads_dir(app: &tauri::App) -> Option<PathBuf> {
    let paths = app.path();
    paths
        .download_dir()
        .ok()
        .or_else(|| paths.home_dir().ok().map(|home| home.join("Downloads")))
}

fn build_window(app: &tauri::App) -> tauri::Result<()> {
    let dev_url = app
        .config()
        .build
        .dev_url
        .clone()
        .filter(|_| cfg!(debug_assertions));
    let downloads = downloads_dir(app);
    let navigation_dev_url = dev_url.clone();
    WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::default())
        .title("RightRoom 3D")
        .inner_size(1440.0, 900.0)
        .min_inner_size(1024.0, 640.0)
        .center()
        .resizable(true)
        // The materials dialog takes dropped photos, so drops go to the page, not to Tauri.
        .disable_drag_drop_handler()
        .on_navigation(move |url| {
            let dev = navigation_dev_url.as_ref();
            // A click on a download link is a navigation to a blob: URL on WebKitGTK.
            origin::is_app_url(url, dev) || origin::is_app_blob(url, dev)
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(move |_, event| match event {
            DownloadEvent::Requested { url, destination } => {
                download::accept(&url, destination, dev_url.as_ref(), downloads.as_deref())
            }
            _ => true,
        })
        .build()?;
    Ok(())
}
