/* Xuan CAD 3D: the model of a drawing, choosing, snapping (inference), asking for places, and the pointer.
   mesh3.js is the modelling engine, view3.js the camera and the picture, tools3.js the tools, tab3.js the ribbon tab.
   doc.m3 = { mesh: loose edges and faces, defs: { id: { name, comp, mesh } }, insts: [{ id, def, m: matrix, c: color, hide }], notes, axes, flat }
     A group is a def with one inst. The copies of a component share their def, so editing one changes them all.
     notes: { id, t: 'dim' | 'text' | 'line' | 'point' | 'sec' ... }: dimensions, labels, guides, section planes.
     flat: the 2D drawing lies on the ground instead of standing upright.
   Meshes are never changed in place: an edit puts a changed copy there (T.edit), so undo and the picture stay right. */
(function (A, E, G, K) {
    'use strict';
    var T = A.three, V = K.V, X = K.X, UI = A.ui, TAU = Math.PI * 2, cv = null;
    var fresh = function () { return { e: new Set(), f: new Set(), i: new Set(), n: new Set() }; };
    T.sel = fresh(); T.ctx = null; T.hit = null; T.hot = null; T.lock = null; T.tool = null; T.busy = false; T.hide2 = false;
    var COL = T.COL = { x: '#ff5a5a', y: '#3ddc70', z: '#5c93ff', end: '#35e07a', mid: '#35d6e0', cen: '#ff9f43', edge: '#ff5a5a', face: '#6aa2ff', line: '#ff5a5a', quad: '#35e07a', node: '#35e07a', origin: '#ffd54f', guide: '#c7ccd6' };
    var NAME = { end: 'Endpoint', mid: 'Midpoint', cen: 'Center', edge: 'On Edge', face: 'On Face', x: 'On Red Axis', y: 'On Green Axis', z: 'On Blue Axis', origin: 'Origin', guide: 'On Guide', quad: 'Quadrant', node: 'Point', line: 'On 2D line', lock: '' };
    var isAxis = T.isAxis = function (k) { return k === 'x' || k === 'y' || k === 'z'; }, len = T.len = function (v) { return E.len(v); };

    // ================= saving, undo, live collaboration =================
    function okMesh(q) {
        return q && Array.isArray(q.v) && Array.isArray(q.e) && Array.isArray(q.f) && q.v.every(function (p) { return Array.isArray(p) && p.length === 3 && p.every(isFinite); }) &&
            q.e.every(function (e) { return q.v[e.a] && q.v[e.b]; }) && q.f.every(function (f) { return Array.isArray(f.o) && K.loops(f).every(function (l) { return l.length > 2 && l.every(function (i) { return !!q.v[i]; }); }); });
    }
    function clean(m) { // from a file
        if (!m || typeof m !== 'object' || !m.mesh) return null;
        var o = Object.assign(T.blank(), m); if (!okMesh(o.mesh)) o.mesh = K.mesh(); o.defs = o.defs || {};
        Object.keys(o.defs).forEach(function (k) { if (!okMesh(o.defs[k].mesh)) delete o.defs[k]; });
        o.insts = (o.insts || []).filter(function (i) { return o.defs[i.def] && Array.isArray(i.m) && i.m.length === 12 && i.m.every(isFinite); });
        o.notes = Array.isArray(o.notes) ? o.notes : []; return o;
    }
    var ser = A.serialize; A.serialize = function (d) { d = d || A.doc; var o = ser(d); if (d.view2) o.view = d.view2; if (T.hasModel(d) || (d.m3 && d.m3.flat)) { o.m3 = d.m3; o.cam3 = d.cam3; } return o; };
    var load = A.loadInto; A.loadInto = function (d, data) { load(d, data); d.m3 = clean(data && data.m3) || undefined; var c = data && data.cam3; if (c && Array.isArray(c.t) && c.t.every(isFinite) && c.d > 0) d.cam3 = c; };
    // each group and component is one piece, the rest is one more
    var told = false, MAX = 380000, strings = new WeakMap(), str = function (o) { var s = strings.get(o); if (!s) strings.set(o, s = JSON.stringify(o)); return s; };
    T.pieces = function (d, put) {
        var m = d.m3; if (!m) return;
        var send = function (k, s) { if (s.length <= MAX) { put(k, s); return; } if (!told) { told = true; A.toast('A 3D part of this drawing is too big to share live. Split it into smaller groups', 'warn'); } };
        send('x', '{"id":"m3-x","mesh":' + str(m.mesh) + ',"insts":' + JSON.stringify(m.insts) + ',"notes":' + JSON.stringify(m.notes) + ',"axes":' + JSON.stringify(m.axes || null) + ',"flat":' + !!m.flat + ',"nid":' + (m.nid || 1) + '}');
        Object.keys(m.defs).forEach(function (k) { var q = m.defs[k]; send('d-' + k, '{"id":"m3-d-' + k + '","name":' + JSON.stringify(q.name) + ',"comp":' + !!q.comp + ',"mesh":' + str(q.mesh) + '}'); });
    };
    T.piece = function (d, k, v) {
        var m = T.model(d);
        if (k === 'x') { if (!v) { d.m3 = undefined; return; } ['mesh', 'insts', 'notes', 'axes', 'flat', 'nid'].forEach(function (q) { m[q] = v[q]; }); }
        else if (k.slice(0, 2) === 'd-') { if (v) m.defs[k.slice(2)] = { name: v.name, comp: v.comp, mesh: v.mesh }; else delete m.defs[k.slice(2)]; }
        T.ver++;
    };

    // ================= the model =================
    var inst = T.inst = function (id) { return T.model().insts.filter(function (i) { return i.id === id; })[0] || null; };
    var ctx = T.open = function () { var i = T.ctx && inst(T.ctx); if (!i) T.ctx = null; return i || null; }; // the group being edited
    T.mesh = function () { var i = ctx(); return i ? T.model().defs[i.def].mesh : T.model().mesh; };
    T.setMesh = function (q) { var m = T.model(), i = ctx(); if (i) { m.defs = Object.assign({}, m.defs); m.defs[i.def] = Object.assign({}, m.defs[i.def], { mesh: q }); } else m.mesh = q; };
    T.toL = function (p) { var i = ctx(); return i ? X.on(X.inv(i.m), p) : p; };
    T.toW = function (p) { var i = ctx(); return i ? X.on(i.m, p) : p; };
    T.dirL = function (d) { var i = ctx(); return i ? X.dir(X.inv(i.m), d) : d; };
    T.edit = function (fn) { var m = K.copy(T.mesh()), r = fn(m); if (r === false) return false; A.snapshot(); T.setMesh(m); T.done(); return r === undefined ? true : r; };
    T.done = function () { prune(); A.changed(); };
    function prune() {
        var m = T.model(), q = T.mesh(), has = function (l, s) { var ids = new Set(l.map(function (x) { return x.i; })); s.forEach(function (i) { if (!ids.has(i)) s.delete(i); }); };
        has(q.e, T.sel.e); has(q.f, T.sel.f); T.sel.i.forEach(function (i) { if (!inst(i)) T.sel.i.delete(i); });
        T.sel.n.forEach(function (i) { if (!m.notes.some(function (n) { return n.id === i; })) T.sel.n.delete(i); });
        var used = {}; m.insts.forEach(function (i) { used[i.def] = 1; }); Object.keys(m.defs).forEach(function (k) { if (!used[k]) delete m.defs[k]; });
    }
    A.on('change', function () { if (T.on && !T.frozen) prune(); });
    T.newId = function (p) { var m = T.model(), n; m.nid = m.nid || 1; do { n = p + m.nid++; } while (m.defs[n] || inst(n) || m.notes.some(function (x) { return x.id === n; })); return n; };
    T.addGroup = function (mesh, name, comp, x) {
        var m = T.model(), d = T.newId('s'), i = { id: T.newId('o'), def: d, m: x || X.I() };
        m.defs = Object.assign({}, m.defs); m.defs[d] = { name: name || (comp ? 'Component ' : 'Group ') + d.slice(1), comp: !!comp, mesh: mesh }; m.insts = m.insts.concat(i); return i;
    };
    T.copyInst = function (i, x) { // a component shares its shape, a group gets its own
        var m = T.model(), d = m.defs[i.def], o = Object.assign({}, i, { id: T.newId('o'), m: x ? X.mul(x, i.m) : i.m.slice() });
        if (!d.comp) { o.def = T.newId('s'); m.defs = Object.assign({}, m.defs); m.defs[o.def] = { name: d.name, comp: false, mesh: K.copy(d.mesh) }; }
        m.insts = m.insts.concat(o); return o;
    };
    T.note = function (o) { A.snapshot(); var m = T.model(); o.id = T.newId('n'); m.notes = m.notes.concat(o); T.done(); return o; };

    // ================= choosing =================
    T.any = function () { var s = T.sel; return T.on && s.e.size + s.f.size + s.i.size + s.n.size > 0; };
    var chose = function () { T.marked(); A.emit('sel'); };
    T.clear = function () { T.sel = fresh(); A.doc.sel = []; chose(); };
    T.setSel = function (s) { T.sel = Object.assign(fresh(), s); A.doc.sel = []; chose(); };
    A.on('doc', function () { T.sel = fresh(); T.ctx = null; T.hot = T.hit = null; T.frozen = null; });
    var tol = function () { return A.mouse.touch ? 17 : 8; }, mine = T.mine = function (q) { return (q.inst ? q.inst.id : null) === T.ctx; };
    var key = T.key = function (a, b) { return a < b ? a + '_' + b : b + '_' + a; };
    T.facesOf = function (m, e) { var k = key(e.a, e.b); return m.f.filter(function (f) { return K.loops(f).some(function (l) { return l.some(function (x, i) { return key(x, l[(i + 1) % l.length]) === k; }); }); }); };
    T.edgesOf = function (m, set) { var k = new Set(); m.f.forEach(function (f) { if (set.has(f.i)) K.loops(f).forEach(function (l) { l.forEach(function (x, i) { k.add(key(x, l[(i + 1) % l.length])); }); }); }); return m.e.filter(function (e) { return k.has(key(e.a, e.b)); }); };
    // what is at a screen place: { k: 'edge' | 'face' | 'inst' | 'note' | 'ent' | 'out', ... } or null
    T.pickAny = function (x, y, o) {
        o = o || {}; T.sync(x, y); var hf = T.pick(x, y), n = o.notes === false ? null : T.noteAt(x, y, hf, tol()); if (n) return { k: 'note', note: n };
        var ed = T.pickEdge(x, y, tol(), hf);
        if (ed) { if (mine(ed.q)) return { k: 'edge', edge: ed.edge, hit: ed }; if (!T.ctx && ed.inst) return { k: 'inst', inst: ed.inst, hit: ed }; }
        var e2 = o.two === false || T.hide2 ? null : A.pickAt(x, y), p2;
        if (e2) { // a filled 2D shape lies under a face that stands on it, a line shows through
            p2 = T.to3(A.s2w(x, y)); if (hf && (!T.seen(p2, hf) || (E.hitDist(e2, T.to2(p2)) === 0 && hf.z < T.project(p2).z * (1 + 1e-5) + 1e-3))) e2 = null;
            if (e2) return { k: 'ent', ent: e2, p: p2 };
        }
        if (!hf) return null; if (mine(hf.q)) return { k: 'face', face: hf.face, hit: hf };
        return !T.ctx && hf.inst ? { k: 'inst', inst: hf.inst, hit: hf } : { k: 'out' };
    };
    T.choose = function (w, add, n) { // n: clicks. 2 takes the face with its edges or opens a group, 3 everything that hangs together
        if (!add) { T.sel = fresh(); A.doc.sel = []; } var s = T.sel, flip = function (set, id) { if (add && set.has(id)) set.delete(id); else set.add(id); };
        if (!w || w.k === 'out') { if (!add && T.ctx) T.closeGroup(); else chose(); return; }
        if (w.k === 'note') flip(s.n, w.note.id);
        else if (w.k === 'inst') { if (n === 2) { T.openGroup(w.inst.id); return; } flip(s.i, w.inst.id); }
        else if (w.k === 'ent') A.expandGroups([w.ent]).forEach(function (e) { var k = A.doc.sel.indexOf(e.id); if (k < 0) A.doc.sel.push(e.id); else if (add) A.doc.sel.splice(k, 1); });
        else {
            var m = T.mesh();
            if (n >= 3) { var l = K.linked(m, new Set(w.k === 'edge' ? [w.edge.i] : []), new Set(w.k === 'face' ? [w.face.i] : [])); s.e = l.e; s.f = l.f; }
            else if (w.k === 'edge') { flip(s.e, w.edge.i); var onE = s.e.has(w.edge.i); if (w.edge.c) m.e.forEach(function (e) { if (e.c === w.edge.c) { if (onE) s.e.add(e.i); else s.e.delete(e.i); } }); if (n === 2) T.facesOf(m, w.edge).forEach(function (f) { s.f.add(f.i); }); }
            else { var on = !(add && s.f.has(w.face.i)); K.surface(m, w.face.i).forEach(function (i) { if (on) s.f.add(i); else s.f.delete(i); }); if (n === 2) T.edgesOf(m, s.f).forEach(function (e) { s.e.add(e.i); }); }
        }
        chose();
    };
    T.openGroup = function (id) { T.sel = fresh(); A.doc.sel = []; T.ctx = id; A.toast('Editing ' + T.model().defs[inst(id).def].name + '. Click outside it when you are done'); chose(); A.emit('three'); };
    T.closeGroup = function () { if (!T.ctx) return; var i = T.ctx; T.ctx = null; T.sel = fresh(); if (inst(i)) T.sel.i.add(i); chose(); A.emit('three'); };
    T.all = function () {
        var s = T.sel = fresh(), m = T.mesh(), M = T.model(); m.e.forEach(function (e) { s.e.add(e.i); }); m.f.forEach(function (f) { s.f.add(f.i); });
        if (!T.ctx) { M.insts.forEach(function (i) { if (!i.hide) s.i.add(i.id); }); M.notes.forEach(function (n) { s.n.add(n.id); }); A.doc.sel = T.hide2 ? [] : A.doc.ents.filter(A.pickable).map(function (e) { return e.id; }); } chose();
    };
    function windowPick(a, b) { // right to left also takes what it only touches
        var R = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) }, cross = b.x < a.x, s = T.sel, inn = function (p) { return p.z > 0 && G.inRect(p, R); };
        T.baked().forEach(function (q) {
            var me = mine(q); if (!me && T.ctx) return; var P = q.b.P.map(T.project), hitE = function (e) { var p = P[e.a], r = P[e.b]; return (inn(p) && inn(r)) || (cross && p.z > 0 && r.z > 0 && G.segRect(p, r, R)); };
            if (!me) { if (cross ? q.mesh.e.some(hitE) : P.every(inn)) s.i.add(q.inst.id); return; }
            var whole = function (l, hit) { return cross ? l.some(hit) : l.every(hit); }, curves = new Map(); // a curve, or a rounded side, is taken as one thing, never a piece of it
            q.mesh.e.forEach(function (e) { if (e.s || e.hide) return; var k = e.c ? 'c' + e.c : 'e' + e.i; if (curves.has(k)) curves.get(k).push(e); else curves.set(k, [e]); });
            curves.forEach(function (l) { if (whole(l, hitE)) l.forEach(function (e) { s.e.add(e.i); }); });
            var hitF = function (f) { var l = f.o; return cross ? l.some(function (i, k) { return inn(P[i]) || G.segRect(P[i], P[l[(k + 1) % l.length]], R); }) : l.every(function (i) { return inn(P[i]); }); };
            var up = new Map(), top = function (i) { while (up.has(i)) i = up.get(i); return i; }, soft = new Map(), sides = new Map(); q.mesh.e.forEach(function (e) { if (e.s) soft.set(key(e.a, e.b), null); });
            if (soft.size) q.mesh.f.forEach(function (f) { K.loops(f).forEach(function (l) { l.forEach(function (x, i) { var k = key(x, l[(i + 1) % l.length]), o = soft.get(k); if (o === undefined) return; if (o === null) { soft.set(k, f.i); return; } var a = top(o), b = top(f.i); if (a !== b) up.set(b, a); }); }); });
            q.mesh.f.forEach(function (f) { var k = top(f.i); if (sides.has(k)) sides.get(k).push(f); else sides.set(k, [f]); });
            sides.forEach(function (l) { if (whole(l, hitF)) l.forEach(function (f) { s.f.add(f.i); }); });
        });
        if (!T.ctx) {
            if (!T.hide2) A.doc.ents.forEach(function (e) { if (!A.pickable(e) || A.doc.sel.indexOf(e.id) >= 0) return; var l = E.samples(e).map(A.w2s); if (cross ? l.some(function (p, i) { return G.inRect(p, R) || (i > 0 && G.segRect(l[i - 1], p, R)); }) : l.length && l.every(function (p) { return G.inRect(p, R); })) A.doc.sel.push(e.id); });
            T.model().notes.forEach(function (n) { var p = n.t === 'sec' ? null : T.noteSpot(n); if (p && inn(p)) s.n.add(n.id); });
        }
        chose();
    }

    // ================= inference: what a place snaps to =================
    T.centerOf = function (segs) { // of a curve, when it is round
        if (segs.length < 3) return null;
        var a = segs[0][0], b = segs[Math.floor(segs.length / 3)][0], c = segs[Math.floor(segs.length * 2 / 3)][0], u = V.sub(b, a), w = V.sub(c, a), n = V.cross(u, w), l = V.dot(n, n); if (l < 1e-9) return null;
        var o = V.add(a, V.mul(V.add(V.mul(V.cross(w, n), V.dot(u, u)), V.mul(V.cross(n, u), V.dot(w, w))), 1 / (2 * l))), r = V.dist(o, a);
        return segs.every(function (s) { return Math.abs(V.dist(o, s[0]) - r) < r * 0.002 + 0.01; }) ? { c: o, r: r, n: V.norm(n) } : null;
    };
    var spots = new WeakMap(); function spotsOf(q) { // endpoints, midpoints and centers of one shape
        var s = spots.get(q.b); if (s) return s; s = []; var P = q.b.P, seen = {}, cur = {};
        q.mesh.e.forEach(function (e) { if (e.c) (cur[e.c] = cur[e.c] || []).push([P[e.a], P[e.b]]); if (e.s || e.hide) return; [e.a, e.b].forEach(function (i) { var z = seen[i] || (seen[i] = []); z.push(e.c || 0); }); if (!e.c) s.push({ p: V.lerp(P[e.a], P[e.b], 0.5), k: 'mid' }); });
        Object.keys(seen).forEach(function (i) { var z = seen[i]; if (!(z.length === 2 && z[0] && z[0] === z[1])) s.push({ p: P[i], k: 'end' }); }); // a round shape has no corners along the way
        Object.keys(cur).forEach(function (c) {
            var l = cur[c], o = T.centerOf(l), sum = [0, 0, 0], deg = {}, open = 0; l.forEach(function (e) { e.forEach(function (p) { var k = p.join(); deg[k] = (deg[k] || 0) + 1; }); sum = V.add(sum, e[0]); }); Object.keys(deg).forEach(function (k) { if (deg[k] === 1) open++; });
            if (o) s.push({ p: o.c, k: 'cen' }); else if (!open && l.length > 20) s.push({ p: V.mul(sum, 1 / l.length), k: 'cen' });
            if (open) { var m = l[Math.floor(l.length / 2)]; s.push({ p: l.length % 2 ? V.lerp(m[0], m[1], 0.5) : m[0], k: 'mid' }); } else if (o) { var b = K.basis(o.n); [V.mad(o.c, b.u, o.r), V.mad(o.c, b.u, -o.r), V.mad(o.c, b.v, o.r), V.mad(o.c, b.v, -o.r)].forEach(function (p) { if (l.some(function (e) { return V.dist(e[0], p) < 0.01; })) s.push({ p: p, k: 'quad' }); }); }
        }); spots.set(q.b, s); return s;
    }
    var closest = T.closest = function (r, o, d) { var w = V.sub(o, r.o), b = V.dot(r.d, d), k = 1 - b * b; return k < 1e-7 ? 0 : (b * V.dot(r.d, w) - V.dot(d, w)) / k; }; // along the line o + d, where the pointer's ray passes nearest
    var step = T.step = function () { var s = A.settings; return s.lenSnap ? s.lenSnapStep : s.snap ? s.snapSpacing : 0; };
    var rnd = T.rnd = function (v, px) { var g = step(); return g && g * px > 2 ? Math.round(v / g) * g : v; };
    var gridOn = function (p, n, o) { if (!step()) return p; var b = K.basis(n), q = V.sub(p, o), px = T.pxAt(p), u = V.dot(q, b.u), v = V.dot(q, b.v); return V.mad(V.mad(p, b.u, rnd(u, px) - u), b.v, rnd(v, px) - v); };
    function meet(p, d, q, e) { var w = V.sub(q, p), b = V.dot(d, e), k = 1 - b * b; return k < 1e-6 ? null : V.mad(p, d, (V.dot(d, w) - b * V.dot(e, w)) / k); } // on the line p + d, nearest to the line q + e
    /* o: base = the last place, plane { p, n } = stay in it, line { p, d } = stay on it, handles = only these grips, noface, osnap: false
       Gives { p, k (what it is), n (direction of the face there), point (a real point), dir (along an axis), face, edge, ent } */
    var infer = T.infer = function (x, y, o) {
        o = o || {}; var s = A.settings, M = s.osnapModes, ap = A.mouse.touch ? 22 : s.aperture, r = T.ray(x, y), ax = T.axes(), B = o.base, best = null, bd = ap, snapOn = s.osnap && o.osnap !== false;
        if (o.handles) { bd = Math.max(ap, 16); o.handles.forEach(function (g) { var p = T.project(g.p), d = Math.hypot(p.x - x, p.y - y); if (p.z > 0 && d < bd) { bd = d; best = { p: g.p, k: 'handle', g: g }; } }); return best || { p: null, k: 'none' }; }
        if (o.line) {
            var hs = snapOn ? infer(x, y, { points: true }) : null, t0; if (hs) { t0 = V.dot(V.sub(hs.p, o.line.p), o.line.d); return { p: V.mad(o.line.p, o.line.d, t0), t: t0, k: hs.k, ref: hs.p }; }
            t0 = closest(r, o.line.p, o.line.d); t0 = rnd(t0, T.pxAt(V.mad(o.line.p, o.line.d, t0))); return { p: V.mad(o.line.p, o.line.d, t0), t: t0, k: 'lock' };
        }
        var fh = T.pick(x, y), offer = function (p, k, w, more) { var q = T.project(p); if (q.z <= 0) return; var d = Math.hypot(q.x - x, q.y - y) * w; if (d < bd && !T.clipped(p) && T.seen(p, fh, ap)) { bd = d; best = Object.assign({ p: p, k: k, point: true }, more); } };
        if (snapOn) {
            T.baked().forEach(function (q) { spotsOf(q).forEach(function (z) { if (M[z.k] !== false) offer(z.p, z.k, z.k === 'end' ? 1 : 1.15, { inst: q.inst }); }); });
            offer(ax.o, 'origin', 1.2); T.model().notes.forEach(function (n) { if (n.t === 'point') offer(n.p, 'guide', 1); });
            if (!T.hide2) { // the 2D drawing
                T.sync(x, y); var w = A.s2w(x, y), lim = ap / A.doc.view.scale;
                if (Math.abs(w.x) < 1e8) A.doc.ents.forEach(function (e) { if (e.human || !A.visible(e) || e.type === 'joint') return; var b = E.bbox(e); if (w.x < b.x1 - lim || w.x > b.x2 + lim || w.y < b.y1 - lim || w.y > b.y2 + lim) return; E.snaps(e).forEach(function (z) { if (M[z.k] !== false) offer(T.to3(z.p), NAME[z.k] ? z.k : 'node', z.k === 'end' ? 1.02 : 1.17); }); });
            }
        }
        if (o.points) return best;
        var held = T.lock && (ax[T.lock] || T.lock.d);
        if (B && held && !o.plane) { var t = best ? V.dot(V.sub(best.p, B), held) : rnd(closest(r, B, held), T.pxAt(B)); return { p: V.mad(B, held, t), k: T.lock.d ? 'lock' : T.lock, ref: best && best.p, dir: held, face: fh, n: fh && fh.n }; }
        var near = null;
        if (!best && snapOn) {
            var ed = T.pickEdge(x, y, ap * 0.75, fh); if (ed) near = { p: ed.p, k: 'edge', edge: ed, inst: ed.inst };
            if (!near && !T.hide2) {
                var e2 = A.pickAt(x, y, function (e) { return !e.human && e.type !== 'hatch' && e.type !== 'image'; }), wp = A.s2w(x, y), bp = null, be = Infinity;
                if (e2) { E.prims(e2).forEach(function (p) { var q = G.nearestOnPrim(wp, p), d = G.dist(q, wp); if (d < be) { be = d; bp = q; } }); if (bp && T.seen(T.to3(bp), fh, ap)) near = { p: T.to3(bp), k: 'line', ent: e2 }; }
            }
            T.model().notes.forEach(function (n) { if (near || n.t !== 'line') return; var c = T.near2(V.mad(n.p, n.d, -1e5), V.mad(n.p, n.d, 1e5), x, y); if (c && c.d < ap * 0.7) near = { p: c.p, k: 'guide' }; });
        }
        if (!best && B && !o.plane) { // along an axis from the last place
            var ba = null, bt = ap * 0.8; ['x', 'y', 'z'].forEach(function (k) { var t = closest(r, B, ax[k]), p = V.mad(B, ax[k], t), q = T.project(p), d = Math.hypot(q.x - x, q.y - y); if (q.z > 0 && Math.abs(t) * T.pxAt(B) > 6 && d < bt) { bt = d; ba = { p: V.mad(B, ax[k], rnd(t, T.pxAt(p))), k: k, dir: ax[k] }; } });
            if (ba) { if (near) { var pn = near.edge ? meet(B, ba.dir, near.edge.a, V.norm(V.sub(near.edge.b, near.edge.a))) : V.mad(B, ba.dir, V.dot(V.sub(near.p, B), ba.dir)); if (pn && V.dist(pn, near.p) * T.pxAt(near.p) < ap) ba.p = pn; } if (fh) { ba.n = fh.n; ba.face = fh; } return ba; }
        }
        if (best) {
            if (o.plane) { var off = V.dot(V.sub(best.p, o.plane.p), o.plane.n); if (Math.abs(off) > 0.005) { best.ref = best.p; best.p = V.mad(best.p, o.plane.n, -off); } }
            if (fh) { best.n = fh.n; best.face = fh; } return best;
        }
        if (o.plane) { var pp = T.onPlane(r, o.plane.p, o.plane.n); if (!pp) return null; if (near && Math.abs(V.dot(V.sub(near.p, o.plane.p), o.plane.n)) < 0.01) return near; return { p: gridOn(pp, o.plane.n, o.plane.p), k: 'plane', n: o.plane.n }; }
        if (near) { if (fh) { near.n = fh.n; near.face = fh; } return near; }
        if (fh) return { p: gridOn(fh.p, fh.n, V.mad(ax.o, fh.n, V.dot(V.sub(fh.p, ax.o), fh.n))), k: 'face', n: fh.n, face: fh, inst: fh.inst };
        // empty space: the ground, or an upright plane when the ground is seen from the side
        var f = T.axesOf().f, c = T.cam(), side = Math.abs(V.dot(f, ax.y)) > Math.abs(V.dot(f, ax.x)) ? ax.y : ax.x, up = Math.abs(V.dot(f, ax.z)) > (B ? 0.2 : 0.1) ? ax.z : side, g = T.onPlane(r, B || ax.o, up);
        if (!g || V.dist(g, T.eye()) > c.d * 12) { up = side; g = T.onPlane(r, B || c.t, up) || c.t; }
        return { p: gridOn(g, up, V.mad(ax.o, up, V.dot(V.sub(g, ax.o), up))), k: 'free', n: up };
    };

    // ================= asking for a place =================
    /* T.pt(message, o) waits for a click or something typed: null (Enter), { kw }, { typed } or what infer() gives. Besides the options of infer():
         typed(text) reads other input, planeFn() gives the plane each time, scan(x, y) looks for something else than a place, hover lights up what is there,
         live(hit) runs on every move, preview(hit) gives { lines, dots, tip } to draw, ctrl() is for the Ctrl key,
         stroke: begin(hit, x, y) and more(x, y) run while the pointer is held down */
    T.pt = function (msg, o) { return A.ask('p3', msg, o || {}); };
    var sub = A.submit; A.submit = function (text) {
        var r = A.req; sub(text); if (!r || r.kind !== 'p3' || A.req !== r) return; // core.js has done the keywords and typed()
        var t = (text || '').trim(), p; if (!t) { A.finishReq(null); return; }
        p = T.parse(t, r.opts); if (p) A.finishReq(p); else A.log(r.opts.base ? 'Type a length, or @x,y,z from the last point' : 'Type a place like 100,0,50', 'warn');
    };
    T.parse = function (t, o) {
        var rel = /^[@<]/.test(t), s = t.replace(/^[@<]|>$/g, '').replace(/(\d)\s+(?=\d+\/)/g, '$1-').replace(/\s+/g, '').split(','), n = s.map(A.units.parse), h = T.hit;
        if (s.length === 3 && n.every(isFinite)) return { p: rel && o.base ? V.add(o.base, n) : n, k: 'typed' };
        if (s.length !== 1 || !o.base || !isFinite(n[0]) || !h || !h.p) return null;
        var d = h.dir ? V.mul(h.dir, V.dot(V.sub(h.p, o.base), h.dir) < 0 ? -1 : 1) : V.norm(V.sub(h.p, o.base)); return V.len(d) ? { p: V.mad(o.base, d, n[0]), k: 'typed', n: h.n } : null; // a length goes where the pointer is
    };
    // a tool: fn is one round of it. It starts again until Esc; Esc halfway only gives up that round
    T.define = function (name, al, label, fn) {
        A.define(name, al, async function (arg) {
            if (!T.enter()) return; var tok = A.cmd && A.cmd.token, on = function () { return !!A.cmd && A.cmd.token === tok; }; T.tool = name; T.mode = null; A.emit('three');
            try {
                for (;;) {
                    var more; T.lock = null; T.busy = false;
                    try { more = await fn(arg); } catch (e) { if (e !== A.CANCEL || !on() || !T.busy) throw e; more = true; } finally { T.frozen = null; T.hot = null; T.busy = false; }
                    if (!more || !on()) return; arg = undefined;
                }
            } finally { if (!A.cmd || on()) { T.tool = null; T.hit = null; setTimeout(function () { A.emit('three'); }, 0); } A.redraw(); }
        }, { label: label });
    };
    // shows a changed model while a tool works. Everything is put back after; back() does that earlier
    T.pulling = async function (fn) {
        var m = T.model(), keep = { mesh: m.mesh, defs: m.defs, insts: m.insts, notes: m.notes, nid: m.nid }, done = false, back = function (end) { if (done) return; Object.assign(m, keep); if (end) { done = true; T.frozen = null; } };
        T.frozen = T.baked(true); try { return await fn(back); } finally { back(true); }
    };
    T.say = function (v, what) { A.log((what || 'Distance') + ' = ' + v); };

    // ================= pointer =================
    var at = function (e) { var r = cv.getBoundingClientRect(), k = A.uiZoom || 1; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; };
    var pts = {}, st = null, ges = null, clicks = { t: 0, n: 0, x: 0, y: 0 }, grab = function (e) { try { cv.setPointerCapture(e.pointerId); } catch (x) { /* gone already */ } };
    var simOn = function () { return !!(A.physics && A.physics.active); }, two = function () { return (A.cmd && !T.tool) || simOn() || (A.req && A.req.kind !== 'p3'); }; // a 2D tool has the pointer: core.js does it
    T.sync = function (x, y) { // core.js counts in pixels for each mm of the 2D drawing: here at the pointer
        if (!T.on || !A.doc.view.three) return; if (x == null) { x = A.mouse.sx; y = A.mouse.sy; } T.look();
        var s = T.sheet(), c = T.cam(), p = A.mouse.inside ? T.onPlane(T.ray(x, y), s.o, s.n) : null; if (!p || V.dist(p, T.eye()) > c.d * 8) p = V.mad(c.t, s.n, -V.dot(c.t, s.n));
        var v = A.doc.view, q = T.to2(p); v.cx = q.x; v.cy = q.y; v.scale = T.pxAt(p);
    };
    var opts = T.opts = function () { var o = A.req && A.req.kind === 'p3' ? A.req.opts : null; if (o && o.planeFn) o.plane = o.planeFn(); return o; };
    function feel(x, y) { // the pointer is there now
        A.mouse.sx = x; A.mouse.sy = y; A.mouse.inside = true; T.sync(x, y); var o = opts(), w;
        if (o) {
            if (o.hover) { w = T.pickAny(x, y); T.hot = w && w.k !== 'out' ? w : null; }
            T.hit = o.scan ? o.scan(x, y) : infer(x, y, o); if (o.fields && T.boxes) T.hit = T.boxes.held(o, T.hit); if (o.live && T.hit && (T.hit.p || T.hit.t != null)) { try { o.live(T.hit); } catch (e) { console.error(e); } }
        } else if (!A.cmd && !T.mode) { T.hit = null; w = A.mouse.touch ? null : T.pickAny(x, y); T.hot = w && w.k !== 'out' ? w : null; }
        A.emit('cursor', T.to2((T.hit && T.hit.p) || T.ground(x, y))); A.redraw();
    }
    T.again = function () { if (T.on && opts()) feel(A.mouse.sx, A.mouse.sy); };
    T.ground = function (x, y) { var s = T.sheet(); return T.onPlane(T.ray(x, y), s.o, s.n) || [0, 0, 0]; };
    function place(x, y) { // a click for a tool
        feel(x, y); var r = A.req, q = T.hit; if (!r || r.kind !== 'p3' || !q || (r.opts.handles && !q.g)) return; if (r.opts.base) T.lock = null; A.finishReq(q);
    }
    function nav(x, y, kind) { T.stop(); if (kind !== 'stand') T.remember(); return { nav: kind, x: x, y: y, lx: x, ly: y, p: T.under(x, y) }; }
    function drag(s, x, y) {
        var dx = x - s.lx, dy = y - s.ly; s.lx = x; s.ly = y;
        if (s.nav === 'orbit') T.orbit(dx, dy, s.p); else if (s.nav === 'pan') T.pan(dx, dy, s.p); else if (s.nav === 'zoom') T.zoom(s.x, s.y, Math.exp(-dy * 0.01), s.p); else if (s.nav === 'look') T.turn(dx, dy);
        else if (s.nav === 'win') { T.win = { a: { x: s.x, y: s.y }, b: { x: x, y: y }, zoom: true }; A.redraw(); } else if (s.nav === 'walk') T.walk((x - s.x) * 0.8, s.y - y);
    }
    function down(e) {
        if (!T.on || e.target !== cv) return; var q = at(e), b2 = two(); A.mouse.touch = e.pointerType !== 'mouse'; pts[e.pointerId] = q;
        if (Object.keys(pts).length >= 2) { // two fingers slide and zoom
            if (b2) return; e.stopPropagation(); var l = Object.values(pts); st = null; T.win = null; T.stop(); T.remember(); ges = { d: Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y), x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2 }; ges.p = T.under(ges.x, ges.y); return;
        }
        var own = function () { e.stopPropagation(); grab(e); };
        if (e.button === 1 || e.button === 2) { e.preventDefault(); own(); st = nav(q.x, q.y, e.shiftKey && e.button === 1 ? 'pan' : 'orbit'); st.right = e.button === 2; return; }
        if (A.spaceDown || A.panMode) { own(); st = nav(q.x, q.y, 'pan'); return; }
        if (T.mode) { own(); st = nav(q.x, q.y, T.mode); return; }
        A.mouse.inside = true; T.sync(q.x, q.y); if (b2) return; if (!A.req && !A.cmd && A.doc.sel.length && A.gripAt(q.x, q.y)) return; // a blue grip of a 2D object
        own(); var f = document.activeElement; if (A.mouse.touch && f && f.blur) f.blur();
        if (A.req) {
            var o = A.req.opts; if (o.stroke) { feel(q.x, q.y); st = { stroke: o, r: A.req, x: q.x, y: q.y, on: !A.mouse.touch }; if (st.on) o.begin(T.hit || {}, q.x, q.y); return; }
            st = { tool: true, x: q.x, y: q.y, r: A.req }; if (A.mouse.touch) feel(q.x, q.y); else { st.r = null; place(q.x, q.y); } return; // a finger may still turn out to be two
        }
        if (A.cmd) return; st = { sel: true, x: q.x, y: q.y, add: e.shiftKey || e.ctrlKey, hit: T.pickAny(q.x, q.y) };
    }
    function moved(e) {
        if (!T.on || (e.target !== cv && !pts[e.pointerId])) return; var q = at(e); if (pts[e.pointerId]) pts[e.pointerId] = q; if (e.pointerType === 'mouse') A.mouse.touch = false;
        if (ges) {
            e.stopPropagation(); var l = Object.values(pts); if (l.length < 2) return; var d = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y), x = (l[0].x + l[1].x) / 2, y = (l[0].y + l[1].y) / 2;
            T.pan(x - ges.x, y - ges.y, ges.p); if (ges.d > 10 && d > 10) T.zoom(x, y, d / ges.d, ges.p); ges.d = d; ges.x = x; ges.y = y; return;
        }
        if (st && st.nav) { e.stopPropagation(); if (!st.moved && Math.hypot(q.x - st.x, q.y - st.y) < 4) return; st.moved = true; drag(st, q.x, q.y); return; }
        if (T.mode) { e.stopPropagation(); A.mouse.sx = q.x; A.mouse.sy = q.y; A.mouse.inside = true; return; }
        if (!st && two()) { A.mouse.sx = q.x; A.mouse.sy = q.y; A.mouse.inside = true; T.sync(q.x, q.y); return; }
        e.stopPropagation(); if (!st) { feel(q.x, q.y); return; }
        if (!st.moved && Math.hypot(q.x - st.x, q.y - st.y) > (A.mouse.touch ? 10 : 5)) {
            st.moved = true; if (st.tool && st.r && A.req === st.r) { place(st.x, st.y); st.r = null; }
            if (st.stroke && !st.on) { st.on = true; st.stroke.begin(infer(st.x, st.y, st.stroke) || {}, st.x, st.y); }
        }
        if (st.stroke) { if (st.on) { A.mouse.sx = q.x; A.mouse.sy = q.y; st.stroke.more(q.x, q.y); A.redraw(); } return; }
        if (st.tool) { feel(q.x, q.y); return; } if (!st.moved) return;
        if (A.mouse.touch && !st.hit) { st = nav(st.x, st.y, 'orbit'); st.moved = true; return; } // one finger on empty space turns the view
        T.win = { a: { x: st.x, y: st.y }, b: q }; A.redraw();
    }
    function up(e) {
        if (!T.on || !pts[e.pointerId]) return; var q = at(e), s = st; delete pts[e.pointerId]; if (ges) { e.stopPropagation(); if (Object.keys(pts).length < 2) ges = null; st = null; return; }
        if (!s) return; e.stopPropagation(); st = null; if (e.type === 'pointercancel') { T.win = null; T.walk(null); A.redraw(); return; }
        if (s.nav) {
            T.walk(null); if (s.nav === 'win' && T.win) { var w = T.win; T.win = null; T.mode = null; T.zoomBox(w); A.emit('three'); }
            if (s.nav === 'stand') { T.stand(s.p); T.mode = 'look'; A.emit('three'); A.log('Look Around: drag to look. Esc stops'); } if (s.right && !s.moved) rightClick(e, q); return;
        }
        if (s.stroke) { if (!s.on) s.stroke.begin(infer(s.x, s.y, s.stroke) || {}, s.x, s.y); if (A.req === s.r) A.finishReq({ stroke: true }); return; }
        if (s.tool) { // a click, or the end of a drag that is the second place
            var o = A.req && A.req.kind === 'p3' ? A.req.opts : null; if (!s.moved) { if (s.r && A.req === s.r) place(s.x, s.y); } else if (o && !o.pass && (o.base || o.line || o.plane) && Math.hypot(q.x - s.x, q.y - s.y) > 10) place(q.x, q.y); return;
        }
        if (T.win) { var z = T.win; T.win = null; if (!s.add) { T.sel = fresh(); A.doc.sel = []; } windowPick(z.a, z.b); A.redraw(); return; }
        var t = performance.now(); clicks.n = t - clicks.t < 400 && Math.hypot(q.x - clicks.x, q.y - clicks.y) < 12 ? clicks.n + 1 : 1; clicks.t = t; clicks.x = q.x; clicks.y = q.y; T.choose(T.pickAny(q.x, q.y), s.add, clicks.n); if (A.mouse.touch) T.hot = null;
    }
    function rightClick(e, q) { // Enter for a tool, else the menu for what is there
        if (simOn()) return; if (A.req || A.cmd) { A.submit(''); return; } var w = T.pickAny(q.x, q.y), s = T.sel;
        if (w && w.k !== 'out') { var on = w.k === 'edge' ? s.e.has(w.edge.i) : w.k === 'face' ? s.f.has(w.face.i) : w.k === 'inst' ? s.i.has(w.inst.id) : w.k === 'note' ? s.n.has(w.note.id) : A.doc.sel.indexOf(w.ent.id) >= 0; if (!on) T.choose(w, false, 1); }
        if (w && w.k === 'ent') UI.contextMenu(e.clientX, e.clientY, A.s2w(q.x, q.y)); else T.menu(e.clientX, e.clientY);
    }
    document.addEventListener('keydown', function (e) {
        if (!T.on || A.tab !== 'doc' || document.body.classList.contains('Chem_Open') || (e.target.closest && e.target.closest('.Modal'))) return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !(e.target.id === 'cmdInput' && !e.target.value)) return;
        var ax = { ArrowRight: 'x', ArrowLeft: 'y', ArrowUp: 'z', ArrowDown: 'z' }[e.key], stop = function () { e.preventDefault(); e.stopPropagation(); };
        if (ax && (T.mode === 'walk' || T.mode === 'look')) { stop(); T.walkKey(e.key, true); return; } var o = opts(); if (!o) return; if (o.fields && T.boxes.key(e)) { e.stopPropagation(); return; }
        if (ax) { stop(); T.lock = T.lock === ax ? null : ax; feel(A.mouse.sx, A.mouse.sy); } // arrow keys hold an axis
        else if (e.key === 'Shift' && !e.repeat && o.base && !o.plane && !o.line && T.hit && T.hit.p) { var d = V.norm(V.sub(T.hit.p, o.base)); if (V.len(d)) { T.lock = isAxis(T.hit.k) ? T.hit.k : { d: d }; T.shift = true; } } // Shift holds the direction
        else if (e.key === 'Control' && !e.repeat && o.ctrl) { o.ctrl(); feel(A.mouse.sx, A.mouse.sy); }
    }, true);
    document.addEventListener('keyup', function (e) { if (/^Arrow/.test(e.key)) T.walkKey(e.key, false); if (e.key === 'Shift' && T.shift) { T.shift = false; T.lock = null; if (T.on && opts()) feel(A.mouse.sx, A.mouse.sy); } }, true);

    // ================= drawing over the picture =================
    var S = T.project, line2 = T.line = function (a, b, c, w, d) { return { a: a, b: b, c: c, w: w, d: d }; };
    T.ring = function (p, c, w) { return p.map(function (q, i) { return line2(q, p[(i + 1) % p.length], c, w); }); };
    T.path = function (p, c, w) { return p.slice(1).map(function (q, i) { return line2(p[i], q, c, w); }); };
    function stroke(c, l) {
        var a = S(l.a), b = S(l.b), lim = T.cam().d * 1e-3; if (a.z < lim && b.z < lim) return; if (a.z < lim || b.z < lim) { var m = S(V.lerp(l.a, l.b, (lim - a.z) / (b.z - a.z) + (a.z < lim ? 1e-6 : -1e-6))); if (a.z < lim) a = m; else b = m; }
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.strokeStyle = l.c; c.lineWidth = l.w || 1.5; c.setLineDash(l.d || []); c.stroke();
    }
    function tip(c, x, y, s, col) {
        c.font = '12px "Segoe UI", Roboto, sans-serif'; c.setLineDash([]); var w = c.measureText(s).width + 14; x = Math.min(x, A.cw - w - 4); if (y > A.ch - 26) y -= 46;
        c.fillStyle = 'rgba(20,22,26,0.92)'; c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 1; c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, 22, 4); else c.rect(x, y, w, 22); c.fill(); c.stroke();
        c.fillStyle = col || '#e8e8e8'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(s, x + 7, y + 11.5);
    }
    T.noteSpot = function (n) { return S(n.t === 'dim' ? V.lerp(n.o, V.add(n.b, V.sub(n.o, n.a)), 0.5) : n.p); };
    T.noteAt = function (x, y, hf, t) {
        var best = null; if (T.ctx) return null; (A.doc.m3 ? A.doc.m3.notes : []).forEach(function (n) {
            var d = Infinity, seg = function (a, b) { var c = T.near2(a, b, x, y); if (c) d = Math.min(d, c.d); }, p;
            if (n.t === 'dim') { seg(n.o, V.add(n.b, V.sub(n.o, n.a))); p = T.noteSpot(n); if (p.z > 0 && Math.abs(p.x - x) < 30 && Math.abs(p.y - y) < 11) d = 0; } else if (n.t === 'line') seg(V.mad(n.p, n.d, -1e5), V.mad(n.p, n.d, 1e5));
            else if (n.t === 'point') { p = S(n.p); if (T.seen(n.p, hf)) d = Math.hypot(p.x - x, p.y - y); } else if (n.t === 'text') { p = S(n.p); if (p.z > 0 && x > p.x - 8 && x < p.x + (n.w || 40) + 8 && Math.abs(p.y - y) < 12) d = 0; seg(n.a, n.p); } else if (n.t === 'sec') T.plate(n.p, n.n, '').forEach(function (q) { seg(q.a, q.b); });
            if (d < t && (!best || d < best.d)) best = { n: n, d: d };
        }); return best && best.n;
    };
    T.plate = function (p, n, c) { // a section plane: a frame around the model with arrows that show which way it looks
        var b = T.bounds(true) || [[p[0] - 500, p[1] - 500, p[2] - 500], [p[0] + 500, p[1] + 500, p[2] + 500]], B = K.basis(n), u = [1e300, -1e300], v = [1e300, -1e300];
        for (var i = 0; i < 8; i++) { var q = V.sub([b[i & 1][0], b[i >> 1 & 1][1], b[i >> 2 & 1][2]], p), qu = V.dot(q, B.u), qv = V.dot(q, B.v); u = [Math.min(u[0], qu), Math.max(u[1], qu)]; v = [Math.min(v[0], qv), Math.max(v[1], qv)]; }
        var m = Math.max(u[1] - u[0], v[1] - v[0]) * 0.08, at2 = function (x, y) { return V.mad(V.mad(p, B.u, x), B.v, y); }, c4 = [at2(u[0] - m, v[0] - m), at2(u[1] + m, v[0] - m), at2(u[1] + m, v[1] + m), at2(u[0] - m, v[1] + m)], o = T.ring(c4, c, 2); c4.forEach(function (z) { o.push(line2(z, V.mad(z, n, -m * 1.3), c, 2)); }); return o;
    };
    function label(c, x, y, s, col, mid) { c.font = '12px "Segoe UI", Roboto, sans-serif'; var w = c.measureText(s).width; c.setLineDash([]); c.fillStyle = A.css['--canvas']; c.globalAlpha = 0.8; c.fillRect(mid ? x - w / 2 - 4 : x, y - 9, w + 8, 18); c.globalAlpha = 1; c.fillStyle = col; c.textAlign = mid ? 'center' : 'left'; c.textBaseline = 'middle'; c.fillText(s, mid ? x : x + 4, y); return w; }
    function head(c, p, a, col) { c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + 9 * Math.cos(a + 0.3), p.y + 9 * Math.sin(a + 0.3)); c.lineTo(p.x + 9 * Math.cos(a - 0.3), p.y + 9 * Math.sin(a - 0.3)); c.fillStyle = col; c.fill(); }
    function notes(c) {
        var fg = A.lightCanvas ? '#20242c' : '#dfe5ee', hv = T.hot && T.hot.k === 'note' ? T.hot.note.id : null, soft = '#8b95a5';
        T.model().notes.forEach(function (n) {
            var on = T.sel.n.has(n.id) || hv === n.id, col = on ? A.css['--select'] : fg, p, q, m;
            if (n.t === 'dim') {
                var k = V.sub(n.o, n.a), b = V.add(n.b, k); [[n.a, n.o], [n.b, b]].forEach(function (z) { stroke(c, line2(z[0], V.mad(z[1], V.norm(k), 8 / T.pxAt(z[1])), col, 1)); }); stroke(c, line2(n.o, b, col, 1.3)); p = S(n.o); q = S(b); m = T.noteSpot(n); if (p.z <= 0 || q.z <= 0) return;
                var a = Math.atan2(q.y - p.y, q.x - p.x); head(c, p, a, col); head(c, q, a + Math.PI, col); label(c, m.x, m.y, (n.dia ? '\u2300' : '') + len(V.dist(n.a, n.b)), col, true);
            } else if (n.t === 'text') { stroke(c, line2(n.a, n.p, col, 1.2)); p = S(n.a); q = S(n.p); if (q.z <= 0) return; if (p.z > 0) { c.beginPath(); c.arc(p.x, p.y, 2.6, 0, TAU); c.fillStyle = col; c.fill(); } n.w = Math.round(label(c, q.x, q.y, n.s, col, false)); }
            else if (n.t === 'line') stroke(c, line2(V.mad(n.p, n.d, -1e5), V.mad(n.p, n.d, 1e5), on ? col : soft, 1, [8, 6]));
            else if (n.t === 'point') { if (n.a) stroke(c, line2(n.a, n.p, on ? col : soft, 1, [8, 6])); p = S(n.p); if (p.z <= 0) return; c.setLineDash([]); c.beginPath(); c.moveTo(p.x - 5, p.y); c.lineTo(p.x + 5, p.y); c.moveTo(p.x, p.y - 5); c.lineTo(p.x, p.y + 5); c.strokeStyle = on ? col : '#c7ccd6'; c.lineWidth = 1.5; c.stroke(); }
            else if (n.t === 'sec') T.plate(n.p, n.n, on ? col : n.on ? COL.cen : soft).forEach(function (l) { stroke(c, l); });
        });
    }
    T.overlay = function (c) {
        c.save(); notes(c); T.gizmo(c); if (T.cube) T.cube(); if (T.boxes) T.boxes.place(); var o = opts(), q = T.hit, pv = null, p;
        if (o && !T.mode && (A.mouse.inside || o.handles)) {
            try { pv = o.preview && (q || o.handles) ? o.preview(q || {}) : null; } catch (e) { console.error(e); }
            if (pv) { (pv.lines || []).forEach(function (l) { stroke(c, l); }); (pv.dots || []).forEach(function (d) { var z = S(d.p); if (z.z <= 0) return; c.setLineDash([]); c.fillStyle = d.c; c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1; c.beginPath(); c.rect(z.x - d.r, z.y - d.r, d.r * 2, d.r * 2); c.fill(); c.stroke(); }); }
            if (q && q.p && !o.handles && !o.scan && A.mouse.inside) {
                p = S(q.p); var nm = NAME[q.k], col = COL[q.k] || '#c7ccd6'; if (q.ref) { stroke(c, line2(q.ref, q.p, '#9aa3b2', 1, [2, 4])); var z = S(q.ref); c.setLineDash([]); c.beginPath(); c.arc(z.x, z.y, 4, 0, TAU); c.fillStyle = COL.end; c.fill(); }
                if (isAxis(q.k) && o.base) stroke(c, line2(o.base, q.p, col, T.lock ? 4 : 2.2)); c.setLineDash([]); c.beginPath(); var R = nm ? 5 : 3;
                if (q.k === 'edge' || q.k === 'line') c.rect(p.x - 4.5, p.y - 4.5, 9, 9); else if (q.k === 'face') { c.moveTo(p.x, p.y - 6); c.lineTo(p.x + 6, p.y); c.lineTo(p.x, p.y + 6); c.lineTo(p.x - 6, p.y); c.closePath(); } else c.arc(p.x, p.y, R, 0, TAU);
                c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 1; c.fill(); c.stroke(); if (nm) tip(c, p.x + 14, p.y + 14, nm, col);
            }
            if (pv && pv.tip && A.mouse.inside) tip(c, A.mouse.sx + 14, A.mouse.sy - 32, pv.tip, '#ffffff');
        }
        if (T.win) { var w = T.win, cr = w.b.x < w.a.x && !w.zoom, x = Math.min(w.a.x, w.b.x), y = Math.min(w.a.y, w.b.y), W = Math.abs(w.a.x - w.b.x), H = Math.abs(w.a.y - w.b.y); c.setLineDash(cr ? [6, 4] : []); c.fillStyle = cr ? 'rgba(46,230,107,0.10)' : 'rgba(47,127,255,0.12)'; c.strokeStyle = cr ? '#2ee66b' : '#2f7fff'; c.lineWidth = 1; c.fillRect(x, y, W, H); c.strokeRect(x + 0.5, y + 0.5, W, H); }
        var hot = T.hot; if (hot && hot.k === 'ent') { c.globalAlpha = 0.5; A.drawEntity(c, hot.ent, { color: A.css['--select'], widen: 2, noDash: true }); } else if (hot && hot.k === 'set') A.doc.ents.forEach(function (e) { if (hot.t.has(e.id)) A.drawEntity(c, e, { color: '#ff3b30', widen: 2, noDash: true }); }); c.restore();
    };
    T.marks = function (qs) { // chosen and pointed-at parts, as triangles and lines for the 3D picture
        var t = [], l = [], sc = T.rgb(A.css['--select']), s = T.sel, hot = T.hot, me = T.ctx, gray = [0.55, 0.6, 0.68], tri = function (b, i, c, a) { for (var j = 0; j < 9; j += 3) t.push(b.tri[i * 9 + j], b.tri[i * 9 + j + 1], b.tri[i * 9 + j + 2], 0, 0, 1, c[0], c[1], c[2], a); };
        var face = function (q, set, c, a) { for (var i = 0; i < q.b.tf.length; i++) if (set.has(q.mesh.f[q.b.tf[i]].i)) tri(q.b, i, c, a); }, seg = function (a, b, w, c) { l.push(a[0], a[1], a[2], b[0], b[1], b[2], w, c[0], c[1], c[2], 1); };
        var edge = function (q, set, c, w) { var z = q.b.seg; for (var i = 0; i < q.b.se.length; i++) if (!set || set.has(q.mesh.e[q.b.se[i]].i)) seg(z.slice(i * 6, i * 6 + 3), z.slice(i * 6 + 3, i * 6 + 6), w, c); };
        var cage = function (q, c, w) { var lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300], x = q.x || X.I(), pt = function (a) { return X.on(x, a.map(function (v, i) { return v ? hi[i] : lo[i]; })); }; q.mesh.v.forEach(function (p) { for (var k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }); for (var k = 0; k < 3; k++) for (var z = 0; z < 4; z++) { var a = [0, 0, 0], b; a[(k + 1) % 3] = z & 1; a[(k + 2) % 3] = z >> 1; b = a.slice(); b[k] = 1; seg(pt(a), pt(b), w, c); } };
        qs.forEach(function (q) { var id = q.inst ? q.inst.id : null; if (id === me) { if (s.f.size) face(q, s.f, sc, 0.36); if (s.e.size) edge(q, s.e, sc, 3.2); if (me) cage(q, gray, 1.2); } else if (s.i.has(id)) { cage(q, sc, 2); edge(q, null, sc, 1.8); } });
        if (hot && hot.k === 'area') hot.tri.forEach(function (p) { t.push(p[0], p[1], p[2], 0, 0, 1, sc[0], sc[1], sc[2], 0.34); });
        else if (hot && hot.k === 'set') { var red = T.rgb('#ff3b30'); qs.forEach(function (q) { var id = q.inst ? q.inst.id : null; if (id === me) edge(q, hot.e, red, 3.5); else if (hot.i.has(id)) edge(q, null, red, 2.5); }); }
        else if (hot && (hot.k === 'face' || hot.k === 'edge' || hot.k === 'inst')) qs.forEach(function (q) {
            var id = q.inst ? q.inst.id : null, want = hot.k === 'inst' ? hot.inst.id : me; if (id !== want) return;
            if (hot.k === 'face') face(q, K.surface(q.mesh, hot.face.i), sc, 0.2); else if (hot.k === 'edge') edge(q, hot.edge.c ? new Set(q.mesh.e.filter(function (e) { return e.c === hot.edge.c; }).map(function (e) { return e.i; })) : new Set([hot.edge.i]), sc, 2.6); else if (!s.i.has(id)) cage(q, sc, 1.2);
        });
        return t.length || l.length ? { t: t, l: l } : null;
    };

    // ================= Esc, and the tools of the 2D tab =================
    var cancel = A.cancel; A.cancel = function () { // one step back: camera tool, tool, selection, group
        if (T.on && T.mode) { T.mode = null; T.walk(null); A.emit('three'); A.redraw(); return; } var idle = T.on && !A.req && !A.cmd, had = idle && (T.any() || A.doc.sel.length); cancel(); if (had) T.clear(); else if (idle && T.ctx) T.closeGroup();
    };
    var leave = T.leave; T.leave = function () { T.busy = false; T.mode = null; T.walk(null); T.sel = fresh(); T.ctx = null; leave(); T.tool = null; A.emit('sel'); A.emit('three'); };
    // the 3D version of a tool runs while the 3D view is on; Move, Copy... stay 2D while only 2D objects are selected. All others work on the 2D drawing
    var TWIN = { LINE: '3DLINE', PLINE: '3DLINE', RECTANG: '3DRECT', CIRCLE: '3DCIRCLE', CIRCLECD: '3DCIRCLE', CIRCLE2P: '3DCIRCLE', CIRCLE3P: '3DCIRCLE3P', ELLIPSE: '3DELLIPSE', SPLINE: '3DSPLINE', ARC: '3DARC', ARCSCE: '3DARCCENTER', ARCCSE: '3DARCCENTER', POLYGON: '3DPOLYGON', PAN: '3DPAN', ZOOM: '3DZOOM', ZOOMWINDOW: '3DZOOMWINDOW', DIST: '3DTAPE', DIMLINEAR: '3DDIM', DIMALIGNED: '3DDIM', SELECTALL: '3DSELECTALL' };
    var SAME = { MOVE: '3DMOVE', COPY: '3DCOPY', ROTATE: '3DROTATE', SCALE: '3DSCALE', ERASE: '3DERASE', OFFSET: '3DOFFSET', GROUP: '3DGROUP', UNGROUP: '3DEXPLODE', EXPLODE: '3DEXPLODE' };
    var run = A.run; A.run = function (name, arg) {
        if (!T.on || A.tab !== 'doc') return run(name, arg); var c = A.commands[name] || {}, only2 = A.doc.sel.length > 0 && !T.any(), to = TWIN[name] || (!only2 && SAME[name]);
        if (A.cmd && T.tool) T.busy = false; if (T.mode && !c.instant) T.mode = null;
        if (name === 'COPYCLIP' || name === 'CUTCLIP') { if (T.any()) to = name === 'COPYCLIP' ? '3DCOPYCLIP' : '3DCUTCLIP'; else T.clip = null; } else if (name === 'PASTECLIP' && T.clip) to = '3DPASTE'; return run(to || name, arg);
    };
    // SketchUp's letters, then Enter
    var KEYS = { L: '3DLINE', R: '3DRECT', C: '3DCIRCLE', A: '3DARC', M: '3DMOVE', Q: '3DROTATE', S: '3DSCALE', F: '3DOFFSET', P: '3DPUSH', E: '3DERASE', B: '3DPAINT', T: '3DTAPE', O: '3DORBIT', H: '3DPAN', Z: '3DZOOM', G: '3DCOMPONENT' }, res = A.resolveCmd;
    A.resolveCmd = function (t) { t = t.trim(); if (T.on && t.toUpperCase() === 'F' && T.sel.e.size && !T.sel.f.size) return '3DFILL'; return (T.on && KEYS[t.toUpperCase()]) || res(t); }; // F with edges chosen fills them, as in Blender

    function init() {
        cv = document.getElementById('cv'); var v = document.getElementById('viewport'), on = function (n, f, o) { v.addEventListener(n, f, o || true); }; on('pointerdown', down); on('pointermove', moved); on('pointerup', up); on('pointercancel', up);
        on('contextmenu', function (e) { if (T.on && e.target === cv) { e.preventDefault(); e.stopPropagation(); } });
        on('wheel', function (e) { if (!T.on || e.target !== cv) return; e.preventDefault(); e.stopPropagation(); T.stop(); var q = at(e); T.zoom(q.x, q.y, Math.pow(1.0016, -e.deltaY * (e.deltaMode === 1 ? 30 : 1))); if (two()) { T.sync(q.x, q.y); A.moveCursor(q.x, q.y); } else feel(q.x, q.y); }, { capture: true, passive: false });
        on('pointerout', function (e) { if (T.on && e.target === cv && e.pointerType === 'mouse' && !st) { A.mouse.inside = false; T.hot = null; A.redraw(); } });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window.EdgeCAD, window.E, window.G, window.M3);
