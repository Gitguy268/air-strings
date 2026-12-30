<div align="center">

# Air strings

Pull strings out of the air with your hands and play them in front of your webcam. Or draw a window that makes you vanish, build a tree out of letters, or play table tennis.

[Play](https://gitguy268.github.io/air-strings/) | [How to play](#how-to-play) | [Other modes](#other-modes) | [Sounds and looks](#sounds-and-looks) | [Run it locally](#run-it-locally) | [How it works](#how-it-works) | [Limits](#limits)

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

## Other modes

Pick a mode on the start page or in the bar. Every mode uses the sound and scale you chose.

![Panes, Vanish, Tree and Table tennis](docs/modes.webp)

The pictures show the real page with scripted hands. A drawn figure stands in for a person.

### Panes

| To do this | With your hands |
| --- | --- |
| Stretch a pane | Hold up both hands with thumb and index finger apart. Spread your other fingers for more faces |
| Leave it in the air | Pinch with both hands |
| Move, turn, resize, throw | Pinch it with one or two hands |
| Next effect | Clap |
| Fill the whole picture | Pull a pane past the edges |
| Take a photo | Pinch in an empty spot with one hand and pull |
| Clear everything | Wave an open hand across the picture |

The effects are thermal, hatching, halftone, characters, glass, glow and a second ago. With a mouse, drag to make a pane. This mode needs a camera.

### Vanish

Point with one finger, draw a shape and open your hand. Inside it you see the room without you. The edges are strings that you can play, and you can pinch a corner or the inside to move it. The page learns the room while you move about, so there is no photo of an empty room to take first. Striped parts have not been seen yet: step aside for a moment. This mode needs a camera.

### Tree

Seven gestures build a Christmas tree, and each one adds a layer of music.

| Part | Gesture |
| --- | --- |
| Floor | Hold up an open hand |
| Tree | Draw circles with your index finger, going up |
| Star | Pinch at the top |
| Lights | Draw circles going down |
| Presents | Hold up two open hands |
| Reindeer | Make a heart with both hands |
| Snow | Make a fist and open it |

Then beat time with one hand and Jingle Bells follows you. Without a camera, use the button at the top, the space bar or a tap. Drag to turn the tree.

### Table tennis

Your open hand is the racket. Games go to 11 with two serves each, and the rival is bound by the same physics as you. Choose how good the rival is and how much help you get with aiming. After each point the page says what went wrong. Every hit in a rally plays the next note of the scale.

For better control, print [the marker sheet](print/markers.pdf) at 100%, glue strip A front and A back to the two sides of something light with a handle, and set Racket to Printed. If a swing hides the markers, your hand takes over. A mouse or a finger on the screen works too.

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
| `app.js` | Camera, sound, looks, drawing, mouse, touch and recording. Loads a mode when you pick it |
| `modes/` | One file for each other mode |
| `gestures.js`, `strokes.js` | Claps, hearts, circles and beats; turning a shaky line into a window |
| `gl.js` | The graphics layer for Panes and Vanish |
| `pong-physics.js` | Ball, spin, net, rackets, rival and referee |
| `markers.js` | Reads the printed racket, also when it is blurred |
| `scripts/make-sounds.py` | Makes the files in `sounds/` from the original recordings |

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) finds 21 points per hand in each camera frame. A string plays when the path of a fingertip since the last frame crosses it, so fast flicks between two frames still count. Strings crossed in one frame sound one after another, like a strum.

The camera is always a little late. When a finger is moving fast, the path is extended by the measured delay, up to 40 ms, so the note comes closer to the moment you touch the string. Points are steadied with the [One Euro filter](https://gery.casiez.net/1euro/). Folded fingers, resting fingers and slow drifting do not play.

Every pluck of the air string is made on the spot with the [Karplus-Strong algorithm](https://en.wikipedia.org/wiki/Karplus%E2%80%93Strong_string_synthesis) from 1983: a burst of noise runs around a delay line and is averaged on each lap. Where you hit the string changes the overtones. The room echo is generated too. The other instruments are recordings from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL), tuned and shortened.

Vanish asks MediaPipe's selfie segmenter where you are and remembers the room everywhere else. The remembered room is matched to the brightness of the live picture, so a passing cloud does not show.

The table tennis physics, rival and marker sheet come from [3d-pong](https://github.com/AliAgabalayev/3d-pong) by Ali Agabalazade, ported from Godot. The markers are read with [js-aruco2](https://github.com/damianofalcioni/js-aruco2). When a swing smears them, `markers.js` looks for the same pattern smeared in the same direction.

The video stays in your browser. Starting the camera downloads about 11 MB of tracking code and model from jsDelivr and Google. Vanish adds 250 KB, and Tree and Table tennis load three.js from jsDelivr.

## Speed

Measured on a MacBook Air M4 with a phone-sized page, a CPU slowed down four times, a 30 fps camera clip with two hands, and 15 strings of which ten keep ringing:

| | 1.0 | 2.0 |
| --- | --- | --- |
| Pictures per second | 25 | 60 |
| Work per picture | 33.5 ms | 0.2 to 0.6 ms |

The other modes in 3.0, measured the same way. Strings still needs 0.4 ms:

| | Panes | Vanish | Tree | Table tennis |
| --- | --- | --- | --- | --- |
| Pictures per second | 60 | 60 | 60 | 60 |
| Work per picture | 1.0 ms | 0.9 ms | 1.5 ms | 1.6 ms |

The work is that of the processor. The graphics chip was the one of the M4, not of a phone.

The printed racket in made pictures of a swing (`tests/markers.test.js`):

| | js-aruco2 alone | With `markers.js` |
| --- | --- | --- |
| Racket found, 36 pictures | 11 | 36 |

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
- The new modes were tested with scripted hands, a short clip of one person and made pictures of the printed racket. Not yet with a real printed racket.
- Vanish needs a camera that stands still. After it moves, the room is learned again.
- Table tennis runs at three quarters of real speed, because a camera sees your swing a little late.
- The camera needs an internet connection the first time, and so do the recorded instruments.
- Opened by double-click, the page loads its instruments, table tennis sounds and marker reader from the live site.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

The idea and look come from [a video by yurii17k](https://www.instagram.com/reel/DhhuCjoB6ds/). This is an independent version with its own code. The other modes started from videos by [elivtley](https://www.instagram.com/reel/Dgumwtuposv/), [ciakk_kiim](https://www.instagram.com/reel/Db-CWglpfpr/), [lilian.chiuuu](https://www.instagram.com/reel/Df83WTfBx9T/) and AliAgabalayev ([Vanish](https://www.instagram.com/reel/DhN8UqqJAio/), [table tennis](https://www.instagram.com/reel/Dhdbz5Upw4C/)). Third-party licences are in [NOTICE](NOTICE).

[MIT](LICENSE) © Lucas Van De Weerd
