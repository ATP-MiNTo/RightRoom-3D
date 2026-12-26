//! Saving the files the page exports. The web app downloads a `blob:` URL through a link with a
//! `download` name. The webview proposes a path built from that name (WebView2 and the wry code
//! for WKWebView and WebKitGTK all pass it as the destination), so only its file name is kept,
//! made safe, and placed in the Downloads folder without replacing anything.

use crate::origin;
use std::path::{Path, PathBuf};
use tauri::Url;

/// What the app exports: projects, plans and 3D views.
const EXTENSIONS: [&str; 3] = ["roomplan", "png", "pdf"];
/// Longest file stem kept, in bytes. File systems allow 255 for the whole name.
const MAX_STEM_BYTES: usize = 180;
/// Names Windows keeps for devices, whatever the extension.
const RESERVED: [&str; 4] = ["con", "prn", "aux", "nul"];

/// Decides on a download. Returns false to cancel it, else points `destination` at a new file in
/// `downloads`.
pub fn accept(
    url: &Url,
    destination: &mut PathBuf,
    dev_url: Option<&Url>,
    downloads: Option<&Path>,
) -> bool {
    if !origin::is_app_blob(url, dev_url) {
        return false;
    }
    let suggested = destination
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let (Some(name), Some(dir)) = (safe_name(&suggested), downloads) else {
        return false;
    };
    if std::fs::create_dir_all(dir).is_err() {
        return false;
    }
    let free = free_path(dir, &name, |p| p.symlink_metadata().is_ok());
    let Some(path) = free else {
        return false;
    };
    *destination = path;
    true
}

/// A plain file name with an allowed extension, or `None`.
fn safe_name(suggested: &str) -> Option<String> {
    let base = suggested.rsplit(['/', '\\']).next().unwrap_or_default();
    let cleaned: String = base
        .chars()
        .filter(|c| !c.is_control() && !is_bidi_control(*c))
        .map(|c| if "<>:\"|?*".contains(c) { '-' } else { c })
        .collect();
    let trimmed = cleaned
        .trim_start_matches(|c: char| c == '.' || c.is_whitespace())
        .trim_end_matches(|c: char| c == '.' || c.is_whitespace());
    let (stem, extension) = match trimmed.rsplit_once('.') {
        Some(parts) => parts,
        // A name that was nothing but dots and an extension: ".png".
        None => ("download", trimmed),
    };
    let extension = extension.to_ascii_lowercase();
    if !EXTENSIONS.contains(&extension.as_str()) {
        return None;
    }
    let mut end = stem.len().min(MAX_STEM_BYTES);
    while !stem.is_char_boundary(end) {
        end -= 1;
    }
    let stem = stem[..end].trim_end();
    let reserved = if is_reserved(stem) { "_" } else { "" };
    Some(format!("{reserved}{stem}.{extension}"))
}

fn is_bidi_control(c: char) -> bool {
    matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
}

fn is_reserved(stem: &str) -> bool {
    let device = stem.split('.').next().unwrap_or_default().trim_end();
    let device = device.to_lowercase();
    if RESERVED.contains(&device.as_str()) {
        return true;
    }
    let port = device
        .strip_prefix("com")
        .or_else(|| device.strip_prefix("lpt"));
    port.is_some_and(|n| n.chars().count() == 1 && "0123456789¹²³".contains(n))
}

