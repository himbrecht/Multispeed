#!/usr/bin/env python3
"""Builds Multispeed.amxd (audio effect) next to multispeed.js and reels.js.

Usage: python3 build_amxd.py
Keep multispeed.js and reels.js in the same folder as the .amxd (or Freeze Device in Max
before sharing so the script is embedded).
"""
import json
import struct
from pathlib import Path

boxes, lines = [], []
DECK_W = 190  # width reserved for the tape deck
AMBER = [0.93, 0.66, 0.30, 1.0]


def add(id_, maxclass, rect, prect=None, inlets=1, outlets=1, outtypes=None, **attrs):
    box = {"id": id_, "maxclass": maxclass, "numinlets": inlets, "numoutlets": outlets,
           "outlettype": outtypes if outtypes is not None else [""] * outlets,
           "patching_rect": rect}
    if prect:
        if id_ != "deck":
            prect = [prect[0] + DECK_W] + prect[1:]
        box["presentation"] = 1
        box["presentation_rect"] = prect
    box.update(attrs)
    boxes.append({"box": box})


def wire(src, so, dst, di=0):
    lines.append({"patchline": {"source": [src, so], "destination": [dst, di]}})


def param(name, **kw):
    return {"valueof": dict(parameter_longname=name, parameter_shortname=name, **kw)}


# --- pass-through audio (an M4L audio effect is silent without these) ---
add("obj-in", "newobj", [20, 20, 50, 22], outlets=2, outtypes=["signal", "signal"], text="plugin~")
add("obj-out", "newobj", [20, 560, 50, 22], inlets=2, outlets=0, text="plugout~")
wire("obj-in", 0, "obj-out", 0)
wire("obj-in", 1, "obj-out", 1)

# --- UI ---
add("title", "comment", [100, 20, 120, 20], [10, 4, 120, 18], text="MULTISPEED", fontface=1)
add("dial", "live.dial", [100, 60, 55, 70], [10, 22, 60, 75], outlets=2, outtypes=["", "float"],
    varname="Semitones", parameter_enable=1,
    activedialcolor=AMBER,
    saved_attribute_attributes=param("Semitones", parameter_type=1, parameter_mmin=-24,
                                     parameter_mmax=24, parameter_unitstyle=7))
add("p-semis", "newobj", [100, 140, 90, 22], outlets=1, text="prepend semis")
wire("dial", 0, "p-semis")

toggles = [("tempo", "Tempo"), ("audio", "Audio"), ("midi", "MIDI"), ("root", "Root"), ("drums", "Drums")]
for n, (key, label) in enumerate(toggles):
    tid, pid = f"t-{key}", f"p-{key}"
    width = 72 if key == "drums" else 40
    if key == "drums":
        label_shown = "Skip Drums"
    else:
        label_shown = label
    add(tid, "live.text", [250 + n * 60, 60, 56, 20], [82 + n * 44, 24, width, 20],
        outlets=2, outtypes=["", ""], mode=1, text=label_shown, texton=label_shown, varname=label, activebgoncolor=AMBER,
        parameter_enable=1,
        saved_attribute_attributes=param(f"Follow {label}", parameter_type=2, parameter_mmax=1,
                                         parameter_enum=["off", "on"], parameter_initial=[1],
                                         parameter_initial_enable=1))
    add(pid, "newobj", [250 + n * 60, 140, 90, 22], text=f"prepend {key}")
    wire(tid, 0, pid)
    wire(pid, 0, "js")

add("kw-label", "comment", [250, 200, 120, 20], [82, 52, 110, 18], text="Exclude keyword:")
add("kw", "textedit", [250, 225, 100, 20], [82, 70, 80, 20], outlets=4,
    outtypes=["", "int", "", ""], text="", lines=1, varname="kw")
add("kw-route", "newobj", [250, 255, 70, 22], outlets=2, outtypes=["", ""], text="route text")
add("p-kw", "newobj", [250, 285, 90, 22], text="prepend keyword")
wire("kw", 0, "kw-route")
wire("kw-route", 0, "p-kw")
wire("p-kw", 0, "js")
# Apply / Clear buttons (momentary): Apply bangs the textedit first so the latest text is used
for key, label, x in (("apply", "Apply", 170), ("clear", "Clear", 215)):
    add(f"b-{key}", "live.text", [x, 400, 44, 20], [x, 70, 44, 20], outlets=2, outtypes=["", ""],
        mode=0, text=label, varname=label, parameter_enable=1,
        saved_attribute_attributes=param(label, parameter_type=2, parameter_mmax=1,
                                         parameter_enum=["off", "on"]))
    add(f"s-{key}", "newobj", [x, 430, 40, 22], outlets=2, outtypes=["bang", ""], text="sel 1")
    wire(f"b-{key}", 0, f"s-{key}")
