# Tape Deck

A realistic 3D cassette recorder and radio that runs in the browser and installs on your phone or PC.

**Open it: https://anxadd.github.io/tape-deck/**

![Tape Deck as a boombox](icons/screenshot-wide.jpg)

<img src="icons/screenshot.jpg" width="270" alt="Tape Deck on a phone"> <img src="icons/screenshot-night.jpg" width="270" alt="Night mode">

![Finishes](icons/finishes.jpg)

- **Tapes:** three built-in cassettes with two sides each. Open the door and tap the tape to flip it.
- **Recording:** REC records your microphone onto a blank tape you can name, keep and export.
- **Your albums:** add songs or a whole folder once and they stay in the app, never uploaded. Each subfolder becomes its own tape. They play without gaps. While playing, F.FWD and REWIND jump between songs.
- **Mixtapes and covers:** build a tape from any of your albums. Artwork inside MP3s becomes the cassette label. Shuffle and repeat work on both.
- **Line in (Chrome, Edge and similar on a laptop or PC):** share another browser tab's sound and play it through the deck. With the [companion extension](extension) the keys control YouTube, YouTube Music and Spotify too.
- **FM radio:** live internet stations on a tuning dial, with static in between.
- **Sound:** clean, stadium and old radio acoustics, plus PHONE, the movie moment where the soundtrack shrinks into someone's phone across the room. Bass, treble and volume.
- **Wear:** tapes wobble and hiss more as they age. Once in a while the deck chews one, and you wind it back with a pencil.
- **Four finishes:** silver and walnut, eighties black, sixties cream, and see-through with moving gears.
- **Lock screen controls,** radio presets, battery saver, night mode and sleep timer. It reopens where you left off.
- **Backup:** everything you added, in one file.
- Fits any screen: a tall recorder on phones, a boombox on wide screens. Works offline, except the radio.

## Run it locally

There is no build step. Serve the folder and open http://localhost:8000

```
python3 -m http.server 8000
```

## Files

- `js/audio.js`: music, radio, recording, room effects and mechanical sounds
- `js/deck.js`: the 3D model, the mechanism and the controls. The station list is `STATIONS`.
- `sw.js`: offline support. Change the version in `CACHE` whenever you edit a file, or installed copies will not update.
- `extension/`: Tape Deck Link, the Chrome companion. `tape-deck-link.zip` is the same folder, ready to download.
- `vendor/three`: [three.js](https://threejs.org), MIT licence
