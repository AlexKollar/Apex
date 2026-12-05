// Apex — standalone shell.
//
// A single window on the dashboard the local bridge serves at
// http://localhost:8675. The bridge and the llamafile are
// untouched: start.sh starts them check-first (only when
// not already running) before this shell is launched, and boot-mode
// installs keep their services as they were.
//
// The window is titled "Apex" and carries the app icon.
// Closing it quits the app. There is no tray icon, no mini
// terminal, and no login autostart: a tray round was built and
// tested on the operator's machine, then reverted at his call —
// the tray/mini-terminal idea is parked on the roadmap, not gone.
// She runs when the operator launches her (application menu,
// start.sh) and not before.
//
// Single instance: the single-instance plugin is registered first,
// so launching the app again while she is running hands the launch
// to the existing instance, which raises her window, instead of
// spawning a duplicate.
//
// The documentation's own window: the dashboard's Docs pop-out
// opens another window entirely. A webview refuses window.open,
// so the shell does it natively instead — the dashboard invokes
// open_docs_window (window.__TAURI__ is exposed for exactly this),
// and the shell creates — or raises, if it already lives — a
// second window labeled "docs" on the same bridge dashboard
// flagged #popdocs, which boots into the docs-only view.
// close_docs_window and docs_window_open complete the round trip
// the dashboard's Pop back in and its dock polling drive.
//
// The invoke door itself (v0.9.5e): the dashboard is served
// from http://localhost:8675, which is a REMOTE origin to
// Tauri — and Tauri's IPC refuses every command invocation
// from a remote origin unless a capability grants it. For
// every build before this one there was no grant: build.rs
// declared no app manifest (so the allow-<command>
// permissions were never generated) and the config carried
// no capability, so each invoke() the page made rejected
// with "Command <name> not allowed by ACL" and the handlers
// below never ran — the Docs pop-out, the GitHub windows and
// the dock poll were all dead in the shell while the same
// page worked in a browser. The grant now stands in two
// halves: build.rs declares the five commands so their
// permissions exist, and tauri.conf.json's
// app.security.capabilities grants exactly those permissions
// to exactly that origin on the main and docs windows.
//
// New windows the page asks for on its own (window.open,
// target=_blank — a link inside a chat reply, a rendered
// page, a feature nobody routed): Tauri's default answer is
// Deny, and until this build nothing overrode it, so those
// requests died silently in the shell. The main window is
// therefore built in code (see main()) with an on_new_window
// handler as the floor under everything unanticipated:
// http(s) addresses are handed to the operator's browser
// (the same OS-opener body open_external_url uses) and the
// in-shell window is denied — the browser IS the window —
// and every other scheme is denied outright. Deliberate
// flows (the Row Account sign-in hop and its kin) do NOT
// ride this floor: they go through the bridge's open act,
// which confirms and names its failures; the floor is for
// what nobody anticipated, and it never opens anything the
// named commands wouldn't.
//
// External links: the dashboard's links must open in the
// operator's browser, not inside her webview — open_external_url
// hands an http(s) address (and nothing else) to the OS opener
// for exactly that.
//
// The GitHub section's Roadmap and Discussions tabs get windows
// of their own instead (open_github_window): the project board
// and the discussions live inside the app as native webview
// windows — a top-level load, which GitHub serves, rather than
// an embedded frame, which it refuses.
//
// Microphone: WebKitGTK denies webview permission requests by
// default and wry never answers them, so getUserMedia (push-to-talk,
// calls) silently failed in the shell while the same dashboard
// worked in a browser. On Linux the shell therefore answers the
// webview's permission requests directly (grant_media_permissions):
// the only page this webview ever loads is the operator's own
// local dashboard, so its mic requests are allowed. Other
// platforms use their OS prompt; macOS additionally needs the
// usage-description string the installer's app bundle carries.
//
// Before the window is created, main() waits (up to ~60s) for the
// bridge to answer /api/status as Apex, so a cold start lands
// on the dashboard rather than a connection-error page. If the
// bridge never answers, the app starts anyway and the webview's
// error page says why — start.log beside the app carries the
// launcher's side of the story.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::{Duration, Instant};
use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const BRIDGE_ADDR: &str = "127.0.0.1:8675";

fn bridge_answers() -> bool {
    let addr = match BRIDGE_ADDR.parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(800)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(800)));
    if stream
        .write_all(b"GET /api/status HTTP/1.0\r\nHost: localhost\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut buf = String::new();
    let _ = stream.take(16384).read_to_string(&mut buf);
    buf.contains("\"app\": \"Navi: Apex\"")
}

