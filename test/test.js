// Runs multispeed.js in Node against a mocked Live object model.
// Run with: jsc test/test.js   (macOS: /System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc)
const assert = { ok(c, m) { if (!c) throw new Error("FAIL: " + m); },
  strictEqual(a, b, m) { if (a !== b) throw new Error("FAIL: " + m + " (got " + a + ", want " + b + ")"); } };

const world = {};
let nextId = 1;
const mk = (props) => { const id = nextId++; world[id] = props; return id; };
const idList = (a) => a.flatMap((i) => ["id", i]);

const kick = mk({ is_midi_clip: 1, is_audio_clip: 0, root_note: 0,
  notes: [{ note_id: 1, pitch: 36, start_time: 0, duration: 1 }] });
const lead = mk({ is_midi_clip: 1, is_audio_clip: 0, root_note: 0,
  notes: [{ note_id: 1, pitch: 60, start_time: 0, duration: 1 }, { note_id: 2, pitch: 126, start_time: 1, duration: 1 }] });
const vox = mk({ is_audio_clip: 1, is_midi_clip: 0, warping: 1, warp_mode: 4, pitch_coarse: 0, root_note: 2 });
const loop = mk({ is_audio_clip: 1, is_midi_clip: 0, warping: 0, warp_mode: 0, pitch_coarse: 0, root_note: 0 });
const arr = mk({ is_audio_clip: 1, is_midi_clip: 0, warping: 1, warp_mode: 0, pitch_coarse: 47, root_note: 0 });
const slot = (clip) => mk({ has_clip: clip ? 1 : 0, clip: clip ? idList([clip]) : ["id", 0] });
const drumDev = mk({ class_name: "DrumGroupDevice" });
const grp = mk({ name: "Hats [x]", group_track: ["id", 0], clip_slots: [], devices: [] });
const tDrums = mk({ name: "Drums", group_track: ["id", 0], devices: idList([drumDev]), clip_slots: idList([slot(kick)]) });
const tLead = mk({ name: "Lead", group_track: ["id", 0], devices: [], clip_slots: idList([slot(lead), slot(0)]) });
const tVox = mk({ name: "Vox", group_track: ["id", 0], devices: [], clip_slots: idList([slot(vox), slot(loop)]), arrangement_clips: idList([arr]) });
const tKid_clip = mk({ is_audio_clip: 1, is_midi_clip: 0, warping: 1, warp_mode: 0, pitch_coarse: 0, root_note: 0 });
const tKid = mk({ name: "Hat", group_track: idList([grp]), devices: [], clip_slots: idList([slot(tKid_clip)]) });
const song = mk({ tempo: 100, root_note: 0, tracks: idList([tDrums, tLead, tVox, tKid]) });
world.live_set = world[song];

class LiveAPI {
  constructor(p, q) { const path = q || p; this.id = path === "live_set" ? song : Number(String(path).split(" ")[1]); }
  get o() { return world[this.id]; }
  get(k) { const v = this.o[k]; if (v === undefined) throw new Error("no prop " + k); return Array.isArray(v) ? v : [v]; }
  set(k, v) { this.o[k] = v; }
  call(f, ...a) {
    if (f === "get_notes_extended") return JSON.stringify({ notes: this.o.notes });
    if (f === "apply_note_modifications") { this.o.notes = JSON.parse(a[0]).notes; return; }
  }
}
const out = [];
const src = read("multispeed.js");
const names = ["LiveAPI", "Task", "post", "outlet"];
const fns = new Function(...names, src + "\nreturn {semis, init, commit, keyword, applykw, clearkw, restore, tempo, audio, midi, root, drums};")(
  LiveAPI, class { constructor(f) { this.f = f; } cancel() {} schedule() {} },
  () => {}, (...a) => { if (a[0] === 0) out.push(a.slice(1).join(" ")); });
const ctx = fns;

