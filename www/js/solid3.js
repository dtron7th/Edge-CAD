/* Xuan CAD 3D: more of the modelling engine (mesh3.js), with no drawing in it.
     K.bool     union, subtract and intersect: every face is cut where it meets the other body, and each piece is kept or dropped
     K.fillet   rounds or chamfers edges: the two faces draw back from the edge and a strip fills the gap
     K.fill     a face on chosen edges, like F in Blender
     K.sheet    a surface from rows of points. Loft, revolve, network, blend and patch make those rows
   Meshes are plain data as in mesh3.js. Lengths are mm. */
(function (root) {
    'use strict';
    var K = root.M3, V = K.V, EPS = K.EPS, TAU = Math.PI * 2, loops = K.loops, flat = K.flat, key = function (a, b) { return a < b ? a + '_' + b : b + '_' + a; };

    // ================= boolean =================
    function faces(m, x) { // what bool() needs of each face
        var at = {}; m.e.forEach(function (e, i) { at[key(e.a, e.b)] = i; });
        return m.f.map(function (f, k) {
            var pl = K.facePlane(m, f), L3 = loops(f).map(function (l) { return l.map(function (i) { return m.v[i]; }); }), lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300]; L3[0].forEach(function (p) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } });
            return { f: f, k: k, x: x, pl: pl, ids: loops(f), L3: L3, L2: L3.map(function (l) { return l.map(function (p) { return flat(pl, p); }); }), lo: lo, hi: hi, cut: [], e: loops(f).map(function (l) { return l.map(function (a, i) { var q = at[key(a, l[(i + 1) % l.length])]; return q === undefined ? -1 : q; }); }) };
        });
    }
    var TOL = EPS * 1.5, segD = function (p, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); };
    var onRim = function (p, L2) { return L2.some(function (l) { for (var i = 0; i < l.length; i++) if (segD(p, l[i], l[(i + 1) % l.length]) <= TOL) return true; return false; }); }, within = function (p, L2) { return K.inLoops(p, L2) || onRim(p, L2); };
    function meet(a, b) { // the lines along which two faces cross
        for (var i = 0; i < 3; i++) if (a.lo[i] > b.hi[i] + TOL || b.lo[i] > a.hi[i] + TOL) return;
        var c = V.cross(a.pl.n, b.pl.n), l = V.len(c);
        if (l < 1e-6) { // in the same plane: each gets the outline of the other
            if (Math.abs(V.dot(a.pl.n, b.L3[0][0]) - a.pl.d) > TOL) return; [[a, b], [b, a]].forEach(function (q) { q[1].L3.forEach(function (r) { r.forEach(function (p, i) { q[0].cut.push([p, r[(i + 1) % r.length]]); }); }); (q[0].co = q[0].co || []).push(q[1]); }); return;
        }
        var d = V.mul(c, 1 / l), ts = [], scan = function (f, g) { // where the outline of f goes through the plane of g
            var pos = false, neg = false, ds = f.L3.map(function (r) { return r.map(function (p) { var z = V.dot(g.pl.n, p) - g.pl.d; if (Math.abs(z) <= TOL) return 0; if (z > 0) pos = true; else neg = true; return z; }); }), out = [];
            f.L3.forEach(function (r, k) { r.forEach(function (p, i) { var z = ds[k][i], j = (i + 1) % r.length, w = ds[k][j]; if (z === 0) out.push(p); else if (z * w < 0) { var q = r[j], sw = p[0] - q[0] || p[1] - q[1] || p[2] - q[2]; out.push(sw > 0 ? V.lerp(q, p, w / (w - z)) : V.lerp(p, q, z / (z - w))); } }); }); return out.length || (pos && neg) ? out : null; // from the same end each time: the face next to it gets the same place
        }, pa = scan(a, b), pb = pa && pa.length ? scan(b, a) : null; if (!pa || !pa.length || !pb || !pb.length) return;
        pa.concat(pb).forEach(function (p) { ts.push([V.dot(d, p), p]); }); ts.sort(function (p, q) { return p[0] - q[0]; });
        for (var t = 1, last = ts[0]; t < ts.length; t++) { var q = ts[t]; if (q[0] - last[0] <= EPS) continue; var m = V.lerp(last[1], q[1], 0.5); if (within(flat(a.pl, m), a.L2) && within(flat(b.pl, m), b.L2)) { a.cut.push([last[1], q[1]]); b.cut.push([last[1], q[1]]); } last = q; }
    }
    function inside(m) { // is a place inside a closed mesh: how far its faces wrap around the place
        var b = K.bake(m), v = b.tri; return function (p) {
            for (var i = 0; i < 3; i++) if (p[i] < b.lo[i] || p[i] > b.hi[i]) return false; var s = 0;
            for (var k = 0; k < v.length; k += 9) { var ax = v[k] - p[0], ay = v[k + 1] - p[1], az = v[k + 2] - p[2], bx = v[k + 3] - p[0], by = v[k + 4] - p[1], bz = v[k + 5] - p[2], cx = v[k + 6] - p[0], cy = v[k + 7] - p[1], cz = v[k + 8] - p[2], la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz), lc = Math.sqrt(cx * cx + cy * cy + cz * cz); s += Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb); }
            return Math.abs(s) > Math.PI; // the sum is twice pi inside, zero outside
        };
    }
    // kind: 'union', 'subtract' (B out of A) or 'intersect'. A may be an open surface for the last two: it is trimmed. Gives a new mesh, or null
    K.bool = function (A, B, kind) {
        var closed = K.solid(A), r = bool(A, B, kind); if (r && closed && r.f.length && !K.solid(r)) { var B2 = K.change(K.copy(B), K.X.move([0.0043, 0.0031, 0.0037])); r = bool(A, B2, kind); if (r && r.f.length && !K.solid(r)) return null; } return r;
    };
    function bool(A, B, kind) {
        var fa = faces(A, 0), fb = faces(B, 1), open = !K.solid(A), M = [A, B]; fa.forEach(function (a) { fb.forEach(function (b) { meet(a, b); }); });
        var inA = open ? null : inside(A), inB = inside(B), out = [], edge = new Map(), touched = false, V3 = [], use = {};
        var vert = function (p, id) { if (id && use[id] !== undefined) return use[id]; var i = V3.push(p.slice()) - 1; if (id) use[id] = i; return i; }, mark = function (a, b, tag) { var k = key(a, b); if (!edge.has(k)) edge.set(k, tag); };
        // keep a piece? gives 0, 1 or -1 (turned around)
        var rule = function (f, p) {
            if (f.co) { var q = f.co.filter(function (g) { return K.inLoops(flat(g.pl, p), g.L2); })[0]; if (q) { touched = true; var same = V.dot(q.pl.n, f.pl.n) > 0; if (f.x) return 0; return kind === 'subtract' ? (same ? 0 : 1) : same ? 1 : 0; } }
            if (!f.x) { var i = inB(p); return (kind === 'intersect') === i ? 1 : 0; } if (open) return 0; var j = inA(p); return kind === 'union' ? (j ? 0 : 1) : j ? (kind === 'subtract' ? -1 : 1) : 0;
        };
        var put = function (f, ls, way) { var g = { o: null }; ls = ls.map(function (l) { return way < 0 ? l.slice().reverse() : l; }); g.o = ls[0]; if (ls.length > 1) g.h = ls.slice(1); if (f.f.m) g.m = f.f.m; out.push(g); };
        [fa, fb].forEach(function (F, x) {
            var m = M[x], by = new Map(), seen = new Set(), P3 = function (f, q) { var l = flat(f.pl, [0, 0, 0]), b = f.pl; return V.add(V.add(V.mul(b.u, q[0]), V.mul(b.v, q[1])), V.mul(b.n, b.d)); };
            F.forEach(function (f) { if (f.cut.length) return; f.e.forEach(function (l) { l.forEach(function (e) { var a = by.get(e); if (a) a.push(f); else by.set(e, [f]); }); }); });
            F.forEach(function (f) { // faces that are not cut, as far as they hang together, all stay or all go
                if (f.cut.length || seen.has(f)) return; var part = [f], q = [f], way = rule(f, P3(f, K.samples(f.L2)[0] || f.L2[0][0])); seen.add(f); while (q.length) q.pop().e.forEach(function (l) { l.forEach(function (e) { (by.get(e) || []).forEach(function (g) { if (!seen.has(g)) { seen.add(g); part.push(g); q.push(g); } }); }); });
                if (way) part.forEach(function (g) { put(g, g.ids.map(function (l, k) { var ids = l.map(function (i) { return vert(m.v[i], x + ':' + i); }); ids.forEach(function (a, i) { mark(a, ids[(i + 1) % ids.length], x + ':' + g.e[k][i]); }); return ids; }), way); });
            });
            F.forEach(function (f) {
                if (!f.cut.length) return; var s = [], orig = new Map(); f.L2.forEach(function (l, k) { l.forEach(function (p, i) { s.push({ a: p, b: l[(i + 1) % l.length], c: x + ':' + f.e[k][i] }); orig.set(p[0] + ',' + p[1], f.L3[k][i]); }); });
                f.cut.forEach(function (c) { var a = flat(f.pl, c[0]), b = flat(f.pl, c[1]); s.push({ a: a, b: b, c: 'n' }); [[a, c[0]], [b, c[1]]].forEach(function (q) { var id = q[0][0] + ',' + q[0][1]; if (!orig.has(id)) orig.set(id, q[1]); }); });
                var ar = K.areas(s, EPS), ids = {}, id = function (i) { if (ids[i] === undefined) { var p = ar.pts[i]; ids[i] = vert(orig.get(p[0] + ',' + p[1]) || P3(f, p)); } return ids[i]; };
                ar.cells.forEach(function (c) { var ls = [c.o].concat(c.h), sm = K.samples(ls.map(function (l) { return l.map(function (i) { return ar.pts[i]; }); }))[0]; if (!sm || c.A < 1e-7 || !K.inLoops(sm, f.L2)) return; var way = rule(f, P3(f, sm)); if (!way) return; put(f, ls.map(function (l) { l.forEach(function (i, k) { var j = l[(k + 1) % l.length]; mark(id(i), id(j), ar.curve(i, j)); }); return l.map(id); }), way); });
            });
        });
        // one mesh of what stays
        var m = K.mesh(), cm = {}; m.v = V3; out.forEach(function (f) { f.i = m.n++; m.f.push(f); }); var need = new Set(); out.forEach(function (f) { loops(f).forEach(function (l) { l.forEach(function (a, i) { need.add(key(a, l[(i + 1) % l.length])); }); }); });
        edge.forEach(function (tag, k) { if (!need.has(k)) return; var ab = k.split('_'), e = { i: m.n++, a: +ab[0], b: +ab[1] }; if (tag === 'n') e.nw = 1; else if (tag) { var t = String(tag).split(':'), o = M[+t[0]].e[+t[1]]; if (o) { if (o.s) e.s = 1; if (o.hide) e.hide = 1; if (o.c) e.c = cm[t[0] + o.c] = cm[t[0] + o.c] || m.n++; } } m.e.push(e); });
        K.weld(m); stitch(m); curves(m); var fresh = new Set(); m.e.forEach(function (e) { delete e.nw; if (touched && !e.s) fresh.add(e.i); }); var op = new K.Op(m); if (touched) op.tidy(fresh); op.straighten(); op.done(); return m;
    }
    function stitch(m) { // a corner that touches the middle of an edge splits it
        var n = {}, op = new K.Op(m), us = op.users(), odd = m.e.filter(function (e) { return (us.get(key(e.a, e.b)) || []).length % 2; }); if (!odd.length) return; var vs = {}; odd.forEach(function (e) { vs[e.a] = vs[e.b] = 1; });
        Object.keys(vs).forEach(function (i) { i = +i; var p = m.v[i]; m.e.slice().forEach(function (e) { if (e.a === i || e.b === i) return; var a = m.v[e.a], b = m.v[e.b]; for (var k = 0; k < 3; k++) if (p[k] < Math.min(a[k], b[k]) - TOL || p[k] > Math.max(a[k], b[k]) + TOL) return; var d = V.sub(b, a), t = V.dot(V.sub(p, a), d) / V.dot(d, d); if (t > 0 && t < 1 && V.dist(p, V.mad(a, d, t)) <= TOL * 1.5) op.split(e, i); }); }); op.done();
    }
    function curves(m) { // new edges that run smoothly on into each other are one curve
        var by = {}; m.e.forEach(function (e) { if (e.nw) { (by[e.a] = by[e.a] || []).push(e); (by[e.b] = by[e.b] || []).push(e); } }); var up = new Map(), find = function (e) { while (up.get(e) && up.get(e) !== e) e = up.get(e); return e; }, size = new Map();
        Object.keys(by).forEach(function (k) { var l = by[k], i = +k; if (l.length !== 2) return; var d = l.map(function (e) { return V.norm(V.sub(m.v[e.a === i ? e.b : e.a], m.v[i])); }); if (V.dot(d[0], d[1]) < -0.9) { var a = find(l[0]), b = find(l[1]); if (a !== b) up.set(a, b); } });
        m.e.forEach(function (e) { if (e.nw) { var r = find(e); size.set(r, (size.get(r) || 0) + 1); } }); m.e.forEach(function (e) { if (e.nw) { var r = find(e); if (size.get(r) > 4) e.c = r.cc = r.cc || m.n++; } }); m.e.forEach(function (e) { delete e.cc; });
    }

    // ================= fillet and chamfer =================
    // ids: edges. Gives { m } or { err: why not }
    K.fillet = function (m, ids, r, cham) {
        var op = new K.Op(m), us = op.users(), sel = new Map(), P = function (i) { return m.v[i]; }, N = cham ? 1 : ids.size > 60 ? 12 : 18, closed = K.solid(m), err = null, fail = function (s) { err = err || s; }, BIG = 'That size is too big for this edge';
        m.e.forEach(function (e) { if (ids.has(e.i)) sel.set(key(e.a, e.b), { e: e, f: us.get(key(e.a, e.b)) || [] }); }); if (!sel.size) return { err: 'Pick an edge first' };
        var nor = new Map(), nrm = function (f) { var n = nor.get(f); if (!n) nor.set(f, n = K.normal(m, f)); return n; };
        sel.forEach(function (s) { // how far each face draws back
            if (s.f.length !== 2) { fail('That edge needs a face on both sides'); return; } s.t = V.norm(V.sub(P(s.e.b), P(s.e.a))); s.u = s.f.map(function (f) { var way = 1; loops(f).forEach(function (l) { l.forEach(function (a, i) { if (a === s.e.b && l[(i + 1) % l.length] === s.e.a) way = -1; }); }); return V.cross(nrm(f), V.mul(s.t, way)); });
            var c = Math.max(-1, Math.min(1, V.dot(s.u[0], s.u[1]))), th = Math.acos(c); if (th > Math.PI - 0.02) { fail('The faces there already run on smoothly'); return; } if (th < 0.02) { fail('That corner is too sharp'); return; }
            s.d = cham ? r : r / Math.tan(th / 2); var h = V.norm(V.add(s.u[0], s.u[1])); s.c = V.mul(h, r / Math.sin(th / 2)); s.o = []; var a = V.sub(V.mul(s.u[0], s.d), s.c), b = V.sub(V.mul(s.u[1], s.d), s.c), w = Math.PI - th; // the strip across, seen from the edge
            for (var j = 0; j <= N; j++) s.o.push(cham ? V.mul(s.u[j], s.d) : V.add(s.c, V.mul(V.add(V.mul(a, Math.sin(w * (1 - j / N))), V.mul(b, Math.sin(w * j / N))), 1 / Math.sin(w))));
        }); if (err) return { err: err };
        var at = {}; m.e.forEach(function (e) { [e.a, e.b].forEach(function (v) { (at[v] = at[v] || []).push(e); }); }); var hit = {}; sel.forEach(function (s, k) { [s.e.a, s.e.b].forEach(function (v) { (hit[v] = hit[v] || []).push(s); }); });
        Object.keys(hit).forEach(function (v) { if (at[v].length > 3) fail('Too many edges meet at the end of that edge. Pick the edges around it too, or a smaller part'); }); if (err) return { err: err };
        // where the corner of a face goes: both lines beside it moved in
        var corner = function (f, l, i) {
            var n = l.length, a = l[(i + n - 1) % n], v = l[i], b = l[(i + 1) % n], sp = sel.get(key(a, v)), sn = sel.get(key(v, b)); if (!sp && !sn) return null; var nn = nrm(f), up = V.cross(nn, V.norm(V.sub(P(v), P(a)))), un = V.cross(nn, V.norm(V.sub(P(b), P(v)))), dp = sp ? sp.d : 0, dn = sn ? sn.d : 0, c = V.dot(up, un), k = 1 - c * c;
            if (k < 1e-7) return V.mad(P(v), V.norm(V.add(up, un)), (dp + dn) / 2); return V.add(P(v), V.add(V.mul(up, (dp - c * dn) / k), V.mul(un, (dn - c * dp) / k)));
        }, pt = new Map(); // face, vertex -> place
        m.f.forEach(function (f) { loops(f).forEach(function (l) { l.forEach(function (v, i) { if (!hit[v]) return; var p = corner(f, l, i); if (p) pt.set(f.i + ':' + v, p); }); }); });
        // the strip at each end of each edge, from its first face to its second
        var ends = new Map(), slice = function (s, v) { // along the edge up to the plane through the corner and both places
            var p = pt.get(s.f[0].i + ':' + v), q = pt.get(s.f[1].i + ':' + v), three = hit[v].length === 3, n = three ? s.t : V.cross(V.sub(p, P(v)), V.sub(q, P(v))), L = V.len(n); if (L < 1e-12) { fail(BIG); return [p, q]; } n = V.mul(n, 1 / L); var k = V.dot(s.t, n); if (Math.abs(k) < 1e-3) { fail('That edge cannot be rounded there'); return [p, q]; }
            var o = s.o.map(function (x) { var w = V.add(P(v), x); return V.mad(w, s.t, V.dot(V.sub(p, w), n) / k); }); o[0] = p; o[N] = q; return o;
        };
        sel.forEach(function (s) { [s.e.a, s.e.b].forEach(function (v) { ends.set(key(s.e.a, s.e.b) + ':' + v, slice(s, v)); }); }); if (err) return { err: err };
        var out = K.mesh(), E = [], put = function (pts, o) { var b = out.v.length; pts.forEach(function (p) { out.v.push(p.slice()); }); var ids2 = pts.map(function (p, i) { return b + i; }); return ids2; }, edge = function (a, b, o) { E.push([a, b, o || {}]); }, cm = {}, cid = function (k) { return cm[k] = cm[k] || m.n++; };
        var quad = function (l, mat) { var f = { i: m.n++, o: l }; if (mat) f.m = mat; out.f.push(f); }, lay = function (pts, mat) { // a piece that may not be flat
            pts = pts.filter(function (p, i) { return V.dist(p, pts[(i + 1) % pts.length]) > EPS; }); if (pts.length < 3) return; var n = V.norm(K.newell(pts)), bad = pts.length > 3 && pts.some(function (p) { return Math.abs(V.dot(n, V.sub(p, pts[0]))) > EPS; }); if (!bad) { quad(put(pts), mat); return; } var b = put(pts); quad([b[0], b[1], b[2]], mat); quad([b[0], b[2], b[3]], mat); edge(pts[0], pts[2], { s: 1 });
        };
        var flow = {}; Object.keys(hit).forEach(function (v) { var l = hit[v]; if (l.length !== 2) return; var d = l.map(function (s) { return s.e.a === +v ? s.t : V.mul(s.t, -1); }); flow[v] = V.dot(d[0], d[1]) < -0.9; var p = ends.get(key(l[0].e.a, l[0].e.b) + ':' + v), q = ends.get(key(l[1].e.a, l[1].e.b) + ':' + v); if (V.dist(p[0], q[0]) > EPS && V.dist(p[0], q[N]) > EPS) { fail('Those edges do not meet at the same angle. Round them one at a time'); return; } var turn = V.dist(p[0], q[0]) > EPS; for (var j = 1; j < N; j++) { var z = turn ? N - j : j, c = V.lerp(p[j], q[z], 0.5); p[j] = c; q[z] = c; } if (V.dist(p[N], q[turn ? 0 : N]) > EPS * 20) fail('Those edges do not meet at the same angle. Round them one at a time'); }); if (err) return { err: err };
        m.f.forEach(function (f) {
            var nl = loops(f).map(function (l) {
                var n = l.length, res = [], last = []; l.forEach(function (v, i) {
                    var p = pt.get(f.i + ':' + v), a = l[(i + n - 1) % n], s = hit[v]; if (p) { res.push({ p: p, i: i }); return; } if (!s) { res.push({ p: P(v), i: i }); return; }
                    var x = s[0], arc = ends.get(key(x.e.a, x.e.b) + ':' + v), from = P(a), d = V.norm(V.sub(P(v), from)), off = function (w) { var z = V.sub(w, P(v)); return V.len(V.mad(z, d, -V.dot(z, d))); }, seq = off(arc[0]) <= off(arc[N]) ? arc : arc.slice().reverse(); // the end of the strip
                    seq.forEach(function (w, j) { res.push({ p: w, i: i, arc: j < N }); });
                });
                res.forEach(function (x, k) { var y = res[(k + 1) % res.length]; if (x.arc) { edge(x.p, y.p, cham ? {} : { c: cid('x' + l[x.i]) }); return; } var a = l[x.i], b = l[(x.i + 1) % n], e = op.em.get(key(a, b)), s = sel.get(key(a, b)), d = V.sub(P(b), P(a)), w = V.sub(y.p, x.p); if (V.dot(d, w) < -EPS * V.len(d)) fail(BIG); edge(x.p, y.p, s ? (e.c ? { c: cid('t' + e.c + ':' + s.f.indexOf(f)) } : {}) : e); }); return res.map(function (x) { return x.p; });
            }), g = { i: f.i }; var pl = { n: nrm(f) }, ar = nl.map(function (l) { return V.dot(K.newell(l), pl.n); }); if (ar[0] <= EPS * EPS || ar.slice(1).some(function (x) { return x > 0; })) { if (V.len(K.newell(nl[0])) > EPS * EPS || nl.length > 1) fail(BIG); return; }
            if (nl.length > 1) { var B = K.planeOf(pl.n, nl[0][0]), F = nl.map(function (l) { return l.map(function (p) { return flat(B, p); }); }); for (var k = 1; k < F.length; k++) if (!F[k].every(function (p) { return K.inLoops(p, [F[0]]) && !F.some(function (q, j) { return j && j !== k && K.inLoops(p, [q]); }); })) { fail(BIG); return; } }
            g.o = put(nl[0]); if (nl.length > 1) g.h = nl.slice(1).map(function (l) { return put(l); }); if (f.m) g.m = f.m; if (f.hide) g.hide = 1; out.f.push(g);
        }); if (err) return { err: err };
        sel.forEach(function (s, k) {
            var A = ends.get(k + ':' + s.e.a), B = ends.get(k + ':' + s.e.b), mat = s.f[0].m === s.f[1].m ? s.f[0].m : null; for (var j = 0; j < N; j++) { if (V.dot(V.sub(B[j], A[j]), s.t) < -EPS) { fail(BIG); return; } lay([A[j], B[j], B[j + 1], A[j + 1]], mat); if (j) edge(A[j], B[j], { s: 1 }); } edge(A[N], B[N], {}); edge(A[0], B[0], {});
            [[s.e.a, A], [s.e.b, B]].forEach(function (q) { var soft = flow[q[0]] || (hit[q[0]].length === 3 && !cham); for (var j = 0; j < N; j++) edge(q[1][j], q[1][j + 1], soft ? { s: 1 } : {}); });
        }); if (err) return { err: err };
        Object.keys(hit).forEach(function (v) { // three rounded edges meet: a piece of a ball between them
            var l = hit[v]; if (l.length !== 3) return; var arcs = l.map(function (s) { return ends.get(key(s.e.a, s.e.b) + ':' + v); }), X = arcs[0][0], Y = arcs[0][N], find = function (p, no) { for (var i = 0; i < 3; i++) { if (i === no) continue; if (V.dist(arcs[i][0], p) < EPS * 4) return { i: i, a: arcs[i] }; if (V.dist(arcs[i][N], p) < EPS * 4) return { i: i, a: arcs[i].slice().reverse() }; } return null; };
            var xz = find(X, 0), yz = find(Y, 0); if (!xz || !yz || V.dist(xz.a[N], yz.a[N]) > EPS * 20) { fail('Those edges do not meet at the same angle. Round them one at a time'); return; } if (cham) { quad(put([X, Y, xz.a[1]])); return; } var s0 = l[0], C = V.add(V.add(P(+v), s0.c), V.mul(s0.t, V.dot(V.sub(X, P(+v)), s0.t))), R = V.dist(C, X);
            var row = function (i) { if (i === N) return yz.a.slice().reverse().reverse() && arcs[0].map(function (p, j) { return p; }); return null; }, rows = []; // rows from the corner Z to the arc XY
            for (var i = 0; i <= N; i++) { var a = xz.a[N - i], b = yz.a[N - i], rw = []; for (var j = 0; j <= i; j++) { if (i === N) rw.push(arcs[0][j]); else if (!j) rw.push(a); else if (j === i) rw.push(b); else rw.push(V.mad(C, V.norm(V.sub(V.lerp(a, b, j / i), C)), R)); } rows.push(rw); }
            for (i = 0; i < N; i++) for (j = 0; j <= i; j++) { quad(put([rows[i][j], rows[i + 1][j], rows[i + 1][j + 1]])); edge(rows[i + 1][j], rows[i + 1][j + 1], { s: 1 }); edge(rows[i][j], rows[i + 1][j], { s: 1 }); edge(rows[i][j], rows[i + 1][j + 1], { s: 1 }); if (j < i) quad(put([rows[i][j], rows[i + 1][j + 1], rows[i][j + 1]])); }
        }); if (err) return { err: err };
        m.e.forEach(function (e) { if (!sel.has(key(e.a, e.b)) && !(us.get(key(e.a, e.b)) || []).length) edge(P(e.a), P(e.b), e); }); // lines without a face
        out.n = m.n; E.forEach(function (x) { var i = put([x[0], x[1]]), e = { i: x[2].i || out.n++, a: i[0], b: i[1] }; if (x[2].s) e.s = 1; if (x[2].c) e.c = x[2].c; if (x[2].hide) e.hide = 1; out.e.push(e); }); var seen = new Set(); out.e.forEach(function (e) { if (seen.has(e.i)) e.i = out.n++; seen.add(e.i); });
        K.weld(out); new K.Op(out).orient(); if (closed && !K.solid(out)) return { err: BIG }; return { m: out };
    };

    // ================= fill: a face on chosen edges =================
    // the triangles over a rim that is not flat, with the least area. P: its places in order. Gives [[i, j, k]]
    function span(P) {
        var n = P.length, c = [], at = [], i, j, k, out = [], todo = [[0, n - 1]];
        for (i = 0; i < n; i++) { c.push(new Float64Array(n)); at.push(new Int32Array(n)); }
        var cost = function (a, b, d) { var x = V.sub(b, a), y = V.sub(d, a), z = V.sub(d, b), A = V.len(V.cross(x, y)) / 2, r = V.dot(x, x) + V.dot(y, y) + V.dot(z, z); return A + r * 1e-3 + (A < Math.sqrt(r) * EPS ? r * 1e3 : 0); }; // a flat sliver is the last choice
        for (var w = 2; w < n; w++) for (i = 0; i + w < n; i++) { j = i + w; var best = Infinity, b = i + 1; for (k = i + 1; k < j; k++) { var q = c[i][k] + c[k][j]; if (q >= best) continue; q += cost(P[i], P[k], P[j]); if (q < best) { best = q; b = k; } } c[i][j] = best; at[i][j] = b; }
        while (todo.length) { var t = todo.pop(); if (t[1] - t[0] < 2) continue; k = at[t[0]][t[1]]; out.push([t[0], k, t[1]]); todo.push([t[0], k], [k, t[1]]); } return out;
    }
    // edges as runs: { l: vertices in order, closed }. null when they fork
    function runs(es) {
        var by = new Map(), seen = new Set(), out = [], fork = false, put = function (v, e) { var l = by.get(v); if (!l) by.set(v, l = []); l.push(e); if (l.length > 2) fork = true; }; es.forEach(function (e) { put(e.a, e); put(e.b, e); }); if (fork) return null;
        var go = function (v) { var l = [v]; for (;;) { var e = by.get(v).filter(function (x) { return !seen.has(x); })[0]; if (!e) return l; seen.add(e); v = e.a === v ? e.b : e.a; l.push(v); } };
        by.forEach(function (l, v) { if (l.length === 1 && !seen.has(l[0])) out.push({ l: go(v), closed: false }); }); es.forEach(function (e) { if (seen.has(e)) return; var l = go(e.a); l.pop(); out.push({ l: l, closed: true }); }); return out;
    }
    // ids: edges. Like F in Blender: a closed loop gets a face, a loop inside another in the same plane becomes a hole, open runs are joined
    // at their ends first. One edge (or curve) alone stands for the flat opening it is on. Gives { m, f: the new faces } or { err: why not }
    K.fill = function (src, ids) {
        var m = K.copy(src), op = new K.Op(m), us = op.users(), es = m.e.filter(function (e) { return ids.has(e.i); }), P = function (i) { return m.v[i]; }, n = function (e) { return (us.get(key(e.a, e.b)) || []).length; }, pts = function (l) { return l.map(P); }, mades = []; if (!es.length) return { err: 'Pick the edges first' };
        var there = function (l) { // is this flat loop filled already
            var pl = K.planeOf(V.norm(K.newell(pts(l))), P(l[0])), s = K.samples([pts(l).map(function (p) { return flat(pl, p); })])[0]; return !s || op.inPlane(pl).some(function (x) { return K.inLoops(s, x.ls); });
        };
        var rs = runs(es); if (!rs) { [1, 0].some(function (k) { var some = es.filter(function (e) { return n(e) === k; }); rs = some.length ? runs(some) : null; return rs; }); if (!rs) return { err: 'Those edges fork. Pick only the ones around the opening' }; } // all of a shape: its open edges
        var open = rs.filter(function (r) { return !r.closed; }), full = rs.filter(function (r) { return r.closed; }).map(function (r) { return r.l; });
        if (rs.length === 1 && open.length && es.every(function (e) { return e === es[0] || (e.c && e.c === es[0].c); })) { // one edge: go around the opening
            var k0 = n(es[0]), pool = k0 < 2 ? m.e.filter(function (e) { return !e.s && !e.hide && n(e) === k0; }) : [], by = {}; pool.forEach(function (e) { (by[e.a] = by[e.a] || []).push(e); (by[e.b] = by[e.b] || []).push(e); });
            var l = open[0].l.slice(), on = new Set(es), v = l[l.length - 1]; for (;;) { var nx = (by[v] || []).filter(function (e) { return !on.has(e); }); if (nx.length !== 1) break; on.add(nx[0]); v = nx[0].a === v ? nx[0].b : nx[0].a; if (v === l[0]) break; l.push(v); }
            if (v === l[0] && l.length > 2 && K.isFlat(pts(l)) && !there(l)) { full.push(l); open = []; } else if (open[0].l.length < 3) return { err: 'One edge is not enough there. Pick more edges around the opening' };
        }
        if (open.length) { // the end of one run goes on to the nearest end of the next
            var far = function (a, b) { return V.dist(P(a), P(b)); }, loop = open.shift().l.slice(); while (open.length) {
                var end = loop[loop.length - 1], best = Infinity, at = 0, rev = false; open.forEach(function (r, i) { [false, true].forEach(function (t) { var a = t ? r.l[r.l.length - 1] : r.l[0], z = t ? r.l[0] : r.l[r.l.length - 1], d = far(end, a) + (open.length === 1 ? far(z, loop[0]) : 0); if (d < best) { best = d; at = i; rev = t; } }); }); var g = open.splice(at, 1)[0].l; loop = loop.concat(rev ? g.slice().reverse() : g);
            } if (loop.length < 3) return { err: 'Pick at least two edges' }; full.push(loop); mades.push(loop);
        }
        var out = [], err = null, flats = []; full.forEach(function (l) {
            var q = pts(l), N = K.newell(q), L = 0; q.forEach(function (p) { L = Math.max(L, V.dist(p, q[0])); }); if (V.len(N) < L * EPS && q.every(function (p) { var d = V.norm(V.sub(q.reduce(function (a, b) { return V.dist(b, q[0]) > V.dist(a, q[0]) ? b : a; }, q[0]), q[0])); return V.len(V.cross(d, V.sub(p, q[0]))) < EPS * 3; })) { err = 'Those edges are all on one line'; return; }
            if (!K.isFlat(q)) { flats.push({ l: l }); return; } var pl = K.planeOf(V.norm(N), q[0]), F = q.map(function (p) { return flat(pl, p); });
            if (mades.indexOf(l) >= 0) { var X = function (a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }; F.forEach(function (a, i) { var b = F[(i + 1) % F.length]; if (op.em.has(key(l[i], l[(i + 1) % l.length]))) return; F.forEach(function (c, j) { var d = F[(j + 1) % F.length]; if (X(a, b, c) * X(a, b, d) < -1e-9 && X(c, d, a) * X(c, d, b) < -1e-9) err = 'The face would cross itself. Pick the edges all the way around'; }); }); }
            flats.push({ l: l, pl: pl, F: F });
        }); if (err) return { err: err };
        flats.forEach(function (x) { // which loops lie inside this one
            x.up = x.pl ? flats.filter(function (y) { return y !== x && y.pl && Math.abs(V.dot(x.pl.n, y.pl.n)) > 0.99999 && Math.abs(V.dot(y.pl.n, P(x.l[0])) - y.pl.d) < EPS * 3 && K.inLoops(flat(y.pl, P(x.l[0])), [y.F]); }) : [];
        });
        var add = function (l, h, mat) { var f = { i: m.n++, o: l.slice() }; if (h && h.length) f.h = h; if (mat) f.m = mat; m.f.push(f); out.push(f); };
        flats.forEach(function (x) {
            if (x.up.length % 2) return; var l = x.l, mats = new Set(), like = null; l.forEach(function (a, i) { (us.get(key(a, l[(i + 1) % l.length])) || []).forEach(function (f) { mats.add(f.m || ''); like = f.m; }); }); if (mats.size !== 1) like = null;
            if (x.pl) {
                var hs = flats.filter(function (y) { return y.up.length === x.up.length + 1 && y.up.indexOf(x) >= 0; }), pl = x.pl, s = K.samples([x.F].concat(hs.map(function (y) { return pts(y.l).map(function (p) { return flat(pl, p); }); })))[0]; if (!s || op.inPlane(pl).some(function (z) { return K.inLoops(s, z.ls); })) { err = 'There is already a face there'; return; }
                add(l, hs.map(function (y) { return V.dot(y.pl.n, pl.n) > 0 ? y.l.slice().reverse() : y.l.slice(); }), like);
            } else {
                var q = pts(l), N = l.length, have = new Set(m.f.map(function (f) { return f.o.slice().sort().join(); })), tri; if (N <= 260) tri = span(q).map(function (t) { return t.map(function (i) { return l[i]; }); });
                else { var c = m.v.push(q.reduce(function (a, p) { return V.mad(a, p, 1 / N); }, [0, 0, 0])) - 1; tri = l.map(function (a, i) { return [a, l[(i + 1) % N], c]; }); }
                if (tri.every(function (t) { return have.has(t.slice().sort().join()); })) { err = 'There is already a face there'; return; } var rim = new Set(l.map(function (a, i) { return key(a, l[(i + 1) % N]); }));
                tri.forEach(function (t) { add(t, null, like); t.forEach(function (a, i) { var b = t[(i + 1) % 3], k = key(a, b); if (!rim.has(k) && !op.em.has(k)) op.put(a, b, { s: 1 }); }); });
            }
            l.forEach(function (a, i) { var b = l[(i + 1) % l.length]; if (!op.em.has(key(a, b))) op.put(a, b); });
        }); if (!out.length) return { err: err || 'That does not make a face' };
        op.orient(); var ids2 = new Set(out.map(function (f) { return f.i; })), lone = out.every(function (f) { return K.loops(f).every(function (l) { return l.every(function (a, i) { return !us.has(key(a, l[(i + 1) % l.length])); }); }); }); op.done(); return { m: m, f: ids2, lone: lone };
    };

    // ================= surfaces =================
    // rows: [[places]], all as long. o: cu, cv = closed along the rows / from the last row to the first; hu, hv = { number: 1 } lines that stay sharp; mat
    K.sheet = function (rows, o) {
        o = o || {}; var m = K.mesh(), R = rows.length, N = rows[0].length, at = function (i, j) { return (i % R) * N + (j % N); }, E = function (a, b, x) { m.e.push(Object.assign({ i: m.n++, a: a, b: b }, x)); }, hu = o.hu || {}, hv = o.hv || {}, c = [m.n++, m.n++, m.n++, m.n++]; rows.forEach(function (r) { r.forEach(function (p) { m.v.push(p.slice()); }); });
        var rim = function (pts) { return pts > 5; }; for (var i = 0; i < R; i++) for (var j = 0; j < N; j++) {
            if (j < N - 1 || o.cu) { var end = !o.cv && (i === 0 || i === R - 1); E(at(i, j), at(i, j + 1), end ? (rim(N) && !(o.poly) ? { c: c[i ? 1 : 0] } : {}) : hv[i] ? {} : { s: 1 }); }
            if (i < R - 1 || o.cv) { var side = !o.cu && (j === 0 || j === N - 1); E(at(i, j), at(i + 1, j), side ? (rim(R) ? { c: c[j ? 3 : 2] } : {}) : hu[j] ? {} : { s: 1 }); }
            if ((j < N - 1 || o.cu) && (i < R - 1 || o.cv)) { var q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], p = q.map(function (k) { return m.v[k]; }), u = p.filter(function (x, k) { return V.dist(x, p[(k + 1) % 4]) > EPS; }), n = V.norm(K.newell(p)), ok = u.length < 4 || p.every(function (x) { return Math.abs(V.dot(n, V.sub(x, p[0]))) < EPS / 2; }); var f = function (l) { var g = { i: m.n++, o: l }; if (o.mat) g.m = o.mat; m.f.push(g); }; if (ok) f(q); else { f([q[0], q[1], q[2]]); f([q[0], q[2], q[3]]); E(q[0], q[2], { s: 1 }); } }
        }
        return o.raw ? m : K.seal(m);
    };
    K.seal = function (m) { K.weld(m); new K.Op(m).orient(); return m; }; // pieces that touch become one shape
    K.cap = function (m, pts, mat) { var b = m.v.length, f = { i: m.n++, o: pts.map(function (p, i) { m.v.push(p.slice()); return b + i; }) }; if (mat) f.m = mat; m.f.push(f); };
    K.isFlat = function (pts) { var n = V.norm(K.newell(pts)); if (!V.len(n)) return false; var c = pts.reduce(function (a, p) { return V.mad(a, p, 1 / pts.length); }, [0, 0, 0]); return pts.every(function (p) { return Math.abs(V.dot(n, V.sub(p, c))) < EPS * 3; }); };
    // a curve: { pts, closed }. Its sharp places, and the same number of steps for every curve
    var long = function (c) { var s = [0], n = c.pts.length; for (var i = 1; i < n + (c.closed ? 1 : 0); i++) s.push(s[i - 1] + V.dist(c.pts[i - 1], c.pts[i % n])); return s; };
    K.corners = function (c) { var n = c.pts.length, o = []; c.pts.forEach(function (p, i) { if (!c.closed && (i === 0 || i === n - 1)) return; var a = V.norm(V.sub(p, c.pts[(i + n - 1) % n])), b = V.norm(V.sub(c.pts[(i + 1) % n], p)); if (V.dot(a, b) < 0.9) o.push(i); }); return o; };
    K.steps = function (c, n, sharp) { // n steps of the same length. sharp: gets which of them are corners
        var s = long(c), L = s[s.length - 1], out = [], k = 0, N = c.closed ? n : n + 1; for (var i = 0; i < N; i++) { var t = L * i / n; while (k < s.length - 2 && s[k + 1] < t) k++; out.push(V.lerp(c.pts[k], c.pts[(k + 1) % c.pts.length], Math.max(0, Math.min(1, (t - s[k]) / (s[k + 1] - s[k] || 1))))); }
        K.corners(c).forEach(function (i) { var j = Math.round(s[i] / L * n) % N; out[j] = c.pts[i].slice(); if (sharp) sharp[j] = 1; }); return out;
    };
    var spline = function (a, b, c, d, t) { var t2 = t * t, t3 = t2 * t; return [0, 1, 2].map(function (k) { return 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3); }); }, hermite = function (a, ta, b, tb, t) { var t2 = t * t, t3 = t2 * t; return V.add(V.add(V.mul(a, 2 * t3 - 3 * t2 + 1), V.mul(ta, t3 - 2 * t2 + t)), V.add(V.mul(b, 3 * t2 - 2 * t3), V.mul(tb, t3 - t2))); };
    function align(a, b) { // turns curve b so it runs along with a. Both are lists of places
        var cost = function (l, s) { var d = 0; for (var i = 0; i < a.length; i += Math.max(1, Math.floor(a.length / 40))) d += Math.pow(V.dist(a[i], l[(i + s) % l.length]), 2); return d; }; return cost;
    }
    K.match = function (cs, n) { // curves as rows that fit to each other: { rows, hard }
        var closed = cs[0].closed, few = cs.every(function (c) { return c.pts.length === cs[0].pts.length && c.pts.length <= 12 && K.corners(c).length >= c.pts.length - (c.closed ? 0 : 2); }), hard = {}, rows = [], sh = [];
        n = n || (closed ? 120 : 60); cs.forEach(function (c, k) {
            var s = {}, l = few ? c.pts.slice() : K.steps(c, n, s); if (few) l.forEach(function (p, i) { s[i] = 1; });
            if (k) { var a = rows[k - 1], N = l.length, turn = function (d) { var t = {}; Object.keys(s).forEach(function (j) { t[((+j + d) % N + N) % N] = 1; }); return t; }, flip = function () { l.reverse(); var t = {}; Object.keys(s).forEach(function (j) { t[N - 1 - j] = 1; }); s = t; };
                if (!closed) { if (V.dist(a[0], l[0]) + V.dist(a[N - 1], l[N - 1]) > V.dist(a[0], l[N - 1]) + V.dist(a[N - 1], l[0])) flip(); }
                else { var na = V.norm(K.newell(a)), nb = V.norm(K.newell(l)), mid = function (q) { return q.reduce(function (x, p) { return V.mad(x, p, 1 / q.length); }, [0, 0, 0]); }, ma = mid(a), mb = mid(l); if (V.dot(na, nb) < -0.05) flip(); var A0 = a.map(function (p) { return V.sub(p, ma); }), L0 = l.map(function (p) { return V.sub(p, mb); }), cost = align(A0), best = 0, bc = Infinity; for (var i = 0; i < N; i++) { var q = cost(L0, i); if (q < bc - 1e-6) { bc = q; best = i; } } l = l.slice(best).concat(l.slice(0, best)); s = turn(-best); } }
            rows.push(l); sh.push(s); });
        if (sh.length) Object.keys(sh[0]).forEach(function (j) { if (sh.every(function (s) { return s[j]; })) hard[j] = 1; }); return { rows: rows, hard: hard, few: few };
    };
    K.loft = function (cs, solid, loop) { // through all curves, smooth when there are three or more
        if (cs.some(function (c) { return c.closed !== cs[0].closed; })) return null; var q = K.match(cs), r = q.rows, R = r.length, out = [], S = 12; if (R < 3) out = r; else for (var i = 0; i < R - 1; i++) for (var t = 0; t < S; t++) out.push(r[i].map(function (p, j) { return spline(i ? r[i - 1][j] : V.sub(V.mul(p, 2), r[1][j]), p, r[i + 1][j], i < R - 2 ? r[i + 2][j] : V.sub(V.mul(r[i + 1][j], 2), p), t / S); })); if (R > 2) out.push(r[R - 1]);
        var m = K.sheet(out, { cu: cs[0].closed, hu: q.hard, poly: q.few, raw: true }); if (solid && cs[0].closed && K.isFlat(r[0]) && K.isFlat(r[R - 1])) { K.cap(m, r[0]); K.cap(m, r[R - 1]); } return K.seal(m);
    };
    K.revolve = function (c, o, ax, ang, solid) { // around the line o + ax
        var full = Math.abs(ang) > TAU - 1e-6, far = 0, rows = [], sharp = {}; c.pts.forEach(function (p) { var d = V.sub(p, o); far = Math.max(far, V.len(V.mad(d, ax, -V.dot(d, ax)))); }); if (far < 0.01) return null; var n = Math.max(4, Math.ceil(K.round(far) * Math.abs(ang) / TAU)), N = full ? n : n + 1; for (var i = 0; i < N; i++) rows.push(c.pts.map(function (p) { return V.rot(p, o, ax, ang * i / n); })); K.corners(c).forEach(function (j) { sharp[j] = 1; }); if (c.closed && c.pts.length < 9) c.pts.forEach(function (p, j) { sharp[j] = 1; });
        var m = K.sheet(rows, { cu: c.closed, cv: full, hu: sharp, poly: !Object.keys(sharp).length ? false : c.pts.length < 9, raw: true }); m.e.forEach(function (e) { var a = e.a % c.pts.length, b = e.b % c.pts.length; if (a === b && !e.s && !e.c) e.c = 1e6 + a; }); m.n = Math.max(m.n, 1e6 + c.pts.length); if (solid && c.closed && !full && K.isFlat(c.pts)) { K.cap(m, rows[0]); K.cap(m, rows[N - 1]); } var ids = {}, k = 1; m.e.concat(m.f).forEach(function (x) { x.i = k++; }); m.e.forEach(function (e) { if (e.c) e.c = ids[e.c] = ids[e.c] || k++; }); m.n = k; return K.seal(m);
    };
    K.wall = function (c, D, mat) { var s = {}; K.corners(c).forEach(function (j) { s[j] = 1; }); return K.sheet([c.pts, c.pts.map(function (p) { return V.add(p, D); })], { cu: c.closed, hu: s, poly: c.pts.length < 13 && K.corners(c).length >= c.pts.length - 2, mat: mat }); };
    // a smooth bridge between two curves. ta, tb: at each place, the way the surface there runs on. bulge: how strong
    K.blend = function (a, ta, b, tb, closed, bulge) { var S = 16, rows = []; for (var i = 0; i <= S; i++) rows.push(a.map(function (p, j) { var d = V.dist(p, b[j]) * bulge * 2; return hermite(p, V.mul(ta[j], d), b[j], V.mul(tb[j], -d), i / S); })); return K.sheet(rows, { cu: closed }); };
    // fills a closed rim. out: the way the surface around it runs on, or null
    K.patch = function (pts, out, bulge) {
        var N = pts.length, S = 10, c = [0, 0, 0], n, rows = [], L = 0; if (!out && K.isFlat(pts)) { var f = K.mesh(); K.draw(f, pts.map(function (p, i) { return { a: p, b: pts[(i + 1) % N], c: 1 }; }), { plane: K.planeOf(V.norm(K.newell(pts)), pts[0]), flat: true }); return f; }
        if (N % 2) { pts = K.steps({ pts: pts, closed: true }, N + 1); N++; if (out) out = null; } pts.forEach(function (p) { c = V.mad(c, p, 1 / N); }); pts.forEach(function (p) { L += V.dist(p, c) / N; }); if (out) { var up = [0, 0, 0]; out.forEach(function (t) { up = V.mad(up, t, 1 / N); }); c = V.mad(c, up, L * bulge); } n = V.norm(K.newell(pts));
        for (var i = 0; i < S; i++) rows.push(pts.map(function (p, j) { var q = pts[(j + N / 2) % N], e = V.sub(q, p); e = V.mul(V.mad(e, n, -V.dot(e, n)), 0.5); var r = V.dist(p, c); return hermite(p, out ? V.mul(out[j], r * (0.6 + bulge)) : V.sub(c, p), c, e, i / S); })); rows.push(pts.map(function () { return c; })); return K.sheet(rows, { cu: true });
    };
    // a surface through two sets of curves that cross
    K.network = function (us, vs) {
        var near = function (a, b) { var best = { d: Infinity }; var sa = long(a), sb = long(b), La = sa[sa.length - 1], Lb = sb[sb.length - 1]; for (var i = 0; i + 1 < a.pts.length; i++) for (var j = 0; j + 1 < b.pts.length; j++) { var p = a.pts[i], d = V.sub(a.pts[i + 1], p), q = b.pts[j], e = V.sub(b.pts[j + 1], q), w = V.sub(p, q), A = V.dot(d, d), B = V.dot(d, e), C = V.dot(e, e), D = V.dot(d, w), F = V.dot(e, w), k = A * C - B * B, s = k > 1e-12 * A * C ? Math.max(0, Math.min(1, (B * F - C * D) / k)) : 0, t = Math.max(0, Math.min(1, (B * s + F) / C)); s = Math.max(0, Math.min(1, (B * t - D) / A)); var x = V.mad(p, d, s), y = V.mad(q, e, t), g = V.dist(x, y); if (g < best.d) best = { d: g, u: (sa[i] + Math.sqrt(A) * s) / La, v: (sb[j] + Math.sqrt(C) * t) / Lb, p: V.lerp(x, y, 0.5) }; } return best; };
        var X = us.map(function (u) { return vs.map(function (v) { return near(u, v); }); }), size = Math.max.apply(null, us.concat(vs).map(function (c) { var s = long(c); return s[s.length - 1]; })); if (X.some(function (r) { return r.some(function (x) { return x.d > size * 0.02 + 0.05; }); })) return { err: 'Every curve of one set has to touch every curve of the other set' };
        // the same order and direction for all
        us = us.slice(); vs = vs.slice(); var oV = vs.map(function (v, j) { return j; }).sort(function (a, b) { return X[0][a].u - X[0][b].u; }), oU = us.map(function (u, i) { return i; }).sort(function (a, b) { return X[a][0].v - X[b][0].v; }), turnU = oU.map(function (i) { return X[i][oV[0]].u > X[i][oV[oV.length - 1]].u; }), turnV = oV.map(function (j) { return X[oU[0]][j].v > X[oU[oU.length - 1]][j].v; });
        var G = oU.map(function (i, a) { return oV.map(function (j, b) { var x = X[i][j]; return { u: turnU[a] ? 1 - x.u : x.u, v: turnV[b] ? 1 - x.v : x.v, p: x.p }; }); }), cu = oU.map(function (i, a) { return turnU[a] ? us[i].pts.slice().reverse() : us[i].pts; }), cv = oV.map(function (j, b) { return turnV[b] ? vs[j].pts.slice().reverse() : vs[j].pts; }), M = cu.length, Q = cv.length;
        if (M < 2 || Q < 2) return { err: 'Pick at least two curves each way' }; var S = 12, gu = function (b) { return b / (Q - 1); }, at = function (pts, t) { var c = { pts: pts }, s = long(c), L = s[s.length - 1] * t, k = 0; while (k < s.length - 2 && s[k + 1] < L) k++; return V.lerp(pts[k], pts[k + 1], Math.max(0, Math.min(1, (L - s[k]) / (s[k + 1] - s[k] || 1)))); };
        var along = function (pts, ks, t) { var n = ks.length - 1, k = Math.min(n - 1, Math.floor(t * n + 1e-9)), f = t * n - k; return at(pts, ks[k] + (ks[k + 1] - ks[k]) * f); }, U = function (a, t) { return along(cu[a], G[a].map(function (x) { return x.u; }), t); }, W = function (b, t) { return along(cv[b], G.map(function (r) { return r[b].v; }), t); };
        var weave = function (pts, t) { var n = pts.length - 1, k = Math.min(n - 1, Math.floor(t * n + 1e-9)), f = t * n - k, p = function (i) { return i < 0 ? V.sub(V.mul(pts[0], 2), pts[1]) : i > n ? V.sub(V.mul(pts[n], 2), pts[n - 1]) : pts[i]; }; return n === 1 ? V.lerp(pts[0], pts[1], t) : spline(p(k - 1), p(k), p(k + 1), p(k + 2), f); };
        var nu = Math.max(24, (Q - 1) * S), nv = Math.max(24, (M - 1) * S), rows = [], i, j; var Ug = cu.map(function (c, a) { var r = []; for (var j = 0; j <= nu; j++) r.push(U(a, j / nu)); return r; }), Vg = cv.map(function (c, b) { var r = []; for (var i = 0; i <= nv; i++) r.push(W(b, i / nv)); return r; });
        for (i = 0; i <= nv; i++) { var r = []; for (j = 0; j <= nu; j++) { var t = i / nv, s = j / nu, a = weave(Ug.map(function (x) { return x[j]; }), t), b = weave(Vg.map(function (x) { return x[i]; }), s), c = weave(G.map(function (g) { return weave(g.map(function (x) { return x.p; }), s); }), t); r.push(V.sub(V.add(a, b), c)); } rows.push(r); } return { m: K.sheet(rows) };
    };
    // the way a surface runs on past its rim, at each place of a curve on that rim. null without a face there
    K.runOn = function (m, P, ids, closed) { // P: places, ids: vertex numbers in order
        var us = new K.Op(m).users(), n = ids.length, per = [], k; for (k = 0; k < (closed ? n : n - 1); k++) { var a = ids[k], b = ids[(k + 1) % n], fs = us.get(key(a, b)); if (!fs) { per.push(null); continue; } var f = fs[0], way = 1; loops(f).forEach(function (l) { l.forEach(function (x, i) { if (x === b && l[(i + 1) % l.length] === a) way = -1; }); }); var nn = V.norm(K.newell(f.o.map(function (i) { return P[i]; }))); per.push(V.mul(V.cross(nn, V.norm(V.sub(P[b], P[a]))), -way)); }
        if (per.every(function (x) { return !x; })) return null; return ids.map(function (i, q) { var a = closed ? per[(q + n - 1) % n] : per[q - 1], b = per[q]; a = a || b; b = b || a; if (!a) return [0, 0, 1]; var s = V.add(a, b), c = V.len(s); return c < 1e-6 ? a : V.mul(s, 2 / (c * c)); });
    };
    K.extend = function (P, ids, run, closed, d) { return K.sheet([ids.map(function (i) { return P[i]; }), ids.map(function (i, k) { return V.mad(P[i], run[k], d); })], { cu: closed, hu: (function () { var h = {}; K.corners({ pts: ids.map(function (i) { return P[i]; }), closed: closed }).forEach(function (j) { h[j] = 1; }); return h; })() }); };
    K.offset = function (m, d, thick) { // the whole surface moved along its faces. thick: a solid between both
        var out = K.copy(m), at = m.v.map(function () { return []; }); m.f.forEach(function (f) { var n = K.normal(m, f); loops(f).forEach(function (l) { l.forEach(function (i) { if (!at[i].some(function (q) { return V.dot(q, n) > 0.9999; })) at[i].push(n); }); }); });
        out.v = m.v.map(function (p, i) { // the place at distance d from all faces around it
            var l = at[i]; if (!l.length) return p.slice(); var s = [0, 0, 0]; l.forEach(function (n) { s = V.add(s, n); }); s = V.norm(s); var w = 1e-4, A = [w, 0, 0, 0, w, 0, 0, 0, w, 0, 0, 0], c = Math.min.apply(null, l.map(function (n) { return V.dot(n, s); })), g = 1 / Math.max(0.3, (c + 1) / 2), b = V.mul(s, w * g); l.forEach(function (n) { for (var r = 0; r < 3; r++) for (var k = 0; k < 3; k++) A[r * 3 + k] += n[r] * n[k]; b = V.add(b, n); }); return V.mad(p, K.X.dir(K.X.inv(A), b), d);
        }); if (!m.f.every(function (f, i) { return V.dot(K.normal(m, f), K.normal(out, out.f[i])) > 0.2; })) return null; if (!thick) return out;
        var us = new K.Op(m).users(), all = K.mesh(), base = m.v.length, cm = {}; all.v = m.v.concat(out.v).map(function (p) { return p.slice(); }); [[m, 0, 1], [out, base, 0]].forEach(function (q) { q[0].f.forEach(function (f) { var g = Object.assign({}, f, { i: all.n++, o: f.o.map(function (i) { return i + q[1]; }) }); if (f.h) g.h = f.h.map(function (l) { return l.map(function (i) { return i + q[1]; }); }); if (q[2]) K.flip(g); all.f.push(g); }); q[0].e.forEach(function (e) { var g = { i: all.n++, a: e.a + q[1], b: e.b + q[1] }; if (e.s) g.s = 1; if (e.c) g.c = cm[q[1] + '.' + e.c] = cm[q[1] + '.' + e.c] || all.n++; all.e.push(g); }); });
        var rim = {}; m.e.forEach(function (e) { if ((us.get(key(e.a, e.b)) || []).length !== 1) return; all.f.push({ i: all.n++, o: [e.a, e.b, e.b + base, e.a + base] }); [e.a, e.b].forEach(function (i) { (rim[i] = rim[i] || []).push(e); }); }); Object.keys(rim).forEach(function (i) { var l = rim[i]; all.e.push(Object.assign({ i: all.n++, a: +i, b: +i + base }, l.length === 2 && l[0].c && l[0].c === l[1].c ? { s: 1 } : {})); }); return K.seal(all);
    };
})(typeof window !== 'undefined' ? window : globalThis);
