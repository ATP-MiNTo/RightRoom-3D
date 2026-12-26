//! Which URLs belong to the app itself.

use tauri::Url;

/// Whether `url` is the app's own page: the Tauri asset protocol (`tauri://localhost` on macOS
/// and Linux, `http(s)://tauri.localhost` on Windows) or, when given, the dev server.
pub fn is_app_url(url: &Url, dev_url: Option<&Url>) -> bool {
    let bundled = match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" => url.host_str() == Some("tauri.localhost"),
        _ => false,
    };
    (bundled && url.port().is_none()) || dev_url.is_some_and(|dev| url.origin() == dev.origin())
}

/// Whether `url` is a `blob:` URL made by the app's own page.
pub fn is_app_blob(url: &Url, dev_url: Option<&Url>) -> bool {
    url.scheme() == "blob" && Url::parse(url.path()).is_ok_and(|inner| is_app_url(&inner, dev_url))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(text: &str) -> Url {
        Url::parse(text).unwrap()
    }

    #[test]
    fn the_bundled_page_is_the_app() {
        for own in [
            "tauri://localhost",
            "tauri://localhost/index.html",
            "http://tauri.localhost/",
            "https://tauri.localhost/assets/a.js",
        ] {
            assert!(is_app_url(&url(own), None), "{own}");
        }
    }

    #[test]
    fn anything_else_is_not() {
        for other in [
            "https://example.com/",
            "http://localhost:5173/",
            "http://tauri.localhost:8080/",
            "http://tauri.localhost.example.com/",
            "http://tauri.localhost@example.com/",
            "tauri://example.com/",
            "about:blank",
            "data:text/html,x",
            "file:///etc/passwd",
        ] {
            assert!(!is_app_url(&url(other), None), "{other}");
        }
    }

    #[test]
    fn the_dev_server_counts_only_when_given() {
        let dev = url("http://localhost:5173/");
        assert!(is_app_url(&url("http://localhost:5173/x"), Some(&dev)));
        assert!(!is_app_url(&url("http://localhost:4173/"), Some(&dev)));
    }

    #[test]
    fn a_blob_url_belongs_to_the_origin_inside_it() {
        assert!(is_app_blob(&url("blob:tauri://localhost/5b0e"), None));
        assert!(is_app_blob(&url("blob:http://tauri.localhost/5b0e"), None));
        assert!(!is_app_blob(&url("blob:https://example.com/5b0e"), None));
        assert!(!is_app_blob(&url("blob:null/5b0e"), None));
        assert!(!is_app_blob(&url("tauri://localhost/"), None));
    }
}
