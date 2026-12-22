# Multispeed

A Max for Live device that transposes a whole Ableton Live set like a tape machine's varispeed. Turn one dial and the tempo, warped audio and MIDI notes all move together.

![Multispeed in Ableton Live, showing the tape deck and controls](docs/device.png)

*Screenshot from Live, taken before the Reset button and the Skip Drums label were added.*

## Requirements
- Ableton Live 11 or later with Max for Live

## Install
1. Keep `Multispeed.amxd`, `multispeed.js` and `reels.js` in the same folder.
2. Drag `Multispeed.amxd` onto a track (the master track is a good place).

Before sharing the device, open it in the Max editor and use **Freeze Device** so the scripts are embedded.

## Use
Turn the **Semitones** dial (-24 to +24). The change is applied about 300 ms after the dial stops moving. Press **Reset** (or return the dial to 0) to revert. Hover over any control to see what it does in Live's Info View.

The status line shows where the set is now, where it was before the last move, and what was changed or skipped.

At +n semitones the tempo is multiplied by 2^(n/12), warped audio clips are pitched by n semitones and MIDI notes are shifted by n, in both Session and Arrangement view. Large sets may take a moment to finish.

### The tape deck
| Stopped | Sped up | Slowed down |
| :---: | :---: | :---: |
| ![Tape deck at 0 semitones with the lamp off](docs/deck-stopped.png) | ![Tape deck at +7 semitones with the lamp lit](docs/deck-up.png) | ![Tape deck at -12 semitones with the lamp lit](docs/deck-down.png) |

These three images are renders from the deck's drawing code.

The reels turn while the transport runs, faster or slower with the speed ratio shown underneath, and wind briefly when you transpose.

### Toggles
Switching a toggle while transposed reverts or re-applies just that part.

| Toggle | What it controls |
| --- | --- |
| **Tempo** | Changes the set's tempo |
| **Audio** | Pitches audio clips |
| **MIDI** | Shifts MIDI notes |
| **Root** | Shifts the root note of the set and its clips |
| **Skip Drums** | When on, leaves tracks containing a Drum Rack untouched |

### Excluding tracks
Type a word in **Exclude keyword** and press **Apply**. Tracks whose name contains it, and tracks inside a group whose name contains it, are reverted and then left alone. **Clear** removes the rule and brings those tracks back in line. The match ignores case, and typing does nothing until you press **Apply**. When a set is reopened, the box shows the rule that is in force.

## Limits
- Unwarped audio clips can't be pitched, so they are skipped. Re-Pitch clips already follow the tempo, so their pitch is left alone. The status line counts both.
- Audio pitch stops at ±48 semitones and MIDI notes at 0-127. Anything that hits a limit won't return exactly to its original value.
- Tempo automation is not adjusted.
- Plugins and devices (Simpler slicing, autotune, Shifter and so on) and MIDI generated after the clip are not transposed.
- The exclusion rule is saved with the set, but this has not been confirmed in Live yet. Check it after reopening a set, before you move the dial.

## Development
| File | Purpose |
| --- | --- |
| `multispeed.js` | Transposition logic (Live API) |
| `reels.js` | Tape deck display |
| `build_amxd.py` | Generates `Multispeed.amxd` |
| `test/test.js` | Logic tests against a mocked Live API |

Rebuild the device:

```bash
python3 build_amxd.py
```

Run the tests (macOS):

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc test/test.js
```

## Credits
Inspired by [Varispeed by ElisabethHomeland](https://www.elisabethhomeland.com/collections/all/products/varispeed-by-elisabethhomeland-maxforlive-device-for-ableton-live).
