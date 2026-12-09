#!/usr/bin/env bash
# Starts Navi: llamafile server (launch mode), the bridge, and her
# window. Apex stands alone now: the front door is the Python
# shell (shell/apex_shell.py, run with python3 — no binary, no
# build) opening her own window on the bridge's dashboard — no
# web browser is opened. The browser openers survive only as the
# fallback for an install where the shell sources cannot be
# verified against their stamp.
# Launch command: ./navi.llamafile --server --v2 plus the runtime
# flags from the hardware profile in config/navi.config.json
# (HW_FLAGS below; the fluid floor when the config has no profile).
set -euo pipefail
cd "$(dirname "$0")"
PORT="${NAVI_LLAMAFILE_PORT:-8080}"
HW_FLAGS="$(python3 - <<'PY' 2>/dev/null || echo "--ctx-size 4096 --threads 4 --batch-size 512"
import json
try:
    with open("config/navi.config.json") as f:
        cfg = json.load(f)
    rt = cfg.get("runtime") or {}
    hp = (cfg.get("hardware_profile") or {}).get("settings") or {}
    ctx = int(rt.get("ctx_size") or hp.get("ctxSize") or 4096)
    thr = int(rt.get("threads") or hp.get("threads") or 4)
    bat = int(rt.get("batch_size") or hp.get("batchSize") or 512)
    gpu = int(rt.get("gpu_layers") if rt.get("gpu_layers") is not None else (hp.get("gpuLayers") or 0))
    out = f"--ctx-size {ctx} --threads {thr} --batch-size {bat}"
    if gpu > 0:
        out += f" --n-gpu-layers {gpu}"
    print(out)
except Exception:
    print("--ctx-size 4096 --threads 4 --batch-size 512")
PY
)"


# Everything this launcher decides also lands in start.log beside
# the app. A menu/desktop launch has no terminal: the echoes go
# nowhere there, and a window that failed to open used to fail
# in total silence while the bridge ran fine. The log is how a
# menu launch explains itself after the fact.
#
# The log's home (v0.10.4e, #532): beside the launcher when that
# file can be opened for append — the zip layout, where the tree
# is the operator's own. A system-wide tree is not writable by
# the operator (the .deb's /opt tree is root-owned), and there
# every log_line used to die on the same Permission denied, one
# line of spam per decision, with the log itself never written.
# The launcher now probes the beside-itself log ONCE: when the
# probe fails, the log moves to the operator's state dir
# (XDG_STATE_HOME, else ~/.local/state) and the move is said
# once — on the terminal and as the fallback log's first line —
# instead of bleeding on every line. If even the state dir
# cannot be made, the log goes to /dev/null and that is said
# once too: a launch never fails over its log, and it never
# spams about it either.
LOG_FILE="start.log"
if ! ( >>"$LOG_FILE" ) 2>/dev/null; then
  _log_home="${XDG_STATE_HOME:-$HOME/.local/state}/navi-apex"
  if mkdir -p "$_log_home" 2>/dev/null && ( >>"$_log_home/start.log" ) 2>/dev/null; then
    LOG_FILE="$_log_home/start.log"
    echo "Apex: start.log beside the launcher is not writable — logging to $LOG_FILE instead." >&2
  else
    LOG_FILE="/dev/null"
    echo "Apex: no writable home for start.log (beside the launcher, or the state dir under $HOME) — this launch keeps no log." >&2
  fi
  unset _log_home
fi
log_line() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE" 2>/dev/null || true; }
if [ "$LOG_FILE" != "start.log" ] && [ "$LOG_FILE" != "/dev/null" ]; then
  log_line "log: start.log beside the launcher is not writable — the log lives here instead"
fi
log_line "launch: Apex starting (llamafile port $PORT, bridge port 8675)"

# Headless server mode (Build 12, issue #142): --headless starts
# the services only — llamafile (check-first, as below) and the
# supervised bridge — and opens no window. It is the mode the
# navi-bridge.service user unit runs, and the mode an operator
# brings Apex back with over SSH after a reboot.
HEADLESS=""
for _arg in "$@"; do
  if [ "$_arg" = "--headless" ]; then HEADLESS=1; fi
done
if [ -n "$HEADLESS" ]; then
  log_line "launch mode: headless — services only, no window"
fi

