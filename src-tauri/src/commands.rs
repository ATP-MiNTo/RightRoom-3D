//! The only things the page can ask of the app. None takes an argument, and each answers only the
//! main window while it shows the app's own page.

use crate::update::{Snapshot, UpdateService};
use crate::{origin, MAIN_WINDOW};
use std::sync::Arc;
use tauri::{Manager, Runtime, State, WebviewWindow};

type Service<'a> = State<'a, Arc<UpdateService>>;

const REFUSED: &str = "refused";

fn allow<R: Runtime>(window: &WebviewWindow<R>) -> Result<(), &'static str> {
    let dev_url = window.config().build.dev_url.as_ref();
    let dev_url = dev_url.filter(|_| cfg!(debug_assertions));
    let own = window.label() == MAIN_WINDOW
        && window
            .url()
            .is_ok_and(|url| origin::is_app_url(&url, dev_url));
    own.then_some(()).ok_or(REFUSED)
}

// The commands are async so that they run on the async runtime, where the service spawns.

#[tauri::command]
async fn update_state<R: Runtime>(
    window: WebviewWindow<R>,
    service: Service<'_>,
) -> Result<Snapshot, &'static str> {
    allow(&window)?;
    Ok(service.snapshot())
}

#[tauri::command]
async fn update_check<R: Runtime>(
    window: WebviewWindow<R>,
    service: Service<'_>,
) -> Result<Snapshot, &'static str> {
    allow(&window)?;
    Ok(service.check().await)
}

#[tauri::command]
async fn update_download<R: Runtime>(
    window: WebviewWindow<R>,
    service: Service<'_>,
) -> Result<bool, &'static str> {
    allow(&window)?;
    Ok(service.download())
}

#[tauri::command]
async fn update_defer<R: Runtime>(
    window: WebviewWindow<R>,
    service: Service<'_>,
) -> Result<bool, &'static str> {
    allow(&window)?;
    Ok(service.defer())
}

#[tauri::command]
async fn update_install<R: Runtime>(
    window: WebviewWindow<R>,
    service: Service<'_>,
) -> Result<bool, &'static str> {
    allow(&window)?;
    Ok(service.install())
}

#[tauri::command]
async fn update_seen<R: Runtime>(
    window: WebviewWindow<R>,
    service: Service<'_>,
) -> Result<(), &'static str> {
    allow(&window)?;
    service.seen();
    Ok(())
}

pub fn handler<R: Runtime>() -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        update_state,
        update_check,
        update_download,
        update_defer,
        update_install,
        update_seen
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::update::{platform_backend_unsupported, system_clock};
    use serde_json::{json, Value};
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{mock_builder, mock_context, noop_assets, MockRuntime, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    fn app_with_window(label: &str) -> (tauri::App<MockRuntime>, WebviewWindow<MockRuntime>) {
        let app = mock_builder()
            .invoke_handler(handler())
            .build(mock_context(noop_assets()))
            .unwrap();
        app.manage(UpdateService::new(
            platform_backend_unsupported(),
            system_clock(),
            "1.2.3",
            None,
        ));
        let window = WebviewWindowBuilder::new(&app, label, WebviewUrl::default())
            .build()
            .unwrap();
        (app, window)
    }

    fn invoke(window: &WebviewWindow<MockRuntime>, cmd: &str, url: &str) -> Result<Value, Value> {
        tauri::test::get_ipc_response(
            window,
            InvokeRequest {
                cmd: cmd.into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: url.parse().unwrap(),
                body: InvokeBody::default(),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|body| body.deserialize().unwrap())
    }

    #[test]
    fn the_page_reaches_the_six_commands_without_a_capability() {
        let (_app, window) = app_with_window(MAIN_WINDOW);
        let url = "tauri://localhost";
        let idle = json!({
            "supported": false, "installable": false, "state": "idle", "current": "1.2.3",
            "latest": null, "entries": [], "mode": null, "progress": null, "whatsNew": null
        });
        assert_eq!(invoke(&window, "update_state", url), Ok(idle.clone()));
        assert_eq!(invoke(&window, "update_check", url), Ok(idle));
        for cmd in ["update_download", "update_defer", "update_install"] {
            assert_eq!(invoke(&window, cmd, url), Ok(json!(false)), "{cmd}");
        }
        assert_eq!(invoke(&window, "update_seen", url), Ok(Value::Null));
    }

    #[test]
    fn a_remote_page_and_another_window_get_nothing() {
        let (_app, window) = app_with_window(MAIN_WINDOW);
        assert!(invoke(&window, "update_state", "https://example.com/").is_err());
        let (_app, other) = app_with_window("other");
        assert_eq!(
            invoke(&other, "update_state", "tauri://localhost"),
            Err(json!(REFUSED))
        );
    }
}
