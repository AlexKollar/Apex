#!/usr/bin/env python3
# Apex — the shell's push-to-talk recorder (v0.10.0e).
#
# A short-lived helper the Python shell spawns for one
# push-to-talk clip. It records the OS default input source
# (sounddevice, in whichever Python the shell found it in —
# her voice venv first) and writes a WAV where the shell
# told it to. The shell stops it by FLAG FILE: this helper
# polls for the flag between capture blocks and finalizes —
# stop is a signal it watches for, never a blocking call
# made against its own callback from another thread (the
# shape the #512 prescription names).
#
# The capture callback does exactly one thing: append the
# block to a bytearray. No locks are held across foreign
# calls; the stream is stopped and closed by the same
# thread that opened it.
#
# Exit codes: 0 recorded · 3 the microphone could not be
# opened (the words are on stderr) · 4 recorded, stopped by
# the cap · 5 no input device / empty capture · 6 this
# Python cannot import sounddevice (v0.10.5e, #512: its
# own code, so the shell composes the remedy from the
# condition IT detected — which venv, if any, stands on
# the seat — instead of this helper guessing).
import argparse
import os
import struct
import sys
import time
import wave

CAP_EXIT = 4


def fail(code, msg):
    sys.stderr.write(msg + "\n")
    sys.stderr.flush()
    return code


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--stop-flag", required=True)
    ap.add_argument("--max-seconds", type=float, default=120.0)
    a = ap.parse_args()

    try:
        import sounddevice as sd
    except Exception as e:
        return fail(6, "the sounddevice package is not importable "
                       "in the shell's recorder Python (%s): %s"
                       % (sys.executable, e))

    try:
        dev = sd.query_devices(kind="input")
    except Exception as e:
        return fail(5, "no input device could be read: %s" % e)
    if not dev:
        return fail(5, "no input device is present on this seat")
    rate = int(dev.get("default_samplerate") or 44100)

    buf = bytearray()

    def callback(indata, frames, time_info, status):
        # The one thing the callback does: append. (RawInputStream
        # hands CFFI buffers; bytes() copies the block out.)
        buf.extend(bytes(indata))

    capped = False
    try:
        stream = sd.RawInputStream(samplerate=rate, channels=1,
                                   dtype="float32",
                                   blocksize=1024,
                                   callback=callback)
    except Exception as e:
        return fail(3, "the microphone could not be opened: %s" % e)
    started = time.time()
    try:
        with stream:
            while True:
                if os.path.exists(a.stop_flag):
                    break
                if time.time() - started >= a.max_seconds:
                    capped = True
                    break
                time.sleep(0.05)
    except Exception as e:
        return fail(3, "recording failed: %s" % e)

    if not buf:
        return fail(5, "the recording was empty — no audio arrived "
                       "from the microphone")
    # float32 LE -> int16 PCM (stdlib only; no numpy on this road)
    n = len(buf) // 4
    floats = struct.unpack("<%df" % n, bytes(buf[:n * 4]))
    pcm = bytearray()
    for x in floats:
        if x > 1.0:
            x = 1.0
        elif x < -1.0:
            x = -1.0
        pcm += struct.pack("<h", int(x * 32767))
    with wave.open(a.out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(pcm))
    return CAP_EXIT if capped else 0


if __name__ == "__main__":
    sys.exit(main())