fn wait_for_bridge() {
    let deadline = Instant::now() + Duration::from_secs(60);
    while Instant::now() < deadline {
        if bridge_answers() {
            return;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
}

// Answer the webview's media-permission requests with "allow" — see
// the note at the top of this file. Linux-only: it reaches the
// WebKitGTK view through wry's platform handle, which is exactly
// the layer that was leaving the dashboard's mic requests
// unanswered. On macOS / Windows the OS consent flow applies.
#[cfg(target_os = "linux")]
fn grant_media_permissions(window: &WebviewWindow) {
    let _ = window.with_webview(|webview| {
        use webkit2gtk::{PermissionRequestExt, SettingsExt, WebViewExt};
        // The layer below permission (#6, the Build 6 gamble,
        // applied only once compile-verified): a default
        // WebKitGTK build can leave media capture itself off
        // in Settings, in which case allowing every permission
        // request still yields no microphone. Turn capture on
        // explicitly for this webview — the only page it ever
        // loads is the operator's own local dashboard.
        if let Some(settings) = webview.inner().settings() {
            settings.set_enable_media_stream(true);
            settings.set_enable_webrtc(true);
        }
        webview.inner().connect_permission_request(|_view, request| {
            request.allow();
            true
        });
    });
}

#[cfg(not(target_os = "linux"))]
fn grant_media_permissions(_window: &WebviewWindow) {}

fn show_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

const DOCS_URL: &str = "http://localhost:8675/#popdocs";

// The Docs pop-out's native half: open the documentation in
// another window entirely — a real second window of this app,
// raised instead of duplicated when it already exists.
#[tauri::command]
fn open_docs_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(docs) = app.get_webview_window("docs") {
        let _ = docs.unminimize();
        let _ = docs.show();
        let _ = docs.set_focus();
        return Ok(());
    }
    let url: tauri::Url = DOCS_URL.parse().map_err(|e| format!("bad docs URL: {e}"))?;
    WebviewWindowBuilder::new(&app, "docs", WebviewUrl::External(url))
        .title("Apex — Documentation")
        .inner_size(900.0, 1020.0)
        .min_inner_size(560.0, 480.0)
        .center()
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

// Pop back in: close the documentation's window, whichever side
// of the pair asked.
#[tauri::command]
fn close_docs_window(app: tauri::AppHandle) {
    if let Some(docs) = app.get_webview_window("docs") {
        let _ = docs.close();
    }
}

// The main window polls this so a docs window the operator closed
// on its own docks the wiki back into the Docs view.
#[tauri::command]
fn docs_window_open(app: tauri::AppHandle) -> bool {
    app.get_webview_window("docs").is_some()
}

// The GitHub section's webview windows: the Roadmap tab (Alex's
// GitHub project board) and the Discussions tab open as their own
// windows of this app, the same native pattern as the Docs window
// — a webview window loads the page at the top level, which is
// exactly what GitHub refuses to do inside an embedded frame on a
// web page. The page names are fixed here, not passed in: the
// dashboard asks for "roadmap" or "discussions" and the shell
// alone decides which address that means, so this is not a
// general webview launcher either. Issue windows (issue #24)
// follow the same rule one step removed: the dashboard passes
// "issue:<number>", the number must be digits only, and the
// shell builds the address itself — the page can never aim this
// window anywhere but an issue of AlexKollar/Apex.
#[tauri::command]
fn open_github_window(app: tauri::AppHandle, page: String) -> Result<(), String> {
    let (label, url, title) = if let Some(num) = page.strip_prefix("issue:") {
        if num.is_empty() || !num.chars().all(|c| c.is_ascii_digit()) {
            return Err(format!("bad issue number: {page}"));
        }
        (
            format!("issue-{num}"),
            format!("https://github.com/AlexKollar/Apex/issues/{num}"),
            format!("Apex — Issue #{num}"),
        )
    } else {
        match page.as_str() {
            "roadmap" => (
                "roadmap".to_string(),
                "https://github.com/users/AlexKollar/projects/9".to_string(),
                "Apex — Roadmap".to_string(),
            ),
            "discussions" => (
                "discussions".to_string(),
                "https://github.com/AlexKollar/Apex/discussions".to_string(),
                "Apex — Discussions".to_string(),
            ),
            _ => return Err(format!("unknown GitHub page: {page}")),
        }
    };
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    let parsed: tauri::Url = url.parse().map_err(|e| format!("bad GitHub URL: {e}"))?;
    WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(parsed))
        .title(&title)
        .inner_size(1080.0, 900.0)
        .min_inner_size(560.0, 480.0)
        .center()
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

// Hand one address to the OS opener — the platform body every
// external open in this shell shares: the open_external_url
// command below and the main window's new-window floor. The
// address rides as a single argv element, never a shell
// string. Callers gate the scheme before this is reached.
fn open_in_os_browser(url: &str) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    let spawned = std::process::Command::new("xdg-open").arg(url).spawn();
    #[cfg(target_os = "macos")]
    let spawned = std::process::Command::new("open").arg(url).spawn();
    #[cfg(target_os = "windows")]
    let spawned = std::process::Command::new("rundll32")
        .arg("url.dll,FileProtocolHandler")
        .arg(url)
        .spawn();
    spawned.map(|_| ()).map_err(|e| e.to_string())
}

// Open a link in the operator's real browser, outside her window —
// the dashboard's own links are the callers: its wiki, repo, and
// device sign-in links, and the links inside her chat replies.
// The webview would otherwise navigate itself away from the
// dashboard (or refuse), and those pages belong in a browser
// anyway. Only http(s) addresses ever open this way — every other
// scheme is refused, so this is not a general URL launcher.
#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("only http(s) links open externally".to_string());
    }
    open_in_os_browser(&url)
}

