// Xuan CAD geometry core: points, arcs, bulges, intersections, sampling.
// World coordinates are Y-up (like AutoCAD). Angles are radians, counter-clockwise from +X.
(function (G) {
    'use strict';
    var TAU = Math.PI * 2, EPS = 1e-9;

    G.TAU = TAU;
    G.EPS = EPS;
    G.pt = function (x, y) { return { x: x, y: y }; };
    G.dist = function (a, b) { return Math.hypot(b.x - a.x, b.y - a.y); };
    G.ang = function (a, b) { return Math.atan2(b.y - a.y, b.x - a.x); };
    G.add = function (a, b) { return { x: a.x + b.x, y: a.y + b.y }; };
    G.sub = function (a, b) { return { x: a.x - b.x, y: a.y - b.y }; };
    G.mul = function (a, s) { return { x: a.x * s, y: a.y * s }; };
    G.dot = function (a, b) { return a.x * b.x + a.y * b.y; };
    G.cross = function (a, b) { return a.x * b.y - a.y * b.x; };
    G.len = function (a) { return Math.hypot(a.x, a.y); };
    G.norm = function (a) { var l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };
    G.lerp = function (a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; };
    G.mid = function (a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    G.polar = function (c, a, r) { return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }; };
    G.rot = function (p, c, a) {
        var s = Math.sin(a), co = Math.cos(a), dx = p.x - c.x, dy = p.y - c.y;
        return { x: c.x + dx * co - dy * s, y: c.y + dx * s + dy * co };
    };
    G.normA = function (a) { a = a % TAU; return a < 0 ? a + TAU : a; };
    // ccw sweep from a1 to a2, in (0, TAU]
    G.sweep = function (a1, a2) { var s = G.normA(a2 - a1); return s < EPS ? TAU : s; };
    // is angle a on the ccw arc a1 -> a2
    G.onArc = function (a, a1, a2, tol) {
        tol = tol || 1e-7;
        var s = G.sweep(a1, a2), d = G.normA(a - a1);
        return d <= s + tol || d >= TAU - tol;
    };
    G.deg = function (r) { return r * 180 / Math.PI; };
    G.rad = function (d) { return d * Math.PI / 180; };

    // circle through 3 points
    G.circle3 = function (a, b, c) {
        var d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
        if (Math.abs(d) < EPS) return null;
        var a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
        var x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
        var y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
        return { x: x, y: y, r: Math.hypot(a.x - x, a.y - y) };
    };
    // arc through 3 points: returns {cx,cy,r,a1,a2} ccw
    G.arc3 = function (a, b, c) {
        var o = G.circle3(a, b, c);
        if (!o) return null;
        var A = G.ang(o, a), B = G.ang(o, b), C = G.ang(o, c);
        if (G.onArc(B, A, C)) return { cx: o.x, cy: o.y, r: o.r, a1: A, a2: C };
        return { cx: o.x, cy: o.y, r: o.r, a1: C, a2: A };
    };

    // polyline bulge segment p -> q (bulge = tan(sweep/4), + is ccw)
    G.bulgeArc = function (p, q, b) {
        var sw = 4 * Math.atan(b), ch = G.dist(p, q);
        var r = ch / (2 * Math.sin(Math.abs(sw) / 2));
        var m = G.mid(p, q), h = r * Math.cos(Math.abs(sw) / 2);
        var n = G.norm({ x: -(q.y - p.y), y: q.x - p.x }); // left normal
        var side = b > 0 ? 1 : -1; // h turns negative past a half circle, which flips the center over
        var c = { x: m.x + n.x * h * side, y: m.y + n.y * h * side };
        var a1 = G.ang(c, p), a2 = G.ang(c, q);
        return b > 0 ? { cx: c.x, cy: c.y, r: r, a1: a1, a2: a2, ccw: true }
                     : { cx: c.x, cy: c.y, r: r, a1: a2, a2: a1, ccw: false };
    };
    G.arcToBulge = function (sweepSigned) { return Math.tan(sweepSigned / 4); };

    // ---------- primitives ----------
    // seg {t:'seg', a, b}   arc {t:'arc', cx, cy, r, a1, a2}  (full circle: a1=0,a2=TAU, full:true)
    G.segPrim = function (a, b) { return { t: 'seg', a: a, b: b }; };
    G.arcPrim = function (cx, cy, r, a1, a2, full) { return { t: 'arc', cx: cx, cy: cy, r: r, a1: a1, a2: a2, full: !!full }; };

    G.primStart = function (p) { return p.t === 'seg' ? p.a : G.polar({ x: p.cx, y: p.cy }, p.a1, p.r); };
    G.primEnd = function (p) { return p.t === 'seg' ? p.b : G.polar({ x: p.cx, y: p.cy }, p.a2, p.r); };

    G.samplePrim = function (p, out, maxErr) {
        if (p.t === 'seg') { out.push(p.a, p.b); return out; }
        var sw = p.full ? TAU : G.sweep(p.a1, p.a2);
        var n = Math.max(4, Math.min(256, Math.ceil(sw / (2 * Math.acos(Math.max(-1, 1 - (maxErr || 0.002) / Math.max(p.r, 1e-6)))))));
        if (!isFinite(n)) n = 64;
        for (var i = 0; i <= n; i++) out.push(G.polar({ x: p.cx, y: p.cy }, p.a1 + sw * i / n, p.r));
        return out;
    };

    // distance from point to primitive
    G.distPrim = function (q, p) {
        if (p.t === 'seg') return G.distSeg(q, p.a, p.b);
        var c = { x: p.cx, y: p.cy }, a = G.ang(c, q);
        if (p.full || G.onArc(a, p.a1, p.a2)) return Math.abs(G.dist(c, q) - p.r);
        return Math.min(G.dist(q, G.primStart(p)), G.dist(q, G.primEnd(p)));
    };
    G.distSeg = function (q, a, b) {
        var dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
        var t = l2 < EPS ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
        return Math.hypot(q.x - (a.x + dx * t), q.y - (a.y + dy * t));
    };
    G.projT = function (q, a, b) {
        var dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
        return l2 < EPS ? 0 : ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2;
    };
    G.nearestOnPrim = function (q, p) {
        if (p.t === 'seg') { var t = Math.max(0, Math.min(1, G.projT(q, p.a, p.b))); return G.lerp(p.a, p.b, t); }
        var c = { x: p.cx, y: p.cy }, a = G.ang(c, q);
        if (p.full || G.onArc(a, p.a1, p.a2)) return G.polar(c, a, p.r);
        var s = G.primStart(p), e = G.primEnd(p);
        return G.dist(q, s) < G.dist(q, e) ? s : e;
    };

    // ---------- object snap helpers: points on a curve seen from a point b ----------
    // where a line from b meets the curve at a right angle
    G.perpPoints = function (b, p) {
        if (p.t === 'seg') { var t = G.projT(b, p.a, p.b), f = G.lerp(p.a, p.b, t); return t >= -1e-9 && t <= 1 + 1e-9 ? [f] : []; }
        var c = { x: p.cx, y: p.cy };
        if (G.dist(b, c) < EPS) return [];
        var a = G.ang(c, b);
        return [a, a + Math.PI].filter(function (x) { return p.full || G.onArc(x, p.a1, p.a2); }).map(function (x) { return G.polar(c, x, p.r); });
    };
    // where a line from b touches a circle or arc
    G.tanPoints = function (b, p) {
        var c = { x: p.cx, y: p.cy }, d = G.dist(b, c);
        if (p.t !== 'arc' || d <= p.r * (1 + 1e-9)) return [];
        var a = G.ang(c, b), k = Math.acos(p.r / d);
        return [a + k, a - k].filter(function (x) { return p.full || G.onArc(x, p.a1, p.a2); }).map(function (x) { return G.polar(c, x, p.r); });
    };
    G.ellipsePerp = function (b, e) {
        var out = [], c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), dx = b.x - e.c.x, dy = b.y - e.c.y, x = dx * c + dy * s, y = dy * c - dx * s;
        var f = function (t) { return (e.rx * Math.cos(t) - x) * -e.rx * Math.sin(t) + (e.ry * Math.sin(t) - y) * e.ry * Math.cos(t); };
        for (var i = 0, n = 180; i < n; i++) {
            var lo = TAU * (i + 0.37) / n, hi = TAU * (i + 1.37) / n, up = f(lo) > 0;
            if (up === f(hi) > 0) continue;
            for (var k = 0; k < 50; k++) { var m = (lo + hi) / 2; if (f(m) > 0 === up) lo = m; else hi = m; }
            out.push(onEllipse(e, lo));
        }
        return out;
    };
    G.ellipseTan = function (b, e) { // squeezed to a circle of radius 1, where it is easy, and back
        var c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), dx = b.x - e.c.x, dy = b.y - e.c.y, x = (dx * c + dy * s) / e.rx, y = (dy * c - dx * s) / e.ry, d = Math.hypot(x, y);
        if (d <= 1 + 1e-9) return [];
        var a = Math.atan2(y, x), k = Math.acos(1 / d);
        return [onEllipse(e, a + k), onEllipse(e, a - k)];
    };
    function onEllipse(e, t) {
        var c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), x = e.rx * Math.cos(t), y = e.ry * Math.sin(t);
        return { x: e.c.x + x * c - y * s, y: e.c.y + x * s + y * c };
    }
    // the same two for a curve drawn as short straight pieces
    G.curvePerp = function (b, prims) {
        var out = [], last = null;
        prims.forEach(function (p) {
            var d = G.sub(p.b, p.a), s = G.dot(G.sub(p.a, b), d), e = G.dot(G.sub(p.b, b), d);
            if (last !== null && last * s < 0) out.push(p.a);
            if (s <= 0 && e >= 0) out.push(G.lerp(p.a, p.b, G.projT(b, p.a, p.b)));
            last = e;
        });
        return out;
    };
    G.curveTan = function (b, prims) {
        var out = [], last = null;
        prims.forEach(function (p) {
            var k = G.cross(G.sub(p.a, b), G.sub(p.b, p.a));
            if (last !== null && last * k < 0) out.push(p.a);
            last = k;
        });
        return out;
    };
    // middle of the area inside a closed outline
    G.centroid = function (pts) {
        var o = pts[0], a = 0, x = 0, y = 0;
        for (var i = 0, n = pts.length; i < n; i++) {
            var p = G.sub(pts[i], o), q = G.sub(pts[(i + 1) % n], o), k = G.cross(p, q);
            a += k; x += (p.x + q.x) * k; y += (p.y + q.y) * k;
        }
        return Math.abs(a) < EPS ? null : { x: o.x + x / (3 * a), y: o.y + y / (3 * a) };
    };

    // ---------- intersections ----------
    // line-line, returns {t, u} params (unbounded)
    G.llParams = function (p1, p2, p3, p4) {
        var d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
        if (Math.abs(d) < EPS) return null;
        var t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
        var u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
        return { t: t, u: u };
    };
    G.llPoint = function (p1, p2, p3, p4) {
        var r = G.llParams(p1, p2, p3, p4);
        return r ? G.lerp(p1, p2, r.t) : null;
    };
    // line (p1->p2, param t) with circle; returns array of t
    G.lcParams = function (p1, p2, c, r) {
        var dx = p2.x - p1.x, dy = p2.y - p1.y, fx = p1.x - c.x, fy = p1.y - c.y;
        var a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), cc = fx * fx + fy * fy - r * r;
        var disc = b * b - 4 * a * cc;
        if (a < EPS || disc < -EPS) return [];
        if (disc < 0) disc = 0;
        var s = Math.sqrt(disc);
        if (s < 1e-12) return [-b / (2 * a)];
        return [(-b - s) / (2 * a), (-b + s) / (2 * a)];
    };
    G.ccPoints = function (c1, r1, c2, r2) {
        var d = G.dist(c1, c2);
        if (d < EPS || d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return [];
        var a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h2 = r1 * r1 - a * a, h = h2 > 0 ? Math.sqrt(h2) : 0;
        var m = { x: c1.x + (c2.x - c1.x) * a / d, y: c1.y + (c2.y - c1.y) * a / d };
        if (h < 1e-12) return [m];
        var ox = -(c2.y - c1.y) * h / d, oy = (c2.x - c1.x) * h / d;
        return [{ x: m.x + ox, y: m.y + oy }, { x: m.x - ox, y: m.y - oy }];
    };
    // all intersection points between two primitives (bounded). ext1: treat first prim as infinite line / full circle
    G.intersect = function (p, q, ext1) {
        return intersectRaw(p, q, ext1).filter(function (pt) { return isFinite(pt.x) && isFinite(pt.y); });
    };
    function intersectRaw(p, q, ext1) {
        var out = [], i, t;
        if (p.t === 'seg' && q.t === 'seg') {
            var r = G.llParams(p.a, p.b, q.a, q.b);
            if (r && (ext1 || (r.t >= -1e-9 && r.t <= 1 + 1e-9)) && r.u >= -1e-9 && r.u <= 1 + 1e-9) out.push(G.lerp(p.a, p.b, r.t));
            return out;
        }
        if (p.t === 'seg' && q.t === 'arc') {
            var ts = G.lcParams(p.a, p.b, { x: q.cx, y: q.cy }, q.r);
            for (i = 0; i < ts.length; i++) {
                t = ts[i];
                if (!ext1 && (t < -1e-9 || t > 1 + 1e-9)) continue;
                var pt = G.lerp(p.a, p.b, t);
                if (q.full || G.onArc(G.ang({ x: q.cx, y: q.cy }, pt), q.a1, q.a2)) out.push(pt);
            }
            return out;
        }
        if (p.t === 'arc' && q.t === 'seg') {
            var tt = G.lcParams(q.a, q.b, { x: p.cx, y: p.cy }, p.r);
            for (i = 0; i < tt.length; i++) {
                t = tt[i];
                if (t < -1e-9 || t > 1 + 1e-9) continue;
                var pp = G.lerp(q.a, q.b, t);
                if (ext1 || p.full || G.onArc(G.ang({ x: p.cx, y: p.cy }, pp), p.a1, p.a2)) out.push(pp);
            }
            return out;
        }
        var pts = G.ccPoints({ x: p.cx, y: p.cy }, p.r, { x: q.cx, y: q.cy }, q.r);
        for (i = 0; i < pts.length; i++) {
            var a1 = G.ang({ x: p.cx, y: p.cy }, pts[i]), a2 = G.ang({ x: q.cx, y: q.cy }, pts[i]);
            if ((ext1 || p.full || G.onArc(a1, p.a1, p.a2)) && (q.full || G.onArc(a2, q.a1, q.a2))) out.push(pts[i]);
        }
        return out;
    }

    // ---------- curves ----------
    // Catmull-Rom (centripetal-ish uniform) through fit points
    G.splinePoints = function (pts, closed, steps) {
        steps = steps || 16;
        var out = [], n = pts.length;
        if (n < 2) return pts.slice();
        if (n === 2 && !closed) return pts.slice();
        var get = function (i) {
            if (closed) return pts[(i + n) % n];
            if (i < 0) return { x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y };
            if (i >= n) return { x: 2 * pts[n - 1].x - pts[n - 2].x, y: 2 * pts[n - 1].y - pts[n - 2].y };
            return pts[i];
        };
        var segs = closed ? n : n - 1;
        for (var i = 0; i < segs; i++) {
            var p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
            for (var s = 0; s < steps; s++) {
                var t = s / steps, t2 = t * t, t3 = t2 * t;
                out.push({
                    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
                    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
                });
            }
        }
        out.push(closed ? pts[0] : pts[n - 1]);
        return out;
    };
    G.ellipsePoints = function (e, n) {
        n = n || 96;
        var out = [], c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0);
        var cx = e.c ? e.c.x : e.cx, cy = e.c ? e.c.y : e.cy;
        for (var i = 0; i <= n; i++) {
            var t = TAU * i / n, x = Math.cos(t) * e.rx, y = Math.sin(t) * e.ry;
            out.push({ x: cx + x * c - y * s, y: cy + x * s + y * c });
        }
        return out;
    };
    G.polyArea = function (pts) {
        var a = 0;
        for (var i = 0, n = pts.length; i < n; i++) { var p = pts[i], q = pts[(i + 1) % n]; a += p.x * q.y - q.x * p.y; }
        return a / 2;
    };
    G.polyLength = function (pts, closed) {
        var l = 0;
        for (var i = 1; i < pts.length; i++) l += G.dist(pts[i - 1], pts[i]);
        if (closed && pts.length > 2) l += G.dist(pts[pts.length - 1], pts[0]);
        return l;
    };
    G.pointInPoly = function (p, pts) {
        var inside = false;
        for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            var a = pts[i], b = pts[j];
            if (((a.y > p.y) !== (b.y > p.y)) && (p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x)) inside = !inside;
        }
        return inside;
    };
    G.segRect = function (a, b, r) { // does segment touch rectangle {x1,y1,x2,y2}
        if (G.inRect(a, r) || G.inRect(b, r)) return true;
        var c = [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y1 }, { x: r.x2, y: r.y2 }, { x: r.x1, y: r.y2 }];
        for (var i = 0; i < 4; i++) {
            var q = G.llParams(a, b, c[i], c[(i + 1) % 4]);
            if (q && q.t >= 0 && q.t <= 1 && q.u >= 0 && q.u <= 1) return true;
        }
        return false;
    };
    G.inRect = function (p, r) { return p.x >= r.x1 && p.x <= r.x2 && p.y >= r.y1 && p.y <= r.y2; };

    // affine matrix [a, b, c, d, e, f]: x' = a x + c y + e ; y' = b x + d y + f
    G.mat = {
        identity: function () { return [1, 0, 0, 1, 0, 0]; },
        translate: function (dx, dy) { return [1, 0, 0, 1, dx, dy]; },
        rotate: function (c, a) {
            var co = Math.cos(a), s = Math.sin(a);
            return [co, s, -s, co, c.x - co * c.x + s * c.y, c.y - s * c.x - co * c.y];
        },
        scale: function (c, k) { return [k, 0, 0, k, c.x - k * c.x, c.y - k * c.y]; },
        mirror: function (p1, p2) {
            var a = G.ang(p1, p2), co = Math.cos(2 * a), s = Math.sin(2 * a);
            // reflect about line through p1 with angle a
            return [co, s, s, -co, p1.x - co * p1.x - s * p1.y, p1.y - s * p1.x + co * p1.y];
        },
        apply: function (m, p) { return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }; },
        det: function (m) { return m[0] * m[3] - m[1] * m[2]; }
    };
})(window.G = window.G || {});
