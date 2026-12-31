// Xuan CAD modify operations: trim, extend, offset, fillet, chamfer, break, join.
// Each returns { remove: [entities], add: [entities] } or { error: 'message' }.
(function (M) {
    'use strict';
    var TAU = G.TAU;

    // ---------- parameter domains ----------
    // line: t in [0,1]; arc: t in [0, sweep]; circle: t in [0, TAU) periodic; pline: t in [0, nseg] (periodic if closed)
    function domain(e) {
        switch (e.type) {
            case 'line': return { len: 1, periodic: false };
            case 'arc': return { len: G.sweep(e.a1, e.a2), periodic: false };
            case 'circle': return { len: TAU, periodic: true };
            case 'pline': return { len: e.closed ? e.pts.length : e.pts.length - 1, periodic: !!e.closed };
        }
        return null;
    }
    function pointAt(e, t) {
        switch (e.type) {
            case 'line': return G.lerp(e.a, e.b, t);
            case 'arc': return G.polar(e.c, e.a1 + t, e.r);
            case 'circle': return G.polar(e.c, t, e.r);
            case 'pline':
                var n = e.pts.length, segs = e.closed ? n : n - 1;
                var i = Math.min(segs - 1, Math.max(0, Math.floor(t))), u = t - i;
                return segPoint(e, i, u);
        }
    }
    function segPoint(e, i, u) {
        var n = e.pts.length, p = e.pts[i], q = e.pts[(i + 1) % n], b = p.b || 0;
        if (Math.abs(b) < 1e-9) return G.lerp(p, q, u);
        var a = G.bulgeArc(p, q, b), c = { x: a.cx, y: a.cy }, sw = 4 * Math.atan(b);
        return G.polar(c, G.ang(c, p) + sw * u, a.r);
    }
    function paramOf(e, q) {
        switch (e.type) {
            case 'line': return Math.max(0, Math.min(1, G.projT(q, e.a, e.b)));
            case 'arc': return Math.min(G.sweep(e.a1, e.a2), G.normA(G.ang(e.c, q) - e.a1));
            case 'circle': return G.normA(G.ang(e.c, q));
            case 'pline':
                var n = e.pts.length, segs = e.closed ? n : n - 1, best = 0, bd = Infinity;
                for (var i = 0; i < segs; i++) {
                    var pr = E.plineSegPrim(e, i), d = G.distPrim(q, pr);
                    if (d < bd - 1e-12) {
                        bd = d;
                        var p = e.pts[i], nx = e.pts[(i + 1) % n], b = p.b || 0, u;
                        if (Math.abs(b) < 1e-9) u = Math.max(0, Math.min(1, G.projT(q, p, nx)));
                        else {
                            var a = G.bulgeArc(p, nx, b), c = { x: a.cx, y: a.cy }, sw = 4 * Math.atan(b);
                            var da = sw > 0 ? G.normA(G.ang(c, q) - G.ang(c, p)) : G.normA(G.ang(c, p) - G.ang(c, q));
                            u = Math.max(0, Math.min(1, da / Math.abs(sw)));
                        }
                        best = i + u;
                    }
                }
                return best;
        }
    }
    // piece of an entity between params t0 < t1 (t1 may wrap past len for periodic)
    function piece(e, t0, t1) {
        var base = { layer: e.layer, color: e.color, lw: e.lw, lt: e.lt };
        var mk = function (o) { return Object.assign({}, base, o); };
        switch (e.type) {
            case 'line': return mk({ type: 'line', a: G.lerp(e.a, e.b, t0), b: G.lerp(e.a, e.b, t1) });
            case 'arc': return mk({ type: 'arc', c: { x: e.c.x, y: e.c.y }, r: e.r, a1: G.normA(e.a1 + t0), a2: G.normA(e.a1 + t1) });
            case 'circle': return mk({ type: 'arc', c: { x: e.c.x, y: e.c.y }, r: e.r, a1: G.normA(t0), a2: G.normA(t1) });
            case 'pline':
                var n = e.pts.length, L = e.closed ? n : n - 1, pts = [];
                var subBulge = function (i, u0, u1) {
                    var b = e.pts[i % n].b || 0;
                    if (Math.abs(b) < 1e-9) return 0;
                    return Math.tan(4 * Math.atan(b) * (u1 - u0) / 4);
                };
                var t = t0;
                while (t < t1 - 1e-9) {
                    var i = Math.floor(t + 1e-9), u0 = t - i, next = Math.min(i + 1, t1), u1 = next - i;
                    var idx = ((i % L) + L) % L;
                    var p = segPoint(e, idx, u0);
                    pts.push({ x: p.x, y: p.y, b: subBulge(idx, u0, u1) });
                    t = next;
                }
                var endIdx = Math.floor(t1 - 1e-9), eu = t1 - endIdx, ep = segPoint(e, ((endIdx % L) + L) % L, eu);
                pts.push({ x: ep.x, y: ep.y });
                return mk({ type: 'pline', pts: pts, closed: false });
        }
    }

    function cutParams(e, others) {
        var prims = E.prims(e), ts = [];
        others.forEach(function (o) {
            if (o === e) return;
            var op = E.prims(o);
            prims.forEach(function (p) {
                op.forEach(function (q) {
                    G.intersect(p, q).forEach(function (pt) { ts.push(paramOf(e, pt)); });
                });
            });
        });
        // self intersections of a polyline (non-adjacent segments)
        if (e.type === 'pline') {
            for (var i = 0; i < prims.length; i++) for (var j = i + 2; j < prims.length; j++) {
                if (e.closed && i === 0 && j === prims.length - 1) continue;
                G.intersect(prims[i], prims[j]).forEach(function (pt) { ts.push(paramOf(e, pt)); });
            }
        }
        ts.sort(function (a, b) { return a - b; });
        var out = [];
        ts.forEach(function (t) { if (!out.length || Math.abs(t - out[out.length - 1]) > 1e-7) out.push(t); });
        return out;
    }

    M.trim = function (e, pick, others) {
        var D = domain(e);
        if (!D) return { error: 'Trim works on lines, arcs, circles and polylines' };
        var tp = paramOf(e, pick), ts = cutParams(e, others), add = [], cut = e; // cut: the part that goes
        if (!D.periodic) {
            var lo = 0, hi = D.len;
            ts.forEach(function (t) { if (t < tp - 1e-9 && t > lo) lo = t; if (t > tp + 1e-9 && t < hi) hi = t; });
            if (lo > 1e-7 * D.len) add.push(piece(e, 0, lo));
            if (hi < D.len - 1e-7 * D.len) add.push(piece(e, hi, D.len));
            if (add.length) cut = piece(e, lo, hi);
        } else {
            var inner = [];
            ts.map(function (t) { return t >= D.len - 1e-9 ? 0 : t; }).sort(function (a, b) { return a - b; })
              .forEach(function (t) { if (!inner.length || t - inner[inner.length - 1] > 1e-7) inner.push(t); });
            if (inner.length >= 2) {
                var l = null, h = null;
                inner.forEach(function (t) { if (t < tp) l = t; if (h === null && t > tp) h = t; });
                if (l === null) l = inner[inner.length - 1] - D.len;
                if (h === null) h = inner[0] + D.len;
                if ((l + D.len) - h > 1e-9) { add.push(piece(e, h, l + D.len)); cut = l < 0 ? piece(e, l + D.len, h + D.len) : piece(e, l, h); }
            }
        }
        add = add.filter(function (p) { return p && valid(p); });
        return { remove: [e], add: add, cut: cut };
    };
    function valid(p) {
        if (p.type === 'line') return G.dist(p.a, p.b) > 1e-9;
        if (p.type === 'arc') return G.sweep(p.a1, p.a2) > 1e-9 && G.sweep(p.a1, p.a2) < TAU - 1e-9;
        if (p.type === 'pline') return p.pts.length >= 2;
        return true;
    }

    M.extend = function (e, pick, others) {
        var prims = [];
        others.forEach(function (o) { if (o !== e) prims = prims.concat(E.prims(o)); });
        var best, t, i, hits;
        if (e.type === 'line' || (e.type === 'pline' && !e.closed)) {
            var a, b, atEnd;
            if (e.type === 'line') { a = e.a; b = e.b; atEnd = G.projT(pick, a, b) > 0.5; }
            else {
                var n = e.pts.length;
                atEnd = paramOf(e, pick) > (n - 1) / 2;
                var seg = atEnd ? E.plineSegPrim(e, n - 2) : E.plineSegPrim(e, 0);
                if (seg.t === 'arc') return { error: 'The end segment is an arc: explode the polyline to extend it' };
                a = seg.a; b = seg.b;
            }
            var ray = G.segPrim(a, b);
            best = null;
            prims.forEach(function (q) {
                G.intersect(ray, q, true).forEach(function (pt) {
                    t = G.projT(pt, a, b);
                    if (atEnd && t > 1 + 1e-9 && (best === null || t < best)) best = t;
                    if (!atEnd && t < -1e-9 && (best === null || t > best)) best = t;
                });
            });
            if (best === null) return { error: 'No boundary edge in that direction' };
            var np = G.lerp(a, b, best), ne = E.clone(e);
            if (e.type === 'line') { if (atEnd) ne.b = np; else ne.a = np; }
            else { var k = atEnd ? ne.pts.length - 1 : 0; ne.pts[k].x = np.x; ne.pts[k].y = np.y; }
            return { remove: [e], add: [ne] };
        }
        if (e.type === 'arc') {
            var sw = G.sweep(e.a1, e.a2), endSide = G.normA(G.ang(e.c, pick) - e.a1) > sw / 2;
            var full = G.arcPrim(e.c.x, e.c.y, e.r, 0, TAU, true);
            best = null;
            prims.forEach(function (q) {
                G.intersect(full, q).forEach(function (pt) {
                    var a2 = G.ang(e.c, pt);
                    var d = endSide ? G.normA(a2 - e.a2) : G.normA(e.a1 - a2);
                    if (d > 1e-7 && d < TAU - sw - 1e-7 && (best === null || d < best)) best = d;
                });
            });
            if (best === null) return { error: 'No boundary edge in that direction' };
            var na = E.clone(e);
            if (endSide) na.a2 = G.normA(e.a2 + best); else na.a1 = G.normA(e.a1 - best);
            return { remove: [e], add: [na] };
        }
        return { error: 'Extend works on lines, arcs and open polylines' };
    };

    M.offset = function (e, d, side) {
        var ne = E.clone(e), s;
        delete ne.id;
        switch (e.type) {
            case 'line':
                var n = G.norm({ x: -(e.b.y - e.a.y), y: e.b.x - e.a.x });
                s = G.dot(G.sub(side, e.a), n) >= 0 ? 1 : -1;
                ne.a = G.add(e.a, G.mul(n, d * s)); ne.b = G.add(e.b, G.mul(n, d * s));
                return ne;
            case 'circle': case 'arc':
                s = G.dist(e.c, side) > e.r ? 1 : -1;
                ne.r = e.r + d * s;
                return ne.r > 1e-9 ? ne : null;
            case 'ellipse':
                var inside = G.pointInPoly(side, G.ellipsePoints(e, 64));
                ne.rx = e.rx + (inside ? -d : d); ne.ry = e.ry + (inside ? -d : d);
                return ne.rx > 1e-9 && ne.ry > 1e-9 ? ne : null;
            case 'pline': case 'spline':
                var src = e.type === 'spline' ? E.explode(e)[0] : e;
                return offsetPline(src, d, side, e);
        }
        return null;
    };
    var look = function (o, src) { o.layer = src.layer; o.color = src.color; o.lw = src.lw; o.lt = src.lt; return o; };
    // which side of a polyline a point is on: 1 = left of the way it was drawn, -1 = right
    function sideOf(e, side) {
        var n = e.pts.length, segs = e.closed ? n : n - 1, bd = Infinity, far = 0, sgn = 1;
        for (var i = 0; i < segs; i++) {
            var pr = E.plineSegPrim(e, i), dd = G.distPrim(side, pr), s, off;
            if (pr.t === 'seg') { var L = G.dist(pr.a, pr.b); if (L < 1e-12) continue; off = G.cross(G.sub(pr.b, pr.a), G.sub(side, pr.a)) / L; s = off >= 0 ? 1 : -1; }
            else { off = G.dist({ x: pr.cx, y: pr.cy }, side) - pr.r; s = (off > 0 ? -1 : 1) * (pr.rev ? -1 : 1); } // left of a counterclockwise arc is its inside
            // past a corner two segments are equally near: the one that faces the point knows the side
            var tie = Math.abs(dd - bd) < 1e-7 * (1 + dd);
            if (tie ? Math.abs(off) > far : dd < bd) { bd = Math.min(bd, dd); far = Math.abs(off); sgn = s; }
        }
        return sgn;
    }
    // every segment moved sideways by d, not joined yet
    function movedSegs(e, d, sgn) {
        var pts = e.pts, n = pts.length, segs = e.closed ? n : n - 1, off = [];
        for (var i = 0; i < segs; i++) {
            var p = pts[i], q = pts[(i + 1) % n], b = p.b || 0;
            if (G.dist(p, q) < 1e-9) continue;
            if (Math.abs(b) < 1e-9) {
                var nn = G.norm({ x: -(q.y - p.y), y: q.x - p.x });
                off.push({ a: G.add(p, G.mul(nn, d * sgn)), b: G.add(q, G.mul(nn, d * sgn)), bulge: 0, i: i });
            } else {
                var ar = G.bulgeArc(p, q, b), c = { x: ar.cx, y: ar.cy };
                var toward = (b > 0 ? 1 : -1) * sgn, r2 = ar.r - toward * d; // left of travel: toward the center when travelling ccw
                off.push(r2 <= 1e-9 ? { gone: true } : { a: G.polar(c, G.ang(c, p), r2), b: G.polar(c, G.ang(c, q), r2), bulge: b, i: i });
            }
        }
        return off;
    }
    function offsetPline(e, d, side, orig) {
        var closed = !!e.closed, off = movedSegs(e, d, sideOf(e, side)), i;
        if (!off.length || off.some(function (o) { return o.gone; })) return null;
        var straight = off.every(function (o) { return !o.bulge; });
        for (;;) {
            var out = [], from = []; // from[i]: the point where segment i starts
            for (i = 0; i < off.length; i++) {
                var cur = off[i], prev = i > 0 ? off[i - 1] : closed ? off[off.length - 1] : null, v = cur.a;
                if (prev && prev !== cur) {
                    var x = !prev.bulge && !cur.bulge ? G.llPoint(prev.a, prev.b, cur.a, cur.b) : null;
                    if (x) v = x;
                    else if (G.dist(prev.b, cur.a) > 1e-6 * (1 + d)) out.push({ x: prev.b.x, y: prev.b.y, b: 0 }); // a corner with an arc: a short straight piece keeps the arc true
                }
                from.push(v); out.push({ x: v.x, y: v.y, b: cur.bulge });
            }
            var last = off[off.length - 1]; if (!closed) out.push({ x: last.b.x, y: last.b.y });
            if (!straight) break;
            // toward the inside a short side can run out: it would come back to front. Leave it out and let its neighbors meet
            var bad = -1, worst = 0;
            for (i = 0; i < off.length; i++) { var to = i + 1 < off.length ? from[i + 1] : closed ? from[0] : last.b, run = G.dot(G.sub(to, from[i]), G.norm(G.sub(off[i].b, off[i].a))); if (run < 1e-9 && (bad < 0 || run > worst)) { bad = i; worst = run; } }
            if (bad < 0) break;
            off.splice(bad, 1); if (off.length < (closed ? 3 : 1)) return null;
        }
        if (closed && G.dist(out[0], out[out.length - 1]) < 1e-9) out.pop();
        return look({ type: 'pline', pts: out, closed: closed }, orig);
    }

    // ---------- offset of lines that touch each other ----------
    var ends = function (e) { return e.type === 'line' ? [e.a, e.b] : e.type === 'arc' ? [G.polar(e.c, e.a1, e.r), G.polar(e.c, e.a2, e.r)] : e.type === 'pline' && !e.closed ? [e.pts[0], e.pts[e.pts.length - 1]] : null; };
    // the lines, arcs and polylines that hang together with e, end to end. Where three or more meet, the shape stops: nobody can tell which way it goes on
    M.chain = function (e, among, tol) {
        if (!ends(e)) return [e];
        var pool = among.filter(function (o) { return ends(o); }), out = [e], near = function (a, b) { return G.dist(a, b) <= tol; }, touch = function (o, p) { var q = ends(o); return near(q[0], p) || near(q[1], p); };
        ends(e).forEach(function (p) {
            var cur = e;
            for (;;) { var here = pool.filter(function (o) { return o !== cur && touch(o, p); }); if (here.length !== 1 || out.indexOf(here[0]) >= 0) return; cur = here[0]; out.push(cur); var q = ends(cur); p = near(q[0], p) ? q[1] : q[0]; }
        });
        return out;
    };
    // the shapes in a selection: lists of objects that touch
    M.chains = function (ents, tol) { var left = ents.slice(), out = []; while (left.length) { var c = M.chain(left[0], left, tol); out.push(c); left = left.filter(function (o) { return c.indexOf(o) < 0; }); } return out; };
    // offset a chain. whole: one joined polyline whose corners meet. Else every line on its own, all to the same side of the shape
    M.offsetChain = function (list, d, side, whole, tol) {
        var one = list.length > 1 ? M.join(list, tol) : null; if (one && one.error) one = null;
        var src = one ? one.add[0] : list[0].type === 'spline' ? (E.explode(list[0]) || [])[0] : list[0];
        if (!src) return null; if (src.type !== 'pline' || (whole && !one)) return M.offset(list[0], d, side) ? [M.offset(list[0], d, side)] : null;
        if (whole) { var r = offsetPline(src, d, side, src); return r ? [r] : null; }
        if (list[0].type === 'spline') { var sp = M.offset(list[0], d, side); return sp ? [sp] : null; }
        var res = movedSegs(src, d, sideOf(src, side)).filter(function (o) { return !o.gone; }).map(function (o) {
            var mid = segPoint(src, o.i, 0.5), best = list[0], bd = Infinity; list.forEach(function (e) { var q = E.hitDist(e, mid); if (q < bd) { bd = q; best = e; } });
            return look(o.bulge ? E.explode({ type: 'pline', pts: [{ x: o.a.x, y: o.a.y, b: o.bulge }, { x: o.b.x, y: o.b.y }] })[0] : { type: 'line', a: o.a, b: o.b }, best);
        });
        return res.length ? res : null;
    };
    // the side of a polyline under a point, as a line or arc of its own
    M.segAt = function (e, p) { var n = e.pts.length, i = Math.min((e.closed ? n : n - 1) - 1, Math.floor(paramOf(e, p))), a = e.pts[i], b = e.pts[(i + 1) % n]; return look(E.explode({ type: 'pline', pts: [{ x: a.x, y: a.y, b: a.b || 0 }, { x: b.x, y: b.y }] })[0], e); };

    // ---------- fillet / chamfer between two lines ----------
    function corner(l1, p1, l2, p2) {
        var X = G.llPoint(l1.a, l1.b, l2.a, l2.b);
        if (!X) return { error: 'The lines are parallel' };
        var d1 = G.norm(G.sub(l1.b, l1.a)), d2 = G.norm(G.sub(l2.b, l2.a));
        var u1 = G.dot(d1, G.sub(p1, X)) >= 0 ? d1 : G.mul(d1, -1);
        var u2 = G.dot(d2, G.sub(p2, X)) >= 0 ? d2 : G.mul(d2, -1);
        var far = function (l, u) { return G.dot(G.sub(l.a, X), u) > G.dot(G.sub(l.b, X), u) ? l.a : l.b; };
        return { X: X, u1: u1, u2: u2, F1: far(l1, u1), F2: far(l2, u2) };
    }
    M.fillet = function (l1, p1, l2, p2, r) {
        if (l1.type !== 'line' || l2.type !== 'line') return { error: 'Pick two lines (use the Polyline option for polylines)' };
        if (l1 === l2) return { error: 'Pick two different lines' };
        var k = corner(l1, p1, l2, p2);
        if (k.error) return k;
        var a = E.clone(l1), b = E.clone(l2);
        if (r <= 1e-12) {
            a.a = k.F1; a.b = k.X; b.a = k.F2; b.b = k.X;
            return { remove: [l1, l2], add: [a, b] };
        }
        var th = Math.acos(Math.max(-1, Math.min(1, G.dot(k.u1, k.u2))));
        if (th < 1e-6 || th > Math.PI - 1e-6) return { error: 'The lines are parallel' };
        var t = r / Math.tan(th / 2);
        if (t > G.dist(k.X, k.F1) + 1e-9 || t > G.dist(k.X, k.F2) + 1e-9) return { error: 'Radius is too large' };
        var T1 = G.add(k.X, G.mul(k.u1, t)), T2 = G.add(k.X, G.mul(k.u2, t));
        var bis = G.norm(G.add(k.u1, k.u2)), C = G.add(k.X, G.mul(bis, r / Math.sin(th / 2)));
        var a1 = G.ang(C, T1), a2 = G.ang(C, T2);
        if (G.sweep(a1, a2) > Math.PI) { var tmp = a1; a1 = a2; a2 = tmp; }
        a.a = k.F1; a.b = T1; b.a = k.F2; b.b = T2;
        var arc = { type: 'arc', c: C, r: r, a1: a1, a2: a2, layer: l1.layer, color: l1.color, lw: l1.lw, lt: l1.lt };
        return { remove: [l1, l2], add: [a, b, arc].filter(valid) };
    };
    M.chamfer = function (l1, p1, l2, p2, d1, d2) {
        if (l1.type !== 'line' || l2.type !== 'line') return { error: 'Pick two lines (use the Polyline option for polylines)' };
        if (l1 === l2) return { error: 'Pick two different lines' };
        var k = corner(l1, p1, l2, p2);
        if (k.error) return k;
        if (d1 > G.dist(k.X, k.F1) + 1e-9 || d2 > G.dist(k.X, k.F2) + 1e-9) return { error: 'Chamfer distance is too large' };
        var T1 = G.add(k.X, G.mul(k.u1, d1)), T2 = G.add(k.X, G.mul(k.u2, d2));
        var a = E.clone(l1), b = E.clone(l2);
        a.a = k.F1; a.b = T1; b.a = k.F2; b.b = T2;
        var add = [a, b];
        if (G.dist(T1, T2) > 1e-9) add.push({ type: 'line', a: T1, b: T2, layer: l1.layer, color: l1.color, lw: l1.lw, lt: l1.lt });
        return { remove: [l1, l2], add: add.filter(valid) };
    };
    // fillet (mode 'f', value r) or chamfer (mode 'c', value [d1,d2]) every straight corner of a polyline
    M.plineCorners = function (e, mode, val) {
        if (e.type !== 'pline') return { error: 'Pick a polyline' };
        var pts = e.pts, n = pts.length, out = [], count = 0;
        for (var i = 0; i < n; i++) {
            var V = pts[i], hasPrev = e.closed || i > 0, hasNext = e.closed || i < n - 1;
            var P = pts[(i - 1 + n) % n], N = pts[(i + 1) % n];
            if (!hasPrev || !hasNext || Math.abs(P.b || 0) > 1e-9 || Math.abs(V.b || 0) > 1e-9) { out.push(Object.assign({}, V)); continue; }
            var u1 = G.norm(G.sub(P, V)), u2 = G.norm(G.sub(N, V));
            var th = Math.acos(Math.max(-1, Math.min(1, G.dot(u1, u2))));
            if (th < 1e-6 || th > Math.PI - 1e-6) { out.push(Object.assign({}, V)); continue; }
            var t1, t2;
            if (mode === 'f') { t1 = t2 = val / Math.tan(th / 2); } else { t1 = val[0]; t2 = val[1]; }
            if (t1 > G.dist(V, P) / (i === 0 || i === n - 1 ? 1 : 2) + 1e-9 || t2 > G.dist(V, N) / 2 + 1e-9) { out.push(Object.assign({}, V)); continue; }
            var T1 = G.add(V, G.mul(u1, t1)), T2 = G.add(V, G.mul(u2, t2));
            var turn = G.cross(G.sub(V, P), G.sub(N, V)); // >0 left turn = ccw arc
            var bulge = 0;
            if (mode === 'f' && val > 1e-12) { bulge = Math.tan((Math.PI - th) / 4) * (turn > 0 ? 1 : -1); }
            out.push({ x: T1.x, y: T1.y, b: bulge });
            out.push({ x: T2.x, y: T2.y, b: 0 });
            count++;
        }
        // the bulge of T2 must carry on the original segment's bulge (0 here since we only touched straight corners)
        if (!count) return { error: 'No corners could be ' + (mode === 'f' ? 'filleted' : 'chamfered') + ' (segments too short?)' };
        var ne = E.clone(e); ne.pts = out;
        return { remove: [e], add: [ne], count: count };
    };

    M.breakAt = function (e, p) {
        var D = domain(e);
        if (!D || D.periodic) return { error: 'Break at point works on lines, arcs and open polylines' };
        var t = paramOf(e, p);
        if (t < 1e-7 || t > D.len - 1e-7) return { error: 'Pick a point inside the object' };
        return { remove: [e], add: [piece(e, 0, t), piece(e, t, D.len)].filter(valid) };
    };

    // join touching lines, arcs and open polylines into one polyline
    M.join = function (ents, tol) {
        tol = tol || 1e-6;
        var chains = [];
        ents.forEach(function (e) {
            var c;
            if (e.type === 'line') c = [{ x: e.a.x, y: e.a.y, b: 0 }, { x: e.b.x, y: e.b.y }];
            else if (e.type === 'arc') {
                var s = G.polar(e.c, e.a1, e.r), en = G.polar(e.c, e.a2, e.r);
                c = [{ x: s.x, y: s.y, b: Math.tan(G.sweep(e.a1, e.a2) / 4) }, { x: en.x, y: en.y }];
            } else if (e.type === 'pline' && !e.closed) c = e.pts.map(function (p) { return { x: p.x, y: p.y, b: p.b || 0 }; });
            if (c) chains.push({ pts: c, src: e });
        });
        if (chains.length < 2) return { error: 'Select at least two lines, arcs or open polylines that touch' };
        var rev = function (pts) {
            var out = [];
            for (var i = pts.length - 1; i >= 0; i--) out.push({ x: pts[i].x, y: pts[i].y, b: i > 0 ? -(pts[i - 1].b || 0) : 0 });
            return out;
        };
        var near = function (a, b) { return G.dist(a, b) <= tol; };
        var cur = chains.shift(), used = [cur.src], grew = true;
        while (grew && chains.length) {
            grew = false;
            for (var i = 0; i < chains.length; i++) {
                var c = chains[i].pts, s = cur.pts[0], en = cur.pts[cur.pts.length - 1];
                var joined = null;
                if (near(en, c[0])) joined = cur.pts.slice(0, -1).concat([Object.assign({}, en, { b: c[0].b })], c.slice(1));
                else if (near(en, c[c.length - 1])) { var r = rev(c); joined = cur.pts.slice(0, -1).concat([Object.assign({}, en, { b: r[0].b })], r.slice(1)); }
                else if (near(s, c[c.length - 1])) joined = c.slice(0, -1).concat([Object.assign({}, c[c.length - 1], { b: cur.pts[0].b })], cur.pts.slice(1));
                else if (near(s, c[0])) { var r2 = rev(c); joined = r2.slice(0, -1).concat([Object.assign({}, r2[r2.length - 1], { b: cur.pts[0].b })], cur.pts.slice(1)); }
                if (joined) { cur.pts = joined; used.push(chains[i].src); chains.splice(i, 1); grew = true; break; }
            }
        }
        if (used.length < 2) return { error: 'None of the objects touch end to end' };
        var closed = cur.pts.length > 2 && near(cur.pts[0], cur.pts[cur.pts.length - 1]);
        var pts = cur.pts.slice();
        if (closed) pts.pop();
        var f = used[0];
        var pl = { type: 'pline', pts: pts, closed: closed, layer: f.layer, color: f.color, lw: f.lw, lt: f.lt };
        return { remove: used, add: [pl], count: used.length };
    };

    M.paramOf = paramOf;
    M.pointAt = pointAt;
})(window.M = window.M || {});
