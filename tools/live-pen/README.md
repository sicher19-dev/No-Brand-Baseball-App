# Live Pen

The lab screen for a bullpen at the Florida facility: the Execution Lab on the left, mocap on the right,
one row per pitch. It runs on the mocap laptop (ISEWORLWIDE) next to QTM and Theia. Python 3 standard
library only: nothing to install beyond Python.

Built 2026-12-15 on site. Checked on that laptop against the real QTM (2026.2, build 17495) and the
morning's 18 real captures; checked here with a stand-in QTM, a synthetic Theia file and a browser
end-to-end. A live TrackMan pitch has not been through it yet.

## Run

Double-click `Start Live Pen.bat`. A console window opens (keep it open) and the screen opens at
<http://localhost:8765>. Close the console to stop. A second copy refuses to start while one runs.

## What it does

| Part | File | |
|---|---|---|
| QTM events | `nb_live/qtm.py` | Listens on QTM's real-time port (22223, little-endian, protocol 1.25). Only listens: it never takes control, starts or stops a capture. Capture Started / Stopped / Saved make a take. |
| Captures | `nb_live/captures.py` | Watches `Documents\Baseball\Data\<player>\<session>\` (never writes there). The Miqus `.avi` files mark a capture; `<measurement>_Theia.c3d` brings mechanics. Reads player height and the per-pitch comment from `session.xml`. Static trials are skipped. |
| Mechanics | `nb_live/theia.py` | Reads Theia's 4x4 segment poses from the c3d ROTATION section. Release = peak wrist speed. Peak pelvis, torso, upper-arm and forearm angular speed with their times; sequence pelvis → torso → arm; hip-shoulder separation (pelvis ahead of torso in the ground plane, before release); stride = lead foot at release from the back foot at the balance point. |
| Screen and log | `nb_live/server.py`, `nb_live/web/index.html` | Serves the screen at `/` and the app's `www/` for everything else, on 127.0.0.1 only. Logs every event, capture and pitch to `Documents\NoBrand Live Pen\sessions\live-pen-<date>.jsonl`. |

**One Execution Lab.** The left pane is `www/lab/execution/pen.html` from this repo, served from the same
origin as the Live Pen screen, so the two share browser storage. The screen reads the bullpen the page
saves and posts each new pitch to the server, which pairs it with the QTM take whose window holds its
arrival (capture start − 2 s to stop + 15 s). With QTM not connected it falls back on when the video landed.
Change the Execution Lab here and the Live Pen shows the change on the next reload: there is no copy.
A Live Pen folder that is not inside a checkout (the first install on the laptop) serves its own copy from
`nb_live/web/` instead; `app_www` in `settings.json` can point at any `www/` folder.

**Coach sign-in.** The radar feed needs a coach signed in on this origin. The box on the right takes a
username or an email, with the app's rule: a username is `<username>@coaches.nobrandbaseball.app`.

## Mechanics: what to trust

Provisional until checked against the Visual3D report for the same pitches. Theia's poses are filtered at
20 Hz, so arm speeds read low against a raw marker system. Upper arm and forearm both peak on internal
rotation within a few milliseconds at 300 Hz, so their order is not read. Stride is left blank when there
is no set leg lift in the capture: a shuffle or run-up throw, or a capture that started late. On the
2026-12-15 Kudrna session, step-back throws read stride 64–77% of height; the six shuffle-in throws read
none.

Theia runs when the session is processed. In the lab's current setup that is one batch at the end, so
during a pen the pitch, its take and its execution show live and mechanics follow the batch.

## Settings (`settings.json`)

`data_root`, `qtm_host`, `qtm_port` (22223), `port` (8765), `log_dir`, `open_browser`, `app_www`.

## Tests

`python -m unittest test_live_pen` from this folder: stand-in QTM handshake and events, take ↔ capture ↔
pitch pairing, both web roots, the single-copy rule, and a synthetic Theia file with planted answers.
No player data is in the repo.

## Not built yet

- Matching TrackMan pitches loaded from a session file after the pen (no arrival time to pair on).
- The perpendicular camera and the high-speed clips.
- Per-pitch Theia processing during the pen (a QTM project setting, not this tool).

## Edgertronic in the Execution Lab

The Live Pen passes the Edgertronic's live view through at `/edger/frame.jpg` (camera address: `edger_host` in
`settings.json`, default `10.11.12.13`). In the Live Pen, the Execution Lab's **Start live camera** uses it: the
frames are drawn on a canvas and recorded like a webcam, so pitches are stamped and replayed as before. The live
view runs at about 10 frames a second; the camera's own triggered clips are the slow motion.

Set `edger_record_dir` to keep two live-view pictures a second (stops after `edger_record_hours`, default 4) for
testing automatic glove targets.
