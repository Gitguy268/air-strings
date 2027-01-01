# Changelog

## Unreleased

- Planets, a new mode: take the planets of our solar system in your hands, throw them and let them hit each other. Every crash is worked out on your graphics chip with gravity, pressure and heat, so the maps tear, rock melts and a new world is left.
- Fast hand tracking now looks at your fingertips to see whether they touch, instead of only measuring between two points. In four recordings of one person that leaves zero to one pinch a minute that nobody made. It was four to six.
- A quick pinch on a string plucks it, also when you do not pull.
- Fire, a new effect in Rain: the fire of DOOM burns on the floor and on you. Pinch and hold for a ball of fire, open your hand and it bursts.
- Grills, a switch under More: show your teeth and they are titanium. It works in every mode that shows you, and loads only when you turn it on.
- `speed.html` no longer runs out of memory halfway on an iPhone.

## 6.0.0 (2026-12-31)

- Drums, a new mode: six drums and cymbals in the air and a stick in each hand. It works out when your stick arrives, so the sound comes closer to your stroke. With the loop pedal, the band and MIDI.
- Pottery, a new mode: shape clay on a turning wheel, paint rings of glaze and hear the form as music. Saves a file for a 3D printer.
- Together, a new button in Strings: two devices on the same Wi-Fi share their strings, hands and notes. You connect them by scanning a code. No server, and your camera picture never leaves your device.
- Loop, a new button in Strings: press, play, press again and it repeats. Play more layers over it, each with its own instrument. Undo takes off the last one.
- Music, a new button in Strings: chords instead of single notes, a band with drums and bass in four styles that follows your tempo, and MIDI to another program on your computer.
- On a slow device the picture no longer goes blank for a moment when the page lowers its sharpness.
- If the graphics chip never answers, hand tracking now goes on on the processor. It waited forever before.
- `record.html` takes about six minutes: more time without pinching, more flicks, and a new part in which you hit a drum in the air.
- `speed.html` shows what following one hand costs, apart from searching the whole picture.
- Scans is easier to look through. "View" turns a scan so that its layers face you, from the top, the front or the side, and moving up or down goes through them. It replaces "Straight cut".
- A slider in Scans shows how deep the cut is and moves it.
- Making a scan larger keeps the place under your mouse or between your fingers where it is.
- Time, a new mode: the gap between thumb and index finger is the moment you see. Close them and the video runs back. Ten videos, all public domain or CC BY. Also with mouse, touch and arrow keys.
- Hands, a choice under More: exoskeleton, X-ray, neon, cartoon glove, hologram, fire, dots, lines or only the ring. They work in every mode except Table tennis.
- Hand tracking: Fast is now the default. If you chose Normal before, it stays Normal. When Fast does not load or is too slow on your device, the page uses Normal by itself.

## 5.0.0 (2026-12-31)

- New name: Air strings is now Midair. Your settings and learned pinch stay.
- Scans, a new mode: 45 MRI scans of people and animals that you cut open with a flat hand and turn with a pinch, or with mouse, touch and keys. "More scans" searches 1,191 open datasets.
- Scans can name the parts of a brain, colour them and take off the skull. Not on phones.
- Rain, a new mode: rain, snow or sparks land on you and your furniture. A pinch gathers them, an open hand lets them burst.
- `record.html` also asks for a flat hand.
- Your own song: choose a file, and every flick plays its next beat, or every string its own beat. The song stays on your device.
- Picture in step with your hands, an option under More: the camera picture waits for hand tracking, so the dots sit on your fingers.
- Hand tracking takes less than half the time while one hand is in view, in Normal and in Fast.
- One hand is no longer seen as two, and the dots follow a swinging hand more closely.
- Fingers of one hand that follow each other through a string play it once. Strumming back still sounds.
- A string you pull by accident no longer stays behind as a tiny one.
- Things no longer light up while your hand flies past.
- The page says so when a phone draws at half speed to save power, and `?fps` also shows how old the tracker's own answers are.
- Hand tracking: Fast, an option under More. A small network follows your hands between the answers of MediaPipe, which come late on a phone. Normal stays the default and works as before.
- Fast plays the strings that you pull and let go, and a practice round with Fast on learns your pinch as exactly as with Normal.
- No more message about too little light on phones where hand tracking is slow. The page only says so when the picture is really dark.
- On a slow phone the page no longer thinks between two answers that it lost your hand, so what you can take lights up there too.
- Hand tracking runs in the background in Firefox on an iPhone too. It ran on the page there and held up everything else, so Fast could not keep up and saved videos were choppy.
- `?fps` says how long Fast takes and why it stopped, and `speed.html` measures in half a minute what hand tracking costs on your device.
- Two more recordings of hand points, from a Mac and an iPhone.
- `record.html` can also save the video, in a file of its own that stays on your device.
- `record.html` saves on phones too: one button for each file, a smaller video, and it says so when saving did not work.
- The numbers of `?fps` are no longer hidden behind the buttons.

## 4.0.0 (2026-12-30)

- One pinch does everything, in every mode and with one hand: take, pull, draw, move and press buttons.
- A very small network recognises the pinch, trained on recorded hands. It sees far fewer pinches that are not there while you talk, wave or swing.
- Fingers that flick open play the string they pass.
- What you can take lights up first, and a ring shows how far your fingers are closed.
- A short practice round in each mode. In the first one the page learns how your own pinch looks.
- Undo, also after Clear.
- If the camera loses your hand, what you hold waits for a second. Closing or opening your fingers no longer shifts it.
- Tree: bring the parts to their place. Table tennis: an easy racket that swings by itself, and pinch to serve. Panes: a Photo button instead of a pinch in an empty spot.
- Claps, waves, hearts, circles and pointing are shortcuts now, off until you turn them on.
- You see yourself as soon as the camera starts, not only after hand tracking has loaded.
- The page says when it is too dark, or when your hand is too far away or half out of the picture.

## 3.0.0 (2026-12-30)

- Four new modes next to Strings, all played with the sound and scale you chose. A mode loads when you pick it, and Strings is as fast as in 2.0.
- Panes: stretch a pane between your fingers that shows the camera in seven ways, leave it in the air, throw it, and pull photos from a pinch.
- Vanish: draw a window that shows the room without you. Its edges are strings.
- Tree: build a Christmas tree out of letters with seven gestures and conduct Jingle Bells.
- Table tennis: your hand, a printed racket or a mouse against a rival, with spin, serves and games to 11.
- The bar no longer cuts off buttons at any width.

## 2.0.0 (2026-12-30)

- 13 recorded instruments next to the air string: plucked, keys and mallets, bells, and two that you bow.
- Four looks: real strings, songbook, hi-fi and the look of the original video.
- Hand tracking runs in a worker. A phone-sized page with a slowed down processor went from 25 to 60 pictures per second.
- Notes come sooner after you touch a string, held strings no longer drop, hands tremble less, and resting or folded fingers do not play.
- Speed counts in hand sizes, so playing close to the camera and further away feel the same.
- The screen stays on while the camera is on. Add `?fps` to the address to see how a device copes.

## 1.0.0 (2026-12-29)

First version: pull, retune, bend and pluck strings with your hands, mouse or touch.
