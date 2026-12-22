// Multispeed - transpose a whole Live set while changing tempo like a tape varispeed.
// Max for Live `js` object (ES5). Messages from the patcher:
//   semis <int>   target transposition in semitones (-24..24), debounced
//   tempo/audio/midi/root/drums <0|1>   option toggles
//   keyword <text...>   tracks whose name contains this text are excluded
//   restore <text...>   the applied rule saved with the set (before init)
//   init          sent by live.thisdevice once the saved state has been restored

autowatch = 1;
inlets = 1;
outlets = 4; // 0: status text, 1: keyword box, 2: saved-rule store, 3: tape deck (reels.js)

var opts = { tempo: 1, audio: 1, midi: 1, root: 1, drums: 1, keyword: "" };
var pendingKw = ""; // text typed in the box; only becomes the rule on Apply
var applied = 0;   // semitone offset already baked into the set
var target = 0;    // offset the dial currently asks for
var ready = false; // false while Live is still restoring the device state
var task = new Task(commit, this);
var playObserver = null;

function init() {
    ready = true;
    // show the saved rule in the box, so it is visible and Apply keeps it
    pendingKw = opts.keyword;
    if (opts.keyword !== "") outlet(1, "set", opts.keyword);
    outlet(3, "pitch", applied);
    // reels turn only while the transport runs
    playObserver = new LiveAPI(function (a) {
        if (a[0] === "is_playing") outlet(3, "playing", Number(a[1]));
    }, "live_set");
    playObserver.property = "is_playing";
    status("Ready at " + st_text(applied));
}

function restore() { opts.keyword = Array.prototype.slice.call(arguments).join(" ").toLowerCase(); }

function semis(v) {
    v = Math.round(Number(v));
    target = v;
    if (!ready) { applied = v; return; } // restored from the set: already transposed
    task.cancel();
    task.schedule(300); // wait for the dial to stop moving
}

function tempo(v) { setOption("tempo", v); }
function audio(v) { setOption("audio", v); }
function midi(v) { setOption("midi", v); }
function root(v) { setOption("root", v); }
function drums(v) { setOption("drums", v); }

// Switching an option while the set is transposed reverts (off) or catches up (on)
// just that part, so returning the dial to 0 always restores the original set.
function setOption(key, v) {
    v = v ? 1 : 0;
    if (opts[key] === v) return;
    if (!ready) { opts[key] = v; return; }
    guard(function () {
        task.cancel();
        commit(); // settle a pending dial move under the old options
        if (applied === 0) { opts[key] = v; return; }
        if (key === "drums") {
            var moved = retarget(function () { opts.drums = v; });
            status("Drums " + (v ? "excluded" : "included") + " | " + moved + " tracks updated");
            return;
        }
        opts[key] = v;
        var d = v ? applied : -applied;
        var song = new LiveAPI("live_set");
        if (key === "tempo") {
            shiftTempo(song, d);
        } else {
            var what = { audio: key === "audio" ? 1 : 0, midi: key === "midi" ? 1 : 0, root: opts.root };
            if (key === "root") {
                what = { audio: opts.audio, midi: opts.midi, root: 1, rootOnly: true };
                shiftRoot(song, d);
            }
            eachIncludedTrack(song, function (track) { processTrack(track, d, newStats(), what); });
        }
        status((v ? "Added " : "Reverted ") + key);
    });
}

function guard(fn) {
    try { fn(); } catch (e) {
        status("Error: " + e);
        post("Multispeed error: " + e + "\n");
    }
}

// Change an exclusion setting and move only the tracks whose status flips.
function retarget(change) {
    var song = new LiveAPI("live_set"), track = new LiveAPI("live_set");
    var tids = ids(song, "tracks"), was = [], moved = 0;
    for (var i = 0; i < tids.length; i++) {
        track.id = tids[i];
        was.push(excluded(track, opts.keyword));
    }
    change();
    for (var j = 0; j < tids.length; j++) {
        track.id = tids[j];
        if (excluded(track, opts.keyword) === was[j]) continue;
        processTrack(track, was[j] ? applied : -applied, newStats(), opts);
        moved++;
    }
    return moved;
}

function keyword() {
    pendingKw = Array.prototype.slice.call(arguments).join(" ").toLowerCase();
    if (!ready) opts.keyword = pendingKw; // restored with the device: already in effect
}

// Apply button: the typed keyword becomes the rule. Tracks that are now excluded are
// reverted to their un-transposed state; tracks that are no longer excluded are caught up.
function applykw() { changeRule(pendingKw, 'Rule "' + pendingKw + '" applied'); }

// Clear button: remove all keyword exclusions (Drum Rack option unaffected).
function clearkw() {
    pendingKw = "";
    outlet(1, "set");
    changeRule("", "Exclusions cleared");
}

function changeRule(newKw, msg) {
    guard(function () {
        task.cancel();
        commit(); // settle any pending dial move under the old rule first
        if (applied !== 0 && newKw !== opts.keyword) {
            var moved = retarget(function () { opts.keyword = newKw; });
            msg += " | " + moved + " tracks updated";
        }
        opts.keyword = newKw;
        if (newKw === "") outlet(2, "set"); else outlet(2, "set", newKw);
        status(msg);
    });
}

function commit() {
    var d = target - applied;
    if (d === 0) return;
    guard(function () {
        outlet(3, "wind", d);
        var st = transpose(d);
        applied = target;
        outlet(3, "pitch", applied);
        status(summary(st, d));
    });
}

