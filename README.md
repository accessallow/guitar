# Campfire Guitar

A guitar for your phone: hold a chord with one thumb, tap Up or Down with the other to strum it.
The Strum / Strings switch brings back the strings, to pick them one by one.
A quick tap on a strum button plays soft and short, a longer press plays hard.
Tap near its top for more bass, near its bottom for a brighter strum.

**Play: https://accessallow.github.io/guitar/**

All 36 major, minor and 7th chords are on one screen. Hold sus4, m7 or maj7 with a chord for 36 more. Works offline after the first visit.
To install it, use "Add to Home Screen" in your phone's browser menu.

Plain HTML, CSS and JavaScript, no build step. Check the chords with `node test.mjs`.

## Credits

`notes.bin` contains acoustic steel guitar recordings from the FluidR3 GM soundfont by Frank Wen,
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/us/), as MP3s from
[midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts). The app trims, levels and fine-tunes them.
