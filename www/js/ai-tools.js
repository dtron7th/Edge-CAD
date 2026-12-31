// Xuan AI's hands: the tools Claude calls, run here on the open drawing. Their descriptions are in server/functions/tools.js.
(function () {
    'use strict';
    var A = window.EdgeCAD, T = A.aiTools = {};
    var R = function (v) { return Math.round(v * 1e4) / 1e4; };
    var XY = function (p) { return [R(p.x), R(p.y)]; };
    var bad = function (m) { return new Error(m); };
    var PAGE = 250;

    // ================= reading the drawing =================
    function describe(e) {
        var o = { id: e.id, type: E.typeName[e.type] ? e.type : 'object' };
        switch (e.type) {
            case 'line': o.points = [XY(e.a), XY(e.b)]; break;
            case 'pline': o.type = 'polyline'; o.points = e.pts.map(function (p) { return p.b ? [R(p.x), R(p.y), R(p.b)] : XY(p); }); if (e.closed) o.closed = true; break;
            case 'spline': o.points = e.pts.map(XY); if (e.closed) o.closed = true; break;
            case 'circle': o.center = XY(e.c); o.radius = R(e.r); break;
            case 'arc': o.center = XY(e.c); o.radius = R(e.r); o.start_angle = R(G.deg(G.normA(e.a1))); o.end_angle = R(G.deg(G.normA(e.a2))); break;
            case 'ellipse': o.center = XY(e.c); o.rx = R(e.rx); o.ry = R(e.ry); o.rotation = R(G.deg(e.rot || 0)); break;
            case 'point': o.at = XY(e.p); if (e.particle) { var it = A.particleSim.item(e.particle.pid); o.type = 'particle_emitter'; o.system = it ? it.name : 'missing'; o.amount = e.particle.amount; o.unit = e.particle.unit; if (e.particle.area) o.fills_area = e.particle.area.length > 12 ? 'yes' : e.particle.area.map(XY); if (e.particle.temp != null) o.temp_c = R(e.particle.temp - 273.15); if (e.particle.loop) o.keep_emitting = true; } break;
            case 'text': o.at = XY(e.p); o.text = String(e.text).slice(0, 500); o.height = R(e.h); if (e.rot) o.rotation = R(G.deg(e.rot)); break;
            case 'dim': o.type = 'dimension'; o.kind = e.kind; o.p1 = XY(e.p1); o.p2 = XY(e.p2); o.at = XY(e.o); var g = E.dimGeom(e); o.shows = g.text ? g.text.str : ''; break;
            case 'hatch': if (e.human) { o.type = 'human_reference'; o.note = 'A person standing here to show scale. Not part of the design.'; o.figure = A.human.figure(e.figure).name; o.height = R(A.human.height(e)); o.box = box(E.bbox(e)); break; }
                o.pattern = e.pattern; o.area = R(E.area(e).area); o.box = box(E.bbox(e)); break;
            case 'image': o.type = 'image_reference'; o.note = 'A picture to trace or compare with. Not part of the design.'; o.name = e.name; o.box = box(E.bbox(e)); o.opacity = e.opacity == null ? 1 : e.opacity; return o;
            case 'elec':
                o.type = 'electrical_part'; o.kind = e.kind; o.params = A.elec.params(e);
                if (e.kind === 'wire') o.points = e.pts.map(XY); else { o.at = XY(e.p); o.terminals = A.elec.terminals(e).map(XY); }
                break;
            case 'joint': o.kind = e.kind; o.at = XY(e.p); if (e.p2) o.to = XY(e.p2); o.a = e.a; o.b = e.b == null ? 'background' : e.b; if (e.params && Object.keys(e.params).length) o.params = e.params; break;
        }
        if (o.points && o.points.length > 120) { o.point_count = o.points.length; o.points = o.points.slice(0, 120); o.box = box(E.bbox(e)); }
        if (e.type !== 'point' && e.type !== 'text' && e.type !== 'dim' && e.type !== 'hatch' && e.type !== 'joint' && e.type !== 'elec') {
            var ar = E.area(e); if (ar) { o.area = R(ar.area); o.perimeter = R(ar.perim); } else o.length = R(E.length(e));
        }
        o.layer = e.layer;
        if (e.color && e.color !== 'bylayer') o.color = e.color;
        if (e.lt && e.lt !== 'bylayer') o.linetype = e.lt;
        if (e.lw && e.lw !== 'bylayer') o.lineweight = e.lw;
        if (e.group) o.group = (A.group(e.group) || {}).name || e.group;
        if (e.phys) o.physics = e.phys; if (e.fuel) o.fuel = { kind: e.fuel.kind, cubic_meters: e.fuel.V, depth: e.fuel.depth };
        if (e.mat) o.material = e.mat;
        return o;
    }
    function box(b) { return [R(b.x1), R(b.y1), R(b.x2), R(b.y2)]; }
    T.context = function () { // sent with each message
        var d = A.doc, ext = A.extents(), c = { drawing: d.name, objects: d.ents.length, extents: ext ? box(ext) : null, units_per_meter: A.physics.world().upm || 100,
            current_layer: d.cur.layer, selected_ids: d.sel.slice(0, 200), window: A.chem.isOpen() ? 'Chemistry (molecule builder)' : 'Drawing', view: null };
        c.lengths = '1 drawing unit = 1 mm: give and read every tool length in mm (1 in = 25.4, 1 ft = 304.8). The person sees and types ' + (A.units.feet() ? 'feet and inches' : A.units.NAMES[A.units.unit()].toLowerCase()) + ' (' + A.settings.lenType + '), so answer in that. units_per_meter is only the scale of the physics.';
        if (A.cw) { var a = A.s2w(0, A.ch), b = A.s2w(A.cw, 0); c.view = [R(a.x), R(a.y), R(b.x), R(b.y)]; }
        if (A.physics.active) c.physics = A.physics.paused ? 'paused' : 'running';
        if (A.particleSim.active) c.particles = A.particleSim.paused ? 'paused' : 'running';
        return c;
    };
    function getDrawing(q) {
        var d = A.doc, list = d.ents, from = Math.max(0, q.offset | 0);
        if (q.ids) list = list.filter(function (e) { return q.ids.indexOf(e.id) >= 0; });
        if (q.selected_only) list = list.filter(function (e) { return d.sel.indexOf(e.id) >= 0; });
        if (q.layer) list = list.filter(function (e) { return e.layer === q.layer; });
        var o = { name: d.name, total_objects: list.length, extents: A.extents() ? box(A.extents()) : null, objects: list.slice(from, from + PAGE).map(describe) };
        if (from + PAGE < list.length) o.next_offset = from + PAGE;
        if (!from) {
            var W = A.physics.world();
            o.layers = d.layers.map(function (l) { return { name: l.name, color: l.color, linetype: l.lt, lineweight: l.lw, on: l.on !== false, locked: !!l.locked }; });
            if (d.groups && d.groups.length) o.groups = d.groups.map(function (g) { return { name: g.name, ids: A.groupMembers(g.id).map(function (e) { return e.id; }) }; });
            o.world = { gravity: W.gravity, ground: W.ground, units_per_meter: W.upm, speed: W.speed };
        }
        return o;
    }
    function viewDrawing(q) {
        if (!A.canvas || !A.cw) throw bad('The drawing area is hidden, so there is no picture. Use get_drawing instead.');
        var v = A.doc.view, keep = { cx: v.cx, cy: v.cy, scale: v.scale }, b = null, url;
        if (q.area) { need(q.area.length === 4 && q.area.every(isFinite), 'area needs [x1, y1, x2, y2]'); b = { x1: Math.min(q.area[0], q.area[2]), y1: Math.min(q.area[1], q.area[3]), x2: Math.max(q.area[0], q.area[2]), y2: Math.max(q.area[1], q.area[3]) }; }
        else b = A.extents();
        if (!b) throw bad('The drawing is empty.');
        try {
            v.cx = (b.x1 + b.x2) / 2; v.cy = (b.y1 + b.y2) / 2;
            v.scale = Math.min(A.cw / Math.max(b.x2 - b.x1, 1e-6), A.ch / Math.max(b.y2 - b.y1, 1e-6)) * 0.88;
            if (!isFinite(v.scale) || v.scale > 1e6) v.scale = 10;
            A.draw();
            var c = A.canvas, k = Math.min(1, 1200 / Math.max(c.width, c.height)), o = document.createElement('canvas');
            o.width = Math.max(1, Math.round(c.width * k)); o.height = Math.max(1, Math.round(c.height * k));
            o.getContext('2d').drawImage(c, 0, 0, o.width, o.height);
            url = o.toDataURL('image/jpeg', 0.85);
            b = { x1: v.cx - A.cw / 2 / v.scale, y1: v.cy - A.ch / 2 / v.scale, x2: v.cx + A.cw / 2 / v.scale, y2: v.cy + A.ch / 2 / v.scale };
        } finally { v.cx = keep.cx; v.cy = keep.cy; v.scale = keep.scale; A.draw(); }
        return [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: url.split(',')[1] } }, { type: 'text', text: 'The picture covers ' + JSON.stringify(box(b)) + ' (x1, y1, x2, y2).' }];
    }

    // ================= editing =================
    function need(ok, msg) { if (!ok) throw bad(msg); }
    function P(a, name) { need(Array.isArray(a) && a.length >= 2 && isFinite(a[0]) && isFinite(a[1]) && a[0] !== null && a[1] !== null, (name || 'point') + ' needs [x, y]'); return { x: +a[0], y: +a[1] }; }
    function N(v, name, min) { need(typeof v === 'number' && isFinite(v), name + ' needs a number'); if (min != null) need(v > min, name + ' must be more than ' + min); return v; }
    function pts(o, least) { need(Array.isArray(o.points) && o.points.length >= least, 'points needs at least ' + least + ' points'); return o.points.map(function (p) { var q = P(p, 'each point'); if (p[2]) q.b = N(p[2], 'bulge'); return q; }); }
    function color(c) { need(/^#[0-9a-f]{6}$/i.test(c) || /^bylayer$/i.test(c), 'color must be "#rrggbb" or "bylayer"'); return c.toLowerCase(); }
    function linetype(t) { var k = Object.keys(A.LINETYPES).filter(function (x) { return x.toLowerCase() === String(t).toLowerCase(); })[0]; need(k || /^bylayer$/i.test(t), 'linetype must be one of ' + Object.keys(A.LINETYPES).join(', ')); return k || 'bylayer'; }
    function edit(q) {
        var ops = q.operations, d = A.doc;
        need(Array.isArray(ops) && ops.length, 'operations is empty'); need(ops.length <= 500, 'Use at most 500 operations in one call');
        if (A.req || A.cmd) A.cancel();
        if (A.particleSim.active) A.particleSim.stop();
        if (A.physics.active) A.physics.stop();
        var before = JSON.stringify({ ents: d.ents, layers: d.layers, cur: d.cur, nextId: d.nextId, groups: d.groups || [] }), world0 = JSON.stringify(A.physics.world()), sel0 = d.sel.slice(), nextGroup0 = d.nextGroup;
        var refs = {}, made = [], notes = [], touched = {}, i = 0;
        var push = function (e, o) {
            e = A.make(e); delete e.id;
            if (o) style(e, o);
            e.id = d.nextId++; d.ents.push(e); made.push(e.id); need(d.ents.length < 20000, 'That makes too many objects');
            return e.id;
        };
        var layerNamed = function (n) { return d.layers.filter(function (l) { return l.name.toLowerCase() === String(n).toLowerCase(); })[0]; };
        var style = function (e, o) {
            if (o.layer != null) { var l = layerNamed(o.layer); if (!l) { l = { name: String(o.layer).slice(0, 80), color: '#ffffff', lw: 'default', lt: 'Continuous', on: true, locked: false }; d.layers.push(l); } e.layer = l.name; }
            if (o.color != null) e.color = color(o.color);
            if (o.lineweight != null) e.lw = Math.max(0, Math.min(2.11, N(o.lineweight, 'lineweight')));
            if (o.linetype != null) e.lt = linetype(o.linetype);
        };
        var one = function (r) {
            var id = refs.hasOwnProperty(r) ? refs[r] : [+r];
            return id.map(function (x) { var e = A.byId(x); need(e, 'There is no object ' + r); need(!A.layer(e.layer).locked, 'Object ' + r + ' is on the locked layer ' + e.layer); return e; });
        };
        var many = function (o, least) { need(Array.isArray(o.ids) && o.ids.length, 'ids is needed'); var out = []; o.ids.forEach(function (r) { one(r).forEach(function (e) { if (out.indexOf(e) < 0) out.push(e); }); }); need(out.length >= (least || 1), 'ids needs at least ' + (least || 1) + ' objects'); return out; };
        var body = function (r) { if (r == null || r === 'background') return null; var e = one(r)[0]; need(A.physics.canBeBody(e), 'Object ' + r + ' cannot be part of a joint'); return e; };
        // joints whose two objects are both copied join the copies
        var copies = function (list, m) {
            var map = {}, gmap = {}, out = [];
            list.forEach(function (e) {
                var c = E.transform(E.clone(e), m);
                if (c.group) { if (!gmap[c.group]) gmap[c.group] = A.newGroup().id; c.group = gmap[c.group]; }
                var id = push(c); map[e.id] = id; out.push(id);
            });
            out.forEach(function (id) { var c = A.byId(id); if (c.type === 'joint') { if (map[c.a]) c.a = map[c.a]; if (map[c.b]) c.b = map[c.b]; } });
            return out;
        };
        var swap = function (r) { need(r && !r.error, r ? r.error : 'That did not work'); r.remove.forEach(drop); return r.add.map(function (e) { return push(e); }); };
        var drop = function (e) { d.ents.splice(d.ents.indexOf(e), 1); d.sel = d.sel.filter(function (x) { return x !== e.id; }); };
        var all = function (list, m) { list.forEach(function (e) { E.transform(e, m); touched[e.id] = 1; }); return list.map(function (e) { return e.id; }); };
        var turned = function (e, c, deg) { return deg ? E.transform(e, G.mat.rotate(c, G.rad(N(deg, 'rotation')))) : e; };

        var DO = {
            line: function (o) { var p = pts(o, 2), out = [], n = o.closed && p.length > 2 ? p.length : p.length - 1; for (var k = 0; k < n; k++) out.push(push({ type: 'line', a: { x: p[k].x, y: p[k].y }, b: { x: p[(k + 1) % p.length].x, y: p[(k + 1) % p.length].y } }, o)); return out; },
            polyline: function (o) { return [push({ type: 'pline', pts: pts(o, 2), closed: !!o.closed }, o)]; },
            rectangle: function (o) {
                var a = P(o.at, 'at'), w = N(o.width, 'width', 0), h = N(o.height, 'height', 0), r = Math.min(Math.max(0, o.radius || 0), w / 2, h / 2), p;
                if (r > 0) { var k = Math.tan(Math.PI / 8); p = [[r, 0], [w - r, 0, k], [w, r], [w, h - r, k], [w - r, h], [r, h, k], [0, h - r], [0, r, k]].map(function (q) { var s = { x: a.x + q[0], y: a.y + q[1] }; if (q[2]) s.b = q[2]; return s; }); }
                else p = [{ x: a.x, y: a.y }, { x: a.x + w, y: a.y }, { x: a.x + w, y: a.y + h }, { x: a.x, y: a.y + h }];
                return [push(turned({ type: 'pline', closed: true, pts: p }, a, o.rotation), o)];
            },
            circle: function (o) { return [push({ type: 'circle', c: P(o.center, 'center'), r: N(o.radius, 'radius', 0) }, o)]; },
            arc: function (o) { return [push({ type: 'arc', c: P(o.center, 'center'), r: N(o.radius, 'radius', 0), a1: G.rad(N(o.start_angle, 'start_angle')), a2: G.rad(N(o.end_angle, 'end_angle')) }, o)]; },
            ellipse: function (o) { return [push({ type: 'ellipse', c: P(o.center, 'center'), rx: N(o.rx, 'rx', 0), ry: N(o.ry, 'ry', 0), rot: G.rad(o.rotation || 0) }, o)]; },
            spline: function (o) { return [push({ type: 'spline', pts: pts(o, o.closed ? 3 : 2), closed: !!o.closed }, o)]; },
            polygon: function (o) { var c = P(o.center, 'center'), r = N(o.radius, 'radius', 0), n = N(o.sides, 'sides', 2), p = []; need(n <= 1024, 'sides must be 1024 or fewer'); for (var k = 0; k < n; k++) p.push(G.polar(c, G.rad(o.rotation || 0) + k * G.TAU / n, r)); return [push({ type: 'pline', closed: true, pts: p }, o)]; },
            point: function (o) { return [push({ type: 'point', p: P(o.at, 'at') }, o)]; },
            text: function (o) {
                need(o.text, 'text is needed'); var a = P(o.at, 'at'), h = o.height ? N(o.height, 'height', 0) : A.human.size('textH'), rot = G.rad(o.rotation || 0);
                return String(o.text).slice(0, 4000).split('\n').map(function (t, k) { return push({ type: 'text', p: G.polar(a, rot - Math.PI / 2, k * h * 1.6), h: h, rot: rot, text: t || ' ' }, o); });
            },
            dimension: function (o) {
                var h = o.height ? N(o.height, 'height', 0) : A.human.size('dimH'), k = o.kind || 'linear', e;
                if (k === 'radius' || k === 'diameter') {
                    var s = many(o)[0]; need(s.type === 'circle' || s.type === 'arc', 'A ' + k + ' dimension needs a circle or an arc'); var at = P(o.at, 'at');
                    e = { type: 'dim', kind: k, p1: { x: s.c.x, y: s.c.y }, p2: G.polar(s.c, G.ang(s.c, at), s.r), r: s.r, o: at, h: h };
                } else { need(k === 'linear' || k === 'aligned', 'kind must be linear, aligned, radius or diameter'); e = { type: 'dim', kind: k, p1: P(o.p1, 'p1'), p2: P(o.p2, 'p2'), o: P(o.at, 'at'), h: h }; need(G.dist(e.p1, e.p2) > 1e-9, 'p1 and p2 are the same point'); }
                if (o.text) e.textOverride = String(o.text).slice(0, 200);
                return [push(e, o)];
            },
            hatch: function (o) {
                var pat = String(o.pattern || 'ANSI31').toUpperCase(); need(/^(ANSI31|SOLID|GRID|CROSS|DOTS|BRICK)$/.test(pat), 'pattern must be ANSI31, SOLID, GRID, CROSS, DOTS or BRICK');
                var loops = many(o).map(function (e) { var l = E.loop(e); need(l, 'Object ' + e.id + ' is not a closed shape'); return l.map(function (p) { return { x: p.x, y: p.y }; }); });
                return [push({ type: 'hatch', loops: loops, pattern: pat, scale: o.scale ? N(o.scale, 'scale', 0) : 1, angle: o.angle || 0 }, o)];
            },
            move: function (o) { var b = P(o.by, 'by'); return all(many(o), G.mat.translate(b.x, b.y)); },
            copy: function (o) { var b = P(o.by, 'by'), l = many(o), n = Math.min(500, Math.max(1, o.count || 1)), out = []; for (var k = 1; k <= n; k++) out = out.concat(copies(l, G.mat.translate(b.x * k, b.y * k))); return out; },
            polar_array: function (o) { var c = P(o.center, 'center'), l = many(o), n = N(o.count, 'count', 1), full = o.angle || 360, step = Math.abs(full) >= 360 ? full / n : full / (n - 1), out = l.map(function (e) { return e.id; }); need(n <= 500, 'count must be 500 or fewer'); for (var k = 1; k < n; k++) out = out.concat(copies(l, G.mat.rotate(c, G.rad(step * k)))); return out; },
            rotate: function (o) { return all(many(o), G.mat.rotate(P(o.center, 'center'), G.rad(N(o.angle, 'angle')))); },
            scale: function (o) { return all(many(o), G.mat.scale(P(o.center, 'center'), N(o.factor, 'factor', 0))); },
            mirror: function (o) { var a = P(o.p1, 'p1'), b = P(o.p2, 'p2'); need(G.dist(a, b) > 1e-9, 'p1 and p2 are the same point'); var m = G.mat.mirror(a, b), l = many(o); return o.keep === false ? all(l, m) : copies(l, m); },
            offset: function (o) { var e = many(o)[0], r = M.offset(e, N(o.distance, 'distance', 0), P(o.side, 'side')); need(r && !r.error, r ? r.error : 'That offset is not possible'); return [push(r, o)]; },
            fillet: function (o) { var l = many(o, 2), r = N(o.radius, 'radius', -1e-9); need(l[0].type === 'line' && l[1].type === 'line', 'fillet needs two lines (use rectangle radius or a polyline bulge for polylines)'); return swap(M.fillet(l[0], G.mid(l[0].a, l[0].b), l[1], G.mid(l[1].a, l[1].b), r)); },
            chamfer: function (o) { var l = many(o, 2), r = N(o.distance, 'distance', 0); need(l[0].type === 'line' && l[1].type === 'line', 'chamfer needs two lines'); return swap(M.chamfer(l[0], G.mid(l[0].a, l[0].b), l[1], G.mid(l[1].a, l[1].b), r, r)); },
            join: function (o) { return swap(M.join(many(o, 2), 1e-4)); },
            explode: function (o) { var out = []; many(o).forEach(function (e) { var r = E.explode(e); need(r, 'Object ' + e.id + ' cannot be exploded'); drop(e); r.forEach(function (x) { out.push(push(x)); }); }); return out; },
            edit: function (o) {
                return many(o).map(function (e) {
                    style(e, o);
                    var S = { points: 1, center: 1, radius: 1, rx: 1, ry: 1, start_angle: 1, end_angle: 1, at: 1, text: 1, height: 1, rotation: 1 };
                    Object.keys(S).forEach(function (k) {
                        if (o[k] == null) return; var no = function () { throw bad('A ' + E.typeName[e.type].toLowerCase() + ' has no ' + k); };
                        if (k === 'points') { if (e.type === 'line') { var p = pts(o, 2); e.a = p[0]; e.b = p[1]; } else if (e.pts) e.pts = pts(o, 2); else no(); }
                        else if (k === 'center') { if (!e.c) no(); e.c = P(o.center); }
                        else if (k === 'radius') { if (e.type !== 'circle' && e.type !== 'arc') no(); e.r = N(o.radius, k, 0); }
                        else if (k === 'rx' || k === 'ry') { if (e.type !== 'ellipse') no(); e[k] = N(o[k], k, 0); }
                        else if (k === 'start_angle') { if (e.type !== 'arc') no(); e.a1 = G.rad(o[k]); } else if (k === 'end_angle') { if (e.type !== 'arc') no(); e.a2 = G.rad(o[k]); }
                        else if (k === 'at') { if (e.type === 'dim') e.o = P(o.at); else if (e.p) e.p = P(o.at); else no(); }
                        else if (k === 'text') { if (e.type === 'text') e.text = String(o.text); else if (e.type === 'dim') e.textOverride = String(o.text); else no(); }
                        else if (k === 'height') { if (e.h == null) no(); e.h = N(o.height, k, 0); }
                        else if (k === 'rotation') { if (e.type !== 'text' && e.type !== 'ellipse') no(); e.rot = G.rad(o.rotation); }
                    });
                    touched[e.id] = 1; return e.id;
                });
            },
            'delete': function (o) {
                var l = many(o); l.forEach(drop);
                var gone = {}; l.forEach(function (e) { gone[e.id] = 1; });
                var js = d.ents.filter(function (j) { return j.type === 'joint' && (gone[j.a] || gone[j.b]); }); js.forEach(drop);
                if (js.length) notes.push('Also removed ' + js.length + ' joint(s) that held the deleted objects.');
                return [];
            },
            group: function (o) { var l = many(o, 2), g = A.newGroup(o.name && String(o.name).slice(0, 60)); l.forEach(function (e) { e.group = g.id; }); return l.map(function (e) { return e.id; }); },
            ungroup: function (o) { var l = many(o), g = {}; l.forEach(function (e) { if (e.group) g[e.group] = 1; }); d.ents.forEach(function (e) { if (g[e.group]) delete e.group; }); d.groups = (d.groups || []).filter(function (x) { return !g[x.id]; }); return []; },
            layer: function (o) {
                need(o.name, 'name is needed'); var l = layerNamed(o.name);
                if (!l) { l = { name: String(o.name).slice(0, 80), color: '#ffffff', lw: 'default', lt: 'Continuous', on: true, locked: false }; d.layers.push(l); }
                if (o.color != null) { need(/^#/.test(o.color), 'a layer color must be "#rrggbb"'); l.color = color(o.color); }
                if (o.lineweight != null) l.lw = Math.max(0, Math.min(2.11, N(o.lineweight, 'lineweight')));
                if (o.linetype != null) l.lt = linetype(o.linetype) === 'bylayer' ? 'Continuous' : linetype(o.linetype);
                if (o.on != null) l.on = !!o.on; if (o.locked != null) l.locked = !!o.locked; return [];
            },
            current_layer: function (o) { var l = layerNamed(o.name); need(l, 'There is no layer ' + o.name); d.cur.layer = l.name; return []; },
            body: function (o) {
                many(o).forEach(function (e) {
                    need(A.physics.canBeBody(e), 'Object ' + e.id + ' cannot be a physics body');
                    var t = e.group && A.group(e.group) || e, p = Object.assign({}, t.phys || {});
                    if (o.body) p.body = o.body; if (o.density != null) p.density = N(o.density, 'density', 0); if (o.friction != null) p.friction = N(o.friction, 'friction'); if (o.bounce != null) p.bounce = N(o.bounce, 'bounce');
                    t.phys = p; touched[e.id] = 1;
                }); return [];
            },
            joint: function (o) {
                var J = A.physics.TYPES[o.kind]; need(J, 'kind must be one of ' + Object.keys(A.physics.TYPES).join(', '));
                var p = P(o.at, 'at'), a = body(o.a), b = body(o.b), def = A.physics.defaults[o.kind], pr = Object.assign({}, def);
                need(a || b, 'A joint needs a (the object it holds)'); need(!J.two || o.to, 'A ' + o.kind + ' needs to (a second point)'); need(o.kind !== 'glue' || (a && b), 'glue needs a and b');
                Object.keys(o.params || {}).forEach(function (k) { need(def.hasOwnProperty(k), 'A ' + o.kind + ' has no setting called ' + k + ' (it has: ' + (Object.keys(def).join(', ') || 'none') + ')'); pr[k] = typeof def[k] === 'boolean' ? !!o.params[k] : N(o.params[k], k); });
                var j = { type: 'joint', kind: o.kind, p: p, a: a ? a.id : null, b: b ? b.id : null, params: pr }; if (o.to) j.p2 = P(o.to, 'to');
                if (J.two) need(G.dist(j.p, j.p2) > 1e-9, 'at and to are the same point');
                if (o.kind === 'fixate') j.b = null;
                return [push(j)];
            },
            world: function (o) {
                var W = A.physics.world(); if (o.gravity != null) W.gravity = N(o.gravity, 'gravity'); if (o.ground != null) W.ground = !!o.ground;
                if (o.units_per_meter != null) W.upm = N(o.units_per_meter, 'units_per_meter', 0); if (o.speed != null) W.speed = N(o.speed, 'speed', 0); return [];
            }
        };
        try {
            for (i = 0; i < ops.length; i++) {
                var o = ops[i], f = o && DO.hasOwnProperty(o.op) && DO[o.op]; need(f, 'Unknown operation ' + (o && o.op));
                var ids = f(o); if (o.ref) refs[o.ref] = ids;
            }
            d.ents.forEach(function (e) { if (!touched[e.id] && made.indexOf(e.id) < 0) return; var b = E.bbox(e); need([b.x1, b.y1, b.x2, b.y2].every(isFinite), 'Object ' + e.id + ' has broken geometry'); });
        } catch (err) {
            var s = JSON.parse(before); d.ents = s.ents; d.layers = s.layers; d.cur = s.cur; d.nextId = s.nextId; d.groups = s.groups; d.nextGroup = nextGroup0; d.world = JSON.parse(world0); d.sel = sel0;
            A.redraw();
            throw bad((i < ops.length ? 'Operation ' + (i + 1) + ' (' + (ops[i] && ops[i].op) + '): ' : '') + err.message + '. Nothing was changed.');
        }
        d.undo.push(before); if (d.undo.length > 150) d.undo.shift(); d.redo = [];
        A.changed(); A.emit('sel');
        var left = made.filter(function (id) { return A.byId(id); }), out = { ok: true, created: left.length > 300 ? left.slice(0, 300).concat(['...']) : left, refs: refs };
        if (!Object.keys(refs).length) delete out.refs;
        if (left.length) out.new_objects_box = box(A.extents(left.map(A.byId)) || E.bbox(A.byId(left[0])));
        if (notes.length) out.notes = notes;
        T.edited = true;
        reveal(left);
        return out;
    }
    // bring new work into view only when it would be off the screen
    function reveal(ids) {
        if (!ids.length || !A.cw) return;
        var b = A.extents(ids.map(A.byId)); if (!b) return;
        var a = A.s2w(0, A.ch), c = A.s2w(A.cw, 0);
        if (b.x1 < a.x || b.y1 < a.y || b.x2 > c.x || b.y2 > c.y || Math.max((b.x2 - b.x1) / (c.x - a.x), (b.y2 - b.y1) / (c.y - a.y)) < 0.05) { if (A.doc.ents.some(function (e) { return e.human; })) A.zoomTo(A.extents(A.doc.ents.filter(function (e) { return !e.human; })) || b); else A.zoomExtents(); }
    }

    // ================= particles =================
    var UNIT = { mL: 'mL', L: 'L', m3: 'm3', mm3: 'mm3', count: 'n' };
    function buildParticles(q) {
        var PS = A.particleSim, d = A.doc, out = { ok: true };
        need((q.nodes && q.nodes.length) || (q.place && q.place.length), 'Give nodes to build, or systems to place');
        // check the places first, so a mistake there does not leave a half-finished build
        var names = PS.lib().map(function (p) { return p.name; }).concat((q.nodes || []).filter(function (n) { return n.type === 'system'; }).map(function (n) { return (n.values || {}).name || 'Particles'; }));
        var places = (q.place || []).map(function (p) {
            need(names.indexOf(p.system) >= 0, 'There is no particle system called "' + p.system + '" (there is: ' + (names.join(', ') || 'none') + ')');
            var e = { type: 'point', p: P(p.at, 'at') }, amt = p.amount == null ? 1 : N(p.amount, 'amount', 0), part = { amount: amt, unit: UNIT[p.unit || 'L'], sys: 'metric' };
            need(part.unit, 'unit must be mL, L, m3, mm3 or count');
            if (Array.isArray(p.fill)) { need(p.fill.length > 2, 'fill needs at least 3 corners'); part.area = p.fill.map(function (c) { return P(c, 'each corner of fill'); }); }
            else if (p.fill != null) { var s = A.byId(+p.fill), l = s && E.loop(s); need(l, 'fill must be the id of a closed shape'); part.area = l.map(function (c) { return { x: c.x, y: c.y }; }); }
            if (p.temp_c != null) part.temp = N(p.temp_c, 'temp_c', -273.15) + 273.15;
            if (p.keep_emitting != null) part.loop = !!p.keep_emitting;
            return { system: p.system, e: e, part: part, full: p.amount == null && !!part.area };
        });
        if (PS.active) PS.stop(); if (A.physics.active) A.physics.stop();
        if (q.nodes && q.nodes.length) {
            var g = A.chem.applyGraph(q);
            var got = PS.exportGraph(g.graph); out.exported = got; out.note = 'The systems are in the Particles panel. The Chemistry window is a molecule builder and does not show this graph.';
            var specs = PS.compile(g.graph); out.materials = specs.map(function (s) { return { system: s.name, particles: s.species.map(function (k) { return (PS.species(k) || {}).name || k; }) }; });
            if (!got.length) out.warning = 'No particle system was exported: each system needs an emitter wired through to its "in" pin.';
        }
        if (places.length) {
            places.forEach(function (p) { need(PS.lib().some(function (x) { return x.name === p.system; }), 'The nodes were built, but "' + p.system + '" was not exported, so nothing was placed. Wire an emitter through to that system.'); });
            if (A.req || A.cmd) A.cancel();
            A.snapshot();
            out.emitters = places.map(function (p) { p.part.pid = PS.lib().filter(function (x) { return x.name === p.system; })[0].id; p.e.particle = p.part; var e = A.make(p.e); e.id = d.nextId++; d.ents.push(e);
                if (p.full) { p.part.unit = 'mL'; p.part.amount = +(PS.areaCapacity(e) * 1e6).toPrecision(4) || 1; }
                var n = PS.countFor(e), max = PS.item(p.part.pid).max, r = { id: e.id, system: p.system, amount: p.part.amount + ' ' + (p.part.unit === 'n' ? 'particles' : p.part.unit), particles: n };
                if (n > max && !p.part.area) r.warning = 'That is ' + n + ' particles but this system allows ' + max + ': use a smaller amount or raise max on its system node (up to about 20000).';
                return r; });
            A.changed(); reveal(out.emitters.map(function (x) { return x.id; }));
        }
        T.edited = true;
        return out;
    }
    function getParticles() {
        var PS = A.particleSim;
        return {
            molecules: A.chem.list(),
            systems: PS.lib().map(function (p) { return { name: p.name, max: p.max, materials: p.emitters.map(function (e) { return (PS.species(e.sp) || {}).name || e.sp; }), reactions: p.rules.length }; }),
            emitters: A.doc.ents.filter(PS.isEmitter).map(describe)
        };
    }

    // ================= simulation =================
    function simulate(q, signal) {
        var PH = A.physics, PS = A.particleSim, stop = function () { if (PS.active) PS.stop(); if (PH.active) PH.stop(); };
        if (q.mode === 'stop') { stop(); return Promise.resolve({ ok: true, stopped: true }); }
        need(/^(physics|particles|both)$/.test(q.mode), 'mode must be physics, particles, both or stop');
        var secs = Math.max(1, Math.min(15, +q.seconds || 4)), wantP = q.mode !== 'particles', wantS = q.mode !== 'physics';
        need(!wantS || A.doc.ents.some(PS.isEmitter), 'There are no particle emitters in the drawing: place one with build_particles');
        stop(); if (A.chem.isOpen()) A.chem.close(); if (A.tab !== 'doc') A.setDoc(A.doc);
        if (wantP) { PH.play(); need(PH.active, 'There is nothing to simulate: draw some shapes first'); }
        if (wantS) { PS.setWarp([1, 10, 60, 600].indexOf(q.heat_speed) >= 0 ? q.heat_speed : 1); PS.start(); if (!PS.active) { stop(); throw bad('The particle simulation did not start'); } }
        var bodies = {}, warn = [];
        if (PH.active) A.doc.ents.forEach(function (e) { var b = PH.bodyOf(e); if (b && b.isDynamic() && e.type !== 'text' && e.type !== 'dim' && e.type !== 'hatch') { var p = b.getPosition(); bodies[e.id] = { x: p.x, y: p.y, a: b.getAngle(), type: e.type, far: 0 }; } });
        var clock = function () { return wantS ? PS.time : PH.time; };
        return new Promise(function (done, fail) {
            var t0 = Date.now(), iv = setInterval(function () {
                var upm = PH.world().upm || 100;
                Object.keys(bodies).forEach(function (id) { var e = A.byId(+id), b = e && PH.bodyOf(e); if (b) { var p = b.getPosition(); bodies[id].far = Math.max(bodies[id].far, Math.hypot(p.x - bodies[id].x, p.y - bodies[id].y) * upm); } });
                if (signal && signal.aborted) { clearInterval(iv); stop(); fail(bad('Stopped')); return; }
                if ((wantP && !PH.active) || (wantS && !PS.active)) { clearInterval(iv); stop(); fail(bad('The person stopped the simulation')); return; }
                if (clock() < secs && Date.now() - t0 < 45000) return;
                clearInterval(iv);
                var o = { ok: true, simulated_seconds: R(clock()) };
                if (clock() < secs * 0.9) warn.push('This tablet ran it slower than real time, so it covers less than was asked for.');
                if (PH.active) {
                    var ids = q.track && q.track.length ? q.track : Object.keys(bodies).map(Number).slice(0, 40);
                    o.bodies = ids.map(function (id) {
                        var e = A.byId(id), b = e && PH.bodyOf(e), s = bodies[id]; if (!b) return { id: id, note: 'not a physics body' }; if (!s) return { id: id, note: 'fixed in place' };
                        var p = b.getPosition(), v = b.getLinearVelocity();
                        return { id: id, type: s.type, moved: [R((p.x - s.x) * upm), R((p.y - s.y) * upm)], furthest: R(s.far), turned_degrees: R(G.deg(b.getAngle() - s.a)), speed_units_per_s: R(Math.hypot(v.x, v.y) * upm), turning_rpm: R(b.getAngularVelocity() * 60 / G.TAU) };
                    });
                }
                if (PS.active) {
                    var cs = PS.census(), n = 0; o.materials = {}; Object.keys(cs).forEach(function (k) { o.materials[(PS.species(k) || {}).name || k] = cs[k]; n += cs[k]; });
                    o.particles = n; o.hottest_c = R(PS.maxT() - 273.15); o.highest_pressure_above_room_atm = R(PS.maxP()); o.heat_time_s = R(PS.heatTime || 0);
                    if (q.probes) o.probes = q.probes.map(function (p) { var r = PS.probe(+p[0], +p[1]); return r ? { at: p, material: r.name, temp_c: R(r.T - 273.15), pressure_atm: R(r.pAbs) } : { at: p, note: 'outside the simulated area' }; });
                }
                if (warn.length) o.notes = warn;
                if (q.keep_running) o.still_running = true; else stop();
                done(o);
            }, 60);
        });
    }

    // ================= entry =================
    var RUN = { get_drawing: getDrawing, view_drawing: viewDrawing, edit_drawing: edit, build_particles: buildParticles, get_particles: getParticles, run_simulation: simulate };
    T.names = Object.keys(RUN);
    T.edited = false; // set when a tool changed the drawing
    // what the chat shows while a tool runs, and after
    T.label = function (name, q) {
        q = q || {};
        if (name === 'edit_drawing') { var n = (q.operations || []).length; return [n ? 'Drawing (' + n + ' step' + (n === 1 ? '' : 's') + ')' : 'Drawing', 'Edited the drawing']; }
        return { get_drawing: ['Reading the drawing', 'Read the drawing'], view_drawing: ['Looking at the drawing', 'Looked at the drawing'], build_particles: ['Building particles', 'Built particles'], get_particles: ['Reading the particles', 'Read the particles'],
            run_simulation: ['Running the simulation', q.mode === 'stop' ? 'Stopped the simulation' : 'Ran the simulation'], web_search: ['Searching: ' + (q.query || 'the web'), 'Searched: ' + (q.query || 'the web')], web_fetch: ['Reading a web page', 'Read a web page'] }[name] || ['Calculating', 'Calculated'];
    };
    T.run = async function (name, input, signal) { // always gives back a tool_result's content
        var f = RUN.hasOwnProperty(name) && RUN[name];
        try {
            if (!f) throw bad('This version of Xuan CAD does not have ' + name);
            var r = await f(input || {}, signal);
            return { content: Array.isArray(r) ? r : JSON.stringify(r) };
        } catch (e) { if (!(e instanceof Error) || e.name !== 'Error') console.error(e); return { content: (e && e.message) || String(e), is_error: true }; }
    };
})();
