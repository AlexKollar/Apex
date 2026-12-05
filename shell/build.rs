// The app manifest (v0.9.5e): the shell's five commands are
// declared here so tauri-build generates an allow-<command>
// permission for each. Until this build the manifest was
// never declared, so the permissions did not exist — and
// with no capability granting them to the dashboard's
// origin, Tauri's IPC refused every invoke() the page made
// ("Command open_docs_window not allowed by ACL") and the
// handlers in src/main.rs never ran. The grant itself lives
// in tauri.conf.json (app.security.capabilities): exactly
// these five narrow commands, for exactly the bridge's
// origin, on the main and docs windows — nothing broader.
fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "open_docs_window",
                "close_docs_window",
                "docs_window_open",
                "open_github_window",
                "open_external_url",
            ]),
        ),
    )
    .expect("failed to run the Tauri build");
}
