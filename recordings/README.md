# Recorded hands

One person following the prompts of [record.html](../record.html), once on a Mac and once on a phone. Only the points of the hands are kept: no video, pictures, names, dates or device details. `tests/replay.test.js` plays them back, and `scripts/train-pinch.js` trains on the first half of each part.

| File | Pictures | |
| --- | --- | --- |
| `mac.json` | 15,748 | An early recorder saved each camera picture two or three times. `tests/recordings.js` leaves the copies out. No hand is in view while talking |
| `phone.json` | 2,022 | About 12 pictures per second |

## Format

- `kind`: computer or phone. `camera`: the size of the camera picture.
- `parts`: one for each prompt (`right`, `left`, `both`, `quick`, `near`, `far`, `aim`, `drag`, `rest`, `talk`, `wave`, `reach`, `flick`, `swing`), `ms` long.
- `view`: the size of the page. `box`: where the mirrored camera picture sat in it.
- `cues`: the tones, with `t` in ms from the start of the part, what was asked (`want`) and where the dot was (`x`, `y`).
- `frames`: `t`, how many ms the answer came after the picture (`late`), and up to two `hands`.
- `points`: x and y of the 21 [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) points in 1/10000 of the camera picture, not mirrored. `world`: x, y and z in 1/10 mm.

[MIT](../LICENSE), like the rest.