// The new-window floor's one decision (v0.9.5e): does this
// requested address belong in the operator's browser? Only
// http(s) — the same gate open_external_url keeps. Everything
// else (file:, data:, blob:, javascript:, the shell's own
// schemes) is denied outright: the floor hands the browser
// exactly what the named command would, and nothing more.
// Kept as its own function so the bench drives the decision
// itself, not a paraphrase of it.
fn new_window_goes_to_browser(url: &tauri::Url) -> bool {
    matches!(url.scheme(), "http" | "https")
}

fn main() {
    wait_for_bridge();
    tauri::Builder::default()
        // Registered first on purpose: when a second launch arrives,
        // the plugin hands it to this callback and the new process
        // exits — the running instance raises its window instead.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .invoke_handler(tauri::generate_handler![
            open_docs_window,
            close_docs_window,
            docs_window_open,
            open_github_window,
            open_external_url
        ])
        .setup(|app| {
            // The main window is built HERE, from its config
            // entry, not by the framework: the entry stands in
            // tauri.conf.json with "create": false, which
            // leaves the config as the one description of the
            // window (label, title, address, size, centering —
            // from_config carries them all) while construction
            // moves to code, because the new-window handler is
            // a builder-only setting and a config-built window
            // answers every window.open with the framework's
            // default Deny. The handler is the floor described
            // at the top of this file: an http(s) request goes
            // to the operator's browser and the in-shell window
            // is denied (the browser IS the window); anything
            // else is denied outright.
            let main_config = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .cloned()
                .ok_or("the shell configuration carries no main window")?;
            let main = WebviewWindowBuilder::from_config(app.handle(), &main_config)?
                .on_new_window(|url, _features| {
                    if new_window_goes_to_browser(&url) {
                        let _ = open_in_os_browser(url.as_str());
                    }
                    tauri::webview::NewWindowResponse::Deny
                })
                .build()?;
            grant_media_permissions(&main);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Apex");
}

#[cfg(test)]
mod tests {
    // The new-window floor's decision table. Run with
    // `cargo test` in any environment that builds the shell
    // (the bench in the build tree compiles this same
    // function's text against the url crate where the full
    // WebKitGTK stack is unavailable).
    use super::new_window_goes_to_browser;

    fn url(s: &str) -> tauri::Url {
        s.parse().expect("test URL parses")
    }

    #[test]
    fn http_and_https_go_to_the_browser() {
        assert!(new_window_goes_to_browser(&url("http://localhost:8675/#popdocs")));
        assert!(new_window_goes_to_browser(&url("https://github.com/AlexKollar/Apex")));
        assert!(new_window_goes_to_browser(
            &url("https://example.com/a?b=c#d")
        ));
    }

    #[test]
    fn every_other_scheme_is_denied() {
        for s in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,<b>x</b>",
            "blob:http://localhost:8675/9f2c",
            "about:blank",
            "tauri://localhost/",
            "mailto:someone@example.com",
        ] {
            assert!(!new_window_goes_to_browser(&url(s)), "{s}");
        }
    }
}
