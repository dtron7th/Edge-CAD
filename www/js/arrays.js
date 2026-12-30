/* Xuan CAD arrays, like AutoCAD: rectangular, path and polar. An array is a group with group.array, its numbers.
   Every copy is made of ordinary objects, so everything else in the app works on them. Each object has e.ar:
     a: the array's own id, k: which copy ("column_row" or "item_row"), s: which source object, o: 1 when it was replaced
     p: the matrix the layout gave this copy, m: how the whole array was moved, turned or scaled since it was made
   Where an object is now = m x p x source. A change in the numbers moves each object from its old p to its new p. */
(function (A, E) {
    'use strict';
    var X = A.arrays = {}, T = G.mat, TAU = Math.PI * 2, MAX = 6000;
    var mul = function (a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; };
    var inv = function (m) { var d = T.det(m); return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
    var same = function (a, b) { return a.every(function (v, i) { return Math.abs(v - b[i]) < 1e-9; }); };
    var P = function (x, y) { return { x: x, y: y }; }, copy = function (o) { return JSON.parse(JSON.stringify(o)); };
    var raw = E.transform; // moves an object without telling its array
    E.transform = function (e, m) { raw(e, m); if (e.ar) e.ar.m = mul(m, e.ar.m); return e; };

    // ---------- where the copies go ----------
    var unit = function (deg) { return P(Math.cos(G.rad(deg)), Math.sin(G.rad(deg))); };
    function pathLen(prims) { return prims.reduce(function (t, p) { return t + (p.t === 'seg' ? G.dist(p.a, p.b) : p.r * (p.full ? TAU : G.sweep(p.a1, p.a2))); }, 0); }
    function pathAt(d, s) { // place and direction at a distance along the path
        var L = d.len; if (d.closed) { s = s % L; if (s < 0) s += L; } var back = d.rev, u = back ? L - s : s, over = 0; if (u < 0) { over = u; u = 0; } if (u > L) { over = u - L; u = L; }
        for (var i = 0; i < d.path.length; i++) {
            var p = d.path[i], l = p.t === 'seg' ? G.dist(p.a, p.b) : p.r * (p.full ? TAU : G.sweep(p.a1, p.a2)), end = i === d.path.length - 1;
            if (u > l + 1e-9 && !end) { u -= l; continue; }
            u = Math.min(u, l); var q, a; if (p.t === 'seg') { a = G.ang(p.a, p.b); q = P(p.a.x + Math.cos(a) * u, p.a.y + Math.sin(a) * u); } else { var t = p.a1 + u / p.r; q = P(p.cx + Math.cos(t) * p.r, p.cy + Math.sin(t) * p.r); a = t + Math.PI / 2; }
            q = P(q.x + Math.cos(a) * over, q.y + Math.sin(a) * over); return { p: q, a: back ? a + Math.PI : a };
        }
    }
    var spacing = function (d) { return d.method === 'measure' ? d.gap : d.closed ? d.len / d.n : d.n > 1 ? d.len / (d.n - 1) : 0; };
    X.layout = function (d) {
        var out = [], i, r, put = function (i, r, m) { if (out.length < MAX) out.push({ k: i + '_' + r, m: m }); };
        if (d.type === 'rect') {
            var a = unit(d.ca), b = unit(d.ra);
            for (r = 0; r < d.rows; r++) for (i = 0; i < d.cols; i++) put(i, r, T.translate(a.x * d.dx * i + b.x * d.dy * r, a.y * d.dx * i + b.y * d.dy * r));
        } else if (d.type === 'polar') {
            var o = G.dist(d.base, d.c) > 1e-9 ? G.ang(d.c, d.base) : 0;
            for (r = 0; r < d.rows; r++) for (i = 0; i < d.n; i++) {
                var out1 = r * d.rgap + (d.push || 0), go = T.translate(Math.cos(o) * out1, Math.sin(o) * out1), turn = T.rotate(d.c, G.rad(d.dir * d.step * i));
                if (d.turn) put(i, r, mul(turn, go)); else { var q = T.apply(mul(turn, go), d.base); put(i, r, T.translate(q.x - d.base.x, q.y - d.base.y)); }
            }
        } else {
            var g = spacing(d), a0 = pathAt(d, 0).a;
            for (r = 0; r < d.rows; r++) for (i = 0; i < d.n; i++) {
                var at = pathAt(d, g * i), nx = -Math.sin(at.a) * r * d.rgap, ny = Math.cos(at.a) * r * d.rgap, w = d.align ? at.a - a0 : 0;
                put(i, r, mul(T.translate(at.p.x + nx, at.p.y + ny), mul(T.rotate(P(0, 0), w), T.translate(-d.base.x, -d.base.y))));
            }
        }
        return out;
    };
    function tidy(d) { // keep the numbers possible
        ['cols', 'rows', 'n'].forEach(function (k) { if (d[k] != null) d[k] = Math.max(1, Math.min(MAX, Math.round(d[k]) || 1)); });
        if (d.type === 'path') { var g = spacing(d); if (d.method === 'measure') { d.gap = Math.max(1e-6, Math.abs(d.gap)); var most = Math.max(1, Math.floor(d.len / d.gap + 1e-6) + (d.closed ? 0 : 1)); if (d.closed && Math.abs(most * d.gap - d.len) > 1e-6 && most * d.gap > d.len) most--; if (d.fill || d.n > most) d.n = most; } }
        return d;
    }

    // ---------- the objects of an array ----------
    var mine = function (g) { return A.groupMembers(g.id).filter(function (e) { return e.ar && e.ar.a === g.array.id; }); };
    X.of = function () { var g = A.cmd ? null : A.selectedGroup(); return g && g.array ? g : null; };
    X.bodyKey = function (e, g) { return g.array && g.array.body !== 'one' && e.ar ? g.id + ':' + e.ar.k : g.id; };
    var byCopy = function (list) { var o = {}; list.forEach(function (e) { (o[e.ar.k] = o[e.ar.k] || []).push(e); }); return o; };
    var home = function (k) { var a = k.split('_'); return +a[1] * 1e5 + +a[0]; };
    function sourceOf(sets) { // the first copy that was not replaced
        var ks = Object.keys(sets).sort(function (a, b) { return home(a) - home(b); }), k = ks.filter(function (k) { return !sets[k][0].ar.o; })[0]; return sets[k || ks[0]];
    }
    // the matrix that takes an object of the copy with matrix p to the copy with matrix q
    var step = function (m, p, q) { return mul(mul(m, q), mul(inv(p), inv(m))); };
    // new objects for one copy, made from the objects in src. ids: the objects this copy had, to keep the same id
    function stamp(src, k, q, m, had) {
        var map = {}, d = A.doc, made = src.map(function (e) {
            var c = E.clone(e), old = had && had[e.ar.s]; raw(c, step(m, e.ar.p, q)); c.ar = { a: e.ar.a, k: k, s: e.ar.s, p: q, m: m.slice() }; if (e.ar.g) c.ar.g = e.ar.g; c.id = old ? old.id : d.nextId++; map[e.id] = c.id; return c;
        });
        made.forEach(function (c) { if (c.type === 'joint') ['a', 'b'].forEach(function (z) { if (map[c[z]] != null) c[z] = map[c[z]]; }); }); return made;
    }
    // change the numbers of an array: everything moves to its new place, copies come and go
    X.rebuild = function (g, next, whole) { // whole: missing copies are made again
        var list = mine(g); if (!list.length) return []; var old = g.array, sets = byCopy(list), m = list[0].ar.m, d = A.doc, gone = {}, want = {}, kill = {}, add = [];
        next = tidy(next || copy(old)); next.gone = (next.gone || []).slice();
        if (!whole) X.layout(old).forEach(function (c) { if (!sets[c.k] && next.gone.indexOf(c.k) < 0) next.gone.push(c.k); }); // copies that were erased stay erased
        next.gone.forEach(function (k) { gone[k] = 1; });
        var src = sourceOf(sets), plan = X.layout(next).filter(function (c) { return !gone[c.k]; }); if (!plan.length) { next.gone = []; plan = X.layout(next); }
        var fresh = src.map(function (e) { return E.clone(e); }); // the source as it is, before it moves too
        plan.forEach(function (c) {
            want[c.k] = 1;
            if (sets[c.k]) sets[c.k].forEach(function (e) { if (!same(e.ar.p, c.m)) { raw(e, step(m, e.ar.p, c.m)); e.ar.p = c.m; } });
            else add = add.concat(stamp(fresh, c.k, c.m, m));
        });
        Object.keys(sets).forEach(function (k) { if (!want[k]) sets[k].forEach(function (e) { kill[e.id] = 1; }); });
        d.ents = d.ents.filter(function (e) { return !kill[e.id]; }); add.forEach(function (e) { e.group = g.id; d.ents.push(e); });
        g.array = next; return mine(g);
    };
    function keep(g) { X.quiet = true; A.changed(); X.quiet = false; A.setSel(A.groupMembers(g.id)); }
    X.change = function (g, patch) { var d = copy(g.array); if (typeof patch === 'function') patch(d); else Object.assign(d, patch); A.snapshot(); X.rebuild(g, d); keep(g); };
    X.preview = function (g, d) { // what a change would look like, without changing anything
        var list = mine(g), sets = byCopy(list), src = sourceOf(sets), m = list[0].ar.m, out = [], gone = d.gone || []; tidy(d);
        X.layout(d).forEach(function (c) { if (gone.indexOf(c.k) >= 0 || out.length > 1500) return; (sets[c.k] || src).forEach(function (e) { out.push(raw(E.clone(e), step(m, e.ar.p, c.m))); }); }); return out;
    };
    X.create = function (sel, def, name) {
        A.snapshot(); var id = 'ar' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); def = tidy(Object.assign({ id: id, gone: [] }, def));
        var list = X.layout(def), first = list[0].m, was = {}, g, d = A.doc; sel.forEach(function (e) { if (e.group) was[e.group] = (A.group(e.group) || {}).name; });
        g = A.newGroup(); g.name = name + g.id.slice(1); g.array = def; var phys = sel[0].group && A.group(sel[0].group); if (phys && phys.phys) g.phys = copy(phys.phys);
        sel.forEach(function (e, i) { if (d.ents.indexOf(e) < 0) return; var from = e.group ? was[e.group] || 'Group' : null; e.ar = { a: id, k: list[0].k, s: i, p: T.identity(), m: T.identity() }; if (from) e.ar.g = from; e.group = g.id; if (!same(first, T.identity())) { raw(e, first); e.ar.p = first; } });
        def.last = sel.length; X.rebuild(g, null, true); keep(g); A.log(g.name + ': ' + list.length + ' items'); after(g); return g;
    };
    // copying, cutting and pasting an array makes another array
    X.defsOf = function (sel) { var o = {}; sel.forEach(function (e) { var g = e.group && A.group(e.group); if (g && g.array) o[g.id] = copy(g.array); }); return o; };
    X.copied = function (e, g) {
        if (!e.ar) return; var a = A.group(e.group), d = a && a.array && a.array.id === e.ar.a ? a.array : A.clipboard && A.clipboard.arrays && A.clipboard.arrays[e.group]; if (!d || d.id !== e.ar.a) return;
        g.array = copy(d); delete g.array.link; delete g.array.edit; g.name = a ? a.name.replace(/\d*$/, '') + g.id.slice(1) : g.name; if (a && a.phys) g.phys = copy(a.phys);
    };
    // no array any more: the copies stay. Copies of a group are groups again
    X.release = function (g) {
        var made = {}; mine(g).forEach(function (e) { var k = e.ar.g ? e.ar.k + '|' + e.ar.g : null; delete e.group; if (k) { made[k] = made[k] || A.newGroup(); e.group = made[k].id; } delete e.ar; }); A.groupMembers(g.id).forEach(function (e) { delete e.group; }); delete g.array;
    };

    // a path array follows its path
    var shape = function (e) { var o = E.clone(e); ['id', 'layer', 'color', 'lw', 'lt', 'group', 'ar', 'phys', 'fuel'].forEach(function (k) { delete o[k]; }); return JSON.stringify(o); };
    function setPath(d, e, m) { var back = inv(m), c = raw(E.clone(e), back); d.path = E.prims(c).filter(function (p) { return p.t === 'seg' ? G.dist(p.a, p.b) > 1e-9 : true; }); d.len = pathLen(d.path); d.closed = e.type === 'circle' || !!e.closed || (e.type === 'ellipse') || (d.path.length > 1 && G.dist(G.primStart(d.path[0]), G.primEnd(d.path[d.path.length - 1])) < d.len * 1e-6); d.link = e.id; d.key = shape(e); }
    A.on('change', function () {
        if (X.quiet || !A.doc.groups) return; var did = false;
        A.doc.groups.forEach(function (g) {
            var a = g.array; if (!a || a.type !== 'path' || a.link == null || a.edit) return; var e = A.byId(a.link); if (!e) { delete a.link; return; }
            if (shape(e) === a.key) return; var list = mine(g); if (!list.length) return; var d = copy(a); setPath(d, e, list[0].ar.m); if (d.len > 1e-6) { X.rebuild(g, d); did = true; }
        });
        if (did) { A.redraw(); A.emit('sel'); }
    });

    // ---------- making one ----------
    var middle = function (l) { var b = A.extents(l); return P((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2); };
    var good = async function (msg) { var s = await A.getSelection(msg || 'Select objects'); return s && s.length ? s : null; };
    A.define('ARRAYRECT', [], async function () {
        var sel = await good(); if (!sel) return; var b = A.extents(sel), w = b.x2 - b.x1, h = b.y2 - b.y1, s = Math.max(w, h) || 10, r = function (v) { return +(v * 1.5).toPrecision(4); };
        X.create(sel, { type: 'rect', cols: 4, rows: 3, dx: r(w > s * 0.02 ? w : s), dy: r(h > s * 0.02 ? h : s), ca: 0, ra: 90, base: P(b.x1, b.y1) }, 'Rectangular array ');
    }, { label: 'Rectangular Array' });
    A.define('ARRAYPOLAR', ['ARPO'], async function () {
        var sel = await good(); if (!sel) return; var base = middle(sel), ring = function (c) { return { type: 'polar', c: P(c.x, c.y), n: 6, step: 60, dir: 1, rows: 1, rgap: 0, push: 0, turn: true, base: base }; };
        var b = A.extents(sel), gap = +(Math.max(b.x2 - b.x1, b.y2 - b.y1) * 1.5).toPrecision(4) || 10;
        var c = await A.getPoint('Specify center point of array', { preview: function (q) { var o = []; X.layout(ring(q)).slice(1).forEach(function (i) { sel.forEach(function (e) { o.push(raw(E.clone(e), i.m)); }); }); return o.slice(0, 1500); } }); if (!c) return;
        X.create(sel, Object.assign(ring(c), { rgap: gap }), 'Polar array ');
    }, { label: 'Polar Array' });
    A.define('ARRAYPATH', ['ARPA'], async function () {
        var sel = await good('Select objects to put along a path'); if (!sel) return;
        var can = { line: 1, pline: 1, arc: 1, circle: 1, ellipse: 1, spline: 1 }, t = await A.getEntity('Select path curve (line, polyline, arc, circle, ellipse or spline)', { filter: function (e) { return can[e.type] && sel.indexOf(e) < 0; } }); if (!t) return;
        var d = { type: 'path', method: 'measure', n: 1, gap: 1, fill: true, rows: 1, rgap: 0, align: true }; setPath(d, t.e, T.identity()); if (!(d.len > 1e-6)) { A.log('That path has no length', 'warn'); return; }
        // it starts at the end nearest to where the path was tapped
        if (!d.closed) d.rev = G.dist(t.p, pathAt(d, d.len).p) < G.dist(t.p, pathAt(d, 0).p);
        var b = A.extents(sel), w = Math.max(b.x2 - b.x1, b.y2 - b.y1) || d.len / 10, s0 = pathAt(d, 0).p, near = s0.x > b.x1 - w * 0.05 && s0.x < b.x2 + w * 0.05 && s0.y > b.y1 - w * 0.05 && s0.y < b.y2 + w * 0.05;
        d.base = near ? P(s0.x, s0.y) : middle(sel); d.rgap = +(w * 1.5).toPrecision(4); d.gap = Math.min(+(w * 1.5).toPrecision(4), d.len); if (d.len / d.gap > 200) d.gap = d.len / 200;
        X.create(sel, d, 'Path array ');
    }, { label: 'Path Array' });
    A.define('ARRAY', ['AR'], async function () {
        var pre = A.selected(), k = await A.getKeyword('Enter array type', ['Rectangular', 'PAth', 'POlar'], 'Rectangular'); if (!k) return; if (pre.length) A.setSel(pre);
        setTimeout(function () { A.run(k.kw === 'PAth' ? 'ARRAYPATH' : k.kw === 'POlar' ? 'ARRAYPOLAR' : 'ARRAYRECT'); }, 0);
    }, { label: 'Array' });

    // ---------- changing one ----------
    // the array that is selected, or the one the person taps
    async function which(msg) { var g = A.selectedGroup(); if (g && g.array) return g; var t = await A.getEntity(msg || 'Select an array', { filter: function (e) { var x = e.group && A.group(e.group); return !!(x && x.array); } }); return t ? A.group(t.e.group) : null; }
    var after = function (g) { setTimeout(function () { if (!A.cmd && A.group(g.id)) { A.setSel(A.groupMembers(g.id)); X.show(); } }, 0); };
    A.define('ARRAYEDIT', [], async function () { var g = await which(); if (g) after(g); }, { label: 'Edit Array' });
    A.define('ARRAYCLOSE', [], function () { A.clearSel(); }, { instant: true, label: 'Close Array' });
    A.define('ARRAYBASE', [], async function () {
        var g = await which(); if (!g) return; var list = mine(g), e = sourceOf(byCopy(list))[0], q = await A.getPoint('Specify base point' + (g.array.type === 'path' ? ' (this point of the object goes on the path)' : '')); if (!q) { after(g); return; }
        var at = T.apply(inv(mul(e.ar.m, e.ar.p)), q); A.snapshot(); X.rebuild(g, Object.assign(copy(g.array), { base: at })); keep(g); after(g);
    }, { label: 'Array Base Point' });
    A.define('ARRAYRESET', [], async function () {
        var g = await which(); if (!g) return; A.snapshot(); var list = mine(g), sets = byCopy(list), src = sourceOf(sets), n = 0, kill = {};
        if (src[0].ar.o) src.forEach(function (e) { delete e.ar.o; }); // every copy was replaced: the first one is the source now
        list.forEach(function (e) { if (e.ar.o) { kill[e.id] = 1; } }); n = Object.keys(byCopy(list.filter(function (e) { return e.ar.o; }))).length + (g.array.gone || []).length;
        A.doc.ents = A.doc.ents.filter(function (e) { return !kill[e.id]; }); X.rebuild(g, Object.assign(copy(g.array), { gone: [] }), true); keep(g); after(g); A.log(n ? 'Array reset: ' + n + ' items are back as they were' : 'Nothing to reset: no items were deleted or replaced');
    }, { label: 'Reset Array' });
    var single = async function (fn) { var was = A.settings.groupSel; A.settings.groupSel = false; try { return await fn(); } finally { A.settings.groupSel = was; } }; // pick one copy at a time
    A.define('ARRAYDELETE', [], async function () {
        var g = await which(); if (!g) return; var n = 0;
        for (;;) {
            var t = await A.getEntity('Tap an item to delete it (Enter to finish)', { filter: function (e) { return e.group === g.id && !!e.ar; } }); if (!t) break;
            var sets = byCopy(mine(g)); if (Object.keys(sets).length < 2) { A.toast('This is the last item. Erase the array instead', 'warn'); break; }
            A.snapshot(); g.array.gone = (g.array.gone || []).concat([t.e.ar.k]); var k = t.e.ar.k; A.doc.ents = A.doc.ents.filter(function (e) { return !(e.group === g.id && e.ar && e.ar.k === k); }); A.changed(); n++;
        }
        after(g); if (n) A.log(n + ' items deleted. Reset Array brings them back');
    }, { label: 'Delete Array Item' });
    A.define('ARRAYREPLACE', [], async function () {
        var g = await which(); if (!g) return; A.clearSel();
        var rep = await A.getSelection('Select the replacement objects', { fresh: true, filter: function (e) { return e.group !== g.id; } }); if (!rep) { after(g); return; }
        var c = middle(rep), n = 0;
        // the replacement goes where the middle of the source is in each copy
        var swap = function (k, own) {
            var sets = byCopy(mine(g)), src = sourceOf(sets), m = src[0].ar.m, set = sets[k], q = set[0].ar.p, map = {}, at = T.apply(inv(mul(m, src[0].ar.p)), middle(src)), go = mul(mul(m, q), T.translate(at.x - c.x, at.y - c.y)), out = {}; set.forEach(function (e) { out[e.id] = 1; });
            var made = rep.map(function (e, i) { var x = raw(E.clone(e), go); x.id = A.doc.nextId++; map[e.id] = x.id; x.group = g.id; x.ar = { a: g.array.id, k: k, s: (g.array.last || 0) + i, p: q, m: m.slice() }; if (own) x.ar.o = 1; return x; });
            made.forEach(function (x) { if (x.type === 'joint') ['a', 'b'].forEach(function (z) { if (map[x[z]] != null) x[z] = map[x[z]]; }); }); A.doc.ents = A.doc.ents.filter(function (e) { return !out[e.id]; }).concat(made);
        };
        for (;;) {
            var t = await A.getEntity('Tap an item to replace it', { keywords: ['All items'], filter: function (e) { return e.group === g.id && !!e.ar; } }); if (!t) break; A.snapshot();
            if (t.kw) { var ks = Object.keys(byCopy(mine(g))), src = sourceOf(byCopy(mine(g)))[0].ar.k; ks.filter(function (k) { return k !== src; }).concat([src]).forEach(function (k) { swap(k, false); }); n = ks.length; A.changed(); break; }
            swap(t.e.ar.k, true); A.changed(); n++;
        }
        g.array.last = (g.array.last || 0) + rep.length; after(g); if (n) A.log(n + ' items replaced. Reset Array brings single ones back');
    }, { label: 'Replace Array Item' });

    // Edit Source: one copy is loose while it is changed, then every other copy becomes like it
    X.editing = function () { return A.doc && (A.doc.groups || []).filter(function (g) { return g.array && g.array.edit; })[0] || null; };
    A.define('ARRAYSOURCE', [], async function () {
        if (X.editing()) { A.toast('Save or discard the changes to the other source first', 'warn'); return; }
        var g = await which(); if (!g) return; var sets = byCopy(mine(g)), ks = Object.keys(sets); if (ks.length < 2) { A.toast('This array has one item. Change it, then add more items', 'warn'); after(g); return; }
        A.clearSel(); var t = await A.getEntity('Tap the item to edit', { filter: function (e) { return e.group === g.id && e.ar && !e.ar.o; } }); if (!t) { after(g); return; }
        A.snapshot(); g.array.edit = { k: t.e.ar.k, from: A.doc.nextId, m: t.e.ar.m.slice(), p: t.e.ar.p.slice() }; sets[t.e.ar.k].forEach(function (e) { delete e.group; }); A.changed(); A.toast('Change this item or draw more. Then tap Save changes in the Array tab'); setTimeout(X.show, 0);
    }, { label: 'Edit Array Source' });
    var loose = function (g) { var d = g.array, k = d.edit.k; return A.doc.ents.filter(function (e) { return e.ar && e.ar.a === d.id && e.ar.k === k && e.group !== g.id || (!e.ar && e.id >= d.edit.from); }); };
    A.define('ARRAYSAVE', [], function () {
        var g = X.editing(); if (!g) return; var d = g.array, ed = d.edit, list = loose(g); if (!list.length) { A.toast('Nothing is left of this item. Discard the changes instead', 'warn'); return; }
        A.snapshot(); var next = d.last || 0; list.forEach(function (e) { if (!e.ar) next = Math.max(next, 0); }); mine(g).concat(list).forEach(function (e) { if (e.ar) next = Math.max(next, e.ar.s + 1); });
        list.forEach(function (e) { var s = e.ar ? e.ar.s : next++, from = e.ar && e.ar.g; e.ar = { a: d.id, k: ed.k, s: s, p: ed.p, m: ed.m.slice() }; if (from) e.ar.g = from; e.group = g.id; });
        d.last = next; delete d.edit; var sets = byCopy(mine(g)), out = {}, add = [];
        Object.keys(sets).forEach(function (k) { var set = sets[k]; if (k === ed.k || set[0].ar.o) return; var had = {}; set.forEach(function (e) { had[e.ar.s] = e; out[e.id] = 1; }); add = add.concat(stamp(list, k, set[0].ar.p, ed.m, had)); });
        add.forEach(function (e) { e.group = g.id; }); A.doc.ents = A.doc.ents.filter(function (e) { return !out[e.id]; }).concat(add); keep(g); A.log('Saved: every item changed'); X.show();
    }, { instant: true, label: 'Save Source Changes' });
    A.define('ARRAYDISCARD', [], function () { // put the item back as the other copies are
        var g = X.editing(); if (!g) return; A.snapshot(); var ed = g.array.edit, list = loose(g), out = {}; list.forEach(function (e) { if (e.ar) out[e.id] = 1; else if (!e.ar) out[e.id] = 1; }); var had = {}; list.forEach(function (e) { if (e.ar) had[e.ar.s] = e; });
        delete g.array.edit; var src = sourceOf(byCopy(mine(g))); A.doc.ents = A.doc.ents.filter(function (e) { return !out[e.id]; }); stamp(src, ed.k, ed.p, src[0].ar.m, had).forEach(function (e) { e.group = g.id; A.doc.ents.push(e); }); keep(g); A.log('Changes discarded'); X.show();
    }, { instant: true, label: 'Discard Source Changes' });

    // Explode and Ungroup turn an array into loose objects
    var ex = A.commands.EXPLODE.fn, un = A.commands.UNGROUP.fn, free = function () { var g = A.selectedGroup(); if (!g || !g.array) return false; A.snapshot(); var list = A.groupMembers(g.id); X.release(g); A.changed(); A.setSel(list); A.log('The array is now separate objects'); return true; };
    A.commands.EXPLODE.fn = function () { return free() ? undefined : ex.apply(this, arguments); }; A.commands.UNGROUP.fn = function () { return free() ? undefined : un.apply(this, arguments); };

    // ---------- the numbers: in the Array tab and in Properties ----------
    var len = { len: 1 }, num = { num: 1 }, whole = { whole: 1 };
    var F = function (panel, icon, label, kind, get, put, tip, off) { return { panel: panel, icon: icon, label: label, kind: kind, get: get, put: put, tip: tip, off: off }; };
    var rowF = function (key) { return [
        F('Rows', 'arrrows', 'Rows', whole, function (d) { return d.rows; }, function (d, v) { d.rows = v; }), F('Rows', 'arrvgap', 'Between', len, function (d) { return d[key]; }, function (d, v) { d[key] = v; }, 'Distance between rows. A minus sign goes the other way'),
        F('Rows', 'arrvgap', 'Total', len, function (d) { return d[key] * (d.rows - 1); }, function (d, v) { if (d.rows > 1) d[key] = v / (d.rows - 1); }, 'First row to last row', function (d) { return d.rows < 2; })]; };
    var full = function (d) { return d.step * d.n >= 360 - 1e-6 ? 360 : d.step * (d.n - 1); }, setFill = function (d, v) { v = Math.max(0.01, Math.min(360, Math.abs(v))); d.step = v >= 360 - 1e-6 ? 360 / d.n : d.n > 1 ? v / (d.n - 1) : v; };
    X.fields = function (d) {
        if (d.type === 'rect') return [F('Columns', 'arrcols', 'Columns', whole, function (d) { return d.cols; }, function (d, v) { d.cols = v; }), F('Columns', 'arrgap', 'Between', len, function (d) { return d.dx; }, function (d, v) { d.dx = v; }, 'Distance between columns. A minus sign goes the other way'),
            F('Columns', 'arrgap', 'Total', len, function (d) { return d.dx * (d.cols - 1); }, function (d, v) { if (d.cols > 1) d.dx = v / (d.cols - 1); }, 'First column to last column', function (d) { return d.cols < 2; })].concat(rowF('dy'), [
            F('Axis angle', 'arrangle', 'Columns \u00b0', num, function (d) { return d.ca; }, function (d, v) { d.ca = v; }, 'Direction of the columns: 0 is to the right'), F('Axis angle', 'arrangle', 'Rows \u00b0', num, function (d) { return d.ra; }, function (d, v) { d.ra = v; }, 'Direction of the rows: 90 is straight up')]);
        if (d.type === 'polar') return [F('Items', 'arraypolar', 'Items', whole, function (d) { return d.n; }, function (d, v) { var f = full(d); d.n = v; setFill(d, f); }), F('Items', 'arrangle', 'Between \u00b0', num, function (d) { return d.step; }, function (d, v) { d.step = Math.max(0.001, Math.min(360, Math.abs(v))); }, 'Angle between items'),
            F('Items', 'arrangle', 'Fill \u00b0', num, full, setFill, 'Angle from the first item to the last. 360 is a full circle')].concat(rowF('rgap'));
        return [F('Items', 'arraypath', 'Items', whole, function (d) { return d.n; }, function (d, v) { d.fill = false; d.n = v; }), F('Items', 'arrgap', 'Between', len, spacing, function (d, v) { d.method = 'measure'; d.gap = v; }, 'Distance along the path'),
            F('Items', 'arrgap', 'Total', len, function (d) { return spacing(d) * (d.n - (d.closed && d.method === 'divide' ? 0 : 1)); }, function (d, v) { if (d.n > 1) { d.method = 'measure'; d.fill = false; d.gap = v / (d.n - 1); } }, 'First item to last item, along the path', function (d) { return d.n < 2; })].concat(rowF('rgap'));
    };
    function input(g, f) {
        var h = A.ui.h, d = g.array, show = function () { var v = f.get(d); return f.kind.len ? A.units.format(v, 4).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') : String(+v.toFixed(4)); };
        var i = h('input', { type: 'text', value: show(), title: f.tip || f.label, 'aria-label': f.panel + ': ' + f.label, spellcheck: 'false', autocapitalize: 'off', disabled: !!(f.off && f.off(d)) }); i.dataset.arr = f.panel + f.label; var start = i.value;
        i.addEventListener('focus', function () { i.select(); });
        i.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { i.value = start; i.blur(); } });
        i.addEventListener('change', function () {
            var v = f.kind.len ? A.units.parse(i.value) : parseFloat(i.value.replace(',', '.')); if (!isFinite(v) || (f.kind.whole && v < 1)) { i.value = show(); return; }
            var t = copy(d); f.put(t, v); tidy(t); if (X.layout(t).length * (d.last || 1) > MAX) { A.toast('That is more than ' + MAX + ' objects. Use fewer items', 'warn'); i.value = show(); return; }
            X.change(g, function (x) { f.put(x, v); });
        });
        return i;
    }
    var NAMES = { rect: ['Rectangular', 'arrayrect'], polar: ['Polar', 'arraypolar'], path: ['Path', 'arraypath'] };
    X.rows = function (g, r) {
        var d = g.array; if (!d) return; var title = '', rows = [], flush = function () { if (rows.length) r.group(title, rows); rows = []; };
        X.fields(d).forEach(function (f) { if (f.panel !== title) { flush(); title = f.panel; } rows.push(r.row(f.label, input(g, f))); }); flush();
        var yn = [['1', 'Yes'], ['0', 'No']];
        if (d.type === 'polar') r.group('Polar', [r.row('Rotate items', r.sel(yn, d.turn ? '1' : '0', function (v) { X.change(g, { turn: v === '1' }); })), r.row('Direction', r.sel([['1', 'Counterclockwise'], ['-1', 'Clockwise']], String(d.dir), function (v) { X.change(g, { dir: +v }); }))]);
        if (d.type === 'path') r.group('Path', [r.row('Spacing', r.sel([['measure', 'Measure (fixed distance)'], ['divide', 'Divide (evenly)']], d.method, function (v) { X.change(g, { method: v, gap: spacing(d) }); })), r.row('Align items', r.sel(yn, d.align ? '1' : '0', function (v) { X.change(g, { align: v === '1' }); }))]);
    };
    function panels() {
        var ed = X.editing(), h = A.ui.h, big = function (cmd, label, icon) { return { large: cmd, label: label, icon: icon }; };
        if (ed) return [{ title: 'Edit source', items: [big('ARRAYSAVE', 'Save changes', 'save'), big('ARRAYDISCARD', 'Discard changes', 'close')] }];
        var g = X.of(); if (!g) return []; var d = g.array, by = {}, order = [], flip = function (label, icon, on, patch) { return { custom: function () { var b = h('button', { class: 'R_Large' + (on ? ' On' : ''), title: label, 'aria-pressed': on, html: window.ICONS[icon] + '<span>' + label + '</span>' }); b.addEventListener('click', function () { X.change(g, patch); }); return b; } }; };
        X.fields(d).forEach(function (f) { if (!by[f.panel]) { by[f.panel] = []; order.push(f.panel); } by[f.panel].push(f); });
        var props = [big('ARRAYBASE', 'Base Point', 'arraybase')];
        if (d.type === 'polar') props.push(flip('Rotate items', 'rotate', !!d.turn, { turn: !d.turn }), flip('Clockwise', 'redo', d.dir < 0, { dir: -d.dir }));
        if (d.type === 'path') props.push(flip('Align items', 'rotate', !!d.align, { align: !d.align }), flip('Divide evenly', 'arrcols', d.method === 'divide', { method: d.method === 'divide' ? 'measure' : 'divide', gap: spacing(d) }), flip('Fill the path', 'arraypath', d.method === 'measure' && !!d.fill, { method: 'measure', gap: spacing(d), fill: !(d.method === 'measure' && d.fill) }));
        return [{ title: 'Type', items: [{ custom: function () { return h('div', { class: 'R_Large', style: 'width:76px', html: window.ICONS[NAMES[d.type][1]] + '<span>' + NAMES[d.type][0] + '</span>' }); } }] }].concat(order.map(function (p) {
            return { title: p, items: [{ custom: function () { return h('div', { class: 'R_Col' }, by[p].map(function (f) { var l = h('label', { class: 'R_Arr', title: f.tip || f.label, html: window.ICONS[f.icon] }); l.appendChild(h('span', { text: f.label })); l.appendChild(input(g, f)); return l; })); } }] };
        }), [{ title: 'Properties', items: props }, { title: 'Options', items: [big('ARRAYSOURCE', 'Edit Source', 'arrayedit'), big('ARRAYREPLACE', 'Replace Item', 'arrayreplace'), big('ARRAYDELETE', 'Delete Item', 'arraydrop'), big('ARRAYRESET', 'Reset Array', 'arrayreset')] }, { title: 'Close', items: [big('ARRAYCLOSE', 'Close Array', 'close')] }]);
    }
    var UI = A.ui, before = 'Home', shown = '', when = function () { return !!(A.doc && (X.editing() || X.of())); };
    UI.addRibbonTab({ tab: 'Array', when: when, panels: panels });
    X.show = function () { if (when()) { if (UI.ribbonTab() !== 'Array') before = UI.ribbonTab(); UI.buildRibbon('Array'); shown = state(); } };
    function state() { var e = X.editing(), g = e || X.of(); return g ? (e ? 'edit' : '') + A.doc.uid + g.id + JSON.stringify(Object.assign({}, g.array, { path: 0, key: 0 })) : ''; }
    var due = 0; function look() { // the tab opens with an array and goes when it is not selected any more
        clearTimeout(due); due = setTimeout(function () {
            if (A.cmd || !A.doc) return; var s = state(); if (s === shown) return; var id = function (x) { return x.split('{')[0]; }, first = s && id(s) !== id(shown); shown = s;
            var had = document.activeElement && document.activeElement.dataset && document.activeElement.closest('#ribbonPanels') && document.activeElement.dataset.arr;
            if (first) { if (UI.ribbonTab() !== 'Array') before = UI.ribbonTab(); UI.buildRibbon('Array'); } else UI.buildRibbon(!s && UI.ribbonTab() === 'Array' ? before : null);
            if (had) document.querySelectorAll('#ribbonPanels [data-arr]').forEach(function (i) { if (i.dataset.arr === had) i.focus(); }); // typing goes on in the same box
        }, 0);
    }
    ['sel', 'change', 'doc', 'settings', 'prompt'].forEach(function (k) { A.on(k, look); });

    // ---------- grips ----------
    // each: place, what it changes (the first is what dragging does), shape
    X.grips = function () {
        var g = X.of() || (A.hotGrip && A.hotGrip.array && A.group(A.hotGrip.gid)); if (!g || !g.array) return null; var list = mine(g); if (!list.length) return null;
        var d = g.array, m = list[0].ar.m, o = [], add = function (p, does, dir, extra) { o.push(Object.assign({ p: T.apply(m, p), does: does, dir: dir == null ? null : dir + Math.atan2(m[1], m[0]), i: o.length }, extra)); };
        if (d.type === 'rect') {
            var a = unit(d.ca), b = unit(d.ra), at = function (i, r) { return P(d.base.x + a.x * d.dx * i + b.x * d.dy * r, d.base.y + a.y * d.dx * i + b.y * d.dy * r); }, ca = G.rad(d.ca) + (d.dx < 0 ? Math.PI : 0), ra = G.rad(d.ra) + (d.dy < 0 ? Math.PI : 0);
            add(at(0, 0), ['Move'], null);
            if (d.cols > 2) add(at(1, 0), ['Column Spacing'], ca); add(at(d.cols > 1 ? d.cols - 1 : 1, 0), d.cols === 2 ? ['Column Spacing', 'Column Count', 'Axis Angle'] : ['Column Count', 'Total Column Spacing', 'Axis Angle'], ca);
            if (d.rows > 2) add(at(0, 1), ['Row Spacing'], ra); add(at(0, d.rows > 1 ? d.rows - 1 : 1), d.rows === 2 ? ['Row Spacing', 'Row Count', 'Row Axis Angle'] : ['Row Count', 'Total Row Spacing', 'Row Axis Angle'], ra);
            if (d.cols > 1 && d.rows > 1) add(at(d.cols - 1, d.rows - 1), ['Row and Column Count', 'Total Row and Column Spacing'], null);
        } else {
            var lay = {}; X.layout(d).forEach(function (c) { lay[c.k] = T.apply(c.m, d.base); });
            if (d.type === 'polar') {
                add(d.c, ['Move'], null); add(lay['0_0'], ['Radius'], null); var tan = function (p) { return G.ang(d.c, p) + d.dir * Math.PI / 2; };
                if (d.n > 1) add(lay['1_0'], ['Angle Between'], tan(lay['1_0'])); if (d.n > 2 && full(d) < 360) add(lay[(d.n - 1) + '_0'], ['Item Count', 'Fill Angle'], tan(lay[(d.n - 1) + '_0'])); if (d.rows > 1) add(lay['0_' + (d.rows - 1)], ['Row Count', 'Total Row Spacing'], G.ang(d.c, lay['0_' + (d.rows - 1)]));
            } else {
                add(lay['0_0'], ['Move'], null); var s = spacing(d); if (d.n > 1) add(lay['1_0'], ['Item Spacing'], pathAt(d, s).a); if (d.n > 2) add(lay[(d.n - 1) + '_0'], ['Item Count', 'Total Item Spacing'], pathAt(d, s * (d.n - 1)).a); if (d.rows > 1) add(lay['0_' + (d.rows - 1)], ['Row Count', 'Total Row Spacing'], G.ang(lay['0_0'], lay['0_' + (d.rows - 1)]));
            }
        }
        return { g: g, m: m, list: o };
    };
    X.drawGrips = function (c, gs) {
        var o = X.grips(); if (!o) return false;
        o.list.forEach(function (q) {
            var s = A.w2s(q.p), hot = A.hotGrip && A.hotGrip.array && A.hotGrip.i === q.i, r = gs * 0.72; c.setLineDash([]); c.fillStyle = hot ? '#ff3b30' : '#2f7fff'; c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1; c.beginPath();
            if (q.dir == null) c.rect(s.x - gs / 2, s.y - gs / 2, gs, gs); else [0, 2.45, -2.45].forEach(function (t, i) { var a = -q.dir + t, k = i ? r * 1.05 : r * 1.25; c[i ? 'lineTo' : 'moveTo'](s.x + Math.cos(a) * k, s.y + Math.sin(a) * k); });
            c.closePath(); c.fill(); c.stroke();
        });
        var hint = X.hint; if (hint && A.hotGrip && A.hotGrip.array) { // "Columns = 5" on a dotted line
            var a = A.w2s(hint.a), b = A.w2s(hint.b), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; c.strokeStyle = App_css('--crosshair'); c.globalAlpha = 0.7; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
            c.font = '12px "Segoe UI", Roboto, sans-serif'; var w = c.measureText(hint.text).width; c.fillStyle = 'rgba(14,18,24,0.92)'; c.fillRect(mx - w / 2 - 6, my - 10, w + 12, 20); c.fillStyle = '#e6ebf2'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(hint.text, mx, my); c.textAlign = 'left';
        }
        return true;
    };
    var App_css = function (k) { return A.css[k]; };
    X.gripAt = function (sx, sy, gs) { // undefined: no array is selected, null is never returned
        var o = X.grips(); if (!o) return undefined; var best = false, bd = gs * 1.25; o.list.forEach(function (q) { var s = A.w2s(q.p), t = Math.hypot(s.x - sx, s.y - sy); if (t < bd) { bd = t; best = { array: true, gid: o.g.id, i: q.i, q: q }; } }); return best;
    };
    var dot = function (a, b) { return a.x * b.x + a.y * b.y; };
    // the new numbers for a grip at q (in the array's own coordinates), or for a typed value v
    function moved(d, what, q, v) {
        d = copy(d); var f = q && P(q.x - d.base.x, q.y - d.base.y), a = d.type === 'rect' && unit(d.ca), b = d.type === 'rect' && unit(d.ra), len2 = E.len, say = '', rkey = d.type === 'rect' ? 'dy' : 'rgap';
        // along the slanted axes of the array
        var det = a && (a.x * b.y - a.y * b.x), along = f && a && Math.abs(det) > 1e-6 ? { u: (f.x * b.y - f.y * b.x) / det, v: (a.x * f.y - a.y * f.x) / det } : f && a ? { u: dot(f, a), v: dot(f, b) } : null;
        var count = function (t, gap) { return Math.max(1, Math.round(t / (gap || 1)) + 1); }, r0 = d.type === 'polar' && G.dist(d.base, d.c), out = q && d.type === 'polar' ? G.dist(q, d.c) - r0 - (d.push || 0) : 0;
        if (q && d.type === 'path') { var z = pathAt(d, 0), nrm = P(-Math.sin(z.a), Math.cos(z.a)); out = dot(P(q.x - z.p.x, q.y - z.p.y), nrm); }
        var rowOut = along ? along.v : out, near = function () { var best = 0, bd = Infinity, N = 400; for (var i = 0; i <= N; i++) { var s = d.len * i / N, t = G.dist(pathAt(d, s).p, q); if (t < bd) { bd = t; best = s; } } return best; };
        var turnOf = function (p) { var t = (G.deg(G.ang(d.c, p) - (r0 > 1e-9 ? G.ang(d.c, d.base) : 0)) * d.dir) % 360; return t <= 1e-6 ? t + 360 : t; };
        switch (what) {
            case 'Column Spacing': d.dx = v != null ? v : along.u; say = 'Between = ' + len2(d.dx); break;
            case 'Column Count': d.cols = v != null ? v : count(along.u, d.dx); say = 'Columns = ' + Math.round(d.cols); break;
            case 'Total Column Spacing': d.dx = (v != null ? v : along.u) / Math.max(1, d.cols - 1); say = 'Total = ' + len2(d.dx * (d.cols - 1)); break;
            case 'Axis Angle': d.ca = v != null ? v : +G.deg(Math.atan2(f.y, f.x)).toFixed(2) - (d.dx < 0 ? 180 : 0); say = 'Angle = ' + E.fmt(d.ca, 1) + '\u00b0'; break;
            case 'Row Spacing': d[rkey] = v != null ? v : rowOut; say = 'Between = ' + len2(d[rkey]); break;
            case 'Row Count': d.rows = v != null ? v : count(rowOut, d[rkey]); say = 'Rows = ' + Math.round(d.rows); break;
            case 'Total Row Spacing': d[rkey] = (v != null ? v : rowOut) / Math.max(1, d.rows - 1); say = 'Total = ' + len2(d[rkey] * (d.rows - 1)); break;
            case 'Row Axis Angle': d.ra = v != null ? v : +G.deg(Math.atan2(f.y, f.x)).toFixed(2) - (d.dy < 0 ? 180 : 0); say = 'Angle = ' + E.fmt(d.ra, 1) + '\u00b0'; break;
            case 'Row and Column Count': d.cols = count(along.u, d.dx); d.rows = count(along.v, d.dy); say = d.cols + ' columns, ' + d.rows + ' rows'; break;
            case 'Total Row and Column Spacing': d.dx = along.u / Math.max(1, d.cols - 1); d.dy = along.v / Math.max(1, d.rows - 1); say = len2(along.u) + ' \u00d7 ' + len2(along.v); break;
            case 'Radius': d.push = (v != null ? v : G.dist(q, d.c)) - r0; say = 'Radius = ' + len2(r0 + d.push); break;
            case 'Angle Between': d.step = v != null ? Math.abs(v) : turnOf(q); d.step = Math.max(0.1, Math.min(360, d.step)); say = 'Between = ' + E.fmt(d.step, 1) + '\u00b0'; break;
            case 'Fill Angle': setFill(d, v != null ? v : turnOf(q)); say = 'Fill = ' + E.fmt(full(d), 1) + '\u00b0'; break;
            case 'Item Count': if (d.type === 'polar') { d.n = v != null ? v : Math.round(turnOf(q) / d.step) + 1; say = 'Items = ' + d.n; } else { var gp = spacing(d); d.gap = gp; d.method = 'measure'; d.fill = false; d.n = v != null ? v : count(near(), gp); say = 'Items = ' + d.n; } break;
            case 'Item Spacing': d.method = 'measure'; d.gap = Math.max(d.len / 500, v != null ? v : near()); say = 'Between = ' + len2(d.gap); break;
            case 'Total Item Spacing': d.method = 'measure'; d.fill = false; d.gap = Math.max(d.len / 500, (v != null ? v : near()) / Math.max(1, d.n - 1)); say = 'Total = ' + len2(d.gap * (d.n - 1)); break;
        }
        tidy(d); d.say = say; return d;
    }
    var menuFor = null;
    A.on('griptap', function (at) { // a tap on a grip that can do more than one thing: choose, like in AutoCAD
        var r = A.req; if (!menuFor || !r || !r.opts.arrayMenu) return; var x = at.x, y = at.y, u = menuFor;
        A.ui.menu({ left: x + 14, right: x + 14, top: y + 10, bottom: y + 10 }, u.does.map(function (w) { return { label: w, checked: w === u.now, fn: function () { if (A.req === r) A.finishReq({ kw: w }); } }; })).classList.add('Context');
    });
    A.define('ARRAYGRIP', [], async function (gh) {
        var g = A.group(gh.gid); if (!g || !g.array) return; var does = gh.q.does, what = does[0], list = mine(g), m = list[0].ar.m, back = inv(m), base = gh.q.p, ids = {}, all = A.groupMembers(g.id); all.forEach(function (e) { ids[e.id] = 1; });
        var start = T.apply(m, g.array.type === 'polar' ? g.array.c : g.array.type === 'path' ? pathAt(g.array, 0).p : g.array.base);
        try {
            for (;;) {
                var lengthy = /Spacing|Radius/.test(what), pr = null; menuFor = does.length > 1 ? { does: does, now: what } : null;
                if (what === 'Move') pr = function (q) { X.hint = null; var t = T.translate(q.x - base.x, q.y - base.y); return all.map(function (e) { return raw(E.clone(e), t); }); };
                else pr = function (q) { var d = moved(g.array, what, T.apply(back, q)), o = X.preview(g, d); X.hint = { a: start, b: q, text: d.say }; return o; };
                A.unseen = ids;
                var p = await A.ask('gripdest', what === 'Move' ? 'Specify move point' : 'Specify ' + what.toLowerCase(), { base: base, rubber: what === 'Move', exclude: all, arrayMenu: does.length > 1, keywords: does.length > 1 ? does.filter(function (w) { return w !== what; }) : null, preview: pr,
                    typed: what === 'Move' ? null : function (t) { if (/,/.test(t) || t[0] === '@') return null; var v = lengthy ? A.units.parse(t) : parseFloat(t); return isFinite(v) ? v : null; } });
                if (p && p.kw) { what = p.kw; continue; } if (!p) return;
                if (p.typed != null && /Count/.test(what) && p.typed < 1) return;
                A.snapshot();
                if (what === 'Move') { var t = T.translate(p.x - base.x, p.y - base.y); all.forEach(function (e) { E.transform(e, t); }); A.changed(); }
                else { var d = moved(g.array, what, p.typed != null ? null : T.apply(back, p), p.typed); delete d.say; if (X.layout(d).length * (d.last || 1) > MAX) { A.toast('That is more than ' + MAX + ' objects', 'warn'); return; } X.rebuild(g, d); X.quiet = true; A.changed(); X.quiet = false; }
                return;
            }
        } finally { A.unseen = null; A.hotGrip = null; X.hint = null; menuFor = null; A.ui.closePopups(); A.doc.sel = A.groupMembers(g.id).map(function (e) { return e.id; }); A.emit('sel'); A.redraw(); }
    }, { label: 'Array Grip' });

})(window.EdgeCAD, window.E);
