# Glove detector (v1)

Finds the catcher's glove in the Edgertronic's live view, for automatic targets in the Execution Lab.

- `glove-v1.pt`: YOLOv8n fine-tuned on 247 hand-marked frames from Mason Kosowick's bullpen (Dec 17, 2026),
  marked with the Glove marking page. Two classes: `glove_target` (glove up, open face to the pitcher) and
  `glove_other`.
- Input: a 400 x 320 crop of the 1264 x 1008 live view, x 380 to 780 and y 20 to 340 (the catcher's area in that
  day's camera spot), at imgsz 416.
- Held-out test (80 frames from two stretches of the pen it never trained on): glove found in 27 of 29 target
  setups (off-the-shelf detector: 9 of 29), centre within about 2.5 px of the marked box (glove about 44 px wide);
  target vs other right 62 of 69 times; 3 false alarms on 6 frames with no glove.
- Limits: one catcher, one camera spot, one lighting setup. Re-mark a short pen after the camera moves or the
  lighting changes, then retrain with `train.py`.
