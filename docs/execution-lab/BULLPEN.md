# Execution Lab: bullpens

`www/lab/execution/pen.html` grades a bullpen the way the game page grades a
start: where the catcher set up against where the pitch crossed the plate.
It is a coach tool for the facility. Everything runs in the browser on the
lab computer; nothing is uploaded and nothing is installed.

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

## Not built yet

- A live feed: the page reads the radar file after the bullpen, not during.
- Shared storage: bullpens live in the browser on one computer. **Save
  everything to a file** moves them; the team store is a later step.
- Automatic glove detection. The Florida Lab Plan's rule stands: hand tags
  are the answer key until a model we train matches them.
- A link from the app. Open `lab/execution/pen.html` directly.
