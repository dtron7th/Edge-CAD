/* Xuan CAD 3D: Fillet, Chamfer, the boolean tools and the surface tools. The shapes come from solid3.js.
   They work on groups without opening them: a target is a group (inst) or, with null, the loose edges and faces. */
(function (A, E, G, K) {
    'use strict';
    var T = A.three, V = K.V, X = K.X, tool = T.define, len = T.len, L = T.line, GOLD = '#ffd54f', DASH = [4, 4], TAU = Math.PI * 2, RAD = Math.PI / 180;
    var lines = function (c, col, w) { return (c.closed ? T.ring : T.path)(c.pts, col || GOLD, w || 3); }, flatten = function (l) { return [].concat.apply([], l); }, one = function (v) { var s = V.len(v); return s ? V.mul(v, 1 / s) : v; };
    var meshOf = function (i) { var M = T.model(); return i ? M.defs[T.inst(i).def].mesh : M.mesh; }, putMesh = function (i, m) { var M = T.model(), k; if (!i) { M.mesh = m; return; } k = T.inst(i).def; M.defs = Object.assign({}, M.defs); M.defs[k] = Object.assign({}, M.defs[k], { mesh: m }); };
    var target = function (q) { return q.inst ? q.inst.id : null; }, sizeIn = function (i) { return i ? Math.cbrt(Math.abs(X.det(T.inst(i).m))) : 1; }, reach = function (q) { return !T.ctx || target(q) === T.ctx; };
    var first = function (s, v) { return s[0].toUpperCase() + s.slice(1); };

    // ================= picking curves =================
    // the edges that run on from e0: smoothly (bends: false), or also around corners until the line forks. pool: only among these
    function chain(q, e0, bends, pool) {
        var m = q.mesh, by = {}, used = new Set([e0]), l = [e0.a, e0.b], es = [e0], dir = function (a, b) { return V.norm(V.sub(q.b.P[b], q.b.P[a])); }; (pool || m.e.filter(function (e) { return !e.s && !e.hide; })).forEach(function (e) { (by[e.a] = by[e.a] || []).push(e); (by[e.b] = by[e.b] || []).push(e); });
        [true, false].forEach(function (end) {
            for (;;) {
                if (l.length > 3 && l[0] === l[l.length - 1]) return; var v = end ? l[l.length - 1] : l[0], w = end ? l[l.length - 2] : l[1], d = dir(w, v), all = by[v] || [], n = all.filter(function (e) { return !used.has(e); }), best = null, bd = 0.85;
                if (bends && all.length === 2) best = n[0]; else n.forEach(function (e) { var c = V.dot(d, dir(v, e.a === v ? e.b : e.a)); if (c > bd) { bd = c; best = e; } }); if (!best) return; used.add(best); es.push(best); var o = best.a === v ? best.b : best.a; if (end) l.push(o); else l.unshift(o);
            }
        });
        var closed = l.length > 3 && l[0] === l[l.length - 1]; if (closed) l.pop(); return { ids: l, pts: l.map(function (i) { return q.b.P[i]; }), closed: closed, q: q, es: es };
    }
    var count = function (q) { var us = new K.Op(q.mesh).users(); return function (e) { return (us.get(T.key(e.a, e.b)) || []).length; }; };
    // what curve is under the pointer. how: 'side' only the smooth run, 'all' around corners, 'rim' the whole open rim of a surface
    function curveAt(x, y, how, faces) {
        var w = T.pickAny(x, y, { notes: false }), c = null, e, q; T.hot = null;
        if (faces === 'first' && w && w.hit && w.hit.edge) { var u = T.pick(x, y, reach); if (u && u.q.mesh === w.hit.q.mesh && target(u.q) === target(w.hit.q) && !K.loops(u.face).some(function (l) { return l.indexOf(w.hit.edge.a) >= 0 && l.indexOf(w.hit.edge.b) >= 0; })) w = null; } // on an outline, at a line that only starts in it
        if (w && w.hit && w.hit.edge && reach(w.hit.q)) { q = w.hit.q; e = w.hit.edge; if (how === 'rim') { var n = count(q); c = n(e) === 1 ? chain(q, e, true, q.mesh.e.filter(function (x) { return n(x) === 1; })) : chain(q, e, !e.c); } else c = chain(q, e, how === 'all' && !e.c); }
        else if (w && w.k === 'ent' && T.flat2(w.ent)) c = T.path2(w.ent); else if (faces !== false) { var f = T.flatAt(x, y); T.hot = null; if (f) c = { pts: f.rims[0].map(function (r) { return r.p; }), closed: true, face: f.face || true }; }
        if (c) c.key = c.pts.length + '|' + c.closed + '|' + c.pts.map(function (p) { return Math.round(p[0] + p[1] * 3 + p[2] * 7); }).sort().slice(0, 4).join(); return c;
    }
    // asks for curves until Enter, or until there are max of them. A second click takes one back
    async function curves(msg, o) {
        var got = [], at = null; o = o || {}; for (;;) {
            var ready = got.length >= (o.min || 1), q = await T.pt(typeof msg === 'function' ? msg(got.length) : msg + (ready && o.max !== 1 ? '  (' + got.length + ' picked, Enter goes on)' : ''), { keywords: o.kw ? o.kw() : [], scan: function (x, y) { at = curveAt(x, y, o.how || 'all', o.faces); if (at && o.not && at.key === o.not.key) at = curveAt(x, y, 'all', 'first'); return { p: T.ground(x, y), k: 'scan' }; }, preview: function () { return { lines: flatten((o.shown || []).concat(got).map(function (c) { return lines(c); })).concat(at ? lines(at, '#6aa2ff', 3) : []) }; } });
            if (!q) return ready ? got : null; if (q.kw) { o.onKw(q.kw); continue; } if (!at) { A.toast(o.none || 'Point at an edge, a curve or a 2D shape', 'warn'); continue; } T.busy = true; var i = got.findIndex(function (c) { return c.key === at.key; }); if (i >= 0) got.splice(i, 1); else if (o.ok && !o.ok(at, got)) continue; else got.push(at); if (o.max && got.length >= o.max) return got;
        }
    }
    // loose lines and flat outlines that were used up. Those that belong to another shape stay. cs: curves, in the model when it is called
    function used(cs) {
        cs = cs.filter(function (c) { return c.q || (c.face && c.face.i); }); if (!cs.length) return; var at = T.ctx, m = K.copy(T.mesh()), us = new K.Op(m).users(), on = new Set(), own = new Set(), P;
        var near = function (p) { for (var i = 0; i < m.v.length; i++) if (V.dist(P[i], p) < 0.002) return i; return -1; }; var b0 = T.baked().filter(T.mine).filter(function (q) { return target(q) === at; })[0]; if (!b0) return; P = b0.b.P;
        cs.forEach(function (c) { if (c.q) { if (target(c.q) === at) c.es.forEach(function (e) { on.add(T.key(e.a, e.b)); }); } else { var l = c.pts.map(near); l.forEach(function (a, i) { var b = l[(i + 1) % l.length]; if (a >= 0 && b >= 0 && (i + 1 < l.length || c.closed)) on.add(T.key(a, b)); }); } });
        m.f.forEach(function (f) { if (K.loops(f).every(function (l) { return l.every(function (a, i) { var k = T.key(a, l[(i + 1) % l.length]); return on.has(k) && us.get(k).length === 1; }); })) own.add(f); });
        m.f = m.f.filter(function (f) { return !own.has(f); }); m.e = m.e.filter(function (e) { var k = T.key(e.a, e.b); return !on.has(k) || (us.get(k) || []).some(function (f) { return !own.has(f); }); }); new K.Op(m).done(); T.setMesh(m);
    }
    function face(m) { // the front of a new surface looks outward, or to the camera when it is nearly flat
        if (K.solid(m) || m.faced) return; var lo = [1e99, 1e99, 1e99], hi = [-1e99, -1e99, -1e99], c, s = 0, big = 0, f0 = T.axesOf().f, see = 0; m.v.forEach(function (p) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } }); c = V.lerp(lo, hi, 0.5);
        m.f.forEach(function (f) { var n = K.newell(f.o.map(function (i) { return m.v[i]; })), z = V.dot(n, V.sub(m.v[f.o[0]], c)); s += z; big += Math.abs(z); see -= V.dot(n, f0); }); if (Math.abs(s) > big * 0.5 ? s < 0 : see < 0) m.f.forEach(K.flip);
    }
    function add(mesh, name, from, gone) { // the new shape: a group, or a part of the group that is open
        if (!mesh || !mesh.f.length) { A.toast('That does not make a shape', 'warn'); return false; } face(mesh); A.snapshot(); if (gone) gone(); if (from) used(from); var c = T.open(); if (c) { var m = K.copy(T.mesh()); K.join(m, K.change(mesh, X.inv(c.m))); T.setMesh(m); T.clear(); } else { var lo = T.bake(mesh, null).b.lo; K.change(mesh, X.move(V.mul(lo, -1))); var g = T.addGroup(mesh, name, false, X.move(lo)); T.clear(); T.fresh = g.id; } T.done(); return true;
    }
    // shows a shape while its sizes are set. o: T.pt options, make(): the shape now, name
    async function shaping(msg, o) {
        return T.pulling(async function (back) {
            var M = T.model(), last = null, made = null, show = function () { var k = o.state(); if (k === last) return; last = k; back(); try { made = o.make(); } catch (e) { console.error(e); made = null; } if (made && made.f.length) { M.defs = Object.assign({}, M.defs, { '~': { name: '', mesh: made } }); M.insts = M.insts.concat([{ id: '~', def: '~', m: X.I() }]); } }, pv = o.preview, lv = o.live, q; show();
            for (;;) { q = await T.pt(typeof msg === 'function' ? msg() : msg, Object.assign({}, o, { keywords: o.kw ? o.kw() : [], live: function (h) { if (lv) lv(h); show(); }, preview: function (h) { return pv ? pv(h) : {}; } })); if (!q) break; if (q.kw) { o.onKw(q.kw); last = null; show(); continue; } if (q.typed) { o.onTyped(q.typed); last = null; show(); } break; }
            back(true); if (!q) return true; made = o.make(); add(made, o.name, o.from, o.gone && o.gone()); return true;
        });
    }
    var typedLen = function (t) { var v = A.units.parse(t); return isFinite(v) ? { d: v } : null; };
    var toggle = { solid: true }, solidKw = function (c) { return c ? [toggle.solid ? 'Surface only' : 'Solid'] : []; }, flipSolid = function () { toggle.solid = !toggle.solid; A.toast(toggle.solid ? 'Closed outlines become solids' : 'Only the surface, without ends'); };

    // ================= fillet and chamfer =================
    function edgeTool(name, al, label, cham) {
        tool(name, al, label, async function () {
            var sel = new Map(), to, at = null, size = T['size' + name] || 0, word = cham ? 'distance' : 'radius', why = null, start = T.sel.e.size ? T.mesh().e.filter(function (e) { return T.sel.e.has(e.i); }) : [];
            return T.pulling(async function (back) {
                var base = function () { return T.frozen.filter(function (q) { return target(q) === to; })[0]; }, pick = function (es) { if (!size) { var P = base().b.P, s = Infinity; es.forEach(function (e) { if (!e.c) s = Math.min(s, V.dist(P[e.a], P[e.b])); }); if (!isFinite(s)) { var b = base().b; s = Math.min(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]); } size = T.step() ? Math.max(T.step(), Math.round(s * 0.1 / T.step()) * T.step()) : parseFloat((s * 0.1).toPrecision(1)); if (size > s / 3) size = s / 10; } };
                if (start.length) { to = T.ctx; start.forEach(function (e) { sel.set(e.i, e); }); pick(start); T.clear(); } var orig, key = '', res = null, show = function () { var k = size + '|' + Array.from(sel.keys()).join(); if (k === key) return; key = k; back(); res = null; if (!sel.size) return; orig = meshOf(to); var r = K.fillet(orig, new Set(sel.keys()), size / sizeIn(to), cham); why = r.err || null; if (r.m) { res = r.m; putMesh(to, res); } };
                var q; for (;;) {
                    show(); q = await T.pt(label + ': ' + (sel.size ? 'click more edges, type the ' + word + ', then Enter' : 'click the edges'), {
                        scan: function (x, y) { var w = T.pickAny(x, y, { notes: false, two: false }); at = null; T.hot = null; if (w && w.hit && w.hit.edge && reach(w.hit.q) && (!sel.size || target(w.hit.q) === to)) at = chain(w.hit.q, w.hit.edge, false); return { p: T.ground(x, y), k: 'scan' }; },
                        typed: function (t) { var v = A.units.parse(t); return v > 0 ? { d: v } : null; }, fields: !sel.size ? null : function () { var b = base().b, e = sel.values().next().value, n = base().mesh.e.filter(function (x) { return x.i === e.i; })[0]; return [{ k: 'r', label: cham ? '' : 'R', name: first(word), v: size, at: V.lerp(b.P[n.a], b.P[n.b], 0.5) }]; }, adjust: function (h, l) { if (l.r > 0) size = l.r; return h; }, live: show,
                        preview: function () { var o = [], b = sel.size ? base().b : null; sel.forEach(function (e) { o.push(L(b.P[e.a], b.P[e.b], GOLD, 2.5)); }); if (at) o = o.concat(lines(at, '#6aa2ff', 3.5)); return { lines: o, tip: why && sel.size ? why : '' }; }
                    });
                    if (!q || q.enter) break; if (q.typed) { size = q.typed.d; key = ''; show(); break; } if (!at) continue; T.busy = true; to = target(at.q); var on = sel.has(at.es[0].i); at.es.forEach(function (e) { if (on) sel.delete(e.i); else sel.set(e.i, e); }); if (!on) pick(at.es);
                }
                show(); var done = res; back(true); if (!sel.size) return false; if (!done) { A.toast(why || 'That does not fit', 'warn'); return true; } A.snapshot(); putMesh(to, done); T['size' + name] = size; T.clear(); T.done(); T.say(len(size), first(word)); return true;
            });
        });
    }
    edgeTool('3DFILLET', ['FILLET3', 'FILLETEDGE', 'SURFFILLET'], 'Fillet', false); edgeTool('3DCHAMFER', ['CHAMFER3', 'CHAMFEREDGE'], 'Chamfer', true);

    // ================= boolean =================
    function bodyOf(w) { // the whole solid or surface that something is a part of
        if (!w || w.k === 'out' || w.k === 'ent' || w.k === 'note') return null; if (w.k === 'inst') return { id: w.inst.id }; var m = T.mesh(), l = K.linked(m, new Set(w.k === 'edge' ? [w.edge.i] : []), new Set(w.k === 'face' ? [w.face.i] : [])); return { id: T.ctx, e: l.e, f: l.f };
    }
    var bodyMesh = function (b) { var m = meshOf(b.id), i = b.id && T.inst(b.id); m = b.f ? K.part(m, b.e, b.f) : K.copy(m); if (i) K.change(m, i.m); return m; }, sameBody = function (a, b) { return a.id === b.id && (!a.f || Array.from(b.f).some(function (i) { return a.f.has(i); })); };
    var without = function (b) { if (!b.f) { var M = T.model(); M.insts = M.insts.filter(function (i) { return i.id !== b.id; }); return; } var m = K.copy(meshOf(b.id)); m.f = m.f.filter(function (f) { return !b.f.has(f.i); }); m.e = m.e.filter(function (e) { return !b.e.has(e.i); }); new K.Op(m).done(); putMesh(b.id, m); };
    var show = function (b) { T.setSel(b.f ? { f: b.f, e: b.e } : { i: new Set([b.id]) }); };
    function combine(a, b, kind) { // changes the model. Gives the body that is left, or null
        var ma = bodyMesh(a), mb = bodyMesh(b), ia = a.id && T.inst(a.id), ib = b.id && T.inst(b.id), r; if (!K.solid(mb)) { A.toast(kind === 'subtract' ? 'What you cut with has to be a closed solid' : 'Both have to be closed solids', 'warn'); return null; } if (kind === 'union' && !K.solid(ma)) { A.toast('Both have to be closed solids', 'warn'); return null; }
        if (ib && !b.f && ib.c && !(ia && ia.c === ib.c)) mb.f.forEach(function (f) { if (!f.m) f.m = ib.c; }); try { r = K.bool(ma, mb, kind); } catch (e) { console.error(e); r = null; } if (!r) { A.toast('Those two could not be combined. Move one a tiny bit and try again', 'warn'); return null; } if (!r.f.length) { A.toast(kind === 'intersect' ? 'They do not overlap' : 'Nothing would be left', 'warn'); return null; }
        A.snapshot(); if (b.f && a.f && a.id === b.id) { without(b); } else without(b); if (!a.f) { putMesh(a.id, K.change(r, X.inv(ia.m))); T.done(); return { id: a.id }; }
        var m = K.copy(meshOf(a.id)), left; m.f = m.f.filter(function (f) { return !a.f.has(f.i); }); m.e = m.e.filter(function (e) { return !a.e.has(e.i); }); new K.Op(m).done(); if (ia) K.change(r, X.inv(ia.m)); left = K.join(m, r); putMesh(a.id, m); T.done(); return { id: a.id, e: left.e, f: left.f };
    }
    T.combine = combine;
    function boolTool(name, al, label, kind, ask1, ask2) {
        tool(name, al, label, async function () {
            var pre = Array.from(T.sel.i), a = null, n = 0, body = null, scan = function (x, y) { var w = T.pickAny(x, y, { notes: false, two: false }); body = bodyOf(w); T.hot = body ? (w.k === 'edge' ? null : w) : null; return { p: T.ground(x, y), k: 'scan' }; }; if (pre.length) a = { id: pre[0] };
            if (pre.length > 1) { for (var i = 1; i < pre.length && a; i++) a = combine(a, { id: pre[i] }, kind); if (a) { show(a); A.toast(label + ' done'); } return false; }
            if (!a) { var q = await T.pt(label + ': ' + ask1, { scan: scan }); if (!q) return false; if (!body) { A.toast('Point at a solid', 'warn'); return true; } a = body; } T.busy = true; show(a);
            for (;;) { var r = await T.pt(ask2 + (n ? '  (Enter when you are done)' : ''), { scan: scan }); if (!r) { T.clear(); return n > 0; } if (!body || sameBody(a, body)) { A.toast('Click another solid', 'warn'); continue; } var c = combine(a, body, kind); if (c) { a = c; n++; A.log(label + ' done'); } show(a); }
        });
    }
    boolTool('3DUNION', ['UNION3'], 'Union', 'union', 'click the first solid', 'Click the solid to join with it'); boolTool('3DSUBTRACT', ['SUBTRACT3', 'DIFFERENCE'], 'Subtract', 'subtract', 'click the solid to keep', 'Click the solid that is cut away'); boolTool('3DINTERSECT', ['INTERSECT3'], 'Intersect', 'intersect', 'click the first solid', 'Click the second solid. Only what they share stays');

    // ================= surfaces =================
    var straight = function (c) { return !c.closed && V.len(K.newell(c.pts)) < 1e-6 * Math.pow(V.dist(c.pts[0], c.pts[c.pts.length - 1]), 2) + 1e-9; }, acrossOf = function (c) { if (!straight(c) && K.isFlat(c.pts)) { var n = V.norm(K.newell(c.pts)); return V.dot(n, T.axesOf().f) > 0 ? V.mul(n, -1) : n; } var d = V.norm(V.sub(c.pts[c.pts.length - 1], c.pts[0])); return Math.abs(d[2]) > 0.9 ? V.mul(T.axes().y, 1) : T.axes().z; };
    tool('3DSURFEXTRUDE', ['SURFEXTRUDE', 'EXTRUDE3'], 'Extrude', async function () {
        var c = await curves('Extrude: click the curve or outline to pull into a wall', { max: 1 }); if (!c) return false; c = c[0]; var n = acrossOf(c), p = c.pts[0], d = 0;
        return shaping('Move to set the height and click, or type it', { name: 'Extruded surface', from: [c], line: { p: p, d: n }, base: p, fields: function () { return [{ k: 'd', name: 'Height', v: d, at: V.mad(p, n, d / 2) }]; }, adjust: function (h, l) { h.t = Math.abs(l.d) * (h.t < 0 || l.d < 0 ? -1 : 1); h.p = V.mad(p, n, h.t); return h; }, live: function (h) { d = h.t; }, typed: typedLen, onTyped: function (t) { d = t.d * (d < 0 ? -1 : 1); }, state: function () { return d; }, make: function () { return Math.abs(d) < 0.01 ? null : K.wall(c, V.mul(n, d)); }, preview: function () { return { lines: lines(c) }; } });
    });
    tool('3DLOFT', ['LOFT3'], 'Loft', async function () {
        var c = await curves(function (n) { return n < 2 ? 'Loft: click ' + (n ? 'the next' : 'the first') + ' outline or curve, in order' : 'Click the next one, or Enter makes the loft  (' + n + ' picked)'; }, { min: 2, kw: function () { return solidKw(true); }, onKw: flipSolid, ok: function (x, got) { if (got.length && got[0].closed !== x.closed) { A.toast('Use only closed outlines, or only open curves', 'warn'); return false; } return true; } }); if (!c) return false; add(K.loft(c, toggle.solid), 'Loft', c); return true;
    });
    tool('3DREVOLVE', ['REVOLVE3'], 'Revolve', async function () {
        var c = await curves('Revolve: click the outline or curve to turn', { max: 1 }); if (!c) return false; c = c[0]; var a = await T.pt('Click the axis: an edge or 2D line, or its first point', { preview: function () { return { lines: lines(c) }; } }), o, ax; if (!a) return true;
        if (a.k === 'edge' && !a.edge.edge.c) { o = a.edge.a; ax = V.norm(V.sub(a.edge.b, a.edge.a)); }
        else if (a.k !== 'end' && a.k !== 'typed') { var at = T.project(a.p), e2 = at && T.pickAny(at.x, at.y, { notes: false }), w = T.to2(a.p), best = Infinity; if (e2 && e2.k === 'ent' && e2.ent.type !== 'circle' && e2.ent.type !== 'arc' && e2.ent.type !== 'ellipse') E.prims(e2.ent).forEach(function (s) { if (s.t !== 'seg') return; var z = G.distSeg(w, s.a, s.b); if (z < best) { best = z; o = T.to3(s.a); ax = V.norm(V.sub(T.to3(s.b), o)); } }); } if (!ax) { var b = await T.pt('Click the second point of the axis', { base: a.p, preview: function (q) { return { lines: lines(c).concat([L(a.p, q.p, GOLD, 2, DASH)]) }; } }); if (!b || V.dist(a.p, b.p) < 0.01) return true; o = a.p; ax = V.norm(V.sub(b.p, a.p)); }
        var side = null, cross = c.pts.some(function (p) { var d = V.sub(p, o); d = V.mad(d, ax, -V.dot(d, ax)); if (V.len(d) < 0.01) return false; if (!side) { side = d; return false; } return V.dot(d, side) < -1e-6 * V.len(d) * V.len(side); }); if (cross) { A.toast('The axis has to run beside the outline, not through it', 'warn'); return true; }
        var ang = 360, far = c.pts.reduce(function (m, p) { return V.dist(p, o) > V.dist(m, o) ? p : m; }, c.pts[0]); return shaping('Type the angle, or click for ' + ang + '\u00b0', { name: 'Revolve', from: [c], kw: function () { return solidKw(c.closed); }, onKw: flipSolid, scan: function (x, y) { return { p: T.ground(x, y), k: 'scan' }; }, fields: function () { return [{ k: 'a', name: 'Angle', ang: true, v: ang, at: far }]; }, adjust: function (h, l) { ang = Math.max(-360, Math.min(360, l.a)) || 360; return h; }, typed: function (t) { var v = parseFloat(t); return v ? { a: v } : null; }, onTyped: function (t) { ang = Math.max(-360, Math.min(360, t.a)); }, state: function () { return ang + '|' + toggle.solid; }, make: function () { return K.revolve(c, o, ax, ang * RAD, toggle.solid); }, preview: function () { return { lines: lines(c).concat([L(V.mad(o, ax, -1e4), V.mad(o, ax, 1e4), GOLD, 1.5, DASH)]) }; } });
    });
    var rimOf = function (c) { var k = 1, sharp = new Set(K.corners(c)); return c.pts.map(function (p, i) { if (sharp.has(i)) k++; return { p: p, c: c.pts.length > 12 ? k : 0 }; }); };
    tool('3DSWEEP', ['SWEEP3', 'FOLLOWME', '3DFOLLOW'], 'Sweep', async function () { // also what SketchUp calls Follow Me
        var s0 = T.sel, q0 = T.baked().filter(T.mine)[0], way = null, one2 = A.selected(); if (s0.f.size === 1 && q0) { var f0 = q0.mesh.f.filter(function (f) { return s0.f.has(f.i); })[0]; way = { pts: f0.o.map(function (i) { return q0.b.P[i]; }), closed: true }; } else if (s0.e.size && q0) { var l0 = q0.mesh.e.filter(function (e) { return s0.e.has(e.i); }); way = chain(q0, l0[0], true, l0); } else if (one2.length === 1 && T.flat2(one2[0])) way = T.path2(one2[0]); var pre = !!way; // the path can be chosen first
        var at = null, c = await curves('Sweep: click the outline or curve that is ' + (pre ? 'swept along the chosen path' : 'swept'), { max: 1, faces: 'first', shown: way ? [way] : [] }); if (!c) return false; c = c[0]; if (!way) { var w = await curves('Click the path: an edge, a curve, a face to go around, or a 2D line', { max: 1, shown: [c], not: c, ok: function (x) { if (x.key === c.key) A.toast('That is the outline. Click the path it follows', 'warn'); return x.key !== c.key; } }); if (!w) return true; way = w[0]; }
        if (!pre && !c.closed && way.closed && K.isFlat(way.pts)) { // a path that starts in an outline was clicked first: the two trade places
            var wn = V.norm(K.newell(way.pts)), z = c.pts.length - 1; if ([[0, 1], [z, z - 1]].some(function (k) { var p = c.pts[k[0]], at2 = V.sub(p, way.pts[0]); return Math.abs(V.dot(at2, wn)) < 0.01 && Math.abs(V.dot(V.norm(V.sub(c.pts[k[1]], p)), wn)) > 0.5 && !way.pts.some(function (a, i) { var b = way.pts[(i + 1) % way.pts.length], d = V.sub(b, a), t = Math.max(0, Math.min(1, V.dot(V.sub(p, a), d) / V.dot(d, d))); return V.dist(p, V.mad(a, d, t)) < 0.05; }); })) { z = c; c = way; way = z; }
        }
        var go = function (c, way) {
            var n = straight(c) ? null : V.norm(K.newell(c.pts)); if (n && !K.isFlat(c.pts)) n = null; if (!n) { var mid = c.pts[0], bd = Infinity; way.pts.forEach(function (p, i) { var b = way.pts[(i + 1) % way.pts.length]; if (i === way.pts.length - 1 && !way.closed) return; var z = V.dist(mid, V.lerp(p, b, 0.5)); if (z < bd) { bd = z; n = V.norm(V.sub(b, p)); } }); }
    return K.follow([rimOf(c)], n, way.pts, way.closed, !c.closed);
        }, m = go(c, way), prof = c; if ((!m || !m.f.length) && !pre) { m = go(way, c); prof = way; } // picked the other way around
        if (!m || !m.f.length) { A.toast('The outline has to stand across the path', 'warn'); return true; } add(m, 'Sweep', [prof]); return true;
    });
    tool('3DNETWORK', ['SURFNETWORK'], 'Network', async function () {
        var open = function (c) { if (c.closed) { A.toast('Use open curves for a network', 'warn'); return false; } return true; }, o = { how: 'side', faces: false, min: 2, ok: open }, a = await curves('Network: click the curves that run one way', o); if (!a) return false; var b = await curves('Now click the curves that cross them', Object.assign({}, o, { shown: a })); if (!b) return true; var r = K.network(a, b); if (r.err) { A.toast(r.err, 'warn'); return true; } add(r.m, 'Network surface', a.concat(b)); return true;
    });
    var runOf = function (c) { return c.q ? K.runOn(c.q.mesh, c.q.b.P, c.ids, c.closed) : null; }, runAt = function (c, run, pts) { return pts.map(function (p) { var b = 0, d = Infinity; c.pts.forEach(function (q, i) { var z = V.dist(p, q); if (z < d) { d = z; b = i; } }); return one(run[b]); }); };
    var bulgy = function (at) { return { scan: function (x, y) { return { p: T.ground(x, y), k: 'scan' }; }, fields: function () { return [{ k: 'b', label: 'Bulge', name: 'Bulge', plain: true, v: T.bulge, at: at }]; }, adjust: function (h, l) { T.bulge = Math.max(-3, Math.min(3, l.b)); return h; }, typed: function (t) { var v = parseFloat(t); return isFinite(v) ? { b: v } : null; }, onTyped: function (t) { T.bulge = Math.max(-3, Math.min(3, t.b)); }, state: function () { return T.bulge; } }; }; T.bulge = 0.5;
    tool('3DBLEND', ['SURFBLEND'], 'Blend', async function () {
        var c = await curves(function (n) { return n ? 'Click the edge to blend to' : 'Blend: click the edge of the first surface'; }, { how: 'side', faces: false, min: 2, max: 2, ok: function (x, got) { if (got.length && got[0].closed !== x.closed) { A.toast('Both have to be closed, or both open', 'warn'); return false; } return true; } }); if (!c) return false;
        var q = K.match(c, c[0].closed ? 120 : 48), r = q.rows, mid = function (l) { return l.reduce(function (a, p) { return V.mad(a, p, 1 / l.length); }, [0, 0, 0]); }, go = V.norm(V.sub(mid(r[1]), mid(r[0]))), t = c.map(function (x, k) { var run = runOf(x); return run ? runAt(x, run, r[k]) : r[k].map(function () { return k ? V.mul(go, -1) : go; }); });
        return shaping('Type how round the blend is, or click to take it', Object.assign(bulgy(V.lerp(r[0][0], r[1][0], 0.5)), { name: 'Blend surface', from: c, make: function () {
            var m = K.blend(r[0], t[0], r[1], t[1], c[0].closed, T.bulge), a = mid(r[0]), x = V.norm(V.sub(mid(r[1]), a)), s = 0; if (!m || !c[0].closed) return m; // a tube: its front is the outside
            m.f.forEach(function (f) { var d = V.sub(m.v[f.o[0]], a); s += V.dot(K.newell(f.o.map(function (i) { return m.v[i]; })), V.mad(d, x, -V.dot(d, x))); }); if (s < 0) m.f.forEach(K.flip); m.faced = true; return m;
        }, preview: function () { return { lines: flatten(c.map(function (x) { return lines(x); })) }; } }));
    });
    tool('3DPATCH', ['SURFPATCH'], 'Patch', async function () {
        var c = await curves('Patch: click the rim of the hole to close', { how: 'rim', max: 1, ok: function (x) { if (!x.closed) A.toast('The rim has to go all the way around', 'warn'); return x.closed; } }); if (!c) return false; c = c[0]; var run = runOf(c), pts = c.pts.length < 40 || run ? K.steps(c, Math.max(48, c.pts.length + c.pts.length % 2)) : c.pts, out = run ? runAt(c, run, pts) : null; if (!out && K.isFlat(c.pts)) { add(K.patch(c.pts, null, 0), 'Patch', [c]); return true; }
        return shaping('Type how much the patch bulges, or click to take it', Object.assign(bulgy(pts[0]), { name: 'Patch', from: [c], make: function () { return K.patch(pts, out, T.bulge); }, preview: function () { return { lines: lines(c) }; } }));
    });
    // like F in Blender. Edges chosen first are filled at once; else it asks for them and shows the face while they are picked
    tool('3DFILL', ['FILL', 'FILLFACE', 'MAKEFACE'], 'Fill Face', async function () {
        var front = function (r, to) { // a face with nothing around it looks to the camera
            if (r.m && r.lone) { var i = to && T.inst(to), f0 = T.axesOf().f; r.m.f.forEach(function (f) { if (!r.f.has(f.i)) return; var n = K.newell(f.o.map(function (v) { return i ? X.on(i.m, r.m.v[v]) : r.m.v[v]; })); if (f0 && V.dot(n, f0) > 0) K.flip(f); }); } return r;
        }, finish = function (to, r) { A.snapshot(); putMesh(to, r.m); if (to === T.ctx) T.setSel({ f: r.f }); else T.clear(); T.done(); A.log(K.solid(r.m) ? 'Filled. The shape is closed now, a solid' : 'Filled'); };
        if (T.sel.e.size) { var r0 = front(K.fill(T.mesh(), T.sel.e), T.ctx); if (r0.err) A.toast(r0.err, 'warn'); else finish(T.ctx, r0); return false; }
        T.clear(); return T.pulling(async function (back) {
            var got = [], at = null, res = null, why = null, to = null, mix = false, M = T.model();
            var make = function () { // all from one shape: the face goes in there. From more than one, or a 2D line: a new surface
                back(); res = null; why = null; if (!got.length) return; to = got[0].q ? target(got[0].q) : null; mix = got.some(function (c) { return !c.q || target(c.q) !== to; });
                if (!mix) { var ids = new Set(); got.forEach(function (c) { c.es.forEach(function (e) { ids.add(e.i); }); }); res = K.fill(meshOf(to), ids); if (res.m) putMesh(to, front(res, to).m); }
                else { var m = K.mesh(); got.forEach(function (c) { var b = m.v.length, k = m.n++; c.pts.forEach(function (p, i) { m.v.push(p.slice()); if (i || c.closed) m.e.push(Object.assign({ i: m.n++, a: i ? b + i - 1 : b + c.pts.length - 1, b: b + i }, c.pts.length > 5 ? { c: k } : {})); }); }); K.weld(m); res = K.fill(m, new Set(m.e.map(function (e) { return e.i; }))); if (res.m) { M.defs = Object.assign({}, M.defs, { '~': { name: '', mesh: res.m } }); M.insts = M.insts.concat([{ id: '~', def: '~', m: X.I() }]); } }
                if (res.err) { why = res.err; res = null; }
            };
            for (;;) {
                var q = await T.pt('Fill Face: ' + (got.length ? 'click more edges, or Enter to fill' : 'click the edges around the opening'), {
                    scan: function (x, y) {
                        var w = T.pickAny(x, y, { notes: false }); at = null; T.hot = null;
                        if (w && w.hit && w.hit.edge && reach(w.hit.q)) { var hq = w.hit.q, e = w.hit.edge; at = { q: hq, es: e.c ? hq.mesh.e.filter(function (o) { return o.c === e.c; }) : [e], key: target(hq) + ':' + (e.c ? 'c' + e.c : e.i) }; var ch = chain(hq, e, true, at.es); at.pts = ch.pts; at.closed = ch.closed; }
                        else if (w && w.k === 'ent' && T.flat2(w.ent)) { at = T.path2(w.ent); at.key = '2:' + w.ent.id; } return { p: T.ground(x, y), k: 'scan' };
                    }, preview: function () { return { lines: flatten(got.map(function (c) { return lines(c); })).concat(at ? lines(at, '#6aa2ff', 3.5) : []), tip: got.length > 1 && why ? why : '' }; }
                });
                if (!q) break; if (!at) { A.toast('Point at an edge, a curve or a 2D line', 'warn'); continue; } T.busy = true; var i = got.findIndex(function (c) { return c.key === at.key; }); if (i >= 0) got.splice(i, 1); else got.push(at); make();
            }
            var done = res; back(true); if (!got.length) return false; if (!done) { A.toast(why || 'That does not make a face', 'warn'); return true; }
            if (mix) add(done.m, 'Filled face'); else finish(to, done); return true;
        });
    });
    tool('3DPLANAR', ['PLANESURF'], 'Planar', async function () {
        var c = await curves('Planar: click closed outlines in one flat plane. Ones inside become holes', { ok: function (x, got) { if (!x.closed || !K.isFlat(x.pts)) { A.toast(x.closed ? 'That outline is not flat. Use Patch for it' : 'The outline has to be closed', 'warn'); return false; } return true; } }); if (!c) return false;
        var n = V.norm(K.newell(c[0].pts)), B = K.planeOf(n, c[0].pts[0]), s = []; if (c.some(function (x) { return x.pts.some(function (p) { return Math.abs(V.dot(n, p) - B.d) > 0.01; }); })) { A.toast('The outlines are not all in one plane', 'warn'); return true; } c.forEach(function (x, k) { var r = rimOf(x); x.pts.forEach(function (p, i) { var z = { a: K.flat(B, p), b: K.flat(B, x.pts[(i + 1) % x.pts.length]) }; if (r[i].c) z.c = k + '.' + r[i].c; s.push(z); }); });
        var ar = K.areas(s, 0.005), m = K.mesh(), to = function (q) { return V.add(V.add(V.mul(B.u, q[0]), V.mul(B.v, q[1])), V.mul(n, B.d)); }; var vs = {}, es = {}, cs = {}, vid = function (i) { if (vs[i] === undefined) { vs[i] = m.v.length; m.v.push(to(ar.pts[i])); } return vs[i]; };
        ar.cells.forEach(function (z) { if (z.depth % 2 === 0) return; var f = { i: m.n++, o: z.o.map(vid) }; if (z.h.length) f.h = z.h.map(function (l) { return l.map(vid); }); m.f.push(f); [z.o].concat(z.h).forEach(function (l) { l.forEach(function (a, k) { var b = l[(k + 1) % l.length], g = a < b ? a + '_' + b : b + '_' + a, u = ar.curve(a, b), e; if (es[g]) return; es[g] = 1; e = { i: m.n++, a: vid(a), b: vid(b) }; if (u) e.c = cs[u] = cs[u] || m.n++; m.e.push(e); }); }); }); add(m, 'Planar surface', c); return true;
    });
    tool('3DEXTEND', ['SURFEXTEND'], 'Extend', async function () {
        var c = await curves('Extend: click the open edge of a surface', { how: 'side', faces: false, max: 1, ok: function (x) { var n = x.q && count(x.q), ok = !!n && x.es.every(function (e) { return n(e) === 1; }); if (!ok) A.toast('Pick an edge with a surface on one side only', 'warn'); return ok; } }); if (!c) return false; c = c[0]; var run = runOf(c), to = target(c.q), k = Math.floor(c.pts.length / 2), p = c.pts.length === 2 ? V.lerp(c.pts[0], c.pts[1], 0.5) : c.pts[k], dir = one(c.pts.length === 2 ? run[0] : run[k]), d = 0, ids = new Set(c.es.map(function (e) { return e.i; }));
        return T.pulling(async function (back) {
            var orig = meshOf(to), inv = to ? X.inv(T.inst(to).m) : null, make = function (v) { var m = K.copy(orig), s = K.extend(c.q.b.P, c.ids, run, c.closed, v); if (inv) K.change(s, inv); K.join(m, s); var op = new K.Op(m); op.orient(); op.tidy(ids); op.straighten(); op.done(); return m; }, q = await T.pt('Move to set how far and click, or type it', { line: { p: p, d: dir }, base: p, typed: typedLen, fields: function () { return [{ k: 'd', name: 'Length', v: d, at: V.mad(p, dir, d / 2) }]; }, adjust: function (h, l) { h.t = Math.abs(l.d); h.p = V.mad(p, dir, h.t); return h; }, live: function (h) { var v = Math.max(0, h.t); if (v === d) return; d = v; back(); if (d > 0.01) putMesh(to, make(d)); }, preview: function () { return { lines: lines(c) }; } });
            back(true); if (!q) return true; if (q.typed) d = Math.abs(q.typed.d); if (d < 0.01) return true; var m = make(d); A.snapshot(); putMesh(to, m); T.done(); T.say(len(d), 'Extend'); return true;
        });
    });
    tool('3DSURFOFFSET', ['SURFOFFSET', 'THICKEN'], 'Offset Surface', async function () {
        var w = null, q = await T.pt('Offset Surface: click a surface, or a face of a solid', { scan: function (x, y) { var hf = T.pick(x, y, reach); w = hf; T.hot = hf ? { k: hf.inst && !T.ctx ? 'inst' : 'face', inst: hf.inst, face: hf.face, hit: hf } : null; return { p: hf ? hf.p : T.ground(x, y), k: 'scan' }; } }); if (!q) return false; if (!w) return true; T.busy = true; T.hot = null;
        var src = w.q.mesh, l = K.linked(src, new Set(), new Set([w.face.i])), part = K.part(src, l.e, l.f); if (K.solid(part)) part = K.part(src, new Set(), K.surface(src, w.face.i)); if (w.inst) K.change(part, w.inst.m); var n = w.fn, p = w.p, d = 0, body = K.solid(src, src.f.filter(function (f) { return l.f.has(f.i); })) ? null : { id: target(w.q), e: l.e, f: l.f }; return shaping(function () { return (T.thick ? 'Thicken' : 'Offset') + ': move to set the distance and click, or type it'; }, { name: 'Offset surface', gone: function () { return T.thick && body && function () { without(l.f.size === src.f.length && l.e.size === src.e.length && body.id && !T.ctx ? { id: body.id } : body); }; }, kw: function () { return [T.thick ? 'Surface only' : 'Thicken']; }, onKw: function () { T.thick = !T.thick; A.toast(T.thick ? 'The space between becomes a solid' : 'Only the new surface'); }, line: { p: p, d: n }, base: p, typed: typedLen, onTyped: function (t) { d = t.d * (d < 0 ? -1 : 1); }, fields: function () { return [{ k: 'd', name: 'Distance', v: d, at: V.mad(p, n, d / 2) }]; }, adjust: function (h, z) { h.t = Math.abs(z.d) * (h.t < 0 || z.d < 0 ? -1 : 1); h.p = V.mad(p, n, h.t); return h; }, live: function (h) { d = h.t; }, state: function () { return d + '|' + !!T.thick; }, make: function () { return Math.abs(d) < 0.01 ? null : K.offset(part, d, T.thick); }, preview: function () { return { lines: [L(p, V.mad(p, n, d), GOLD, 1.5, DASH)] }; } });
    });
})(window.EdgeCAD, window.E, window.G, window.M3);
