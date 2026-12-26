/* Xuan CAD electricity, part 3: parts and wires in the drawing, the Electricity section of the Physics tab, and running it with Play.
   A part is one object: { type: 'elec', kind, p, s (size, 1 = real size), rot, flip, params }.
   A wire is { type: 'elec', kind: 'wire', pts, params: { material, area } }. Things that touch end to end are connected. */
(function (A, E) {
    'use strict';
    var M = A.elecModels, S = window.ElecSolver, P = A.physics, L = A.elec = {}, TAU = Math.PI * 2;
    var isPart = function (e) { return e.type === 'elec' && e.kind !== 'wire' && !!M[e.kind]; }, isWire = function (e) { return e.type === 'elec' && e.kind === 'wire'; };
    L.any = function () { return A.doc.ents.some(function (e) { return e.type === 'elec' && A.visible(e); }); };
    L.name = function (e) { return isWire(e) ? 'Wire' : M[e.kind] ? M[e.kind].name : 'Electrical part'; };
    L.params = function (e) { return Object.assign({}, isWire(e) ? { material: 'copper', area: 2.5 } : M[e.kind].params, e.params || {}); };
    if (A.settings.elecRead == null) A.settings.elecRead = true;

    // ---------- shape: from the model's own millimetres to the drawing ----------
    var mapper = function (e) { var c = Math.cos(e.rot || 0) * e.s, s = Math.sin(e.rot || 0) * e.s, f = e.flip ? -1 : 1; return function (x, y) { y *= f; return { x: e.p.x + x * c - y * s, y: e.p.y + x * s + y * c }; }; };
    L.terminals = function (e) {
        if (isWire(e)) return [e.pts[0], e.pts[e.pts.length - 1]];
        var m = M[e.kind], w = mapper(e); if (!m.a) return []; if (m.pins) return m.pins.map(function (q) { return w(q[0], q[1]); }); return [w(m.a[0], m.a[1]), w(m.b[0], m.b[1])];
    };
    L.corners = function (e) { var m = M[e.kind], w = mapper(e), x = m.w / 2, y = m.h / 2; return [w(-x, -y), w(x, -y), w(x, y), w(-x, y)]; };
    L.map = mapper;
    // the solid outline of a part that takes part in the physics (magnets, metal, coils with a core)
    E.elecLoop = function (e) {
        var m = M[e.kind]; if (isWire(e) || !m || !m.solid) return null;
        if (m.solid !== 'round') return L.corners(e);
        var o = [], w = mapper(e); for (var i = 0; i < 28; i++) o.push(w(Math.cos(TAU * i / 28) * m.w / 2, Math.sin(TAU * i / 28) * m.w / 2));
        return e.flip ? o.reverse() : o;
    };
    var last = function (a) { return typeof a[a.length - 1] === 'string' ? a[a.length - 1] : ''; };
    E.elecPrims = function (e) {
        var out = [], poly = function (pts, closed) { for (var i = 1; i < pts.length; i++) out.push(G.segPrim(pts[i - 1], pts[i])); if (closed) out.push(G.segPrim(pts[pts.length - 1], pts[0])); };
        if (isWire(e)) { poly(e.pts); return out; }
        if (!M[e.kind]) return out;
        var w = mapper(e), list = function (l) { var o = []; for (var i = 0; i < l.length; i += 2) o.push(w(l[i], l[i + 1])); return o; };
        M[e.kind].art.forEach(function (a) {
            if (a[0] === 'c') { var c = w(a[1], a[2]); out.push(G.arcPrim(c.x, c.y, a[3] * e.s, 0, TAU, true)); }
            else if (a[0] === 'r') poly([w(a[1], a[2]), w(a[1] + a[3], a[2]), w(a[1] + a[3], a[2] + a[4]), w(a[1], a[2] + a[4])], true);
            else poly(list(a[1]), a[0] === 'p');
        });
        return out;
    };
    E.elecSnaps = function (e) { var t = L.terminals(e).map(function (p) { return { p: p, k: 'end' }; }); if (isWire(e)) e.pts.slice(1, -1).forEach(function (p) { t.push({ p: p, k: 'end' }); }); else t.push({ p: { x: e.p.x, y: e.p.y }, k: 'cen' }); return t; };
    E.elecHit = function (e, q) { if (!isWire(e)) { if (G.pointInPoly(q, L.corners(e))) return 0; } var d = Infinity; E.elecPrims(e).forEach(function (p) { d = Math.min(d, G.distPrim(q, p)); }); return d; };
    L.length = function (e) { return G.polyLength(e.pts, false) / 1000; }; // m
    L.panelArea = function (e) { var p = L.params(e); return p.area > 0 ? p.area : 1.7 * e.s * e.s; };

    // ---------- what is connected to what ----------
    // Ends that touch are one node. A wire that others touch along the way is cut there, so each piece has its own current.
    L.network = function (ents) {
        ents = ents || A.doc.ents;
        var pts = [], up = [], wires = [], find = function (i) { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
        ents.forEach(function (e) {
            if (e.type !== 'elec' || !A.visible(e)) return;
            var part = isPart(e), tol = part ? M[e.kind].w * e.s * 0.02 : Math.max(0.05, L.length(e) * 0.3), t = L.terminals(e);
            if (!part && !(L.length(e) > 0)) return;
            t.forEach(function (p, k) { pts.push({ p: p, e: e, k: k, tol: tol, n: 0 }); up.push(up.length); });
            if (!part) wires.push(e);
        });
        var i, j;
        for (i = 0; i < pts.length; i++) for (j = i + 1; j < pts.length; j++) {
            if (pts[i].e === pts[j].e && isPart(pts[i].e)) continue;
            if (G.dist(pts[i].p, pts[j].p) <= Math.max(pts[i].tol, pts[j].tol)) { up[find(i)] = find(j); if (pts[i].e !== pts[j].e) { pts[i].n++; pts[j].n++; } }
        }
        var gnd = -1; pts.forEach(function (q, k) { if (q.e.kind === 'ground' && isPart(q.e)) { if (gnd < 0) gnd = k; else up[find(k)] = find(gnd); } }); // all ground marks are one node
        var pieces = [];
        wires.forEach(function (e) {
            var hits = [], at = 0, whole = G.polyLength(e.pts, false);
            for (var s = 1; s < e.pts.length; s++) {
                var a = e.pts[s - 1], b = e.pts[s], len = G.dist(a, b);
                pts.forEach(function (q, n) {
                    var t = Math.max(0, Math.min(1, G.projT(q.p, a, b)));
                    if (G.dist(q.p, G.lerp(a, b, t)) > q.tol) return;
                    if (q.e === e) { if (q.k === 0 ? s !== 1 : s !== e.pts.length - 1) return; hits.push({ at: q.k ? whole : 0, n: n }); return; }
                    hits.push({ at: at + len * t, n: n }); q.n++;
                });
                at += len;
            }
            hits.sort(function (x, y) { return x.at - y.at; });
            for (var h = 1; h < hits.length; h++) {
                if (hits[h].at - hits[h - 1].at < Math.max(0.02, whole * 1e-4)) up[find(hits[h].n)] = find(hits[h - 1].n);
                else pieces.push({ e: e, a: hits[h - 1].n, b: hits[h].n, from: hits[h - 1].at, to: hits[h].at });
            }
        });
        var ids = {}, count = 0, node = function (n) { var r = find(n); if (ids[r] == null) ids[r] = count++; return ids[r]; };
        var parts = [];
        for (i = 0; i < pts.length; i++) if (isPart(pts[i].e) && pts[i].k === 0 && M[pts[i].e.kind].a) { var pl = M[pts[i].e.kind].pins, np = pl ? pl.length : 2, nn = []; for (j = 0; j < np; j++) nn.push(node(i + j)); parts.push({ e: pts[i].e, a: nn[0], b: nn[1] != null ? nn[1] : nn[0], n: nn }); }
        pieces.forEach(function (q) { q.a = node(q.a); q.b = node(q.b); });
        var bare = pts.filter(function (q) { return !q.n; }).map(function (q) { return { p: q.p, node: node(pts.indexOf(q)), e: q.e, k: q.k }; });
        return { parts: parts, pieces: pieces.filter(function (q) { return q.a !== q.b; }), nodes: count, bare: bare };
    };

    // ---------- keep wires on a part when it is moved ----------
    var before = new WeakMap(), where = function (d) { var o = {}; d.ents.forEach(function (e) { if (isPart(e)) o[e.id] = L.terminals(e); }); return o; };
    var changed = A.changed, net = null;
    A.changed = function () {
        var d = A.doc, old = before.get(d); net = null;
        if (old && d.ents.some(isWire)) {
            var moved = []; d.ents.forEach(function (e) { if (isPart(e) && old[e.id]) L.terminals(e).forEach(function (t, k) { if (G.dist(t, old[e.id][k]) > 1e-6) moved.push({ from: old[e.id][k], to: t, tol: Math.max(0.001, M[e.kind].w * e.s * 0.02) }); }); });
            if (moved.length) d.ents.forEach(function (w) {
                if (!isWire(w)) return;
                [0, w.pts.length - 1].forEach(function (i) { var m = moved.filter(function (x) { return G.dist(w.pts[i], x.from) <= x.tol; })[0]; if (m) w.pts[i] = { x: m.to.x, y: m.to.y }; });
            });
        }
        before.set(d, where(d)); if (P.active && sim) A.selected().forEach(function (e) { if (e.type === 'elec') live(e); });
        return changed.apply(this, arguments);
    };
    A.on('doc', function () { net = null; A.hover = null; if (A.doc) before.set(A.doc, where(A.doc)); });

    // ---------- running ----------
    var sim = null, rt = {}, wireEnds = {}, biggest = 0, told = {}, nextTell = 0;
    L.start = function () {
        var d = A.doc, n = L.network(), W = P.world(d), upm = W.upm || 100, list = [];
        sim = null; rt = {}; wireEnds = {}; biggest = 0; told = {}; nextTell = 0; L.burned = {};
        if (!n.parts.length && !n.pieces.length) return;
        n.parts.forEach(function (q) {
            var m = M[q.e.kind], o = { kind: q.e.kind, a: q.a, b: q.b, n: q.n, p: L.params(q.e), e: q.e };
            if (o.kind === 'switch') o.closed = !!o.p.closed; if (o.kind === 'breaker') o.closed = true;
            if (o.kind === 'solar') o.panel = L.panelArea(q.e);
            if (m.shaft) { var b = shaftBody(q.e); if (b) o.shaft = { body: b, w: b.getAngularVelocity(), J: Math.max(1e-6, b.getInertia()) }; }
            if (o.kind === 'generator' && o.shaft == null) o.own = true;
            list.push(o); rt[q.e.id] = [o];
        });
        n.pieces.forEach(function (q) {
            var pr = L.params(q.e), o = { kind: 'wire', a: q.a, b: q.b, p: pr, len: (q.to - q.from) / 1000, area: pr.area * 1e-6, e: q.e, from: q.from, to: q.to };
            list.push(o); (rt[q.e.id] = rt[q.e.id] || []).push(o);
        });
        var gaps = [];
        for (var i = 0; i < n.bare.length && gaps.length < 80; i++) for (var j = i + 1; j < n.bare.length; j++) {
            var g = G.dist(n.bare[i].p, n.bare[j].p) / 1000;
            if (g < 0.2 && n.bare[i].node !== n.bare[j].node && !(n.bare[i].e === n.bare[j].e)) gaps.push({ a: n.bare[i].node, b: n.bare[j].node, d: Math.max(1e-5, g), p: n.bare[i].p, q: n.bare[j].p });
        }
        // wire ends that sit on a part follow it if the part moves with a group
        var ends = where(d);
        d.ents.forEach(function (w) {
            if (!isWire(w)) return;
            wireEnds[w.id] = [0, w.pts.length - 1].map(function (i) { for (var id in ends) for (var k = 0; k < ends[id].length; k++) { var e = A.byId(+id); if (G.dist(ends[id][k], w.pts[i]) <= M[e.kind].w * e.s * 0.02) return { id: +id, k: k }; } return null; });
        });
        sim = S.create(list, n.nodes, gaps, { air: (W.air != null ? +W.air : 20) + 273.15, sun: W.sun != null ? +W.sun : 1000 });
    };
    L.stop = function () { sim = null; rt = {}; grab = null; hush(); };
    L.burned = {}; var grab = null;
    function shaftBody(e) { // the turning object under the middle of a generator or motor
        var o = P.bodiesAt(e.p).filter(function (x) { return x !== e && !(x.group && x.group === e.group) && P.kind(x) === 'dynamic'; })[0], b = o && P.bodyOf(o);
        return b && b.isDynamic() ? b : null;
    }
    L.shaftName = function (e) { var o = P.bodiesAt(e.p).filter(function (x) { return P.kind(x) === 'dynamic'; })[0]; return o ? P.describe(o.id) : null; };
    P.beforeStep.push(function (h) {
        if (!sim) return;
        sim.parts.forEach(function (q) { if (q.shaft) q.shaft.w = q.shaft.body.getAngularVelocity(); });
        touchHeat(h); sim.step(h); sounds();
        sim.parts.forEach(function (q) { if (q.shaft && q.shaft.torque) q.shaft.body.applyTorque(q.shaft.torque, true); if (q.kind === 'motor' || q.kind === 'generator') { var w = Math.max(-9, Math.min(9, q.s.w / (q.shaft ? q.p.gear : 1))); q.s.spin += w * h; } });
        var top = 0; sim.parts.forEach(function (q) { if (q.kind === 'wire') top = Math.max(top, Math.sqrt(q.s.ii)); });
        biggest = top;
        sim.parts.forEach(function (q) { // arrows: the more current, the faster
            if (q.kind !== 'wire' || !top) return;
            var r = Math.sqrt(q.s.ii), ac = sim.read(q).ac;
            q.flow = ac ? 5 * Math.sin(sim.time * TAU * 1.2) * (r / top) : (q.flow || 0) + 90 * h * q.s.ia / top; q.ac = ac;
        });
        while (sim.events.length) {
            var ev = sim.events.shift(), key = ev.part.e.id, text = L.name(ev.part.e) + ' ' + ev.why; if (!ev.soft) L.burned[key] = text;
            if (!told[key] || ev.soft) { if (sim.time >= nextTell) { A.toast(text, 'warn'); nextTell = sim.time + 1.2; } A.log(text, 'warn'); } told[key] = 1;
            if (A.doc.sel.indexOf(key) >= 0) setTimeout(function () { A.ui.renderProps(); }, 0);
        }
    });
    // tap a switch while it runs; tap anything else electrical to keep its numbers on screen
    var down = P.pointerDown, pinned = {};
    P.pointerDown = function (w) {
        if (P.active && sim) {
            var tol = (A.mouse.touch ? 14 : 6) / A.doc.view.scale, hit = null, bd = tol;
            A.doc.ents.forEach(function (e) { if (!rt[e.id]) return; var d = E.elecHit(P.shown(e), w); if (d < bd || (d === 0 && isPart(e))) { bd = d; hit = e; } });
            if (hit) {
                var q = rt[hit.id][0]; if (q.shaft && down(w)) return true; // hold a turning machine
                if (isPart(hit)) A.setSel([hit]); // its settings show in Properties
                if (q.kind === 'switch') { q.closed = !q.closed; q.s.apart = 0; }
                else if (q.kind === 'breaker') { q.closed = !q.closed; q.s.trip = 0; q.s.tripped = false; A.toast(q.closed ? 'Circuit breaker switched on' : 'Circuit breaker switched off'); }
                else if (q.kind === 'pot') grab = { e: hit, x: w.x, y: w.y, from: L.params(hit).wiper };
                else pinned[hit.id] = !pinned[hit.id];
                A.redraw(); return true;
            }
            if (A.doc.sel.length) A.clearSel();
        }
        return down(w);
    };
    var move = P.pointerMove, up2 = P.pointerUp; // turning the knob of a dimmer
    P.pointerMove = function (w) {
        if (!grab) return move(w); var e = grab.e, along = (w.x - grab.x) * Math.cos(e.rot || 0) + (w.y - grab.y) * Math.sin(e.rot || 0), v = Math.max(0, Math.min(100, Math.round(grab.from + along / (M.pot.w * e.s) * 100)));
        e.params = Object.assign(L.params(e), { wiper: v }); live(e); A.doc.dirty = true; A.redraw();
    };
    P.pointerUp = function () { if (grab) { grab = null; A.ui.renderProps(); return; } up2(); };
    // new settings reach the running part right away
    function live(e) { if (sim && rt[e.id]) rt[e.id].forEach(function (q) { sim.retune(q, L.params(e)); if (q.kind === 'wire') q.area = q.p.area * 1e-6; if (q.kind === 'solar') q.panel = L.panelArea(e); }); }
    L.repair = function (e) { delete L.burned[e.id]; delete told[e.id]; if (sim && rt[e.id]) rt[e.id].forEach(function (q) { if (q.s.failed || q.kind === 'breaker') sim.repair(q); }); A.redraw(); };
    // heat goes over to parts that are touched
    function touchHeat(h) {
        var cold = sim.env.air; sim.parts.forEach(function (q) {
            if (q.kind !== 'teg') return; var me = P.shown(q.e), t = q.p.hot + 273.15; if (Math.abs(q.p.hot - (cold - 273.15)) < 0.5) t = cold;
            sim.parts.forEach(function (o) { if (o === q || o.kind === 'wire' || !o.s || o.s.T < cold + 3 || !M[o.kind]) return; if (E.crosses(P.shown(o.e), grow(E.bbox(me), 0.3))) t = Math.max(t, Math.min(o.s.T, 1300)); });
            q.hot = (q.hot || cold) + (t - (q.hot || cold)) * (1 - Math.exp(-h / 2)); q.s.T = q.hot; q.s.max = Infinity;
        });
    }
    function grow(b, k) { var x = (b.x2 - b.x1) * k, y = (b.y2 - b.y1) * k; return { x1: b.x1 - x, y1: b.y1 - y, x2: b.x2 + x, y2: b.y2 + y }; }
    // speakers make a real tone
    var audio = null, voices = {};
    function hush() { Object.keys(voices).forEach(function (k) { try { voices[k].g.gain.setTargetAtTime(0, audio.currentTime, 0.02); voices[k].o.stop(audio.currentTime + 0.15); } catch (err) { /* already quiet */ } }); voices = {}; }
    function sounds() {
        sim.parts.forEach(function (q) {
            if (q.kind !== 'speaker') return; var s = q.s, hz = s.hz, on = !s.failed && q.p.sound !== 'off' && hz > 19 && s.pp > 1e-4, v = voices[q.e.id]; q.loud = s.failed || hz < 1 ? 0 : Math.min(1, Math.sqrt(s.pp / q.p.watts));
            if (!on && !v) return;
            try {
                if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume();
                if (!v) { v = voices[q.e.id] = { o: audio.createOscillator(), g: audio.createGain() }; v.g.gain.value = 0; v.o.connect(v.g); v.g.connect(audio.destination); v.o.start(); }
                if (hz > 19) v.o.frequency.setTargetAtTime(hz, audio.currentTime, 0.03); v.g.gain.setTargetAtTime(on ? 0.16 * q.loud : 0, audio.currentTime, 0.04);
            } catch (err) { /* no sound on this device */ }
        });
    }
    A.on('sim', function () { if (P.paused) hush(); });
    A.on('sim', function () { if (!P.active) { pinned = {}; } document.querySelectorAll('[data-cmd=ELECREAD]').forEach(function (b) { b.classList.toggle('On', !!A.settings.elecRead); }); document.querySelectorAll('[data-cmd=ELECHEAT]').forEach(function (b) { b.classList.toggle('On', !!A.settings.elecHeat); }); });

    // ---------- drawing ----------
    var mix = function (a, b, t) { return a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }); }, rgb = function (c, al) { return 'rgba(' + c.join(',') + ',' + (al == null ? 1 : al) + ')'; };
    var HEAT = [[293, [59, 130, 246]], [330, [46, 200, 130]], [380, [250, 204, 21]], [450, [249, 115, 22]], [700, [239, 68, 68]], [1500, [255, 235, 200]]];
    function heatColor(T) { for (var i = 1; i < HEAT.length; i++) if (T <= HEAT[i][0]) return mix(HEAT[i - 1][1], HEAT[i][1], Math.max(0, (T - HEAT[i - 1][0]) / (HEAT[i][0] - HEAT[i - 1][0]))); return HEAT[HEAT.length - 1][1]; }
    var glowing = function (T) { return Math.max(0, Math.min(1, (T - 700) / 700)); }; // metal starts to glow at about 700 K
    function halo(c, x, y, r, col, al) { var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgb(col, al)); g.addColorStop(1, rgb(col, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    function rgbOf(hex) { var n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

    L.draw = function (c, e, col, o) {
        var run = P.active && rt[e.id], v = A.doc.view, heat = run && A.settings.elecHeat;
        c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
        if (o.color) { // selected, or under the pointer
            c.beginPath(); A.pathPrims(c, isWire(e) ? E.elecPrims(e) : outline(e)); c.stroke(); c.restore();
            return;
        }
        c.setLineDash([]);
        if (isWire(e)) drawWire(c, e, run, heat, col);
        else if (M[e.kind]) drawPart(c, e, run && run[0], heat, col, v);
        c.restore();
    };
    function glowOf(q) { var s = q && q.s; return !s || s.failed ? 0 : q.kind === 'bulb' ? Math.min(1.3, Math.pow(s.T / 2800, 4)) : q.kind === 'led' ? Math.min(1.3, Math.sqrt(s.ii) / q.p.amps) : 0; }
    // the light goes on the paper before anything is drawn, so it never covers another part
    var drawGround = P.drawGround;
    P.drawGround = function (c) {
        drawGround.apply(this, arguments);
        if (sim) A.doc.ents.forEach(function (e) {
            var q = rt[e.id] && rt[e.id][0], glow = glowOf(q); if (glow <= 0.02 || !A.visible(e)) return;
            var x = P.shown(e), big = Math.max(M[e.kind].w, M[e.kind].h) * x.s * A.doc.view.scale, g = A.w2s(mapper(x)(0, e.kind === 'led' ? 8 : 22));
            halo(c, g.x, g.y, Math.max(14, big * (0.6 + 0.9 * glow)), e.kind === 'led' ? rgbOf(q.p.color) : [255, 214, 120], Math.min(0.75, glow * 0.7));
        });
    };
    function hotOf(s) { return s ? Math.max(0, Math.min(1, (s.T - 600) / 500)) : 0; }
    function outline(e) { var k = L.corners(e); return k.map(function (p, i) { return G.segPrim(p, k[(i + 1) % 4]); }); }
    function drawPart(c, e, q, heat, col, v) {
        var m = M[e.kind], w = mapper(e), px = e.s * v.scale, s = q && q.s, big = Math.max(m.w, m.h) * px;
        var sc = function (x, y) { return A.w2s(w(x, y)); }, lw = Math.max(0.6, Math.min(1.6, big / 90));
        var glow = glowOf(q);
        if (heat) { var h0 = A.w2s(e.p); halo(c, h0.x, h0.y, big * 0.75, heatColor(e.kind === 'bulb' ? Math.min(s.T, 600) : s.T), 0.6); }
        var open = e.kind === 'switch' && !(q ? q.closed : L.params(e).closed), lever = -0.5;
        m.art.forEach(function (a) {
            var f = last(a), spin = f === 'spin' && s ? s.spin : 0, cs = Math.cos(spin), sn = Math.sin(spin);
            var at = function (x, y) {
                if (spin) { var X = x * cs - y * sn; y = x * sn + y * cs; x = X; }
                if (f === 'needle') { var na = (A.mag ? A.mag.needle(e) : 0) * (e.flip ? -1 : 1), nx = x * Math.cos(na) - y * Math.sin(na); y = x * Math.sin(na) + y * Math.cos(na); x = nx; }
                if (f === 'knob') { var kn = (135 - 270 * L.params(e).wiper / 100) * Math.PI / 180, kx = x * Math.cos(kn) - (y - 8) * Math.sin(kn); y = 8 + x * Math.sin(kn) + (y - 8) * Math.cos(kn); x = kx; }
                if (m.nuc) y = A.nuc.shift(e, a, f, y);
                if (f === 'handle' && q && !q.closed) y -= 22;
                if (f === 'contact' && !(q && q.closed)) { var cx = x - 34, cy = y - 26; x = 34 + cx * Math.cos(0.45) - cy * Math.sin(0.45); y = 26 + cx * Math.sin(0.45) + cy * Math.cos(0.45); }
                if (f === 'lever' && open) { var dx = x + 29, dy = y; x = -29 + dx * Math.cos(-lever) - dy * Math.sin(-lever); y = dx * Math.sin(-lever) + dy * Math.cos(-lever); }
                return sc(x, y);
            };
            if ((f === 'melt' && s && s.failed) || f === 'digits') return; var hot = e.kind === 'heater' && s ? Math.max(0, Math.min(1, (s.T - 600) / 500)) : 0;
            c.strokeStyle = col; c.globalAlpha = 1; c.lineWidth = lw; c.beginPath();
            if (a[0] === 'l') {
                for (var i = 0; i < a[1].length; i += 2) { var p = at(a[1][i], a[1][i + 1]); if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }
                c.strokeStyle = e.kind === 'bulb' && glow > 0.05 && a[1].length > 6 ? '#fffbe6' : a[2] === 'coil' ? (hot > 0 ? rgb(mix([143, 100, 90], hot > 0.6 ? [255, 190, 110] : [255, 90, 40], Math.min(1, hot * 1.4))) : '#8f98a6') : a[2]; c.lineWidth = Math.max(1, Math.max(m.w, m.h) * (a[2] === 'coil' ? 0.035 : 0.018) * px); c.stroke(); return;
            }
            var fill;
            if (a[0] === 'c') { var o = at(a[1], a[2]); c.arc(o.x, o.y, a[3] * px, 0, TAU); fill = a[4]; }
            else {
                var l = a[0] === 'p' ? a[1] : [a[1], a[2], a[1] + a[3], a[2], a[1] + a[3], a[2] + a[4], a[1], a[2] + a[4]];
                for (var j = 0; j < l.length; j += 2) { var z = at(l[j], l[j + 1]); if (j) c.lineTo(z.x, z.y); else c.moveTo(z.x, z.y); }
                c.closePath(); fill = a[0] === 'p' ? a[2] : a[5];
            }
            if (fill === 'breaker') fill = q && !q.closed ? '#ff453a' : '#34c759';
            if (m.nuc) fill = A.nuc.fill(e, fill); else if (fill === 'mat') fill = A.mag.color(e); else if ((fill === 'N' || fill === 'S') && A.mag) fill = A.mag.poleColor(e, fill);
            if (fill === 'led') { fill = L.params(e).color; c.globalAlpha = 0.55 + 0.45 * Math.min(1, glow); }
            if (e.kind === 'bulb' && a === m.art[0]) { fill = s && s.failed ? '#4a4640' : glow > 0.02 ? rgb(mix([242, 236, 214], [255, 244, 190], Math.min(1, glow))) : fill; c.globalAlpha = s && s.failed ? 0.8 : 0.35 + 0.6 * Math.min(1, glow); }
            c.fillStyle = fill; c.fill(); c.globalAlpha = 0.8; c.strokeStyle = '#0d1014'; c.stroke(); c.globalAlpha = 1;
        });
        if (m.pins && m.pins.length > 1 && big > 62) { // names of the terminals
            c.font = '600 ' + Math.max(9, Math.min(12, big / 14)) + 'px "Segoe UI", Roboto, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
            m.pins.forEach(function (n) { var t = sc(n[0], n[1]), o = sc(n[0] * (Math.abs(n[0]) >= m.w * 0.49 ? 0.9 : 1), n[1] * (Math.abs(n[1]) >= m.h * 0.49 && Math.abs(n[0]) < m.w * 0.49 ? 0.86 : 1)), ax = o.x - t.x, ay = o.y - t.y, d = Math.hypot(ax, ay) || 1, X = t.x + ax / d * 7 - ay / d * 9, Y = t.y + ay / d * 7 + ax / d * 9; c.lineWidth = 3; c.strokeStyle = 'rgba(16,19,24,0.85)'; c.strokeText(n[2], X, Y); c.fillStyle = '#dfe6ee'; c.fillText(n[2], X, Y); });
        }
        if (e.kind === 'bench' && big > 40) { var bp = L.params(e), bt = sc(-39, 40); c.save(); c.translate(bt.x, bt.y); c.rotate(-(e.rot || 0)); c.font = '600 ' + Math.round(34 * px) + 'px ui-monospace, Menlo, Consolas, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = q && q.limited > 0 ? '#ffb020' : '#5dff9b'; c.fillText(+(+bp.volts).toFixed(1) + (bp.mode === 'ac' ? '~' : 'V'), 0, 0); c.restore(); }
        if (e.kind === 'speaker' && q && q.loud > 0.02) { var sp = sc(0, 7); c.lineWidth = 2; for (var wv = 0; wv < 3; wv++) { var ph = ((performance.now() / 700) + wv / 3) % 1; c.strokeStyle = 'rgba(120,190,255,' + (0.8 * (1 - ph) * Math.min(1, q.loud + 0.25)) + ')'; c.beginPath(); c.arc(sp.x, sp.y, big * (0.45 + ph * 0.6), 0, TAU); c.stroke(); } }
        if (e.kind === 'heater' && hotOf(s) > 0) halo(c, A.w2s(e.p).x, A.w2s(e.p).y, big * 0.7, [255, 90, 40], 0.4 * hotOf(s));
        if (e.kind === 'battery' && s) { var b1 = sc(-122, -94), b2 = sc(-122 + 244 * s.soc, -94); c.strokeStyle = s.soc > 0.2 ? '#34c759' : '#ff453a'; c.lineWidth = Math.max(2, 7 * px); c.beginPath(); c.moveTo(b1.x, b1.y); c.lineTo(b2.x, b2.y); c.stroke(); }
        if (s && s.arc && (e.kind === 'spark' || e.kind === 'switch')) { var s1 = e.kind === 'spark' ? sc(-5, 10) : sc(24, 2), s2 = e.kind === 'spark' ? sc(5, 10) : sc(24, 26); bolt(c, s1, s2); }
        if (s && s.failed) { var mid = A.w2s(e.p), r = Math.max(7, Math.min(22, big * 0.16)), age = sim ? sim.time - s.failedAt : 9; c.strokeStyle = '#ff453a'; c.lineWidth = 3; c.beginPath(); c.moveTo(mid.x - r, mid.y - r); c.lineTo(mid.x + r, mid.y + r); c.moveTo(mid.x + r, mid.y - r); c.lineTo(mid.x - r, mid.y + r); c.stroke(); smoke(c, mid, age, big); }
    }
    function smoke(c, p, age, big) { if (age > 4) return; for (var i = 0; i < 5; i++) { var t = age - i * 0.25; if (t < 0 || t > 2.5) continue; halo(c, p.x + Math.sin(t * 3 + i) * 5, p.y - t * 26, 5 + t * Math.min(12, big * 0.12), [150, 155, 165], 0.45 * (1 - t / 2.5)); } }
    function bolt(c, a, b) {
        var d = Math.hypot(b.x - a.x, b.y - a.y) || 1, n = { x: -(b.y - a.y) / d, y: (b.x - a.x) / d };
        halo(c, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.max(12, d * 1.3), [150, 190, 255], 0.7);
        for (var k = 0; k < 2; k++) { c.beginPath(); c.moveTo(a.x, a.y); for (var i = 1; i < 7; i++) { var j = (Math.random() - 0.5) * Math.max(5, d * 0.35), t = i / 7; c.lineTo(a.x + (b.x - a.x) * t + n.x * j, a.y + (b.y - a.y) * t + n.y * j); } c.lineTo(b.x, b.y); c.strokeStyle = k ? '#ffffff' : '#9fc3ff'; c.lineWidth = k ? 1.2 : 2.6; c.stroke(); }
    }
    function cut(pts, from, to) { // the stretch of a line between two distances
        var out = [], at = 0;
        for (var i = 1; i < pts.length; i++) {
            var d = G.dist(pts[i - 1], pts[i]), a = Math.max(0, (from - at) / (d || 1)), b = Math.min(1, (to - at) / (d || 1));
            if (a < 1 && b > 0 && b > a) { if (!out.length) out.push(G.lerp(pts[i - 1], pts[i], a)); out.push(G.lerp(pts[i - 1], pts[i], b)); }
            at += d;
        }
        return out;
    }
    function drawWire(c, e, run, heat, col) {
        var pr = L.params(e), mat = S.MATERIALS[pr.material] || S.MATERIALS.copper, thick = Math.max(2, Math.min(9, 2 * Math.sqrt(pr.area / Math.PI) * A.doc.view.scale)), pts = e.pts;
        var line = function (l, st, w) { c.beginPath(); l.forEach(function (p, i) { var s = A.w2s(p); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); }); c.strokeStyle = st; c.lineWidth = w; c.stroke(); };
        if (!run) { if (pr.material === 'plastic') c.setLineDash([7, 5]); line(pts, e.color && e.color !== 'bylayer' ? col : mat.color, thick); return; }
        pts = pts.map(function (p) { return p; });
        (wireEnds[e.id] || []).forEach(function (w, k) { var x = w && A.byId(w.id); if (x) pts[k ? pts.length - 1 : 0] = L.terminals(P.shown(x))[w.k]; });
        var ratio = G.polyLength(pts, false) / (G.polyLength(e.pts, false) || 1);
        run.forEach(function (q) {
            var s = q.s, l = cut(pts, q.from * ratio, q.to * ratio), g = glowing(s.T); if (l.length < 2) return;
            if (s.failed) { // melted through in the middle
                var len = (q.to - q.from) * ratio, gap = Math.min(len * 0.35, 16 / A.doc.view.scale);
                line(cut(pts, q.from * ratio, q.from * ratio + (len - gap) / 2), '#5a4a40', thick); line(cut(pts, q.from * ratio + (len + gap) / 2, q.to * ratio), '#5a4a40', thick);
                var m = cut(pts, q.from * ratio, q.from * ratio + len / 2).pop(); if (m) smoke(c, A.w2s(m), sim.time - s.failedAt, 60); return;
            }
            if (g > 0) line(l, rgb([255, 90, 30], 0.35 * g), thick + 9);
            line(l, heat ? rgb(heatColor(s.T)) : g > 0 ? rgb(mix(rgbOf(mat.color), g > 0.5 ? [255, 235, 190] : [255, 80, 30], g)) : mat.color, thick);
            var r = Math.sqrt(s.ii); if (!biggest || r < biggest * 0.002 || r < 1e-9) return;
            // arrows that move along with the current
            var step = 34 / A.doc.view.scale, total = G.polyLength(l, false), off = ((q.flow || 0) / A.doc.view.scale) % step, dir = s.ia < 0 ? -1 : 1;
            for (var d = (off + step) % step, n = 0; d < total && n < 200; d += step, n++) {
                var a = cut(l, Math.max(0, d - step * 0.05), Math.min(total, d + step * 0.05)); if (a.length < 2) continue;
                var A1 = A.w2s(a[0]), B1 = A.w2s(a[a.length - 1]), an = Math.atan2(B1.y - A1.y, B1.x - A1.x) + (dir < 0 && !q.ac ? Math.PI : 0), z = Math.max(4, thick * 1.1), X = (A1.x + B1.x) / 2, Y = (A1.y + B1.y) / 2;
                c.fillStyle = '#ffe14d'; c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 1; c.beginPath();
                if (q.ac) c.arc(X, Y, z * 0.7, 0, TAU); else { c.moveTo(X + Math.cos(an) * z, Y + Math.sin(an) * z); c.lineTo(X + Math.cos(an + 2.4) * z, Y + Math.sin(an + 2.4) * z); c.lineTo(X + Math.cos(an - 2.4) * z, Y + Math.sin(an - 2.4) * z); c.closePath(); }
                c.fill(); c.stroke();
            }
        });
    }
    // 0.0215 A is 21.5 mA
    L.si = function (v, unit) {
        var a = Math.abs(v), t = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, '\u00b5'], [1e-9, 'n'], [1e-12, 'p']];
        if (a < 1e-13) return '0 ' + unit;
        var k = t.filter(function (x) { return a >= x[0] * 0.9995; })[0] || t[7]; return String(+(v / k[0]).toPrecision(3)) + ' ' + k[1] + unit;
    };
    L.parse = function (text) {
        var m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([GMkmunp\u00b5\u03bc]?)[A-Za-z\u03a9%\u00b0\u00b2]*\s*$/.exec(String(text)); if (!m) return NaN;
        return +m[1] * ({ G: 1e9, M: 1e6, k: 1e3, m: 1e-3, u: 1e-6, '\u00b5': 1e-6, '\u03bc': 1e-6, n: 1e-9, p: 1e-12 }[m[2]] || 1);
    };
    L.reading = function (e) {
        var q = rt[e.id], r, out; if (!q || !sim) return null;
        if (e.kind === 'wire') { q = q.slice().sort(function (a, b) { return b.s.ii - a.s.ii; })[0]; }
        else q = q[0];
        r = sim.read(q); if (r.failed) return [L.name(e) + ': ' + (e.kind === 'fuse' ? 'blown' : e.kind === 'wire' ? 'melted' : 'burned out') ].concat(pinned[e.id] && q.s.why ? [q.s.why.replace(/^[^:]*: /, '')] : []);
        var idle = r.i < 1e-7;
        if (e.kind === 'switch') return [q.closed ? 'On' : 'Off', L.si(q.closed ? r.i : 0, 'A')];
        if (e.kind === 'wire') return [L.si(r.i, 'A') + (r.ac && !idle ? ' AC' : ''), Math.round(r.T - 273.15) + ' \u00b0C'];
        var A_ = L.si(idle ? 0 : r.i, 'A'), V_ = L.si(r.v, 'V') + (r.vac && r.v > 1e-3 ? ' AC' : '');
        if (e.kind === 'ground') return null;
        if (e.kind === 'breaker') return [q.closed ? 'On' : q.s.tripped ? 'Tripped, tap to reset' : 'Off', A_];
        if (e.kind === 'pot') return [q.p.wiper + '%', L.si(Math.sqrt(Math.max(0, r.i * r.i)), 'A'), L.si(q.watts || 0, 'W') + ' heat'];
        if (e.kind === 'relay') return [q.closed ? 'Closed' : 'Open', 'coil ' + V_, A_];
        if (e.kind === 'transistor') return ['gate ' + L.si(q.vg || 0, 'V'), A_, L.si(q.heat || 0, 'W') + ' heat'];
        if (e.kind === 'transformer') return [L.si(q.vin || 0, 'V') + ' \u2192 ' + V_, A_, Math.round(r.T - 273.15) + ' \u00b0C'];
        if (e.kind === 'regulator' && q.shut) return ['Too hot, shut off', Math.round(r.T - 273.15) + ' \u00b0C'];
        if (e.kind === 'regulator' || e.kind === 'rectifier') return ['out ' + V_, A_, Math.round(r.T - 273.15) + ' \u00b0C'];
        if (e.kind === 'converter' || e.kind === 'inverter') return q.off ? ['Off: ' + L.si(q.vin || 0, 'V') + ' coming in'] : ['out ' + V_, A_, L.si(r.p, 'W')].concat(q.limited ? ['at its limit'] : []);
        if (e.kind === 'bench') return [V_, A_, L.si(idle ? 0 : r.p, 'W')].concat(q.limited > 0 ? ['current limit'] : []);
        if (e.kind === 'teg' || e.kind === 'heater') return [V_, A_, L.si(idle ? 0 : r.p, 'W'), Math.round(r.T - 273.15) + ' \u00b0C'];
        if (e.kind === 'speaker') return [V_, L.si(idle ? 0 : r.p, 'W'), q.s.hz > 1 ? Math.round(q.s.hz) + ' Hz' : 'no tone'];
        out = [V_, L.si(idle ? 0 : r.i, 'A'), L.si(idle ? 0 : r.p, 'W')];
        if (e.kind === 'battery') out.push(+(q.s.soc * 100).toFixed(1) + '%' + (r.used > 0.01 ? ' charging' : ' charge'));
        if (e.kind === 'generator' || e.kind === 'motor') out.push(Math.round(Math.abs(q.s.w) * 60 / TAU) + ' rpm');
        return out;
    };
    var tags = [];
    function tag(c, x, y, lines, top) {
        c.font = '11px "Segoe UI", Roboto, sans-serif'; c.setLineDash([]); c.textAlign = 'center'; c.textBaseline = 'top';
        var text = lines.length > 2 ? [lines[0] + '  ' + lines[1], lines.slice(2).join('  ')] : [lines.join('  ')], w = 0; text.forEach(function (t) { w = Math.max(w, c.measureText(t).width); });
        var hh = text.length * 14 + 6, hits = function (Y) { return tags.some(function (t) { return Math.abs(t.x - x) < (t.w + w) / 2 + 16 && Y < t.y + t.h + 2 && Y + hh + 2 > t.y; }); };
        if (hits(y) && top != null && !hits(top - hh - 6)) y = top - hh - 6; else for (var n = 0; n < 6 && hits(y); n++) y += 16;
        tags.push({ x: x, y: y, w: w, h: hh }); c.fillStyle = 'rgba(17,20,25,0.9)'; c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 1; c.beginPath(); if (c.roundRect) c.roundRect(x - w / 2 - 7, y, w + 14, hh, 5); else c.rect(x - w / 2 - 7, y, w + 14, hh); c.fill(); c.stroke();
        c.fillStyle = '#e9eef5'; text.forEach(function (t, i) { c.fillText(t, x, y + 4 + i * 14); });
    }
    L.overlay = function (c) {
        if (!A.doc) return;
        c.save();
        if (P.active && sim) {
            tags = [];
            sim.gaps.forEach(function (g) { if (g.on || (g.seen && sim.time - g.seen < 0.05)) bolt(c, A.w2s(g.p), A.w2s(g.q)); });
            A.doc.ents.forEach(function (e) {
                if (!rt[e.id] || !(pinned[e.id] || (A.settings.elecRead && e.kind !== 'wire' && e.kind !== 'fuse' && e.kind !== 'switch' && !(e.kind === 'breaker' && rt[e.id][0].closed) && e.kind !== 'diode'))) return;
                var t = L.reading(e), x = P.shown(e), p, k; if (!t) return;
                if (isWire(e)) p = A.w2s(cut(x.pts, 0, G.polyLength(x.pts, false) / 2).pop());
                else { k = L.corners(x).map(A.w2s); if (!pinned[e.id] && Math.max(M[e.kind].w, M[e.kind].h) * e.s * A.doc.view.scale < 26) return; p = { x: (k[0].x + k[2].x) / 2, y: Math.max(k[0].y, k[1].y, k[2].y, k[3].y) }; }
                tag(c, p.x, p.y + 6, t, k ? Math.min(k[0].y, k[1].y, k[2].y, k[3].y) : null);
            });
        } else { // ends with nothing on them, so a missing connection is easy to see
            if (!net) net = L.any() ? L.network() : { bare: [] };
            net.bare.forEach(function (b) { var s = A.w2s(b.p); c.beginPath(); c.arc(s.x, s.y, 4, 0, TAU); c.setLineDash([]); c.fillStyle = 'rgba(20,23,28,0.9)'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = b.e.kind === 'wire' ? '#ffb020' : b.k ? '#5b9bff' : '#ff6b6b'; c.stroke(); });
        }
        c.restore();
    };
    var draw = A.draw; A.draw = function () { draw.apply(this, arguments); if (A.canvas && A.doc) L.overlay(A.canvas.getContext('2d')); };

    // ---------- placing ----------
    // real size when that can be seen and touched at this zoom, otherwise a size that can
    function fit(w) { var px = w * A.doc.view.scale, max = Math.min(A.cw || 800, 1200) * 0.45; return px < 40 ? 84 / px : px > max ? max / px : 1; }
    var nice = function (s) { if (s === 1) return 1; var t = Math.pow(10, Math.floor(Math.log10(s))), n = s / t; return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * t; };
    L.make = function (kind, x, y, s, params, rot) {
        var o = { type: 'elec', kind: kind, p: { x: x, y: y }, s: s || 1, rot: rot || 0, params: Object.assign({}, M[kind].params, params || {}) };
        if (kind === 'solar' && s !== 1 && !(params && params.area)) o.params.area = 1.7;
        return A.make(o);
    };
    A.define('ELECPLACE', [], async function (kind) {
        kind = L.lastKind = M[kind] ? kind : L.lastKind || 'battery';
        var s = nice(fit(Math.max(M[kind].w, M[kind].h))); if (M[kind].mag) s = A.mag.sizeFor(M[kind], s); if (M[kind].nuc) s = A.nuc.sizeFor(M[kind], s);
        var p = await A.getPoint('Specify where the ' + M[kind].name.toLowerCase() + ' goes', { preview: function (c) { return [L.make(kind, c.x, c.y, s)]; } });
        if (!p) return;
        A.snapshot(); if (M[kind].mag) A.mag.firstScale(s); if (M[kind].nuc) A.nuc.firstScale(s); var e = A.add(L.make(kind, p.x, p.y, s)); setTimeout(function () { if (!A.cmd && A.byId(e.id)) A.setSel([e]); }, 0);
    }, { label: 'Place electrical part' });

    function catchEnd(p) { // a point close to a terminal or a wire goes exactly on it
        var r = (A.mouse.touch ? 22 : 11) / A.doc.view.scale, best = null, bd = r;
        A.doc.ents.forEach(function (e) { if (e.type === 'elec' && A.visible(e)) L.terminals(e).forEach(function (t) { var d = G.dist(p, t); if (d < bd) { bd = d; best = t; } }); });
        if (!best) A.doc.ents.forEach(function (e) { if (isWire(e) && A.visible(e)) E.elecPrims(e).forEach(function (q) { var n = G.nearestOnPrim(p, q), d = G.dist(p, n); if (d < bd) { bd = d; best = n; } }); });
        return best ? { x: best.x, y: best.y } : null;
    }
    var wireSet = function () { return Object.assign({ material: 'copper', area: 2.5 }, A.settings.elecWire || {}); };
    A.define('ELECWIRE', ['WIRE'], async function (material) {
        if (S.MATERIALS[material]) { A.settings.elecWire = Object.assign(wireSet(), { material: material }); A.saveSettings(); }
        var made = null, mk = function (pts) { return A.make({ type: 'elec', kind: 'wire', pts: pts, params: wireSet() }); };
        for (;;) { // one wire after another, until Enter
            var p = await A.getPoint('Wire: tap a terminal to start (Enter to finish)'); if (!p) break;
            var pts = [catchEnd(p) || { x: p.x, y: p.y }];
            for (;;) {
                var q = await A.getPoint('Next point, or a terminal to connect it (Enter to end the wire)', { base: pts[pts.length - 1], keywords: pts.length > 1 ? ['Undo'] : [], preview: function (c) { return [mk(pts.concat([{ x: c.x, y: c.y }]))]; } });
                if (!q) break;
                if (q.kw === 'Undo') { pts.pop(); continue; }
                var on = catchEnd(q), z = on || { x: q.x, y: q.y }; if (G.dist(z, pts[pts.length - 1]) < 1e-6) continue;
                pts.push(z); if (on) break;
            }
            if (pts.length > 1) { A.snapshot(); made = A.add(mk(pts)); }
        }
    }, { label: 'Wire' });
    A.define('ELECREAD', [], function () { A.settings.elecRead = !A.settings.elecRead; A.saveSettings(); A.emit('sim'); A.redraw(); }, { instant: true, label: 'Show readings' });
    A.define('ELECHEAT', [], function () { A.settings.elecHeat = !A.settings.elecHeat; A.saveSettings(); A.emit('sim'); A.redraw(); }, { instant: true, label: 'Heat view' });

    // ---------- ready-made models ----------
    // drawn on a sheet about 600 wide; k is the size of 1 unit in the drawing
    function sheet(at, k) {
        var out = [], id = -1, o = {}, X = function (x, y) { return { x: at.x + x * k, y: at.y + y * k }; };
        o.out = out;
        o.part = function (kind, x, y, width, params, rot) { var p = X(x, y), e = L.make(kind, p.x, p.y, width * k / M[kind].w, params, rot); e.id = id--; out.push(e); return e; };
        o.wire = function (list, params) { out.push(A.make({ type: 'elec', kind: 'wire', params: Object.assign({ material: 'copper', area: 4 }, params || {}), pts: list.map(function (q) { return Array.isArray(q) ? X(q[0], q[1]) : { x: q.x, y: q.y }; }) })); };
        o.rel = function (t) { return [(t.x - at.x) / k, (t.y - at.y) / k]; };
        o.poly = function (pts, extra) { var e = A.make(Object.assign({ type: 'pline', closed: true, pts: pts.map(function (q) { return X(q[0], q[1]); }) }, extra || {})); e.id = id--; out.push(e); return e; };
        // a turning object weighted so that it takes the same effort to turn at any size
        o.wheel = function (pts, x, y, J) {
            var e = o.poly(pts.map(function (q) { return [q[0] + x, q[1] + y]; })), upm = P.world().upm || 100, c = X(x, y), I = 0;
            for (var i = 0; i < e.pts.length; i++) { var a = G.mul(G.sub(e.pts[i], c), 1 / upm), b = G.mul(G.sub(e.pts[(i + 1) % e.pts.length], c), 1 / upm); I += Math.abs(G.cross(a, b)) / 12 * (G.dot(a, a) + G.dot(a, b) + G.dot(b, b)); }
            e.phys = { body: 'dynamic', density: J / I, friction: 0.5, bounce: 0.2 }; return e;
        };
        o.joint = function (kind, x, y, e, params) { var two = kind === 'spring' ? { p2: X(x, y) } : kind === 'slider' ? { p2: X(x, y + 40) } : {}; out.push(Object.assign(two, { type: 'joint', kind: kind, p: kind === 'spring' ? { x: e.p.x, y: e.p.y } : X(x, y), a: e.id, b: null, params: Object.assign({}, P.defaults[kind], params || {}), layer: A.doc.cur.layer, color: 'bylayer', lw: 'bylayer', lt: 'bylayer' })); };
        // the last spring starts stretched: its rest length is a part of the distance it spans
        o.pull = function (f) { out.forEach(function (j) { if (j.type === 'joint' && j.kind === 'spring') { var d = G.dist(j.p, j.p2); j.params.length = d * (2 - f); } }); };
        // two terminals joined by a wire that runs straight up or down to height y and across
        o.link = function (a, b, y, params) { var p = o.rel(a), q = o.rel(b); o.wire(y == null ? [a, b] : [a, [p[0], y], [q[0], y], b], params); };
        o.text = function (x, y, h, s) { out.push(A.make({ type: 'text', p: X(x, y), h: h * k, rot: 0, text: s })); };
        return o;
    }
    var T = function (e, k) { return L.terminals(e)[k]; }, none = { phys: { body: 'none' } };
    function blades(n, r, hub, wide) { var o = [], i, a, st = TAU / n; for (i = 0; i < n; i++) { a = i * st; [[a, hub], [a + st * 0.12, r], [a + st * wide, r], [a + st * 0.72, hub]].forEach(function (q) { o.push([Math.cos(q[0]) * q[1], Math.sin(q[0]) * q[1]]); }); } return o; }
    L.SETS = {
        light: { name: 'Light circuit', note: 'Battery, fuse, switch and bulb', w: 380, h: 260, icon: 'bulb', build: function (s) {
            var b = s.part('battery', -120, -60, 120), f = s.part('fuse', -70, 80, 70, { amps: 5 }), w = s.part('switch', 40, 80, 100), l = s.part('bulb', 130, -20, 62);
            var pb = s.rel(T(b, 0)), nb = s.rel(T(b, 1)), pl = s.rel(T(l, 0)), nl = s.rel(T(l, 1));
            s.wire([T(b, 0), [pb[0], 80], T(f, 0)]); s.wire([T(f, 1), T(w, 0)]); s.wire([T(w, 1), [90, -100], [pl[0], -100], T(l, 0)]);
            s.wire([T(l, 1), [nl[0], -120], [-40, -120], [-40, 10], [nb[0], 10], T(b, 1)]);
        } },
        power: { name: 'Power plant', note: 'Turbine wheel, generator, line and lamps', w: 640, h: 330, icon: 'generator', build: function (s) {
            var hub = [-210, -20], wheel = s.wheel(blades(9, 105, 58, 0.45), hub[0], hub[1], 8);
            s.joint('motor', hub[0], hub[1], wheel, { speed: 120, torque: 120 });
            var g = s.part('generator', hub[0], hub[1], 92, { gear: 30, turns: 100, coil: 0.009 });
            var f = s.part('fuse', -90, 110, 60, { amps: 10 }), w = s.part('switch', 10, 110, 90);
            s.link(T(g, 0), T(f, 0), 110); s.link(T(f, 1), T(w, 0));
            var bulbs = [110, 190, 270].map(function (x) { return s.part('bulb', x, 10, 56, { volts: 120, watts: 100 }); }), at = function (e, k) { return s.rel(T(e, k))[0]; }, back = at(g, 1);
            // the hot line comes round the right and under the lamps, the return line runs below it
            s.wire([T(w, 1), [320, 110], [320, -60], [at(bulbs[0], 0), -60]]);
            bulbs.forEach(function (b) { s.wire([T(b, 0), [at(b, 0), -60]]); s.wire([T(b, 1), [at(b, 1), -90]]); });
            s.wire([[at(bulbs[2], 1), -90], [-20, -90], [-20, 60], [back, 60], T(g, 1)]);
        } },
        ship: { name: 'Ship power system', note: 'Engine generator, battery and propeller motor', w: 640, h: 300, icon: 'motor', build: function (s) {
            s.poly([[-300, 40], [300, 40], [262, -90], [-240, -90], [-290, -40]], none); s.poly([[40, 40], [200, 40], [190, 105], [60, 105]], none);
            var prop = s.wheel(blades(3, 52, 13, 0.55), -245, -62, 8); s.joint('hinge', -245, -62, prop);
            var m = s.part('motor', -245, -62, 34, { gear: 10, kt: 0.15, ohms: 0.3, load: 0.4, watts: 900 });
            var b = s.part('battery', 0, -45, 80, { volts: 24, ohms: 0.02, ah: 200, soc: 60 }), g = s.part('generator', 170, -40, 74, { output: 'dc', turns: 40, field: 0.4, coil: 0.0043, ohms: 0.1, rpm: 3600, engine: 3000 });
            var w = s.part('switch', -120, 22, 70), l = s.part('bulb', 125, 72, 24, { volts: 24, watts: 40 }), plus = 22, minus = 2;
            var pb = s.rel(T(b, 0)), nb = s.rel(T(b, 1)), pg = s.rel(T(g, 0)), ng = s.rel(T(g, 1)), pm = s.rel(T(m, 0)), nm = s.rel(T(m, 1)), pl = s.rel(T(l, 0)), nl = s.rel(T(l, 1));
            var fat = { area: 16 };
            s.wire([T(w, 0), [pm[0], plus], T(m, 0)], fat); s.wire([T(w, 1), [pb[0], plus], [pl[0], plus], [pg[0], plus], T(g, 0)], fat); s.wire([T(b, 0), [pb[0], plus]], fat); s.wire([T(l, 0), [pl[0], plus]], fat);
            s.wire([T(m, 1), [nm[0], minus], [nb[0], minus], [nl[0], minus], [ng[0], minus], T(g, 1)], fat); s.wire([T(b, 1), [nb[0], minus]], fat); s.wire([T(l, 1), [nl[0], minus]], fat);
        } },
        adapter: { name: 'Power adapter', note: 'Wall AC to steady 12 V DC, step by step', w: 760, h: 300, icon: 'transformer', build: function (s) {
            var x = function (e, k) { return s.rel(T(e, k)); }, bot = -110;
            var p = s.part('bench', -310, 60, 110, { mode: 'ac', volts: 120, hz: 60, amps: 5 }), t = s.part('transformer', -150, 20, 110), r = s.part('rectifier', -20, 20, 80), c = s.part('capacitor', 70, -15, 36, { farads: 0.0047, vmax: 50 }), v = s.part('regulator', 170, 60, 60, { volts: 12, amps: 1.5, watts: 15 }), b = s.part('bulb', 310, 20, 56, { volts: 12, watts: 10 }), g = s.part('ground', 170, bot - 15, 30);
            var a = x(p, 0), n = x(p, 1), t0 = x(t, 0), t1 = x(t, 1), t2 = x(t, 2), t3 = x(t, 3), r0 = x(r, 0), r1 = x(r, 1), r2 = x(r, 2), r3 = x(r, 3), c0 = x(c, 0), c1 = x(c, 1), v0 = x(v, 0), v1 = x(v, 1), v2 = x(v, 2), b0 = x(b, 0), b1 = x(b, 1);
            s.wire([T(p, 0), [a[0], -50], [-230, -50], [-230, t0[1]], T(t, 0)]); s.wire([T(p, 1), [n[0], -30], [-215, -30], [-215, t1[1]], T(t, 1)]);
            s.wire([T(t, 2), [-78, t2[1]], [-78, r0[1]], T(r, 0)]); s.wire([T(t, 3), [-78, t3[1]], [-78, r1[1]], T(r, 1)]);
            s.wire([T(r, 2), [44, r2[1]], [44, -80], [c0[0], -80], T(c, 0)]); s.wire([[c0[0], -80], [v0[0], -80], T(v, 0)]);
            s.wire([T(r, 3), [30, r3[1]], [30, bot], [c1[0], bot], [v1[0], bot], [b1[0], bot], T(b, 1)]); s.wire([T(c, 1), [c1[0], bot]]); s.wire([T(v, 1), [v1[0], bot]]); s.wire([T(v, 2), [v2[0], -70], [b0[0], -70], T(b, 0)]);
        } },
        cabin: { name: 'Off-grid cabin', note: 'Battery and inverter run a lamp and a dimmer', w: 640, h: 300, icon: 'inverter', build: function (s) {
            var x = function (e, k) { return s.rel(T(e, k)); };
            var b = s.part('battery', -250, -40, 110, { ah: 100 }), k = s.part('breaker', -200, 95, 46, { amps: 40 }, Math.PI / 2), i = s.part('inverter', -60, 30, 130), l = s.part('bulb', 120, 40, 56, { volts: 120, watts: 60 }), d = s.part('pot', 210, 70, 60, { ohms: 200, wiper: 50, watts: 100 }), l2 = s.part('bulb', 280, 20, 50, { volts: 120, watts: 40 });
            var p = x(b, 0), n = x(b, 1), k0 = x(k, 0), k1 = x(k, 1), i0 = x(i, 0), i1 = x(i, 1), i2 = x(i, 2), i3 = x(i, 3), a = x(l, 0), z = x(l, 1), d0 = x(d, 2), dw = x(d, 1), a2 = x(l2, 0), z2 = x(l2, 1);
            s.wire([T(b, 0), [p[0], 95], T(k, 0)], { area: 16 }); s.wire([T(k, 1), [-140, 95], [-140, i0[1]], T(i, 0)], { area: 16 }); s.wire([T(b, 1), [n[0], i1[1]], T(i, 1)], { area: 16 });
            s.wire([T(i, 2), [40, i2[1]], [40, -60], [a[0], -60], T(l, 0)]); s.wire([[a[0], -60], [d0[0], -60], T(d, 2)]); s.wire([T(d, 1), [dw[0], -40], [a2[0], -40], T(l2, 0)]);
            s.wire([T(i, 3), [25, i3[1]], [25, -90], [z[0], -90], [z2[0], -90], T(l2, 1)]); s.wire([T(l, 1), [z[0], -90]]);
        } },
        solar: { name: 'Solar home', note: 'Panel, battery and two lights', w: 560, h: 330, icon: 'solar', build: function (s) {
            s.poly([[-60, -130], [250, -130], [250, 60], [95, 150], [-60, 60]], none);
            var p = s.part('solar', -180, 70, 170, { vmp: 15, area: 0.6 }), b = s.part('battery', -170, -85, 90, { volts: 12, ah: 100, soc: 40 }), w = s.part('switch', 10, 30, 80), l1 = s.part('bulb', 110, -20, 50), l2 = s.part('bulb', 200, -20, 50);
            var x = function (e, k) { return s.rel(T(e, k))[0]; };
            s.wire([T(p, 0), [x(p, 0), -10], [x(b, 0), -10], T(b, 0)]); s.wire([T(p, 1), [x(p, 1), -25], [x(b, 1), -25], T(b, 1)]);
            s.wire([[x(p, 0), -10], [-45, -10], [-45, 30], T(w, 0)]);
            s.wire([T(w, 1), [235, 30], [235, -85], [x(l1, 0), -85], T(l1, 0)]); s.wire([T(l2, 0), [x(l2, 0), -85]]);
            s.wire([T(l2, 1), [x(l2, 1), -75], [80, -75], [80, -110], [-90, -110], [-90, -25], [x(b, 1), -25]]); s.wire([T(l1, 1), [x(l1, 1), -75]]);
        } }
    };
    A.define('ELECSET', [], async function (key) {
        var set = L.SETS[key]; if (!set) return; L.setSize = 1;
        var k = nice(Math.min((A.cw || 800) * 0.6 / (set.w * A.doc.view.scale), (A.ch || 600) * 0.6 / (set.h * A.doc.view.scale)) * 1), build = function (c) { var s = sheet(c, k); set.build(s); return s.out; };
        while (set.w * k * A.doc.view.scale > (A.cw || 800) * 0.92 || set.h * k * A.doc.view.scale > (A.ch || 600) * 0.9) k *= 0.8;
        L.setSize = k;
        var p = await A.getPoint('Specify where the ' + set.name.toLowerCase() + ' goes', { preview: function (c) { return build(c); } });
        if (!p) return;
        A.snapshot(); if (set.mag) A.mag.setScale(k); if (set.nuc) A.nuc.setUp(set, k); var ids = {}, list = build(p);
        var made = list.map(function (e) { var was = e.id; delete e.id; if (e.type === 'joint' && ids[e.a]) e.a = ids[e.a]; var m = A.add(e); if (was) ids[was] = m.id; return m; });
        A.toast(set.name + ' added. Press Play to run it'); setTimeout(function () { if (!A.cmd) A.setSel(made); }, 0);
    }, { label: 'Place ready-made circuit' });

    // ---------- the menus of the ribbon section ----------
    L.button = function (key, label, ic, open) {
        var h = A.ui.h, b = h('button', { class: 'R_Large', 'data-menu': key, title: label, html: window.ICONS[ic] + '<span>' + label + '</span>' });
        b.addEventListener('click', function () { if (document.querySelector('.Menu[data-for=' + key + ']')) A.ui.closePopups(); else open(b); });
        return b;
    };
    function gallery(b, key, title, note, groups) {
        var h = A.ui.h, UI = A.ui; UI.closePopups(); if (b) b.classList.add('Open');
        var m = h('div', { class: 'Menu Human_Menu Elec_Menu', 'data-for': key }, [h('h3', { text: title })]);
        groups.forEach(function (g) {
            if (g.name) m.appendChild(h('h4', { text: g.name }));
            m.appendChild(h('div', { class: 'Human_Grid' + (g.wide ? ' Wide' : '') }, g.items.map(function (x) { return h('button', { class: 'Human_Card', title: x.note || '', onclick: function () { UI.closePopups(); A.run(x.cmd, x.arg); } }, [h('span', { class: 'Elec_Pic', html: x.pic }), h('span', { text: x.name }), g.wide ? h('small', { text: x.note }) : null]); })));
        });
        m.appendChild(h('p', { text: note })); m.style.maxHeight = (innerHeight - (b ? b.getBoundingClientRect().bottom : 60) - 14) / (UI.zoom || 1) + 'px';
        UI.place(m, b || { left: innerWidth / 2 - 180, right: innerWidth / 2 + 180, top: 60, bottom: 60 });
    }
    L.gallery = gallery; L.tag = tag; L.clearTags = function () { tags = []; };
    var shownButton = L.shownButton = function (key) { var b = document.querySelector('.R_Large[data-menu=' + key + ']'); return b && b.offsetParent ? b : null; };
    A.define('ELECPARTS', ['ELECTRICITY'], function () {
        gallery(shownButton('elecparts'), 'elecparts', 'Electrical parts', 'Pick a part, then tap where it goes. Join parts with Wire.', A.ELEC_GROUPS.map(function (g) { return { name: g, items: Object.keys(M).filter(function (k) { return M[k].group === g; }).map(function (k) { return { cmd: 'ELECPLACE', arg: k, name: M[k].name, note: M[k].note, pic: A.elecSvg(k, 46) }; }) }; }));
    }, { instant: true, label: 'Electrical parts' });
    A.define('ELECSETS', [], function () {
        gallery(shownButton('elecsets'), 'elecsets', 'Ready-made models', 'Tap one, tap where it goes, then press Play.', [{ wide: true, items: Object.keys(L.SETS).filter(function (k) { return !L.SETS[k].mag && !L.SETS[k].nuc; }).map(function (k) { var s = L.SETS[k]; return { cmd: 'ELECSET', arg: k, name: s.name, note: s.note, pic: A.elecSvg(s.icon, 46) }; }) }]);
    }, { instant: true, label: 'Ready-made electrical models' });
    L.wireButton = function () {
        var h = A.ui.h, I = window.ICONS, main = h('button', { class: 'R_Large', 'data-cmd': 'ELECWIRE', title: 'Wire  (WIRE)', html: I.elwire + '<span>Wire</span>' }), arrow = h('button', { class: 'R_Split_Arrow', title: 'Wire material', html: I.chevdown });
        main.addEventListener('click', function () { A.run('ELECWIRE'); });
        arrow.addEventListener('click', function () { var now = wireSet().material; A.ui.menu(arrow, Object.keys(S.MATERIALS).map(function (k) { return { label: S.MATERIALS[k].name, checked: k === now, fn: function () { A.run('ELECWIRE', k); } }; })); });
        return h('div', { class: 'R_Split' }, [main, arrow]);
    };

    // ---------- Properties ----------
    L.rows = function (e, r) {
        var h = A.ui.h, p = L.params(e), g = [], set = function (k, v) { A.snapshot(); e.params = L.params(e); e.params[k] = v; A.changed(); };
        var val = function (get, put, min) { // typed with or without a unit: 4700, 4.7k, 10u
            var show = function () { return String(+(+get()).toPrecision(7)); }, i = h('input', { type: 'text', value: show(), autocapitalize: 'off', spellcheck: 'false' });
            i.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') i.blur(); });
            i.addEventListener('change', function () { var v = L.parse(i.value); if (isFinite(v) && (min == null || v >= min)) put(v); else i.value = show(); });
            return i;
        };
        var info = function (l, t) { g.push(r.row(l, r.ro(t))); };
        if (isWire(e)) {
            g.push(r.row('Material', r.sel(Object.keys(S.MATERIALS).map(function (k) { return [k, S.MATERIALS[k].name]; }), p.material, function (v) { set('material', v); })));
            g.push(r.row('Thickness (mm\u00b2)', val(function () { return p.area; }, function (v) { set('area', v); A.settings.elecWire = { material: L.params(e).material, area: v }; A.saveSettings(); }, 0.000001)));
            var R = S.wireR(p.material, L.length(e), p.area * 1e-6); g.push(r.row('Length', r.ro(E.len(L.length(e) * 1000)))); info('Resistance', L.si(R, '\u03a9')); info('Melts at', Math.round(S.MATERIALS[p.material].melt - 273) + ' \u00b0C');
            r.group('Wire', g); return;
        }
        var m = M[e.kind], st = rt[e.id] && rt[e.id][0], broken = L.burned[e.id], tripped = st && st.kind === 'breaker' && !st.closed;
        if (broken || tripped) { // why it broke, and a new one without wiring it again
            var fix = h('button', { class: 'Button Primary', text: tripped ? 'Reset breaker' : 'Replace part' }); fix.addEventListener('click', function () { L.repair(e); A.toast(L.name(e) + (tripped ? ' reset' : ' replaced')); A.ui.renderProps(); });
            r.group(tripped ? 'Off' : 'Broken', [h('div', { class: 'Elec_Why', text: broken || 'The breaker is open. Switch it back on when the current is lower.' }), h('div', { class: 'Joint_Apply' }, [fix])]);
        }
        (m.fields || []).forEach(function (f) {
            if (f.slider) {
                var sl = h('input', { type: 'range', min: 0, max: f.max, step: 1, value: p[f.key] }), out = h('output', { text: p[f.key] + f.unit }), first = true;
                sl.addEventListener('input', function () { if (first) { A.snapshot(); first = false; } e.params = L.params(e); e.params[f.key] = +sl.value; out.textContent = sl.value + f.unit; live(e); A.redraw(); }); sl.addEventListener('change', function () { A.changed(); });
                g.push(r.row(f.label, h('div', { class: 'Elec_Slide' }, [sl, out]))); return;
            }
            var ctl = f.opts ? r.sel(f.opts, f.bool ? (p[f.key] ? '1' : '0') : String(p[f.key]), function (v) { set(f.key, f.bool ? v === '1' : f.num ? +v : v); }) : val(function () { return p[f.key]; }, function (v) { set(f.key, f.max != null ? Math.min(f.max, v) : v); }, f.min);
            var w = r.row(f.label + (f.unit ? ' (' + f.unit + ')' : ''), ctl); if (f.tip) w.title = f.tip; g.push(w);
        });
        if (e.kind === 'generator') { var on = L.shaftName(e); info('Turned by', on || 'its own engine'); var w = p.rpm * TAU / 60; if (!on) { info('Peak voltage', L.si(S.genK(p) * w, 'V')); if (p.output === 'ac') info('Frequency', L.si(p.rpm / 60, 'Hz')); } }
        if (m.mag && A.mag) A.mag.info(e, info, p);
        if (m.nuc) A.nuc.info(e, info, p, g, r);
        if (e.kind === 'transformer') { info('Turns ratio', '1 : ' + +(p.ns / p.np).toPrecision(3)); info('120 V AC becomes', L.si(120 * p.ns / p.np, 'V')); }
        if (e.kind === 'pot') info('Pin 1 to wiper', L.si(p.ohms * p.wiper / 100, '\u03a9'));
        if (e.kind === 'heater') info('At 120 V', L.si(14400 / p.ohms, 'W'));
        if (e.kind === 'motor') info('Turns', L.shaftName(e) || 'freely');
        if (e.kind === 'solar') { info('Area used', +L.panelArea(e).toPrecision(3) + ' m\u00b2'); info('Current in full sun', L.si(S.solarI(p, L.panelArea(e), 1000), 'A')); }
        g.push(h('div', { class: 'Empty_Note', text: m.note })); r.group(m.name, g);
        var turn = h('button', { class: 'Button', text: 'Turn 90\u00b0' }), real = h('button', { class: 'Button', text: 'Real size' }), swap = h('button', { class: 'Button', text: 'Flip' });
        var ed = function (f) { return function () { A.snapshot(); f(); A.changed(); A.setSel([e]); }; };
        turn.addEventListener('click', ed(function () { e.rot = (e.rot || 0) + Math.PI / 2; })); real.addEventListener('click', ed(function () { e.s = 1; })); swap.addEventListener('click', ed(function () { e.rot = (e.rot || 0) + Math.PI; e.flip = !e.flip; }));
        r.group('Size and direction', [r.row('Width', r.len(e, function () { return m.w * e.s; }, function (v) { if (v > 0) e.s = v / m.w; })), r.row('Angle', r.num(e, function () { return G.deg(e.rot || 0); }, function (v) { e.rot = G.rad(v); })), h('div', { class: 'Joint_Apply' }, [turn, swap, real])]);
    };
    L.worldRows = function (r) {
        if (!L.any()) return;
        var W = P.world(), n = function (label, k, d, min) { return r.row(label, r.num(W, function () { return W[k] != null ? +W[k] : d; }, function (v) { if (v >= min) W[k] = v; })); };
        r.group('Electricity', [n('Sunlight (W/m\u00b2)', 'sun', 1000, 0), n('Air temperature (\u00b0C)', 'air', 20, -273)]);
    };
    L.sim = function () { return sim; };
})(window.EdgeCAD, window.E);