# Single-start ownership (v0.7.0e, #363): navi-llamafile.service
# (run-llamafile.sh) and this launcher start the same engine, and
# on the 2026-11-21 boot both spawned her at once and lost the
# 8080 bind — an owner mid-start (process alive, model still
# loading, port not yet answering) was invisible to a port-only
# check. The probes below name the other owner before any spawn:
# a navi.llamafile process on the box, or the service unit live.
# Both probes are guarded — a missing pgrep/systemctl or a failed
# probe reads as "no other owner", never as a crash.
llamafile_other_owner() {
  if command -v pgrep >/dev/null 2>&1 && pgrep -f "navi.llamafile" >/dev/null 2>&1; then
    return 0
  fi
  if command -v systemctl >/dev/null 2>&1; then
    _llama_unit="$(systemctl --user is-active navi-llamafile.service 2>/dev/null || true)"
    if [ "$_llama_unit" = "active" ] || [ "$_llama_unit" = "activating" ]; then
      return 0
    fi
  fi
  return 1
}

LLAMA_HANDLED=""
LLAMA_MAY_SPAWN=1
if curl -s --max-time 2 "http://localhost:$PORT/" >/dev/null 2>&1; then
  # Check first, always: a llamafile server is already answering —
  # started at boot, by an earlier launch, or by hand — so leave it
  # alone and just run the app. Spawning a second copy would only
  # fail to bind the port and litter the log with a dead start.
  echo "navi.llamafile is already running on port $PORT — leaving it alone."
  log_line "llamafile: already running on port $PORT — left alone"
  LLAMA_HANDLED=1
else
  if llamafile_other_owner; then
    # The port is silent but another owner is starting her: wait
    # for the port up to the same 120s, do not spawn. If she
    # answers, this launcher proceeds exactly as the
    # already-running path above does.
    echo "llamafile: another owner is starting her — waiting for the port, not spawning"
    log_line "llamafile: another owner is starting her — waiting for the port, not spawning"
    LLAMA_MAY_SPAWN=""
    for i in $(seq 1 120); do
      if curl -s --max-time 2 "http://localhost:$PORT/" >/dev/null 2>&1; then LLAMA_HANDLED=1; break; fi
      if ! llamafile_other_owner; then LLAMA_MAY_SPAWN=1; break; fi
      sleep 1
    done
    if [ -n "$LLAMA_HANDLED" ]; then
      echo "navi.llamafile is already running on port $PORT — leaving it alone."
      log_line "llamafile: the other owner's server is answering on port $PORT — left alone"
    elif [ -n "$LLAMA_MAY_SPAWN" ]; then
      # The other owner vanished without answering: this launcher
      # becomes the single owner and falls through to the spawn.
      echo "llamafile: the other owner vanished without answering — this launcher becomes the single owner and starts her"
      log_line "llamafile: the other owner vanished without answering — this launcher becomes the single owner and starts her"
    else
      # The other owner is still starting her after two minutes:
      # name it and do not race it — the bridge can retry the
      # start from the UI once the owner resolves, either way.
      echo "llamafile: another owner is still starting her after two minutes — not spawning; the bridge can retry the start: open the UI and click Connect." >&2
      log_line "llamafile: another owner still starting after 120s — not spawning"
      LLAMA_HANDLED=1
    fi
  fi
  if [ -z "$LLAMA_HANDLED" ] && [ -n "$LLAMA_MAY_SPAWN" ] && [ -x ./navi.llamafile ]; then
  echo "navi.llamafile is not running — starting it: ./navi.llamafile --server --v2 $HW_FLAGS (output: navi.llamafile.log) …"
  log_line "llamafile: not running — starting ./navi.llamafile --server --v2 $HW_FLAGS (hardware profile from config/navi.config.json)"
  # shellcheck disable=SC2086
  ./navi.llamafile --server --v2 $HW_FLAGS >> navi.llamafile.log 2>&1 &
  LLAMA_PID=$!
  for i in $(seq 1 120); do
    if curl -s --max-time 2 "http://localhost:$PORT/" >/dev/null 2>&1; then break; fi
    if ! kill -0 "$LLAMA_PID" 2>/dev/null; then
      echo "navi.llamafile exited during startup — last log lines:" >&2
      tail -n 5 navi.llamafile.log >&2 || true
      echo "The bridge can retry the start: open the UI and click Connect." >&2
      break
    fi
    sleep 1
  done
  elif [ -z "$LLAMA_HANDLED" ] && [ -n "$LLAMA_MAY_SPAWN" ]; then
  echo "navi.llamafile is not in $(pwd) — no local engine on this seat (Chapter 0.9: the installer ships zero engine bytes). The bridge runs at full strength; download the engine from Settings -> Persona, or choose a Mesh source in Settings -> Engine." >&2
  fi
fi