add("t-apply", "newobj", [170, 460, 40, 22], outlets=2, outtypes=["bang", "bang"], text="t b b")
add("p-apply", "newobj", [170, 490, 90, 22], text="prepend applykw")
wire("s-apply", 0, "t-apply")
wire("t-apply", 1, "kw")      # right first: refresh pending text
wire("t-apply", 0, "p-apply")
wire("p-apply", 0, "js")
add("p-clear", "newobj", [215, 460, 90, 22], text="prepend clearkw")
wire("s-clear", 0, "p-clear")
wire("p-clear", 0, "js")
wire("js", 1, "kw")           # js empties the text box on Clear

add("status", "comment", [250, 330, 240, 20], [80, 100, 255, 40], text="Ready", linecount=2)

# Reset: one click back to the original speed
add("b-reset", "live.text", [100, 500, 44, 20], [18, 104, 44, 18], outlets=2, outtypes=["", ""],
    mode=0, text="Reset", varname="Reset", parameter_enable=1,
    saved_attribute_attributes=param("Reset", parameter_type=2, parameter_mmax=1,
                                     parameter_enum=["off", "on"]))
add("s-reset", "newobj", [100, 525, 40, 22], outlets=2, outtypes=["bang", ""], text="sel 1")
add("m-reset", "message", [100, 550, 30, 22], inlets=2, text="0")
wire("b-reset", 0, "s-reset")
wire("s-reset", 0, "m-reset")
wire("m-reset", 0, "dial")

# hover help, shown in Live's Info View
HINTS = {
    "dial": "Transposes the whole set and changes tempo to match, like tape varispeed.",
    "b-reset": "Returns the set to its original speed and pitch (0 semitones).",
    "t-tempo": "When on, the tempo follows the transposition.",
    "t-audio": "When on, warped audio clips are pitched.",
    "t-midi": "When on, MIDI notes are shifted.",
    "t-root": "When on, the root note of the set and its clips follows.",
    "t-drums": "When on, tracks containing a Drum Rack are left untouched.",
    "kw": "Tracks whose name contains this word can be excluded. Press Apply.",
    "b-apply": "Exclude tracks matching the keyword.",
    "b-clear": "Remove the keyword exclusion.",
}
for entry in boxes:
    box = entry["box"]
    if box["id"] in HINTS:
        box["annotation"] = HINTS[box["id"]]

# --- logic ---
add("js", "newobj", [100, 400, 120, 22], outlets=4, outtypes=[""] * 4, text="js multispeed.js")
add("this", "newobj", [20, 340, 100, 22], text="live.thisdevice", outlets=3, outtypes=["bang", "int", "int"])
# once Live has restored the device: recall the applied rule, then init
add("d-init", "newobj", [20, 365, 60, 22], text="deferlow")
add("t-init", "newobj", [20, 390, 40, 22], outlets=2, outtypes=["bang", "bang"], text="t b b")
add("p-init", "newobj", [20, 420, 70, 22], text="prepend init")
wire("this", 0, "d-init")
wire("d-init", 0, "t-init")
wire("t-init", 1, "rule")     # right first
wire("t-init", 0, "p-init")
wire("p-init", 0, "js")
wire("p-semis", 0, "js")
wire("js", 0, "status")

# the applied rule, stored in the Live set (hidden box bound to a stored-only parameter)
add("rule", "textedit", [370, 260, 100, 20], outlets=4, outtypes=["", "int", "", ""],
    text="", lines=1, varname="rule")
add("rule-mem", "newobj", [370, 290, 160, 22], outlets=3, outtypes=["", "", ""],
    text="pattr rulemem @bindto rule", parameter_enable=1,
    saved_attribute_attributes=param("Exclude Rule", parameter_type=3, parameter_invisible=1))
add("rule-route", "newobj", [370, 320, 70, 22], outlets=2, outtypes=["", ""], text="route text")
add("p-rule", "newobj", [370, 350, 90, 22], text="prepend restore")
wire("js", 2, "rule")
wire("rule", 0, "rule-route")
wire("rule-route", 0, "p-rule")
wire("p-rule", 0, "js")

# tape deck
add("deck", "jsui", [560, 60, 182, 161], [4, 4, 182, 161], outlets=0, filename="reels.js",
    border=0, parameter_enable=0)
wire("js", 3, "deck")

patcher = {"patcher": {
    "fileversion": 1,
    "appversion": {"major": 8, "minor": 6, "revision": 2, "architecture": "x64", "modernui": 1},
    "classnamespace": "box", "rect": [100.0, 100.0, 780.0, 640.0],
    "openinpresentation": 1, "default_fontsize": 10.0, "gridonopen": 1, "gridsize": [15.0, 15.0],
    "toolbarvisible": 1, "devicewidth": 340.0 + DECK_W,
    "boxes": boxes, "lines": lines}}

body = json.dumps(patcher, indent="\t").encode("utf-8")
header = (b"ampf" + struct.pack("<I", 4) + b"aaaa" + b"meta" + struct.pack("<I", 4) +
          struct.pack("<I", 0) + b"ptch" + struct.pack("<I", len(body)))
out = Path(__file__).parent / "Multispeed.amxd"
out.write_bytes(header + body)
print(f"wrote {out} ({len(header) + len(body)} bytes)")
