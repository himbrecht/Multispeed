// Tape deck display for Multispeed (jsui). Purely cosmetic: never touches the Live set.
// Messages: playing <0|1>, pitch <semitones>, wind <delta>
mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

inlets = 1;
outlets = 0;

var FRAME = 33;          // ms
var BASE = 2.4;          // radians per second at original speed
var playing = 0, semitones = 0;
var speed = 0, boost = 0; // current spin and the short wind after a transpose
var angle = 0.3;
var ticker = new Task(tick, this);
var running = false;

var AMBER = [0.93, 0.66, 0.30];

function anything() {
    var a = arrayfromargs(arguments);
    if (messagename === "playing") playing = a[0] ? 1 : 0;
    else if (messagename === "pitch") semitones = Number(a[0]);
    else if (messagename === "wind") boost = (a[0] > 0 ? 1 : -1) * (9 + Math.min(Math.abs(a[0]), 24) * 0.5);
    else return;
    wake();
    mgraphics.redraw();
}

function ratio() { return Math.pow(2, semitones / 12); }

function wake() {
    if (running) return;
    running = true;
    ticker.interval = FRAME;
    ticker.repeat();
}

function tick() {
    var dt = FRAME / 1000;
    var goal = playing ? BASE * ratio() : 0;
    speed += (goal - speed) * 0.12; // motor inertia
    boost *= 0.9;
    angle = (angle + (speed + boost) * dt) % (Math.PI * 2);
    if (!playing && Math.abs(speed) < 0.02 && Math.abs(boost) < 0.05) {
        speed = 0; boost = 0; running = false;
        ticker.cancel();
    }
    mgraphics.redraw();
}

function color(c, a) { mgraphics.set_source_rgba(c[0], c[1], c[2], a === undefined ? 1 : a); }
function grey(v, a) { mgraphics.set_source_rgba(v, v, v * 1.04, a === undefined ? 1 : a); }
function disc(x, y, r) { mgraphics.ellipse(x - r, y - r, r * 2, r * 2); mgraphics.fill(); }
function ring(x, y, r, w) {
    mgraphics.set_line_width(w);
    mgraphics.ellipse(x - r, y - r, r * 2, r * 2);
    mgraphics.stroke();
}

function reel(x, y, r, a) {
    grey(0.02, 0.5); disc(x, y + 1.5, r);           // shadow
    grey(0.62); disc(x, y, r);                      // aluminium flange
    color([0.20, 0.13, 0.09]); disc(x, y, r - 4);   // tape pack
    grey(1, 0.05); ring(x, y, r - 9, 1); ring(x, y, r - 14, 1);
    // three-window hub plate
    grey(0.72); disc(x, y, r * 0.60);
    grey(0.10);
    for (var i = 0; i < 3; i++) {
        var s = a + i * Math.PI * 2 / 3;
        mgraphics.arc(x, y, r * 0.52, s - 0.55, s + 0.55);
        mgraphics.arc_negative(x, y, r * 0.22, s + 0.55, s - 0.55);
        mgraphics.close_path();
        mgraphics.fill();
    }
    grey(0.88); disc(x, y, r * 0.14);
    grey(0.15);
    for (var k = 0; k < 3; k++) {
        var t = a + Math.PI / 3 + k * Math.PI * 2 / 3;
        disc(x + Math.cos(t) * r * 0.085, y + Math.sin(t) * r * 0.085, 1.1);
    }
}

// point where a tape leaving (px,py) touches the outside of a reel; side -1 = left, 1 = right
function tangent(cx, cy, r, px, py, side) {
    var base = Math.atan2(py - cy, px - cx), off = Math.acos(r / Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy)));
    var t = base + (side < 0 ? off : -off);
    return [cx + Math.cos(t) * r, cy + Math.sin(t) * r];
}

function centred(text, x, y) {
    var m = mgraphics.text_measure(text);
    mgraphics.move_to(x - m[0] / 2, y);
    mgraphics.show_text(text);
}

function paint() {
    var w = mgraphics.size[0], h = mgraphics.size[1];
    var R = Math.min(w * 0.22, h * 0.27);
    var lx = w * 0.26, rx = w * 0.74, ry = R + 8;
    var gy = h * 0.74, gl = w * 0.17, gr = w * 0.83;

    grey(0.09); mgraphics.rectangle_rounded(0, 0, w, h, 8, 8); mgraphics.fill();
    grey(1, 0.06); mgraphics.set_line_width(1);
    mgraphics.rectangle_rounded(0.5, 0.5, w - 1, h - 1, 8, 8); mgraphics.stroke();

    reel(lx, ry, R, angle);
    reel(rx, ry, R, angle + 0.9);

    // tape path: reel -> guide -> heads -> guide -> reel
    var a = tangent(lx, ry, R - 4, gl - 4, gy, -1), b = tangent(rx, ry, R - 4, gr + 4, gy, 1);
    color([0.36, 0.23, 0.15]); mgraphics.set_line_width(1.6);
    mgraphics.move_to(a[0], a[1]);
    mgraphics.line_to(gl - 4, gy);
    mgraphics.line_to(gl, gy + 4);
    mgraphics.line_to(gr, gy + 4);
    mgraphics.line_to(gr + 4, gy);
    mgraphics.line_to(b[0], b[1]);
    mgraphics.stroke();

    grey(0.55); disc(gl, gy, 4); disc(gr, gy, 4);
    grey(0.2); disc(gl, gy, 1.5); disc(gr, gy, 1.5);

    // head block and play lamp
    grey(0.20); mgraphics.rectangle_rounded(w * 0.38, gy - 8, w * 0.24, 12, 3, 3); mgraphics.fill();
    grey(0.60);
    mgraphics.rectangle(w * 0.43, gy - 1, 6, 6); mgraphics.fill();
    mgraphics.rectangle(w * 0.53, gy - 1, 6, 6); mgraphics.fill();
    if (playing) { color(AMBER, 0.25); disc(w * 0.5, gy - 3, 5); color(AMBER); }
    else grey(0.38);
    disc(w * 0.5, gy - 3, 2);

    // readout
    mgraphics.select_font_face("Arial");
    mgraphics.set_font_size(12);
    color(AMBER);
    centred((semitones > 0 ? "+" : "") + semitones + " st", w * 0.30, h - 10);
    grey(0.6);
    centred("\u00d7" + ratio().toFixed(3), w * 0.70, h - 10);
}