/// `dir/name`, or `dir/stem (2).ext` and so on, whichever is free first.
fn free_path(dir: &Path, name: &str, exists: impl Fn(&Path) -> bool) -> Option<PathBuf> {
    let (stem, extension) = name.rsplit_once('.')?;
    std::iter::once(dir.join(name))
        .chain((2..1000).map(|n| dir.join(format!("{stem} ({n}).{extension}"))))
        .find(|path| !exists(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn safe(name: &str) -> Option<String> {
        safe_name(name)
    }

    #[test]
    fn keeps_the_names_the_app_exports() {
        for name in [
            "My flat.roomplan",
            "My flat-plan.png",
            "My flat-plan.pdf",
            "ห้องนอน.roomplan",
            "v1.2 final.png",
        ] {
            assert_eq!(safe(name).as_deref(), Some(name));
        }
        assert_eq!(safe("A.PNG").as_deref(), Some("A.png"));
    }

    #[test]
    fn refuses_other_kinds_of_file() {
        for name in [
            "",
            "run.exe",
            "a.sh",
            "a.png.exe",
            "a",
            "a.html",
            "a.roomplan.command",
        ] {
            assert_eq!(safe(name), None, "{name}");
        }
    }

    #[test]
    fn leaves_only_a_plain_base_name() {
        assert_eq!(safe("../../etc/x.png").as_deref(), Some("x.png"));
        assert_eq!(safe("C:\\Windows\\x.pdf").as_deref(), Some("x.pdf"));
        assert_eq!(safe(".hidden.png").as_deref(), Some("hidden.png"));
        assert_eq!(safe(" .. spaced.png. ").as_deref(), Some("spaced.png"));
        assert_eq!(safe(".png").as_deref(), Some("download.png"));
        assert_eq!(safe("a:b*c?.png").as_deref(), Some("a-b-c-.png"));
        assert_eq!(safe("a\u{0}b\n\u{202e}c.png").as_deref(), Some("abc.png"));
    }

    #[test]
    fn avoids_windows_device_names() {
        assert_eq!(safe("CON.png").as_deref(), Some("_CON.png"));
        assert_eq!(safe("lpt1.a.pdf").as_deref(), Some("_lpt1.a.pdf"));
        assert_eq!(safe("com².png").as_deref(), Some("_com².png"));
        assert_eq!(safe("console.png").as_deref(), Some("console.png"));
        assert_eq!(safe("com10.png").as_deref(), Some("com10.png"));
    }

    #[test]
    fn cuts_a_long_name_on_a_character() {
        let name = safe(&format!("{}.roomplan", "é".repeat(400))).unwrap();
        assert_eq!(name, format!("{}.roomplan", "é".repeat(MAX_STEM_BYTES / 2)));
    }

    #[test]
    fn numbers_a_name_that_is_taken() {
        let dir = Path::new("/d");
        let taken = [dir.join("a.png"), dir.join("a (2).png")];
        let free = free_path(dir, "a.png", |p| taken.iter().any(|t| t == p));
        assert_eq!(free, Some(dir.join("a (3).png")));
        assert_eq!(free_path(dir, "a.png", |_| true), None);
    }

    #[test]
    fn saves_an_own_blob_into_the_downloads_folder_without_overwriting() {
        let dir = std::env::temp_dir().join(format!("rightroom-dl-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let own = Url::parse("blob:tauri://localhost/1").unwrap();
        let mut destination = PathBuf::from("/elsewhere/a.png");
        assert!(accept(&own, &mut destination, None, Some(&dir)));
        assert_eq!(destination, dir.join("a.png"));
        std::fs::write(&destination, b"x").unwrap();
        let mut destination = PathBuf::from("a.png");
        assert!(accept(&own, &mut destination, None, Some(&dir)));
        assert_eq!(destination, dir.join("a (2).png"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn cancels_other_origins_and_other_files() {
        let dir = std::env::temp_dir();
        for (url, name) in [
            ("https://example.com/a.png", "a.png"),
            ("blob:https://example.com/1", "a.png"),
            ("data:image/png,x", "a.png"),
            ("blob:tauri://localhost/1", "a.exe"),
        ] {
            let url = Url::parse(url).unwrap();
            let mut destination = PathBuf::from(name);
            assert!(!accept(&url, &mut destination, None, Some(&dir)), "{url}");
        }
        let own = Url::parse("blob:tauri://localhost/1").unwrap();
        assert!(!accept(&own, &mut PathBuf::from("a.png"), None, None));
    }
}
