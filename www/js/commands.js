// Xuan CAD commands (AutoCAD names and aliases). Each command is an async function using the App prompts.
(function () {
    'use strict';
    var A = window.EdgeCAD, def = A.define, TAU = G.TAU;
    var mk = function (o) { return A.make(o); };
    var P = function (x, y) { return { x: x, y: y }; };
    var cp = function (p) { return { x: p.x, y: p.y }; };
    var fmt = function (v) { return E.fmt(v); }, len = function (v) { return E.len(v); };

    function ghosts(ents, m) { return ents.map(function (e) { var c = E.transform(E.clone(e), m); c.ghost = false; return c; }); }
    // copies of grouped objects go into new groups of their own (like AutoCAD's copied groups)
    function addAll(list) {
        var map = {}, ids = {}, d = A.doc;
        list.forEach(function (e) {
            var old = e.id;
            if (e.group) {
                if (!map[e.group]) { var g = A.newGroup(); map[e.group] = g.id; }
                e.group = map[e.group];
            }
            delete e.id; A.add(e); if (old != null) ids[old] = e.id;
        });
        // copied joints hold the copied shapes, not the first ones
        list.forEach(function (e) { if (e.type === 'joint') ['a', 'b'].forEach(function (k) { if (e[k] != null && ids[e[k]] != null) e[k] = ids[e[k]]; }); });
        return list;
    }

    // ================= DRAW =================
    def('LINE', ['L'], async function () {
        var first = await A.getPoint('Specify first point');
        if (!first) return;
        var last = first, segs = [], started = false;
        for (;;) {
            var kws = segs.length >= 2 ? ['Close', 'Undo'] : (segs.length ? ['Undo'] : []);
            var p = await A.getPoint('Specify next point', { base: last, keywords: kws, equal: [], preview: function (c) { return [mk({ type: 'line', a: last, b: c })]; } });
            if (!p) break;
            if (p.kw === 'Undo') { var u = segs.pop(); if (u) { A.remove(u); last = u.a; } else last = first; continue; }
            if (!started) { A.snapshot(); started = true; }
            if (p.kw === 'Close') { segs.push(A.add(mk({ type: 'line', a: cp(last), b: cp(first) }))); break; }
            segs.push(A.add(mk({ type: 'line', a: cp(last), b: cp(p) })));
            last = p;
        }
    }, { label: 'LINE' });

    def('PLINE', ['PL', 'POLYLINE'], async function () {
        var first = await A.getPoint('Specify start point');
        if (!first) return;
        var pts = [cp(first)], closed = false;
        for (;;) {
            var kws = pts.length >= 3 ? ['Close', 'Undo'] : (pts.length > 1 ? ['Undo'] : []);
            var p = await A.getPoint('Specify next point', {
                base: pts[pts.length - 1], keywords: kws, equal: pts,
                preview: function (c) { return [mk({ type: 'pline', pts: pts.concat([cp(c)]), closed: false })]; }
            });
            if (!p) break;
            if (p.kw === 'Undo') { if (pts.length > 1) pts.pop(); continue; }
            if (p.kw === 'Close') { closed = true; break; }
            pts.push(cp(p));
        }
        if (pts.length < 2) return;
        A.snapshot();
        A.add(mk({ type: 'pline', pts: pts, closed: closed }));
    });

    async function circleCenter(c) {
        var r = await A.getNumber('Specify radius of circle or [Diameter]', {
            base: c, keywords: ['Diameter'], def: A.lastRadius,
            preview: function (q) { return [mk({ type: 'circle', c: c, r: Math.max(1e-9, G.dist(c, q)) })]; }
        });
        if (r && r.kw) {
            r = await A.getNumber('Specify diameter of circle', { base: c, def: A.lastRadius ? A.lastRadius * 2 : null, preview: function (q) { return [mk({ type: 'circle', c: c, r: G.dist(c, q) / 2 })]; } });
            if (r != null) r /= 2;
        }
        if (!r || r <= 0) return;
        A.lastRadius = r;
        A.snapshot();
        A.add(mk({ type: 'circle', c: cp(c), r: r }));
    }
    async function circle2p(a) {
        a = a || await A.getPoint('Specify first end point of circle\'s diameter');
        if (!a) return;
        var b = await A.getPoint('Specify second end point of circle\'s diameter', { base: a, preview: function (q) { return [mk({ type: 'circle', c: G.mid(a, q), r: G.dist(a, q) / 2 })]; } });
        if (!b || G.dist(a, b) < 1e-9) return;
        A.snapshot();
        A.add(mk({ type: 'circle', c: G.mid(a, b), r: G.dist(a, b) / 2 }));
    }
    async function circle3p(a) {
        a = a || await A.getPoint('Specify first point on circle');
        if (!a) return;
        var b = await A.getPoint('Specify second point on circle', { base: a });
        if (!b) return;
        var c = await A.getPoint('Specify third point on circle', {
            preview: function (q) { var o = G.circle3(a, b, q); return o ? [mk({ type: 'circle', c: P(o.x, o.y), r: o.r })] : []; }
        });
        if (!c) return;
        var o = G.circle3(a, b, c);
        if (!o) { A.log('The three points are in a line', 'warn'); return; }
        A.snapshot();
        A.add(mk({ type: 'circle', c: P(o.x, o.y), r: o.r }));
    }
    def('CIRCLE', ['C'], async function () {
        var c = await A.getPoint('Specify center point for circle or [3P/2P]', { keywords: ['3P', '2P'] });
        if (!c) return;
        if (c.kw === '3P') return circle3p();
        if (c.kw === '2P') return circle2p();
        return circleCenter(c);
    });
    def('CIRCLE2P', [], function () { return circle2p(); }, { label: 'CIRCLE 2P' });
    def('CIRCLE3P', [], function () { return circle3p(); }, { label: 'CIRCLE 3P' });
    def('CIRCLECD', [], async function () {
        var c = await A.getPoint('Specify center point for circle');
        if (!c) return;
        var d = await A.getNumber('Specify diameter of circle', { base: c, preview: function (q) { return [mk({ type: 'circle', c: c, r: G.dist(c, q) / 2 })]; } });
        if (!d) return;
        A.snapshot(); A.add(mk({ type: 'circle', c: cp(c), r: d / 2 }));
    }, { label: 'CIRCLE Center, Diameter' });

    async function arc3(a) {
        a = a || await A.getPoint('Specify start point of arc or [Center]', { keywords: ['Center'] });
        if (!a) return;
        if (a.kw) return arcCSE();
        var b = await A.getPoint('Specify second point of arc', { base: a });
        if (!b) return;
        var c = await A.getPoint('Specify end point of arc', {
            preview: function (q) { var o = G.arc3(a, b, q); return o ? [mk({ type: 'arc', c: P(o.cx, o.cy), r: o.r, a1: o.a1, a2: o.a2 })] : []; }
        });
        if (!c) return;
        var o = G.arc3(a, b, c);
        if (!o) { A.log('The three points are in a line', 'warn'); return; }
        A.snapshot();
        A.add(mk({ type: 'arc', c: P(o.cx, o.cy), r: o.r, a1: o.a1, a2: o.a2 }));
    }
    async function arcFrom(s, c) {
        var r = G.dist(c, s), a1 = G.ang(c, s);
        var e = await A.getPoint('Specify end point of arc (counter-clockwise)', {
            base: c, preview: function (q) { return [mk({ type: 'arc', c: c, r: r, a1: a1, a2: G.ang(c, q) })]; }
        });
        if (!e) return;
        A.snapshot();
        A.add(mk({ type: 'arc', c: cp(c), r: r, a1: a1, a2: G.ang(c, e) }));
    }
    async function arcCSE() {
        var c = await A.getPoint('Specify center point of arc');
        if (!c) return;
        var s = await A.getPoint('Specify start point of arc', { base: c });
        if (!s) return;
        return arcFrom(s, c);
    }
    def('ARC', ['A'], function () { return arc3(); });
    def('ARCSCE', [], async function () {
        var s = await A.getPoint('Specify start point of arc');
        if (!s) return;
        var c = await A.getPoint('Specify center point of arc', { base: s });
        if (!c) return;
        return arcFrom(s, c);
    }, { label: 'ARC Start, Center, End' });
    def('ARCCSE', [], function () { return arcCSE(); }, { label: 'ARC Center, Start, End' });

    def('RECTANG', ['REC', 'RECTANGLE'], async function () {
        var a = await A.getPoint('Specify first corner point');
        if (!a) return;
        var rect = function (b) { return mk({ type: 'pline', closed: true, pts: [cp(a), P(b.x, a.y), cp(b), P(a.x, b.y)] }); };
        var b = await A.getPoint('Specify other corner point (or type @width,height)', { base: a, rubber: false, ortho: false, sides: true, preview: function (q) { return [rect(q)]; } });
        if (!b || Math.abs(b.x - a.x) < 1e-9 || Math.abs(b.y - a.y) < 1e-9) return;
        A.snapshot(); A.add(rect(b));
    });

    def('POLYGON', ['POL'], async function () {
        var n = await A.getNumber('Enter number of sides', { plain: true, def: A.settings.polygonSides });
        if (!n) return;
        n = Math.max(3, Math.min(1024, Math.round(n)));
        A.settings.polygonSides = n; A.saveSettings();
        var c = await A.getPoint('Specify center of polygon');
        if (!c) return;
        var mode = await A.getKeyword('Enter an option', ['Inscribed', 'Circumscribed'], A.polyMode || 'Inscribed');
        if (!mode) return;
        A.polyMode = mode.kw;
        var make = function (q) {
            var r = G.dist(c, q), a0 = G.ang(c, q), pts = [];
            if (A.polyMode === 'Circumscribed') { r = r / Math.cos(Math.PI / n); a0 += Math.PI / n; }
            for (var i = 0; i < n; i++) pts.push(G.polar(c, a0 + i * TAU / n, r));
            return mk({ type: 'pline', closed: true, pts: pts });
        };
        var q = await A.getPoint('Specify radius of circle (point or distance)', { base: c, preview: function (p) { return [make(p)]; } });
        if (!q || G.dist(c, q) < 1e-9) return;
        A.snapshot(); A.add(make(q));
    });

    def('ELLIPSE', ['EL'], async function () {
        var c = await A.getPoint('Specify center of ellipse');
        if (!c) return;
        var a = await A.getPoint('Specify endpoint of axis', { base: c, preview: function (q) { return [mk({ type: 'line', a: c, b: q })]; } });
        if (!a) return;
        var rx = G.dist(c, a), rot = G.ang(c, a);
        if (rx < 1e-9) return;
        var ry = await A.getNumber('Specify distance to other axis', {
            base: c, preview: function (q) { return [mk({ type: 'ellipse', c: c, rx: rx, ry: Math.max(1e-6, Math.abs(G.dot(G.sub(q, c), { x: -Math.sin(rot), y: Math.cos(rot) }))), rot: rot })]; }
        });
        if (!ry) return;
        A.snapshot(); A.add(mk({ type: 'ellipse', c: cp(c), rx: rx, ry: ry, rot: rot }));
    });

    def('SPLINE', ['SPL'], async function () {
        var first = await A.getPoint('Specify first point');
        if (!first) return;
        var pts = [cp(first)], closed = false;
        for (;;) {
            var p = await A.getPoint('Enter next point', {
                base: pts[pts.length - 1], rubber: false, keywords: pts.length >= 3 ? ['Close', 'Undo'] : ['Undo'],
                preview: function (c) { return [mk({ type: 'spline', pts: pts.concat([cp(c)]), closed: false })]; }
            });
            if (!p) break;
            if (p.kw === 'Undo') { if (pts.length > 1) pts.pop(); continue; }
            if (p.kw === 'Close') { closed = true; break; }
            pts.push(cp(p));
        }
        if (pts.length < 2) return;
        A.snapshot(); A.add(mk({ type: 'spline', pts: pts, closed: closed }));
    });

    def('POINT', ['PO'], async function () {
        var started = false;
        for (;;) {
            var p = await A.getPoint('Specify a point (Enter to finish)');
            if (!p) return;
            if (!started) { A.snapshot(); started = true; }
            A.add(mk({ type: 'point', p: cp(p) }));
        }
    });

    var closedFilter = function (e) { return !!E.loop(e) || e.type === 'circle' || e.type === 'ellipse'; };
    def('HATCH', ['H', 'BHATCH'], async function () {
        var sel = await A.getSelection('Select closed boundaries (circles, ellipses, closed polylines)', { filter: closedFilter });
        if (!sel) return;
        var pats = ['ANSI31', 'Solid', 'Grid', 'Cross', 'Dots', 'Brick'];
        var cur = A.settings.hatchPattern === 'SOLID' ? 'Solid' : pats.filter(function (x) { return x.toUpperCase() === A.settings.hatchPattern; })[0] || 'ANSI31';
        var pat = await A.getKeyword('Hatch pattern', pats, cur);
        if (!pat) return;
        var size = A.human.size('hatchScale'), scale = size;
        if (pat.kw !== 'Solid') {
            scale = await A.getNumber('Pattern scale', { plain: true, def: size });
            if (!scale) return;
        }
        A.settings.hatchPattern = pat.kw.toUpperCase(); if (scale !== size) A.settings.hatchScale = scale; A.saveSettings();
        var loops = sel.map(E.loop).filter(Boolean).map(function (l) { return l.map(cp); });
        A.snapshot();
        A.add(mk({ type: 'hatch', loops: loops, pattern: A.settings.hatchPattern, scale: scale, angle: 0 }));
    });

    def('TEXT', ['DT', 'DTEXT', 'T', 'MTEXT', 'MT'], async function () {
        var p = await A.getPoint('Specify start point of text');
        if (!p) return;
        var size = A.human.size('textH'), h = await A.getNumber('Specify height', { def: size, base: p });
        if (!h) return;
        var rot = await A.getNumber('Specify rotation angle of text', { def: 0, base: p, angleMode: true });
        if (rot == null) return;
        if (h !== size) { A.settings.textH = h; A.saveSettings(); }
        var line = 0, started = false;
        for (;;) {
            var t = await A.getString('Enter text (Enter on an empty line to finish)', { keyboard: true });
            if (!t) return;
            if (!started) { A.snapshot(); started = true; }
            var at = G.polar(p, G.rad(rot) - Math.PI / 2, line * h * 1.6);
            A.add(mk({ type: 'text', p: at, h: h, rot: G.rad(rot), text: t }));
            line++;
        }
    });

    async function dimTwoPoint(kind) {
        var p1 = await A.getPoint('Specify first extension line origin');
        if (!p1) return;
        var p2 = await A.getPoint('Specify second extension line origin', { base: p1 });
        if (!p2) return;
        var size = A.human.size('dimH');
        var dim = function (o) { return mk({ type: 'dim', kind: kind, p1: cp(p1), p2: cp(p2), o: cp(o), h: size }); };
        var o = await A.getPoint('Specify dimension line location', { preview: function (q) { return [dim(q)]; }, osnap: false });
        if (!o) return;
        A.snapshot(); A.add(dim(o));
        A.log('Dimension text = ' + E.dimGeom(dim(o)).text.str);
    }
    def('DIMLINEAR', ['DLI', 'DIM'], function () { return dimTwoPoint('linear'); });
    def('DIMALIGNED', ['DAL'], function () { return dimTwoPoint('aligned'); });
    async function dimRad(kind) {
        var s = await A.getEntity('Select arc or circle', { filter: function (e) { return e.type === 'circle' || e.type === 'arc'; } });
        if (!s) return;
        var c = s.e.c, r = s.e.r;
        var size = A.human.size('dimH');
        var dim = function (o) { return mk({ type: 'dim', kind: kind, p1: cp(c), p2: G.polar(c, G.ang(c, o), r), r: r, o: cp(o), h: size }); };
        var o = await A.getPoint('Specify dimension line location', { preview: function (q) { return [dim(q)]; }, osnap: false });
        if (!o) return;
        A.snapshot(); A.add(dim(o));
    }
    def('DIMRADIUS', ['DRA'], function () { return dimRad('radius'); });
    def('DIMDIAMETER', ['DDI'], function () { return dimRad('diameter'); });

    // ================= MODIFY =================
    def('MOVE', ['M'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var b = await A.getPoint('Specify base point (or type a displacement like @10,0)');
        if (!b) return;
        var d = await A.getPoint('Specify second point', { base: b, exclude: sel, preview: function (q) { return ghosts(sel, G.mat.translate(q.x - b.x, q.y - b.y)); } });
        if (!d) return;
        A.snapshot();
        sel.forEach(function (e) { E.transform(e, G.mat.translate(d.x - b.x, d.y - b.y)); });
        A.changed();
    });

    def('COPY', ['CO', 'CP'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var b = await A.getPoint('Specify base point');
        if (!b) return;
        var started = false;
        for (;;) {
            var d = await A.getPoint('Specify second point (Enter to finish)', { base: b, preview: function (q) { return ghosts(sel, G.mat.translate(q.x - b.x, q.y - b.y)); } });
            if (!d) return;
            if (!started) { A.snapshot(); started = true; }
            addAll(ghosts(sel, G.mat.translate(d.x - b.x, d.y - b.y)));
        }
    });

    def('ROTATE', ['RO'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var b = await A.getPoint('Specify base point');
        if (!b) return;
        var copy = false, a;
        for (;;) {
            a = await A.getNumber('Specify rotation angle or [Copy]' + (copy ? ' (copy on)' : ''), {
                base: b, angleMode: true, keywords: ['Copy'], def: A.lastRot || 0,
                preview: function (q) { return ghosts(sel, G.mat.rotate(b, G.ang(b, q))); }
            });
            if (a && a.kw) { copy = !copy; A.log(copy ? 'Rotating a copy of the selected objects' : 'Copy off'); continue; }
            break;
        }
        if (a == null) return;
        A.lastRot = a;
        A.snapshot();
        var m = G.mat.rotate(b, G.rad(a));
        if (copy) addAll(ghosts(sel, m)); else { sel.forEach(function (e) { E.transform(e, m); }); A.changed(); }
    });

    def('SCALE', ['SC'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var b = await A.getPoint('Specify base point');
        if (!b) return;
        var copy = false, k;
        for (;;) {
            k = await A.getNumber('Specify scale factor or [Copy]' + (copy ? ' (copy on)' : ''), {
                base: b, plain: true, keywords: ['Copy'], def: A.lastScale || 1,
                preview: function (q) { var f = G.dist(b, q) / (A.scaleRef || 1); return f > 1e-9 ? ghosts(sel, G.mat.scale(b, f)) : []; }
            });
            if (k && k.kw) { copy = !copy; continue; }
            break;
        }
        if (!k || k <= 0) return;
        A.lastScale = k;
        A.snapshot();
        var m = G.mat.scale(b, k);
        if (copy) addAll(ghosts(sel, m)); else { sel.forEach(function (e) { E.transform(e, m); }); A.changed(); }
    });

    def('MIRROR', ['MI'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var a = await A.getPoint('Specify first point of mirror line');
        if (!a) return;
        var b = await A.getPoint('Specify second point of mirror line', { base: a, preview: function (q) { return G.dist(a, q) > 1e-9 ? ghosts(sel, G.mat.mirror(a, q)) : []; } });
        if (!b || G.dist(a, b) < 1e-9) return;
        var del = await A.getKeyword('Erase source objects?', ['No', 'Yes'], 'No');
        if (!del) return;
        A.snapshot();
        var m = G.mat.mirror(a, b);
        if (del.kw === 'Yes') { sel.forEach(function (e) { E.transform(e, m); }); A.changed(); } else addAll(ghosts(sel, m));
    });

    def('STRETCH', ['S'], async function () {
        A.clearSel();
        var c1 = await A.getPoint('Select objects to stretch: first corner of crossing window', { osnap: false });
        if (!c1) return;
        var winPreview = function (q) { return [mk({ type: 'pline', closed: true, pts: [cp(c1), P(q.x, c1.y), cp(q), P(c1.x, q.y)], ghost: true, color: '#2ee66b' })]; };
        var c2 = await A.getPoint('Specify opposite corner', { osnap: false, rubber: false, preview: winPreview });
        if (!c2) return;
        var R = { x1: Math.min(c1.x, c2.x), y1: Math.min(c1.y, c2.y), x2: Math.max(c1.x, c2.x), y2: Math.max(c1.y, c2.y) };
        var targets = A.doc.ents.filter(function (e) { return A.pickable(e) && E.crosses(e, R); });
        if (!targets.length) { A.log('No objects in the window'); return; }
        A.setSel(targets);
        var b = await A.getPoint('Specify base point');
        if (!b) { A.clearSel(); return; }
        var apply = function (list, dx, dy) {
            return list.map(function (e0) {
                var e = E.clone(e0), m = G.mat.translate(dx, dy);
                if (E.inWindow(e, R)) return E.transform(e, m);
                var mv = function (p) { if (G.inRect(p, R)) { p.x += dx; p.y += dy; } };
                switch (e.type) {
                    case 'line': mv(e.a); mv(e.b); break;
                    case 'pline': case 'spline': e.pts.forEach(mv); break;
                    case 'dim': mv(e.p1); mv(e.p2); mv(e.o); break;
                    case 'circle': case 'ellipse': if (G.inRect(e.c, R)) E.transform(e, m); break;
                    case 'point': mv(e.p); break;
                    case 'text': if (G.inRect(e.p, R)) E.transform(e, m); break;
                    case 'arc':
                        var s = G.polar(e.c, e.a1, e.r), en = G.polar(e.c, e.a2, e.r), mid = G.polar(e.c, e.a1 + G.sweep(e.a1, e.a2) / 2, e.r);
                        mv(s); mv(en);
                        var o = G.arc3(s, mid, en);
                        if (o) { e.c = P(o.cx, o.cy); e.r = o.r; e.a1 = o.a1; e.a2 = o.a2; }
                        break;
                }
                return e;
            });
        };
        var d = await A.getPoint('Specify second point', { base: b, preview: function (q) { return apply(targets, q.x - b.x, q.y - b.y); } });
        A.clearSel();
        if (!d) return;
        A.snapshot();
        var res = apply(targets, d.x - b.x, d.y - b.y);
        targets.forEach(function (e, i) { var id = e.id; Object.keys(e).forEach(function (k) { delete e[k]; }); Object.assign(e, res[i]); e.id = id; });
        A.changed();
    });

    def('OFFSET', ['O'], async function () {
        var d = await A.getNumber('Specify offset distance', { def: A.settings.offsetD });
        if (!d || d <= 0) return;
        A.settings.offsetD = d; A.saveSettings();
        for (;;) {
            var s = await A.getEntity('Select object to offset (Enter to finish)', { filter: function (e) { return ['line', 'circle', 'arc', 'pline', 'ellipse', 'spline'].indexOf(e.type) >= 0; } });
            if (!s) return;
            A.setSel([s.e]);
            var side = await A.getPoint('Specify point on side to offset', { osnap: false, preview: function (q) { var o = M.offset(s.e, d, q); return o ? [o] : []; } });
            A.clearSel();
            if (!side) return;
            var o = M.offset(s.e, d, side);
            if (!o) { A.log('Cannot offset to that side by that distance', 'warn'); continue; }
            A.snapshot(); A.add(o);
        }
    });

    function others() { return A.doc.ents.filter(A.visible); }
    def('TRIM', ['TR'], async function () {
        A.log('Quick mode: every object is a cutting edge. Tap the part to remove.');
        for (;;) {
            var s = await A.getEntity('Select object to trim (Enter to finish)', { cut: function (e, p) { return M.trim(e, p, others()).cut; } });
            if (!s) return;
            A.applyResult(M.trim(s.e, s.p, others()));
        }
    });
    def('EXTEND', ['EX'], async function () {
        A.log('Quick mode: every object is a boundary edge. Tap near the end to extend.');
        for (;;) {
            var s = await A.getEntity('Select object to extend (Enter to finish)');
            if (!s) return;
            A.applyResult(M.extend(s.e, s.p, others()));
        }
    });

    def('FILLET', ['F'], async function () {
        for (;;) {
            var s = await A.getEntity('Select first object or [Radius/Polyline]  (radius = ' + len(A.settings.filletR) + ')', { keywords: ['Radius', 'Polyline'] });
            if (!s) return;
            if (s.kw === 'Radius') {
                var r = await A.getNumber('Specify fillet radius', { def: A.settings.filletR });
                if (r != null && r >= 0) { A.settings.filletR = r; A.saveSettings(); }
                continue;
            }
            if (s.kw === 'Polyline') {
                var pl = await A.getEntity('Select 2D polyline', { filter: function (e) { return e.type === 'pline'; } });
                if (!pl) return;
                var res = M.plineCorners(pl.e, 'f', A.settings.filletR);
                if (A.applyResult(res)) A.log(res.count + ' corners filleted');
                return;
            }
            A.setSel([s.e]);
            var t = await A.getEntity('Select second object', { filter: function (e) { return e !== s.e; } });
            A.clearSel();
            if (!t) return;
            A.applyResult(M.fillet(s.e, s.p, t.e, t.p, A.settings.filletR));
            return;
        }
    });
    def('CHAMFER', ['CHA'], async function () {
        for (;;) {
            var s = await A.getEntity('Select first line or [Distance/Polyline]  (d1 = ' + len(A.settings.chamferD1) + ', d2 = ' + len(A.settings.chamferD2) + ')', { keywords: ['Distance', 'Polyline'] });
            if (!s) return;
            if (s.kw === 'Distance') {
                var d1 = await A.getNumber('Specify first chamfer distance', { def: A.settings.chamferD1 });
                if (d1 == null) continue;
                var d2 = await A.getNumber('Specify second chamfer distance', { def: d1 });
                if (d2 == null) continue;
                A.settings.chamferD1 = d1; A.settings.chamferD2 = d2; A.saveSettings();
                continue;
            }
            if (s.kw === 'Polyline') {
                var pl = await A.getEntity('Select 2D polyline', { filter: function (e) { return e.type === 'pline'; } });
                if (!pl) return;
                var res = M.plineCorners(pl.e, 'c', [A.settings.chamferD1, A.settings.chamferD2]);
                if (A.applyResult(res)) A.log(res.count + ' corners chamfered');
                return;
            }
            A.setSel([s.e]);
            var t = await A.getEntity('Select second line', { filter: function (e) { return e !== s.e; } });
            A.clearSel();
            if (!t) return;
            A.applyResult(M.chamfer(s.e, s.p, t.e, t.p, A.settings.chamferD1, A.settings.chamferD2));
            return;
        }
    });

    def('ARRAYRECT', ['AR', 'ARRAY'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var b = A.extents(sel), w = (b.x2 - b.x1) || 10, h = (b.y2 - b.y1) || 10;
        var cols = await A.getNumber('Enter the number of columns', { plain: true, def: A.arrCols || 4 }); if (!cols) return;
        var rows = await A.getNumber('Enter the number of rows', { plain: true, def: A.arrRows || 3 }); if (!rows) return;
        cols = Math.max(1, Math.round(cols)); rows = Math.max(1, Math.round(rows));
        var preview = function (dx, dy) {
            var out = [];
            for (var i = 0; i < cols; i++) for (var j = 0; j < rows; j++) if (i || j) out = out.concat(ghosts(sel, G.mat.translate(i * dx, j * dy)));
            return out.length > 2000 ? out.slice(0, 2000) : out;
        };
        var dx = await A.getNumber('Specify the distance between columns', { def: A.arrDx || +(w * 1.5).toFixed(4), base: P(b.x1, b.y1), preview: function (q) { return preview(q.x - b.x1, A.arrDy || h * 1.5); } });
        if (dx == null) return;
        var dy = await A.getNumber('Specify the distance between rows', { def: A.arrDy || +(h * 1.5).toFixed(4), base: P(b.x1, b.y1), preview: function (q) { return preview(dx, q.y - b.y1); } });
        if (dy == null) return;
        A.arrCols = cols; A.arrRows = rows; A.arrDx = dx; A.arrDy = dy;
        A.snapshot();
        addAll(preview(dx, dy));
        A.log('Array created: ' + cols + ' columns x ' + rows + ' rows');
    });
    def('ARRAYPOLAR', ['ARPO'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var c = await A.getPoint('Specify center point of array');
        if (!c) return;
        var n = await A.getNumber('Enter number of items', { plain: true, def: A.polN || 6 }); if (!n) return;
        n = Math.max(2, Math.round(n));
        var fill = await A.getNumber('Specify the angle to fill (+ = counter-clockwise)', { plain: true, def: A.polFill || 360 }); if (fill == null) return;
        var rotItems = await A.getKeyword('Rotate items as they are copied?', ['Yes', 'No'], 'Yes'); if (!rotItems) return;
        A.polN = n; A.polFill = fill;
        var step = Math.abs(fill) >= 360 ? TAU / n : G.rad(fill) / (n - 1);
        var b = A.extents(sel), bc = P((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2);
        A.snapshot();
        for (var i = 1; i < n; i++) {
            var m = rotItems.kw === 'Yes' ? G.mat.rotate(c, step * i) : (function () { var q = G.rot(bc, c, step * i); return G.mat.translate(q.x - bc.x, q.y - bc.y); })();
            addAll(ghosts(sel, m));
        }
        A.log('Polar array: ' + n + ' items');
    });

    def('ERASE', ['E', 'DELETE'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        A.snapshot();
        sel.forEach(A.remove);
        A.log(sel.length + ' erased');
    });
    def('EXPLODE', ['X'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var n = 0, started = false;
        sel.forEach(function (e) {
            var parts = E.explode(e);
            if (!parts) return;
            if (!started) { A.snapshot(); started = true; }
            A.remove(e); parts.forEach(function (p) { A.add(p); }); n++;
        });
        A.log(n ? n + ' exploded' : 'Nothing to explode (polylines, dimensions and splines explode)');
    });
    def('JOIN', ['J'], async function () {
        var sel = await A.getSelection('Select lines, arcs and polylines to join');
        if (!sel) return;
        var r = M.join(sel, Math.max(1e-6, 2 / A.doc.view.scale));
        if (A.applyResult(r)) A.log(r.count + ' objects joined into 1 polyline');
    });
    def('BREAKATPOINT', ['BR', 'BREAK', 'BRP'], async function () {
        var s = await A.getEntity('Select object to break');
        if (!s) return;
        A.setSel([s.e]);
        var p = await A.getPoint('Specify break point');
        A.clearSel();
        if (!p) return;
        A.applyResult(M.breakAt(s.e, p));
    }, { label: 'BREAK AT POINT' });

    def('MATCHPROP', ['MA', 'PAINTER'], async function () {
        var s = await A.getEntity('Select source object');
        if (!s) return;
        var src = s.e;
        A.setSel([src]);
        for (;;) {
            var t = await A.getEntity('Select destination object (Enter to finish)', { filter: function (e) { return e !== src; } });
            if (!t) break;
            A.snapshot();
            t.e.layer = src.layer; t.e.color = src.color; t.e.lw = src.lw; t.e.lt = src.lt;
            if (src.type === t.e.type && src.type === 'text') t.e.h = src.h;
            if (src.type === 'hatch' && t.e.type === 'hatch') { t.e.pattern = src.pattern; t.e.scale = src.scale; }
            A.changed();
        }
        A.clearSel();
    });

    // grip editing: stretch, or cycle into Move / Rotate / Scale / Mirror like AutoCAD
    def('GRIP', [], async function (gh) {
        var e = gh.e, g = gh.g, sel = A.selected();
        var p = await A.ask('gripdest', 'Specify stretch point or [Move/Rotate/Scale/Mirror]', {
            base: g.p, exclude: [e], keywords: ['Move', 'Rotate', 'Scale', 'Mirror'],
            preview: function (q) { var c = E.clone(e); E.setGrip(c, g, q); return [c]; }
        });
        A.hotGrip = null;
        if (!p) return;
        var b = g.p, m, q;
        if (p.kw === 'Move') {
            q = await A.getPoint('Specify move point', { base: b, preview: function (x) { return ghosts(sel, G.mat.translate(x.x - b.x, x.y - b.y)); } });
            if (!q) return; m = G.mat.translate(q.x - b.x, q.y - b.y);
        } else if (p.kw === 'Rotate') {
            var a = await A.getNumber('Specify rotation angle', { base: b, angleMode: true, preview: function (x) { return ghosts(sel, G.mat.rotate(b, G.ang(b, x))); } });
            if (a == null) return; m = G.mat.rotate(b, G.rad(a));
        } else if (p.kw === 'Scale') {
            var k = await A.getNumber('Specify scale factor', { plain: true, base: b, def: 1, preview: function (x) { var f = G.dist(b, x); return f > 1e-9 ? ghosts(sel, G.mat.scale(b, f)) : []; } });
            if (!k) return; m = G.mat.scale(b, k);
        } else if (p.kw === 'Mirror') {
            q = await A.getPoint('Specify second point of mirror line', { base: b, preview: function (x) { return G.dist(b, x) > 1e-9 ? ghosts(sel, G.mat.mirror(b, x)) : []; } });
            if (!q || G.dist(b, q) < 1e-9) return; m = G.mat.mirror(b, q);
        }
        A.snapshot();
        if (m) sel.forEach(function (x) { E.transform(x, m); });
        else E.setGrip(e, g, p);
        A.changed();
    }, { label: 'Grip edit' });

    // ================= GROUPS (AutoCAD GROUP / UNGROUP / GROUPEDIT / PICKSTYLE) =================
    A.newGroup = function (name) {
        var d = A.doc;
        d.groups = d.groups || []; d.nextGroup = d.nextGroup || 1;
        var n = d.nextGroup++;
        while (d.groups.some(function (g) { return g.id === 'g' + n; })) n = d.nextGroup++;
        var g = { id: 'g' + n, name: name || ('Group' + n) };
        d.groups.push(g);
        return g;
    };
    def('GROUP', ['G'], async function () {
        var sel = await A.getSelection('Select objects to group');
        if (!sel) return;
        if (sel.length < 2) { A.log('Select at least two objects to make a group', 'warn'); return; }
        A.snapshot();
        var g = A.newGroup();
        sel.forEach(function (e) { e.group = g.id; });
        A.changed();
        A.setSel(sel);
        A.log('Group "' + g.name + '" created with ' + sel.length + ' objects');
    }, { label: 'GROUP' });
    def('UNGROUP', ['UNG'], async function () {
        var sel = await A.getSelection('Select a group to ungroup', { filter: function (e) { return !!e.group; } });
        if (!sel) return;
        var names = {};
        A.snapshot();
        sel.forEach(function (e) { var g = A.group(e.group); if (g) names[g.name] = 1; delete e.group; });
        A.changed();
        A.log('Ungrouped: ' + Object.keys(names).join(', '));
    }, { label: 'UNGROUP' });
    def('GROUPEDIT', ['GE'], async function () {
        var s = await A.getEntity('Select a group', { filter: function (e) { return !!e.group; } });
        if (!s) return;
        var g = A.group(s.e.group);
        A.setSel(A.groupMembers(g.id));
        var k = await A.getKeyword('Group "' + g.name + '"', ['Add', 'Remove', 'Rename'], 'Add');
        A.clearSel();
        if (!k) return;
        if (k.kw === 'Rename') {
            var nm = await A.getString('New group name', { def: g.name });
            if (nm) { A.snapshot(); g.name = nm; A.changed(); A.log('Renamed to "' + nm + '"'); }
            return;
        }
        var was = A.settings.groupSel; A.settings.groupSel = false; // pick single objects while editing
        try {
            var list = await A.getSelection(k.kw === 'Add' ? 'Select objects to add' : 'Select objects to remove', { fresh: true, filter: k.kw === 'Remove' ? function (e) { return e.group === g.id; } : null });
            if (!list) return;
            A.snapshot();
            list.forEach(function (e) { if (k.kw === 'Add') e.group = g.id; else delete e.group; });
            A.changed();
            A.log(list.length + (k.kw === 'Add' ? ' added to "' : ' removed from "') + g.name + '"');
        } finally { A.settings.groupSel = was; }
    }, { label: 'GROUP EDIT' });
    def('GROUPSEL', ['PICKSTYLE'], function () {
        A.settings.groupSel = !A.settings.groupSel; A.saveSettings(); A.redraw();
        A.log('Group selection ' + (A.settings.groupSel ? 'on: picking one object selects its whole group' : 'off: objects in groups are picked one at a time'));
        A.emit('settings');
    }, { instant: true, label: 'Group Selection On/Off' });

    // ================= UTILITIES =================
    def('DIST', ['DI', 'MEASUREGEOM', 'MEA'], async function () {
        var a = await A.getPoint('Specify first point');
        if (!a) return;
        var b = await A.getPoint('Specify second point', { base: a });
        if (!b) return;
        var msg = 'Distance = ' + len(G.dist(a, b)) + ',  Angle = ' + fmt(G.deg(G.normA(G.ang(a, b)))) + '\u00b0,  Delta X = ' + len(b.x - a.x) + ',  Delta Y = ' + len(b.y - a.y);
        A.log(msg); A.toast(msg);
    });
    def('AREA', ['AA'], async function () {
        var s = await A.getEntity('Select a closed object (circle, ellipse, closed polyline, hatch)');
        if (!s) return;
        var r = E.area(s.e);
        if (!r) { A.log('That object is not closed', 'warn'); return; }
        var msg = 'Area = ' + E.sq(r.area) + (r.perim ? ',  Perimeter = ' + len(r.perim) : '');
        A.log(msg); A.toast(msg);
    });
    def('ID', [], async function () {
        var p = await A.getPoint('Specify point');
        if (!p) return;
        var msg = 'X = ' + len(p.x) + '   Y = ' + len(p.y);
        A.log(msg); A.toast(msg);
    });
    def('SELECTALL', ['ALL', 'AI_SELALL'], function () {
        A.setSel(A.doc.ents.filter(A.pickable)); A.log(A.doc.sel.length + ' selected');
    }, { instant: true, label: 'Select All' });
    def('UNDO', ['U'], function () { A.undo(); }, { instant: true });
    def('REDO', [], function () { A.redoCmd(); }, { instant: true });

    def('COPYCLIP', ['COPYC'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var b = A.extents(sel);
        A.clipboard = { ents: sel.map(E.clone), base: P(b.x1, b.y1), w: b.x2 - b.x1, h: b.y2 - b.y1 };
        A.setSel(sel);
        A.log(sel.length + ' copied to the clipboard');
    }, { label: 'Copy to clipboard' });
    def('CUTCLIP', ['CUT'], async function () {
        var sel = await A.getSelection();
        if (!sel) return;
        var b = A.extents(sel);
        A.clipboard = { ents: sel.map(E.clone), base: P(b.x1, b.y1), w: b.x2 - b.x1, h: b.y2 - b.y1 };
        A.snapshot();
        sel.forEach(A.remove);
        A.log(sel.length + ' cut to the clipboard');
    }, { label: 'Cut to clipboard' });
    // The copy hangs on the mouse by its middle until a left click puts it down (settings.pasteMove), or lands at once.
    // at: where the right-click menu was opened
    def('PASTECLIP', ['PASTE'], async function (at) {
        var cb = A.clipboard, s = A.settings;
        if (!cb) { A.log('The clipboard is empty', 'warn'); return; }
        var mid = P(cb.base.x + cb.w / 2, cb.base.y + cb.h / 2);
        // moved by whole snap steps, so what was on the grid stays on it
        var steps = function (q, gx, gy) { return P(Math.round((q.x - mid.x) / gx) * gx, Math.round((q.y - mid.y) / gy) * gy); };
        var gy = s.snapEqual ? s.snapSpacing : s.snapY;
        var put = function (d) {
            A.snapshot();
            A.setSel(addAll(ghosts(cb.ents, G.mat.translate(d.x, d.y))));
            A.log(cb.ents.length + ' pasted');
        };
        if (s.pasteMove === false) {
            var q = at || (A.mouse.inside ? A.mouse.w : A.s2w(A.cw / 2, A.ch / 2));
            // (unless a step is so big that it would land away from the mouse)
            put(s.snap && s.snapSpacing > 0 && gy > 0 && Math.max(s.snapSpacing, gy) * A.doc.view.scale < 24 ? steps(q, s.snapSpacing, gy) : G.sub(q, mid));
            return;
        }
        var shift = function (p, hit, w) {
            if (hit && hit.k === 'grid') return s.lenSnap ? steps(w, s.lenSnapStep, s.lenSnapStep) : steps(w, s.snapSpacing, gy);
            return G.sub(p, mid);
        };
        var p = await A.getPoint('Move it into place, then left click', { preview: function (c) { return ghosts(cb.ents, G.mat.translate(shift(c, A.snapHit, A.mouse.w).x, shift(c, A.snapHit, A.mouse.w).y)); } });
        if (!p) return;
        var k = A.lastClick;
        put(k && k.p === p ? shift(p, k.hit, k.w) : G.sub(p, cb.base)); // typed coordinates are for its lower left corner
    }, { label: 'Paste' });

    // ================= VIEW =================
    def('ZOOM', ['Z'], async function () {
        var k = await A.getKeyword('Zoom', ['Extents', 'Window', 'In', 'Out'], 'Extents');
        if (!k) return;
        if (k.kw === 'Extents') A.zoomExtents();
        else if (k.kw === 'In') A.zoomAt(A.cw / 2, A.ch / 2, 1.5);
        else if (k.kw === 'Out') A.zoomAt(A.cw / 2, A.ch / 2, 1 / 1.5);
        else return zoomWindow();
    });
    async function zoomWindow() {
        var a = await A.getPoint('Specify first corner', { osnap: false });
        if (!a) return;
        var b = await A.getPoint('Specify opposite corner', { osnap: false, rubber: false, preview: function (q) { return [mk({ type: 'pline', closed: true, pts: [cp(a), P(q.x, a.y), cp(q), P(a.x, q.y)], ghost: true, color: '#2f7fff' })]; } });
        if (!b) return;
        A.zoomTo({ x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) });
    }
    def('ZOOMWINDOW', ['ZW'], zoomWindow, { label: 'Zoom Window' });
    def('ZOOMEXTENTS', ['ZE'], function () { A.zoomExtents(); }, { instant: true, label: 'Zoom Extents' });
    def('ZOOMIN', [], function () { A.zoomAt(A.cw / 2, A.ch / 2, 1.5); }, { instant: true, label: 'Zoom In' });
    def('ZOOMOUT', [], function () { A.zoomAt(A.cw / 2, A.ch / 2, 1 / 1.5); }, { instant: true, label: 'Zoom Out' });
    def('PAN', ['P'], function () { A.panMode = !A.panMode; A.emit('pan'); A.log(A.panMode ? 'Pan: drag to move the view. Press Esc or Pan again to stop.' : 'Pan off'); }, { instant: true });

    var toggle = function (key, label) {
        return function () { A.settings[key] = !A.settings[key]; A.saveSettings(); A.log(label + ' ' + (A.settings[key] ? 'on' : 'off')); A.redraw(); };
    };
    def('GRID', ['GR'], toggle('grid', 'Grid'), { instant: true });
    def('SNAP', ['SN'], toggle('snap', 'Snap'), { instant: true });
    def('DSETTINGS', ['DS', 'SE'], function () { A.ui.snapSettings(true); }, { instant: true, label: 'Snap Settings' });
    def('UNITS', ['UN', 'DDUNITS'], function () { A.ui.drawingUnits(true); }, { instant: true, label: 'Drawing Units' });
    def('ORTHO', ['OR'], toggle('ortho', 'Ortho'), { instant: true });
    def('AXISNEAR', ['POLAR'], function () { A.setAxisMode(A.axisMode() === 'near' ? 'free' : 'near'); A.log('Snap near X and Y ' + (A.axisMode() === 'near' ? 'on' : 'off')); }, { instant: true, label: 'Snap Near X and Y' });
    def('AXISFREE', [], function () { A.setAxisMode('free'); A.log('Lines go any way'); }, { instant: true, label: 'Free Lines' });
    def('OSNAP', ['OS'], toggle('osnap', 'Object snap'), { instant: true });
    def('LWDISPLAY', ['LWT', 'LW'], toggle('lwt', 'Lineweight display'), { instant: true });

    // ================= LAYERS =================
    def('LAYMCUR', [], async function () {
        var s = await A.getEntity('Select object whose layer will become current');
        if (!s) return;
        A.doc.cur.layer = s.e.layer; A.emit('layers'); A.log('"' + s.e.layer + '" is now the current layer');
    }, { label: 'Make Object\'s Layer Current' });
    def('LAYMCH', [], async function () {
        var sel = await A.getSelection('Select objects to move to the current layer');
        if (!sel) return;
        A.snapshot(); sel.forEach(function (e) { e.layer = A.doc.cur.layer; }); A.changed();
        A.log(sel.length + ' moved to layer "' + A.doc.cur.layer + '"');
    }, { label: 'Change to Current Layer' });
    def('LAYOFF', [], async function () {
        var s = await A.getEntity('Select an object on the layer to turn off');
        if (!s) return;
        if (s.e.layer === A.doc.cur.layer) { A.log('The current layer cannot be turned off', 'warn'); return; }
        A.snapshot(); A.layer(s.e.layer).on = false; A.changed(); A.emit('layers');
    }, { label: 'Layer Off' });
    def('LAYON', [], function () {
        A.snapshot(); A.doc.layers.forEach(function (l) { l.on = true; }); A.changed(); A.emit('layers'); A.log('All layers on');
    }, { instant: true, label: 'Turn All Layers On' });
})();
