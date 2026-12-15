# Execution Lab: bullpens

`www/lab/execution/pen.html` grades a bullpen the way the game page grades a
start: where the catcher set up against where the pitch crossed the plate.
It is a coach tool for the facility. Everything runs in the browser on the
lab computer; nothing is uploaded and nothing is installed. The one
exception is the optional live radar feed (below), which goes through the
app's backend.

Built 2026-12-03 for the Dec 14–19 facility trip. Checked in the browser on
generated pitches and small hand-made files only: it has not seen a real
target file, a real radar file or a real bullpen video yet.

## What it needs

| Input | From | Needed? |
|---|---|---|
| Target per pitch | The Pen Tagger's CSV export (`pitch_seq`, `called_type`, `target_x_in`, `target_z_in`, optional `actual_x_in`, `actual_z_in`) | yes, or tap them in on the Pitches tab |
| Where it crossed the plate | The radar's session CSV (`PitchNo`, `PlateLocSide`, `PlateLocHeight` in feet) | no: hand marks from the Pen Tagger or the Pitches tab work, with rougher inches |
| Video | One file per bullpen from the camera behind the mound | no |

The two files join on pitch number, so every pitch the radar records has to
be logged in the Pen Tagger in order ("Log without target" for the ones that
are not tagged). **Pitch number offset** in Setup shifts the join when the
radar started counting earlier or later.

## Frames

Stored `x` is feet from the middle of the plate, plus = first-base side
(catcher's view), and `z` is feet above the ground: the Pen Tagger's frame
and the game page's. The charts are drawn from the pitcher's view, like the
Pen Tagger and the camera behind the mound, so first base is on the left.

**Radar side axis.** The page does not trust a remembered sign convention.
A right-hander lets go on the third-base side, so when the file carries
`RelSide` and `PitcherThrows` the page works out which way the file's side
axis runs and says so after loading. With no release side it assumes plus =
third-base side and says it assumed. Either way, check one obvious pitch
(a glove-side miss in the dirt) the first time a real file is loaded; the
**Side axis** switch in Setup overrides it.

Velocity is never read from the radar file.

## Scores

- **The target**: miss from where the catcher set up, in inches.
- **Target + habit**: the target moved by the pitcher's own average miss on
  that pitch type across all his bullpens (5 scored pitches of the type), so
  what is left is repeatability.
- Command is the game page's curve: 100 on the target, 50 at the **50 line**.
  The 50 line is 10 inches, a placeholder, set in Setup. It should come from
  real tagged bullpens once there are a few weeks of them.
- Aim offset, spread and the noise band are the engine's (`engine.js`).
- "Within one ball" is a miss of 3 inches or less.

There is no plan layer here: plan rules stay server-side and exist for one
pitcher. A bullpen script's intended location could become that layer later.

## Video

Load one video per bullpen (Setup, step 3). It plays from the file on the
computer and is not copied anywhere; the page remembers only its name, so it
has to be loaded again each visit.

- **Mark pitch times**: the video plays; press Space at each catch. Times
  attach to pitches in order from the selected pitch. After that, tapping a
  pitch plays its three seconds.
- **Calibrate camera**: two taps, the first-base and third-base edges of the
  plate. That gives the sideways scale and the ground line; the up-and-down
  scale is taken as the same scale in pixels. It draws the target ring and
  the pitch on the picture. It is approximate: one camera has no depth, and
  the same-scale assumption holds for a camera near plate height looking
  level, not for an overhead one.

## Which camera for this

From the trip checklist and the Florida Lab Plan (2026-11-30, 2026-10-24):

- **Camera behind the mound**: the one this page wants. Fixed, centred on
  the plate, catcher and plate in frame for the whole bullpen, one file per
  bullpen. This is also the footage a glove model would train on.
- **Back-of-mound aerial**: good for watching, wrong for the two-tap
  calibration, because looking down squeezes heights.
- **High-speed camera (Edgertronic, or the one arriving from the Pirates)**:
  short triggered clips for grip, seam and release. Not a whole-bullpen
  video, so not for this page.
- **Perpendicular, CF and hitter views**: mechanics and tipping. Not used
  here.

## Live radar feed

Written 2026-12-03 from the vendor's published feed description. Checked
only with simulated pitches (`pen.html?sim`, then Setup, Go live, Simulate a
pitch). The receiver has never been run, and no real message has been seen.

How it works: the radar vendor pushes one HTTPS request per event (session
start and end, each tracked ball) to a web address we host. That address is
the edge function `supabase/functions/radar-feed`, which answers the
vendor's validation handshake and stores each event in
`public.execution_feed_events`. The bullpen page, with a coach signed in,
asks for new events every second and a half. A ball lands on the last pitch
if that pitch has a target and no location yet; otherwise it is added as a
new pitch. So the flow at the mound is: tap the target, pitch is thrown, the
miss and score show in the LIVE bar.

To turn it on:

1. Merge this branch to `main` so the table in `supabase/schema.sql` is
   applied and the page is served from the app's own address (the coach
   sign-in only carries over there).