# The bridge runs on the voice venv's Python when that venv exists:
# it is a plain Python 3 with the (optional) speech engines
# installed, so her voice works; without the venv, the system
# python3 runs the same bridge, stdlib-only, voice unavailable
# until the engines are installed for it.
# v0.10.6e (#547): the search crosses the tree line, and the
# verdict is by EXECUTION — a candidate Python must import
# the engines before it is chosen, so an empty or broken
# venv (the #552 shape) never wins the launch over a working
# one. Her voice may stand in the sibling install tree (the
# per-user zip tree beside a system .deb tree, or the other
# way round); the bridge it launches runs on that Python
# either way, so no hand-made symlink is needed to join them.
PYTHON="python3"
voice_py_works() {
  [ -x "$1" ] && "$1" -c "import faster_whisper, kokoro" >/dev/null 2>&1
}
for cand in "voice/venv/bin/python" \
            "$HOME/.local/share/navi-apex/voice/venv/bin/python" \
            "/opt/navi-apex/voice/venv/bin/python"; do
  if voice_py_works "$cand"; then
    PYTHON="$cand"
    break
  fi
done
if [ "$PYTHON" = "python3" ] && [ -x "voice/venv/bin/python" ]; then
  # No candidate proved the engines, but this tree's venv
  # stands: run on it anyway (its Python is the one the
  # installer built for her voice; the bridge's own probes
  # will name whatever is wrong with it).
  PYTHON="voice/venv/bin/python"
fi

# The bridge exits with code 75 when it has been replaced — a newer
# bridge.py landed on disk, or a newer bridge claimed the port — so
# supervise it: relaunch on 75 and an update takes over on its own
# instead of leaving a zombie bridge answering with old code.
supervise_bridge() {
  while true; do
    code=0
    "$PYTHON" bridge.py || code=$?
    [ "$code" -eq 75 ] || break
    echo "Bridge replaced — relaunching the current build…"
    sleep 1
  done
}

BRIDGE_PORT="8675"
# Adoption (Build 12, issue #142): a Navi bridge already answering
# on the port — started at boot by navi-bridge.service, by an
# earlier headless start, or by hand — is ADOPTED, never doubled:
# a second bridge could only fight the first for the port. The
# desktop launch follows the same rule, so opening the app on a
# machine whose services are up uses them exactly as they are.
BRIDGE_ADOPTED=""
if curl -s --max-time 2 "http://localhost:$BRIDGE_PORT/api/status" 2>/dev/null | grep -q '"app": "Navi: Apex"'; then
  BRIDGE_ADOPTED=1
  echo "A Navi bridge is already answering on port $BRIDGE_PORT — adopting it, not starting a second one."
  log_line "bridge: already answering on port $BRIDGE_PORT — adopted, not doubled"
else
  echo "Starting bridge on http://localhost:$BRIDGE_PORT …"
  log_line "bridge: starting the supervised bridge on port $BRIDGE_PORT"
  supervise_bridge &
fi

if [ -n "$HEADLESS" ]; then
  # Verify the bridge is the thing answering before saying so —
  # the same discipline the window path below applies, kept in
  # the same log.
  for i in $(seq 1 40); do
    if curl -s --max-time 2 "http://localhost:$BRIDGE_PORT/api/status" 2>/dev/null | grep -q '"app": "Navi: Apex"'; then
      log_line "headless: bridge verified answering on port $BRIDGE_PORT — services up, no window"
      echo "Apex headless: services are up (llamafile port $PORT, bridge port $BRIDGE_PORT) — no window opened."
      break
    fi
    sleep 1
  done
  if [ -n "$BRIDGE_ADOPTED" ]; then
    # The adopted bridge is not our child, so `wait` has nothing
    # to hold: hold the foreground like a supervisor and step
    # aside when it stops answering.
    while curl -s --max-time 3 "http://localhost:$BRIDGE_PORT/api/status" 2>/dev/null | grep -q '"app": "Navi: Apex"'; do sleep 5; done
    log_line "headless: the adopted bridge stopped answering — exiting"
    exit 1
  fi
  wait
  exit 0
fi

