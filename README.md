<div align="center">

# Midair

Pull strings out of the air and play them in front of your webcam. Drum in the air, or shape a pot that plays its own form. Throw planets into each other. Cut through real MRI scans with a flat hand. Hold time between two fingers. Or let it rain in your room, vanish behind a window, build a tree out of letters, or play table tennis.

[Play](https://gitguy268.github.io/midair/) | [How to play](#how-to-play) | [Other modes](#other-modes) | [Sounds and looks](#sounds-and-looks) | [Chords, loops and a band](#chords-loops-and-a-band) | [Play together](#play-together) | [Your own song](#your-own-song) | [Run it locally](#run-it-locally) | [How it works](#how-it-works) | [Limits](#limits)

[![Test](https://github.com/Gitguy268/midair/actions/workflows/test.yml/badge.svg)](https://github.com/Gitguy268/midair/actions/workflows/test.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

![Hands pinch and pull three strings, flick through them and retune one](docs/demo.webp)

</div>

The demo is the real page with scripted hands and a drawn figure. With your camera on, you see yourself instead.

## How to play

One pinch does everything, in every mode and with either hand:

| Your hand | What it does |
| --- | --- |
| Open | Points. What you can take lights up |
| Pinch thumb and index finger | Takes what is lit, or starts something new in an empty spot |
| Move while you pinch | Pulls, moves or draws |
| Open again | Lets go |
| Pinch over a button at the top or bottom | Presses it. On a list it picks the next choice |

The ring at your fingers closes as they close. If the camera loses your hand, what you hold waits up to a second for it to come back. Undo takes back the last step, also after Clear (or press Cmd/Ctrl+Z).

The first time you practise each mode for a moment, and the page learns how your own pinch looks. You can skip it, and do it again from More.

In Strings:

| To do this | With your hands | With a mouse | On a touchscreen |
| --- | --- | --- | --- |
| Pull a string | Pinch, pull, open. A second hand can take the other end | Drag | Put down two fingers, lift them |
| Play | Flick a fingertip through it | Move across it | Swipe across it |
| Retune | Pinch one end and move it | Drag one end | Drag one end |
| Bend and snap | Pinch the middle, pull, let go | Drag the middle | Drag the middle |
| Remove | Squeeze it until it says "remove" | Same | Same |

Longer strings are lower. Faster flicks are louder and brighter. The number keys play the first ten strings from left to right.

Harp fills the air with up to 15 tuned strings. Record saves a video with sound to your downloads.

## Other modes

Pick a mode on the start page or in the bar. Every mode uses the sound and scale you chose.

### Drums

![Six drums and cymbals, and a pot with rings of glaze on a turning wheel](docs/drums-pottery.webp)

Hi-hat, snare, bass drum, two toms and a crash cymbal hang in the air. Hold your hands as if there is a stick in each and hit a drum from above; a harder stroke is louder. You can also tap the drums, or press 1 to 6. Loop, Band, Tempo and MIDI work here as they do in [Strings](#chords-loops-and-a-band), and what the band plays shows on the drums.

### Pottery

A lump of clay turns on a wheel. Press it from the side with your hand and it gets thinner and taller. Go in from above to open it, then move outwards to make it wider. A hand on the side that moves up pulls the clay along. Pinch beside the pot to paint a ring of glaze.

With a mouse or a finger you drag in the same way, and Paint switches between shaping and painting. The wheel reads the pot from the bottom up and plays it: wide is low and narrow is high. "Save for 3D printing" gives a closed STL file in millimetres, with a wall of at least 4.5 mm.

### Planets

![Mars hits Earth, both tear apart, Uranus hits Saturn, and the molten world that is left](docs/planets.webp)

The eight planets go round the Sun in the air before you. Pinch one and move it, or take one in each hand. Let go gently and it goes round the Sun from there; throw it and it follows its own path. Planets that touch crash, and the camera moves in. You can turn the view while it happens, with a pinch, the mouse, a finger or the arrow keys. "Let two crash" picks two for you, Undo takes a crash back and Clear brings all planets back.

The crash is worked out while you watch, so no two are the same. Both planets are made of 140,000 bits (45,000 on a phone) with gravity, pressure and heat. The maps tear along with the ground, the rock below glows, and what is left keeps the mass of both and cools down. Sizes and distances are squeezed, all planets are equally dense, and the heat is made to look good rather than to be exact.

### Scans

![A flat hand cuts a head, the head of a toucan, and snow that settles on a sofa](docs/new.webp)

MRI scans hang in the air, and you look inside. The list has 45 of them: heads, a brain scanned at 0.1 mm, spines, bellies, arteries, and animals from a hagfish to a hornbill. They are kept in [midair-scans](https://github.com/Gitguy268/midair-scans).

"View" turns the scan so that its layers face you: from the top, the front or the side. Going down then takes you deeper and going up takes you back, with a flat hand, a pinch, the mouse, a finger or the arrow keys. The slider on the right does the same and works in every view.

In 3D you hold and cut the scan as you like:

| | Hands | Mouse | Touch | Keys |
| --- | --- | --- | --- | --- |
| Cut | Hold a hand flat. The cut follows your palm and stays when you take your hand away | Scroll. Shift and drag to tilt | The slider, or drag the edge of the cut | `[` and `]` |
| Turn | Pinch and move | Drag | One finger | Arrows |
| Size | Pinch with both hands | Cmd/Ctrl and scroll | Two fingers | `+` and `-` |

"More scans" searches 1,191 datasets on [OpenNeuro](https://openneuro.org) that anyone may use, and "Surprise me" opens a scan from one of them. "Name the parts" works on some heads, not on phones: point at the brain to read what you see, colour the parts or take off the skull.

The scans are for looking, not for diagnosis.

### Rain

Rain, snow or sparks fall through your room and land on you and your furniture. Fire is the one from the game DOOM (1993): it burns on the floor and along the upper edge of whatever the camera sees, you included. Pinch and hold to gather them, open your hand to let them burst. The first time it downloads a network of 19 MB that sees how far away things are. In browsers that cannot run it, the drops land only on you. This mode needs a camera.

The snow in the picture above settles on a photo of a living room, with the real page and scripted hands.

![Panes, Vanish, Tree and Table tennis](docs/modes.webp)

These pictures show the real page with scripted hands too. A drawn figure stands in for a person.

### Time

![A flower, a rocket, an atomic cannon and mushrooms, each with another style of hand](docs/time.webp)

The gap between your thumb and index finger is the moment you see. Close them and time runs back, open them and it goes on. A flower returns to its bud, a rocket lands and a tower rises out of its dust. Without a camera you drag, or press the arrow keys.

There are ten videos: a cactus that blooms for one night, mushrooms, the launch of Artemis I, the atomic cannon of 1953, a tower in Frankfurt, a cicada, strawberries, the Sun, an amaryllis and a day of thunderstorms from space. All are in the public domain or CC BY, and [NOTICE](NOTICE) names every maker and source. They are 1.4 to 7 MB each.

### Panes

Pinch, pull and open to make a pane that shows the camera as thermal, hatching, halftone, characters, glass, glow or a second ago. Pinch a pane to move or throw it, and take it with two hands to turn and resize it. Pull one past the edges to fill the whole picture. Photo takes a picture after three seconds and hangs it in the air.

Hold up both hands with thumb and index finger apart and a strip hangs between them. Pinch with both to leave it there. This mode needs a camera.

### Vanish

Pinch, draw a shape and open your fingers. Inside it you see the room without you. The edges are strings that you can play, and you can pinch a corner or the inside to move it. The page learns the room while you move about, so there is no photo of an empty room to take first. Striped parts have not been seen yet: step aside for a moment. This mode needs a camera.

### Tree

Seven parts build a Christmas tree: floor, tree, star, lights, presents, reindeer and snow. The next one waits beside the tree. Pinch it, or drag it with a mouse, and bring it to the dark shape. Each part adds a layer of music.

Then pinch on every beat, or beat time with one hand, and Jingle Bells follows you. The space bar and a tap work too. Drag in an empty spot to turn the tree.

### Table tennis

Move your hand and the racket follows. It swings by itself and helps you over the last bit to the ball; moving into the ball steers it. Pinch to serve. Games go to 11 with two serves each, and the rival is bound by the same physics as you. After each point the page says what went wrong. Every hit in a rally plays the next note of the scale.

Set Racket to Real swing to play with your open hand and your own strokes. For the best control, print [the marker sheet](print/markers.pdf) at 100%, glue strip A front and A back to the two sides of something light with a handle, and set Racket to Printed. A mouse or a finger on the screen works too.

### Gesture shortcuts

Turn on Gesture shortcuts under More for the special gestures. They are off at first, because they are easy to make by accident.

| Mode | Gesture |
| --- | --- |
| Panes | Clap for the next effect. Wave an open hand across the picture to clear everything |
| Vanish | Point with one finger to draw, open your hand to finish |
| Tree | Open hand: floor. Circles going up: tree. Pinch at the top: star. Circles again: lights. Two open hands: presents. Heart: reindeer. Fist that opens: snow |

### Grills

Turn on Grills under More and show your teeth: they turn to titanium, the upper row and the lower one. The idea comes from the cover of the album BULLY by Ye; the metal is drawn by the page, and nothing of the photo is used. It works in every mode that shows you, so not in Time, Tree and Table tennis.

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

Under More you choose how your hands look, in every mode except Table tennis: dots, lines, an exoskeleton, an X-ray, neon, a cartoon glove, a hologram, fire, or only the ring between your fingers.

## Chords, loops and a band

These are for Strings and Drums. Loop is in the bar, and Music opens the rest. All of it also works with a pinch in the air.

| Choice | What it does |
| --- | --- |
| Loop | Press, play, press again: what you played repeats, in whole bars. Press once more to play a layer over it. Undo takes off the last layer, Stop loop takes off everything |
| Play | Notes, or chords: a string then strums the chord on its note, in the direction of your flick |
| Band | Drums and bass in four styles: pop, slow, shuffle and bossa. The bass follows the last string you played |
| Tempo | Yours follows the beat you play, or choose a number |
| MIDI to | Sends your notes, the bass and the drums to a program on the same computer, such as GarageBand or Ableton |

A loop remembers notes and not sound. That is why it can pull them to the beat, and why every layer keeps the instrument it was played on. If you play without a clear beat, the loop is as long as what you played and nothing is moved.

MIDI needs Chrome, Edge or Firefox on a computer. On a Mac, first turn on the IAC Driver in Audio MIDI Setup. Where a browser has no MIDI the choice is not shown.

## Play together

Two devices can share the same strings. You see each other's hands, and both sides can play, move and pull every string.

1. Press Together in Strings. A code appears.
2. Scan it with the camera of the other device, open the link and press Join. That device now shows a code too.
3. Hold that code in front of the camera of the first device, which reads it while your hands are being followed. Without a camera, copy the code and paste it.

Notes, drums and loops sound on both sides, each with its own instrument. If the connection drops, the strings stay with you.

Only points and notes go to the other device, never your camera picture. They go there directly and not through a server, so both devices have to be on the same Wi-Fi. A guest network often keeps devices apart, and then it does not work.

## Your own song

Pick "Your song…" at the end of the Sound list and choose a file, or drop one on the page. It takes what your browser can play, such as mp3, m4a and wav, up to 20 minutes. Protected files from Apple Music do not work. The song stays on your device and is gone when you close the page.

| The switch says | What a flick does |
| --- | --- |
| Next beat | Plays the next beat of the song. Keep the rhythm and the song runs on without gaps, stop and it stops. A strum over several strings is one beat |
| Own beats | Every string has its own beat. "Next part" gives the strings beats from further on in the song |

A harder flick is louder, and pulling a string bends the pitch. The line above the bar shows how far you are. This is for Strings; the other modes play the air string instead.

You can play after a second or two. Meanwhile the page downloads a network of 9 MB, once per visit, and finds the beats more exactly: 17 seconds for a song of four minutes on a MacBook Air M4, longer on a phone.

## Picture in step with your hands

The camera picture is newer than what the page knows about your hands, so in a quick swing the dots trail behind your fingers. Set Picture under More to "In step with your hands" and the page shows the picture that belongs to the hands. The dots then sit on your fingers, and you see yourself about 0.1 second late. Notes do not come later. It works in Strings, and Fast hand tracking pauses meanwhile.

## Fast hand tracking

MediaPipe finds your hands, but its answers come late, above all on a phone. Between two answers a second, small network follows your hands to the newest camera picture. It also holds on to a hand for a moment when a swing smears it.

This is on by default. The first time it downloads about 4 MB, most of it the program that runs the network, and it uses more battery. Set Hand tracking under More to Normal to do without it. If it does not load or is too slow on your device, the page goes back to Normal. With the printed racket in Table tennis the page always uses Normal.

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
| `strings.js` | Notes, strings, crossings and the pluck. No page needed, so the tests cover it |
| `pointer.js` | Turns hands into pointers: pinch, aim, hold and what happens when the camera loses you |
| `pinch.js`, `pinch-net.js` | The small network that recognises a pinch, and its weights |
| `practice.js` | The practice round |
| `tracker.js` | Finds hands, in a worker so that drawing never waits for it |
| `fast.js`, `models/fast-hands.onnx`, `models/touch.onnx` | Fast hand tracking: one network follows the hands, the other sees whether the fingertips touch. Loads after the camera has started |
| `song.js`, `models/beats.onnx` | Finds the beats of your song and picks the piece that a flick plays. Loads when you choose a song |
| `band.js` | Chords, tempo, loops and the styles of the band, counted in beats. No page needed, so the tests cover it |
| `music.js`, `midi.js` | The buttons of Music and Loop, and what they make sound; MIDI out. They load when you use them |
| `together.js` | Playing on two devices: the pairing codes, the connection and what goes across. Everything that comes in is checked |
| `sounds.js` | The list of instruments and which recording plays a note |
| `app.js` | Camera, sound, looks, drawing, mouse, touch and recording. Loads a mode when you pick it |
| `modes/` | One file for each other mode |
| `orbits.js`, `crash.js`, `planets/` | How planets move and what is left after a crash, covered by the tests; the crash itself, on the graphics chip; the maps |
| `sticks.js`, `clay.js` | When a stick hits a drum; what clay does under your hands, and the file for a 3D printer. No page needed, so the tests cover them |
| `gestures.js`, `strokes.js` | Claps, hearts, circles and beats; turning a shaky line into a window |
| `gl.js` | The graphics layer for Panes, Vanish, Planets, Scans and Rain |
| `nifti.js`, `knife.js` | Reads MRI scans in a worker; turns a flat hand into a cut |
| `depth.js`, `fire.js` | Sees how far away things are; the fire of DOOM. Both for Rain |
| `hands.js` | Draws the styles of hands |
| `grills.js` | Finds your face and puts metal on your teeth. Loads when you turn Grills on |
| `clips.js`, `clips/` | Turns the gap between your fingers into a moment; the videos of Time, their makers and licences |
| `scans/` | The picked scans with their source and licence, and the list of open datasets |
| `pong-physics.js` | Ball, spin, net, rackets, rival and referee |
| `markers.js` | Reads the printed racket, also when it is blurred |
| `record.html` | Records the points of your hands, and the video if you ask for it, to test all this on real movements |
| `speed.html` | Shows in half a minute what hand tracking costs on your device |
| `scripts/train-pinch.js` | Trains that network on your own recordings, without packages, in a few seconds |
| `scripts/prepare-fast.py`, `train-fast.py`, `export-fast.py` | Make the network of Fast hand tracking from the IPN Hand videos |
| `scripts/prepare-touch.py`, `label-touch.js`, `train-touch.py`, `export-touch.py` | Make the network that sees whether the fingertips touch |
| `scripts/export-beats.py` | Makes `models/beats.onnx` from the small network of Beat This! |
| `scripts/make-scans.py`, `list-scans.py` | Make the small scans of midair-scans and the list of open datasets |
| `scripts/make-clips.py` | Makes the clips of Time from the original videos |
| `scripts/make-sounds.py` | Makes the files in `sounds/` and `drums/` from the original recordings |

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) finds 21 points per hand in each camera frame. A string plays when the path of a fingertip since the last frame crosses it, so fast flicks between two frames still count. Strings crossed in one frame sound one after another, like a strum.

Looking for a second hand takes longer than following one. While one hand is in view a tracker for one hand follows it, and three times per second the tracker for two hands looks whether there is another. A hand that is found twice counts once, and fingers of one hand that follow each other through a string play it once.

The camera is always a little late. When a finger is moving fast, the path is extended by the measured delay, up to 40 ms, so the note comes closer to the moment you touch the string. Points are steadied with the [One Euro filter](https://gery.casiez.net/1euro/). Folded fingers, resting fingers and slow drifting do not play.

Whether you pinch is decided by a network of 529 numbers. It looks at the gap between thumb and index finger, the shape of the hand and how both moved in the last quarter of a second, so fingers that come close while you talk or wave do not count. It takes about 2 microseconds per hand.

With Fast hand tracking, a network of 226,365 numbers gets two small grey pictures: your hand in the last picture that MediaPipe answered, and your hand now. It says how far each of the 21 points moved and how sure it is about that. An answer that comes late is followed through all pictures since then, so mistakes do not pile up. MediaPipe's own answers still decide whether you pinch and which moment of a video Time shows, because they have the fingers more exact. The network runs in [ONNX Runtime Web](https://onnxruntime.ai) on the processor, so that it does not wait for MediaPipe on the graphics chip.

The network learned from [IPN Hand](https://gibranbenitez.github.io/IPN_Hand/): 148 videos of 37 people at a webcam, with hand points corrected by people. The idea of following points through video comes from [tapnet](https://github.com/google-deepmind/tapnet). Its newest model, TAPNext++, is too large for this page and was no help as a teacher: on ten short clips of fast hands its fingertips were typically 0.58 palms off, those of MediaPipe 0.15.

A second network of 105,777 numbers decides whether thumb and index finger touch. It does not look at points but at the fingertips themselves: three small grey pictures around them, from now, 60 ms ago and 120 ms ago. The points that MediaPipe gives are often too far apart in a pinch, or too close in a loose hand, and the picture shows the difference. It learned from photos of [HaGRID](https://github.com/hukenovs/hagrid) (the OK sign touches, other signs do not), from moving hands in IPN Hand, and from four private videos of the maker. Only its own model file has another licence, CC BY-SA 4.0, because of HaGRID. Normal hand tracking does not use it.

Closing your fingers moves the point between them, so a pinch counts where you aimed just before, and letting go counts where you were before your fingers opened. A hand has to be in view for a moment, and open, before it can take anything.

The beats of a song are found in two steps: a simple method in the style of [Ellis (2007)](https://www.ee.columbia.edu/~dpwe/pubs/Ellis07-beattrack.pdf) that is ready at once, and then the small network of [Beat This!](https://github.com/CPJKU/beat_this).

Every pluck of the air string is made on the spot with the [Karplus-Strong algorithm](https://en.wikipedia.org/wiki/Karplus%E2%80%93Strong_string_synthesis) from 1983: a burst of noise runs around a delay line and is averaged on each lap. Where you hit the string changes the overtones. The room echo is generated too. The other instruments are recordings from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL), tuned and shortened.

Vanish asks MediaPipe's selfie segmenter where you are and remembers the room everywhere else. The remembered room is matched to the brightness of the live picture, so a passing cloud does not show.

Scans follows a ray through the scan for every point of the picture, on the graphics chip. While you move it has simple light. When you hold still, soft shadows and light from the room build up over about a second. The plane of the cut goes through the points of your palm, which MediaPipe also gives in three dimensions, and it clicks to a straight cut when you are close to one. The parts are named by [BrainChop](https://github.com/neuroneural/brainchop) in your browser.

In Rain [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) says how near each part of the camera picture is. Every drop has a distance too, so it passes in front of things, behind them, or lands. Up to 65,000 drops on a computer and 16,000 on a phone move on the graphics chip.

A normal video only runs forward well, because most of its pictures say what changed since the one before. A clip of Time is 120 whole pictures in one file, so every moment opens equally fast. The page unpacks the ones around you first and fades between two of them.

Grills asks MediaPipe's [Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) where your lips are. It knows no teeth, so a shader finds those in the live picture: less red than lips, not dark, and with lips or the dark of your mouth both above and below. The seams follow your skull and your jaw instead of your lips. Between two answers the metal moves on in the direction your head was going.

The table tennis physics, rival and marker sheet come from [3d-pong](https://github.com/AliAgabalayev/3d-pong) by Ali Agabalazade, ported from Godot. The markers are read with [js-aruco2](https://github.com/damianofalcioni/js-aruco2). When a swing smears them, `markers.js` looks for the same pattern smeared in the same direction.

The video stays in your browser. Starting the camera downloads about 15 MB of tracking code and models from jsDelivr, Google and this site. A picked scan is 0.7 to 6 MB, a video of Time 1.4 to 7 MB, Rain adds 19 MB from Hugging Face and a runtime, Vanish adds 250 KB, Grills 3.8 MB, and Tree and Table tennis load three.js from jsDelivr.

## Speed

Measured on a MacBook Air M4 with a phone-sized page, a CPU slowed down four times, a 30 fps camera clip with two hands, and 15 strings of which ten keep ringing:

| | 1.0 | 2.0 |
| --- | --- | --- |
| Pictures per second | 25 | 60 |
| Work per picture | 33.5 ms | 0.2 to 0.6 ms |

The other modes, measured the same way in 4.0. Strings needs 0.5 ms, as 3.0 did in the same run:

| | Panes | Vanish | Tree | Table tennis |
| --- | --- | --- | --- | --- |
| Pictures per second | 60 | 60 | 60 | 60 |
| Work per picture | 1.7 ms | 1.5 ms | 1.8 ms | 2.7 ms |

The work is that of the processor. The graphics chip was the one of the M4, not of a phone.

The modes that are new in 5.0, on the same M4 with a 30 fps camera clip and hand tracking on:

| Pictures per second | Scans, while turning | Rain |
| --- | --- | --- |
| 1440 x 900 on a sharp screen | 60 | 60 |
| Phone-sized page, CPU slowed down four times | 60 | 60 |

Six picked scans opened in 0.3 to 0.7 seconds from the live site. One scan of 6 MB from OpenNeuro took 1.4 and 6.3 seconds on two tries, and "Surprise me" can take longer. Naming the parts of a head took 1.7 and 3.4 seconds. Rain looks again how far away everything is about 20 times per second.

Time and the styles of hands, new in 6.0, were measured with scripted hands that keep opening and closing. All ten videos ran at 60 pictures per second at 1280 x 720, each with a style of its own. On a phone-sized page with the CPU slowed down four times, the four heaviest styles (exoskeleton, X-ray, neon and fire) ran at 60 too. Drums and Pottery ran at 60 at 1280 x 720 with hand tracking on, also with the CPU slowed down four times.

Planets ran at 60 pictures per second on the M4 through a whole crash of Jupiter and Saturn: at 1280 x 720 on a sharp screen in Chromium and WebKit, and on a phone-sized page. That was without hand tracking; with a camera and scripted hands at 1280 x 720 it was 60 too. In a check of the numbers behind it, two planets pulled on each other within 6% of Newton's law, a planet left alone kept its size within 3%, and about 2% of Earth and Mars flew away for good.

The printed racket in made pictures of a swing (`tests/markers.test.js`):

| | js-aruco2 alone | With `markers.js` |
| --- | --- | --- |
| Racket found, 36 pictures | 11 | 36 |

With recorded hands of one person, on a Mac and a phone (`tests/replay.test.js`). The network learned from the first half of each recording, plus made-up variations; these are the second halves, about three minutes in all:

| | 3.0 | 4.0 without the network | 4.0 |
| --- | --- | --- | --- |
| Pinches seen | 56 of 62 | 60 of 62 | 60 of 62 |
| Pinches seen while resting, talking, waving, reaching or swinging | 9 in 57 s | 7 in 57 s | 2 in 57 s |
| Flicks that sound | 3 of 10 | 5 of 10 | 8 of 10 |
| Drags dropped | 0 of 6 | 0 of 6 | 1 of 6 |

A pinch counts for a tone from 700 ms before it, because people pinch ahead of the tone. That window was 350 ms at first and was widened after seeing the results; with 350 ms the first row is 52, 54 and 54. On the Mac there was no hand in view during the talking part.

With photos of many other people (hand points from [HaGRID v2](https://github.com/hukenovs/hagrid) by way of [this set](https://huggingface.co/datasets/zhouxzh/portable-hagridv2-mediapipe-hand)), which were looked at while choosing what the network sees, but not trained on:

| | Fixed gap | Network |
| --- | --- | --- |
| OK signs seen as a pinch | 523 of 533 | 532 of 533 |
| Other gestures seen as a pinch | 40 of 9234 | 15 of 9234 |

Fast hand tracking on 13 people it had never seen, with the checked points of [VERA-Hand](https://github.com/GibranBenitez/VERA-Hand). The videos were played back with the delay measured on a Mac (one picture) and on an iPhone (five pictures, two answers in five pictures). The numbers say how far the fingertips are off on average at the moment of the picture, in widths of a palm:

| | Normal | Optical flow, without a network | Fast |
| --- | --- | --- | --- |
| Delay of the phone, all 9,784 hands | 0.62 | 0.30 | 0.20 |
| Delay of the phone, blurred hands | 1.02 | 0.43 | 0.24 |
| Delay of the Mac, all 10,284 hands | 0.26 | 0.20 | 0.16 |
| Delay of the Mac, blurred hands | 0.43 | 0.29 | 0.21 |

Hands that MediaPipe did not find just before are left out: 8% on the phone and 4% on the Mac. On sharp pictures optical flow is as good as the network.

Pinches do not get faster. On five people kept out of the training, with the delay of the phone, both ways saw them about 200 ms after the fact, Fast 48 of 130 and Normal 43, each with 15 extra. These people were not asked to pinch, so the numbers only compare the two.

Normal against Fast on two recordings with video of one person, made on 2026-12-31 on a Mac and on an iPhone (Firefox). The hand points are `mac-2.json` and `phone-2.json` in [recordings](recordings/README.md), so the columns for Normal can be repeated with `node --test`. The video is not published, so those for Fast cannot. MediaPipe's answers are the ones it gave during the recording, and the network then ran on the video on a Mac. The three fixes for flicks in Fast were made after seeing these recordings, so its flicks are not a test on new data; before them they were 3 and 6 of 10:

| | Mac, Normal | Mac, Fast | iPhone, Normal | iPhone, Fast |
| --- | --- | --- | --- | --- |
| Pinches seen on a tone | 62 of 62 | 62 of 62 | 62 of 62 | 62 of 62 |
| Pinches that were not asked for, per minute | 4.3 | 4.3 | 6.4 | 5.3 |
| Drags dropped | 0 of 6 | 0 of 6 | 0 of 6 | 0 of 6 |
| Took the right spot | 12 of 12 | 12 of 12 | 12 of 12 | 11 of 12 |
| Flicks that sound | 5 of 10 | 5 of 10 | 10 of 10 | 8 of 10 |
| Hand positions per second | 30 | 31 | 12 | 59 |

After 4.0 one of these four recordings has one flick more that sounds. The other numbers are the same.

The network that sees touch was tested on two newer recordings of the same person, also made on 2026-12-31. A first version met them once, after everything about it was fixed. It saw 61 of 62 pinches on the Mac and 60 of 62 on the iPhone, with no false ones, but only 12 of 16 flicks on the iPhone (14 on the Mac). After that two rules were changed and the network was trained again with these recordings, so they are no longer new to it. "Not trained on it" is therefore the column to trust most: two networks that never got that recording, though they did get others of this person, and the rules were chosen with it:

| | Live before | Now | Not trained on it |
| --- | --- | --- | --- |
| Mac: pinches seen on a tone | 62 of 62 | 62 of 62 | 62 and 62 |
| Mac: pinches that were not asked for, per minute | 6.3 | 0 | 0.5 and 1.0 |
| Mac: drags dropped | 2 of 6 | 1 of 6 | 1 and 2 |
| Mac: took the right spot | 11 of 12 | 11 of 12 | 11 and 11 of 12 |
| Mac: flicks that sound | 11 of 16 | 14 of 16 | 15 and 15 |
| iPhone: pinches seen on a tone | 62 of 62 | 61 of 62 | 61 and 62 |
| iPhone: pinches that were not asked for, per minute | 5.3 | 0.5 | 0.5 and 0.5 |
| iPhone: drags dropped | 1 of 6 | 1 of 6 | 1 and 1 |
| iPhone: took the right spot | 12 of 12 | 11 of 11 | 11 of 11 and 12 of 12 |
| iPhone: flicks that sound | 16 of 16 | 15 of 16 | 15 and 16 |

Pinches that were not asked for are counted over 2.1 minutes of resting, talking, waving and other movements. What it misses are mostly hands seen from the side or in front of a face.

A network that was trained without any video of this person comes closest to what a stranger gets. With the same rules, on all four recordings:

| | Mac, older | iPhone, older | Mac, newer | iPhone, newer |
| --- | --- | --- | --- | --- |
| Pinches seen on a tone | 61 of 62 | 60 of 62 | 61 of 62 | 61 of 62 |
| Pinches that were not asked for, per minute | 2.1 | 1.1 | 1.0 | 1.0 |
| Drags dropped | 2 of 6 | 0 of 6 | 1 of 6 | 1 of 6 |
| Took the right spot | 11 of 11 | 11 of 11 | 9 of 11 | 11 of 11 |
| Flicks that sound | 4 of 10 | 9 of 10 | 12 of 16 | 16 of 16 |

There is no recording of somebody else yet.

How far the dots are from the fingertips, in widths of a palm, in a screen recording of 38 seconds of one person playing on an iPhone. It was played back on a Mac with the delay of the phone. The time for one hand on the phone is an estimate from the Mac, not a measurement, and the video is not published. "Quick" is faster than four palms per second:

| Median | Before | Now | In step |
| --- | --- | --- | --- |
| Normal, all | 0.72 | 0.38 | 0.06 |
| Normal, quick | 0.83 | 0.45 | 0.08 |
| Fast, all | 0.47 | 0.34 | |
| Fast, quick | 0.54 | 0.39 | |
| A second ring on the same hand, Normal | 4.6% of the time | 0% | 0% |

Finding one hand in a picture took 8.9 ms instead of 21.7 ms on the graphics chip of the Mac.

Beats of 40 free pop and rock songs, compared with those of the large network of Beat This! and not with beats marked by people. 1 is perfect, and a beat counts within 70 ms:

| | Mean | Median |
| --- | --- | --- |
| The first guess | 0.73 | 0.79 |
| The small network | 0.89 | 0.95 |

In 13 of the 40 songs the small network stays under 0.9.

In most of the flicks that stayed silent on the Mac the fingertip stopped just before the line.

With scripted hands that tremble like real tracking (`tests/hands.test.js`):

| | 1.0 | 2.0 |
| --- | --- | --- |
| Time from touching a string to the note | 51 ms | 16 ms |
| Held strings dropped in 2 minutes | 98 | 0 |
| Notes from a finger resting on a string, 40 runs | 517 | 0 |

Add `?fps` to the address to see the numbers on your own device.

## Limits

- On an iPhone (Firefox) Strings draws 60 times per second with Normal hand tracking, and MediaPipe takes 71 ms for each answer, so the hands are about 96 ms behind. MediaPipe now runs in the background there too, seen on that phone. A speed test on that phone with the quicker tracker for one hand, on 2026-12-31: 11 ms for each answer while it follows one hand, 23 ms when it searches the whole picture, and 6 ms for fast hand tracking. That was without the drawing and sound of a mode. The scores for the iPhone above come from its recordings, followed on a Mac.
- In Low Power Mode an iPhone draws only 30 times per second, and the page cannot change that. It says so when it notices.
- A second hand can take a third of a second to be noticed.
- Chords, loops, the band and MIDI were tested with the keyboard in a browser and with a made-up MIDI program, not yet with real hands, on a phone or with a real music program. A pull of a string bends all notes of a chord, and in MIDI also the notes that still sound.
- Playing together was tested with two pages on one Mac (Brave and the engine of Safari), not yet between a phone and a computer. Reading the code was tested with a made-up blurred picture of it. Two bands or two loops at once do not keep the same time.
- Drums and Pottery were tested with scripted hands, a mouse and touch. Pottery has not been tried with real hands yet. In a recording of one person who hit the air on 16 tones, Drums heard 15 of them and 3 hits too many. In a quick stroke the picture blurs and the hand is gone for a moment, so a hit can come late or not at all. To be on time, Drums works out when your stick will arrive. On 57 quick strokes in the recordings above, where nobody was drumming, that made it 26 ms late on the newer Mac recording and 38 ms on the newer iPhone one, against 56 and 177 ms without it.
- Planets was tested with a mouse and scripted hands, not yet with real hands or on a real phone. Planets that are in the way get hit too, also while you hold another.
- Songs without a clear beat, or with a tempo that changes a lot, are cut in less logical places.
- Tracking needs reasonable light and your whole hand in view.
- There is still a short delay between your finger and the sound. Most of it comes from the camera.
- At most two hands.
- The flat hand in Scans was tested with scripted hands and on recorded hand points, not yet with a real hand in front of a scan. A hand seen exactly from the side is hard for MediaPipe, so the cut may tremble there. You can also pinch the edge of the cut, or pick a straight view, where only moving up and down counts.
- Scans and Rain have not been tried on a real phone yet. Phones skip scans over 25 MB.
- Time and the styles of hands were tested with scripted hands and recorded hand points, not yet with a real hand or on a real phone. A style is drawn flat over your hand, so it fits less well when you turn your hand sideways.
- In Rain things close behind each other look like one thing, and drops and flames follow a quick movement a little late.
- Grills was tested on a Mac with two recordings of one person who talks, in warm evening light, not yet live, on a phone, in daylight or with another face. On a Mac the hands stay as quick with it. In a quick movement it covers a part of your teeth, and far from the camera teeth are only a few pixels. In Panes the picture inside a pane shows your own teeth.
- The pinch was trained and tested on recordings of one person. The other controls were tested with scripted hands in every mode, and nobody has tried a real printed racket yet.
- The goals for 4.0 were 98% of pinches seen, at most one false pinch a minute and no dropped drags. The Mac recording meets the last two. The phone recording has about four false pinches a minute, all while talking with the hands, and one dropped drag. In the newer recordings all pinches were seen and no drag was dropped, but there were four to six false pinches a minute. The network that sees touch brings that to about one or fewer.
- The phone in the test saw about 12 pictures of the hand per second, each about 0.15 seconds late, so everything follows a little behind there.
- Vanish needs a camera that stands still. After it moves, the room is learned again.
- A pinch with your fingers pointing straight at the camera is hard to see. Hold your hand a little sideways.
- Table tennis runs at three quarters of real speed, because a camera sees your swing a little late.
- The camera needs an internet connection the first time, and so do the recorded instruments.
- Opened by double-click, the page loads its instruments, table tennis sounds and marker reader from the live site.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

The idea and look come from [a video by yurii17k](https://www.instagram.com/reel/DhhuCjoB6ds/). This is an independent version with its own code. The other modes started from videos by [elivtley](https://www.instagram.com/reel/Dgumwtuposv/), [ciakk_kiim](https://www.instagram.com/reel/Db-CWglpfpr/), [lilian.chiuuu](https://www.instagram.com/reel/Df83WTfBx9T/), [royrodenhaeuser](https://www.instagram.com/reel/Dgi1c_zNg89/), [decayingsun](https://www.instagram.com/reel/DhPjac0ozDm/), [kopacreative.lv](https://www.instagram.com/reel/DaxgD2kIUt1/) and AliAgabalayev ([Vanish](https://www.instagram.com/reel/DhN8UqqJAio/), [table tennis](https://www.instagram.com/reel/Dhdbz5Upw4C/)). Third-party licences are in [NOTICE](NOTICE).

[MIT](LICENSE) © Lucas Van De Weerd, except `models/touch.onnx`, which is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [NOTICE](NOTICE).