function st_text(n) { return (n > 0 ? "+" : "") + n + " st"; }

// Lead with where the set is now (not the size of the last move).
function summary(st, d) {
    var s = "Now " + st_text(applied) + " (was " + st_text(applied - d) + ") | " +
        st.audio + " audio, " + st.midi + " MIDI clips";
    if (st.tracksSkipped) s += " | " + st.tracksSkipped + " tracks excluded";
    if (st.unwarped) s += " | " + st.unwarped + " unwarped/Re-Pitch skipped";
    if (st.clamped) s += " | " + st.clamped + " clamped";
    return s;
}

function status(msg) { outlet(0, "set", msg); }

// ---- Live API helpers -------------------------------------------------

function val(api, prop) {
    var r = api.get(prop);
    return (r instanceof Array) ? r[0] : r;
}
function ids(api, prop) { // ["id", 3, "id", 4] -> [3, 4]
    var r = api.get(prop), out = [];
    for (var i = 1; i < r.length; i += 2) if (Number(r[i]) !== 0) out.push(Number(r[i]));
    return out;
}
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function mod12(x) { return ((x % 12) + 12) % 12; }

function newStats() { return { audio: 0, midi: 0, unwarped: 0, clamped: 0, tracksSkipped: 0 }; }

function shiftTempo(song, d) {
    song.set("tempo", clamp(Number(val(song, "tempo")) * Math.pow(2, d / 12), 20, 999));
}
function shiftRoot(song, d) { song.set("root_note", mod12(Number(val(song, "root_note")) + d)); }

function eachIncludedTrack(song, fn) {
    var track = new LiveAPI("live_set"), tids = ids(song, "tracks"), skipped = 0;
    for (var i = 0; i < tids.length; i++) {
        track.id = tids[i];
        if (excluded(track, opts.keyword)) skipped++; else fn(track);
    }
    return skipped;
}

function transpose(d) {
    var st = newStats();
    var song = new LiveAPI("live_set");
    if (opts.tempo) shiftTempo(song, d);
    if (opts.root) shiftRoot(song, d);
    st.tracksSkipped = eachIncludedTrack(song, function (track) { processTrack(track, d, st, opts); });
    return st;
}

function processTrack(track, d, st, what) {
    var slot = new LiveAPI("live_set"), clip = new LiveAPI("live_set");
    var sids = ids(track, "clip_slots");
    for (var j = 0; j < sids.length; j++) {
        slot.id = sids[j];
        if (Number(val(slot, "has_clip")) !== 1) continue;
        clip.id = ids(slot, "clip")[0];
        processClip(clip, d, st, what);
    }
    var aids = [];
    try { aids = ids(track, "arrangement_clips"); } catch (e) {}
    for (var k = 0; k < aids.length; k++) {
        clip.id = aids[k];
        processClip(clip, d, st, what);
    }
}

function nameMatches(trackApi, kw) {
    return kw !== "" && String(val(trackApi, "name")).toLowerCase().indexOf(kw) !== -1;
}

function excluded(track, kw) {
    if (nameMatches(track, kw)) return true;
    if (opts.drums) {
        var dids = ids(track, "devices"), dev = new LiveAPI("live_set");
        for (var i = 0; i < dids.length; i++) {
            dev.id = dids[i];
            if (String(val(dev, "class_name")) === "DrumGroupDevice") return true;
        }
    }
    // a group track carrying the keyword excludes everything inside it
    var parent = new LiveAPI("live_set"), cur = track;
    for (var depth = 0; depth < 8; depth++) {
        var g = ids(cur, "group_track");
        if (!g.length) break;
        parent.id = g[0];
        if (nameMatches(parent, kw)) return true;
        cur = parent;
    }
    return false;
}

// what: which parts to change ({audio, midi, root}; rootOnly leaves pitches alone)
function processClip(c, d, st, what) {
    if (Number(val(c, "is_audio_clip")) === 1) {
        if (!what.audio) return;
        // unwarped clips can't be pitched, so their root stays put too
        if (Number(val(c, "warping")) !== 1) { st.unwarped++; return; }
        // Re-Pitch (mode 3) already follows tempo like tape
        if (Number(val(c, "warp_mode")) === 3) {
            st.unwarped++;
        } else if (!what.rootOnly) {
            var p = Number(val(c, "pitch_coarse")) + d;
            var cp = clamp(p, -48, 48);
            if (cp !== p) st.clamped++;
            c.set("pitch_coarse", cp);
            st.audio++;
        }
    } else if (Number(val(c, "is_midi_clip")) === 1) {
        if (!what.midi) return;
        if (!what.rootOnly) {
            var raw = c.call("get_notes_extended", 0, 128, 0, 99999);
            var notes = JSON.parse(raw).notes;
            if (notes.length) {
                for (var n = 0; n < notes.length; n++) {
                    var np = notes[n].pitch + d, cn = clamp(np, 0, 127);
                    if (cn !== np) st.clamped++;
                    notes[n].pitch = cn;
                }
                c.call("apply_note_modifications", JSON.stringify({ notes: notes }));
            }
            st.midi++;
        }
    } else return;

    if (what.root) {
        try { c.set("root_note", mod12(Number(val(c, "root_note")) + d)); } catch (e) {}
    }
}
