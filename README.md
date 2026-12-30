<div align="center">

# Air strings

Pull strings out of the air with your hands and play them in front of your webcam.

[Play](https://gitguy268.github.io/air-strings/) | [How to play](#how-to-play) | [Sounds and looks](#sounds-and-looks) | [Run it locally](#run-it-locally) | [How it works](#how-it-works) | [Limits](#limits)

[![Test](https://github.com/Gitguy268/air-strings/actions/workflows/test.yml/badge.svg)](https://github.com/Gitguy268/air-strings/actions/workflows/test.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

![Two tracked hands pull three strings and strum them, in four looks](docs/demo.webp)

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

## Sounds and looks

| Group | Sounds |
| --- | --- |
| Made by the page | Air string |
| Plucked | Concert harp, dan tranh, strumstick, psaltery |
| Keys and mallets | Grand piano, FM piano, vibraphone, marimba |
| Bells | Kalimba, hand chimes, tubular bells |
| Bowed | Bowed psaltery, bowed vibraphone |

An instrument downloads when you pick it, 150 to 500 KB each. The bowed ones sound for as long as a finger moves through the string, and faster is louder. Notes outside the range of an instrument play in the nearest octave it has.

There are four looks: real strings, a printed songbook, old hi-fi hardware, and the look of the video that started this, with the hand skeleton and the tracking log.

![The four looks](docs/looks.png)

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
| `tracker.js` | Finds hands, in a worker so that drawing never waits for it |
| `sounds.js` | The list of instruments and which recording plays a note |
| `app.js` | Camera, sound, looks, drawing, mouse, touch and recording |
| `scripts/make-sounds.py` | Makes the files in `sounds/` from the original recordings |

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) finds 21 points per hand in each camera frame. A string plays when the path of a fingertip since the last frame crosses it, so fast flicks between two frames still count. Strings crossed in one frame sound one after another, like a strum.

The camera is always a little late. When a finger is moving fast, the path is extended by the measured delay, up to 40 ms, so the note comes closer to the moment you touch the string. Points are steadied with the [One Euro filter](https://gery.casiez.net/1euro/). Folded fingers, resting fingers and slow drifting do not play.

Every pluck of the air string is made on the spot with the [Karplus-Strong algorithm](https://en.wikipedia.org/wiki/Karplus%E2%80%93Strong_string_synthesis) from 1983: a burst of noise runs around a delay line and is averaged on each lap. Where you hit the string changes the overtones. The room echo is generated too. The other instruments are recordings from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL), tuned and shortened.

The video stays in your browser. Starting the camera downloads about 11 MB of tracking code and model from jsDelivr and Google.

## Speed

Measured on a MacBook Air M4 with a phone-sized page, a CPU slowed down four times, a 30 fps camera clip with two hands, and 15 strings of which ten keep ringing:

| | 1.0 | 2.0 |
| --- | --- | --- |
| Pictures per second | 25 | 60 |
| Work per picture | 33.5 ms | 0.2 to 0.6 ms |

With scripted hands that tremble like real tracking (`tests/hands.test.js`):

| | 1.0 | 2.0 |
| --- | --- | --- |
| Time from touching a string to the note | 51 ms | 16 ms |
| Held strings dropped in 2 minutes | 98 | 0 |
| Notes from a finger resting on a string, 40 runs | 517 | 0 |

Add `?fps` to the address to see the numbers on your own device.

## Limits

- Not yet tested on a real phone. The numbers above imitate a slow processor, not a phone's camera or graphics chip.
- Tracking needs reasonable light and your whole hand in view.
- There is still a short delay between your finger and the sound. Most of it comes from the camera.
- At most two hands.
- The camera needs an internet connection the first time, and so do the recorded instruments.
- Opened by double-click, the page loads its instruments from the live site.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

The idea and look come from [a video by yurii17k](https://www.instagram.com/reel/DhhuCjoB6ds/). This is an independent version with its own code. Third-party licences are in [NOTICE](NOTICE).

[MIT](LICENSE) © Lucas Van De Weerd