ctx.semis(0); ctx.keyword("[x]"); ctx.init(); // restored with device, then ready
ctx.semis(7); ctx.commit();          // transpose up a fifth
const T = (id) => world[id];
assert.ok(Math.abs(T(song).tempo - 100 * Math.pow(2, 7 / 12)) < 1e-9, "tempo");
assert.strictEqual(T(song).root_note, 7);
assert.strictEqual(T(kick).notes[0].pitch, 36, "drum rack track untouched");
assert.strictEqual(T(lead).notes[0].pitch, 67);
assert.strictEqual(T(lead).notes[1].pitch, 127, "clamped to 127");
assert.strictEqual(T(vox).pitch_coarse, 7);
assert.strictEqual(T(vox).root_note, 9);
assert.strictEqual(T(loop).pitch_coarse, 0, "unwarped untouched");
assert.strictEqual(T(arr).pitch_coarse, 48, "arrangement clip clamped to 48");
assert.strictEqual(T(tKid_clip).pitch_coarse, 0, "grouped under [x] untouched");

// Clear: excluded tracks catch up to +7 (and drum rack track stays untouched)
ctx.clearkw();
assert.strictEqual(T(tKid_clip).pitch_coarse, 7, "cleared: grouped clip caught up");
assert.strictEqual(T(kick).notes[0].pitch, 36, "drum rack still excluded");
// Apply: they revert
ctx.keyword("Hat"); ctx.applykw();
assert.strictEqual(T(tKid_clip).pitch_coarse, 0, "applied: grouped clip reverted");
ctx.keyword("lead"); ctx.applykw();
assert.strictEqual(T(lead).notes[0].pitch, 60, "applied: lead reverted");
assert.strictEqual(T(vox).pitch_coarse, 7, "vox still transposed");
ctx.clearkw();
assert.strictEqual(T(lead).notes[0].pitch, 67, "cleared: lead caught up");

// Options switched while transposed revert / re-apply just their part
const near = (a, b) => Math.abs(a - b) < 1e-9;
ctx.tempo(0); assert.ok(near(T(song).tempo, 100), "tempo off reverts");
ctx.tempo(1); assert.ok(near(T(song).tempo, 100 * Math.pow(2, 7 / 12)), "tempo on again");
ctx.audio(0); assert.strictEqual(T(vox).pitch_coarse, 0, "audio off"); assert.strictEqual(T(vox).root_note, 2, "audio root reverted");
assert.strictEqual(T(lead).notes[0].pitch, 67, "midi untouched by audio toggle");
ctx.audio(1); assert.strictEqual(T(vox).pitch_coarse, 7, "audio on"); assert.strictEqual(T(vox).root_note, 9, "audio root back");
ctx.midi(0); assert.strictEqual(T(lead).notes[0].pitch, 60, "midi off");
ctx.midi(1); assert.strictEqual(T(lead).notes[0].pitch, 67, "midi on");
ctx.root(0); assert.strictEqual(T(song).root_note, 0, "root off"); assert.strictEqual(T(vox).root_note, 2, "clip root off");
assert.strictEqual(T(vox).pitch_coarse, 7, "pitch kept without root");
ctx.root(1); assert.strictEqual(T(song).root_note, 7, "root on");
ctx.drums(0); assert.strictEqual(T(kick).notes[0].pitch, 43, "drums included");
ctx.drums(1); assert.strictEqual(T(kick).notes[0].pitch, 36, "drums excluded again");
assert.strictEqual(T(loop).root_note, 0, "unwarped root untouched");

ctx.semis(0); ctx.commit();          // dial back to zero
assert.ok(Math.abs(T(song).tempo - 100) < 1e-9, "tempo restored");
assert.strictEqual(T(lead).notes[0].pitch, 60);
assert.strictEqual(T(vox).pitch_coarse, 0);
print("status:", out.join(" || "));
print("ALL TESTS PASSED");