2. The deploy workflow (`.github/workflows/supabase-deploy.yml`) deploys the
   function with `--no-verify-jwt` (the vendor cannot send our token) on
   every push to `main` that touches `supabase/**`.
3. Add a repository secret `RADAR_FEED_KEY` on GitHub (Settings, Secrets and
   variables, Actions): a long random string. The workflow copies it to the
   function. Unset, the function refuses everything. Run the workflow again
   after adding it.
4. Give the vendor's support the address, for both the session webhook and
   the ball-events webhook:
   `https://<project>.supabase.co/functions/v1/radar-feed?key=<RADAR_FEED_KEY>`.
   The key is the only gate, so treat the address as a password.
5. The account needs the vendor's data-access package, and the device
   running the radar needs internet during the bullpen.

Known limits and things not yet verified:

- The vendor sends each message once and does not retry. A dropped pitch
  stays dropped. Load the radar file after the bullpen: it fills gaps and
  replaces live locations by pitch number.
- Units: the feed is taken as metres (switch to feet in Setup, or leave on
  auto, which looks at the release distance in the message).
- Side axis: assumed the same as the session file. When the file is loaded
  after a live bullpen, the page compares the two and warns if the live
  pitches sat on the opposite side.
- Pitch type from the feed is used only when no target named one, and may
  not arrive at all on a portable unit.
- Stored events include velocity. The table is coach-read only and the page
  never shows it.
- Events are never deleted. Add a clean-up once there is real volume.

## Targets set in the radar's app

The radar's tablet app has a "pitch intent" mark: press and hold on its zone
chart before the pitch. The page reads it two ways, and a target tapped on
the page or loaded from the Pen Tagger always wins over it:

- From the session file, columns `PlateIntentSide` and `PlateIntentHeight`
  (optional columns in the export). Checked on a hand-made file.
- From the live feed's play metadata. The vendor says intent is carried
  there but does not publish the field layout, so the page looks for any
  block named "intent" holding a side and a height. Checked only on a
  made-up message. Confirm on one real pitch.

Note the difference: intent is where the pitcher meant to throw it, marked
by a coach; the Pen Tagger target is where the catcher set up.

## The two high-speed cameras (2026-12-03)

The facility has an Edgertronic and a GigaPitch SpeedCam Pro, both to sit
behind the pitcher. From the radar vendor's setup guides:

- The radar's tablet app runs both kinds. It triggers the camera at release
  on every pitch and shows the clip in that app a few seconds later.
- Clips reach other software only through the vendor's post-session API,
  after the session has uploaded from the tablet. The live feed carries
  ball tracking only, no video.
- Not confirmed: whether one radar unit runs both cameras in the same
  session.

So during a bullpen the clips play in the radar's app, and this page shows
the live miss and score next to it. Clips inside this page are an
after-the-bullpen feature and are not built: it needs the vendor's API
credentials and the raw data package. These are short clips timed around
release, so the catcher's glove may be out of focus or the clip may end
before the plate; the target ring drawn on video is meant for a normal
camera that keeps the plate in frame for the whole bullpen.

## In the app

Coach view, "Execution Lab: Live Bullpens". It opens on the web app once this
is on `main`; the phone app carries its own copy of the pages, so it needs a
new build. Bullpens are kept per device: the laptop and the phone can both go
live on the same feed, but each keeps its own list.

## Live camera (2026-12-15)

**Start live camera** on the Pitches tab takes any camera the computer sees as
a webcam: a USB webcam, or a camera's HDMI output through a USB capture
stick. It shows the picture with the target drawn on it (once calibrated),
records until stopped, and stamps each pitch that arrives on the live feed
with its time in the recording, so tapping a pitch replays it while the
camera keeps recording. The recording stays in the browser tab until
**Save the recording** is pressed.

The stamp uses the message's `TrackStartTime` against the computer's clock
when the difference is believable (0.3 to 20 seconds), else a flat 3.5
seconds. Checked with a drawn test picture and simulated pitches only: no
real camera, no real message, and not inside the iPhone app.

The high-speed cameras do not appear here over the network. Either one works
only if it has a video output that a capture stick can read.

## In the lab: the Live Pen

`tools/live-pen/` runs this page on the mocap laptop next to QTM and Theia, on one screen: the page on the
left, each mocap capture and its mechanics on the right, paired with the pitch that landed while QTM was
recording. It serves this page from `www/` (no copy). See `tools/live-pen/README.md`.

## Not built yet

- Per-pitch high-speed clips inside the page (see above).

- Shared storage: bullpens live in the browser on one computer. **Save
  everything to a file** moves them; the team store is a later step.
- Automatic glove detection. The Florida Lab Plan's rule stands: hand tags
  are the answer key until a model we train matches them.
