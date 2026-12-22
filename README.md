# Tape Deck

A realistic 3D cassette recorder that runs in the browser and installs on your phone.

![Tape Deck as a boombox](icons/screenshot-wide.jpg)

<img src="icons/screenshot.jpg" width="270" alt="Tape Deck on a phone">

- Fits any screen with no scrolling: a tall recorder on phones, a boombox on wide screens
- Starts switched off, and the lamps flicker and warm up like an old machine
- Latching keys, moving heads and pinch rollers, a swinging door, cassettes you can swap
- VU meters, spectrum display, geared tape counter, power switch, volume knob
- Clean, stadium and radio sound
- Three built-in tapes, plus a blank one that plays your own audio files. They stay on your device.
- Works offline once it has been opened

## Run it locally

There is no build step. Serve the folder and open it:

```
python3 -m http.server 8000
```

Then go to http://localhost:8000

## Files

- `js/audio.js`: music, room effects and mechanical sounds
- `js/deck.js`: the 3D model, the mechanism and the controls
- `sw.js`: offline support
- `vendor/three`: [three.js](https://threejs.org), MIT licence
