// Multispeed - transpose a whole Live set while changing tempo like a tape varispeed.
// Max for Live `js` object (ES5). Messages from the patcher:
//   semis <int>   target transposition in semitones (-24..24), debounced
//   tempo/audio/midi/root/drums <0|1>   option toggles
//   keyword <text...>   tracks whose name contains this text are excluded
//   init          sent by live.thisdevice once the saved state has been restored

autowatch = 1;
inlets = 1;
outlets = 2; // 0: status text, 1: messages for the keyword textedit

var opts = { tempo: 1, audio: 1, midi: 1, root: 1, drums: 1, keyword: "" };
var pendingKw = ""; // text typed in the box; only becomes the rule on Apply
var applied = 0;   // semitone offset already baked into the set
var target = 0;    // offset the dial currently asks for
var ready = false; // false while Live is still restoring the device state
var task = new Task(commit, this);

function init() { ready = true; opts.keyword = pendingKw; status("Ready"); }

function semis(v) {
    v = Math.round(Number(v));
    target = v;
    if (!ready) { applied = v; return; } // restored from the set: already transposed
    task.cancel();
    task.schedule(300); // wait for the dial to stop moving
}

function tempo(v) { opts.tempo = v ? 1 : 0; }
function audio(v) { opts.audio = v ? 1 : 0; }
function midi(v) { opts.midi = v ? 1 : 0; }
function root(v) { opts.root = v ? 1 : 0; }
function drums(v) { opts.drums = v ? 1 : 0; }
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
    try {
        task.cancel();
        commit(); // settle any pending dial move under the old rule first
        var old = opts.keyword, moved = 0;
        if (applied !== 0 && newKw !== old) {
            var song = new LiveAPI("live_set"), track = new LiveAPI("live_set");
            var st = newStats();
            var tids = ids(song, "tracks");
            for (var i = 0; i < tids.length; i++) {
                track.id = tids[i];
                var was = excluded(track, old), now = excluded(track, newKw);
                if (was === now) continue;
                processTrack(track, was ? applied : -applied, st);
                moved++;
            }
            msg += " | " + moved + " tracks " + (moved ? "updated" : "affected");
        }
        opts.keyword = newKw;
        status(msg);
    } catch (e) {
        status("Error: " + e);
        post("Multispeed error: " + e + "\n");
    }
}

function commit() {
    var d = target - applied;
    if (d === 0) return;
    try {
        var st = transpose(d);
        applied = target;
        status(summary(st, d));
    } catch (e) {
        status("Error: " + e);
        post("Multispeed error: " + e + "\n");
    }
}

function summary(st, d) {
    var s = (d > 0 ? "+" : "") + d + " st | " + st.audio + " audio, " + st.midi + " MIDI clips";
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

function transpose(d) {
    var st = newStats();
    var song = new LiveAPI("live_set");

    if (opts.tempo) {
        song.set("tempo", clamp(Number(val(song, "tempo")) * Math.pow(2, d / 12), 20, 999));
    }
    if (opts.root) song.set("root_note", mod12(Number(val(song, "root_note")) + d));

    var track = new LiveAPI("live_set");
    var tids = ids(song, "tracks");
    for (var i = 0; i < tids.length; i++) {
        track.id = tids[i];
        if (excluded(track, opts.keyword)) { st.tracksSkipped++; continue; }
        processTrack(track, d, st);
    }
    return st;
}

function processTrack(track, d, st) {
    var slot = new LiveAPI("live_set"), clip = new LiveAPI("live_set");
    var sids = ids(track, "clip_slots");
    for (var j = 0; j < sids.length; j++) {
        slot.id = sids[j];
        if (Number(val(slot, "has_clip")) !== 1) continue;
        clip.id = ids(slot, "clip")[0];
        processClip(clip, d, st);
    }
    var aids = [];
    try { aids = ids(track, "arrangement_clips"); } catch (e) {}
    for (var k = 0; k < aids.length; k++) {
        clip.id = aids[k];
        processClip(clip, d, st);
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

function processClip(c, d, st) {
    if (Number(val(c, "is_audio_clip")) === 1) {
        if (!opts.audio) return;
        // unwarped clips can't be pitched; Re-Pitch (mode 3) already follows tempo like tape
        if (Number(val(c, "warping")) !== 1 || Number(val(c, "warp_mode")) === 3) {
            st.unwarped++;
        } else {
            var p = Number(val(c, "pitch_coarse")) + d;
            var cp = clamp(p, -48, 48);
            if (cp !== p) st.clamped++;
            c.set("pitch_coarse", cp);
            st.audio++;
        }
    } else if (Number(val(c, "is_midi_clip")) === 1) {
        if (!opts.midi) return;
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
    } else return;

    if (opts.root) {
        try { c.set("root_note", mod12(Number(val(c, "root_note")) + d)); } catch (e) {}
    }
}
