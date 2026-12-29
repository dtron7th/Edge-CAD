/* Xuan CAD magnetism, part 2: the magnetic parts, the Magnetism section of the Physics tab, and running it with Play.
   The parts are electrical-style models (elec-models.js), so placing, moving, saving and wiring work the same way.
   Any closed shape can be magnetic too: e.magn = { material, axis (radians), depth (mm) }.
   Scale: real metres = drawing mm / 1000 / world.magScale. Forces are the real ones; masses are the real ones too. */
(function (A, E) {
    'use strict';
    var S = window.MagSolver, M = A.elecModels, L = A.elec, P = A.physics, X = A.mag = {}, TAU = Math.PI * 2, T0 = 293.15;
    var N = '#e5484d', SO = '#3b82f6', LEAD = '#c3cad3', DARK = '#23282f', CU = '#c87b3e';
    var F = function (key, label, unit, min, tip, more) { return Object.assign({ key: key, label: label, unit: unit || '', min: min, tip: tip }, more || {}); };
    var pick = function (type) { return Object.keys(S.MATERIALS).filter(function (k) { return S.MATERIALS[k].type === type; }).map(function (k) { return [k, S.MATERIALS[k].name]; }); };
    var HARD = F('material', 'Material', '', null, '', { opts: pick('hard') }), SOFT = F('material', 'Material', '', null, '', { opts: pick('soft') }), WEAK = F('material', 'Material', '', null, '', { opts: pick('weak') });
    var DEPTH = F('depth', 'Depth into the paper', 'mm', 0.001, 'At real size. A deeper piece is stronger and heavier');
    var letterN = function (x, y, h) { var w = h * 0.35; return ['l', [x - w, y - h / 2, x - w, y + h / 2, x + w, y - h / 2, x + w, y + h / 2], '#ffffff']; };
    var letterS = function (x, y, h) { var w = h * 0.32; return ['l', [x + w, y + h * 0.36, x + w * 0.4, y + h / 2, x - w * 0.5, y + h / 2, x - w, y + h * 0.3, x - w, y + h * 0.16, x - w * 0.4, y, x + w * 0.4, y, x + w, y - h * 0.16, x + w, y - h * 0.3, x + w * 0.5, y - h / 2, x - w * 0.4, y - h / 2, x - w, y - h * 0.36], '#ffffff']; };

    M.barmagnet = { name: 'Bar magnet', group: 'Magnets', w: 100, h: 28, solid: 'box', mag: 'hard', axis: 'x', body: 'dynamic', note: 'A permanent magnet. Red is north, blue is south: opposite ends pull together, equal ends push apart.',
        params: { material: 'n52', depth: 25 }, fields: [HARD, DEPTH], art: [['r', -50, -14, 50, 28, 'S'], ['r', 0, -14, 50, 28, 'N'], letterS(-32, 0, 15), letterN(32, 0, 15)] };
    M.discmagnet = { name: 'Disc magnet', group: 'Magnets', w: 40, h: 14, solid: 'box', mag: 'hard', axis: 'y', body: 'dynamic', note: 'A flat round magnet from the side, with its north face up.',
        params: { material: 'n52', depth: 32 }, fields: [HARD, DEPTH], art: [['r', -20, -7, 40, 7, 'S'], ['r', -20, 0, 40, 7, 'N']] };
    M.electromagnet = { name: 'Electromagnet', group: 'Coils', w: 74, h: 110, a: [-37, 34], b: [-37, -34], solid: 'box', mag: 'core', axis: 'y', body: 'static', note: 'A magnet only while current runs through its coil. Turn the current round and north and south swap.',
        params: { turns: 500, ohms: 4, henrys: 0.05, material: 'iron', watts: 80, length: 100, depth: 30 }, fields: [F('turns', 'Turns', '', 1), F('material', 'Core', '', null, '', { opts: pick('soft').concat([['air', 'Air (no core)']]) }), F('ohms', 'Coil resistance', '\u03a9', 0.0001), F('henrys', 'Inductance', 'H', 1e-9), F('watts', 'Most heat it can take', 'W', 0.001), F('depth', 'Core depth', 'mm', 0.001)],
        art: [['r', -15, -55, 30, 110, 'mat'], ['r', -28, 42, 56, 7, DARK], ['r', -28, -49, 56, 7, DARK]].concat([0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (i) { return ['r', -25, -41 + i * 9.2, 50, 8.4, CU]; }), [['l', [-25, 34, -37, 34], N], ['l', [-25, -34, -37, -34], SO]]) };
    M.pickup = { name: 'Pickup coil', group: 'Coils', w: 110, h: 60, a: [-55, 18], b: [-55, -18], mag: 'loop', note: 'A hollow coil cut in half, so a magnet can pass through. A moving magnet makes electricity in it.',
        params: { turns: 800, ohms: 20, henrys: 0.02, watts: 10 }, fields: [F('turns', 'Turns', '', 1), F('ohms', 'Coil resistance', '\u03a9', 0.0001), F('henrys', 'Inductance', 'H', 1e-9), F('watts', 'Most heat it can take', 'W', 0.001)],
        art: [['r', -46, -28, 4, 56, DARK], ['r', 42, -28, 4, 56, DARK]].concat([0, 1, 2, 3, 4].map(function (i) { return ['c', -36, -22 + i * 11, 5, CU]; }), [0, 1, 2, 3, 4].map(function (i) { return ['c', 36, -22 + i * 11, 5, CU]; }), [['l', [-46, 18, -55, 18], N], ['l', [-46, -18, -55, -18], SO]]) };
    M.through = { name: 'Wire through the paper', group: 'Coils', w: 30, h: 40, a: [-8, 20], b: [8, 20], solid: null, mag: 'through', note: 'A wire seen end on. Its field runs around it in circles. A dot means the current comes toward you, a cross means away.',
        params: { ohms: 0.01, length: 100 }, fields: [F('length', 'Length', 'mm', 0.001), F('ohms', 'Resistance', '\u03a9', 0.00001)], art: [['l', [-8, 6, -8, 20], N], ['l', [8, 6, 8, 20], SO], ['c', 0, -5, 15, CU], ['c', 0, -5, 11, '#e8a26a']] };
    M.ironblock = { name: 'Iron block', group: 'Metal', w: 50, h: 50, solid: 'box', mag: 'soft', axis: 'x', body: 'dynamic', note: 'Not a magnet itself, but magnets pull it strongly.', params: { material: 'iron', depth: 40 }, fields: [SOFT, DEPTH], art: [['r', -25, -25, 50, 50, 'mat'], ['l', [-17, -9, 9, 17], '#aeb8c4'], ['l', [-17, 3, -3, 17], '#aeb8c4']] };
    M.ironball = { name: 'Iron ball', group: 'Metal', w: 30, h: 30, solid: 'round', mag: 'soft', axis: 'x', body: 'dynamic', note: 'A rolling iron ball that magnets pull in.', params: { material: 'iron', depth: 20 }, fields: [SOFT, DEPTH], art: [['c', 0, 0, 15, 'mat'], ['c', -5, 5, 3.5, '#dfe5ec']] };
    M.metalplate = { name: 'Metal plate', group: 'Metal', w: 200, h: 24, solid: 'box', mag: 'weak', axis: 'x', body: 'static', note: 'Copper, aluminum and gold do not stick to magnets, but they brake a magnet that moves past.', params: { material: 'copper', depth: 60 }, fields: [WEAK, DEPTH], art: [['r', -100, -12, 200, 24, 'mat']] };
    M.compass = { name: 'Compass', group: 'See and test', w: 60, h: 60, mag: 'compass', note: 'Its needle turns to point along the field. Red shows the way north to south.', params: {}, fields: [], art: [['c', 0, 0, 30, LEAD], ['c', 0, 0, 25, '#f4f1e6'], ['p', [0, 6, 21, 0, 0, -6], N, 'needle'], ['p', [0, 6, -21, 0, 0, -6], '#4a5462', 'needle'], ['c', 0, 0, 3, DARK]] };
    M.fieldmeter = { name: 'Field meter', group: 'See and test', w: 40, h: 60, mag: 'meter', note: 'Shows how strong the field is at the dot at its tip.', params: {}, fields: [], art: [['r', -14, -30, 28, 36, '#3a424d'], ['r', -10, -10, 20, 12, '#9fe0b8'], ['l', [0, 6, 0, 26], LEAD], ['c', 0, 28, 3, '#ffd24d']] };
    M.zone = { name: 'Field zone', group: 'See and test', w: 300, h: 300, mag: 'zone', note: 'An even field straight into the paper. Moving charges run in circles here, and metal is braked.', params: { field: 0.5 }, fields: [F('field', 'Field into the paper', 'T', null, 'Below 0 comes out of the paper')],
        art: [['r', -150, -150, 300, 300, 'rgba(59,130,246,0.12)']].concat([-100, 0, 100].reduce(function (o, x) { [-100, 0, 100].forEach(function (y) { o.push(['l', [x - 7, y - 7, x + 7, y + 7], '#5b8fe0'], ['l', [x + 7, y - 7, x - 7, y + 7], '#5b8fe0']); }); return o; }, [])) };
    M.charge = { name: 'Moving charge', group: 'See and test', w: 20, h: 20, solid: 'round', mag: 'charge', body: 'dynamic', note: 'A small charged ball that flies off the way its arrow points. A field zone bends its path.', params: { charge: 0.1, speed: 0.6 }, fields: [F('charge', 'Charge', 'C', null, 'Below 0 is negative'), F('speed', 'Start speed', 'm/s', 0)], art: [['c', 0, 0, 10, '#ffb020'], ['l', [-5, 0, 6, 0, 2, 4, 6, 0, 2, -4], '#3a2a00']] };
    A.MAG_GROUPS = ['Magnets', 'Coils', 'Metal', 'See and test'];

    // ---------- scale ----------
    X.scale = function () { var z = +P.world().magScale; return z > 0 ? z : 1; };
    X.setScale = function (k) { P.world().magScale = k; };
    var isMag = function (e) { return e.type === 'elec' && M[e.kind] && !!M[e.kind].mag; };
    X.any = function () { return A.doc.ents.some(function (e) { return A.visible(e) && (isMag(e) || (e.magn && e.magn.material)); }); };
    // 1 is real size. Drawings from before models were always real size can hold bigger ones: later parts match those
    X.drawnAt = function () { return A.doc.ents.some(isMag) ? X.scale() : 1; };
    X.firstScale = function (s) { if (!X.any()) X.setScale(s); };
    var lam = function () { return 1000 * X.scale() / (P.world().upm || 100); }; // simulation metres in one real metre

    // ---------- the parts as solid bodies ----------
    var auto = P.autoKind, props = P.props;
    P.autoKind = function (e) { return e.type === 'elec' && M[e.kind] && M[e.kind].solid ? M[e.kind].body : auto(e); };
    var DENS = { core: 6500, charge: 800 };
    function density(e) { // for the flat simulation: the real weight of the piece
        var t = matOf(e), real = M[e.kind] && e.type === 'elec' ? DENS[M[e.kind].mag] || (S.MATERIALS[t] || {}).dens : (S.MATERIALS[t] || {}).dens; if (!real) return null;
        return Math.max(1e-6, real * depthOf(e) / Math.pow(lam(), 2));
    }
    P.props = function (e) {
        var o = props(e), own = e.phys && e.phys.density != null;
        if (!own && ((isMag(e) && M[e.kind].solid) || (e.magn && e.magn.material))) { var d = density(e); if (d) o.density = d; if (e.kind === 'charge') { o.friction = 0; o.bounce = 1; } }
        return o;
    };
    function matOf(e) { return e.magn ? e.magn.material : L.params(e).material; }
    function depthOf(e) { // real metres
        if (e.type === 'elec') return (L.params(e).depth || (e.kind === 'charge' ? 20 : 25)) * e.s / X.scale() / 1000;
        if (e.magn.depth > 0) return e.magn.depth / X.scale() / 1000;
        var b = E.bbox(e); return Math.min(b.x2 - b.x1, b.y2 - b.y1) / X.scale() / 1000;
    }
    X.color = function (e) { var m = S.MATERIALS[matOf(e)]; return m ? m.color : '#39414c'; };
    X.poleColor = function (e, f) { var o = run && run.byId[e.id]; return o && o.dead ? '#6d737d' : f === 'N' ? N : SO; };

    // ---------- everything magnetic in the drawing, at rest ----------
    var run = null, still = null, needles = {};
    function gather(live) {
        var Z = X.scale() * 1000, o = { list: [], loops: [], wires: [], zones: [], charges: [], byId: {}, live: live };
        A.doc.ents.forEach(function (e) {
            if (!A.visible(e)) return;
            var k = isMag(e) ? M[e.kind].mag : null, body = live ? P.bodyOf(e) : null, at = body ? body.getPosition() : null, upm = P.world().upm || 100;
            var org = at ? { x: at.x * upm / Z, y: at.y * upm / Z } : { x: 0, y: 0 }; // the body's origin in real metres
            var base = { e: e, body: body, org: org, dyn: !!(body && body.isDynamic()), mass: body && body.isDynamic() ? body.getMass() : Infinity, F: { x: 0, y: 0 }, tq: 0, T: T0 };
            var rel = function (p) { return { x: p.x / Z - org.x, y: p.y / Z - org.y }; };
            if (k === 'zone') { o.zones.push({ e: e, box: L.corners(e), B: L.params(e).field }); return; }
            if (k === 'charge') { o.charges.push(Object.assign(base, { q: L.params(e).charge })); return; }
            if (k === 'loop') { var m = M[e.kind], sc = e.s / Z, lp = Object.assign(base, S.loops(36 * sc, 50 * sc, L.params(e).turns), { c: rel(e.p), u: (e.rot || 0), sg: e.flip ? -1 : 1, i: 0 }); o.loops.push(lp); o.byId[e.id] = lp; return; }
            if (k === 'through') { var w = Object.assign(base, { c: rel(L.map(e)(0, -5)), i: 0, len: L.params(e).length * e.s / Z, soft: Math.pow(12 * e.s / Z, 2) }); o.wires.push(w); o.byId[e.id] = w; return; }
            var mat = k === 'hard' || k === 'soft' || k === 'weak' || k === 'core' ? matOf(e) : e.magn && e.magn.material, type = k === 'core' ? 'core' : mat && S.MATERIALS[mat] ? S.MATERIALS[mat].type : null;
            if (!type) return;
            // blocks: the piece cut up along its long side, so big plates can be magnetic in one place only
            var u, ww, hh, mid, area, D = depthOf(e);
            if (k) { var md = M[e.kind]; u = e.rot || 0; ww = (k === 'core' ? 30 : md.w) * e.s * (e.fx || 1) / Z; hh = md.h * e.s * (e.fy || 1) / Z; mid = rel(e.p); area = md.solid === 'round' ? Math.PI * ww * hh / 4 : ww * hh; }
            else {
                var pts = E.loop(e); if (!pts) return; u = e.magn.axis || 0; var c = Math.cos(-u), s = Math.sin(-u), x1 = 1e18, x2 = -1e18, y1 = 1e18, y2 = -1e18;
                pts.forEach(function (p) { var x = p.x * c - p.y * s, y = p.x * s + p.y * c; x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); });
                ww = (x2 - x1) / Z; hh = (y2 - y1) / Z; var mx = (x1 + x2) / 2, my = (y1 + y2) / 2; mid = rel({ x: mx * c + my * s, y: -mx * s + my * c }); area = Math.abs(G.polyArea(pts)) / Z / Z;
            }
            var cut = type === 'soft' || type === 'weak' ? Math.max(1, Math.min(8, Math.round(Math.max(ww, hh) / Math.min(ww, hh)))) : 1, along = ww >= hh, V = area * D / cut, full = S.block({ w: ww, h: hh, d: D });
            var ob = Object.assign(base, { type: type, mat: mat, blocks: [], poles: [], dead: false, axis: k ? md.axis : 'x', flip: !!e.flip });
            for (var i = 0; i < cut; i++) {
                var t = ((i + 0.5) / cut - 0.5) * (along ? ww : hh), lx = along ? t : 0, ly = along ? 0 : t;
                ob.blocks.push(S.block({ x: mid.x + lx * Math.cos(u) - ly * Math.sin(u), y: mid.y + lx * Math.sin(u) + ly * Math.cos(u), w: along ? ww / cut : ww, h: along ? hh : hh / cut, d: D, u: u, V: V, nx: full.nx, ny: full.ny }));
            }
            if (type === 'hard') { var mm = S.MATERIALS[mat].br * V / S.MU0; ob.blocks[0].m = ob.axis === 'y' ? { x: 0, y: ob.flip ? -mm : mm } : { x: mm, y: 0 }; S.setPoles(ob.blocks[0]); }
            if (type === 'core') ob.pr = L.params(e);
            ob.size = Math.max(ww, hh); ob.thin = Math.min(ww, hh);
            o.list.push(ob); o.byId[e.id] = ob;
        });
        return o;
    }
    function pose(o) { // where the body is now: a function from its own frame to real metres
        if (!o.body) return { c: 1, s: 0, x: 0, y: 0, a: 0 };
        var p = o.body.getPosition(), a = o.body.getAngle(), Z = X.scale() * 1000 / (P.world().upm || 100); return { c: Math.cos(a), s: Math.sin(a), x: p.x / Z, y: p.y / Z, a: a };
    }
    var put = function (q, p) { return { x: q.x + p.x * q.c - p.y * q.s, y: q.y + p.x * q.s + p.y * q.c }; };
    function place(o) { // poles in the world
        var q = o.now = pose(o); o.poles.length = 0;
        o.blocks.forEach(function (b) { b.poles.forEach(function (p) { var w = put(q, p); o.poles.push({ x: w.x, y: w.y, q: p.q, e: p.e }); }); });
    }
    // field of one coil seen in the world, for 1 ampere
    function loopAt(l, x, y) {
        var c = put(l.now, l.c), a = l.now.a + l.u, co = Math.cos(a), s = Math.sin(a), dx = x - c.x, dy = y - c.y, b = S.loopField(l, dx * co + dy * s, (-dx * s + dy * co), { x: 0, y: 0 });
        return { x: (b.x * co - b.y * s) * l.sg, y: (b.x * s + b.y * co) * l.sg };
    }
    function fieldAt(o, x, y, skip) { // total field (superposition), without that of one object
        var out = { x: 0, y: 0 };
        o.list.forEach(function (k) { if (k !== skip && !(skip && skip.body && k.body === skip.body)) S.poleField(k.poles, x, y, out); });
        o.loops.forEach(function (l) { if (Math.abs(l.i) > 1e-6) { var b = loopAt(l, x, y); out.x += b.x * l.i; out.y += b.y * l.i; } });
        o.wires.forEach(function (w) { if (w !== skip && Math.abs(w.i) > 1e-9) { var p = put(w.now, w.c); S.wireField(w.i, x - p.x, y - p.y, w.soft, out); } });
        return out;
    }
    function settle(o, mix) { // coils with a core follow their current; iron and other metal follow the field they are in
        o.loops.concat(o.wires).forEach(function (k) { k.now = pose(k); });
        o.list.forEach(function (k) {
            if (k.type === 'core') { var b = k.blocks[0], H = k.pr.turns * (k.i || 0) / b.h, B = S.coreB(k.pr.material, Math.abs(H)); b.m = { x: 0, y: (H < 0 ? -1 : 1) * (k.flip ? -1 : 1) * B * b.V / S.MU0 }; S.setPoles(b); }
            place(k);
        });
        o.list.forEach(function (k) {
            if (k.type !== 'soft' && k.type !== 'weak') return;
            var hot = S.MATERIALS[k.mat].curie && k.T > S.MATERIALS[k.mat].curie;
            k.blocks.forEach(function (b) {
                var a = k.now.a + b.u, c = Math.cos(a), s = Math.sin(a), B = { x: 0, y: 0 }, spots = [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]];
                spots.forEach(function (t) { var lx = t[0] * b.w, ly = t[1] * b.h, p = put(k.now, { x: b.x + lx * Math.cos(b.u) - ly * Math.sin(b.u), y: b.y + lx * Math.sin(b.u) + ly * Math.cos(b.u) }), f = fieldAt(o, p.x, p.y, k); B.x += (f.x * c + f.y * s) / 5; B.y += (-f.x * s + f.y * c) / 5; });
                var m = S.induced(b, k.mat, B, hot); b.B = B; b.next = { x: b.m.x + (m.x - b.m.x) * mix, y: b.m.y + (m.y - b.m.y) * mix };
            });
        });
        o.list.forEach(function (k) { if (k.type === 'soft' || k.type === 'weak') { k.blocks.forEach(function (b) { b.m = b.next; S.setPoles(b); }); place(k); } });
    }

    // ---------- every step while it runs ----------
    X.start = function () {
        run = null; still = null; needles = {}; view.at = 0;
        var o = gather(true); if (!o.list.length && !o.loops.length && !o.wires.length && !o.charges.length && !o.zones.length && !A.doc.ents.some(isMag)) return;
        run = o; var sim = L.sim();
        if (sim) sim.parts.forEach(function (q) { var k = o.byId[q.e.id]; if (k) k.part = q; });
        var W = P.world(), air = (W.air != null ? +W.air : 20) + 273.15; o.air = air;
        o.list.forEach(function (k) { k.T = air; if (k.dyn) k.body.setBullet(true); });
        o.charges.forEach(function (c) { if (!c.dyn) return; var a = c.e.rot || 0, v = L.params(c.e).speed * Math.sqrt(lam()); c.body.setGravityScale(0); c.body.setLinearDamping(0); c.body.setBullet(true); c.body.setLinearVelocity(A.physics.planck().Vec2(Math.cos(a) * v, Math.sin(a) * v)); });
        for (var i = 0; i < 4; i++) settle(o, 0.7);
        compasses(o, 1);
    };
    X.stop = function () { run = null; still = null; needles = {}; view.at = 0; };
    function compasses(o, h) {
        A.doc.ents.forEach(function (e) {
            if (e.kind !== 'compass' || e.type !== 'elec') return;
            var Z = X.scale() * 1000, p = P.shown(e).p, f = fieldAt(o, p.x / Z, p.y / Z), was = needles[e.id] != null ? needles[e.id] : e.rot || 0;
            if (Math.hypot(f.x, f.y) > 1.5e-5) { var d = Math.atan2(f.y, f.x) - was; d = Math.atan2(Math.sin(d), Math.cos(d)); was += d * (1 - Math.exp(-h * 7)); }
            needles[e.id] = was;
        });
    }
    X.needle = function (e) { if (!run) { need(); } var a = needles[e.id]; return a == null ? 0 : a - (e.rot || 0); };
    var tell = {};
    P.beforeStep.push(function (h) {
        var o = run; if (!o) return;
        var la = lam(), slow = Math.sqrt(la), hr = h / slow, Vec = A.physics.planck().Vec2, up = X.scale() * 1000 / (P.world().upm || 100);
        // 1. sources: currents from the circuits, heat
        o.list.concat(o.loops, o.wires).forEach(function (k) { k.F.x = k.F.y = 0; k.tq = 0; if (k.part) { k.i = k.part.s.failed ? 0 : k.part.s.ia; k.part.emf = 0; k.part.drag = 0; } });
        warm(o, h);
        // 2. fields and the magnetism they cause
        settle(o, 0.5);
        var vel = function (k, x, y) { if (!k.body || !k.dyn) return { x: 0, y: 0 }; var v = k.body.getLinearVelocityFromWorldPoint(Vec(x * up, y * up)); return { x: v.x / slow, y: v.y / slow }; };
        var push = function (k, x, y, fx, fy) { k.F.x += fx; k.F.y += fy; if (k.now) k.tq += (x - k.now.x) * fy - (y - k.now.y) * fx; };
        // 3. forces between magnetized pieces: every pole in the field of the others (this gives the pull and the turning together)
        var i, j, n = o.list.length;
        for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
            var a = o.list[i], b = o.list[j]; if ((a.body && a.body === b.body) || (!a.dyn && !b.dyn)) continue;
            a.poles.forEach(function (p) { var f = S.poleField(b.poles, p.x, p.y, { x: 0, y: 0 }); push(a, p.x, p.y, p.q * f.x, p.q * f.y); push(b, p.x, p.y, -p.q * f.x, -p.q * f.y); });
        }
        // coils: the force on a pole, and the voltage it makes in the coil while it moves (Faraday and Lenz)
        var coil = function (l, unit) {
            var emf = 0;
            o.list.forEach(function (k) {
                if (k === l || (k.body && k.body === l.body)) return;
                var gx = 0, gy = 0;
                k.poles.forEach(function (p) {
                    var u = unit(p.x, p.y), v = vel(k, p.x, p.y), w = vel(l, p.x, p.y); u.x *= p.q; u.y *= p.q;
                    if (l.segs) { push(k, p.x, p.y, u.x * l.i, u.y * l.i); push(l, p.x, p.y, -u.x * l.i, -u.y * l.i); }
                    emf += u.x * (v.x - w.x) + u.y * (v.y - w.y); gx += u.x; gy += u.y;
                });
                var mass = 1 / (1 / k.mass + 1 / l.mass); if (l.part && isFinite(mass)) l.part.drag += (gx * gx + gy * gy) * hr / mass;
                if (k.type === 'core' || k.type === 'soft') k.blocks.forEach(function (b) { // a magnetism that grows or fades counts as well
                    var was = b.was || b.m, a = k.now.a + b.u, dx = b.m.x - was.x, dy = b.m.y - was.y, p = put(k.now, b), u = unit(p.x, p.y); if (l.segs) emf += (u.x * (dx * Math.cos(a) - dy * Math.sin(a)) + u.y * (dx * Math.sin(a) + dy * Math.cos(a))) / h;
                });
            });
            if (l.part) l.part.emf = Math.max(-1e5, Math.min(1e5, emf));
        };
        o.loops.forEach(function (l) { coil(l, function (x, y) { return loopAt(l, x, y); }); });
        o.list.forEach(function (k) {
            if (k.type !== 'core' || !k.part) return;
            var b = k.blocks[0], unit = k.pr.turns / b.h * b.V, H = Math.max(1, Math.abs(k.i * k.pr.turns / b.h)), gain = Math.min(20, S.coreB(k.pr.material, H) / (S.MU0 * H)), one = S.block({ x: b.x, y: b.y, w: b.w, h: b.h, d: b.d, u: b.u }), list; // an open core gains about 20 times, not its full permeability
            one.m = { x: 0, y: unit * gain * (k.flip ? -1 : 1) }; list = S.setPoles(one).map(function (p) { var w = put(k.now, p); return { x: w.x, y: w.y, q: p.q, e: p.e }; });
            coil(k, function (x, y) { return S.poleField(list, x, y, { x: 0, y: 0 }); });
        });
        o.list.forEach(function (k) { k.blocks.forEach(function (b) { b.was = { x: b.m.x, y: b.m.y }; }); });
        // wires through the paper: they push the magnets, and the field pushes them (F = I L x B)
        o.wires.forEach(function (w, iw) {
            var c = put(w.now, w.c);
            o.list.forEach(function (k) { if (!k.dyn && !w.dyn) return; k.poles.forEach(function (p) { var f = S.wireField(w.i, p.x - c.x, p.y - c.y, w.soft, { x: 0, y: 0 }); push(k, p.x, p.y, p.q * f.x, p.q * f.y); push(w, c.x, c.y, -p.q * f.x, -p.q * f.y); }); });
            o.wires.slice(iw + 1).forEach(function (z) { var d = put(z.now, z.c), f = S.wireField(z.i, c.x - d.x, c.y - d.y, z.soft, { x: 0, y: 0 }), l = Math.min(w.len, z.len), fx = -w.i * l * f.y, fy = w.i * l * f.x; push(w, c.x, c.y, fx, fy); push(z, d.x, d.y, -fx, -fy); });
        });
        // 4. eddy currents: metal that is not magnetic brakes what moves past it
        o.list.forEach(function (k) {
            if (k.type !== 'weak') return;
            var sg = S.MATERIALS[k.mat].sigma;
            k.blocks.forEach(function (b) {
                var p = put(k.now, b), vk = vel(k, p.x, p.y);
                o.list.forEach(function (m) {
                    if ((m.type !== 'hard' && m.type !== 'core') || (!m.dyn && !k.dyn) || (m.body && m.body === k.body)) return;
                    var near = put(k.now, clampTo(k, b, m)), f = S.poleField(m.poles, near.x, near.y, { x: 0, y: 0 }), v = vel(m, near.x, near.y), B2 = f.x * f.x + f.y * f.y, ve = Math.min(b.V, Math.pow(m.size, 2) * m.thin), c0 = S.EDDY * sg * B2 * ve, inv = 1 / m.mass + 1 / k.mass, c = c0 / (1 + c0 * hr * inv);
                    push(m, m.now.x, m.now.y, -c * (v.x - vk.x), -c * (v.y - vk.y)); push(k, near.x, near.y, c * (v.x - vk.x), c * (v.y - vk.y));
                });
                if (k.dyn) o.zones.forEach(function (z) { if (!inZone(z, p)) return; var c0 = S.EDDY * sg * z.B * z.B * b.V, c = c0 / (1 + c0 * hr / k.mass); push(k, p.x, p.y, -c * vk.x, -c * vk.y); });
            });
        });
        // 5. hand it to the moving bodies
        o.list.concat(o.loops, o.wires).forEach(function (k) {
            if (!k.dyn) return; var f = Math.hypot(k.F.x, k.F.y); if (!(f > 1e-9) && !(Math.abs(k.tq) > 1e-9)) return;
            var most = Math.min(700, 14 * la) * k.mass /* less at real size, so touching magnets lie still */, r = f > most ? most / f : 1; k.body.applyForceToCenter(Vec(k.F.x * r, k.F.y * r), true);
            // F acts at the body's middle here, so the turning part is taken about that point
            k.body.applyTorque(k.tq * r * la, true);
        });
        o.charges.forEach(function (c) { // F = q v x B turns the path without changing the speed
            if (!c.dyn) return; var q = pose(c), v = c.body.getLinearVelocity(), t = 0; o.zones.forEach(function (z) { if (inZone(z, q)) t += c.q * z.B / c.mass * hr; });
            if (t) { var k = Math.cos(t), s = Math.sin(t); c.body.setLinearVelocity(Vec(v.x * k - v.y * s, v.x * s + v.y * k)); }
            c.path = c.path || []; c.path.push(q.x, q.y); if (c.path.length > 900) c.path.splice(0, 2);
        });
        compasses(o, h);
    });
    function clampTo(k, b, m) { // the spot in this block closest to the magnet
        var q = k.now, dx = m.now.x - q.x, dy = m.now.y - q.y, x = dx * q.c + dy * q.s - b.x, y = -dx * q.s + dy * q.c - b.y, c = Math.cos(b.u), s = Math.sin(b.u), lx = x * c + y * s, ly = -x * s + y * c;
        lx = Math.max(-b.w * 0.4, Math.min(b.w * 0.4, lx)); ly = Math.max(-b.h * 0.4, Math.min(b.h * 0.4, ly)); return { x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c };
    }
    function inZone(z, p) { var Z = X.scale() * 1000; return G.pointInPoly({ x: p.x * Z, y: p.y * Z }, z.box); }
    function warm(o, h) { // hot parts that touch a magnet heat it; past its Curie point it is no magnet any more
        var sim = L.sim(), Z = X.scale() * 1000, hot = sim ? sim.parts.filter(function (q) { return q.s.T > o.air + 25 && q.kind !== 'wire' && !q.s.failed; }) : [];
        o.list.forEach(function (k) {
            var goal = o.air;
            if (hot.length && k.now) hot.forEach(function (q) { if (o.byId[q.e.id] === k) return; var e = P.shown(q.e), r = (Math.max(M[q.kind].w, M[q.kind].h) * e.s + k.size * Z) * 0.55; if (Math.hypot(e.p.x - k.now.x * Z, e.p.y - k.now.y * Z) < r) goal = Math.max(goal, q.s.T); });
            k.T += (goal - k.T) * (1 - Math.exp(-h / 3));
            var m = S.MATERIALS[k.mat]; if (k.type === 'hard' && !k.dead && k.T > m.curie) { k.dead = true; k.blocks[0].m = { x: 0, y: 0 }; S.setPoles(k.blocks[0]); A.toast('Too hot: a magnet lost its magnetism', 'warn'); }
        });
    }

    // ---------- pictures of the field ----------
    var view = { at: 0, lines: [], map: null, cost: 0 }, seen = null;
    function need() { // the field when nothing runs
        if (still) return still; still = gather(false); for (var i = 0; i < 6; i++) settle(still, 0.7); needles = {}; compasses(still, 1e3); return still;
    }
    var chg = A.changed; A.changed = function () { still = null; view.at = 0; return chg.apply(this, arguments); };
    A.on('doc', function () { still = null; view.at = 0; });
    X.fieldAt = function (p) { var Z = X.scale() * 1000; return fieldAt(run || need(), p.x / Z, p.y / Z); };
    function trace(o, x, y, dir, solid, box) {
        var pts = [x, y], unit = box.unit, start = { x: x, y: y };
        for (var i = 0; i < 360; i++) {
            var f = fieldAt(o, x, y), b = Math.hypot(f.x, f.y); if (b < 1e-9) break;
            var near = 1e9; o.list.forEach(function (k) { k.poles.forEach(function (q) { near = Math.min(near, Math.hypot(q.x - x, q.y - y)); }); }); o.wires.forEach(function (w) { var c = put(w.now, w.c); near = Math.min(near, Math.hypot(c.x - x, c.y - y) * 0.6); });
            var st = Math.max(unit * 0.02, Math.min(unit * 0.35, near * 0.25)) * dir, mx = x + f.x / b * st / 2, my = y + f.y / b * st / 2, g = fieldAt(o, mx, my), c = Math.hypot(g.x, g.y) || 1;
            x += g.x / c * st; y += g.y / c * st; pts.push(x, y);
            if (x < box.x1 || x > box.x2 || y < box.y1 || y > box.y2) break;
            if (i > 4 && solid(x, y)) break;
            if (i > 12 && Math.hypot(x - start.x, y - start.y) < Math.abs(st) * 0.7) { pts.push(start.x, start.y); break; }
        }
        return pts;
    }
    function drawLines(o) {
        var out = [], Z = X.scale() * 1000, a = A.s2w(0, A.ch), z = A.s2w(A.cw, 0), sx = (z.x - a.x) / Z, sy = (z.y - a.y) / Z, box = { x1: a.x / Z - sx * 0.6, x2: z.x / Z + sx * 0.6, y1: a.y / Z - sy * 0.6, y2: z.y / Z + sy * 0.6 };
        var all = o.list.filter(function (k) { k.mid = { x: 0, y: 0 }; if (!k.poles.length) return false; var mx = 0, my = 0; k.blocks.forEach(function (b) { mx += b.x; my += b.y; }); var c = put(k.now, { x: mx / k.blocks.length, y: my / k.blocks.length }); k.mid = { x: c.x - k.now.x, y: c.y - k.now.y }; return true; });
        if (!all.length && !o.wires.some(function (w) { return Math.abs(w.i) > 0.01; })) return out;
        box.unit = Math.max.apply(null, all.map(function (k) { return k.size; }).concat([Math.sqrt(sx * sy) * 0.02]));
        var shapes = o.list.map(function (k) { return { k: k, poly: E.loop(P.shown(k.e)) }; }).filter(function (s) { return s.poly; }), solid = function (x, y) { var p = { x: x * Z, y: y * Z }; return shapes.some(function (s) { return s.k.type !== 'weak' && G.pointInPoly(p, s.poly); }); };
        var src = all.filter(function (k) { return k.type === 'hard' || k.type === 'core'; }); if (src.length > 8) src = src.slice(0, 8);
        var count = Math.max(7, Math.round(16 / Math.sqrt(src.length || 1)));
        src.forEach(function (k) {
            var b = k.blocks[0], my = Math.abs(b.m.y) > Math.abs(b.m.x), m = my ? b.m.y : b.m.x; if (!(Math.abs(m) > 1e-6)) return;
            // start across the north face, and for a long magnet also along the sides near that end
            var sg = m > 0 ? 1 : -1, len = my ? b.h : b.w, wide = my ? b.w : b.h, seeds = [], n = Math.max(5, Math.round(count * 0.55)), i;
            for (i = 0; i < n; i++) seeds.push([len / 2 + wide * 0.04, ((i + 0.5) / n - 0.5) * wide * 0.96]);
            if (len > wide * 1.2) [0.44, 0.33, 0.2].forEach(function (f) { seeds.push([len * f, wide * 0.54], [len * f, -wide * 0.54]); });
            seeds.forEach(function (d) { var l = d[0] * sg, x = my ? d[1] : l, y = my ? l : d[1], w = put(k.now, { x: b.x + x * Math.cos(b.u) - y * Math.sin(b.u), y: b.y + x * Math.sin(b.u) + y * Math.cos(b.u) }); if (!solid(w.x, w.y) || k.type === 'core') out.push(trace(o, w.x, w.y, 1, solid, box)); });
        });
        o.wires.forEach(function (w) { if (Math.abs(w.i) < 0.01) return; var c = put(w.now, w.c), r0 = Math.sqrt(w.soft); [1.8, 3, 4.8, 7.4, 11].forEach(function (f) { out.push(trace(o, c.x + r0 * f, c.y, 1, function () { return false; }, box)); }); });
        return out;
    }
    var RAMP = [[20, 30, 70, 0], [40, 90, 220, 90], [40, 200, 190, 130], [250, 210, 50, 165], [240, 80, 50, 195], [255, 235, 225, 215]];
    function drawMap(o) {
        var w = 72, h = Math.max(8, Math.round(72 * A.ch / A.cw)), cv = view.canvas || (view.canvas = document.createElement('canvas')); cv.width = w; cv.height = h;
        var c = cv.getContext('2d'), im = c.createImageData(w, h), Z = X.scale() * 1000;
        for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
            var p = A.s2w((x + 0.5) / w * A.cw, (y + 0.5) / h * A.ch), f = fieldAt(o, p.x / Z, p.y / Z), t = Math.max(0, Math.min(0.9999, (Math.log10(Math.hypot(f.x, f.y) + 1e-12) + 5) / 5)) * 5, i = Math.floor(t), r = RAMP[i], s = RAMP[Math.min(5, i + 1)], k = (y * w + x) * 4; // 0.01 mT to 1 T
            for (var q = 0; q < 4; q++) im.data[k + q] = r[q] + (s[q] - r[q]) * (t - i);
        }
        c.putImageData(im, 0, 0); return cv;
    }
    X.under = function (c) {
        if (!A.doc || !X.any()) return;
        var s = A.settings, lines = s.magLines !== false, map = !!s.magMap; if (!lines && !map) return;
        var o = run || need(), now = performance.now(), v = A.doc.view, key = v.cx + ',' + v.cy + ',' + v.scale + ',' + A.cw + ',' + A.ch + lines + map;
        if (!view.at || key !== view.key ? now - view.at > view.cost * 2 || !run : run && !P.paused && now - view.at > Math.max(70, view.cost * 5)) {
            view.lines = lines ? drawLines(o) : []; view.map = map ? drawMap(o) : null; view.key = key; view.at = performance.now(); view.cost = view.at - now;
        }
        c.save();
        if (map && view.map) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(view.map, 0, 0, A.cw, A.ch); }
        if (lines) {
            var Z = X.scale() * 1000; c.setLineDash([]); c.lineWidth = 1.3; c.strokeStyle = 'rgba(150,185,255,0.62)'; c.fillStyle = 'rgba(190,212,255,0.95)'; c.lineJoin = 'round';
            view.lines.forEach(function (l) {
                if (l.length < 8) return; var pts = []; for (var i = 0; i < l.length; i += 2) pts.push(A.w2s({ x: l[i] * Z, y: l[i + 1] * Z }));
                c.beginPath(); pts.forEach(function (p, i) { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); c.stroke();
                var m = Math.floor(pts.length / 2), a = pts[m - 1], b = pts[m], an = Math.atan2(b.y - a.y, b.x - a.x); c.beginPath(); c.moveTo(b.x + Math.cos(an) * 5, b.y + Math.sin(an) * 5); c.lineTo(b.x + Math.cos(an + 2.5) * 5, b.y + Math.sin(an + 2.5) * 5); c.lineTo(b.x + Math.cos(an - 2.5) * 5, b.y + Math.sin(an - 2.5) * 5); c.fill();
            });
        }
        c.restore();
    };
    X.tesla = function (b) { return L.si(b, 'T'); };
    var over = L.overlay;
    L.overlay = function (c) {
        L.clearTags(); over.apply(this, arguments);
        if (!A.doc || !X.any()) return;
        var Z = X.scale() * 1000; c.save();
        A.doc.ents.forEach(function (e) {
            if (!A.visible(e)) return;
            if (e.type === 'elec' && e.kind === 'fieldmeter') { var sh = P.shown(e), f = X.fieldAt(L.map(sh)(0, 28)), b = L.corners(sh).map(A.w2s); L.tag(c, (b[0].x + b[2].x) / 2, Math.max(b[0].y, b[1].y, b[2].y, b[3].y) + 6, [X.tesla(Math.hypot(f.x, f.y))], null); }
            if (e.magn && S.MATERIALS[e.magn.material] && S.MATERIALS[e.magn.material].type === 'hard') poles(c, e);
            if (run && e.kind === 'through' && e.type === 'elec') { var w = run.byId[e.id], p = A.w2s(L.map(P.shown(e))(0, -5)), r = 7 * e.s * A.doc.view.scale; if (w && Math.abs(w.i) > 1e-3) { c.strokeStyle = c.fillStyle = '#1c1206'; c.lineWidth = Math.max(1.5, r * 0.25); c.beginPath(); if (w.i > 0) { c.arc(p.x, p.y, r * 0.4, 0, TAU); c.fill(); } else { c.moveTo(p.x - r * 0.7, p.y - r * 0.7); c.lineTo(p.x + r * 0.7, p.y + r * 0.7); c.moveTo(p.x + r * 0.7, p.y - r * 0.7); c.lineTo(p.x - r * 0.7, p.y + r * 0.7); c.stroke(); } } }
        });
        if (run) {
            run.charges.forEach(function (q) { if (!q.path) return; c.beginPath(); for (var i = 0; i < q.path.length; i += 2) { var p = A.w2s({ x: q.path[i] * Z, y: q.path[i + 1] * Z }); if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); } c.strokeStyle = 'rgba(255,176,32,0.8)'; c.lineWidth = 1.5; c.setLineDash([4, 4]); c.stroke(); c.setLineDash([]); });
            if (A.settings.magForce) run.list.forEach(function (k) {
                var f = Math.hypot(k.F.x, k.F.y); if (f < 0.005 || !k.now) return; k.show = k.show ? k.show + (f - k.show) * 0.15 : f;
                var m = k.blocks[0], c0 = put(k.now, k.blocks.length > 1 ? { x: 0, y: 0 } : m), s = A.w2s({ x: c0.x * Z, y: c0.y * Z }), len = 24 + 16 * Math.max(0, Math.log10(f / 0.01)), ux = k.F.x / f, uy = -k.F.y / f, x = s.x + ux * len, y = s.y + uy * len, an = Math.atan2(uy, ux);
                c.strokeStyle = c.fillStyle = '#ffe14d'; c.lineWidth = 3; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(x, y); c.stroke(); c.beginPath(); c.moveTo(x + ux * 8, y + uy * 8); c.lineTo(x + Math.cos(an + 2.3) * 8, y + Math.sin(an + 2.3) * 8); c.lineTo(x + Math.cos(an - 2.3) * 8, y + Math.sin(an - 2.3) * 8); c.fill();
                L.tag(c, x + ux * 26, y + uy * 18 - 10, [L.si(+k.show.toPrecision(2), 'N')], null);
            });
        }
        if (A.settings.magMap) { var gx = 12, gy = 52, g = c.createLinearGradient(gx, 0, gx + 120, 0); RAMP.slice(1).forEach(function (r, i) { g.addColorStop(i / 4, 'rgb(' + r.slice(0, 3).join(',') + ')'); }); c.fillStyle = g; c.fillRect(gx, gy, 120, 7); c.fillStyle = '#c9d1db'; c.font = '10px "Segoe UI", Roboto, sans-serif'; c.textBaseline = 'top'; c.textAlign = 'left'; c.fillText('0.1 mT', gx, gy + 10); c.textAlign = 'right'; c.fillText('1 T', gx + 120, gy + 10); }
        c.restore();
    };
    function poles(c, e) { // N and S on a shape that was made a magnet
        var x = P.shown(e), b = E.loop(x); if (!b) return; var o = run && run.byId[e.id]; if (o && o.dead) return;
        var a = (e.magn.axis || 0) + (o ? o.now.a : 0), mx = 0, my = 0, lo = 1e18, hi = -1e18; b.forEach(function (p) { mx += p.x / b.length; my += p.y / b.length; }); b.forEach(function (p) { var t = (p.x - mx) * Math.cos(a) + (p.y - my) * Math.sin(a); lo = Math.min(lo, t); hi = Math.max(hi, t); });
        [['N', hi, N], ['S', lo, SO]].forEach(function (k) { var s = A.w2s({ x: mx + Math.cos(a) * k[1] * 0.68, y: my + Math.sin(a) * k[1] * 0.68 }); c.beginPath(); c.arc(s.x, s.y, 9, 0, TAU); c.fillStyle = k[2]; c.fill(); c.fillStyle = '#fff'; c.font = 'bold 11px "Segoe UI", Roboto, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k[0], s.x, s.y + 0.5); });
    }

    // ---------- settings ----------
    X.info = function (e, info, p) {
        var o = need().byId[e.id], k = M[e.kind].mag; if (!o) return;
        if (k === 'hard') { info('Strength', L.si(Math.hypot(o.blocks[0].m.x, o.blocks[0].m.y), 'A\u00b7m\u00b2')); info('Loses it above', Math.round(S.MATERIALS[p.material].curie - 273) + ' \u00b0C'); }
        if (k === 'hard' || k === 'soft' || k === 'weak') { var V = 0; o.blocks.forEach(function (b) { V += b.V; }); info('Real weight', +(V * S.MATERIALS[p.material].dens).toPrecision(3) + ' kg'); }
        if (k === 'soft') info('Most field it holds', S.MATERIALS[p.material].sat + ' T');
        if (k === 'core') info('Field at 1 A', L.si(S.coreB(p.material, p.turns / o.blocks[0].h), 'T'));
    };
    X.shapeRows = function (e, r) {
        if (e.type === 'elec' || e.type === 'hatch' || !E.loop(e)) return;
        var v = e.magn || {}, set = function (o) { A.snapshot(); if (!X.any() && o.material) X.setScale(X.scale()); e.magn = Object.assign({ axis: 0, depth: 0 }, e.magn || {}, o); if (!e.magn.material) delete e.magn; A.changed(); }, m = S.MATERIALS[v.material];
        var g = [r.row('Material', r.sel([['', 'Not magnetic']].concat(Object.keys(S.MATERIALS).map(function (k) { return [k, S.MATERIALS[k].name]; })), v.material || '', function (k) { set({ material: k }); }))];
        if (m) {
            if (m.type === 'hard') g.push(r.row('North points to (\u00b0)', r.num(e, function () { return G.deg(e.magn.axis || 0); }, function (a) { e.magn.axis = G.rad(a); })));
            g.push(r.row('Depth', r.len(e, function () { return e.magn.depth > 0 ? e.magn.depth : depthOf(e) * 1000 * X.scale(); }, function (d) { if (d > 0) e.magn.depth = d; })));
        }
        r.group('Magnetism', g);
    };
    X.worldRows = function (r) {
        if (!X.any()) return; var W = P.world();
        r.group('Magnetism', [r.row('Drawn at (times real size)', r.num(W, X.scale, function (v) { if (v > 0) W.magScale = v; }))]);
    };
    var toggle = function (key, on) { return function () { A.settings[key] = on ? A.settings[key] === false : !A.settings[key]; A.saveSettings(); view.at = 0; A.emit('sim'); A.redraw(); }; };
    A.define('MAGLINES', [], toggle('magLines', true), { instant: true, label: 'Magnetic field lines' });
    A.define('MAGMAP', [], toggle('magMap'), { instant: true, label: 'Magnetic field map' });
    A.define('MAGFORCE', [], toggle('magForce'), { instant: true, label: 'Magnetic force arrows' });
    A.on('sim', function () { [['MAGLINES', A.settings.magLines !== false], ['MAGMAP', A.settings.magMap], ['MAGFORCE', A.settings.magForce]].forEach(function (x) { document.querySelectorAll('[data-cmd=' + x[0] + ']').forEach(function (b) { b.classList.toggle('On', !!x[1]); }); }); });
    A.define('MAGPARTS', ['MAGNET', 'MAGNETISM'], function () {
        L.gallery(L.shownButton('magparts'), 'magparts', 'Magnetic parts', 'Pick a part, then tap where it goes. Any closed shape can be a magnet too: select it and set Magnetism in Properties.', A.MAG_GROUPS.map(function (g) { return { name: g, items: Object.keys(M).filter(function (k) { return M[k].group === g; }).map(function (k) { return { cmd: 'ELECPLACE', arg: k, name: M[k].name, note: M[k].note, pic: A.elecSvg(k, 46) }; }) }; }));
    }, { instant: true, label: 'Magnetic parts' });
    A.define('MAGSETS', [], function () {
        L.gallery(L.shownButton('magsets'), 'magsets', 'Ready-made magnetic models', 'Tap one, tap where it goes, then press Play.', [{ wide: true, items: Object.keys(L.SETS).filter(function (k) { return L.SETS[k].mag; }).map(function (k) { var s = L.SETS[k]; return { cmd: 'ELECSET', arg: k, name: s.name, note: s.note, pic: A.elecSvg(s.icon, 46) }; }) }]);
    }, { instant: true, label: 'Ready-made magnetic models' });

    // ---------- ready-made models: drawn in real millimetres ----------
    var T = function (e, k) { return L.terminals(e)[k]; };
    Object.assign(L.SETS, {
        attract: { mag: true, name: 'Pull and push', note: 'Two magnets snap together, two push apart', icon: 'barmagnet', build: function (s) {
            s.part('barmagnet', -330, 0); s.part('barmagnet', -160, 0); s.part('barmagnet', 420, 0); s.part('barmagnet', 535, 0, null, Math.PI); s.part('compass', -245, 90); s.part('compass', 477, 90);
            [150, 805].forEach(function (x) { s.poly([[x - 6, -14], [x + 6, -14], [x + 6, 40], [x - 6, 40]], { phys: { body: 'static' } }); }); // stops for the two that fly apart
        } },
        crane: { mag: true, name: 'Magnet crane', note: 'Switch the electromagnet to lift iron', icon: 'electromagnet', build: function (s) {
            var m = s.part('electromagnet', 90, 70), b = s.part('battery', -260, -100, { volts: 12, ohms: 0.02 }), w = s.part('switch', -110, 150, { closed: false }), a = s.rel(T(m, 0)), z = s.rel(T(m, 1)), p = s.rel(T(b, 0)), n = s.rel(T(b, 1));
            s.wire([T(b, 0), [p[0], 150], T(w, 0)], { area: 4 }); s.wire([T(w, 1), [10, 150], [10, a[1]], T(m, 0)], { area: 4 }); s.wire([T(m, 1), [n[0], z[1]], T(b, 1)], { area: 4 }); s.part('ironblock', 90, -40); s.part('ironball', 175, -50);
        } },
        shake: { mag: true, name: 'Magnet generator', note: 'A bouncing magnet lights an LED', icon: 'pickup', build: function (s) {
            var c = s.part('pickup', 0, -20, { turns: 800, ohms: 20 }), g = s.part('barmagnet', 0, 60, null, Math.PI / 2), r = s.part('resistor', -120, 60, { ohms: 100, watts: 5 }), l = s.part('led', -160, -30, { vf: 2, amps: 0.03, color: '#4dff88' });
            var a = s.rel(T(c, 0)), b = s.rel(T(c, 1)), la = s.rel(T(l, 0)), lb = s.rel(T(l, 1));
            s.wire([T(c, 0), [-75, a[1]], [-75, 60], T(r, 1)]); s.wire([T(r, 0), [-185, 60], [-185, -75], [la[0], -75], T(l, 0)]); s.wire([T(l, 1), [lb[0], -90], [-75, -90], [-75, b[1]], T(c, 1)]);
            s.joint('spring', 0, 180, g, { stiffness: 0.6, damping: 0, length: 0 }); s.joint('slider', 0, 60, g, {});
            s.pull(0.975); // a soft spring: a stiff one loses its swing sooner
        } },
        brake: { mag: true, name: 'Magnetic brake', note: 'Copper slows a falling magnet, no touching', icon: 'metalplate', build: function (s) {
            s.part('metalplate', -66, 0, null, Math.PI / 2, 1.7); // 340 mm long
            [-32, 100].forEach(function (x) { var d = s.part('discmagnet', x, 150, null, Math.PI / 2); s.joint('slider', x, 150, d, {}); }); s.poly([[60, -190], [140, -190], [140, -180], [60, -180]], { phys: { body: 'static' } }); s.poly([[-40, -190], [0, -190], [0, -180], [-40, -180]], { phys: { body: 'static' } });
        } },
        around: { mag: true, name: 'Compasses around a wire', note: 'Current turns every needle', icon: 'compass', build: function (s) {
            var t = s.part('through', 90, 5), b = s.part('battery', -260, -90, { volts: 12, ohms: 0.05 }), w = s.part('switch', -130, 150), r = s.part('resistor', 0, 150, { ohms: 0.4, watts: 900 }), a = s.rel(T(t, 0)), z = s.rel(T(t, 1)), p = s.rel(T(b, 0)), n = s.rel(T(b, 1)), f = { area: 16 };
            s.wire([T(b, 0), [p[0], 150], T(w, 0)], f); s.wire([T(w, 1), T(r, 0)], f); s.wire([T(r, 1), [a[0], 150], T(t, 0)], f); s.wire([T(t, 1), [z[0], 170], [230, 170], [230, -150], [-60, -150], [-60, 50], [n[0], 50], T(b, 1)], f);
            for (var i = 0; i < 6; i++) { var an = TAU * i / 6; s.part('compass', 90 + Math.cos(an) * 85, 5 + Math.sin(an) * 85); }
        } },
        circle: { mag: true, name: 'Charge in a field', note: 'A field bends a moving charge into a circle', icon: 'charge', build: function (s) { s.part('zone', 0, 0); s.part('charge', -25, 0, { speed: 0.4 }, Math.PI / 2); s.part('charge', 25, 0, { charge: -0.1, speed: 0.4 }, Math.PI / 2); } }
    });
    X.running = function () { return run; };
})(window.EdgeCAD, window.E);
