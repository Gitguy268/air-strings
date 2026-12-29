<div align="center">

# Air strings

Pull strings out of the air with your hands and play them in front of your webcam.

[Play](https://gitguy268.github.io/air-strings/) | [How to play](#how-to-play) | [Run it locally](#run-it-locally) | [How it works](#how-it-works) | [Limits](#limits)

[![Test](https://github.com/Gitguy268/air-strings/actions/workflows/test.yml/badge.svg)](https://github.com/Gitguy268/air-strings/actions/workflows/test.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

![Two tracked hands pull three glowing strings and strum them](docs/demo.webp)

</div>

The demo is the real page with scripted hands on a plain background. With your camera on, you see yourself instead.

## How to play

| To do this | With your hands | With a mouse | On a touchscreen |
| --- | --- | --- | --- |
| Pull a string | Pinch thumb and index finger on both hands, move them apart, let go | Drag | Put down two fingers, lift them |
| Play | Flick a fingertip through it | Move across it | Swipe across it |
| Retune | Pinch one end and move it | Drag one end | Drag one end |
| Bend and snap | Pinch the middle, pull, let go | Drag the middle | Drag the middle |
| Remove | Squeeze it until it says "remove" | Same | Same |

Longer strings are lower. Faster flicks are louder and brighter. The number keys play the first ten strings from left to right.

Harp fills the air with up to 15 tuned strings. Record saves a video with sound to your downloads.

## Run it locally

Download the repository and open `index.html`. There is nothing to install or build. If your browser does not allow the camera for local files, serve the folder and open http://localhost:8017:

```sh
python3 -m http.server 8017
```

Run the tests with Node 22 or newer:

```sh
node --test
```

Pushes to `main` are published to GitHub Pages by `.github/workflows/pages.yml`.

## How it works

| Part | What it does |
| --- | --- |
| `strings.js` | Notes, strings, pinches, crossings and the pluck. No page needed, so the tests cover it |
| `app.js` | Camera, sound, drawing, mouse, touch and recording |

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) finds 21 points per hand in each camera frame. A string plays when the path of a fingertip since the last frame crosses it, so fast flicks between two frames still count. Strings crossed in one frame sound one after another, like a strum.

Every pluck is made on the spot with the [Karplus-Strong algorithm](https://en.wikipedia.org/wiki/Karplus%E2%80%93Strong_string_synthesis) from 1983: a burst of noise runs around a delay line and is averaged on each lap. Where you hit the string changes the overtones. The room echo is generated too. There are no samples.

The video stays in your browser. Starting the camera downloads about 11 MB of tracking code and model from jsDelivr and Google.

## Limits

- Tracking needs reasonable light and your whole hand in view.
- There is a short delay between your finger and the sound. Most of it comes from the camera.
- At most two hands.
- The camera needs an internet connection the first time.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

The idea and look come from [a video by yurii17k](https://www.instagram.com/reel/DhhuCjoB6ds/). This is an independent version with its own code. Third-party licences are in [NOTICE](NOTICE).

[MIT](LICENSE) © Lucas Van De Weerd
