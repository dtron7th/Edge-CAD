// Xuan CAD entities: geometry primitives, grips, object snaps, transforms, bounds.
(function (E) {
    'use strict';
    var TAU = G.TAU;

    var measureCtx = document.createElement('canvas').getContext('2d');
    E.textWidth = function (txt, h) {
        measureCtx.font = '100px "Segoe UI", Roboto, Arial, sans-serif';
        return measureCtx.measureText(txt || ' ').width / 100 * h / 0.72; // drawn at font size h / 0.72 so capitals are h tall
    };

    E.fmt = function (v, prec) {
        prec = prec == null ? (window.EdgeCAD && EdgeCAD.settings ? EdgeCAD.settings.precision : 2) : prec;
        var s = (Math.abs(v) < 1e-12 ? 0 : v).toFixed(prec);
        return s;
    };

    // a length (E.fmt is for angles and plain numbers) and an area, in the units chosen in Snap Settings
    E.len = function (v, more) { return EdgeCAD.units.format(v, more); };
    E.sq = function (v) { return EdgeCAD.units.formatArea(v); };

    // ---------- dimension geometry ----------
    E.dimGeom = function (e) {
        var h = e.h || 2.5, out = { segs: [], arrows: [], text: null };
        if (e.kind === 'radius' || e.kind === 'diameter') {
            var c = e.p1, r = e.r, dir = G.norm(G.sub(e.o, c));
            if (!isFinite(dir.x) || G.len(G.sub(e.o, c)) < 1e-9) dir = { x: 1, y: 0 };
            var onC = G.add(c, G.mul(dir, r)), far = G.dist(c, e.o) > r ? e.o : onC;
            if (e.kind === 'diameter') {
                var other = G.sub(c, G.mul(dir, r));
                out.segs.push([other, far]);
                out.arrows.push({ p: onC, d: dir }, { p: other, d: G.mul(dir, -1) });
            } else {
                out.segs.push([c, far]);
                out.arrows.push({ p: onC, d: dir });
            }
            var val = (e.kind === 'diameter' ? '\u2300' : 'R') + E.len(e.kind === 'diameter' ? 2 * r : r);
            var tr = Math.atan2(dir.y, dir.x);
            if (tr > Math.PI / 2 || tr < -Math.PI / 2) tr += Math.PI;
            out.text = { p: G.add(far, G.mul(dir, h * 0.2 + E.textWidth(val, h) / 2 * (G.dist(c, e.o) > r ? 1 : -1))), rot: tr, str: val, h: h };
            out.text.p = G.add(out.text.p, G.mul({ x: -Math.sin(tr), y: Math.cos(tr) }, h * 0.7));
            return out;
        }
        var u;
        if (e.kind === 'linear') {
            var m = G.mid(e.p1, e.p2);
            var dx = Math.abs(e.o.x - m.x) - Math.abs(e.p2.x - e.p1.x) / 2;
            var dy = Math.abs(e.o.y - m.y) - Math.abs(e.p2.y - e.p1.y) / 2;
            u = dy >= dx ? { x: 1, y: 0 } : { x: 0, y: 1 };
        } else {
            u = G.norm(G.sub(e.p2, e.p1));
            if (G.dist(e.p1, e.p2) < 1e-9) u = { x: 1, y: 0 };
        }
        var e1 = G.add(e.o, G.mul(u, G.dot(G.sub(e.p1, e.o), u)));
        var e2 = G.add(e.o, G.mul(u, G.dot(G.sub(e.p2, e.o), u)));
        var gap = h * 0.25, over = h * 0.5;
        [[e.p1, e1], [e.p2, e2]].forEach(function (pr) {
            var d = G.dist(pr[0], pr[1]);
            if (d < 1e-9) return;
            var n = G.norm(G.sub(pr[1], pr[0]));
            out.segs.push([G.add(pr[0], G.mul(n, Math.min(gap, d))), G.add(pr[1], G.mul(n, over))]);
        });
        out.segs.push([e1, e2]);
        var du = G.norm(G.sub(e2, e1));
        if (G.dist(e1, e2) > 1e-9) out.arrows.push({ p: e1, d: G.mul(du, -1) }, { p: e2, d: du });
        var meas = Math.abs(G.dot(G.sub(e.p2, e.p1), u));
        var rot = Math.atan2(u.y, u.x);
        if (rot > Math.PI / 2 + 1e-6 || rot < -Math.PI / 2 + 1e-6) rot += Math.PI;
        var nrm = { x: -Math.sin(rot), y: Math.cos(rot) };
        out.text = { p: G.add(G.mid(e1, e2), G.mul(nrm, h * 0.7)), rot: rot, str: e.textOverride || E.len(meas), h: h };
        return out;
    };

    // ---------- primitives ----------
    E.prims = function (e) {
        var out = [], i;
        switch (e.type) {
            case 'line': out.push(G.segPrim(e.a, e.b)); break;
            case 'circle': out.push(G.arcPrim(e.c.x, e.c.y, e.r, 0, TAU, true)); break;
            case 'arc': out.push(G.arcPrim(e.c.x, e.c.y, e.r, e.a1, e.a2)); break;
            case 'pline':
                var n = e.pts.length, segs = e.closed ? n : n - 1;
                for (i = 0; i < segs; i++) out.push(E.plineSegPrim(e, i));
                break;
            case 'ellipse': pushPoly(out, G.ellipsePoints(e, 96)); break;
            case 'spline': pushPoly(out, G.splinePoints(e.pts, e.closed, 16)); break;
            case 'text':
                var w = E.textWidth(e.text, e.h), c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0);
                var box = [[0, 0], [w, 0], [w, e.h], [0, e.h], [0, 0]].map(function (q) { return { x: e.p.x + q[0] * c - q[1] * s, y: e.p.y + q[0] * s + q[1] * c }; });
                pushPoly(out, box);
                break;
            case 'dim':
                var g = E.dimGeom(e);
                g.segs.forEach(function (sg) { out.push(G.segPrim(sg[0], sg[1])); });
                break;
            case 'hatch':
                e.loops.forEach(function (lp) { pushPoly(out, lp.concat([lp[0]])); });
                break;
            case 'image': var ic = EdgeCAD.images.corners(e); pushPoly(out, ic.concat([ic[0]])); break;
            case 'elec': return E.elecPrims(e);
            case 'joint':
                out.push(G.arcPrim(e.p.x, e.p.y, jointR(), 0, TAU, true));
                if (e.p2) out.push(G.segPrim(e.p, e.p2));
                break;
        }
        return out;
    };
    // joints are drawn at a fixed size on screen; this is that size in drawing units
    function jointR() { var A = window.EdgeCAD; return 10 / (A && A.doc ? A.doc.view.scale : 1); }
    function pushPoly(out, pts) { for (var i = 1; i < pts.length; i++) out.push(G.segPrim(pts[i - 1], pts[i])); }

    E.plineSegPrim = function (e, i) {
        var n = e.pts.length, p = e.pts[i], q = e.pts[(i + 1) % n], b = p.b || 0;
        if (Math.abs(b) < 1e-9 || G.dist(p, q) < 1e-12) return G.segPrim({ x: p.x, y: p.y }, { x: q.x, y: q.y });
        var a = G.bulgeArc(p, q, b), pr = G.arcPrim(a.cx, a.cy, a.r, a.a1, a.a2);
        pr.rev = !a.ccw; // drawn from p to q clockwise
        return pr;
    };

    // points that approximate the entity outline (for window selection, hatch loops, extents)
    E.samples = function (e) {
        var out = [];
        if (e.type === 'point') return [e.p];
        if (e.type === 'joint') return e.p2 ? [e.p, e.p2] : [e.p];
        if (e.type === 'text') return E.prims(e).map(function (p) { return p.a; });
        E.prims(e).forEach(function (p) { G.samplePrim(p, out, 0.05); });
        return out;
    };
    // closed outline as one ordered loop (used by hatch and area)
    E.loop = function (e) {
        var pts;
        if (e.type === 'elec') return E.elecLoop(e);
        if (e.type === 'circle') { pts = []; G.samplePrim(G.arcPrim(e.c.x, e.c.y, e.r, 0, TAU, true), pts, 0.01); pts.pop(); return pts; }
        if (e.type === 'ellipse') { pts = G.ellipsePoints(e, 128); pts.pop(); return pts; }
        if (e.type === 'spline' && e.closed) { pts = G.splinePoints(e.pts, true, 16); pts.pop(); return pts; }
        if (e.type === 'pline' && e.closed) {
            pts = [];
            for (var i = 0; i < e.pts.length; i++) {
                var pr = E.plineSegPrim(e, i), s = [];
                if (pr.t === 'seg') { pts.push(pr.a); continue; }
                G.samplePrim(pr, s, 0.01);
                if (pr.rev) s.reverse();
                s.pop();
                pts = pts.concat(s);
            }
            return pts;
        }
        return null;
    };

    E.bbox = function (e) {
        var s = E.samples(e), b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
        if (e.type === 'dim') { var t = E.dimGeom(e).text; if (t) s = s.concat([t.p]); }
        for (var i = 0; i < s.length; i++) {
            var p = s[i];
            if (p.x < b.x1) b.x1 = p.x; if (p.y < b.y1) b.y1 = p.y;
            if (p.x > b.x2) b.x2 = p.x; if (p.y > b.y2) b.y2 = p.y;
        }
        return b;
    };

    E.hitDist = function (e, q) {
        if (e.type === 'point') return G.dist(e.p, q);
        if (e.type === 'joint') {
            var jd = Math.max(0, G.dist(e.p, q) - jointR());
            if (e.p2 && e.kind !== 'slider') jd = Math.min(jd, G.distSeg(q, e.p, e.p2), Math.max(0, G.dist(e.p2, q) - jointR()));
            return jd;
        }
        if (e.type === 'elec') return E.elecHit(e, q);
        if (e.type === 'image' && G.pointInPoly(q, EdgeCAD.images.corners(e))) return 0;
        if (e.type === 'text') {
            var lp = E.prims(e).map(function (p) { return p.a; });
            if (G.pointInPoly(q, lp)) return 0;
        }
        if (e.type === 'hatch' && e.pattern === 'SOLID') {
            for (var k = 0; k < e.loops.length; k++) if (G.pointInPoly(q, e.loops[k])) return 0;
        }
        var d = Infinity, pr = E.prims(e);
        for (var i = 0; i < pr.length; i++) d = Math.min(d, G.distPrim(q, pr[i]));
        if (e.type === 'dim') { var tx = E.dimGeom(e).text; if (tx) d = Math.min(d, G.dist(tx.p, q) - tx.h); }
        return d;
    };

    // window (inside) / crossing selection
    E.inWindow = function (e, r) {
        var s = E.samples(e);
        for (var i = 0; i < s.length; i++) if (!G.inRect(s[i], r)) return false;
        return s.length > 0;
    };
    E.crosses = function (e, r) {
        if (E.inWindow(e, r)) return true;
        var s = E.samples(e);
        if (e.type === 'point') return G.inRect(e.p, r);
        for (var i = 1; i < s.length; i++) if (G.segRect(s[i - 1], s[i], r)) return true;
        var c = { x: (r.x1 + r.x2) / 2, y: (r.y1 + r.y2) / 2 };
        if (e.type === 'hatch' || e.type === 'text') return E.hitDist(e, c) === 0;
        return false;
    };

    // ---------- object snap points ----------
    E.snaps = function (e) {
        var out = [], i;
        var add = function (p, k) { out.push({ p: p, k: k }); };
        if (e.type === 'elec') return E.elecSnaps(e);
        switch (e.type) {
            case 'line': add(e.a, 'end'); add(e.b, 'end'); add(G.mid(e.a, e.b), 'mid'); break;
            case 'circle': add(e.c, 'cen'); for (i = 0; i < 4; i++) add(G.polar(e.c, i * Math.PI / 2, e.r), 'quad'); break;
            case 'arc':
                add(G.polar(e.c, e.a1, e.r), 'end'); add(G.polar(e.c, e.a2, e.r), 'end');
                add(G.polar(e.c, e.a1 + G.sweep(e.a1, e.a2) / 2, e.r), 'mid'); add(e.c, 'cen');
                for (i = 0; i < 4; i++) if (G.onArc(i * Math.PI / 2, e.a1, e.a2)) add(G.polar(e.c, i * Math.PI / 2, e.r), 'quad');
                break;
            case 'pline':
                e.pts.forEach(function (p) { add({ x: p.x, y: p.y }, 'end'); });
                var n = e.pts.length, segs = e.closed ? n : n - 1;
                for (i = 0; i < segs; i++) {
                    var pr = E.plineSegPrim(e, i);
                    if (pr.t === 'seg') add(G.mid(pr.a, pr.b), 'mid');
                    else { add(G.polar({ x: pr.cx, y: pr.cy }, pr.a1 + G.sweep(pr.a1, pr.a2) / 2, pr.r), 'mid'); add({ x: pr.cx, y: pr.cy }, 'cen'); }
                }
                break;
            case 'ellipse':
                add(e.c, 'cen');
                [[e.rx, 0], [-e.rx, 0], [0, e.ry], [0, -e.ry]].forEach(function (q) {
                    add({ x: e.c.x + q[0] * Math.cos(e.rot) - q[1] * Math.sin(e.rot), y: e.c.y + q[0] * Math.sin(e.rot) + q[1] * Math.cos(e.rot) }, 'quad');
                });
                break;
            case 'spline':
                if (!e.closed) { add(e.pts[0], 'end'); add(e.pts[e.pts.length - 1], 'end'); }
                e.pts.forEach(function (p) { add(p, 'node'); });
                break;
            case 'point': add(e.p, 'node'); break;
            case 'text': add(e.p, 'ins'); break;
            case 'image': EdgeCAD.images.corners(e).forEach(function (p) { add(p, 'end'); }); break;
            case 'dim': add(e.p1, 'node'); add(e.p2, 'node'); break;
            case 'joint': add(e.p, 'node'); if (e.p2) add(e.p2, 'node'); break;
        }
        return out;
    };

    // ---------- grips ----------
    E.grips = function (e) {
        var g = [], i;
        var add = function (p, k, idx) { g.push({ p: { x: p.x, y: p.y }, k: k, i: idx }); };
        switch (e.type) {
            case 'line': add(e.a, 'a'); add(e.b, 'b'); add(G.mid(e.a, e.b), 'move'); break;
            case 'circle': add(e.c, 'move'); for (i = 0; i < 4; i++) add(G.polar(e.c, i * Math.PI / 2, e.r), 'radius'); break;
            case 'arc':
                add(G.polar(e.c, e.a1, e.r), 'a1'); add(G.polar(e.c, e.a2, e.r), 'a2');
                add(G.polar(e.c, e.a1 + G.sweep(e.a1, e.a2) / 2, e.r), 'amid'); add(e.c, 'move');
                break;
            case 'pline': e.pts.forEach(function (p, k) { add(p, 'v', k); }); break;
            case 'ellipse':
                add(e.c, 'move');
                add({ x: e.c.x + e.rx * Math.cos(e.rot), y: e.c.y + e.rx * Math.sin(e.rot) }, 'rx');
                add({ x: e.c.x - e.ry * Math.sin(e.rot), y: e.c.y + e.ry * Math.cos(e.rot) }, 'ry');
                break;
            case 'spline': e.pts.forEach(function (p, k) { add(p, 'v', k); }); break;
            case 'point': add(e.p, 'move'); break;
            case 'text': add(e.p, 'move'); break;
            case 'image': var ic = EdgeCAD.images.corners(e); ic.forEach(function (p, k) { add(p, 'ic', k); }); add(G.mid(ic[0], ic[2]), 'move'); break;
            case 'dim': add(e.p1, 'p1'); add(e.p2, 'p2'); add(e.o, 'o'); break;
            case 'elec': if (e.pts) e.pts.forEach(function (p, k) { add(p, 'v', k); }); else add(e.p, 'move'); break;
            case 'joint': add(e.p, 'jp'); if (e.p2) add(e.p2, 'jp2'); break;
        }
        return g;
    };
    E.setGrip = function (e, grip, p) {
        var d = G.sub(p, grip.p);
        switch (grip.k) {
            case 'move': E.transform(e, G.mat.translate(d.x, d.y)); break;
            case 'ic': // a corner of a picture: it keeps its proportions, and the corner across from it stays where it is
                var far = EdgeCAD.images.corners(e)[(grip.i + 2) % 4], dg = G.sub(grip.p, far), kk = G.dot(G.sub(p, far), dg) / G.dot(dg, dg);
                if (kk > 1e-4) E.transform(e, G.mat.scale(far, kk));
                break;
            case 'a': e.a = { x: p.x, y: p.y }; break;
            case 'b': e.b = { x: p.x, y: p.y }; break;
            case 'radius': e.r = Math.max(1e-6, G.dist(e.c, p)); break;
            case 'a1': case 'a2': case 'amid':
                var s = G.polar(e.c, e.a1, e.r), en = G.polar(e.c, e.a2, e.r), m = G.polar(e.c, e.a1 + G.sweep(e.a1, e.a2) / 2, e.r);
                if (grip.k === 'a1') s = p; else if (grip.k === 'a2') en = p; else m = p;
                var arc = G.arc3(s, m, en);
                if (arc) { e.c = { x: arc.cx, y: arc.cy }; e.r = arc.r; e.a1 = arc.a1; e.a2 = arc.a2; }
                break;
            case 'v': e.pts[grip.i].x = p.x; e.pts[grip.i].y = p.y; break;
            case 'rx': e.rx = Math.max(1e-6, G.dist(e.c, p)); e.rot = G.ang(e.c, p); break;
            case 'ry': e.ry = Math.max(1e-6, G.dist(e.c, p)); break;
            case 'p1': e.p1 = { x: p.x, y: p.y }; break;
            case 'p2': e.p2 = { x: p.x, y: p.y }; break;
            case 'o': e.o = { x: p.x, y: p.y }; break;
            case 'jp': e.p = { x: p.x, y: p.y }; break;
            case 'jp2': e.p2 = { x: p.x, y: p.y }; break;
        }
    };

    // ---------- transforms ----------
    E.transform = function (e, m) {
        var A = function (p) { var r = G.mat.apply(m, p); p.x = r.x; p.y = r.y; return p; };
        var det = G.mat.det(m), s = Math.sqrt(Math.abs(det)), flip = det < 0;
        var rotOf = function (a) { var v = G.mat.apply(m, { x: Math.cos(a), y: Math.sin(a) }), o = G.mat.apply(m, { x: 0, y: 0 }); return Math.atan2(v.y - o.y, v.x - o.x); };
        switch (e.type) {
            case 'line': A(e.a); A(e.b); break;
            case 'circle': A(e.c); e.r *= s; break;
            case 'arc':
                var st = A(G.polar(e.c, e.a1, e.r)), en = A(G.polar(e.c, e.a2, e.r));
                A(e.c); e.r *= s;
                var a1 = G.ang(e.c, st), a2 = G.ang(e.c, en);
                if (flip) { e.a1 = a2; e.a2 = a1; } else { e.a1 = a1; e.a2 = a2; }
                break;
            case 'pline': e.pts.forEach(function (p) { A(p); if (flip && p.b) p.b = -p.b; }); break;
            case 'ellipse': e.rot = rotOf(e.rot); A(e.c); e.rx *= s; e.ry *= s; break;
            case 'spline': e.pts.forEach(A); break;
            case 'point': A(e.p); break;
            case 'text':
                if (!flip) { A(e.p); e.h *= s; e.rot = rotOf(e.rot || 0); break; }
                // mirrored: keep the text readable (AutoCAD MIRRTEXT = 0) inside the mirrored box
                var w0 = E.textWidth(e.text, e.h), r0 = e.rot || 0, c0 = Math.cos(r0), s0 = Math.sin(r0);
                var box = [[0, 0], [w0, 0], [w0, e.h], [0, e.h]].map(function (q) {
                    return G.mat.apply(m, { x: e.p.x + q[0] * c0 - q[1] * s0, y: e.p.y + q[0] * s0 + q[1] * c0 });
                });
                var rr = rotOf(r0);
                if (Math.cos(rr) < -1e-6 || (Math.abs(Math.cos(rr)) <= 1e-6 && Math.sin(rr) < 0)) rr += Math.PI;
                var u = { x: Math.cos(rr), y: Math.sin(rr) }, nv = { x: -u.y, y: u.x };
                // the corner with the lowest "up" then lowest "along" coordinate becomes the insertion point
                var best = box.reduce(function (b, q) {
                    var dv = G.dot(q, nv) - G.dot(b, nv);
                    if (dv < -1e-9) return q;
                    if (Math.abs(dv) <= 1e-9 && G.dot(q, u) < G.dot(b, u)) return q;
                    return b;
                }, box[0]);
                e.p = { x: best.x, y: best.y }; e.h *= s; e.rot = rr;
                break;
            case 'image': e.rot = rotOf(e.rot || 0); A(e.p); e.w *= s; e.h *= s; if (flip) e.flip = !e.flip; break;
            case 'dim': A(e.p1); A(e.p2); A(e.o); e.h *= s; if (e.r) e.r *= s; break;
            case 'hatch': e.loops.forEach(function (lp) { lp.forEach(A); }); e.scale *= s; e.angle = G.deg(rotOf(G.rad(e.angle || 0))); break;
            case 'elec':
                if (e.pts) { e.pts.forEach(A); break; }
                A(e.p); e.rot = rotOf(e.rot || 0); e.s *= s; if (flip) e.flip = !e.flip; break;
            case 'joint': A(e.p); if (e.p2) A(e.p2); if (e.params && e.params.length) e.params.length *= s; break;
        }
        return e;
    };

    E.clone = function (e) { return JSON.parse(JSON.stringify(e)); };

    E.explode = function (e) {
        var out = [], base = { layer: e.layer, color: e.color, lw: e.lw, lt: e.lt };
        var mk = function (o) { return Object.assign({}, base, o); };
        if (e.type === 'pline') {
            var n = e.pts.length, segs = e.closed ? n : n - 1;
            for (var i = 0; i < segs; i++) {
                var pr = E.plineSegPrim(e, i);
                if (pr.t === 'seg') out.push(mk({ type: 'line', a: pr.a, b: pr.b }));
                else out.push(mk({ type: 'arc', c: { x: pr.cx, y: pr.cy }, r: pr.r, a1: pr.a1, a2: pr.a2 }));
            }
            return out;
        }
        if (e.type === 'dim') {
            var g = E.dimGeom(e);
            g.segs.forEach(function (s) { out.push(mk({ type: 'line', a: s[0], b: s[1] })); });
            if (g.text) out.push(mk({ type: 'text', p: G.polar(g.text.p, g.text.rot, -E.textWidth(g.text.str, g.text.h) / 2), h: g.text.h, rot: g.text.rot, text: g.text.str }));
            return out;
        }
        if (e.type === 'spline') {
            var sp = G.splinePoints(e.pts, e.closed, 8);
            if (e.closed) sp.pop();
            return [mk({ type: 'pline', pts: sp.map(function (p) { return { x: p.x, y: p.y }; }), closed: !!e.closed })];
        }
        if (e.type === 'hatch' && e.pattern !== 'SOLID') return null;
        return null;
    };

    E.area = function (e) {
        var lp = E.loop(e);
        if (e.type === 'circle') return { area: Math.PI * e.r * e.r, perim: TAU * e.r };
        if (e.type === 'ellipse') {
            var a = e.rx, b = e.ry, h = Math.pow(a - b, 2) / Math.pow(a + b, 2);
            return { area: Math.PI * a * b, perim: Math.PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h))) };
        }
        if (e.type === 'hatch') {
            var ar = 0; e.loops.forEach(function (l) { ar += Math.abs(G.polyArea(l)); });
            return { area: ar, perim: 0 };
        }
        if (!lp) return null;
        return { area: Math.abs(G.polyArea(lp)), perim: G.polyLength(lp, true) };
    };

    E.length = function (e) {
        switch (e.type) {
            case 'line': return G.dist(e.a, e.b);
            case 'arc': return e.r * G.sweep(e.a1, e.a2);
            case 'circle': return TAU * e.r;
            default:
                var l = 0; E.prims(e).forEach(function (p) { l += p.t === 'seg' ? G.dist(p.a, p.b) : p.r * (p.full ? TAU : G.sweep(p.a1, p.a2)); });
                return l;
        }
    };

    E.typeName = {
        line: 'Line', circle: 'Circle', arc: 'Arc', pline: 'Polyline', ellipse: 'Ellipse', spline: 'Spline',
        point: 'Point', text: 'Text', dim: 'Dimension', hatch: 'Hatch', joint: 'Joint', elec: 'Electrical part', image: 'Image reference'
    };
})(window.E = window.E || {});
