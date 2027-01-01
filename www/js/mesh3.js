/* Xuan CAD 3D: the modelling engine, with no drawing in it. Works like SketchUp: edges that close a flat loop get a face,
   a line across a face splits it, and push and pull adds to a solid or cuts into it. Lengths are mm, Z is up.
   A mesh is plain data, saved as it is in the drawing:
     { v: [[x, y, z]], e: [{ i, a, b, s, c }], f: [{ i, o, h, m }], n: next id }
     edge: a and b are vertices, s = 1 smooth (not drawn, shading runs over it), c = the curve it is a piece of
     face: o = outline (counter-clockwise seen from the front), h = holes, m = material ('#rrggbb' or '#rrggbbaa')
   How one plane of a model is worked out again after a change is in replan(). */
(function (root) {
    'use strict';
    var K = root.M3 = {}, EPS = K.EPS = 0.002, TAU = Math.PI * 2;

    // ---------- vectors ----------
    var V = K.V = {
        add: function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }, sub: function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
        mul: function (a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }, mad: function (a, d, k) { return [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]; },
        dot: function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }, cross: function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; },
        len: function (a) { return Math.hypot(a[0], a[1], a[2]); }, dist: function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); },
        norm: function (a) { var l = Math.hypot(a[0], a[1], a[2]); return l > 1e-300 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; }, lerp: function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; },
        rot: function (p, o, ax, ang) { // around the line through o along ax
            var q = V.sub(p, o), c = Math.cos(ang), s = Math.sin(ang); return V.add(o, V.add(V.add(V.mul(q, c), V.mul(V.cross(ax, q), s)), V.mul(ax, V.dot(ax, q) * (1 - c))));
        }
    };
    // ---------- 3 by 4 matrices: [x axis, y axis, z axis, origin] ----------
    var X = K.X = {
        I: function () { return [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; },
        on: function (m, p) { return [m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9], m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10], m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11]]; },
        dir: function (m, p) { return [m[0] * p[0] + m[3] * p[1] + m[6] * p[2], m[1] * p[0] + m[4] * p[1] + m[7] * p[2], m[2] * p[0] + m[5] * p[1] + m[8] * p[2]]; },
        mul: function (a, b) { return [].concat(X.dir(a, b.slice(0, 3)), X.dir(a, b.slice(3, 6)), X.dir(a, b.slice(6, 9)), X.on(a, b.slice(9, 12))); },
        det: function (m) { return V.dot(m.slice(0, 3), V.cross(m.slice(3, 6), m.slice(6, 9))); },
        inv: function (m) {
            var a = m.slice(0, 3), b = m.slice(3, 6), c = m.slice(6, 9), d = X.det(m), r0 = V.mul(V.cross(b, c), 1 / d), r1 = V.mul(V.cross(c, a), 1 / d), r2 = V.mul(V.cross(a, b), 1 / d);
            var o = m.slice(9, 12); return [r0[0], r1[0], r2[0], r0[1], r1[1], r2[1], r0[2], r1[2], r2[2], -V.dot(r0, o), -V.dot(r1, o), -V.dot(r2, o)];
        },
        move: function (d) { return [1, 0, 0, 0, 1, 0, 0, 0, 1, d[0], d[1], d[2]]; },
        about: function (fn) { var o = fn([0, 0, 0]); return [].concat(V.sub(fn([1, 0, 0]), o), V.sub(fn([0, 1, 0]), o), V.sub(fn([0, 0, 1]), o), o); }, // the matrix of any straight mapping
        rot: function (o, ax, ang) { return X.about(function (p) { return V.rot(p, o, ax, ang); }); },
        scale: function (o, k) { return [k[0], 0, 0, 0, k[1], 0, 0, 0, k[2], o[0] * (1 - k[0]), o[1] * (1 - k[1]), o[2] * (1 - k[2])]; }
    };

    K.mesh = function () { return { v: [], e: [], f: [], n: 1 }; };
    K.copy = function (m) {
        return { v: m.v.map(function (p) { return p.slice(); }), e: m.e.map(function (e) { return Object.assign({}, e); }), f: m.f.map(function (f) { var g = Object.assign({}, f); g.o = f.o.slice(); if (f.h) g.h = f.h.map(function (l) { return l.slice(); }); return g; }), n: m.n };
    };
    K.empty = function (m) { return !m.e.length && !m.f.length; };
    var loops = K.loops = function (f) { return f.h && f.h.length ? [f.o].concat(f.h) : [f.o]; };
    var newell = K.newell = function (pts) {
        var n = [0, 0, 0], o = pts[0]; for (var i = 1; i + 1 < pts.length; i++) { var c = V.cross(V.sub(pts[i], o), V.sub(pts[i + 1], o)); n = V.add(n, c); } return n; // its length is twice the area
    };
    K.normal = function (m, f) { return V.norm(newell(f.o.map(function (i) { return m.v[i]; }))); };
    K.area = function (m, f) { var P = function (i) { return m.v[i]; }, a = V.len(newell(f.o.map(P))) / 2; (f.h || []).forEach(function (l) { a -= V.len(newell(l.map(P))) / 2; }); return a; };
    K.basis = function (n) { // two directions in a plane
        var u = Math.abs(n[2]) > 0.999999 ? [1, 0, 0] : V.norm(V.cross([0, 0, 1], n)); return { u: u, v: V.cross(n, u) };
    };
    var planeOf = K.planeOf = function (n, p) { var b = K.basis(n); return { n: n, d: V.dot(n, p), u: b.u, v: b.v }; };
    var flat = function (pl, p) { return [V.dot(pl.u, p), V.dot(pl.v, p)]; };
    var off = function (pl, p) { return Math.abs(V.dot(pl.n, p) - pl.d); };
    var facePlane = K.facePlane = function (m, f) { return planeOf(K.normal(m, f), m.v[f.o[0]]); };
    K.flat = flat;

    // ---------- flat polygons ----------
    var inPoly = function (p, poly) { var c = false; for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) { var a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    var inLoops = K.inLoops = function (p, ls) { if (!inPoly(p, ls[0])) return false; for (var i = 1; i < ls.length; i++) if (inPoly(p, ls[i])) return false; return true; };
    var area2 = function (poly) { var a = 0; for (var i = 0, n = poly.length, o = poly[0]; i < n; i++) { var p = poly[i], q = poly[(i + 1) % n]; a += (p[0] - o[0]) * (q[1] - o[1]) - (q[0] - o[0]) * (p[1] - o[1]); } return a / 2; };
    var cut = K.triangles = function (ls) { // loops of [x, y]: corner numbers, three for each triangle
        var flatv = [], holes = [], n = 0, ox = ls[0][0][0], oy = ls[0][0][1]; ls.forEach(function (l, k) { if (k) holes.push(n); l.forEach(function (p) { flatv.push(p[0] - ox, p[1] - oy); n++; }); }); var ec = root.earcut; return (ec.default || ec)(flatv, holes.length ? holes : null, 2);
    };
    var samples = K.samples = function (ls) { // points well inside, biggest triangle first
        var all = [].concat.apply([], ls), t = cut(ls), out = [], sum = 0;
        for (var i = 0; i < t.length; i += 3) { var a = all[t[i]], b = all[t[i + 1]], c = all[t[i + 2]], s = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; sum += s; out.push({ s: s, p: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3] }); }
        out.sort(function (a, b) { return b.s - a.s; }); return out.filter(function (x, n) { return !n || (n < 40 && x.s > sum * 0.01); }).map(function (x) { return x.p; });
    };

    // the areas that a flat net of edges closes off. at: vertex -> [x, y], edges: [a, b]. Gives { o, h, comp } with o counter-clockwise
    function trace(at, edges) {
        for (;;) {
            // loose ends close nothing
            var deg = {}, adj = {}; edges.forEach(function (e, i) { (adj[e[0]] = adj[e[0]] || []).push(i); (adj[e[1]] = adj[e[1]] || []).push(i); deg[e[0]] = (deg[e[0]] || 0) + 1; deg[e[1]] = (deg[e[1]] || 0) + 1; });
            var dead = {}, queue = Object.keys(deg).filter(function (k) { return deg[k] === 1; });
            while (queue.length) { var q = queue.pop(); if (deg[q] !== 1) continue; var ei = adj[q].filter(function (i) { return !dead[i]; })[0]; dead[ei] = 1; [0, 1].forEach(function (s) { var w = edges[ei][s]; if (--deg[w] === 1) queue.push(w); }); }
            edges = edges.filter(function (e, i) { return !dead[i]; }); if (!edges.length) return [];
            // half edges: 2i goes a to b, 2i + 1 back. At each vertex they are sorted by direction
            var out = {}, from = function (h) { return edges[h >> 1][h & 1]; }, to = function (h) { return edges[h >> 1][1 - (h & 1)]; };
            for (var hh = 0; hh < edges.length * 2; hh++) { var a = at[from(hh)], b = at[to(hh)]; (out[from(hh)] = out[from(hh)] || []).push({ h: hh, w: Math.atan2(b[1] - a[1], b[0] - a[0]) }); }
            var pos = new Int32Array(edges.length * 2); Object.keys(out).forEach(function (k) { out[k].sort(function (x, y) { return x.w - y.w; }); out[k].forEach(function (x, i) { pos[x.h] = i; }); });
            var next = function (h) { var l = out[to(h)], i = pos[h ^ 1]; return l[(i + l.length - 1) % l.length].h; };
            var cyc = new Int32Array(edges.length * 2).fill(-1), list = [];
            for (var s0 = 0; s0 < cyc.length; s0++) { if (cyc[s0] >= 0) continue; var l = [], h1 = s0; while (cyc[h1] < 0) { cyc[h1] = list.length; l.push(from(h1)); h1 = next(h1); } list.push(l); }
            var bridge = edges.filter(function (e, i) { return cyc[2 * i] === cyc[2 * i + 1]; });
            if (bridge.length) { edges = edges.filter(function (e, i) { return cyc[2 * i] !== cyc[2 * i + 1]; }); continue; }
            // which net each loop is a part of
            var up = {}, find = function (k) { while (up[k] !== k) { up[k] = up[up[k]]; k = up[k]; } return k; }; edges.forEach(function (e) { [0, 1].forEach(function (s) { if (up[e[s]] === undefined) up[e[s]] = e[s]; }); var x = find(e[0]), y = find(e[1]); if (x !== y) up[x] = y; });
            var cells = [], rims = [];
            list.forEach(function (l2) { var poly = l2.map(function (k) { return at[k]; }), A = area2(poly), x1 = 1e300, y1 = 1e300, x2 = -1e300, y2 = -1e300; poly.forEach(function (p) { x1 = Math.min(x1, p[0]); y1 = Math.min(y1, p[1]); x2 = Math.max(x2, p[0]); y2 = Math.max(y2, p[1]); }); var c = { o: l2, h: [], poly: poly, A: Math.abs(A), comp: find(l2[0]), b: [x1, y1, x2, y2] }; if (A > 0) cells.push(c); else rims.push(c); });
            cells.sort(function (x, y) { return x.A - y.A; });
            rims.forEach(function (r) { // the outside of a net is a hole in the smallest area around it
                var p = r.poly[0]; for (var i = 0; i < cells.length; i++) { var c = cells[i]; if (c.comp === r.comp || p[0] < c.b[0] || p[0] > c.b[2] || p[1] < c.b[1] || p[1] > c.b[3]) continue; if (inPoly(p, c.poly)) { c.h.push(r.o); (c.inside = c.inside || []).push(r.comp); return; } }
            });
            return cells;
        }
    }

    // ---------- changing a mesh ----------
    var ekey = function (a, b) { return a < b ? a + '_' + b : b + '_' + a; };
    function Op(m) { this.m = m; this.em = new Map(); var t = this; m.e.forEach(function (e) { t.em.set(ekey(e.a, e.b), e); }); }
    K.Op = Op;
    Op.prototype.near = function (p) { var v = this.m.v, best = -1, bd = EPS; for (var i = 0; i < v.length; i++) { var q = v[i], dx = q[0] - p[0]; if (dx > EPS || dx < -EPS) continue; var d = Math.hypot(dx, q[1] - p[1], q[2] - p[2]); if (d <= bd) { bd = d; best = i; } } return best; };
    Op.prototype.vert = function (p) { // the vertex there; an edge that runs through it is split
        var i = this.near(p); if (i >= 0) return i; var m = this.m, t = this; i = m.v.push(p.slice()) - 1;
        m.e.slice().forEach(function (e) { var a = m.v[e.a], b = m.v[e.b], d = V.sub(b, a), l2 = V.dot(d, d), s = V.dot(V.sub(p, a), d) / l2; if (s <= 0 || s >= 1) return; if (V.dist(p, V.mad(a, d, s)) <= EPS) t.split(e, i); }); return i;
    };
    Op.prototype.split = function (e, i) {
        var m = this.m, a = e.a, b = e.b, t = this; if (a === i || b === i) return; this.drop(e);
        [[a, i], [i, b]].forEach(function (q) { if (!t.em.has(ekey(q[0], q[1]))) t.put(q[0], q[1], e); });
        if (this.fresh && this.fresh.has(e.i)) { this.fresh.add(this.em.get(ekey(a, i)).i); this.fresh.add(this.em.get(ekey(i, b)).i); }
        if (this.mark && this.mark.has(e.i)) { this.mark.add(this.em.get(ekey(a, i)).i); this.mark.add(this.em.get(ekey(i, b)).i); }
        m.f.forEach(function (f) { loops(f).forEach(function (l) { for (var k = 0; k < l.length; k++) { var x = l[k], y = l[(k + 1) % l.length]; if ((x === a && y === b) || (x === b && y === a)) { l.splice(k + 1, 0, i); k++; } } }); });
    };
    Op.prototype.put = function (a, b, like) { var e = { i: this.m.n++, a: a, b: b }; if (like && like.s) e.s = 1; if (like && like.c) e.c = like.c; this.m.e.push(e); this.em.set(ekey(a, b), e); return e; };
    Op.prototype.drop = function (e) { var k = this.m.e.indexOf(e); if (k >= 0) this.m.e.splice(k, 1); this.em.delete(ekey(e.a, e.b)); };
    Op.prototype.seg = function (p, q, like) { // a straight edge, split where it meets what is there. Gives its pieces
        var a = this.vert(p), b = this.vert(q), m = this.m, t = this; if (a === b) return []; p = m.v[a]; q = m.v[b];
        var d = V.sub(q, p), L2 = V.dot(d, d), hits = [[0, a], [1, b]], lo = [0, 1, 2].map(function (k) { return Math.min(p[k], q[k]) - EPS; }), hi = [0, 1, 2].map(function (k) { return Math.max(p[k], q[k]) + EPS; });
        m.e.slice().forEach(function (e) {
            if (e.a === a || e.b === a || e.a === b || e.b === b) return; var r = m.v[e.a], s = m.v[e.b]; for (var k = 0; k < 3; k++) if (Math.max(r[k], s[k]) < lo[k] || Math.min(r[k], s[k]) > hi[k]) return;
            var g = V.sub(s, r), w = V.sub(p, r), B = V.dot(d, g), C = V.dot(g, g), D = V.dot(d, w), F = V.dot(g, w), det = L2 * C - B * B; if (det < 1e-10 * L2 * C) return; // side by side
            var u = (B * F - C * D) / det, v = (L2 * F - B * D) / det; if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return; var x = V.mad(p, d, u); if (V.dist(x, V.mad(r, g, v)) <= EPS) t.vert(x);
        });
        for (var i = 0; i < m.v.length; i++) { if (i === a || i === b) continue; var z = m.v[i]; if (z[0] < lo[0] || z[0] > hi[0] || z[1] < lo[1] || z[1] > hi[1] || z[2] < lo[2] || z[2] > hi[2]) continue; var s2 = V.dot(V.sub(z, p), d) / L2; if (s2 > 0 && s2 < 1 && V.dist(z, V.mad(p, d, s2)) <= EPS) hits.push([s2, i]); }
        hits.sort(function (x, y) { return x[0] - y[0]; }); var out = [];
        for (var h = 1; h < hits.length; h++) { var x1 = hits[h - 1][1], y1 = hits[h][1]; if (x1 === y1) continue; var old = this.em.get(ekey(x1, y1)); if (old) { if (!(like && like.s)) delete old.s; out.push(old); } else out.push(this.put(x1, y1, like)); } return out;
    };
    // the faces that lie in a plane, as flat polygons with a side: 1 when they look the same way as the plane
    Op.prototype.inPlane = function (pl) {
        var m = this.m, out = []; m.f.forEach(function (f) { if (off(pl, m.v[f.o[0]]) > EPS * 3) return; var n = K.normal(m, f), c = V.dot(n, pl.n); if (Math.abs(c) < 0.99999) return; if (!f.o.every(function (i) { return off(pl, m.v[i]) <= EPS * 3; })) return; out.push({ f: f, s: c > 0 ? 1 : -1, ls: loops(f).map(function (l) { return l.map(function (i) { return flat(pl, m.v[i]); }); }) }); }); return out;
    };
    // works out all faces of one plane again from its edges. Each closed area keeps the face that was there. o:
    //   old: faces that were there before edges went away, add: [{ ls, s, m }] sides of a shape that is added or cut out
    //   (two sides that look at each other cancel out: that makes holes and joins solids), fresh: new edges, which close new faces
    Op.prototype.replan = function (pl, o) {
        o = o || {}; var m = this.m, at = {}, on = {}, t = this, olds = o.old || this.inPlane(pl), es = [];
        m.v.forEach(function (p, i) { if (off(pl, p) <= EPS * 3) { on[i] = 1; at[i] = flat(pl, p); } }); m.e.forEach(function (e) { if (on[e.a] && on[e.b]) es.push([e.a, e.b]); });
        var gone = new Set(olds.map(function (x) { return x.f; })), used = new Set(); m.f = m.f.filter(function (f) { return !gone.has(f); });
        trace(at, es).forEach(function (c) {
            var ls = [c.o].concat(c.h).map(function (l) { return l.map(function (k) { return at[k]; }); }), sm = samples(ls), cov = null, s = 0, mat, hit = false; if (!sm.length || c.A < EPS * EPS) return;
            cov = olds.filter(function (x) { return inLoops(sm[0], x.ls); })[0]; if (cov && !sm.every(function (p) { return olds.some(function (x) { return x.s === cov.s && inLoops(p, x.ls); }); })) cov = null;
            if (cov) { s = cov.s; mat = cov.f.m; }
            (o.add || []).forEach(function (x) { if (!inLoops(sm[0], x.ls)) return; hit = true; s += x.s; if (!cov) mat = x.m; });
            if (!cov && !hit && o.fresh && [c.o].concat(c.h).some(function (l) { return l.some(function (k, i) { var e = t.em.get(ekey(k, l[(i + 1) % l.length])); return e && o.fresh.has(e.i); }); })) { s = 1; mat = o.m; }
            if (!s) return; var rev = s < 0, turn = function (l) { l = l.map(Number); return rev ? l.reverse() : l; }, f = { i: cov && !used.has(cov.f.i) ? cov.f.i : m.n++, o: turn(c.o) }; used.add(f.i); if (c.h.length) f.h = c.h.map(turn); if (mat) f.m = mat; m.f.push(f);
        });
    };
    Op.prototype.users = function () { var o = new Map(); this.m.f.forEach(function (f) { loops(f).forEach(function (l) { for (var i = 0; i < l.length; i++) { var k = ekey(l[i], l[(i + 1) % l.length]), a = o.get(k); if (a) a.push(f); else o.set(k, [f]); } }); }); return o; };
    var same = function (a, b) { return V.dot(a.n, b.n) > 0.999999 && Math.abs(a.d - b.d) < EPS * 3; }, alike = function (a, b) { return Math.abs(V.dot(a.n, b.n)) > 0.999999 && Math.abs(Math.abs(a.d) - Math.abs(b.d)) < EPS * 3 && (V.dot(a.n, b.n) > 0) === (a.d * b.d > 0 || Math.abs(a.d) < EPS * 3); };
    // takes out the edges of a list (ids) that now only divide one flat face, or that no face uses anymore (bare: also edges without a face)
    Op.prototype.tidy = function (ids, bare) {
        var m = this.m, t = this, us = this.users(), planes = [];
        m.e.slice().forEach(function (e) {
            if (!ids.has(e.i)) return; var u = us.get(ekey(e.a, e.b)) || []; if (!u.length) { if (bare) t.drop(e); return; }
            if (u.length !== 2 || u[0] === u[1] || (u[0].m || '') !== (u[1].m || '')) return; var p = facePlane(m, u[0]), q = facePlane(m, u[1]); if (!same(p, q) || !u[1].o.every(function (i) { return off(p, m.v[i]) <= EPS * 3; })) return;
            var g = planes.filter(function (x) { return same(x.pl, p); })[0]; if (!g) planes.push(g = { pl: p, es: [] }); g.es.push(e);
        });
        planes.forEach(function (g) { var old = t.inPlane(g.pl); g.es.forEach(function (e) { t.drop(e); }); t.replan(g.pl, { old: old }); });
    };
    Op.prototype.straighten = function () { // a vertex halfway a straight edge that nothing else uses
        var m = this.m, by = {}, t = this; m.e.forEach(function (e) { (by[e.a] = by[e.a] || []).push(e); (by[e.b] = by[e.b] || []).push(e); });
        Object.keys(by).forEach(function (k) {
            var l = by[k]; if (l.length !== 2) return; var e = l[0], g = l[1], i = +k, a = e.a === i ? e.b : e.a, b = g.a === i ? g.b : g.a; if (a === b || t.em.has(ekey(a, b)) || (e.c || 0) !== (g.c || 0) || e.c || (e.s || 0) !== (g.s || 0)) return;
            var d = V.sub(m.v[b], m.v[a]), L = V.len(d), w = V.sub(m.v[i], m.v[a]), s = V.dot(w, d) / (L * L); if (s <= 0 || s >= 1 || V.dist(m.v[i], V.mad(m.v[a], d, s)) > EPS / 4) return;
            t.drop(e); t.drop(g); var ne = t.put(a, b, e); ne.i = e.i; by[a] = by[a].map(function (x) { return x === e ? ne : x; }); by[b] = by[b].map(function (x) { return x === g ? ne : x; });
            m.f.forEach(function (f) { loops(f).forEach(function (q) { var j = q.indexOf(i); if (j >= 0) q.splice(j, 1); }); });
        });
    };
    Op.prototype.orient = function () { // the faces of a closed shape look outward
        var m = this.m, us = this.users(), by = new Map(), seen = new Set(); us.forEach(function (fs, k) { if (fs.length === 2 && fs[0] !== fs[1]) { [0, 1].forEach(function (s) { var l = by.get(fs[s]); if (!l) by.set(fs[s], l = []); l.push([fs[1 - s], k]); }); } });
        var way = function (f, k) { var ab = k.split('_'), a = +ab[0], b = +ab[1]; return loops(f).some(function (l) { return l.some(function (x, i) { return x === a && l[(i + 1) % l.length] === b; }); }); }, flip = K.flip, shell = function (f) { return loops(f).every(function (l) { return l.every(function (x, i) { return (us.get(ekey(x, l[(i + 1) % l.length])) || []).length === 2; }); }); };
        m.f.forEach(function (f0) {
            if (seen.has(f0)) return; var part = [f0], q = [f0]; seen.add(f0); while (q.length) { var f = q.pop(); (by.get(f) || []).forEach(function (n) { var g = n[0]; if (seen.has(g)) return; if (way(f, n[1]) === way(g, n[1])) flip(g); seen.add(g); part.push(g); q.push(g); }); }
            if (part.length > 3 && part.every(shell) && K.volumeOf(m, part) < 0) part.forEach(flip);
        });
    };
    Op.prototype.done = function () { // vertices nothing uses go away
        var m = this.m, map = {}, v = []; var use = function (i) { if (map[i] === undefined) { map[i] = v.length; v.push(m.v[i]); } return map[i]; };
        m.e.forEach(function (e) { e.a = use(e.a); e.b = use(e.b); }); m.f.forEach(function (f) { f.o = f.o.map(use); if (f.h) f.h = f.h.map(function (l) { return l.map(use); }); }); m.v = v; return m;
    };
    K.flip = function (f) { f.o.reverse(); if (f.h) f.h.forEach(function (l) { l.reverse(); }); };

    // signed volume of a set of faces, from cones to one point
    K.volumeOf = function (m, fs) { var s = 0, o = m.v.length ? m.v[fs[0].o[0]] : [0, 0, 0]; fs.forEach(function (f) { loops(f).forEach(function (l) { var p = V.sub(m.v[l[0]], o); for (var i = 1; i + 1 < l.length; i++) s += V.dot(p, V.cross(V.sub(m.v[l[i]], o), V.sub(m.v[l[i + 1]], o))); }); }); return s / 6; };
    K.solid = function (m, fs) { fs = fs || m.f; if (fs.length < 4) return false; var n = new Map(); fs.forEach(function (f) { loops(f).forEach(function (l) { l.forEach(function (x, i) { var k = ekey(x, l[(i + 1) % l.length]); n.set(k, (n.get(k) || 0) + 1); }); }); }); var ok = true; n.forEach(function (c) { if (c % 2) ok = false; }); return ok; };

    // ---------- drawing ----------
    // segs: [{ a, b, s, c }]. Finds every flat loop that the new edges close
    K.draw = function (m, segs, o) {
        o = o || {}; var op = new Op(m), fresh = op.fresh = new Set(), was = new Set(m.e.map(function (e) { return e.i; })), mine = [], cmap = {};
        segs.forEach(function (s) { var like = { s: s.s }; if (s.c) like.c = cmap[s.c] = cmap[s.c] || m.n++; op.seg(s.a, s.b, like).forEach(function (e) { fresh.add(e.i); }); });
        m.e.forEach(function (e) { if (fresh.has(e.i)) mine.push(e); });
        if (o.faces !== false) {
            var by = {}, planes = [], put = function (n, p) { var pl = planeOf(n, p); if (!planes.some(function (x) { return alike(x, pl); })) planes.push(pl); };
            m.e.forEach(function (e) { (by[e.a] = by[e.a] || []).push(e.b); (by[e.b] = by[e.b] || []).push(e.a); });
            mine.forEach(function (e) {
                var a = m.v[e.a], b = m.v[e.b], d = V.norm(V.sub(b, a)); if (o.plane && off(o.plane, a) < EPS * 3 && off(o.plane, b) < EPS * 3) { put(o.plane.n, a); if (o.flat) return; }
                [[e.a, by[e.a]], [e.b, by[e.b]]].forEach(function (x) { x[1].forEach(function (w) { if (w === e.a || w === e.b) return; var n = V.cross(d, V.norm(V.sub(m.v[w], m.v[x[0]]))); if (V.len(n) > 1e-5) put(V.norm(n), a); }); });
            });
            m.f.slice().forEach(function (f) { var pl = facePlane(m, f); if (mine.some(function (e) { return off(pl, m.v[e.a]) < EPS * 3 && off(pl, m.v[e.b]) < EPS * 3; })) put(pl.n, m.v[f.o[0]]); });
            planes.forEach(function (pl) { op.replan(pl, { fresh: fresh, m: o.m }); });
        }
        op.orient(); op.done(); return m.e.filter(function (e) { return fresh.has(e.i); }).map(function (e) { return e.i; });
    };

    // ---------- push and pull ----------
    // a loop for the sides of a prism: [{ p, c }] with c the curve of the edge that starts there
    K.rim = function (m, l) { var em = {}; m.e.forEach(function (e) { if (e.c) em[ekey(e.a, e.b)] = e.c; }); return l.map(function (x, i) { return { p: m.v[x], c: em[ekey(x, l[(i + 1) % l.length])] || 0 }; }); };
    // adds the prism of a flat outline (rims, first the outside, counter-clockwise around n) along D. out: the prism is added, else it is cut out
    function prism(op, rims, n, D, o) {
        var m = op.m, up = V.dot(n, D) > 0, s0 = o.out ? 1 : -1, dir = V.norm(D), plans = [], ids = op.mark = new Set(), keep = o.keep;
        var plan = function (nn, p) { var pl = planeOf(nn, p), g = plans.filter(function (x) { return alike(x.pl, pl); })[0]; if (!g) plans.push(g = { pl: pl, add: [] }); return g; }, side = function (g, pts, nn, mat) { g.add.push({ ls: pts.map(function (l) { return l.map(function (p) { return flat(g.pl, p); }); }), s: (V.dot(g.pl.n, nn) > 0 ? 1 : -1) * s0, m: mat }); };
        var P = function (r) { return r.map(function (x) { return x.p; }); }, top = function (r) { return r.map(function (x) { return V.add(x.p, D); }); }, lay = function (a, b, like) { op.seg(a, b, like).forEach(function (e) { ids.add(e.i); }); }, cmap = {};
        side(plan(n, rims[0][0].p), rims.map(P), V.mul(dir, -1), o.m); side(plan(n, V.add(rims[0][0].p, D)), rims.map(top), dir, o.m);
        rims.forEach(function (r) {
            var N = r.length, turn = function (i) { var a = r[(i + N - 1) % N], b = r[i], c = r[(i + 1) % N]; return V.len(V.cross(V.norm(V.sub(b.p, a.p)), V.norm(V.sub(c.p, b.p)))) > 1e-6; }, first = 0; while (first < N && !turn(first)) first++; if (first === N) return;
            for (var i = 0; i < N; i++) { var a = r[i], b = r[(i + 1) % N], c = a.c ? cmap[a.c] = cmap[a.c] || m.n++ : 0; lay(a.p, b.p, { c: a.c }); lay(V.add(a.p, D), V.add(b.p, D), { c: c }); if (turn(i)) { var pr = r[(i + N - 1) % N]; lay(a.p, V.add(a.p, D), { s: pr.c && pr.c === a.c ? 1 : 0 }); } }
            for (var j = first, go = 0; go < N;) { // one wall for each straight piece
                var run = [r[j % N].p]; do { j++; go++; run.push(r[j % N].p); } while (!turn(j % N) && go < N);
                var w = V.norm(V.cross(V.sub(run[run.length - 1], run[0]), D)); if (!up) w = V.mul(w, -1); var wall = o.wall, e0 = op.near(run[0]), e1 = op.near(run[run.length - 1]); m.f.some(function (f) { if (e0 < 0 || f.o.indexOf(e0) < 0 || f.o.indexOf(e1) < 0 || V.dot(K.normal(m, f), w) < 0.99999) return false; wall = f.m; return true; }); /* a wall that goes on from a painted one looks the same */ side(plan(w, run[0]), [run.concat(run.slice().reverse().map(function (p) { return V.add(p, D); }))], w, wall);
            }
        });
        if (keep) plans[0].add = []; plans.forEach(function (g) { op.replan(g.pl, { add: g.add }); });
        op.tidy(ids, true); op.mark = null; op.straighten(); op.orient();
    }
    // how many straight pieces a full round shape is made of: too many to see, fewer for very small ones
    K.round = function (r) { return Math.max(12, Math.min(120, Math.floor(TAU * r / 0.02 / 4) * 4)); };
    // a whole cylinder, round hole or loose circle around an edge or face: its vertices, center, axis and radius
    K.cylinder = function (m, edge, face) {
        var us = new Op(m).users(), set = new Set(), c = edge && edge.c, fs = face ? K.surface(m, face.i) : new Set(), n = null;
        if (edge && !face) { if (!c) return null; var side = (us.get(ekey(edge.a, edge.b)) || []).filter(function (f) { return K.surface(m, f.i).size > 8; })[0]; if (side) fs = K.surface(m, side.i); }
        if (fs.size > 8) m.f.forEach(function (f) { if (fs.has(f.i)) f.o.forEach(function (i) { set.add(i); }); }); else if (c) m.e.forEach(function (e) { if (e.c === c) { set.add(e.a); set.add(e.b); } }); else return null;
        var rims = {}; m.e.forEach(function (e) { if (e.c && set.has(e.a) && set.has(e.b)) (rims[e.c] = rims[e.c] || []).push(e); }); var o = null, ok = false;
        Object.keys(rims).forEach(function (k) { if (o || (edge && k !== String(c))) return; var l = rims[k], deg = {}; l.forEach(function (e) { deg[e.a] = (deg[e.a] || 0) + 1; deg[e.b] = (deg[e.b] || 0) + 1; }); if (!Object.keys(deg).every(function (i) { return deg[i] === 2; })) return; var ctr = [0, 0, 0], N = 0; Object.keys(deg).forEach(function (i) { ctr = V.add(ctr, m.v[i]); N++; }); ctr = V.mul(ctr, 1 / N); var a = m.v[l[0].a], best = null, bl = 0; l.forEach(function (e) { var x = V.cross(V.sub(a, ctr), V.sub(m.v[e.a], ctr)), q = V.len(x); if (q > bl) { bl = q; best = x; } }); if (best) o = { c: ctr, n: V.norm(best), r: V.dist(a, ctr), e: l }; });
        if (!o) return null; n = o.n; ok = true; set.forEach(function (i) { var d = V.sub(m.v[i], o.c), rr = V.len(V.mad(d, n, -V.dot(d, n))); if (Math.abs(rr - o.r) > o.r * 1e-4 + EPS) ok = false; }); return ok ? { set: set, c: o.c, n: n, r: o.r, faces: fs } : null;
    };
    K.setRadius = function (m, cy, r) { // false when it does not fit
        if (!(r > 0.01)) return false; cy.set.forEach(function (i) { var d = V.sub(m.v[i], cy.c), h = V.dot(d, cy.n), q = V.mad(d, cy.n, -h); m.v[i] = V.mad(V.mad(cy.c, cy.n, h), V.norm(q), r); });
        return m.f.every(function (f) { // a hole has to stay inside its face, and a part on a face too
            if (!loops(f).some(function (l) { return cy.set.has(l[0]); })) return true; if (!f.h) return true; var pl = facePlane(m, f), L = loops(f).map(function (l) { return l.map(function (i) { return flat(pl, m.v[i]); }); }); return L.slice(1).every(function (l, k) { return l.every(function (p) { return inPoly(p, L[0]) && !L.some(function (q, j) { return j > 0 && j !== k + 1 && inPoly(p, q); }); }); });
        });
    };
    // free: the face stands on its own, so it stays as the other end of the new solid
    K.isFree = function (m, f, dist) {
        var us = new Op(m).users(), n = V.mul(K.normal(m, f), dist < 0 ? -1 : 1), p = m.v[f.o[0]], one = false, back = false;
        loops(f).forEach(function (l) { l.forEach(function (x, i) { var u = us.get(ekey(x, l[(i + 1) % l.length])) || []; if (u.length < 2) one = true; u.forEach(function (g) { if (g !== f && g.o.some(function (k) { return V.dot(V.sub(m.v[k], p), n) < -EPS * 3; })) back = true; }); }); }); return one && !back;
    };
    K.pushPull = function (m, id, dist, o) { // changes m. Gives the distance it really went
        o = o || {}; var f = m.f.filter(function (x) { return x.i === id; })[0]; if (!f || Math.abs(dist) < EPS * 2) return 0; var n = K.normal(m, f), free = K.isFree(m, f, dist), mat = f.m, op = new Op(m), rims = loops(f).map(function (l) { return K.rim(m, l); });
        if (o.live && !o.copy && !free && dist > 0 && loops(f).every(function (l) { return l.every(function (x, i) { var u = op.us || (op.us = op.users()), g = u.get(ekey(x, l[(i + 1) % l.length])) || []; return g.length === 2 && Math.abs(V.dot(K.normal(m, g[0] === f ? g[1] : g[0]), n)) < 1e-6; }); })) { // while it is pulled: straight sides only get longer
            loops(f).forEach(function (l) { l.forEach(function (i) { m.v[i] = V.mad(m.v[i], n, dist); }); }); return dist;
        }
        if (!free && dist < 0) { // not past the other side
            var ls = loops(f).map(function (l) { return l.map(function (i) { return m.v[i]; }); }), pl = facePlane(m, f), sm = samples(ls.map(function (l) { return l.map(function (p) { return flat(pl, p); }); }))[0], from = V.add(V.add(V.mul(pl.u, sm[0]), V.mul(pl.v, sm[1])), V.mul(pl.n, pl.d)), deep = Infinity;
            m.f.forEach(function (g) { if (g === f) return; var q = facePlane(m, g); if (V.dot(q.n, n) > -0.99999) return; var t = pl.d - V.dot(n, m.v[g.o[0]]); if (t > EPS && t < deep && inLoops(flat(q, V.mad(from, n, -t)), loops(g).map(function (l) { return l.map(function (i) { return flat(q, m.v[i]); }); }))) deep = t; });
            if (-dist >= deep - EPS) dist = -deep;
        }
        if (o.copy && !free) { prism(op, rims, n, V.mul(n, dist), { out: true, m: mat, wall: mat, keep: true }); op.done(); return dist; } // Ctrl: a new step, the old face stays
        if (free) { m.f.splice(m.f.indexOf(f), 1); if (dist < 0) { /* the other way is as good */ } }
        prism(op, rims, n, V.mul(n, dist), { out: free || dist > 0, m: mat, wall: mat }); op.done(); return dist;
    };
    // a solid from an outline that is not in the model yet (a shape of the 2D drawing). It joins solids that touch it
    K.addPrism = function (m, rims, n, D, mat) { var op = new Op(m), cm = {}; rims = rims.map(function (r) { return r.map(function (x) { return { p: x.p, c: x.c ? cm[x.c] = cm[x.c] || m.n++ : 0 }; }); }); prism(op, rims, n, D, { out: true, m: mat, wall: mat }); op.done(); return m; };

    // ---------- erasing ----------
    K.erase = function (m, edges, faces) { // id sets
        var op = new Op(m), planes = []; if (faces && faces.size) m.f = m.f.filter(function (f) { return !faces.has(f.i); });
        if (edges && edges.size) {
            var us = op.users(), list = m.e.filter(function (e) { return edges.has(e.i); }); list.forEach(function (e) { (us.get(ekey(e.a, e.b)) || []).forEach(function (f) { var pl = facePlane(m, f); if (!planes.some(function (x) { return alike(x.pl, pl); })) planes.push({ pl: pl }); }); });
            planes.forEach(function (g) { g.old = op.inPlane(g.pl); }); list.forEach(function (e) { op.drop(e); }); planes.forEach(function (g) { op.replan(g.pl, { old: g.old }); }); op.straighten();
        }
        op.done(); return m;
    };
    // ---------- moving ----------
    K.touched = function (m, edges, faces) { var s = new Set(); m.e.forEach(function (e) { if (edges.has(e.i)) { s.add(e.a); s.add(e.b); } }); m.f.forEach(function (f) { if (faces.has(f.i)) loops(f).forEach(function (l) { l.forEach(function (i) { s.add(i); }); }); }); return s; };
    K.move = function (m, set, fn) { // faces that are not flat anymore fold into triangles
        set.forEach(function (i) { m.v[i] = fn(m.v[i]); }); var op = new Op(m);
        m.f.slice().forEach(function (f) {
            if (!loops(f).some(function (l) { return l.some(function (i) { return set.has(i); }); })) return; var pl = facePlane(m, f), all = [].concat.apply([], loops(f)), c = [0, 0, 0]; f.o.forEach(function (i) { c = V.mad(c, m.v[i], 1 / f.o.length); }); pl.d = V.dot(pl.n, c);
            if (all.every(function (i) { return off(pl, m.v[i]) <= EPS * 2; })) return; m.f.splice(m.f.indexOf(f), 1); var t = cut(loops(f).map(function (l) { return l.map(function (i) { return flat(pl, m.v[i]); }); }));
            for (var k = 0; k < t.length; k += 3) { var tri = [all[t[k]], all[t[k + 1]], all[t[k + 2]]]; var g = { i: k ? m.n++ : f.i, o: tri }; if (f.m) g.m = f.m; if (V.dot(K.normal(m, g), pl.n) < 0) g.o.reverse(); m.f.push(g); for (var s = 0; s < 3; s++) if (!op.em.has(ekey(tri[s], tri[(s + 1) % 3]))) op.put(tri[s], tri[(s + 1) % 3], { s: 1 }); }
        });
        K.weld(m); return m;
    };
    K.weld = function (m, big) { // vertices on the same spot become one
        var cell = EPS * 8, at = new Map(), map = [], v = []; m.v.forEach(function (p, i) {
            var c = p.map(function (x) { return Math.floor(x / cell); }), hit = -1; for (var dx = -1; dx < 2 && hit < 0; dx++) for (var dy = -1; dy < 2 && hit < 0; dy++) for (var dz = -1; dz < 2 && hit < 0; dz++) { var l = at.get((c[0] + dx) + ',' + (c[1] + dy) + ',' + (c[2] + dz)); if (l) for (var k = 0; k < l.length; k++) if (V.dist(v[l[k]], p) <= EPS) { hit = l[k]; break; } }
            if (hit < 0) { hit = v.push(p) - 1; var key = c.join(), a = at.get(key); if (a) a.push(hit); else at.set(key, [hit]); } map[i] = hit;
        });
        var seen = new Map(), fix = function (l) { l = l.map(function (i) { return map[i]; }); return l.filter(function (x, i) { return x !== l[(i + 1) % l.length]; }); };
        m.v = v; m.e = m.e.filter(function (e) { e.a = map[e.a]; e.b = map[e.b]; if (e.a === e.b) return false; var k = ekey(e.a, e.b), o = seen.get(k); if (o) { if (!e.s) delete o.s; return false; } seen.set(k, e); return true; });
        m.f = m.f.filter(function (f) { f.o = fix(f.o); if (f.h) { f.h = f.h.map(fix).filter(function (l) { return l.length > 2; }); if (!f.h.length) delete f.h; } return f.o.length > 2 && V.len(newell(f.o.map(function (i) { return v[i]; }))) > EPS * EPS; });
        new Op(m).done(); return m;
    };
    // ---------- parts of a mesh ----------
    K.part = function (m, edges, faces) { // a mesh of only these
        var c = K.copy(m), f = c.f.filter(function (x) { return faces.has(x.i); }), need = new Set(); f.forEach(function (x) { loops(x).forEach(function (l) { l.forEach(function (a, i) { need.add(ekey(a, l[(i + 1) % l.length])); }); }); });
        c.f = f; c.e = c.e.filter(function (e) { return edges.has(e.i) || need.has(ekey(e.a, e.b)); }); new Op(c).done(); return c;
    };
    K.change = function (m, x) { m.v = m.v.map(function (p) { return X.on(x, p); }); if (X.det(x) < 0) m.f.forEach(K.flip); return m; };
    K.join = function (m, src) { // puts one mesh in another. Gives the ids of its edges and faces there
        var big = src.e.length > 1500 || K.empty(m), op, ei = new Set(), fi = new Set(), cm = {};
        if (big) {
            var base = m.v.length; src.v.forEach(function (p) { m.v.push(p.slice()); }); src.e.forEach(function (e) { var g = Object.assign({}, e, { i: m.n++, a: e.a + base, b: e.b + base }); if (e.c) g.c = cm[e.c] = cm[e.c] || m.n++; m.e.push(g); ei.add(g.i); });
            src.f.forEach(function (f) { var g = Object.assign({}, f, { i: m.n++, o: f.o.map(function (i) { return i + base; }) }); if (f.h) g.h = f.h.map(function (l) { return l.map(function (i) { return i + base; }); }); m.f.push(g); fi.add(g.i); }); K.weld(m); return { e: ei, f: fi };
        }
        op = new Op(m); op.mark = ei; src.e.forEach(function (e) { var like = { s: e.s }; if (e.c) like.c = cm[e.c] = cm[e.c] || m.n++; op.seg(src.v[e.a], src.v[e.b], like).forEach(function (g) { ei.add(g.i); }); });
        var plans = []; src.f.forEach(function (f) { var pl = facePlane(src, f), g = plans.filter(function (x) { return alike(x.pl, pl); })[0]; if (!g) plans.push(g = { pl: pl, add: [] }); g.add.push({ ls: loops(f).map(function (l) { return l.map(function (i) { return flat(g.pl, src.v[i]); }); }), s: V.dot(pl.n, g.pl.n) > 0 ? 1 : -1, m: f.m }); });
        plans.forEach(function (g) { var old = op.inPlane(g.pl); g.add = g.add.filter(function (a) { var p = samples(a.ls)[0]; return !old.some(function (x) { return x.s === a.s && inLoops(p, x.ls); }); }); op.replan(g.pl, { old: old, add: g.add }); op.inPlane(g.pl).forEach(function (x) { if (g.add.some(function (a) { return inLoops(samples(x.ls)[0], a.ls); })) fi.add(x.f.i); }); });
        op.orient(); op.done(); return { e: ei, f: fi };
    };
    K.linked = function (m, edges, faces) { // everything that hangs together with these
        var up = m.v.map(function (x, i) { return i; }), find = function (i) { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, tie = function (a, b) { up[find(a)] = find(b); }; m.e.forEach(function (e) { tie(e.a, e.b); }); m.f.forEach(function (f) { loops(f).forEach(function (l) { l.forEach(function (i) { tie(i, f.o[0]); }); }); });
        var on = new Set(); K.touched(m, edges, faces).forEach(function (i) { on.add(find(i)); }); return { e: new Set(m.e.filter(function (e) { return on.has(find(e.a)); }).map(function (e) { return e.i; })), f: new Set(m.f.filter(function (f) { return on.has(find(f.o[0])); }).map(function (f) { return f.i; })) };
    };
    K.surface = function (m, id) { // a face and what runs smoothly on from it, like the side of a cylinder
        var us = new Op(m).users(), soft = new Set(); m.e.forEach(function (e) { if (e.s) soft.add(ekey(e.a, e.b)); }); var f0 = m.f.filter(function (f) { return f.i === id; })[0], out = new Set(), q = f0 ? [f0] : [];
        while (q.length) { var f = q.pop(); if (out.has(f.i)) continue; out.add(f.i); loops(f).forEach(function (l) { l.forEach(function (x, i) { var k = ekey(x, l[(i + 1) % l.length]); if (soft.has(k)) us.get(k).forEach(function (g) { if (!out.has(g.i)) q.push(g); }); }); }); } return out;
    };

    // ---------- offset ----------
    K.offsetLoop = function (pts, n, d) { // d > 0: inward for a loop that goes counter-clockwise around n. null when nothing is left
        var N = pts.length, out = []; for (var i = 0; i < N; i++) {
            var a = pts[(i + N - 1) % N], b = pts[i], c = pts[(i + 1) % N], u = V.norm(V.sub(b, a)), w = V.norm(V.sub(c, b)), nu = V.cross(n, u), nw = V.cross(n, w), h = V.add(nu, nw), k = V.dot(h, h) / 2; if (k < 0.02) return null; out.push(V.mad(b, h, d / k));
        }
        for (var j = 0; j < N; j++) if (V.dot(V.sub(out[(j + 1) % N], out[j]), V.sub(pts[(j + 1) % N], pts[j])) <= 0) return null; return out;
    };

    // ---------- follow me ----------
    // path: points. The outline keeps its place next to the piece of the path that it stands across
    K.follow = function (rims, n, path, closed, open) { // open: the outline is an open curve, which makes a surface
        path = path.filter(function (p, i) { return !i || V.dist(p, path[i - 1]) > EPS; }); if (closed && path.length > 1 && V.dist(path[0], path[path.length - 1]) <= EPS) path.pop(); var N = path.length, segs = closed ? N : N - 1, c = [0, 0, 0], r0 = rims[0]; if (segs < 1) return null; r0.forEach(function (x) { c = V.mad(c, x.p, 1 / r0.length); });
        var dir = function (i) { return V.norm(V.sub(path[(i + 1) % N], path[(i + N) % N])); }, best = -1, bs = Infinity;
        for (var i = 0; i < segs; i++) { var a = path[i], b = path[(i + 1) % N], d = V.sub(b, a), t = Math.max(0, Math.min(1, V.dot(V.sub(c, a), d) / V.dot(d, d))), al = Math.abs(V.dot(dir(i), n)), s = V.dist(c, V.mad(a, d, t)) * (1 + 4 * (1 - al)) + (al < 0.2 ? 1e9 : 0); if (s < bs) { bs = s; best = i; } }
        if (best < 0 || bs > 1e8) return null;
        var miter = function (k) { var p = path[(k + N) % N], u = k > 0 || closed ? dir((k - 1 + segs) % segs) : null, w = k < N - 1 || closed ? dir(k % segs) : null, q = u && w ? V.add(u, w) : u || w; return { n: V.len(q) < 1e-6 ? w : V.norm(q), p: p }; };
        var slide = function (pts, d, pl) { var k = V.dot(d, pl.n); return pts.map(function (p) { return V.mad(p, d, V.dot(V.sub(pl.p, p), pl.n) / k); }); }, flatR = [].concat.apply([], rims.map(function (r) { return r.map(function (x) { return x.p; }); }));
        var ring = [], count = closed ? N : N; ring[best] = slide(flatR, dir(best), miter(best)); var k2 = best; for (var g = 0; g < (closed ? N - 1 : N - 1 - best); g++) { ring[(k2 + 1) % N] = slide(ring[k2 % N], dir(k2 % segs), miter((k2 + 1) % (closed ? N : N + 1))); k2 = closed ? (k2 + 1) % N : k2 + 1; }
        if (!closed) for (var b2 = best; b2 > 0; b2--) ring[b2 - 1] = slide(ring[b2], dir(b2 - 1), miter(b2 - 1));
        var m = K.mesh(), base = []; for (var r = 0; r < count; r++) { base[r] = m.v.length; ring[r].forEach(function (p) { m.v.push(p); }); }
        var bend = function (k) { if (!closed && (k === 0 || k === N - 1)) return 0; return V.dot(dir((k - 1 + segs) % segs), dir(k % segs)) > 0.8 ? 1 : 0; }, E2 = function (a2, b3, s2) { m.e.push(Object.assign({ i: m.n++, a: a2, b: b3 }, s2 ? { s: 1 } : {})); }, at = 0;
        rims.forEach(function (rm) {
            var L = rm.length; for (var q = 0; q < L; q++) { var q2 = (q + 1) % L, soft = rm[(q + L - 1) % L].c && rm[(q + L - 1) % L].c === rm[q].c; var last = open && q === L - 1; for (var z = 0; z < count; z++) { if (!last) E2(base[z] + at + q, base[z] + at + q2, bend(z)); if (z < segs) { var z2 = (z + 1) % N; E2(base[z] + at + q, base[z2] + at + q, soft && !(open && !q) && !last); if (!last) m.f.push({ i: m.n++, o: [base[z] + at + q, base[z] + at + q2, base[z2] + at + q2, base[z2] + at + q] }); } } } at += L;
        });
        if (!closed && !open) [0, N - 1].forEach(function (z) { var o = [], p0 = 0; rims.forEach(function (rm) { o.push(rm.map(function (x, q) { return base[z] + p0 + q; })); p0 += rm.length; }); var f = { i: m.n++, o: o[0] }; if (o.length > 1) f.h = o.slice(1); if (z === 0) K.flip(f); m.f.push(f); });
        K.weld(m); new Op(m).orient(); return m;
    };

    // ---------- flat drawings: every area that lines close off ----------
    // segs: [{ a: [x, y], b, c: curve }]. Lines may cross and touch. Gives pts, edges [a, b, c] and cells { o, h, depth }
    K.areas = function (segs, tol) {
        tol = tol || 0.01; segs = segs.filter(function (s) { return Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > tol; }); var x1 = 1e300, y1 = 1e300, x2 = -1e300, y2 = -1e300; if (!segs.length) return { pts: [], edges: [], cells: [] };
        segs.forEach(function (s) { x1 = Math.min(x1, s.a[0], s.b[0]); x2 = Math.max(x2, s.a[0], s.b[0]); y1 = Math.min(y1, s.a[1], s.b[1]); y2 = Math.max(y2, s.a[1], s.b[1]); });
        var G = Math.max(1, Math.min(400, Math.ceil(Math.sqrt(segs.length) * 1.5))), W = Math.max(x2 - x1, y2 - y1, tol * 10) / G * 1.0001, grid = new Map();
        segs.forEach(function (s, i) { // the squares it passes, column by column
            var l = s.a[0] <= s.b[0] ? [s.a, s.b] : [s.b, s.a], c0 = Math.floor((l[0][0] - tol - x1) / W), c1 = Math.floor((l[1][0] + tol - x1) / W), dx = l[1][0] - l[0][0], Y = function (x) { return dx < 1e-12 ? null : l[0][1] + (l[1][1] - l[0][1]) * Math.max(0, Math.min(1, (x - l[0][0]) / dx)); };
            for (var c = c0; c <= c1; c++) { var ya = Y(x1 + c * W - tol), yb = Y(x1 + (c + 1) * W + tol); if (ya === null) { ya = l[0][1]; yb = l[1][1]; } for (var r = Math.floor((Math.min(ya, yb) - tol - y1) / W), re = Math.floor((Math.max(ya, yb) + tol - y1) / W); r <= re; r++) { var k = c * 4096 + r, g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); } } s.t = [];
        });
        var on = function (s, p, d, L) { var u = ((p[0] - s.a[0]) * d[0] + (p[1] - s.a[1]) * d[1]) / L; return u > 0 && u < 1 && Math.hypot(s.a[0] + d[0] * u - p[0], s.a[1] + d[1] * u - p[1]) <= tol ? u : -1; };
        grid.forEach(function (g) {
            for (var i = 0; i < g.length; i++) for (var j = i + 1; j < g.length; j++) {
                var s = segs[g[i]], q = segs[g[j]]; if (Math.max(s.a[0], s.b[0]) < Math.min(q.a[0], q.b[0]) - tol || Math.max(q.a[0], q.b[0]) < Math.min(s.a[0], s.b[0]) - tol || Math.max(s.a[1], s.b[1]) < Math.min(q.a[1], q.b[1]) - tol || Math.max(q.a[1], q.b[1]) < Math.min(s.a[1], s.b[1]) - tol) continue;
                var d = [s.b[0] - s.a[0], s.b[1] - s.a[1]], e = [q.b[0] - q.a[0], q.b[1] - q.a[1]], L = d[0] * d[0] + d[1] * d[1], M = e[0] * e[0] + e[1] * e[1], u, hit = false;
                [q.a, q.b].forEach(function (p) { if ((u = on(s, p, d, L)) >= 0) { s.t.push([u, p]); hit = true; } }); [s.a, s.b].forEach(function (p) { if ((u = on(q, p, e, M)) >= 0) { q.t.push([u, p]); hit = true; } }); if (hit) continue;
                var x = d[0] * e[1] - d[1] * e[0]; if (Math.abs(x) < 1e-9 * Math.sqrt(L * M)) continue; var w0 = q.a[0] - s.a[0], w1 = q.a[1] - s.a[1], t = (w0 * e[1] - w1 * e[0]) / x, v = (w0 * d[1] - w1 * d[0]) / x; if (t > 0 && t < 1 && v > 0 && v < 1) { var p2 = [s.a[0] + d[0] * t, s.a[1] + d[1] * t]; s.t.push([t, p2]); q.t.push([v, p2]); }
            }
        });
        var pts = [], at = new Map(), cell = tol * 4, vert = function (p) { var a = Math.floor(p[0] / cell), b = Math.floor(p[1] / cell); for (var i = -1; i < 2; i++) for (var j = -1; j < 2; j++) { var l = at.get((a + i) + ',' + (b + j)); if (l) for (var k = 0; k < l.length; k++) if (Math.hypot(pts[l[k]][0] - p[0], pts[l[k]][1] - p[1]) <= tol) return l[k]; } var n = pts.push(p) - 1, key = a + ',' + b, z = at.get(key); if (z) z.push(n); else at.set(key, [n]); return n; };
        var seen = new Map(), edges = []; segs.forEach(function (s) { var l = [vert(s.a)]; s.t.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (t) { l.push(vert(t[1])); }); l.push(vert(s.b)); delete s.t; for (var i = 1; i < l.length; i++) { if (l[i] === l[i - 1]) continue; var k = ekey(l[i], l[i - 1]); if (seen.has(k)) continue; var e = [l[i - 1], l[i], s.c || 0]; seen.set(k, e); edges.push(e); } });
        var cells = trace(pts, edges), par = {}; cells.forEach(function (c) { (c.inside || []).forEach(function (k) { par[k] = c.comp; }); c.o = c.o.map(Number); c.h = c.h.map(function (l) { return l.map(Number); }); });
        cells.forEach(function (c) { var d = 1, k = c.comp; while (par[k] !== undefined) { d++; k = par[k]; } c.depth = d; }); return { pts: pts, edges: edges, cells: cells, curve: function (a, b) { var e = seen.get(ekey(a, b)); return e ? e[2] : 0; } };
    };
    K.cellAt = function (A, p) { var best = null; A.cells.forEach(function (c) { if (p[0] < c.b[0] || p[0] > c.b[2] || p[1] < c.b[1] || p[1] > c.b[3] || (best && best.A <= c.A)) return; if (inLoops(p, [c.o].concat(c.h).map(function (l) { return l.map(function (i) { return A.pts[i]; }); }))) best = c; }); return best; };
    K.cellRims = function (A, c, to) { return [c.o].concat(c.h).map(function (l) { return l.map(function (i, k) { return { p: to(A.pts[i]), c: A.curve(i, l[(k + 1) % l.length]) }; }); }); };
    // solids from all the areas that are material: an outline, without the outlines inside it. Areas next to each other become one solid
    K.extrude = function (A, to, D, mat, fill) { // to: [x, y] -> [x, y, z], a mapping that does not mirror seen from D
        var m = K.mesh(), at = {}, on = A.cells.filter(fill || function (c) { return c.depth % 2 === 1; }), side = new Map(), cm = {}, v = function (i, k) { var q = i + (k ? 't' : 'b'); if (at[q] === undefined) { var p = to(A.pts[i]); at[q] = m.v.push(k ? V.add(p, D) : p) - 1; } return at[q]; }, cur = function (c, k) { if (!c) return {}; var q = c + k; return { c: cm[q] = cm[q] || m.n++ }; };
        on.forEach(function (c) { [c.o].concat(c.h).forEach(function (l) { l.forEach(function (a, i) { var b = l[(i + 1) % l.length], k = ekey(a, b), s = side.get(k); if (s) s.n++; else side.set(k, { n: 1, a: a, b: b, c: A.curve(a, b) }); }); }); [0, 1].forEach(function (k) { var f = { i: m.n++, o: c.o.map(function (i) { return v(i, k); }) }; if (c.h.length) f.h = c.h.map(function (l) { return l.map(function (i) { return v(i, k); }); }); if (mat) f.m = mat; if (!k) K.flip(f); m.f.push(f); }); });
        var rim = {}; side.forEach(function (s) { [0, 1].forEach(function (k) { m.e.push(Object.assign({ i: m.n++, a: v(s.a, k), b: v(s.b, k) }, cur(s.c, k ? 't' : 'b'))); }); if (s.n > 1) return; var f = { i: m.n++, o: [v(s.a, 0), v(s.b, 0), v(s.b, 1), v(s.a, 1)] }; if (mat) f.m = mat; m.f.push(f); (rim[s.a] = rim[s.a] || []).push(s); (rim[s.b] = rim[s.b] || []).push(s); });
        var gentle = function (s, q, i) { var w = function (e, out) { var o = e.a === i ? e.b : e.a, d = [A.pts[o][0] - A.pts[i][0], A.pts[o][1] - A.pts[i][1]], n = Math.hypot(d[0], d[1]); return [d[0] / n * out, d[1] / n * out]; }, a = w(s, -1), b = w(q, 1); return a[0] * b[0] + a[1] * b[1] > 0.9; }; // two curves that run on into each other
        Object.keys(rim).forEach(function (i) { var l = rim[i]; m.e.push(Object.assign({ i: m.n++, a: v(i, 0), b: v(i, 1) }, l.length === 2 && l[0].c && l[1].c && (l[0].c === l[1].c || gentle(l[0], l[1], +i)) ? { s: 1 } : {})); }); new Op(m).done(); return m;
    };

    // ---------- what is drawn and hit ----------
    K.bake = function (m, x) { // in world places. tri: 9 numbers a triangle, nor: shading normals, tf: which face, seg: 6 numbers an edge, se: which edge
        x = x || X.I(); var P = m.v.map(function (p) { return X.on(x, p); }), flip = X.det(x) < 0, N = m.f.length, fn = [], tri = [], nor = [], tf = [], us = new Map(), at = {}, soft = new Map();
        m.f.forEach(function (f, k) { var n = V.norm(newell(f.o.map(function (i) { return P[i]; }))); fn.push(flip ? V.mul(n, -1) : n); });
        m.e.forEach(function (e) { if (e.s) soft.set(ekey(e.a, e.b), 1); });
        if (soft.size) m.f.forEach(function (f, k) { loops(f).forEach(function (l) { l.forEach(function (a, i) { var b = l[(i + 1) % l.length], q = ekey(a, b); if (!soft.has(q)) return; var u = us.get(q); if (!u) us.set(q, u = { a: a, b: b, f: [] }); u.f.push(k); }); }); });
        us.forEach(function (u) { if (u.f.length !== 2) return; [u.a, u.b].forEach(function (i) { (at[i] = at[i] || []).push(u.f); }); });
        var smooth = function (k, i) { var l = at[i]; if (!l) return fn[k]; var set = [k], grew = true; while (grew) { grew = false; l.forEach(function (p) { var a = set.indexOf(p[0]) >= 0, b = set.indexOf(p[1]) >= 0; if (a !== b) { set.push(a ? p[1] : p[0]); grew = true; } }); } if (set.length < 2) return fn[k]; var s = [0, 0, 0]; set.forEach(function (j) { var w = V.dot(fn[j], fn[k]) < 0 && V.dot(fn[j], fn[k]) < -0.5 ? -1 : 1; s = V.mad(s, fn[j], w); }); s = V.norm(s); return V.len(s) ? s : fn[k]; };
        m.f.forEach(function (f, k) {
            if (f.hide) return; var pl = planeOf(fn[k], P[f.o[0]]), ls = loops(f), all = [].concat.apply([], ls), t = cut(ls.map(function (l) { return l.map(function (i) { return flat(pl, P[i]); }); }));
            for (var i = 0; i < t.length; i += 3) { var a = all[t[i]], b = all[t[i + 1]], c = all[t[i + 2]], w = V.dot(V.cross(V.sub(P[b], P[a]), V.sub(P[c], P[a])), fn[k]); if (w < 0) { var z = b; b = c; c = z; } [a, b, c].forEach(function (j) { var p = P[j], q = smooth(k, j); tri.push(p[0], p[1], p[2]); nor.push(q[0], q[1], q[2]); }); tf.push(k); }
        });
        var seg = [], se = []; m.e.forEach(function (e, k) { if (e.s || e.hide) return; var a = P[e.a], b = P[e.b]; seg.push(a[0], a[1], a[2], b[0], b[1], b[2]); se.push(k); });
        var lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300]; P.forEach(function (p) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } }); return { P: P, fn: fn, tri: tri, nor: nor, tf: tf, seg: seg, se: se, lo: lo, hi: hi };
    };
    K.circle = function (c, n, r, k, start) { // k points around c, the first toward start
        var b = K.basis(n), u = start ? V.norm(V.mad(start, n, -V.dot(start, n))) : b.u; if (!V.len(u)) u = b.u; var w = V.cross(n, u), out = []; for (var i = 0; i < k; i++) { var a = i * TAU / k; out.push(V.mad(V.mad(c, u, r * Math.cos(a)), w, r * Math.sin(a))); } return out;
    };
})(typeof window !== 'undefined' ? window : globalThis);