# Her own window — the standalone Python shell (v0.10.0e) — is
# the front door. It is single-instance (a second launch focuses
# the window that is already open) and it loads the dashboard
# from the bridge, so the bridge verification below still gates
# the open exactly as it did for the browser. There is no shell
# binary anymore: the shell is shell/apex_shell.py, run with
# python3. Only an install where the shell sources cannot be
# verified (or python3 cannot run them) falls back to a
# browser; the dashboard itself stays reachable at the same URL
# regardless.
# The shell sources are launched only when the stamp beside
# start.sh covers them — the same hash the installer writes
# after verifying the runtime. Sources from another build are
# a different app wearing this one's name. Verdicts: 0 =
# verified current, 1 = verified stale (or no sources), 2 =
# cannot verify (no hashing tool) — unverifiable launches as
# before, because a missing sha256sum must not strand the
# operator.
shell_sources_hash() {
  local dir="shell"
  # Same rule as the installer's copy of this hash: the shell icon
  # is optional — a clone install has no binary icon files, and
  # hashing must not fail over a cosmetic file. With the icon
  # present it is hashed in its usual place, unchanged.
  local files="apex_shell.py bridge_shim.js ptt_recorder.py"
  if [ -f "$dir/icons/icon.png" ]; then files="$files icons/icon.png"; fi
  files="$files README.md"
  local f
  for f in $files; do
    if [ ! -f "$dir/$f" ]; then echo ""; return; fi
  done
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "$dir" && sha256sum $files | sha256sum | awk '{print $1}')
  elif command -v shasum >/dev/null 2>&1; then
    (cd "$dir" && shasum -a 256 $files | shasum -a 256 | awk '{print $1}')
  else
    echo ""
  fi
}

shell_is_current() {
  [ -f "./shell/apex_shell.py" ] || return 1
  local h s
  h="$(shell_sources_hash)"
  if [ -z "$h" ]; then return 2; fi
  s=""
  if [ -f "./navi-apex-shell.stamp" ]; then s="$(cat ./navi-apex-shell.stamp)"; fi
  if [ "$s" = "$h" ]; then return 0; fi
  return 1
}

open_window() {
  if [ -f "./shell/apex_shell.py" ] && command -v python3 >/dev/null 2>&1; then
    local verdict=0
    shell_is_current || verdict=$?
    if [ "$verdict" -eq 1 ]; then
      echo "Apex: the shell sources beside start.sh are STALE — their stamp does not cover shell/ — not launching them. Re-run the installer so it can verify and stamp them; the dashboard opens in the browser meanwhile." >&2
      log_line "window: the shell sources beside start.sh are STALE — their stamp does not cover shell/ — not launching them. Re-run the installer so it can verify and stamp them."
      log_line "window: falling back to the browser until the shell is stamped"
      open_browser_fallback
      return 0
    fi
    if [ "$verdict" -eq 2 ]; then
      log_line "window: cannot verify the shell sources against their stamp (no sha256sum/shasum) — launching them as-is"
    fi
    # The shell step always speaks (#518): before the
    # launch, the shell's own --verify probe gives its
    # verdict in its own words — the same words a direct
    # run of apex_shell.py prints. A refusal is echoed to
    # this terminal AND the log, and the browser fallback
    # follows it, exactly as a direct shell run leaves the
    # dashboard in the browser. The failure this ends: a
    # launcher that adopted the bridge, launched the shell
    # into the log alone, and exited in silence when the
    # shell refused — the window step's verdict known only
    # to a log nobody had opened (Alex's seat, v0.10.0e).
    local verify_out="" verify_code=0
    verify_out="$(python3 ./shell/apex_shell.py --verify 2>&1)" || verify_code=$?
    if [ "$verify_code" -ne 0 ]; then
      echo "Apex: the shell's verify probe refused the window:" >&2
      printf '%s\n' "$verify_out" >&2
      log_line "window: the shell's verify probe refused the window: $verify_out"
      log_line "window: falling back to the browser until the shell can open"
      open_browser_fallback
      return 0
    fi
    log_line "window: verify probe OK — $verify_out"
    log_line "window: opening the standalone Apex window (Python shell)"
    python3 ./shell/apex_shell.py >>"$LOG_FILE" 2>&1 &
    return 0
  fi
  echo "Apex: no Python shell beside start.sh (or no python3) — the dashboard opens in the browser instead. Re-run the installer; her window needs no build, only its runtime." >&2
  log_line "window: no Python shell beside start.sh (or no python3) — falling back to the browser (re-run the installer; her window needs no build, only its runtime)"
  open_browser_fallback
}

