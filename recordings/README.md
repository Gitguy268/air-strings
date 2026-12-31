# Recorded hands

One person following the prompts of [record.html](../record.html), twice on a Mac and twice on a phone. Only the points of the hands are here: no video, pictures, names or device details. `tests/replay.test.js` plays them back. `scripts/train-pinch.js` trains on the first half of each part; the network in this repository learned from `mac.json` and `phone.json` only (`ONLY=mac,phone`).

| File | Pictures | |
| --- | --- | --- |
| `mac.json` | 15,748 | An early recorder saved each camera picture two or three times. `tests/recordings.js` leaves the copies out. No hand is in view while talking |
| `phone.json` | 2,022 | About 12 pictures per second |
| `mac-2.json` | 5,299 | Made a day later, 30 pictures per second. A hand is in view while talking |
| `phone-2.json` | 2,060 | Made a day later on an iPhone, about 12 pictures per second |

## Format

- `kind`: computer or phone. `camera`: the size of the camera picture.
- `parts`: one for each prompt (`right`, `left`, `both`, `quick`, `near`, `far`, `aim`, `drag`, `rest`, `talk`, `wave`, `flat` (new in 5.0, not in these files), `reach`, `flick`, `drum` (new in 6.0, not in these files), `swing`), `ms` long. Since 6.0 the parts without pinching are longer.
- `began` (second recordings only): when the part started, and `film`: when the video that was made with it started, in ms on the same clock. The video is not published.
- `view`: the size of the page. `box`: where the mirrored camera picture sat in it.
- `cues`: the tones, with `t` in ms from the start of the part, what was asked (`want`) and where the dot was (`x`, `y`).
- `frames`: `t`, how many ms the answer came after the picture (`late`), and up to two `hands`.
- `points`: x and y of the 21 [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) points in 1/10000 of the camera picture, not mirrored. `world`: x, y and z in 1/10 mm.

[MIT](../LICENSE), like the rest.
