/* Xuan CAD 3D: the SketchUp tools. Each is one round of asking for places (T.pt in three.js) and one change of the model.
   Push/Pull, Offset, Follow Me and Make 3D also take the closed shapes of the 2D drawing (T.areas). */
(function (A, E, G, K) {
    'use strict';
    var T = A.three, V = K.V, X = K.X, UI = A.ui, TAU = Math.PI * 2, tool = T.define, COL = T.COL, len = T.len, L = T.line, ring = T.ring, path = T.path, mine = T.mine, ctx = T.open, inst = T.inst, WHITE = '#e8edf5', GRAY = '#9aa3b2', DASH = [4, 4], h = UI.h;
    var number = function (t) { return /^-?[\d.]+$/.test(t) ? parseFloat(t) : NaN; }, typedLen = function (t) { var v = A.units.parse(t); return isFinite(v) ? { d: v } : null; };

    // ================= drawing =================
    var segs = function (pts, closed, more) { var o = []; for (var i = 0; i < pts.length - (closed ? 0 : 1); i++) o.push(Object.assign({ a: pts[i], b: pts[(i + 1) % pts.length] }, more)); return o; };
    T.drawIn = function (list, plane) { // places in the world. Gives how many faces were added
        var n0 = T.mesh().f.length, pl = plane ? K.planeOf(V.norm(T.dirL(plane.n)), T.toL(plane.p)) : null;
        T.edit(function (m) { K.draw(m, list.map(function (s) { return Object.assign({}, s, { a: T.toL(s.a), b: T.toL(s.b) }); }), { plane: pl }); }); return T.mesh().f.length - n0;
    };
    var frame = function (n) { var ax = T.axes(); return Math.abs(V.dot(n, ax.z)) > 0.9999 ? { u: ax.x, v: ax.y } : K.basis(n); };
    var onSheet = function (p) { var s = T.sheet(); return !T.hide2 && !T.model().flat && Math.abs(V.dot(s.n, p)) < 0.01 && A.doc.ents.some(function (e) { return !e.human && A.visible(e); }); };
    function planeAt(q) { // the plane a flat shape is drawn in when it starts at q
        var ax = T.axes(), n = T.lock && ax[T.lock] ? ax[T.lock] : q.face || q.k === 'face' ? q.n : q.ent || (q.point && q.k !== 'origin' && onSheet(q.p)) ? T.sheet().n : q.n || ax.z; return { p: q.p, n: n[2] < -0.999 ? V.mul(n, -1) : n };
    }
    // ================= sketching, like Autodesk Inventor =================
    // Every shape shows its sizes in boxes next to it. Type in one, Tab goes to the next, Enter places the shape; a typed size is held while
    // the pointer sets the rest. fields(hit) gives the boxes, adjust(hit, held) moves the pointer's place to fit the held sizes.
    T.boxes = (function () {
        var box = null, req = null, list = [], at = 0, B = {};
        var drop = function () { if (box) box.remove(); box = null; req = null; list = []; at = 0; };
        var read = function (f) { var t = f.inp.value.trim(), v = f.ang ? (/^-?[\d.]+$/.test(t.replace('\u00b0', '')) ? parseFloat(t) : NaN) : A.units.parse(t); return isFinite(v) ? v : null; };
        var show = function (f) { return f.ang ? Math.abs(f.v).toFixed(1) + '\u00b0' : f.plain ? String(f.v) : len(Math.abs(f.v)); };
        var go = function (i) { at = (i + list.length) % list.length; list.forEach(function (f, k) { f.el.classList.toggle('On', k === at); }); list[at].inp.focus(); list[at].inp.select(); };
        B.held = function (o, hit) { var l = {}, any = false; list.forEach(function (f) { if (f.own) { var v = read(f); if (v != null) { l[f.k] = v; any = true; } } }); return any && hit && hit.p ? Object.assign(o.adjust(Object.assign({}, hit), l), { held: true }) : hit; };
        var enter = function () { T.again(); var q = T.hit; if (A.req === req && q && q.p) A.finishReq(q); };
        function make(o, fs) {
            drop(); req = A.req; box = h('div', { class: 'V3_Boxes' }); list = fs.map(function (f, i) {
                var inp = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': f.name || f.label || f.k, inputmode: A.units.imperial() ? 'text' : 'decimal' }), el = h('label', { class: i ? '' : 'On' }, [f.label ? h('span', { text: f.label }) : null, inp]), z = { k: f.k, ang: f.ang, inp: inp, el: el, own: false };
                inp.addEventListener('focus', function () { at = list.indexOf(z); list.forEach(function (q) { q.el.classList.toggle('On', q === z); }); setTimeout(function () { if (!z.own) inp.select(); }, 0); }); inp.addEventListener('input', function () { z.own = inp.value.trim() !== ''; el.classList.toggle('Held', z.own); T.again(); });
                inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); enter(); } else if (e.key === 'Tab') { e.preventDefault(); go(at + (e.shiftKey ? -1 : 1)); } else if (e.key === 'Escape') { inp.blur(); A.cancel(); } }); box.appendChild(el); return z;
            }); document.getElementById('viewport').appendChild(box);
        }
        B.place = function () { // on every picture
            var o = A.req && A.req.kind === 'p3' ? A.req.opts : null, q = T.hit, fs = null; if (!o || !o.fields || !T.on) { drop(); return; } if (q && q.p && A.mouse.inside) { try { fs = o.fields(q); } catch (e) { fs = null; } } if (req !== A.req) { if (!fs) { drop(); return; } make(o, fs); } if (!fs) return;
            box.classList.toggle('Touch', A.mouse.touch); // a mouse clicks through the boxes, a finger can tap them
            var k = A.canvas, used = []; list.forEach(function (z, i) { var f = fs[i]; if (!f) return; z.v = f.v; if (!z.own) { var t = show({ v: f.v, ang: z.ang }); if (z.inp.value !== t) { var foc = document.activeElement === z.inp; z.inp.value = t; if (foc) z.inp.select(); } } z.inp.style.width = Math.max(5, z.inp.value.length + 1) + 'ch'; var p = T.project(f.at), w = z.el.offsetWidth, x = Math.max(6, Math.min(k.clientWidth - w - 60, p.x - w / 2)), y = Math.max(60, Math.min(k.clientHeight - 130, p.y - 15)); if (Math.abs(p.x - A.mouse.sx) < w / 2 + 14 && Math.abs(p.y - A.mouse.sy) < 26) y = A.mouse.sy - 50; used.forEach(function (u) { if (Math.abs(u.x - x) < w + 6 && Math.abs(u.y - y) < 34) y = u.y + 36; }); used.push({ x: x, y: y }); z.el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'; });
        };
        B.key = function (e) { if (!list.length || e.ctrlKey || e.metaKey || e.altKey) return false; if (e.key === 'Tab') { e.preventDefault(); go(document.activeElement === list[at].inp ? at + 1 : at); return true; } if (/^[\d.\-]$/.test(e.key)) { var z = list[at]; z.inp.focus(); z.inp.select(); return true; } return false; }; // the key itself lands in the box
        A.on('prompt', function (r) { if (!r || r !== req) drop(); }); return B;
    })();
    T.roundOf = function (hit) { // the circle or arc that a curved edge is a part of, in the world
        var q = hit.q, c = hit.edge && hit.edge.c, P = q.b.P; return c ? T.centerOf(q.mesh.e.filter(function (e) { return e.c === c; }).map(function (e) { return [P[e.a], P[e.b]]; })) : null;
    };
    var RAD = Math.PI / 180, keepPlane = function (a) { return T.lock && T.axes()[T.lock] ? { p: a.p, n: T.axes()[T.lock], k: 'face' } : a; }, snapAng = function (a) { var s = 15 * RAD, k = Math.round(a / s) * s; return Math.abs(a - k) < 0.02 ? k : a; };
    function sheetOf(a) { // the sketch plane of a shape that starts at a: { p, n, u, v } and back and forth to it
        var pl = planeAt(a), B = frame(pl.n); return { p: a.p, n: pl.n, to: function (p) { var d = V.sub(p, a.p); return [V.dot(d, B.u), V.dot(d, B.v)]; }, at: function (x, y) { return V.mad(V.mad(a.p, B.u, x), B.v, y); } };
    }
    var nsides = K.round, circlePts = function (S, c, r) { var k = nsides(r), o = [], i, t; for (i = 0; i < k; i++) { t = i * TAU / k; o.push(S.at(c[0] + r * Math.cos(t), c[1] + r * Math.sin(t))); } return o; };
    var curve = function (S, f, k) { var o = []; for (var i = 0; i <= k; i++) { var q = f(i / k); o.push(S.at(q[0], q[1])); } return o; }, arcOf = function (S, c, r, a, sw) { return curve(S, function (t) { return [c[0] + r * Math.cos(a + sw * t), c[1] + r * Math.sin(a + sw * t)]; }, Math.max(6, Math.ceil(Math.abs(sw) / TAU * nsides(r)))); };
    var D2 = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }, A2 = function (a, b) { return Math.atan2(b[1] - a[1], b[0] - a[0]); }, M2 = function (a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }, sgn = function (v) { return v < 0 ? -1 : 1; };

    tool('3DLINE', ['L3', '3DPOLY'], 'Line', async function () {
        var a = await T.pt('Line: click the start point'); if (!a) return false; T.busy = true; a = keepPlane(a); var first = a.p, last = a.p, n = 0;
        for (;;) {
            var S = sheetOf(Object.assign({}, a, { p: last })), flat = function (q) { return Math.abs(V.dot(V.sub(q.p, last), S.n)) < 0.01; }, b = await T.pt('Click the next point, or type its length, Tab for the angle', { base: last, keywords: n > 1 ? ['Close'] : [],
                fields: function (q) { var d = V.sub(q.p, last), w = S.to(q.p); return [{ k: 'l', name: 'Length', v: V.len(d), at: V.lerp(last, q.p, 0.5) }, { k: 'a', name: 'Angle', ang: true, v: flat(q) ? Math.atan2(w[1], w[0]) / RAD : 90, at: V.lerp(last, q.p, 0.12) }]; },
                adjust: function (q, l) { var d = V.sub(q.p, last), L0 = V.len(d), w = S.to(q.p), t, r = l.l != null ? l.l : L0; if (l.a != null) { t = Math.abs(l.a) * RAD * (l.a < 0 || (flat(q) && w[1] < 0) ? -1 : 1); q.p = S.at(r * Math.cos(t), r * Math.sin(t)); q.k = 'plane'; } else if (L0 > 1e-9) q.p = V.mad(last, V.mul(d, 1 / L0), r); return q; },
                preview: function (q) { return { lines: [L(last, q.p, T.isAxis(q.k) ? COL[q.k] : WHITE, 2)] }; } });
            if (!b) return true; var p = b.kw ? first : b.p; if (V.dist(p, last) < K.EPS * 2) return true;
            var made = T.drawIn([{ a: last, b: p }]); n++; last = p; if (b.kw || V.dist(p, first) < K.EPS * 2 || made > 0) return true; // a closed loop ends the line
        }
    });
    // two places that set a box. center: the first one is its middle
    function rectangle(name, al, label, center) {
        tool(name, al, label, async function () {
            var a = await T.pt(label + ': click the ' + (center ? 'center' : 'first corner')); if (!a) return false; T.busy = true; a = keepPlane(a); var S = sheetOf(a), m = center ? 2 : 1, pts = function (w) { var x0 = center ? -w[0] : 0, y0 = center ? -w[1] : 0; return [[x0, y0], [w[0], y0], [w[0], w[1]], [x0, w[1]]].map(function (q) { return S.at(q[0], q[1]); }); };
            var b = await T.pt('Click the ' + (center ? 'corner' : 'other corner') + ', or type the width, Tab, the height', { base: a.p, plane: S, typed: function (t) { var s = t.split(',').map(A.units.parse); return s.length === 2 && s.every(isFinite) ? s : null; },
                fields: function (q) { var w = S.to(q.p), x0 = center ? -w[0] : 0, y0 = center ? -w[1] : 0; return [{ k: 'w', name: 'Width', v: Math.abs(w[0]) * m, at: S.at((x0 + w[0]) / 2, y0) }, { k: 'h', name: 'Height', v: Math.abs(w[1]) * m, at: S.at(x0, (y0 + w[1]) / 2) }]; },
                adjust: function (q, l) { var w = S.to(q.p); q.p = S.at(l.w != null ? l.w / m * sgn(w[0]) : w[0], l.h != null ? l.h / m * sgn(w[1]) : w[1]); return q; }, preview: function (q) { return { lines: ring(pts(S.to(q.p)), COL.face, 2) }; } });
            if (!b) return true; var w = b.typed ? [b.typed[0] / m, b.typed[1] / m] : S.to(b.p); if (Math.abs(w[0]) < 0.01 || Math.abs(w[1]) < 0.01) return true; T.drawIn(segs(pts(w), true), S); return true;
        });
    }
    rectangle('3DRECT', ['R3'], 'Rectangle', false); rectangle('3DRECTCENTER', [], 'Center Rectangle', true);
    // one side with its direction, then how wide. slot: with round ends
    function sided(name, label, slot) {
        tool(name, [], label, async function () {
            var a = await T.pt(label + ': click the ' + (slot ? 'center of one end' : 'first corner')); if (!a) return false; T.busy = true; a = keepPlane(a); var S = sheetOf(a), b = await T.pt('Click the ' + (slot ? 'center of the other end' : 'second corner') + ', or type the length, Tab, the angle', { base: a.p, plane: S, fields: function (q) { var w = S.to(q.p); return [{ k: 'l', name: 'Length', v: D2([0, 0], w), at: S.at(w[0] / 2, w[1] / 2) }, { k: 'a', name: 'Angle', ang: true, v: A2([0, 0], w) / RAD, at: S.at(w[0] * 0.12, w[1] * 0.12) }]; }, adjust: function (q, l) { var w = S.to(q.p), r = l.l != null ? l.l : D2([0, 0], w), t = l.a != null ? Math.abs(l.a) * RAD * (l.a < 0 || w[1] < 0 ? -1 : 1) : A2([0, 0], w); q.p = S.at(r * Math.cos(t), r * Math.sin(t)); return q; }, preview: function (q) { return { lines: [L(a.p, q.p, COL.face, 2)] }; } }); if (!b) return true;
            var e = S.to(b.p), len1 = D2([0, 0], e), t = A2([0, 0], e), u = [Math.cos(t), Math.sin(t)], v = [-u[1], u[0]], off = function (p) { var w = S.to(p); return w[0] * v[0] + w[1] * v[1]; }; if (len1 < 0.01) return true;
            var shape = function (d) { if (!slot) return segs([[0, 0], e, [e[0] + v[0] * d, e[1] + v[1] * d], [v[0] * d, v[1] * d]].map(function (q) { return S.at(q[0], q[1]); }), true); var r = Math.max(0.01, Math.abs(d)), one = arcOf(S, e, r, t - Math.PI / 2, Math.PI), two = arcOf(S, [0, 0], r, t + Math.PI / 2, Math.PI); return segs(one, false, { c: 1 }).concat([{ a: one[one.length - 1], b: two[0] }], segs(two, false, { c: 2 }), [{ a: two[two.length - 1], b: one[0] }]); };
            var c = await T.pt('Click the width, or type it', { base: a.p, plane: S, fields: function (q) { var d = off(q.p); return [{ k: 'w', name: 'Width', v: slot ? 2 * Math.abs(d) : Math.abs(d), at: S.at(e[0] / 2 + v[0] * d / 2, e[1] / 2 + v[1] * d / 2) }]; }, adjust: function (q, l) { var w = S.to(q.p), d = off(q.p), k = l.w / (slot ? 2 : 1) * sgn(d) - d; q.p = S.at(w[0] + v[0] * k, w[1] + v[1] * k); return q; }, preview: function (q) { return { lines: shape(off(q.p)).map(function (z) { return L(z.a, z.b, COL.face, 2); }) }; } }); if (!c || Math.abs(off(c.p)) < 0.01) return true; T.drawIn(shape(off(c.p)), S); return true;
        });
    }
    sided('3DRECT3P', '3-Point Rectangle', false); sided('3DSLOT', 'Slot', true);
    tool('3DCIRCLE', ['C3'], 'Circle', async function () {
        var a = await T.pt('Circle: click the center  (arrow keys pick the plane)'); if (!a) return false; T.busy = true; a = keepPlane(a); var S = sheetOf(a), R = function (q) { return V.dist(a.p, q.p); };
        var b = await T.pt('Click the size, or type the diameter', { base: a.p, plane: S, fields: function (q) { return [{ k: 'd', label: '\u2300', name: 'Diameter', v: 2 * R(q), at: V.lerp(a.p, q.p, 0.5) }]; }, adjust: function (q, l) { var w = S.to(q.p), t = D2([0, 0], w) > 1e-9 ? A2([0, 0], w) : 0, r = Math.abs(l.d) / 2; q.p = S.at(r * Math.cos(t), r * Math.sin(t)); return q; }, typed: function (t) { var v = A.units.parse(t); return v > 0 ? { r: v / 2 } : null; }, preview: function (q) { return { lines: ring(circlePts(S, [0, 0], R(q)), COL.face, 2).concat([L(a.p, q.p, GRAY, 1, DASH)]) }; } });
        if (!b) return true; var r = b.typed ? b.typed.r : R(b); if (r < 0.01) return true; T.drawIn(segs(circlePts(S, [0, 0], r), true, { c: 1 }), S); T.say(len(2 * r), 'Diameter'); return true;
    });
    var circ3 = function (p, q, r) { var o = G.circle3({ x: p[0], y: p[1] }, { x: q[0], y: q[1] }, { x: r[0], y: r[1] }); return o && o.r < 1e8 ? { c: [o.x, o.y], r: o.r } : null; };
    tool('3DCIRCLE3P', [], '3-Point Circle', async function () {
        var a = await T.pt('3-Point Circle: click the first point'); if (!a) return false; T.busy = true; a = keepPlane(a); var S = sheetOf(a), b = await T.pt('Click the second point', { base: a.p, plane: S, preview: function (q) { return { lines: [L(a.p, q.p, GRAY, 1, DASH)] }; } }); if (!b) return true; var at = function (q) { return circ3([0, 0], S.to(b.p), S.to(q.p)); };
        var c = await T.pt('Click the third point', { base: a.p, plane: S, preview: function (q) { var o = at(q); return { lines: o ? ring(circlePts(S, o.c, o.r), COL.face, 2) : [], tip: o ? '\u2300 ' + len(2 * o.r) : '' }; } }), o = c && at(c); if (o) T.drawIn(segs(circlePts(S, o.c, o.r), true, { c: 1 }), S); return true;
    });
    tool('3DELLIPSE', ['EL3'], 'Ellipse', async function () {
        var a = await T.pt('Ellipse: click the center'); if (!a) return false; T.busy = true; a = keepPlane(a); var S = sheetOf(a), t = 0, rx = 0, pts = function (ry) { var k = nsides(Math.max(rx, ry)), o = curve(S, function (i) { var x = rx * Math.cos(i * TAU), y = ry * Math.sin(i * TAU); return [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]; }, k); o.pop(); return o; }, pull = function (q, r) { var w = S.to(q.p), z = A2([0, 0], w); q.p = S.at(r * Math.cos(z), r * Math.sin(z)); return q; };
        var b = await T.pt('Click the end of the first axis, or type its length', { base: a.p, plane: S, fields: function (q) { return [{ k: 'd', name: 'First axis', v: 2 * V.dist(a.p, q.p), at: V.lerp(a.p, q.p, 0.5) }]; }, adjust: function (q, l) { return pull(q, l.d / 2); }, preview: function (q) { return { lines: [L(a.p, q.p, COL.face, 2)] }; } }); if (!b) return true; var e = S.to(b.p); rx = D2([0, 0], e); t = A2([0, 0], e); if (rx < 0.01) return true;
        var ry = function (q) { var w = S.to(q.p); return Math.abs(-w[0] * Math.sin(t) + w[1] * Math.cos(t)); }, side = function (r) { return S.at(-r * Math.sin(t), r * Math.cos(t)); }, c = await T.pt('Click the size of the other axis, or type its length', { base: a.p, plane: S, fields: function (q) { return [{ k: 'd', name: 'Second axis', v: 2 * ry(q), at: side(ry(q) / 2) }]; }, adjust: function (q, l) { q.p = side(l.d / 2); return q; }, preview: function (q) { return { lines: ring(pts(Math.max(0.01, ry(q))), COL.face, 2) }; } }); if (c && ry(c) > 0.01) T.drawIn(segs(pts(ry(c)), true, { c: 1 }), S); return true;
    });
    tool('3DPOLYGON', ['POL3'], 'Polygon', async function () {
        var k = A.settings.polygonSides, a; for (;;) { a = await T.pt('Polygon: click the center  (' + k + ' sides)', { keywords: ['Sides'], preview: function (q) { return { lines: ring(K.circle(q.p, planeAt(q).n, 26 / T.pxAt(q.p), k), COL.face, 1.5) }; } }); if (!a) return false; if (!a.kw) break; var n = await A.getNumber('Number of sides', { plain: true, def: k, tapDef: true }); if (n) { k = Math.max(3, Math.min(120, Math.round(n))); A.settings.polygonSides = k; A.saveSettings(); } }
        T.busy = true; a = keepPlane(a); var S = sheetOf(a), pts = function (w) { var r = D2([0, 0], w), t = A2([0, 0], w), o = []; for (var i = 0; i < k; i++) o.push(S.at(r * Math.cos(t + i * TAU / k), r * Math.sin(t + i * TAU / k))); return o; };
        var b = await T.pt('Click a corner, or type the size across, Tab, the angle', { base: a.p, plane: S, fields: function (q) { var w = S.to(q.p); return [{ k: 'd', label: '\u2300', name: 'Size across', v: 2 * D2([0, 0], w), at: S.at(w[0] / 2, w[1] / 2) }, { k: 'a', name: 'Angle', ang: true, v: A2([0, 0], w) / RAD, at: S.at(w[0] * 0.1, w[1] * 0.1) }]; }, adjust: function (q, l) { var w = S.to(q.p), r = l.d != null ? l.d / 2 : D2([0, 0], w), t = l.a != null ? l.a * RAD : A2([0, 0], w); q.p = S.at(r * Math.cos(t), r * Math.sin(t)); return q; }, preview: function (q) { return { lines: ring(pts(S.to(q.p)), COL.face, 2) }; } });
        if (b && V.dist(a.p, b.p) > 0.01) T.drawIn(segs(pts(S.to(b.p)), true), S); return true;
    });
    // ---------- arcs ----------
    function bowed(p, q, m) { var o = circ3(p, m, q); if (!o) return null; var a = A2(o.c, p), e = A2(o.c, q), w = A2(o.c, m), up = function (x) { return ((x % TAU) + TAU) % TAU; }, sw = up(e - a); if (up(w - a) > sw) sw -= TAU; return { c: o.c, r: o.r, a: a, sw: sw }; }
    tool('3DARC', ['A3'], 'Arc', async function () {
        var a = await T.pt('Arc: click the start point'); if (!a) return false; T.busy = true; a = keepPlane(a); var S = sheetOf(a), b = await T.pt('Click the end point, or type how far', { base: a.p, plane: S, fields: function (q) { return [{ k: 'l', name: 'Length', v: V.dist(a.p, q.p), at: V.lerp(a.p, q.p, 0.5) }]; }, adjust: function (q, l) { var w = S.to(q.p), t = A2([0, 0], w); q.p = S.at(l.l * Math.cos(t), l.l * Math.sin(t)); return q; }, preview: function (q) { return { lines: [L(a.p, q.p, WHITE, 1.5)] }; } }); if (!b) return true; var e = S.to(b.p), half = D2([0, 0], e) / 2; if (half < 0.01) return true;
        var mid = M2([0, 0], e), t = A2([0, 0], e), v = [-Math.sin(t), Math.cos(t)], bow = function (q) { var w = S.to(q.p); return bowed([0, 0], e, w); };
        var c = await T.pt('Click a point on the arc, or type the radius', { base: S.at(mid[0], mid[1]), plane: S, fields: function (q) { var o = bow(q); return [{ k: 'r', label: 'R', name: 'Radius', v: o ? o.r : half, at: q.p }]; }, adjust: function (q, l) { var w = S.to(q.p), g = (w[0] - mid[0]) * v[0] + (w[1] - mid[1]) * v[1], r = Math.max(half, l.r), z = Math.sqrt(Math.max(0, r * r - half * half)), d = (Math.abs(g) > half ? r + z : r - z) * sgn(g); q.p = S.at(mid[0] + v[0] * d, mid[1] + v[1] * d); return q; }, preview: function (q) { var o = bow(q); return { lines: o ? path(arcOf(S, o.c, o.r, o.a, o.sw), COL.face, 2) : [L(a.p, b.p, WHITE, 1.5)] }; } }), o = c && bow(c); if (o) { var l = arcOf(S, o.c, o.r, o.a, o.sw); l[0] = a.p; l[l.length - 1] = b.p; T.drawIn(segs(l, false, { c: 1 }), S); T.say(len(o.r), 'Radius'); } return true;
    });
    tool('3DARCCENTER', [], 'Center Arc', async function () {
        var a = await T.pt('Center Arc: click the center'); if (!a) return false; T.busy = true; a = keepPlane(a); var S = sheetOf(a), b = await T.pt('Click where the arc starts, or type the radius', { base: a.p, plane: S, fields: function (q) { return [{ k: 'r', label: 'R', name: 'Radius', v: V.dist(a.p, q.p), at: V.lerp(a.p, q.p, 0.5) }]; }, adjust: function (q, l) { var t = A2([0, 0], S.to(q.p)); q.p = S.at(l.r * Math.cos(t), l.r * Math.sin(t)); return q; }, preview: function (q) { return { lines: ring(circlePts(S, [0, 0], V.dist(a.p, q.p)), GRAY, 1).concat([L(a.p, q.p, WHITE, 1.5)]) }; } }); if (!b) return true; var e = S.to(b.p), r = D2([0, 0], e), t0 = A2([0, 0], e), sw = 0, last = 0; if (r < 0.01) return true;
        var turn = function (q) { var d = A2([0, 0], S.to(q.p)) - t0; d -= TAU * Math.round((d - last) / TAU); if (Math.abs(d) > TAU) d -= TAU * sgn(d); return q.point || q.held ? d : snapAng(d); }, c = await T.pt('Click where the arc ends, or type the angle', { base: a.p, plane: S, fields: function (q) { return [{ k: 'a', name: 'Angle', ang: true, v: turn(q) / RAD, at: S.at(r * 0.6 * Math.cos(t0 + sw / 2), r * 0.6 * Math.sin(t0 + sw / 2)) }]; }, adjust: function (q, l) { var z = Math.min(359, Math.abs(l.a)) * RAD * (l.a < 0 || last < 0 ? -1 : 1); last = z; q.p = S.at(r * Math.cos(t0 + z), r * Math.sin(t0 + z)); return q; }, live: function (q) { sw = last = turn(q); }, preview: function (q) { return { lines: path(arcOf(S, [0, 0], r, t0, sw), COL.face, 2).concat([L(a.p, b.p, GRAY, 1, DASH), L(a.p, q.p, GRAY, 1, DASH)]) }; } }); if (c && Math.abs(sw) > 1e-3) T.drawIn(segs(arcOf(S, [0, 0], r, t0, sw), false, { c: 1 }), S); return true;
    });
    tool('3DARCTANGENT', [], 'Tangent Arc', async function () {
        var dir = null, a = await T.pt('Tangent Arc: click the end of a line or arc'); if (!a) return false; T.baked().forEach(function (q) { var P = q.b.P; q.mesh.e.forEach(function (e) { if (dir || e.s) return; if (V.dist(P[e.a], a.p) < 0.01) dir = V.sub(P[e.a], P[e.b]); else if (V.dist(P[e.b], a.p) < 0.01) dir = V.sub(P[e.b], P[e.a]); }); }); if (!dir) { A.toast('Start on the end of a line or arc', 'warn'); return true; } T.busy = true; a = keepPlane(a); var S = sheetOf(a), d0 = V.norm(dir);
        if (Math.abs(V.dot(d0, S.n)) > 0.01) { var ax = T.axes(), k = ['y', 'x', 'z'].filter(function (z) { return Math.abs(V.dot(ax[z], d0)) < 0.01; })[0]; if (!k) { A.toast('That line is not in a flat plane with the axes', 'warn'); return true; } S = sheetOf({ p: a.p, n: ax[k], k: 'face' }); }
        var w0 = S.to(V.add(a.p, d0)), t = A2([0, 0], w0), m = [-Math.sin(t), Math.cos(t)], make = function (q) { var w = S.to(q.p), g = w[0] * m[0] + w[1] * m[1], l2 = w[0] * w[0] + w[1] * w[1]; if (Math.abs(g) < 1e-6 * Math.sqrt(l2) || l2 < 1e-4) return null; var R = l2 / (2 * g), c = [m[0] * R, m[1] * R], r = Math.abs(R), s = A2(c, [0, 0]), z = (((A2(c, w) - s) * sgn(R)) % TAU + TAU) % TAU; return { c: c, r: r, a: s, sw: z * sgn(R) }; };
        var b = await T.pt('Click the end of the arc', { base: a.p, plane: S, preview: function (q) { var o = make(q); return { lines: o ? path(arcOf(S, o.c, o.r, o.a, o.sw), COL.face, 2) : [L(a.p, q.p, WHITE, 1.5)], tip: o ? 'R ' + len(o.r) : '' }; } }), o = b && make(b); if (o) { var l = arcOf(S, o.c, o.r, o.a, o.sw); l[0] = a.p; l[l.length - 1] = b.p; T.drawIn(segs(l, false, { c: 1 }), S); } return true;
    });
    tool('3DSPLINE', ['SPL3'], 'Spline', async function () {
        var a = await T.pt('Spline: click the first point'); if (!a) return false; T.busy = true; a = keepPlane(a); var S = sheetOf(a), got = [{ x: 0, y: 0 }], closed = false, smooth = function (l, c) { return G.splinePoints(l, c, 16).map(function (p) { return S.at(p.x, p.y); }); };
        for (;;) { var b = await T.pt('Click the next point. Enter finishes', { base: S.at(got[got.length - 1].x, got[got.length - 1].y), plane: S, keywords: got.length > 2 ? ['Close'] : [], preview: function (q) { var w = S.to(q.p); return { lines: path(smooth(got.concat([{ x: w[0], y: w[1] }]), false), COL.face, 2) }; } }); if (!b) break; if (b.kw || (got.length > 2 && V.dist(b.p, a.p) < K.EPS * 2)) { closed = true; break; } var w = S.to(b.p); got.push({ x: w[0], y: w[1] }); }
        if (got.length < 2) return true; var l = smooth(got, closed); if (closed && V.dist(l[0], l[l.length - 1]) < 0.01) l.pop(); T.drawIn(segs(l, closed, { c: 1 }), S); return true;
    });
    tool('3DFREEHAND', [], 'Freehand', async function () {
        var got = [], pl, r = await T.pt('Freehand: hold and draw. End where you began to make a face', { stroke: true, begin: function (q) { if (!q.p) return; got = [q.p]; pl = planeAt(q); }, more: function (x, y) { var p = pl && T.onPlane(T.ray(x, y), pl.p, pl.n); if (p && V.dist(p, got[got.length - 1]) * T.pxAt(p) > 5) got.push(p); }, preview: function () { return { lines: path(got, COL.face, 2) }; } });
        if (!r) return false; if (got.length < 2) return true; var closed = got.length > 4 && V.dist(got[0], got[got.length - 1]) * T.pxAt(got[0]) < 18; if (closed) got.pop(); T.drawIn(segs(got, closed, { c: 1 }), pl); return true;
    });

    // ================= the 2D drawing as areas =================
    var flat2 = function (e) { return !e.human && (/^(line|circle|arc|pline|ellipse|spline)$/.test(e.type) || (e.type === 'hatch' && e.pattern === 'SOLID')); }, to3 = function (p) { return T.to3({ x: p[0], y: p[1] }); }, area = { key: '', A: null };
    T.areas = function () { var k = T.ver + '|' + A.doc.uid, s = []; if (area.key === k) return area.A; A.doc.ents.forEach(function (e) { if (flat2(e) && A.visible(e)) T.outline(e, s); }); area = { key: k, A: K.areas(s) }; return area.A; };
    T.cellAt = function (x, y, hf) { // the closed area of the 2D drawing under the pointer, unless a face is in front of it
        if (T.hide2 || !A.doc.ents.some(flat2)) return null; var s = T.sheet(), p = T.onPlane(T.ray(x, y), s.o, s.n), z, q, c; if (!p) return null; z = T.project(p).z; if (hf && hf.z <= z * (1 + 1e-5) + 1e-3) return null;
        q = T.to2(p); c = K.cellAt(T.areas(), [q.x, q.y]); return c ? { c: c, A: T.areas(), p: p, n: s.n } : null;
    };
    var cellHot = function (z) { var ls = [z.c.o].concat(z.c.h).map(function (l) { return l.map(function (i) { return z.A.pts[i]; }); }), all = [].concat.apply([], ls); return { k: 'area', tri: K.triangles(ls).map(function (i) { return to3(all[i]); }) }; };
    function flatAt(x, y) { // a face of the model or a closed 2D shape, as a flat outline with a direction
        var hf = T.pick(x, y, mine), z = T.cellAt(x, y, hf); if (z) { T.hot = cellHot(z); return { cell: z, p: z.p, n: z.n, rims: K.cellRims(z.A, z.c, to3) }; } if (!hf) { T.hot = null; return null; }
        T.hot = { k: 'face', face: hf.face, hit: hf }; return { face: hf.face, p: hf.p, n: hf.fn, rims: K.loops(hf.face).map(function (l) { return K.rim({ v: hf.q.b.P, e: hf.q.mesh.e }, l); }) };
    }

    // ================= push and pull =================
    async function radius(W, m0) { // the side of a cylinder or a round hole: its diameter changes, like Press/Pull in Inventor
        var cy = K.cylinder(m0, null, W.face); if (!cy) { A.toast('Only flat faces and whole round sides can be pulled', 'warn'); return true; } T.busy = true; T.hot = null; var sc = ctx() ? V.len(T.dirL(W.n)) : 1, c = T.toW(cy.c), ax = V.norm(V.sub(T.toW(V.add(cy.c, cy.n)), c)), rel = V.sub(W.p, c), out = V.norm(V.mad(rel, ax, -V.dot(rel, ax))), r0 = cy.r / sc, r = r0, o = V.mad(W.p, out, -r0);
        return T.pulling(async function (back) {
            var make = function (v) { var m = K.copy(m0); return K.setRadius(m, cy, v * sc) ? m : null; }, q = await T.pt('Move to set the diameter and click, or type it', { line: { p: o, d: out }, base: o, osnap: false, fields: function () { return [{ k: 'd', label: '\u2300', v: 2 * r, at: V.mad(o, out, r) }]; }, adjust: function (h, l) { if (l.d != null) { h.t = l.d / 2; h.p = V.mad(o, out, h.t); } return h; }, live: function (z) { var m = make(z.t); if (m) { r = z.t; back(); T.setMesh(m); } } });
            back(true); if (!q) return true; var m = make(q.t != null ? q.t : V.dist(q.p, o)); if (!m) { A.toast('That size does not fit', 'warn'); return true; } A.snapshot(); T.setMesh(m); T.done(); T.say(len(2 * r), 'Diameter'); return true;
        });
    }
    tool('3DPUSH', ['PUSHPULL', 'PRESSPULL', 'PP', '3DEXTRUDE'], 'Push/Pull', async function () {
        var W = null, up = false, s = await T.pt('Push/Pull: click a face, or a closed shape of the 2D drawing', { scan: function (x, y) { W = flatAt(x, y); return { p: W && W.p, k: 'scan' }; } }); if (!s) return false;
        if (!W) { var hg = T.pick(A.mouse.sx, A.mouse.sy); A.toast(hg ? 'That face is inside a group. Double-click the group with Select first' : 'Point at a face or at a closed 2D shape', 'warn'); return true; }
        var m0 = T.mesh(), t0 = performance.now(); if (W.face && K.surface(m0, W.face.i).size > 1) return radius(W, m0); T.busy = true; T.hot = null;
        var rims = W.cell && W.rims.map(function (r) { return r.map(function (q) { return { p: T.toL(q.p), c: q.c }; }); }), ln = W.cell && V.norm(K.newell(rims[0].map(function (q) { return q.p; }))), sc = ctx() ? V.len(T.dirL(W.n)) : 1;
        var make = function (d, live) { var m = K.copy(m0); if (Math.abs(d) < 0.005) return { m: m, d: 0 }; if (W.cell) { K.addPrism(m, rims, ln, V.mul(ln, d * sc)); return { m: m, d: d }; } return { d: K.pushPull(m, W.face.i, d * sc, { copy: up, live: live }) / sc, m: m }; };
        return T.pulling(async function (back) {
            var d = 0, seen = null, slow = false, q;
            do {
                q = await T.pt(up ? 'New step: set the distance and click, or type it' : 'Move to set the distance and click, or type it', {
                    line: { p: W.p, d: W.n }, base: W.p, keywords: W.cell ? [] : [up ? 'Move the face' : 'New step'], typed: typedLen, ctrl: function () { up = !up; seen = null; A.toast(up ? 'Push/Pull starts a new step' : 'Push/Pull moves the face'); },
                    live: function (z) { if (z.t === seen) return; d = seen = z.t; if (slow) return; var t = performance.now(), r = make(d, true); d = r.d; T.setMesh(r.m); slow = performance.now() - t > 120; }, // a very big model shows only the outline while it is pulled
                    preview: function () { return { lines: (slow ? [].concat.apply([], W.rims.map(function (r) { return ring(r.map(function (z) { return V.mad(z.p, W.n, d); }), COL.face, 2); })) : []).concat([L(W.p, V.mad(W.p, W.n, d), COL.face, 1, DASH)]), tip: len(Math.abs(d)) }; }
                }); if (q && q.kw) { up = !up; seen = null; }
            } while (q && q.kw);
            back(true); if (!q) return true; var dist = q.typed ? q.typed.d * (d < 0 ? -1 : 1) : d;
            if (!q.typed && Math.abs(dist) * T.pxAt(W.p) < 2) { if (performance.now() - t0 > 450 || !T.lastPush) return true; dist = T.lastPush; } // a double click does the last distance again
            var r = make(dist); if (!r.d) return true; A.snapshot(); T.setMesh(r.m); T.lastPush = r.d; T.done(); T.say(len(Math.abs(r.d))); return true;
        });
    });

    // ================= move, rotate, scale =================
    function grab(w) { // what the tool works on: the selection, or else what is clicked
        if (w && !T.any() && !A.doc.sel.length) T.choose(w, false, 1); var s = T.sel, m = T.mesh(), two = A.selected().filter(A.pickable); if (!T.any() && !two.length) return null;
        return { e: new Set(s.e), f: new Set(s.f), i: Array.from(s.i), n: Array.from(s.n), two: two, m0: m, set: K.touched(m, s.e, s.f) };
    }
    var turnNote = function (n, x) { var o = Object.assign({}, n); ['p', 'a', 'b', 'o'].forEach(function (k) { if (n[k]) o[k] = X.on(x, n[k]); }); ['d', 'n'].forEach(function (k) { if (n[k]) o[k] = V.norm(X.dir(x, n[k])); }); return o; };
    function apply(g, fn, copies, live) { // fn(k): the matrix of step k. copies: how many, 0 changes the thing itself
        var M = T.model(), c = ctx(), loc = function (x) { return c ? X.mul(X.mul(X.inv(c.m), x), c.m) : x; }, sel = { e: new Set(), f: new Set(), i: new Set(), n: new Set() }, x1 = fn(1), k, m, steps = []; for (k = 1; k <= copies; k++) steps.push(fn(k));
        if (g.set.size) {
            m = K.copy(g.m0); if (copies) steps.forEach(function (x) { var r = K.join(m, K.change(K.part(g.m0, g.e, g.f), loc(x))); r.e.forEach(function (i) { sel.e.add(i); }); r.f.forEach(function (i) { sel.f.add(i); }); });
            else { var lx = loc(x1); K.move(m, g.set, function (p) { return X.on(lx, p); }); if (X.det(lx) < 0) m.f.forEach(function (f) { if (f.o.every(function (i) { return g.set.has(i); })) K.flip(f); }); } T.setMesh(m);
        }
        if (g.i.length) { if (copies) steps.forEach(function (x) { g.i.forEach(function (id) { sel.i.add(T.copyInst(inst(id), x).id); }); }); else M.insts = M.insts.map(function (i) { return g.i.indexOf(i.id) < 0 ? i : Object.assign({}, i, { m: X.mul(x1, i.m) }); }); }
        if (g.n.length) { var of = M.notes.filter(function (n) { return g.n.indexOf(n.id) >= 0; }); if (copies) steps.forEach(function (x) { of.forEach(function (n) { if (n.t === 'sec') return; var o = turnNote(n, x); o.id = T.newId('n'); M.notes = M.notes.concat(o); sel.n.add(o.id); }); }); else M.notes = M.notes.map(function (n) { return of.indexOf(n) < 0 ? n : turnNote(n, x1); }); }
        if (live) return; // 2D objects stay in their own plane
        var sh = T.sheet(), on2 = function (x) { var o = T.to2(X.on(x, [0, 0, 0])), u = T.to2(X.on(x, sh.u)); return { o: o, a: Math.atan2(u.y - o.y, u.x - o.x), k: Math.hypot(u.x - o.x, u.y - o.y) || 1 }; }, put = function (e, x) { var z = on2(x), O = { x: 0, y: 0 }; if (Math.abs(z.a) > 1e-9) E.transform(e, G.mat.rotate(O, z.a)); if (Math.abs(z.k - 1) > 1e-9) E.transform(e, G.mat.scale(O, z.k)); return E.transform(e, G.mat.translate(z.o.x, z.o.y)); };
        if (!copies) g.two.forEach(function (e) { put(e, x1); }); else steps.forEach(function (x) { g.two.forEach(function (e) { var n = put(E.clone(e), x); delete n.id; delete n.group; delete n.ar; A.add(n); }); }); if (copies) T.setSel(sel);
    }
    T.applyTo = function (fn) { var g = grab(); if (!g) return; g.two = []; apply(g, fn, 0); }; // for Properties, which makes the undo step
    var many = function (t) { var m = /^(?:[x*](\d+)|(\d+)[x*])$/i.exec(t), d = /^(?:\/(\d+)|(\d+)\/)$/.exec(t); return m ? { n: +(m[1] || m[2]) } : d ? { div: +(d[1] || d[2]) } : null; };
    async function more(g, fn) { // after a copy: 5x makes a row of 5, 5/ divides the distance in 5
        var r = await T.pt('Copied. Type 5x for 5 copies in a row, 5/ to divide the distance, or click to go on', { pass: true, typed: many }); if (!r || !r.typed) return; var n = Math.min(500, r.typed.n || r.typed.div); if (!(n > 0)) return;
        A.undo(); g.m0 = T.mesh(); g.two = g.two.map(function (e) { return A.byId(e.id); }).filter(Boolean); g.set = K.touched(g.m0, g.e, g.f); A.snapshot(); apply(g, r.typed.n ? fn : function (k) { return fn(k / n); }, n); T.done(); A.log(n + ' copies');
    }
    var ghost2 = function (g, x) { var o = []; g.two.slice(0, 60).forEach(function (e) { T.outline(e).slice(0, 200).forEach(function (q) { o.push(L(X.on(x, to3(q.a)), X.on(x, to3(q.b)), '#2ee66b', 1.5)); }); }); return o; };
    var copyOn = {}, toggler = function (name, get, set) { return function () { set(!get()); A.toast(get() ? name + ' makes a copy' : name + ' without a copy'); }; };
    async function moving(name, start) {
        var copy = copyOn[name] === undefined ? start : copyOn[name], had = T.any() || A.doc.sel.length > 0, flip = toggler('Move', function () { return copy; }, function (v) { copy = copyOn[name] = v; });
        var a = await T.pt((copy ? 'Copy' : 'Move') + ': click ' + (had ? 'a point to hold it by' : 'what to move'), { keywords: [copy ? 'No copy' : 'Copy'], ctrl: flip, hover: !had }); if (!a) { delete copyOn[name]; return false; } if (a.kw) { copyOn[name] = !copy; return true; }
        var w = had ? null : T.pickAny(A.mouse.sx, A.mouse.sy), g = grab(w && w.k !== 'out' ? w : null); if (!g) { A.toast('Nothing to move there', 'warn'); return true; } T.busy = true; T.hot = null;
        return T.pulling(async function (back) {
            var b = await T.pt('Click where it goes, or type a distance  (arrow keys hold an axis)', { base: a.p, ctrl: flip, live: function (q) { back(); apply(g, function () { return X.move(V.sub(q.p, a.p)); }, copy ? 1 : 0, true); }, preview: function (q) { return { lines: [L(a.p, q.p, T.isAxis(q.k) ? COL[q.k] : WHITE, 1.5, DASH)].concat(ghost2(g, X.move(V.sub(q.p, a.p)))), tip: len(V.dist(a.p, q.p)) + (copy ? '   Copy' : '') }; } });
            back(true); if (!b || V.dist(a.p, b.p) < K.EPS) { if (!had) T.clear(); return true; } var d = V.sub(b.p, a.p), fn = function (k) { return X.move(V.mul(d, k)); };
            A.snapshot(); apply(g, fn, copy ? 1 : 0); T.done(); T.say(len(V.len(d))); if (copy) await more(g, fn); if (!had) T.clear(); return true;
        });
    }
    tool('3DMOVE', ['M3'], 'Move', function () { return moving('m', false); }); tool('3DCOPY', ['CO3'], 'Copy', function () { return moving('c', true); });
    var turnAxis = function (q) { var ax = T.axes(); return T.lock && ax[T.lock] ? ax[T.lock] : q.face || q.k === 'face' ? q.n : A.doc.sel.length && !T.any() ? T.sheet().n : ax.z; };
    var angleOf = function (q, c, u, v) { var d = V.sub(q.p, c), a = Math.atan2(V.dot(d, v), V.dot(d, u)), st = Math.PI / 12, k = Math.round(a / st) * st; return !q.point && (V.len(d) * T.pxAt(c) < 95 || Math.abs(a - k) < 0.02) ? k : a; }; // steps of 15 degrees near the protractor
    function protractor(p, n) { var ax = T.axes(), c = '#c7ccd6', r = 70 / T.pxAt(p); ['x', 'y', 'z'].forEach(function (k) { if (Math.abs(V.dot(n, ax[k])) > 0.999) c = COL[k]; }); var a = K.circle(p, n, r * 0.84, 24), b = K.circle(p, n, r, 24), o = ring(K.circle(p, n, r, 48), c, 2); a.forEach(function (q, i) { o.push(L(q, b[i], c, i % 6 ? 1 : 2)); }); return { lines: o }; }
    var deg = function (a) { return a * 180 / Math.PI; };
    tool('3DROTATE', ['RO3'], 'Rotate', async function () {
        var copy = !!copyOn.r, had = T.any() || A.doc.sel.length > 0, flip = toggler('Rotate', function () { return copy; }, function (v) { copy = copyOn.r = v; });
        var c = await T.pt('Rotate: click the center  (arrow keys pick the axis)', { keywords: [copy ? 'No copy' : 'Copy'], hover: !had, ctrl: flip, preview: function (q) { return protractor(q.p, turnAxis(q)); } }); if (!c) { delete copyOn.r; return false; } if (c.kw) { copyOn.r = !copy; return true; }
        var n = turnAxis(c), w = had ? null : T.pickAny(A.mouse.sx, A.mouse.sy), g = grab(w && w.k !== 'out' ? w : null); if (!g) { A.toast('Nothing to rotate there', 'warn'); return true; } T.busy = true; T.hot = null; T.lock = null;
        var pf = function () { if (T.lock && T.axes()[T.lock]) n = T.axes()[T.lock]; return { p: c.p, n: n }; }, s = await T.pt('Click where the angle starts', { base: c.p, planeFn: pf, preview: function (q) { var z = protractor(c.p, n); z.lines.push(L(c.p, q.p, WHITE, 1.5, DASH)); return z; } }); if (!s) return true;
        var u = V.norm(V.sub(s.p, c.p)), v = V.cross(n, u), ang = 0; if (!V.len(u)) return true;
        return T.pulling(async function (back) {
            var e = await T.pt('Click the angle, or type it', { base: c.p, plane: { p: c.p, n: n }, ctrl: flip, typed: function (t) { var k = number(t); return isFinite(k) ? { a: k } : null; }, live: function (q) { ang = angleOf(q, c.p, u, v); back(); apply(g, function () { return X.rot(c.p, n, ang); }, copy ? 1 : 0, true); }, preview: function (q) { var z = protractor(c.p, n); z.lines = z.lines.concat([L(c.p, s.p, GRAY, 1, DASH), L(c.p, q.p, WHITE, 1.5)], ghost2(g, X.rot(c.p, n, ang))); z.tip = deg(ang).toFixed(1) + '\u00b0' + (copy ? '   Copy' : ''); return z; } });
            back(true); if (!e) return true; var a = e.typed ? e.typed.a * Math.PI / 180 * (ang < 0 ? -1 : 1) : ang, fn = function (k) { return X.rot(c.p, n, a * k); }; if (Math.abs(a) < 1e-7) return true;
            A.snapshot(); apply(g, fn, copy ? 1 : 0); T.done(); A.log('Angle = ' + deg(a).toFixed(2) + '\u00b0'); if (copy) await more(g, fn); if (!had) T.clear(); return true;
        });
    });
    var boundsOf = T.boundsOf = function (g) { // of the selection or of what grab() gave
        g = g || { m0: T.mesh(), set: K.touched(T.mesh(), T.sel.e, T.sel.f), i: Array.from(T.sel.i) }; var lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300], put = function (p) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } };
        g.set.forEach(function (i) { put(T.toW(g.m0.v[i])); }); T.baked(true).forEach(function (q) { if (q.inst && g.i.indexOf(q.inst.id) >= 0) { put(q.b.lo); put(q.b.hi); } }); return hi[0] >= lo[0] ? [lo, hi] : null;
    };
    tool('3DSCALE', ['SC3'], 'Scale', async function () {
        if (!T.any()) { var s0 = await T.pt('Scale: click what to scale', { hover: true }), w0 = s0 && T.pickAny(A.mouse.sx, A.mouse.sy, { two: false, notes: false }); if (!s0) return false; if (w0 && w0.k !== 'out') T.choose(w0, false, w0.k === 'inst' ? 1 : 3); return true; }
        var g = grab(), b = boundsOf(g), H = [], i, j, k; if (!b) return false; g.two = []; g.n = []; var size = V.sub(b[1], b[0]), mid = V.lerp(b[0], b[1], 0.5);
        for (i = -1; i < 2; i++) for (j = -1; j < 2; j++) for (k = -1; k < 2; k++) { var d = [i, j, k]; if (!(i || j || k) || d.some(function (v, q) { return v && size[q] < 0.01; })) continue; H.push({ p: mid.map(function (v, q) { return v + d[q] * size[q] / 2; }), d: d }); }
        var cage = []; for (i = 0; i < 3; i++) for (j = 0; j < 4; j++) { var x = [0, 0, 0], y; x[(i + 1) % 3] = j & 1; x[(i + 2) % 3] = j >> 1; y = x.slice(); y[i] = 1; cage.push(L(x.map(function (v, t) { return b[v][t]; }), y.map(function (v, t) { return b[v][t]; }), '#ffd54f', 1)); }
        var a = await T.pt('Scale: pull a green grip. Corners scale evenly', { handles: H, preview: function (q) { return { lines: cage, dots: H.map(function (z) { return { p: z.p, c: q.g === z ? '#ff5a5a' : '#35e07a', r: 5 }; }) }; } }); if (!a || !a.g) return false; T.busy = true;
        var gr = a.g, nz = gr.d.filter(Boolean).length, flat = size.filter(function (v) { return v < 0.01; }).length, corner = nz === 3 - flat && nz > 1, o = mid.map(function (v, q) { return v - gr.d[q] * size[q] / 2; }), dir = V.norm(V.sub(gr.p, o)), len0 = V.dist(gr.p, o), f = 1, ks = function (q) { return gr.d.map(function (v, t) { return v || (corner && size[t] >= 0.01) ? q : 1; }); };
        return T.pulling(async function (back) {
            var q = await T.pt('Pull, or type a factor like 2 or a length like 500mm', { line: { p: o, d: dir }, typed: function (t) { var v = number(t); if (isFinite(v) && v) return { k: v }; v = A.units.parse(t); return isFinite(v) && v ? { k: v / (nz === 1 ? size[gr.d.findIndex(Boolean)] : len0) } : null; }, live: function (z) { f = z.t / len0; if (z.k === 'lock' && !T.step()) f = Math.round(f * 100) / 100; if (Math.abs(f) < 0.01) f = 0.01; back(); apply(g, function () { return X.scale(o, ks(f)); }, 0, true); }, preview: function () { return { lines: [L(o, V.mad(o, dir, len0 * f), '#ffd54f', 1, DASH)], dots: [{ p: V.mad(o, dir, len0 * f), c: '#ff5a5a', r: 5 }], tip: '\u00d7 ' + f.toFixed(2) }; } });
            back(true); if (!q) return true; if (q.typed) f = q.typed.k; A.snapshot(); apply(g, function () { return X.scale(o, ks(f)); }, 0); T.done(); A.log('Scale = ' + f.toFixed(3)); return true;
        });
    });

    // ================= offset, follow me =================
    tool('3DOFFSET', ['O3'], 'Offset', async function () {
        var W = null, s = await T.pt('Offset: click a face or a closed 2D shape', { scan: function (x, y) { W = flatAt(x, y); return { p: W && W.p, k: 'scan' }; } }); if (!s) return false; if (!W) return true; T.busy = true; T.hot = null;
        var R = W.rims[0].filter(function (q, i, r) { var a = r[(i + r.length - 1) % r.length].p, b = r[(i + 1) % r.length].p; return V.len(V.cross(V.norm(V.sub(q.p, a)), V.norm(V.sub(b, q.p)))) > 1e-6; }), pts = R.map(function (q) { return q.p; }), B = K.basis(W.n), flat = function (p) { return [V.dot(p, B.u), V.dot(p, B.v)]; }, poly = pts.map(flat), d = 0, P2 = function (a) { return { x: a[0], y: a[1] }; }, whole = R.length > 8 && R.every(function (q) { return q.c && q.c === R[0].c; }) ? T.centerOf(pts.map(function (p, i) { return [p, pts[(i + 1) % pts.length]]; })) : null;
        var calc = function (p) { var q = flat(p), m = Infinity; poly.forEach(function (a, i) { m = Math.min(m, G.distSeg(P2(q), P2(a), P2(poly[(i + 1) % poly.length]))); }); return K.inLoops(q, [poly]) ? m : -m; };
        var r = await T.pt('Click the distance, or type it', { plane: { p: pts[0], n: W.n }, osnap: false, typed: function (x) { var v = A.units.parse(x); return v > 0 ? { d: v } : null; }, preview: function (q) { d = T.rnd(calc(q.p), T.pxAt(q.p)); var o = whole ? (whole.r - d > 0.01 ? K.circle(whole.c, W.n, whole.r - d, 96) : null) : K.offsetLoop(pts, W.n, d); return { lines: o ? ring(o, COL.face, 2) : [], tip: o ? len(Math.abs(d)) : 'Too far' }; } });
        if (!r) return true; if (r.typed) d = r.typed.d * (d < 0 ? -1 : 1); var off = function (d) { if (!whole) return K.offsetLoop(pts, W.n, d); var r = whole.r - d; return r > 0.01 ? pts.map(function (p) { return V.mad(whole.c, V.norm(V.sub(p, whole.c)), r); }) : null; }, out = off(d); if (!out || Math.abs(d) < 0.01) { A.toast('Nothing is left at that distance', 'warn'); return true; }
        T.drawIn(out.map(function (p, i) { var q = { a: p, b: out[(i + 1) % out.length] }; if (R[i].c) q.c = 'o' + R[i].c; return q; }), { p: pts[0], n: W.n }); T.say(len(Math.abs(d)), 'Offset'); return true;
    });
    function chain(q, e0, among) { // the line an edge is a part of: a whole curve, or on through the corners until it forks
        var P = q.b.P, by = {}, used = new Set([e0]), l = [e0.a, e0.b]; (among || q.mesh.e.filter(function (e) { return e0.c ? e.c === e0.c : !e.s; })).forEach(function (e) { (by[e.a] = by[e.a] || []).push(e); (by[e.b] = by[e.b] || []).push(e); });
        [true, false].forEach(function (end) { for (;;) { var v = end ? l[l.length - 1] : l[0], n = by[v] || [], e = n.length === 2 ? n.filter(function (x) { return !used.has(x); })[0] : null; if (!e) return; used.add(e); var w = e.a === v ? e.b : e.a; if (end) l.push(w); else l.unshift(w); } });
        var closed = l.length > 3 && l[0] === l[l.length - 1]; if (closed) l.pop(); return { pts: l.map(function (i) { return P[i]; }), closed: closed };
    }
    function path2(e) { var s = T.outline(e), l = []; if (!s.length) return null; l.push(to3(s[0].a)); s.forEach(function (q) { l.push(to3(q.b)); }); var c = l.length > 3 && V.dist(l[0], l[l.length - 1]) < 0.01; if (c) l.pop(); return { pts: l, closed: c }; }
    tool('3DFOLLOW', ['FOLLOWME', '3DSWEEP'], 'Follow Me', async function () {
        var s0 = T.sel, way = null, W = null, q0 = T.baked().filter(mine)[0], one = A.selected(); // the path can be chosen first
        if (s0.f.size === 1 && q0) { var f0 = q0.mesh.f.filter(function (f) { return s0.f.has(f.i); })[0]; way = { pts: f0.o.map(function (i) { return q0.b.P[i]; }), closed: true }; } else if (s0.e.size && q0) { var l0 = q0.mesh.e.filter(function (e) { return s0.e.has(e.i); }); way = chain(q0, l0[0], l0); } else if (one.length === 1 && flat2(one[0])) way = path2(one[0]);
        var show = function () { return { lines: way ? (way.closed ? ring : path)(way.pts, '#ffd54f', 3) : [] }; }, pre = !!way;
        var p = await T.pt(pre ? 'Follow Me: click the outline that goes along the yellow path' : 'Follow Me: click the outline (a flat face or a 2D shape)', { scan: function (x, y) { W = flatAt(x, y); return { p: W && W.p, k: 'scan' }; }, preview: show }); if (!p) return false; if (!W) return true; T.busy = true;
        if (!pre) {
            var r = await T.pt('Now click the path: an edge, a curve, a face to go around, or a 2D line', { scan: function (x, y) { way = null; T.hot = null; var w = T.pickAny(x, y, { notes: false }); if (w && w.hit && w.hit.edge) way = chain(w.hit.q, w.hit.edge); else if (w && w.k === 'face' && !(W.face && w.face.i === W.face.i)) way = { pts: w.face.o.map(function (i) { return w.hit.q.b.P[i]; }), closed: true }; else if (w && w.k === 'ent' && flat2(w.ent)) way = path2(w.ent); return { p: [0, 0, 0], k: 'scan' }; }, preview: show }); if (!r || !way) return true;
        }
        var res = K.follow(W.rims, W.n, way.pts, way.closed); if (!res || !res.f.length) { A.toast('The outline has to stand across the path', 'warn'); return true; }
        A.snapshot(); var m = K.copy(T.mesh()), me = W.face && m.f.filter(function (f) { return f.i === W.face.i; })[0]; // an outline that stood on its own is used up
        if (me && T.edgesOf(m, new Set([me.i])).every(function (e) { return T.facesOf(m, e).length === 1; })) { K.erase(m, new Set(T.edgesOf(m, new Set([me.i])).map(function (e) { return e.i; })), new Set([me.i])); T.setMesh(m); }
        if (ctx()) { K.join(m, K.change(res, X.inv(ctx().m))); T.setMesh(m); T.clear(); } else { var lo = T.bake(res, null).b.lo; K.change(res, X.move(V.mul(lo, -1))); var gi = T.addGroup(res, 'Follow Me', false, X.move(lo)); T.setSel({ i: new Set([gi.id]) }); } T.done(); T.clear(); return true;
    });

    // ================= the 2D drawing made 3D =================
    var colorOf = function (ents) { var n = {}, best; ents.forEach(function (e) { var c = A.effColor(e).toLowerCase(); if (/^#(fff|ffffff|000|000000)$/.test(c)) return; n[c] = (n[c] || 0) + 1; if (!best || n[c] > n[best]) best = c; }); return best; };
    A.define('3DMAKE', ['MAKE3D', 'EXTRUDE', 'EXT'], async function () {
        if (!T.enter()) return; var ents = A.selected().filter(flat2), list = [];
        if (!ents.length) { if (!A.doc.ents.some(flat2)) { A.toast('The 2D drawing has no shapes yet. Draw some in 2D, or use Rectangle and Push/Pull here', 'warn'); return; } A.clearSel(); var s = await A.getSelection('Select the 2D shapes to make 3D, then Enter  (type ALL for everything)', { filter: flat2, fresh: true }); if (!s) return; ents = s.filter(flat2); }
        ents.forEach(function (e) { T.outline(e, list); }); var ar = K.areas(list, 0.02); if (!ar.cells.length) { A.toast('Those lines do not close a shape. Their ends have to meet', 'warn'); return; }
        // it grows away from you behind an upright drawing, and up from a flat one
        var M = T.model(), n = T.sheet().n, grow = M.flat ? n : V.mul(n, -1), col = colorOf(ents), b = A.extents(ents), lo = T.to3({ x: b.x1, y: b.y1 }), from = T.to3({ x: b.x2, y: b.y1 }), d = T.lastMake || Math.max(1, Math.min(b.x2 - b.x1, b.y2 - b.y1) * 0.4);
        var build = function (t) { var deep = V.dot(V.mul(grow, t), n) < 0; return K.extrude(ar, function (p) { var q = V.sub(to3(p), lo); return deep ? V.mad(q, grow, t) : q; }, V.mul(n, Math.abs(t)), col); }, flat = function () { var m = K.mesh(); ar.cells.forEach(function (c) { if (c.depth % 2 === 0) return; var o = []; K.cellRims(ar, c, function (p) { return V.sub(to3(p), lo); }).forEach(function (r) { r.forEach(function (x, i) { var z = { a: x.p, b: r[(i + 1) % r.length].p }; if (x.c) z.c = x.c; o.push(z); }); }); K.draw(m, o, { plane: K.planeOf(n, [0, 0, 0]), flat: true, m: col }); }); return m; };
        T.tool = '3DMAKE'; T.busy = false; A.emit('three'); A.clearSel(); A.hold(null);
        try {
            await T.pulling(async function (back) {
                var base = [build(1000), build(-1000)], i0 = M.insts, d0 = M.defs, show = function (t) { var k = Math.max(Math.abs(t), 0.01) / 1000, x = X.scale([0, 0, 0], M.flat ? [1, 1, k] : [1, k, 1]); M.defs = Object.assign({}, d0, { '~': { name: '', mesh: base[t < 0 ? 1 : 0] } }); M.insts = i0.concat([{ id: '~', def: '~', m: X.mul(X.move(lo), x) }]); }; show(d);
                var q = await T.pt('How thick? Move and click, or type it', { line: { p: from, d: grow }, base: from, keywords: ['Flat'], typed: typedLen, live: function (z) { d = z.t; show(d); }, preview: function () { return { tip: len(Math.abs(d)), lines: [L(from, V.mad(from, grow, d), '#ffd54f', 1.5, DASH)] }; } });
                back(true); if (!q) return; if (q.typed) d = q.typed.d * (d < 0 ? -1 : 1); var thin = q.kw || Math.abs(d) < 0.01, mesh = thin ? flat() : build(d); if (!thin) T.lastMake = Math.abs(d);
                A.snapshot(); var g = T.addGroup(mesh, 'From drawing', false, X.move(lo)); T.setSel({ i: new Set([g.id]) }); T.done(); A.toast('Made 3D from ' + ents.length + (ents.length === 1 ? ' shape' : ' shapes') + '. The 2D drawing is still there');
            });
        } finally { T.tool = null; setTimeout(function () { A.emit('three'); }, 0); }
    }, { label: 'Make 3D' });
    A.define('3DLAY', ['LAYFLAT'], function () { if (!T.enter()) return; A.snapshot(); var m = A.doc.m3 = Object.assign({}, T.model()); m.flat = !m.flat; A.changed(); T.extents(); A.toast(m.flat ? 'The 2D drawing lies on the ground, for floor plans' : 'The 2D drawing stands upright'); A.emit('three'); }, { instant: true, label: 'Lay Drawing Flat or Upright' });
    A.define('3DHIDE2D', [], function () { if (!T.enter()) return; T.hide2 = !T.hide2; A.redraw(); A.emit('three'); A.toast(T.hide2 ? '2D drawing hidden in the 3D view' : '2D drawing shown'); }, { instant: true, label: 'Show or Hide 2D Drawing' });

    // ================= erase, paint =================
    T.remove = function () {
        var s = T.sel, two = A.selected().filter(A.pickable), M = T.model(), m = K.copy(T.mesh()); if (!T.any() && !two.length) return; A.snapshot(); if (s.e.size || s.f.size) { K.erase(m, s.e, s.f); T.setMesh(m); }
        M.insts = M.insts.filter(function (i) { return !s.i.has(i.id); }); M.notes = M.notes.filter(function (n) { return !s.n.has(n.id); }); two.forEach(A.remove); T.clear(); T.done();
    };
    tool('3DERASE', ['E3'], 'Eraser', async function () {
        if (T.any()) { T.remove(); return false; } var g = { k: 'set', e: new Set(), i: new Set(), n: new Set(), t: new Set() };
        var take = function (x, y) { var w = T.pickAny(x, y); if (!w) return; if (w.k === 'edge') T.mesh().e.forEach(function (e) { if (e.i === w.edge.i || (e.c && e.c === w.edge.c)) g.e.add(e.i); }); else if (w.k === 'inst' && w.hit.edge) g.i.add(w.inst.id); else if (w.k === 'note') g.n.add(w.note.id); else if (w.k === 'ent') g.t.add(w.ent.id); T.hot = g; };
        var r = await T.pt('Eraser: click or drag over edges', { stroke: true, scan: function (x, y) { var w = T.pickAny(x, y); T.hot = w && (w.k === 'edge' || w.k === 'ent' || w.k === 'note' || (w.k === 'inst' && w.hit.edge)) ? w : null; return { p: null, k: 'scan' }; }, begin: function (q, x, y) { take(x, y); }, more: take }); if (!r) return false; if (!(g.e.size + g.i.size + g.n.size + g.t.size)) return true;
        T.setSel({ e: g.e, i: g.i, n: g.n }); A.doc.sel = Array.from(g.t); T.remove(); return true;
    });
    T.MATS = [['Colors', [['White', '#f2f3f5'], ['Light gray', '#b9bec7'], ['Gray', '#7d838f'], ['Charcoal', '#3a3f48'], ['Red', '#d8453e'], ['Orange', '#ea8a2f'], ['Yellow', '#f0c93a'], ['Green', '#4fae5a'], ['Teal', '#2aa3a0'], ['Blue', '#3b7de0'], ['Navy', '#27406f'], ['Purple', '#8a5bd0'], ['Pink', '#e07aa8'], ['Brown', '#7a5236']]], ['Building', [['Concrete', '#a8a7a2'], ['Brick', '#a4533c'], ['Stone', '#8c8579'], ['Plaster', '#e6dfd0'], ['Roof tile', '#8d4a36'], ['Asphalt', '#4b4d50'], ['Grass', '#6d9a4a'], ['Sand', '#d9c48f']]], ['Wood', [['Pine', '#dcb67c'], ['Oak', '#b98b55'], ['Walnut', '#6d4a2f'], ['Cherry', '#9a5a3a']]], ['Metal', [['Steel', '#9aa4b0'], ['Aluminum', '#c5cbd2'], ['Copper', '#b9714a'], ['Brass', '#c9a54e'], ['Black iron', '#33363b']]], ['See-through', [['Clear glass', '#bfe3f255'], ['Blue glass', '#4f9fd866'], ['Gray glass', '#59616b88'], ['Water', '#2f86c999'], ['Green glass', '#5fb98a66']]]];
    T.paint = '#b98b55'; T.matName = function (c) { var n = null; if (!c) return 'Default'; T.MATS.forEach(function (g) { g[1].forEach(function (m) { if (m[1] === c) n = m[0]; }); }); return n || c.toUpperCase(); };
    var win = null, fillMats = null; function matWindow(on) {
        if (!on) { if (win) win.remove(); win = null; return; } if (win) return; var v = document.getElementById('viewport'), x = h('button', { class: 'Icon_Button Small', title: 'Close', 'aria-label': 'Close', html: window.ICONS.close }), body = h('div', { class: 'M3_Body' }), head = h('div', { class: 'PL_Head' }, [h('span', { text: 'Materials' }), x]), d = null; win = h('div', { class: 'PL_Win M3_Win', role: 'dialog', 'aria-label': 'Materials' }, [head, body]);
        fillMats = function () {
            var top = body.scrollTop; body.textContent = ''; var sw = function (n, c) { var b = h('button', { class: 'M3_Mat' + (T.paint === c ? ' On' : '') + (c ? '' : ' None'), title: n, 'aria-label': n, 'aria-pressed': String(T.paint === c) }, [h('i', { style: c ? 'background:' + c : '' })]); b.addEventListener('click', function () { T.paint = c; fillMats(); }); return b; }; body.appendChild(h('div', { class: 'M3_Now' }, [sw(T.matName(T.paint), T.paint), h('b', { text: T.matName(T.paint) })]));
            T.MATS.forEach(function (g, i) { body.appendChild(h('h4', { text: g[0] })); body.appendChild(h('div', { class: 'M3_Grid' }, (i ? [] : [sw('Default (no material)', '')]).concat(g[1].map(function (m) { return sw(m[0], m[1]); })))); }); var inp = h('input', { type: 'color', value: (T.paint || '#ffffff').slice(0, 7), 'aria-label': 'Any color' }); inp.addEventListener('input', function () { T.paint = inp.value; }); inp.addEventListener('change', fillMats); body.appendChild(h('label', { class: 'M3_Any' }, [h('span', { text: 'Any color' }), inp])); body.scrollTop = top;
        };
        x.addEventListener('click', function () { T.busy = false; A.cancel(); matWindow(false); }); head.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) return; d = { x: e.clientX, y: e.clientY, l: win.offsetLeft, t: win.offsetTop }; head.setPointerCapture(e.pointerId); });
        head.addEventListener('pointermove', function (e) { if (!d) return; var z = A.uiZoom || 1; win.style.left = Math.max(4, Math.min(v.offsetWidth - 60, d.l + (e.clientX - d.x) / z)) + 'px'; win.style.top = Math.max(4, Math.min(v.offsetHeight - 50, d.t + (e.clientY - d.y) / z)) + 'px'; }); ['pointerup', 'pointercancel'].forEach(function (k) { head.addEventListener(k, function () { d = null; }); }); fillMats(); v.appendChild(win);
    }
    T.setColor = function (c) { // of the selected faces and groups. No undo step of its own
        var s = T.sel, M = T.model(), m = K.copy(T.mesh()), put = function (o, k) { if (c) o[k] = c; else delete o[k]; return o; }; if (s.f.size) { m.f.forEach(function (f) { if (s.f.has(f.i)) put(f, 'm'); }); T.setMesh(m); } M.insts = M.insts.map(function (i) { return s.i.has(i.id) ? put(Object.assign({}, i), 'c') : i; });
    };
    tool('3DPAINT', ['PAINTBUCKET', 'B3'], 'Paint Bucket', async function () {
        var stay = false, scan = function (x, y) { var w = T.pickAny(x, y, { notes: false }); if (w && w.k === 'edge') { var hf = T.pick(x, y, mine); w = hf ? { k: 'face', face: hf.face, hit: hf } : null; } T.hot = w && w.k !== 'out' ? w : null; return { p: null, k: 'scan' }; }; matWindow(true);
        try {
            var r = await T.pt('Paint Bucket: pick a material, then click faces, groups or 2D objects', { keywords: ['Sample'], scan: scan }), w = T.hot; if (!r) return false; stay = true;
            if (r.kw) { r = await T.pt('Sample: click something to take its material', { scan: scan }); w = T.hot; if (r && w) { T.paint = (w.k === 'face' ? w.face.m : w.k === 'inst' ? (w.hit.face && w.hit.face.m) || w.inst.c : A.effColor(w.ent)) || ''; fillMats(); } return true; }
            if (!w) return true; A.snapshot(); if (w.k === 'ent') w.ent.color = T.paint ? T.paint.slice(0, 7) : 'bylayer'; else { var keep = T.sel, many2 = w.k === 'face' ? keep.f.has(w.face.i) : keep.i.has(w.inst.id); if (!many2) T.sel = { e: new Set(), n: new Set(), f: w.k === 'face' ? K.surface(T.mesh(), w.face.i) : new Set(), i: new Set(w.k === 'inst' ? [w.inst.id] : []) }; T.setColor(T.paint); T.sel = keep; } T.done(); return true;
        } finally { if (!stay || T.tool !== '3DPAINT') matWindow(false); }
    }); A.on('three', function () { if (T.tool !== '3DPAINT') matWindow(false); });

    // ================= groups and components =================
    async function makeGroup(comp) {
        if (!T.enter()) return; var s = T.sel, M = T.model(), m0 = T.mesh(), name = null; if (T.ctx) { A.toast('Close the group first: click outside it', 'warn'); return; } if (!(s.e.size + s.f.size + s.i.size)) { A.toast('Select the faces and edges first. Three clicks take a whole solid', 'warn'); return; }
        if (comp) { name = await UI.promptDialog('Name of the component', 'Component ' + (M.nid || 1), 'Make'); if (!name) return; } A.snapshot(); var told = comp ? '"' + name + '" is a component. Its copies change together' : 'Group made. Double-click it to edit inside';
        if (comp && s.i.size === 1 && !s.e.size && !s.f.size) { var i0 = inst(Array.from(s.i)[0]); M.defs = Object.assign({}, M.defs); M.defs[i0.def] = Object.assign({}, M.defs[i0.def], { comp: true, name: name }); T.done(); A.toast(told); return; }
        var p = K.part(m0, s.e, s.f), rest = K.copy(m0), es = new Set(s.e), stays = new Set(rest.f.filter(function (f) { return !s.f.has(f.i); }).map(function (f) { return f.i; })); T.edgesOf(m0, s.f).forEach(function (e) { es.add(e.i); }); T.edgesOf(rest, stays).forEach(function (e) { es.delete(e.i); }); K.erase(rest, es, s.f); M.mesh = rest; // edges that other faces need stay
        M.insts.filter(function (i) { return s.i.has(i.id); }).forEach(function (i) { var q = K.change(K.copy(M.defs[i.def].mesh), i.m); if (i.c) q.f.forEach(function (f) { if (!f.m) f.m = i.c; }); K.join(p, q); }); M.insts = M.insts.filter(function (i) { return !s.i.has(i.id); });
        var lo = T.bake(p, null).b.lo; K.change(p, X.move(V.mul(lo, -1))); var g = T.addGroup(p, name, comp, X.move(lo)); T.setSel({ i: new Set([g.id]) }); T.done(); A.toast(told);
    }
    var quick = function (name, al, label, fn) { A.define(name, al, function () { if (T.enter()) fn(T.sel, T.model()); }, { instant: true, label: label }); }, without = function (o, k) { o = Object.assign({}, o); delete o[k]; return o; };
    quick('3DGROUP', ['G3'], 'Make Group', function () { makeGroup(false); }); quick('3DCOMPONENT', ['MAKECOMPONENT'], 'Make Component', function () { makeGroup(true); }); quick('3DSELECTALL', [], 'Select All', function () { T.all(); });
    quick('3DEXPLODE', [], 'Explode Group', function (s, M) { var l = M.insts.filter(function (i) { return s.i.has(i.id); }), m = K.copy(M.mesh), e = new Set(), f = new Set(); if (!l.length) { A.toast('Select a group or component first', 'warn'); return; } A.snapshot(); l.forEach(function (i) { var q = K.change(K.copy(M.defs[i.def].mesh), i.m), r; if (i.c) q.f.forEach(function (x) { if (!x.m) x.m = i.c; }); r = K.join(m, q); r.e.forEach(function (x) { e.add(x); }); r.f.forEach(function (x) { f.add(x); }); }); M.mesh = m; M.insts = M.insts.filter(function (i) { return !s.i.has(i.id); }); T.setSel({ e: e, f: f }); T.done(); });
    quick('3DUNIQUE', [], 'Make Unique', function (s, M) { A.snapshot(); M.insts = M.insts.map(function (i) { if (!s.i.has(i.id)) return i; var d = T.newId('s'), o = M.defs[i.def]; M.defs = Object.assign({}, M.defs); M.defs[d] = { name: o.name + ' (own)', comp: o.comp, mesh: K.copy(o.mesh) }; return Object.assign({}, i, { def: d }); }); T.done(); A.toast('It no longer changes together with the other copies'); });
    quick('3DHIDE', [], 'Hide', function (s, M) { if (!T.any()) return; var m = K.copy(T.mesh()); A.snapshot(); m.e.forEach(function (e) { if (s.e.has(e.i)) e.hide = 1; }); m.f.forEach(function (f) { if (s.f.has(f.i)) f.hide = 1; }); T.setMesh(m); M.insts = M.insts.map(function (i) { return s.i.has(i.id) ? Object.assign({}, i, { hide: 1 }) : i; }); T.clear(); T.done(); });
    quick('3DUNHIDE', [], 'Unhide All', function (s, M) { var un = function (m) { m = K.copy(m); m.e.concat(m.f).forEach(function (x) { delete x.hide; }); return m; }, d = {}; A.snapshot(); M.mesh = un(M.mesh); Object.keys(M.defs).forEach(function (k) { d[k] = Object.assign({}, M.defs[k], { mesh: un(M.defs[k].mesh) }); }); M.defs = d; M.insts = M.insts.map(function (i) { return without(i, 'hide'); }); T.done(); });
    quick('3DFLIP', [], 'Reverse Faces', function (s) { if (s.f.size) T.edit(function (m) { m.f.forEach(function (f) { if (s.f.has(f.i)) K.flip(f); }); }); }); quick('3DSOFTEN', [], 'Soften Edges', function (s) { if (s.e.size) T.edit(function (m) { m.e.forEach(function (e) { if (s.e.has(e.i)) e.s = 1; }); }); });
    var clip = function () { var s = T.sel, M = T.model(), p = K.part(T.mesh(), s.e, s.f); if (ctx()) K.change(p, ctx().m); T.clip = { mesh: p, insts: M.insts.filter(function (i) { return s.i.has(i.id); }).map(function (i) { return { i: Object.assign({}, i), d: M.defs[i.def] }; }) }; }; quick('3DCOPYCLIP', [], 'Copy', function () { clip(); A.toast('Copied'); }); quick('3DCUTCLIP', [], 'Cut', function () { clip(); T.remove(); });
    tool('3DPASTE', [], 'Paste', async function () {
        var c = T.clip, lo = [1e300, 1e300, 1e300], ln = [], see = function (b) { for (var k = 0; k < 3; k++) lo[k] = Math.min(lo[k], b.lo[k]); for (var i = 0; i < b.seg.length && ln.length < 1500; i += 6) ln.push([b.seg.slice(i, i + 3), b.seg.slice(i + 3, i + 6)]); }; if (!c) return false; if (c.mesh.v.length) see(K.bake(c.mesh)); c.insts.forEach(function (q) { see(T.bake(q.d.mesh, q.i.m).b); }); if (lo[0] > 1e299) return false;
        var p = await T.pt('Click where it goes', { preview: function (q) { var d = V.sub(q.p, lo); return { lines: ln.map(function (l) { return L(V.add(l[0], d), V.add(l[1], d), COL.face, 1); }) }; } }); if (!p) return false; var x = X.move(V.sub(p.p, lo)), M = T.model(), sel = { i: new Set() }; A.snapshot();
        if (c.mesh.v.length) { var m = K.copy(T.mesh()), r = K.join(m, K.change(K.copy(c.mesh), ctx() ? X.mul(X.inv(ctx().m), x) : x)); T.setMesh(m); sel.e = r.e; sel.f = r.f; }
        c.insts.forEach(function (q) { var live = M.defs[q.i.def], o = Object.assign({}, q.i, { id: T.newId('o'), m: X.mul(x, q.i.m) }); if (!(q.d.comp && live && live.comp && live.name === q.d.name)) { o.def = T.newId('s'); M.defs = Object.assign({}, M.defs); M.defs[o.def] = Object.assign({}, q.d, { mesh: K.copy(q.d.mesh) }); } M.insts = M.insts.concat(o); sel.i.add(o.id); }); T.setSel(sel); T.done(); return false;
    });

    // ================= measuring, notes, axes =================
    tool('3DTAPE', ['TAPEMEASURE', 'T3'], 'Tape Measure', async function () {
        var a = await T.pt('Tape Measure: click the start  (from an edge it also makes a guide line)', { keywords: ['Guides ' + (T.noGuides ? 'on' : 'off'), 'Delete guides'] }); if (!a) return false;
        if (a.kw) { if (/^Del/.test(a.kw)) { A.snapshot(); T.model().notes = T.model().notes.filter(function (n) { return n.t !== 'line' && n.t !== 'point'; }); T.done(); } else T.noGuides = !T.noGuides; return true; } T.busy = true;
        var eg = a.k === 'edge' && a.edge && !a.edge.edge.c ? V.norm(V.sub(a.edge.b, a.edge.a)) : null, fix = function (p) { return eg ? V.mad(p, eg, -V.dot(V.sub(p, a.p), eg)) : p; }, b = await T.pt('Click the end, or type a distance', { base: a.p, preview: function (q) { var p = fix(q.p), l = [L(a.p, p, '#ffd54f', 2)]; if (eg) l.push(L(V.mad(p, eg, -1e5), V.mad(p, eg, 1e5), '#c7ccd6', 1, [7, 5])); return { lines: l, tip: len(V.dist(a.p, p)) }; } }); if (!b) return true;
        var p = fix(b.p), d = V.dist(a.p, p); if (d < 0.005) return true; A.toast(len(d)); T.say(len(d)); if (!T.noGuides) { if (eg) T.note({ t: 'line', p: p, d: eg }); else if (!b.point) T.note({ t: 'point', p: p, a: a.p }); } return true;
    });
    tool('3DPROTRACTOR', [], 'Protractor', async function () {
        var c = await T.pt('Protractor: click the corner of the angle  (arrow keys pick the axis)', { preview: function (q) { return protractor(q.p, turnAxis(q)); } }); if (!c) return false; T.busy = true; var n = turnAxis(c), a = 0; T.lock = null;
        var s = await T.pt('Click the first side', { base: c.p, planeFn: function () { if (T.lock && T.axes()[T.lock]) n = T.axes()[T.lock]; return { p: c.p, n: n }; }, preview: function (q) { var z = protractor(c.p, n); z.lines.push(L(c.p, q.p, WHITE, 1.5)); return z; } }); if (!s) return true; var u = V.norm(V.sub(s.p, c.p)), v = V.cross(n, u), dir = function (w) { return V.add(V.mul(u, Math.cos(w)), V.mul(v, Math.sin(w))); };
        var e = await T.pt('Click the second side, or type the angle', { base: c.p, plane: { p: c.p, n: n }, typed: function (t) { var k = number(t); return isFinite(k) ? { a: k } : null; }, preview: function (q) { a = angleOf(q, c.p, u, v); var z = protractor(c.p, n), d = dir(a); z.lines.push(L(c.p, s.p, GRAY, 1), L(V.mad(c.p, d, -1e5), V.mad(c.p, d, 1e5), '#c7ccd6', 1, [7, 5])); z.tip = deg(a).toFixed(1) + '\u00b0'; return z; } }); if (!e) return true;
        if (e.typed) a = e.typed.a * Math.PI / 180 * (a < 0 ? -1 : 1); A.toast('Angle ' + Math.abs(deg(a)).toFixed(2) + '\u00b0'); if (!T.noGuides) T.note({ t: 'line', p: c.p, d: dir(a) }); return true;
    });
    tool('3DDIM', ['DIM3'], 'Dimension', async function () {
        var a = await T.pt('Dimension: click the first point, or an edge'), b; if (!a) return false; T.busy = true; var cy = a.edge && a.edge.edge.c ? T.roundOf(a.edge) : null; if (cy) { var d0 = V.norm(V.sub(a.p, cy.c)); b = V.mad(cy.c, d0, -cy.r); a = { p: V.mad(cy.c, d0, cy.r) }; } else if (a.k === 'edge' && a.edge && !a.edge.edge.c) { b = a.edge.b; a = { p: a.edge.a }; } else { b = await T.pt('Click the second point', { base: a.p, preview: function (q) { return { lines: [L(a.p, q.p, WHITE, 1.5)], tip: len(V.dist(a.p, q.p)) }; } }); if (!b) return true; b = b.p; } if (V.dist(a.p, b) < 0.01) return true;
        var w = V.norm(V.sub(b, a.p)), f = T.axesOf().f, ax = T.axes(), n = ['x', 'y', 'z'].map(function (k) { return V.cross(w, ax[k]); }).filter(function (d) { return V.len(d) > 0.3; }).map(V.norm).sort(function (p, q) { return Math.abs(V.dot(q, f)) - Math.abs(V.dot(p, f)); })[0], side = function (p) { var d = V.sub(p, a.p); return V.mad(d, w, -V.dot(d, w)); };
        var o = await T.pt('Pull the dimension away and click', { osnap: false, plane: { p: a.p, n: n }, preview: function (q) { var d = side(q.p), p = V.add(a.p, d), r = V.add(b, d); return { lines: [L(a.p, p, WHITE, 1), L(b, r, WHITE, 1), L(p, r, WHITE, 1.5)], tip: len(V.dist(a.p, b)) }; } }); if (!o) return true; T.note(Object.assign({ t: 'dim', a: a.p, b: b, o: V.add(a.p, side(o.p)) }, cy ? { dia: 1 } : {})); return true;
    });
    tool('3DTEXT', ['LABEL3'], 'Text', async function () {
        var a = await T.pt('Text: click what it is about'); if (!a) return false; T.busy = true; var w = T.pickAny(A.mouse.sx, A.mouse.sy, { notes: false }), s0 = a.p.map(len).join(', '); if (a.k !== 'end' && w) { if (w.k === 'edge') { var ro = T.roundOf(w.hit); s0 = ro ? '\u2300' + len(2 * ro.r) : w.edge.c ? 'Curve' : len(V.dist(w.hit.a, w.hit.b)); } else if (w.k === 'face') s0 = E.sq(K.area(T.mesh(), w.face)); else if (w.k === 'inst') s0 = T.model().defs[w.inst.def].name; }
        var b = await T.pt('Click where the text goes', { osnap: false, plane: { p: a.p, n: T.axesOf().f }, preview: function (q) { return { lines: [L(a.p, q.p, WHITE, 1.5)], tip: s0 }; } }); if (!b) return true; var t = await UI.promptDialog('Text', s0, 'Add'); if (t) T.note({ t: 'text', a: a.p, p: b.p, s: String(t).slice(0, 300) }); return true;
    });
    tool('3DAXES', [], 'Axes', async function () {
        var set = function (v) { A.snapshot(); T.model().axes = v; T.done(); return false; }, o = await T.pt('Axes: click the new origin', { keywords: ['Reset'] }); if (!o) return false; if (o.kw) return set(null); T.busy = true; var x = await T.pt('Click the direction of the red axis', { base: o.p, preview: function (q) { return { lines: [L(o.p, q.p, COL.x, 2)] }; } }); if (!x) return true; var u = V.norm(V.sub(x.p, o.p)); if (!V.len(u)) return true;
        var y = await T.pt('Click the side of the green axis', { base: o.p, preview: function (q) { return { lines: [L(o.p, x.p, COL.x, 2), L(o.p, q.p, COL.y, 2)] }; } }); if (!y) return true; var d = V.sub(y.p, o.p), v = V.norm(V.mad(d, u, -V.dot(d, u))); return V.len(v) ? set({ o: o.p, x: u, y: v }) : true;
    });

    // ================= 3D text =================
    var fonts = {}; async function font(file) { // the outlines in a TrueType font
        if (fonts[file]) return fonts[file]; var d = new DataView(await (await fetch('fonts/' + file)).arrayBuffer()), tb = {}, i, u16 = function (o) { return d.getUint16(o); }, i16 = function (o) { return d.getInt16(o); }; for (i = 0; i < u16(4); i++) { var o = 12 + i * 16; tb[String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3))] = d.getUint32(o + 8); }
        var long = i16(tb.head + 50), nh = u16(tb.hhea + 34), cm = 0; for (i = 0; i < u16(tb.cmap + 2); i++) { var so = tb.cmap + d.getUint32(tb.cmap + 8 + i * 8); if (u16(so) === 4) cm = so; } var sc = u16(cm + 6) / 2, off = function (g) { return long ? d.getUint32(tb.loca + g * 4) : u16(tb.loca + g * 2) * 2; };
        var gid = function (c) { for (var k = 0; k < sc; k++) { if (c > u16(cm + 14 + k * 2)) continue; var s = u16(cm + 16 + sc * 2 + k * 2), dl = i16(cm + 16 + sc * 4 + k * 2), rp = cm + 16 + sc * 6 + k * 2, ro = u16(rp), g; if (c < s) return 0; if (!ro) return (c + dl) & 65535; g = u16(rp + ro + (c - s) * 2); return g ? (g + dl) & 65535 : 0; } return 0; };
        var glyph = function (g, deep) {
            var a = off(g), p = tb.glyf + a, nc, out = [], k; if (a === off(g + 1) || deep > 4) return out; nc = i16(p); p += 10;
            if (nc < 0) for (;;) { // made of other letters
                var fl = u16(p), ci = u16(p + 2), dx, dy, m = [1, 0, 0, 1], f2 = function () { var v = i16(p) / 16384; p += 2; return v; }; p += 4; if (fl & 1) { dx = i16(p); dy = i16(p + 2); p += 4; } else { dx = d.getInt8(p); dy = d.getInt8(p + 1); p += 2; }
                if (fl & 8) m[0] = m[3] = f2(); else if (fl & 64) { m[0] = f2(); m[3] = f2(); } else if (fl & 128) m = [f2(), f2(), f2(), f2()]; glyph(ci, (deep || 0) + 1).forEach(function (l) { out.push(l.map(function (q) { return { x: q.x * m[0] + q.y * m[2] + dx, y: q.x * m[1] + q.y * m[3] + dy, on: q.on }; })); }); if (!(fl & 32)) return out;
            }
            var ends = [], fs = [], N, s = 0; for (k = 0; k < nc; k++) { ends.push(u16(p)); p += 2; } p += 2 + u16(p); N = ends[nc - 1] + 1; while (fs.length < N) { var f = d.getUint8(p++), r = f & 8 ? d.getUint8(p++) : 0; fs.push(f); while (r--) fs.push(f); }
            var axis = function (short, same) { var v = 0; return fs.map(function (f) { if (f & short) { var z = d.getUint8(p++); v += f & same ? z : -z; } else if (!(f & same)) { v += i16(p); p += 2; } return v; }); }, xs = axis(2, 16), ys = axis(4, 32); ends.forEach(function (e) { var l = []; for (var q = s; q <= e; q++) l.push({ x: xs[q], y: ys[q], on: fs[q] & 1 }); s = e + 1; if (l.length > 2) out.push(l); }); return out;
        };
        return (fonts[file] = { em: u16(tb.head + 18), gid: gid, glyph: glyph, adv: function (g) { return u16(tb.hmtx + Math.min(g, nh - 1) * 4); } });
    }
    T.letters = async function (text, tall) { // pieces for K.areas, from 0,0. Capitals are that tall
        var f = await font('roboto-700.ttf'), s = tall / 0.711 / f.em, x = 0, out = [], cn = 0; Array.from(text).forEach(function (ch) {
            var g = f.gid(ch.codePointAt(0)), P = function (p) { return [(x + p.x) * s, p.y * s]; }; f.glyph(g, 0).forEach(function (l) {
                var q = [], i, k; l.forEach(function (p, n) { var z = l[(n + 1) % l.length]; q.push(p); if (!p.on && !z.on) q.push({ x: (p.x + z.x) / 2, y: (p.y + z.y) / 2, on: 1 }); }); while (!q[0].on) q.push(q.shift()); var last = q[0];
                for (i = 1; i <= q.length; i++) { var p = q[i % q.length]; if (p.on) { out.push({ a: P(last), b: P(p) }); last = p; continue; } var e = q[(i + 1) % q.length], c = 'L' + cn++, pr = last; for (k = 1; k <= 5; k++) { var t = k / 5, w = 1 - t, z = { x: last.x * w * w + 2 * p.x * t * w + e.x * t * t, y: last.y * w * w + 2 * p.y * t * w + e.y * t * t }; out.push({ a: P(pr), b: P(z), c: c }); pr = z; } last = e; i++; }
            }); x += f.adv(g);
        }); return out;
    };
    var upright = function (q) { var ax = T.axes(), k = T.lock && ax[T.lock], n = k || (q.face || q.k === 'face' ? q.n : V.mul(ax.y, -1)); if (k && V.dot(n, T.axesOf().f) > 0) n = V.mul(n, -1); var b = frame(n); return { u: b.u, v: V.cross(n, b.u), n: n }; }; // letters stand up, or lie on a face
    T.text3 = { s: 'Xuan CAD', h: 300, d: 50 }; tool('3DLETTERS', ['3DTEXTSOLID'], '3D Text', async function () {
        var o = T.text3, t = await UI.promptDialog('3D Text', o.s, 'Next'), ar, build = async function () { ar = K.areas(await T.letters(t, o.h), Math.min(0.01, o.h / 2000)); }; if (!t) return false; o.s = t; await build(); if (!ar.cells.length) { A.toast('Those letters are not in the font', 'warn'); return false; }
        for (;;) {
            var p = await T.pt('Click where the text goes  (' + len(o.h) + ' tall, ' + len(o.d) + ' thick)', { keywords: ['Height', 'Thickness'], preview: function (q) { var B = upright(q); return { lines: [].concat.apply([], ar.cells.slice(0, 120).map(function (c) { return ring(c.o.map(function (i) { return V.mad(V.mad(q.p, B.u, ar.pts[i][0]), B.v, ar.pts[i][1]); }), COL.face, 1.5); })) }; } }); if (!p) return false;
            if (p.kw) { var k = p.kw === 'Height' ? 'h' : 'd', n = await A.getNumber(k === 'h' ? 'Height of the letters' : 'Thickness', { def: o[k], tapDef: true }); if (n > 0) { o[k] = n; await build(); } continue; }
            var B = upright(p), m = K.extrude(ar, function (q) { return [q[0], q[1], 0]; }, [0, 0, o.d]); A.snapshot(); var g = T.addGroup(m, '"' + t + '"', false, [].concat(B.u, B.v, B.n, p.p)); T.setSel({ i: new Set([g.id]) }); T.done(); return false;
        }
    });

    // ================= section plane =================
    var secDir = function (q) { var ax = T.axes(), n = (T.lock && ax[T.lock]) || (q.face || q.k === 'face' ? q.n : ax.y); return V.dot(n, T.axesOf().f) > 0 ? V.mul(n, -1) : n; };
    tool('3DSECTION', ['SECTIONPLANE'], 'Section Plane', async function () {
        var a = await T.pt('Section Plane: click a face for its direction  (arrow keys pick an axis)', { preview: function (q) { return { lines: T.plate(q.p, secDir(q), COL.cen) }; } }); if (!a) return false; T.busy = true; var n = secDir(a), M = T.model(), d = 0, others = function () { return M.notes.map(function (z) { return z.t === 'sec' ? Object.assign({}, z, { on: false }) : z; }); };
        return T.pulling(async function (back) {
            var show = function () { back(); M.notes = others().concat({ id: '~', t: 'sec', p: V.mad(a.p, n, d), n: n, on: true }); }; show(); var b = await T.pt('Move the cut and click, or type how far', { base: a.p, line: { p: a.p, d: n }, osnap: false, typed: typedLen, live: function (q) { d = q.t; show(); }, preview: function () { return { tip: len(Math.abs(d)) }; } }); back(true); if (!b) return true;
            if (b.typed) d = b.typed.d * (d > 0 ? 1 : -1); A.snapshot(); var o = { id: T.newId('n'), t: 'sec', p: V.mad(a.p, n, d), n: n, on: true }; M.notes = others().concat(o); T.setSel({ n: new Set([o.id]) }); T.done(); return false;
        });
    });
    T.setCut = function (id) { A.snapshot(); var M = T.model(); M.notes = M.notes.map(function (n) { return n.t === 'sec' ? Object.assign({}, n, { on: n.id === id }) : n; }); T.done(); A.emit('three'); };
    quick('3DCUT', [], 'Section Cut On/Off', function (s, M) { var l = M.notes.filter(function (n) { return n.t === 'sec'; }); if (!l.length) { A.run('3DSECTION'); return; } T.setCut(l.some(function (n) { return n.on; }) ? null : l[l.length - 1].id); });

    // ================= camera =================
    var TELL = { orbit: 'drag to turn the view', pan: 'drag to slide the view', zoom: 'drag up to come closer, down to go back', win: 'drag a box around what you want to see', look: 'drag to look around', walk: 'hold and drag up to walk, to the sides to turn. The arrow keys work too', stand: 'click where you want to stand' };
    [['3DORBIT', ['ORBIT', '3DO'], 'Orbit', 'orbit'], ['3DPAN', [], 'Pan', 'pan'], ['3DZOOM', [], 'Zoom', 'zoom'], ['3DZOOMWINDOW', [], 'Zoom Window', 'win'], ['3DLOOK', ['LOOKAROUND'], 'Look Around', 'look'], ['3DWALK', ['WALK'], 'Walk', 'walk'], ['3DCAMERA', ['POSITIONCAMERA'], 'Position Camera', 'stand']].forEach(function (c) { T.MODES = T.MODES || {}; T.MODES[c[3]] = c[0]; quick(c[0], c[1], c[2], function () { T.mode = T.mode === c[3] ? null : c[3]; T.hot = null; A.emit('three'); A.redraw(); if (T.mode) A.toast(c[2] + ': ' + TELL[c[3]] + '. Esc stops'); }); });
    quick('3DPREVIOUS', [], 'Previous View', function () { T.previous(); }); quick('3DEXTENTS', [], 'Zoom Extents', function () { T.extents(); }); quick('3D', ['3DVIEW'], '3D View', function () { /* it is on now */ }); A.define('2D', ['2DVIEW'], function () { T.leave(); }, { instant: true, label: '2D View' });
    [['ISO', 'Iso', 0.7854, 0.6155], ['TOP', 'Top', 0, Math.PI / 2], ['FRONT', 'Front', 0, 0], ['RIGHT', 'Right', Math.PI / 2, 0], ['BACK', 'Back', Math.PI, 0], ['LEFT', 'Left', -Math.PI / 2, 0], ['BOTTOM', 'Bottom', 0, -Math.PI / 2]].forEach(function (v) { quick('3DVIEW' + v[0], [], v[1] + ' View', function () { T.fit(T.bounds(), { yaw: v[2], pitch: v[3] }); }); });
    quick('3DPERSPECTIVE', [], 'Perspective On/Off', function () { var c = T.cam(); c.flat = !c.flat; T.look(); A.redraw(); A.toast(c.flat ? 'Parallel view: no perspective' : 'Perspective view'); });
    T.STYLES = [['shaded', 'Shaded', 'd3shade'], ['plain', 'Hidden line', 'd3hidden'], ['noedge', 'Shaded without edges', 'd3noedge'], ['xray', 'X-ray', 'd3xray'], ['wire', 'Wireframe', 'd3wire']]; T.STYLES.forEach(function (s) { quick('3DSTYLE' + s[0].toUpperCase(), [], 'Style: ' + s[1], function () { T.style = s[0]; A.redraw(); }); });
    quick('3DSELECT', ['SELECT'], 'Select', function () { T.mode = null; if (A.cmd) { T.busy = false; A.cancel(); } A.emit('three'); });
    T.zoomBox = function (w) { var x = (w.a.x + w.b.x) / 2, y = (w.a.y + w.b.y) / 2, k = Math.min(A.cw / Math.max(20, Math.abs(w.a.x - w.b.x)), A.ch / Math.max(20, Math.abs(w.a.y - w.b.y))), p = T.under(x, y), c = T.cam(); T.fly({ t: p, d: Math.max(1, (c.flat ? c.d : V.dot(V.sub(p, T.eye(c)), T.axesOf(c).f)) / k) }, true); };
    var EYE = 1676, walk = null, floor = function (p) { // the highest floor under a place, but not above it
        var best = 0; T.baked().forEach(function (q) { var v = q.b.tri; for (var k = 0; k < v.length; k += 9) { var cx = v[k + 6], cy = v[k + 7], ax = v[k] - cx, ay = v[k + 1] - cy, bx = v[k + 3] - cx, by = v[k + 4] - cy, px = p[0] - cx, py = p[1] - cy, d = ax * by - bx * ay, s, t; if (Math.abs(d) < 1e-9) continue; s = (px * by - bx * py) / d; t = (ax * py - px * ay) / d; if (s < 0 || t < 0 || s + t > 1) continue; var z = s * v[k + 2] + t * v[k + 5] + (1 - s - t) * v[k + 8]; if (z <= p[2] && z > best) best = z; } }); return best;
    };
    T.stand = function (p) { T.remember(); var c = T.cam(); c.flat = false; c.pitch = 0; c.d = Math.min(c.d, 6000); c.t = V.mad([p[0], p[1], p[2] + EYE], T.axesOf(c).f, c.d); T.look(); A.redraw(); };
    function stroll() {
        if (!walk) return; var c = T.cam(), t = performance.now(), dt = Math.min(0.05, (t - walk.at) / 1000), ky = walk.keys, e = T.eye(c), v = walk.y + (ky.ArrowUp ? 90 : 0) - (ky.ArrowDown ? 90 : 0), w = walk.x + (ky.ArrowRight ? 110 : 0) - (ky.ArrowLeft ? 110 : 0); walk.at = t;
        c.flat = false; c.yaw -= w * dt * 0.006; var f = T.axesOf(c).f; e = V.mad(e, V.norm([f[0], f[1], 0]), v * dt * 28); e[2] += (floor([e[0], e[1], e[2] - EYE + 600]) + EYE - e[2]) * Math.min(1, dt * 8); c.t = V.mad(e, f, c.d); T.look(); A.redraw();
        if (walk.hold || Object.keys(ky).some(function (k) { return ky[k]; })) requestAnimationFrame(stroll); else walk = null;
    }
    var go = function () { if (!walk) { walk = { at: performance.now(), x: 0, y: 0, keys: {}, hold: false }; requestAnimationFrame(stroll); } return walk; }; T.walk = function (x, y) { if (x === null) { if (walk) { walk.hold = false; walk.x = walk.y = 0; } return; } Object.assign(go(), { hold: true, x: x, y: y }); }; T.walkKey = function (k, on) { if (on) go().keys[k] = true; else if (walk) walk.keys[k] = false; };
})(window.EdgeCAD, window.E, window.G, window.M3);