open_browser_fallback() {
  local url="http://localhost:$BRIDGE_PORT"
  # Try each opener in turn and CHECK that it worked. An opener
  # that merely exists but fails — xdg-open with no default
  # browser registered answers "no method available" and exits
  # nonzero — must fall through to the next opener instead of
  # ending the attempt. That unchecked single xdg-open call was
  # the menu-launch failure: the bridge came up, the dashboard
  # was live, and the browser step died without a sound where
  # nobody could see it (a menu launch has no terminal).
  if command -v xdg-open >/dev/null 2>&1 && xdg-open "$url" >>"$LOG_FILE" 2>&1; then
    log_line "browser: opened $url with xdg-open"
    return 0
  fi
  if command -v gio >/dev/null 2>&1 && gio open "$url" >>"$LOG_FILE" 2>&1; then
    log_line "browser: opened $url with gio open"
    return 0
  fi
  if command -v sensible-browser >/dev/null 2>&1 && sensible-browser "$url" >>"$LOG_FILE" 2>&1; then
    log_line "browser: opened $url with sensible-browser"
    return 0
  fi
  if command -v open >/dev/null 2>&1 && open "$url" >>"$LOG_FILE" 2>&1; then
    log_line "browser: opened $url with open"
    return 0
  fi
  local b
  for b in firefox chromium chromium-browser google-chrome google-chrome-stable brave-browser microsoft-edge; do
    if command -v "$b" >/dev/null 2>&1; then
      "$b" "$url" >>"$LOG_FILE" 2>&1 &
      log_line "browser: launched $b with $url"
      return 0
    fi
  done
  log_line "browser: NO opener worked — the dashboard is live at $url; open it manually. (Tried xdg-open, gio, sensible-browser, open, and the common browser binaries; their output is above in this log.)"
  echo "Could not open a browser automatically — the dashboard is live at $url" >&2
  return 1
}

# Open her window once the process answering on the bridge port
# is a Navi bridge. Any build counts: when the answering bridge
# is an older or newer build than this launcher, its dashboard
# is still Navi — it carries the BRIDGE OUT OF DATE banner for
# exactly that case — and demanding an exact stamp match here
# stranded the operator with a running app and no window, the
# refusal explained only to a terminal a menu launch doesn't
# have. A page that is NOT a Navi bridge at all still blocks
# the open, and gets named — in the log as well as the terminal.
BRIDGE_STAMP="2026-11-09.91"
OPENED=""
for i in $(seq 1 40); do
  STATUS=$(curl -s --max-time 2 "http://localhost:$BRIDGE_PORT/api/status" 2>/dev/null || true)
  if printf '%s' "$STATUS" | grep -q '"app": "Navi: Apex"'; then
    OPENED=1
    STAMP_NEEDLE="\"bridge\": \"$BRIDGE_STAMP\""
    if printf '%s' "$STATUS" | grep -qF "$STAMP_NEEDLE"; then
      log_line "verify: this build's bridge ($BRIDGE_STAMP) is answering on port $BRIDGE_PORT"
    else
      log_line "verify: a Navi bridge of a different build than $BRIDGE_STAMP is answering on port $BRIDGE_PORT — opening it anyway; its dashboard flags the mismatch"
    fi
    break
  fi
  sleep 1
done
if [ -n "$OPENED" ]; then
  open_window || true
else
  TITLE=$(curl -s --max-time 2 "http://localhost:$BRIDGE_PORT/" 2>/dev/null | grep -oiE '<title[^>]*>[^<]*</title>' | head -1 | sed -E 's/<[^>]+>//g' || true)
  if [ -n "$TITLE" ]; then
    log_line "verify: port $BRIDGE_PORT is held by a different program (its page is titled "$TITLE") — window not opened"
    echo "Not opening the window: http://localhost:$BRIDGE_PORT is served by a different program (its page is titled \"$TITLE\")," >&2
    echo "not by the Apex bridge — her window would show that program's page, not this dashboard." >&2
    echo "Quit the program holding the port (find it with: lsof -i :$BRIDGE_PORT), then launch Apex again." >&2
  elif curl -s --max-time 2 http://localhost:8765/api/status 2>/dev/null | grep -q '"app": "Navi: Apex"'; then
    # A Navi bridge answering on the PREVIOUS package's port can only
    # be a bridge process from that older install still running (this
    # build's bridge binds $BRIDGE_PORT and nothing else). Name it
    # and say how to clear it instead of the generic shrug — this is
    # the exact shape of the port-change stranding: the old bridge
    # alive on 8765, the new launcher polling $BRIDGE_PORT in vain.
    log_line "verify: a previous install's Navi bridge is answering on the old port 8765 — window not opened"
    echo "Not opening the window: a Navi bridge from a previous install is still running on the old port, http://localhost:8765," >&2
    echo "and this build's bridge never took port $BRIDGE_PORT. Stop the old bridge (find it with: lsof -i :8765, or run:" >&2
    echo "pkill -f bridge.py), then launch Apex again." >&2
  else
    log_line "verify: no Navi bridge answered on port $BRIDGE_PORT — window not opened; see the bridge output in this folder"
    echo "The Navi bridge did not answer on http://localhost:$BRIDGE_PORT — not opening the window. See the bridge output above." >&2
  fi
fi
wait
