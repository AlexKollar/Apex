# The standalone window

Apex opens in her own window — no web browser. Since v0.10.0e
(the unfucked build) the window is a **Python shell**: PyGObject
driving the operating system's own WebKitGTK (WebKit 6.0 / GTK 4
where the seat carries the newer stack, or WebKit2 4.1 / GTK 3).
The backend loader probes the seat's typelib catalogue without
pinning a Gtk version, then requires the chosen pair exactly
once (v0.10.1e, #518) and loads each namespace by importing its
submodule — importing the gi.repository package alone does not
load them, and a bare getattr does not resolve them on real
PyGObject (v0.10.2e, #523).
No Chromium is bundled, no Rust is compiled, and there is no shell
binary at all — the installer verifies the runtime, stamps these
sources, and start.sh runs `shell/apex_shell.py` with python3.
The verify-and-stamp runs on every install, headless included:
the probe is display-free, and the stamp is the one contract
every install path — a terminal install and the updater's apply
path alike — leaves behind (v0.10.2e, #522).
Where the two backends' APIs diverge, the shell resolves by
capability, never by version guessing: the UserScript frames
enum is read under whichever name the seat's typelib carries
(WebKitGTK renamed it; v0.10.3e, #527), and the
download-started signal is connected on whichever object
carries it — the network session on 6.0, the web context on
4.1. The pyshell bench's catalogue mode (section C) runs the
whole view-construction path against fake namespaces built
from the real GIR catalogues of both backends, so a rename
upstream benches red here before it can crash a seat.

The Tauri/Rust shell that stood here through v0.9.6e is retired.
What it cost the house is the record: the ACL gate that made the
dashboard a remote origin in its own house (v0.9.5e), the
per-seat Rust toolchain and the 12-module development closure
the installer carried only to compile it, and the stale-binary
failure class (#233) that a stamp on a binary could never fully
close. A stamp over sources, verified by the launcher, is the
whole contract now.

The shell changes nothing underneath it. The bridge and the
llamafile run exactly as before, and the window simply loads the
dashboard the bridge serves at http://localhost:8675:

- **Check-first startup** lives in the launcher (start.sh):
  the bridge and the llamafile start only when they are
  not already running, and boot-mode installs keep their service
  behavior. The shell itself also waits up to ~60s for the bridge to
  answer before its window appears, so a cold start lands on the
  dashboard, not an error page.
- **Single instance**: Gtk.Application hands a second launch to
  the running instance, which raises her window.
- **The page's invoke door**: the injected `bridge_shim.js`
  stands up `window.__TAURI__.core.invoke` over WebKit's script
  message handler, so the dashboard's shell contract — the Docs
  pop-out (`open_docs_window` / `close_docs_window` /
  `docs_window_open`), the GitHub windows, the external-link
  hand-off — works unchanged, with no ACL and no capability
  files. A refused invoke rejects with the shell's own words,
  and the page names them on the card.
- **New windows** the page asks for on its own ride the
  webview's "create" floor: http(s) goes to the operator's
  browser, everything else is denied — the same floor the Rust
  shell's `on_new_window` laid.
- **The microphone**: the webview's permission requests are
  answered and media capture is enabled in its settings. And
  push-to-talk capture is the shell's own: `shell_ptt_start` /
  `shell_ptt_stop` run `ptt_recorder.py`, a short-lived helper
  that records the OS default source and is stopped by flag
  file under a watchdog; the WAV goes to the bridge's
  `/api/voice/stt` for transcription. Neither the webview's
  MediaRecorder nor the bridge's recorder is on that road.
- **Downloads** the webview itself starts land in ~/Downloads
  under their suggested names; a failure is named in the page.
  (Downloads the page routes deliberately ride the bridge's
  downloads act, as before.)

Verify the window can open on a seat without launching it:

    python3 shell/apex_shell.py --verify
