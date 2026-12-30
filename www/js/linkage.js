/* Xuan CAD linkage check (Physics tab): a wheel, rod and rocker that cannot go round are found when Play is pressed, and can be mended.
   1. A rocker whose pivot is a disc that nothing holds: the disc is made Static.
   2. A rod pinned so far from the middle of the wheel that the rocker can't follow: its pin moves in (a quarter turn from the other crank pin,
      the way the valve rod of a steam engine is set). */
(function (A, E, G) {
    'use strict';
    var P = A.physics, X = A.linkage = { asking: false }, asked = {}, dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
    function read() { // the drawing as bodies and pins. null = the background or a part that stands still
        var key = function (id) { var e = id != null && A.byId(id); if (!e || P.kind(e) !== 'dynamic') return null; var g = e.group && A.group(e.group); return g ? 'g' + (A.arrays ? A.arrays.bodyKey(e, g) : g.id) : 'e' + e.id; };
        var js = A.doc.ents.filter(function (e) { return e.type === 'joint' && e.p; }).map(function (j) { return { j: j, a: key(j.a), b: key(j.b), pin: j.kind === 'hinge' || j.kind === 'motor' }; });
        return { js: js, key: key, of: function (k) { return js.filter(function (l) { return l.a === k || l.b === k; }); }, other: function (l, k) { return l.a === k ? l.b : l.a; }, ents: function (k) { return A.doc.ents.filter(function (e) { return e.type !== 'joint' && key(e.id) === k; }); } };
    }
    var turns = function (e, L, a, d) { return Math.abs(L - a) < d - e - 1e-6 && d + e < L + a - 1e-6; }; // can a crank e go all the way round, with rod L, rocker a and centres d apart
    X.check = function () {
        var m = read(), out = [], held = {};
        m.js.forEach(function (l) { // 1. pivots that float
            if (!l.pin || !l.a || !l.b) return; [[l.a, l.b], [l.b, l.a]].forEach(function (p) {
                var rock = p[0], disc = p[1], es = m.ents(disc); if (m.of(disc).length !== 1 || es.length !== 1 || es[0].type !== 'circle' || dist(es[0].c, l.j.p) > es[0].r * 0.2) return;
                var rest = m.of(rock).filter(function (o) { return o !== l; }); if (rest.length < 2 || rest.some(function (o) { return !o.pin || !m.other(o, rock); })) return;
                var seen = {}, todo = rest.map(function (o) { return m.other(o, rock); }), fast = 0; seen[rock] = seen[disc] = 1; // both ends must lead to something that is held, or it is a cart on wheels
                rest.forEach(function (o) { var s2 = {}, t2 = [m.other(o, rock)], ok = false; s2[rock] = 1; while (t2.length) { var k = t2.pop(); if (s2[k]) continue; s2[k] = 1; m.of(k).forEach(function (q) { var n = m.other(q, k); if (!n) ok = true; else t2.push(n); }); } if (ok) fast++; });
                if (fast === rest.length) { held[rock] = l.j.p; out.push({ kind: 'pivot', disc: es[0] }); }
            });
        });
        m.js.forEach(function (l) { // 2. wheel - rod - rocker
            if (!l.pin || !l.a || !l.b) return; [[l.a, l.b], [l.b, l.a]].forEach(function (p) {
                var wheel = p[0], rod = p[1], ax = m.of(wheel).filter(function (o) { return o.pin && !m.other(o, wheel); })[0]; if (!ax) return;
                var far = m.of(rod).filter(function (o) { return o !== l; }); if (far.length !== 1 || !far[0].pin) return; var rock = m.other(far[0], rod); if (!rock || rock === wheel) return;
                var piv = held[rock] || (m.of(rock).filter(function (o) { return o.pin && !m.other(o, rock); })[0] || { j: {} }).j.p; if (!piv || m.of(rock).some(function (o) { return !o.pin && !m.other(o, rock); })) return;
                var C = ax.j.p, p0 = l.j.p, Q = far[0].j.p, e = dist(C, p0), arm = dist(Q, piv), d = dist(C, piv); if (e < 1e-6 || arm < 1e-6 || turns(e, dist(p0, Q), arm, d) || turns(arm, dist(p0, Q), e, d)) return;
                var round = function (k) { return m.ents(k).some(function (o) { return o.type === 'circle' && dist(o.c, k === wheel ? C : piv) < o.r * 0.2; }); }; if (!round(wheel) || round(rock)) return; // the wheel is the round one
                var line = m.ents(rod), pin2 = m.of(wheel).filter(function (o) { return o !== l && o !== ax && o.pin && m.other(o, wheel); })[0], one = { kind: 'crank', joint: l.j };
                var end = line.length === 1 && line[0].type === 'line' ? (dist(line[0].a, p0) < dist(line[0].b, p0) ? 'a' : 'b') : null;
                if (end && dist(line[0][end], p0) < Math.max(5, e * 0.05)) {
                    var u = pin2 ? { x: pin2.j.p.x - C.x, y: pin2.j.p.y - C.y } : { x: p0.x - C.x, y: p0.y - C.y }, n = Math.hypot(u.x, u.y) || 1; u = pin2 ? { x: -u.y / n, y: u.x / n } : { x: u.x / n, y: u.y / n };
                    for (var r = Math.min(e, arm * 0.4), i = 0; i < 12 && !one.to; i++, r *= 0.8) { var t = [1, -1].map(function (s) { return { x: C.x + u.x * r * s, y: C.y + u.y * r * s }; }).filter(function (q, z) { return pin2 || !z; }).sort(function (a, b) { return dist(a, Q) - dist(b, Q); }); one.to = t.filter(function (q) { return turns(r, dist(q, Q), arm, d); })[0]; }
                    if (one.to) { one.line = line[0]; one.end = end; one.was = p0; one.r = dist(one.to, C); }
                }
                out.push(one);
            });
        });
        return out;
    };
    X.mend = function (list) {
        A.snapshot(); list.forEach(function (f) {
            if (f.kind === 'pivot') { var d = A.byId(f.disc.id); d.phys = Object.assign({}, d.phys, { body: 'static' }); }
            else if (f.to) { var l = A.byId(f.line.id), j = A.byId(f.joint.id); l[f.end] = { x: f.to.x, y: f.to.y }; j.p = { x: f.to.x, y: f.to.y }; }
        }); A.changed();
    };
    // A piston on a slider that a crank moves is led by the slider and stopped by the crank. When nothing stands in its way over the whole stroke,
    // it does not have to touch the cylinder too: its corners would catch on the edges of the steam ports.
    X.guided = function () {
        var m = read(), out = [];
        m.js.forEach(function (s) {
            if (s.j.kind !== 'slider' || !s.j.p2 || (s.a && s.b)) return; var me = s.a || s.b; if (!me) return; var ux = s.j.p2.x - s.j.p.x, uy = s.j.p2.y - s.j.p.y, n = Math.hypot(ux, uy); if (n < 1e-6) return; ux /= n; uy /= n;
            m.of(me).forEach(function (l) {
                var rod = l.pin && m.other(l, me); if (!rod) return; m.of(rod).forEach(function (c) {
                    var wheel = c !== l && c.pin && m.other(c, rod), ax = wheel && m.of(wheel).filter(function (o) { return o.pin && !m.other(o, wheel); })[0]; if (!ax) return;
                    var C = ax.j.p, W1 = l.j.p, e = dist(C, c.j.p), L = dist(c.j.p, W1), al = (W1.x - C.x) * ux + (W1.y - C.y) * uy, off = Math.abs(-(W1.x - C.x) * uy + (W1.y - C.y) * ux), sg = al < 0 ? -1 : 1; if (L < e + off) return;
                    var hi = Math.sqrt((L + e) * (L + e) - off * off) * sg - al, lo = Math.sqrt((L - e) * (L - e) - off * off) * sg - al, es = m.ents(me), core = es.filter(function (o) { return !(o.type === 'line' && (dist(o.a, W1) < 1 || dist(o.b, W1) < 1)); }); if (!core.length) return;
                    var box = [1e18, -1e18, 1e18, -1e18], uv = function (p) { return [p.x * ux + p.y * uy, -p.x * uy + p.y * ux]; }; core.forEach(function (o) { (E.loop(o) || E.samples(o) || []).forEach(function (p) { var q = uv(p); box = [Math.min(box[0], q[0]), Math.max(box[1], q[0]), Math.min(box[2], q[1]), Math.max(box[3], q[1])]; }); });
                    var h = (box[3] - box[2]) * 0.1, b = [box[0] + Math.min(lo, hi) + 1, box[1] + Math.max(lo, hi) - 1, box[2] + h, box[3] - h]; if (!(h > 0)) return;
                    var hit = A.doc.ents.some(function (o) { if (o.type === 'joint' || P.kind(o) !== 'static') return false; var pts = E.loop(o), shut = !!pts; pts = pts || E.samples(o) || []; for (var i = shut ? 0 : 1; i < pts.length; i++) if (cuts(uv(pts[(i || pts.length) - 1]), uv(pts[i]), b)) return true; return false; });
                    if (!hit) out.push(es[0]);
                });
            });
        }); return out;
    };
    function cuts(p, q, b) { // does the stretch p-q go through the box
        var t0 = 0, t1 = 1, d = [q[0] - p[0], q[1] - p[1]]; for (var k = 0; k < 2; k++) { var lo = b[k * 2], hi = b[k * 2 + 1]; if (Math.abs(d[k]) < 1e-9) { if (p[k] < lo || p[k] > hi) return false; continue; } var a = (lo - p[k]) / d[k], c = (hi - p[k]) / d[k]; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); } return t0 < t1;
    }
    A.on('sim', function () { if (P.active && P.time === 0) X.guided().forEach(function (e) { var b = P.bodyOf(e); if (b) b._guided = true; }); });
    A.on('sim', function () {
        if (!P.active || P.time > 0 || X.asking || asked[A.doc.uid]) return; var list = X.check(); if (!list.length) return;
        var can = list.filter(function (f) { return f.kind === 'pivot' || f.to; }), say = [], len = function (v) { return E.len(v, A.units.feet() ? 2 : 0) + (A.units.feet() ? '' : ' ' + A.units.unit()); };
        if (list.some(function (f) { return f.kind === 'pivot'; })) say.push('The rocker arm turns on a circle that nothing holds, so the arm flies off. I can make that circle Static.');
        list.forEach(function (f) { if (f.kind === 'crank') say.push(f.to ? 'The rod to the rocker arm is pinned too far from the middle of the wheel, so the arm can\u2019t follow it. I can move that pin to ' + len(f.r) + ' from the middle.' : 'A rod is pinned too far from the middle of the wheel for the rocker arm to follow. Move that pin closer to the middle.'); });
        X.asking = true; asked[A.doc.uid] = true;
        setTimeout(function () {
            A.ui.choiceDialog('This wheel can\u2019t go round', say.join(' ') + (can.length ? ' Undo puts it back.' : ''), [{ label: can.length ? 'Play it like this' : 'OK', value: false }].concat(can.length ? [{ label: 'Fix and restart', value: true, primary: true }] : [])).then(function (yes) {
                X.asking = false; if (!yes) return; var PS = A.particleSim, was = PS && PS.active, lit = A.fuel && A.fuel.armed && A.fuel.armed(); if (was) PS.stop(); if (P.active) P.stop();
                X.mend(can); A.toast('Fixed. Now the wheel can go all the way round'); setTimeout(function () { A.run(lit ? 'FUELMATCH' : was ? 'PARTSIM' : 'PLAY'); }, 60);
            });
        }, 0);
    });
    var told = 0; if (A.particleSim) A.particleSim.onChest = function (how) { // the steam chest of an engine with steam on both sides
        if (!how || X.asking || Date.now() - told < 20000) return; told = Date.now();
        setTimeout(function () { A.toast(how === 'shut' ? 'No steam can reach the piston: the steam chest is closed. Draw a pipe from the boiler to it and leave the wall open there' : 'The steam gets out: the pipe between the boiler and the steam chest is open to the air', 'warn'); }, 300);
    };
})(window.EdgeCAD, window.E, window.G);
