# Multispeed

Max for Live audio effect that transposes a whole Live set like a tape varispeed: the tempo changes by 2^(n/12) while warped audio is pitched by n semitones and MIDI notes are shifted by n, so everything stays in sync.

## Files
- `multispeed.js` – all logic (Live API).
- `build_amxd.py` – generates `Multispeed.amxd` (`python3 build_amxd.py`).
- `test/test.js` – logic test against a mocked Live API: `/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc test/test.js`

## Install
Keep `Multispeed.amxd` and `multispeed.js` in the same folder, drag the device onto any track (master is a good spot). Open it in the Max editor and use **Freeze Device** before sharing so the script is embedded.

## Use
Turn the **Semitones** dial (-24..+24). After ~300 ms of no movement the delta since the last applied value is applied. Returning to 0 reverts. The dial's saved value is treated as already applied when a set reopens.

Toggles: **Tempo** (change tempo), **Audio** (audio clips), **MIDI** (note data), **Root** (song + clip root notes), **Drums** (skip tracks containing a Drum Rack).
Type a keyword in **Exclude keyword** and press **Apply**: tracks whose name contains it (or that sit in a group carrying it) are excluded, and any already-transposed clips on them are reverted straight away. **Clear** removes the keyword rule and catches those tracks up to the current transposition. Typing alone changes nothing until Apply.

## Behaviour / limits
- Covers Session and Arrangement clips.
- Unwarped clips and Re-Pitch clips are skipped (reported in the status line). Audio pitch clamps at ±48 st, MIDI at 0..127; clamping is not exactly reversible.
- Tempo automation, plugin/device transposition (Simpler slicing, autotune, Shifter…) and post-clip MIDI transposition are **not** implemented yet.
- The keyword is remembered via a `pattr` (autorestore); that is untested - if the rule is lost on reopening a set, press Apply again before moving the dial.
- Requires Live 11+ (note API, `arrangement_clips`).
