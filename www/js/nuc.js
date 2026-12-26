/* Xuan CAD nuclear, part 2: the parts, the Nuclear section of the Physics tab, and running it with Play.
   The parts are electrical-style models (elec-models.js), so placing, moving, saving and wiring work the same way.
   Turbines and radioisotope generators are sources in the circuit solver. Any closed shape can be a shield: e.shield = material.
   Scale: real metres = drawing mm / 1000 / world.nucScale. world.nucTime = seconds on the nuclear clock for each second of Play. */
(function (A, E) {
    'use strict';
    var S = window.NucSolver, M = A.elecModels, L = A.elec, P = A.physics, X = A.nuc = {}, TAU = Math.PI * 2, YEAR = 3.156e7, ISO = S.ISOTOPES;
    var DARK = '#23282f', STEEL = '#7f8b99', LEAD = '#c3cad3', RED = '#e5484d', BLUE = '#3b82f6', CU = '#c87b3e', YEL = '#ffd60a';
    var F = function (key, label, unit, min, tip, more) { return Object.assign({ key: key, label: label, unit: unit || '', min: min, tip: tip }, more || {}); };
    var map = function (n, f) { var o = []; for (var i = 0; i < n; i++) o.push(f(i)); return o; };
    var sector = function (a, r1, r2, half) { var o = []; for (var i = 0; i <= 6; i++) { var t = a - half + half * i / 3; o.push(Math.cos(t) * r2, Math.sin(t) * r2); } for (i = 6; i >= 0; i--) { t = a - half + half * i / 3; o.push(Math.cos(t) * r1, Math.sin(t) * r1); } return o; };
    var trefoil = function (r) { return [['c', 0, 0, r, YEL], ['c', 0, 0, r * 0.16, DARK]].concat([90, 210, 330].map(function (d) { return ['p', sector(d * Math.PI / 180, r * 0.27, r * 0.82, Math.PI / 6), DARK]; })); };
    var ONOFF = [['on', 'On'], ['off', 'Off']], bolt = function (x, y, k) { return ['p', [x + 8 * k, y + 32 * k, x - 24 * k, y - 6 * k, x - 2 * k, y - 6 * k, x - 9 * k, y - 34 * k, x + 24 * k, y + 8 * k, x + 2 * k, y + 8 * k], YEL]; };

    M.reactor = { name: 'Reactor', group: 'Reactors and power', w: 2600, h: 4000, nuc: 'reactor', port: [1300, 990], note: 'Splits uranium to make heat, and its water turns to steam for the turbines. Pull the rods out for more power. Tap it while it runs to drop the rods in (SCRAM), tap again to restart.',
        params: { rods: 80, watts: 3e6, pump: 'on', scram: 'on', start: 'hot' },
        fields: [F('rods', 'Rods pulled out', '%', 0, 'About half way out the reaction starts to keep itself going', { slider: true, max: 100 }), F('watts', 'Full heat', 'W', 1000), F('pump', 'Cooling pump', '', null, '', { opts: ONOFF }), F('scram', 'Automatic shutdown', '', null, 'Drops the rods in when it gets too hot', { opts: ONOFF }), F('start', 'At start', '', null, '', { opts: [['hot', 'Already running'], ['cold', 'Cold']] })],
        art: [['r', 1000, 900, 300, 180, STEEL], ['r', -500, 1440, 1000, 380, DARK], ['p', [-1100, -1700, -800, -1950, 800, -1950, 1100, -1700, 1100, 1100, 700, 1500, -700, 1500, -1100, 1100], STEEL], ['p', [-960, -1640, -740, -1810, 740, -1810, 960, -1640, 960, 1040, 640, 1360, -640, 1360, -960, 1040], '#141b22'], ['p', [-960, -1640, -740, -1810, 740, -1810, 960, -1640, 960, 800, -960, 800], 'water', 'water']]
            .concat(map(7, function (i) { return ['r', -760 + i * 235, -1450, 110, 1400, 'fuel']; }), map(6, function (i) { return ['r', -632 + i * 235, -1450, 80, 1450, '#0b0e12', 'rods']; }), [['l', [-960, -1520, 960, -1520], STEEL], ['p', [-110, -2000, 110, -2000, 110, -1950, -110, -1950], DARK]]) };
    M.fusion = { name: 'Fusion reactor (tokamak)', group: 'Reactors and power', w: 6000, h: 5000, nuc: 'fusion', port: [3000, 0], note: 'Joins hydrogen (deuterium and tritium) into helium. A strong magnetic field holds the hot plasma. A field zone laid over it adds to its field.',
        params: { field: 5.3, dens: 1, heat: 5e7, vol: 800 }, fields: [F('field', 'Magnetic field', 'T', 0, 'More field holds more pressure and keeps the heat in longer', { max: 20 }), F('dens', 'Plasma density', '10\u00b2\u2070/m\u00b3', 0.01, '', { max: 10 }), F('heat', 'Heating power', 'W', 0), F('vol', 'Plasma volume', 'm\u00b3', 0.1)],
        art: [['r', 2700, -130, 300, 260, STEEL], ['r', -2800, -2350, 5600, 4700, '#39424e'], ['r', -330, -2350, 660, 4700, CU]].concat([1, -1].reduce(function (o, d) {
            var D = function (a, b, c, h, q) { return [d * a, -h, d * b, -h, d * c, -q, d * c, q, d * b, h, d * a, h]; };
            return o.concat([['p', D(420, 1500, 2600, 2100, 950), STEEL], ['p', D(540, 1430, 2420, 1920, 850), '#101318'], ['p', D(760, 1330, 2130, 1500, 640), 'plasma'], ['r', d * 1700 - 200, 2080, 400, 220, CU], ['r', d * 1700 - 200, -2300, 400, 220, CU]]); }, [])) };
    M.turbine = { name: 'Steam turbine', group: 'Reactors and power', w: 3200, h: 1700, pins: [[960, 850, 'L'], [1300, 850, 'N']], nuc: 'turbine', port: [-1600, 0], note: 'Turns steam into electricity. Its steam comes from the nearest reactor by itself. Wire L and N to what you want to power.',
        params: { mode: 'ac', volts: 120, hz: 60, watts: 1e6, amps: 0 }, fields: [F('watts', 'Most power', 'W', 1), F('volts', 'Voltage', 'V', 1), F('mode', 'Output', '', null, '', { opts: [['ac', 'AC'], ['dc', 'DC']] }), F('hz', 'Frequency', 'Hz', 1, 'For AC', { max: 400 })],
        art: [['r', -1100, -850, 2700, 200, DARK], ['r', -1600, -110, 1100, 220, STEEL], ['r', 500, -60, 400, 120, LEAD], ['c', 0, 0, 700, STEEL], ['c', 0, 0, 600, DARK]].concat(map(10, function (i) { return ['p', sector(i * TAU / 10, 150, 570, 0.17), i ? LEAD : CU, 'spin']; }), [['c', 0, 0, 170, STEEL], ['r', 760, -520, 760, 1040, '#3f6ea5'], bolt(1140, 0, 9), ['l', [960, 520, 960, 850], RED], ['l', [1300, 520, 1300, 850], BLUE]]) };
    M.rtg = { name: 'Nuclear battery (RTG)', group: 'Reactors and power', w: 800, h: 900, pins: [[-120, -450, '+'], [120, -450, '\u2212']], nuc: 'rtg', note: 'Plutonium-238 keeps itself hot for decades, and that heat makes DC. Space probes run on these.',
        params: { mode: 'dc', volts: 28, grams: 3600, eff: 0.06, age: 0, amps: 0 }, fields: [F('grams', 'Plutonium-238', 'g', 0.1), F('age', 'Age', 'years', 0), F('volts', 'Voltage', 'V', 1), F('eff', 'Efficiency', '0\u20131', 0.001, 'Real ones reach about 0.06', { max: 0.4 })],
        art: map(6, function (i) { return ['r', -400, -270 + i * 120, 800, 36, LEAD]; }).concat([['r', -230, -350, 460, 780, STEEL], ['r', -120, -230, 240, 540, 'fuel'], ['l', [-120, -350, -120, -450], RED], ['l', [120, -350, 120, -450], BLUE]]) };
    var source = function (name, iso, mbq, note) { return { name: name, group: 'Radioactive sources', w: 40, h: 40, nuc: 'source', note: note, params: { iso: iso, mbq: mbq }, fields: [F('iso', 'Isotope', '', null, '', { opts: Object.keys(ISO).map(function (k) { return [k, ISO[k].name]; }) }), F('mbq', 'Activity at start', 'MBq', 0, 'Millions of decays each second')], art: trefoil(20) }; };
    M.gammasource = source('Gamma source', 'co60', 10, 'Cobalt-60. Gamma rays go through most things: only thick, heavy walls weaken them.');
    M.betasource = source('Beta source', 'sr90', 10, 'Strontium-90. Fast electrons: a few meters in air, but a thin sheet of metal stops them.');
    M.alphasource = source('Alpha source', 'am241', 1, 'Americium-241, as in smoke detectors. Its alpha particles stop after about 4 cm of air.');
    M.medsource = source('Medical source', 'tc99m', 100, 'Technetium-99m, used in hospital scans. Half of it is gone in 6 hours: speed up the clock to watch it fade.');
    var MATS = Object.keys(S.SHIELDS).map(function (k) { return [k, S.SHIELDS[k].name]; });
    M.shieldwall = { name: 'Shield wall', group: 'Shielding', w: 100, h: 500, solid: 'box', body: 'static', nuc: 'shield', note: 'Weakens the radiation that goes through it. Any closed shape can be a shield too: select it and set Shielding in Properties.', params: { material: 'lead' }, fields: [F('material', 'Material', '', null, '', { opts: MATS })], art: [['r', -50, -250, 100, 500, 'mat'], ['l', [-28, 190, 20, 225], LEAD], ['l', [-28, 160, 28, 200], LEAD]] };
    M.shieldblock = { name: 'Shield block', group: 'Shielding', w: 200, h: 200, solid: 'box', body: 'static', nuc: 'shield', note: M.shieldwall.note, params: { material: 'concrete' }, fields: M.shieldwall.fields, art: [['r', -100, -100, 200, 200, 'mat'], ['l', [-75, 50, -45, 80], LEAD], ['l', [-75, 25, -20, 80], LEAD]] };
    M.geiger = { name: 'Geiger counter', group: 'Radiation detectors', w: 90, h: 150, nuc: 'geiger', note: 'Shows how strong the radiation is at the dot at its tip, and clicks while it runs.', params: { sound: 'on' }, fields: [F('sound', 'Clicks', '', null, '', { opts: ONOFF })],
        art: [['l', [0, 20, 0, 66], LEAD], ['c', 0, 70, 5, YEL], ['r', -40, -75, 80, 100, '#e0a030'], ['r', -30, -20, 60, 34, '#9fe0b8'], ['c', -18, -50, 9, DARK], ['c', 18, -50, 9, RED]] };
    M.badge = { name: 'Dose badge', group: 'Radiation detectors', w: 60, h: 90, nuc: 'badge', note: 'Adds up all the radiation it gets while it runs. Workers near reactors wear one.', params: {}, fields: [], art: [['r', -12, 32, 24, 13, LEAD], ['r', -30, -45, 60, 78, '#e9edf2'], ['r', -30, 12, 60, 21, BLUE], ['r', -16, -30, 32, 30, DARK]] };
    ['reactor', 'fusion', 'gammasource', 'betasource', 'alphasource', 'medsource', 'shieldwall', 'shieldblock', 'geiger', 'badge', 'turbine', 'rtg'].forEach(function (k) { var m = M[k]; if (m.pins) { m.a = m.pins[0]; m.b = m.pins[1]; } });
    A.NUC_GROUPS = ['Reactors and power', 'Radioactive sources', 'Shielding', 'Radiation detectors'];

    // ---------- scale and clock ----------
    var isNuc = function (e) { return e.type === 'elec' && M[e.kind] && !!M[e.kind].nuc; }, kindOf = function (e) { return isNuc(e) ? M[e.kind].nuc : null; };
    X.scale = function () { var z = +P.world().nucScale; return z > 0 ? z : 1; };
    X.any = function () { return A.doc.ents.some(function (e) { return A.visible(e) && isNuc(e); }); };
    X.sizeFor = function (m, s) { if (!A.doc.ents.some(isNuc)) return s; var z = X.scale(), px = Math.max(m.w, m.h) * z * A.doc.view.scale; return px > 12 && px < 1600 ? z : s; };
    X.firstScale = function (s) { if (!A.doc.ents.some(isNuc)) P.world().nucScale = s; };
    X.setUp = function (set, k) { var W = P.world(); W.nucScale = k * (set.unit || 1); W.nucTime = set.clock || 1; if (set.zone) A.mag.setScale(W.nucScale); A.emit('sim'); };
    var CLOCKS = [[1, 'Real time'], [10, '10 times faster'], [60, '1 minute each second'], [3600, '1 hour each second'], [86400, '1 day each second'], [YEAR, '1 year each second']];
    X.clock = function () { return +P.world().nucTime || 1; };
    var m_ = function () { return 1000 * X.scale(); }; // drawing mm in one real metre
    var dose = function (v) { return v < 1e-12 ? '0 Sv' : L.si(v, 'Sv'); }, BACK = 1e-7; // natural background: 0.1 microsievert an hour

    // ---------- shields, sources and dose ----------
    var run = null, scene = null, sceneAt = 0;
    function shields() {
        var o = []; A.doc.ents.forEach(function (e) {
            if (!A.visible(e)) return; var k = kindOf(e) === 'shield' ? L.params(e).material : !isNuc(e) && e.shield, s = S.SHIELDS[k]; if (!s) return;
            var b = E.loop(P.shown(e)); if (!b || b.length < 3) return; var q = { s: s, pts: b, x1: 1e18, x2: -1e18, y1: 1e18, y2: -1e18 };
            b.forEach(function (p) { q.x1 = Math.min(q.x1, p.x); q.x2 = Math.max(q.x2, p.x); q.y1 = Math.min(q.y1, p.y); q.y2 = Math.max(q.y2, p.y); }); o.push(q);
        }); return o;
    }
    function through(q, a, b) { // how much of the line from a to b lies inside this shield (0 to 1)
        if (Math.max(a.x, b.x) < q.x1 || Math.min(a.x, b.x) > q.x2 || Math.max(a.y, b.y) < q.y1 || Math.min(a.y, b.y) > q.y2) return 0;
        var t = [], dx = b.x - a.x, dy = b.y - a.y, n = q.pts.length, i, inn = G.pointInPoly(a, q.pts), sum = 0, at = 0;
        for (i = 0; i < n; i++) { var c = q.pts[i], d = q.pts[(i + 1) % n], ex = d.x - c.x, ey = d.y - c.y, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-15) continue; var u = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, v = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den; if (u > 0 && u < 1 && v >= 0 && v < 1) t.push(u); }
        t.sort(function (x, y) { return x - y; }); t.push(1); t.forEach(function (x) { if (inn) sum += x - at; at = x; inn = !inn; }); return sum;
    }
    var ageOf = function (e) { return run && run.byId[e.id] ? run.byId[e.id].t : 0; };
    X.activity = function (e) { var p = L.params(e); return p.mbq * 1e6 * Math.exp(-S.lambda(p.iso) * ageOf(e)); };
    function sources() {
        var o = []; A.doc.ents.forEach(function (e) {
            var k = kindOf(e); if (!k || !A.visible(e)) return; var x = P.shown(e), p = L.params(e), st = run && run.byId[e.id];
            if (k === 'source') { var i = ISO[p.iso]; o.push({ e: e, p: x.p, A: X.activity(e), a: i.a, b: i.b, g: i.g, gam: i.gam, rays: true }); }
            else if (k === 'reactor' && st) { var r = st.r, out = r.melted ? 1e-2 : r.clad ? 1e-4 : 1e-10; o.push({ e: e, p: L.map(x)(0, -600), A: 1e11 * (r.heat + 0.01 * p.watts) * out, g: [1, 1], rays: out > 1e-6 }); }
            else if (k === 'fusion' && st) o.push({ e: e, p: x.p, A: 0, n: st.s.fusion / (17.6 * S.MEV) * 3e-13 });
            else if (k === 'rtg') o.push({ e: e, p: x.p, A: 0, n: p.grams * 2e3 });
        }); return o;
    }
    function now() { var t = performance.now(); if (!scene || (run && t - sceneAt > 60)) { scene = { src: sources(), walls: shields() }; sceneAt = t; } return scene; }
    X.doseAt = function (p, skipBack) {
        var o = now(), z = m_(), out = { total: skipBack ? 0 : BACK, count: skipBack ? 0 : 0.4, g: 0, b: 0, n: 0 };
        o.src.forEach(function (s) {
            var d = G.dist(p, s.p), w = []; o.walls.forEach(function (q) { var f = through(q, s.p, p); if (f > 0) w.push({ mu: q.s.mu, mn: q.s.mn, x: f * d / z }); });
            var r = S.dose(s, d / z, w); out.total += r.total; out.count += r.count; out.g += r.g; out.b += r.b; out.n += r.n;
        }); return out;
    };
    var tip = function (e) { var x = P.shown(e); return e.kind === 'geiger' ? L.map(x)(0, 70) : x.p; };

    // ---------- running ----------
    function nearest(e, list) { var best = null, bd = 1e18; list.forEach(function (x) { var d = G.dist(x.p, e.p); if (d < bd) { bd = d; best = x; } }); return best; }
    X.steamFrom = function (e) { return nearest(e, A.doc.ents.filter(function (x) { return A.visible(x) && (kindOf(x) === 'reactor' || kindOf(x) === 'fusion'); })); };
    var fresh = function (e) { var k = kindOf(e), o = { e: e, k: k, t: 0, sum: 0 }; if (k === 'reactor') o.r = S.reactor(L.params(e)); if (k === 'fusion') o.s = S.plasma(); if (k === 'rtg') o.t = L.params(e).age * YEAR; return o; };
    X.start = function () {
        run = null; scene = null; if (!A.doc.ents.some(function (e) { return isNuc(e) && A.visible(e); })) return;
        var o = { list: [], byId: {}, time: 0 }, sim = L.sim(); A.doc.ents.forEach(function (e) { if (isNuc(e) && A.visible(e)) { var x = fresh(e); o.list.push(x); o.byId[e.id] = x; } });
        o.list.forEach(function (x) { x.part = sim && sim.parts.filter(function (q) { return q.e.id === x.e.id; })[0]; if (x.k === 'turbine') { var f = X.steamFrom(x.e); x.from = f && o.byId[f.id]; } });
        run = o; step(o, 0);
    };
    X.stop = function () { run = null; scene = null; view.at = 0; };
    function zoneField(p) { var B = 0; A.doc.ents.forEach(function (e) { if (e.type === 'elec' && e.kind === 'zone' && A.visible(e) && G.pointInPoly(p, L.corners(e))) B += L.params(e).field; }); return B; }
    function say(x, text) { text = L.name(x.e) + ' ' + text; A.toast(text, 'warn'); A.log(text, 'warn'); x.why = text; if (A.doc.sel.indexOf(x.e.id) >= 0) setTimeout(function () { A.ui.renderProps(); }, 0); }
    function step(o, h) {
        var clock = X.clock(), fast = Math.min(60, clock); o.time += h;
        o.list.forEach(function (x) { x.most = 0; x.turbines = 0; }); // what the turbines of each reactor ask for
        o.list.forEach(function (x) { if (x.k === 'turbine' && x.from) { x.want = L.params(x.e).watts / 0.33; x.from.most += x.want; x.from.turbines++; } });
        o.list.forEach(function (x) {
            var p = L.params(x.e); x.t += h * clock;
            if (x.k === 'reactor') { x.r.p = p; if (h) { var ev = S.reactorStep(x.r, h * fast, x.most); if (ev) say(x, ev); } x.steam = x.r.out || 0; x.hot = x.r.tc; }
            if (x.k === 'fusion') { x.B = Math.abs(p.field) + Math.abs(zoneField(x.e.p)); if (h && S.plasmaStep(x.s, p, x.B, h * Math.min(10, clock))) say(x, 'lost its plasma: the magnetic field is too weak to hold it'); x.steam = x.s.on ? 0.9 * (x.s.fusion + p.heat) : 0; x.hot = 800; }
            if (x.k === 'badge') x.sum += X.doseAt(tip(x.e)).total * h * clock / 3600;
            if (x.k === 'geiger' && h) { var c = X.doseAt(tip(x.e)); x.cps = c.count; if (p.sound !== 'off') clicks(c.count, h); }
            if (x.k === 'rtg') { x.heat = p.grams * 0.567 * Math.exp(-S.lambda('pu238') * x.t); x.can = x.heat * p.eff; if (x.part) x.part.p.amps = x.can / Math.max(1, p.volts); }
        });
        o.list.forEach(function (x) {
            if (x.k !== 'turbine') return; var p = L.params(x.e), f = x.from; x.can = f && f.most ? Math.min(p.watts, f.steam * x.want / f.most * S.efficiency(f.hot)) : 0;
            if (x.part) { x.part.p.amps = x.can / Math.max(1, p.volts); x.rpm = (x.rpm || 0) + ((x.can > p.watts * 0.002 ? 1 : 0) - (x.rpm || 0)) * Math.min(1, h ? h / 1.5 : 1); if (x.rpm < 0.5) x.part.p.amps = 0; x.part.s.spin -= 5 * x.rpm * h; }
        });
    }
    P.beforeStep.push(function (h) { if (run) step(run, h); });
    var audio = null, nextClick = 0;
    function clicks(cps, h) { // chance decides when it clicks, as in a real one
        if (Math.random() > 1 - Math.exp(-Math.min(cps, 70) * h)) return;
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)(); var t = Math.max(audio.currentTime, nextClick); if (t > audio.currentTime + 0.05) return;
            var b = audio.createBufferSource(), f = audio.createBuffer(1, 90, audio.sampleRate), d = f.getChannelData(0), g = audio.createGain(); for (var i = 0; i < 90; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 18);
            g.gain.value = 0.25; b.buffer = f; b.connect(g); g.connect(audio.destination); b.start(t + Math.random() * h); nextClick = t + 0.008;
        } catch (err) { /* no sound here */ }
    }
    // tap a reactor to drop its rods, tap again to start it up
    X.trip = function (e) {
        var x = run && run.byId[e.id]; if (!x || !x.r) return; if (x.r.melted) { A.toast('The core has melted. Use Rebuild reactor in Properties', 'warn'); return; }
        x.r.tripped = !x.r.tripped; x.why = null; A.toast(x.r.tripped ? 'SCRAM: the rods are dropping in' : 'Restarting: the rods are coming out'); A.redraw();
    };
    var down = P.pointerDown;
    P.pointerDown = function (w) {
        if (run) { var hit = null; A.doc.ents.forEach(function (e) { var k = kindOf(e); if (k && !M[e.kind].pins && A.visible(e) && G.pointInPoly(w, L.corners(P.shown(e)))) hit = e; }); if (hit && kindOf(hit) !== 'shield') { A.setSel([hit]); if (hit.kind === 'reactor') X.trip(hit); return true; } }
        return down(w);
    };

    // ---------- how the parts look ----------
    var mix = function (a, b, t) { return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))); }).join(',') + ')'; };
    X.shift = function (e, a, f, y) {
        var x = run && run.byId[e.id], r = x && x.r; if (f === 'rods') return y + 1230 * (r ? r.rod : L.params(e).rods / 100);
        if (f === 'water' && r) return -1810 + (y + 1810) * (0.05 + 0.95 * r.level); return y;
    };
    X.fill = function (e, f) {
        var x = run && run.byId[e.id], r = x && x.r;
        if (f === 'mat') return S.SHIELDS[L.params(e).material] ? S.SHIELDS[L.params(e).material].color : '#5d6470';
        if (f === 'water') return r ? mix([24, 66, 104], [70, 190, 255], Math.sqrt(Math.min(1, r.n))) : '#1f4f78'; // the blue glow of water around a working core
        if (f === 'fuel') { if (e.kind === 'rtg') return '#e8743b'; if (!r) return '#8b7a4a'; return r.tf < 1300 ? mix([120, 108, 72], [235, 160, 60], (r.tf - 500) / 800) : mix([235, 160, 60], [255, 70, 40], (r.tf - 1300) / 1500); }
        if (f === 'plasma') return x && x.s && x.s.on ? mix([92, 48, 130], [255, 190, 250], x.s.T / 15) : '#2b2438';
        return f;
    };
    X.lines = function (e) { // the numbers under a part
        var x = run && run.byId[e.id], k = kindOf(e), p = L.params(e), c = function (T) { return Math.round(T - 273.15) + ' \u00b0C'; }, si = L.si;
        if (k === 'geiger') { var d = X.doseAt(tip(e)); return [dose(d.total) + '/h', d.count > 1e4 ? 'too strong to count' : Math.round(d.count) + ' clicks/s']; }
        if (!x) return null;
        if (k === 'badge') return ['total ' + dose(x.sum)];
        if (k === 'source') return [ISO[p.iso].name, si(X.activity(e), 'Bq')];
        if (k === 'reactor') { var r = x.r; return [r.melted ? 'MELTED' : r.tripped ? 'Shut down, tap to restart' : Math.round(r.n * 100) + '% power', si(r.heat, 'W') + ' heat', 'fuel ' + c(r.tf), 'water ' + c(r.tc) + (r.level < 0.98 ? ' (' + Math.round(r.level * 100) + '% left)' : '')]; }
        if (k === 'fusion') { var s = x.s; return s.on ? [s.T.toFixed(1) + ' keV', si(s.fusion, 'W') + ' fusion', 'Q ' + (isFinite(s.Q) ? s.Q.toFixed(1) : '\u221e'), Math.round(s.triple / 3e19) + '% of Lawson goal'] : ['No plasma', 'field too weak']; }
        return null;
    };
    var reading = L.reading;
    L.reading = function (e) { var t = reading(e), x = run && run.byId[e.id]; if (t && x && (x.k === 'turbine' || x.k === 'rtg')) return x.k === 'turbine' && !x.from ? ['No reactor to take steam from'] : [t[0], t[1], t[2] + ' of ' + L.si(x.can, 'W')]; return t; };

    // ---------- pictures: pipes, map, paths ----------
    var view = { at: 0, cost: 0 }, RAMP = [[20, 30, 70, 0], [40, 110, 200, 80], [40, 190, 120, 115], [250, 210, 50, 150], [240, 80, 50, 180], [230, 60, 200, 205]];
    var chg = A.changed; A.changed = function () { scene = null; view.at = 0; return chg.apply(this, arguments); };
    A.on('doc', function () { scene = null; view.at = 0; });
    function drawMap() {
        var w = 84, h = Math.max(8, Math.round(84 * A.ch / A.cw)), cv = view.canvas || (view.canvas = document.createElement('canvas')); cv.width = w; cv.height = h; var c = cv.getContext('2d'), im = c.createImageData(w, h);
        for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { // 0.1 microsievert to 1 sievert an hour
            var t = Math.max(0, Math.min(0.9999, (Math.log10(X.doseAt(A.s2w((x + 0.5) / w * A.cw, (y + 0.5) / h * A.ch), true).total + 1e-15) + 7) / 7)) * 5, i = Math.floor(t), a = RAMP[i], b = RAMP[i + 1], k = (y * w + x) * 4; for (var q = 0; q < 4; q++) im.data[k + q] = a[q] + (b[q] - a[q]) * (t - i);
        }
        c.putImageData(im, 0, 0); return cv;
    }
    function rnd(i) { var v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); }
    function paths() { // where the particles of each source go: alpha and beta stop, gamma and neutrons fade, a field bends the charged ones
        var o = now(), z = m_(), out = [], px = 1 / A.doc.view.scale, far = Math.hypot(A.cw, A.ch) * px, zones = A.doc.ents.filter(function (e) { return e.type === 'elec' && e.kind === 'zone' && A.visible(e); }).map(function (e) { return { box: L.corners(e), B: L.params(e).field }; });
        o.src.forEach(function (s, si) {
            if (!s.rays) return;
            [['a', s.a, 10, 0.04], ['b', s.b, 14, 4 * (s.b || 0)], ['g', s.g && s.g[0], s.e.kind === 'reactor' ? 26 : 16, 1e9]].forEach(function (k, ki) {
                if (!k[1]) return;
                for (var i = 0; i < k[2]; i++) {
                    var a = (i + 0.31 * ki) / k[2] * TAU + si, x = s.p.x, y = s.p.y, pts = [x, y], gone = 0, left = -Math.log(1 - rnd(i + 40 * ki + 7 * si)), most = Math.min(k[3] * z * (0.92 + 0.08 * rnd(i)), far), st = Math.max(3 * px, Math.min(9 * px, most / 14)), stop = false;
                    if (!zones.length && k[0] === 'g') st = 9 * px;
                    for (var n = 0; n < 420 && gone < most && !stop; n++) {
                        var turn = 0, d = Math.min(st, most - gone), at = { x: x, y: y };
                        if (k[0] !== 'g') zones.forEach(function (q) { if (q.B && G.pointInPoly(at, q.box)) { var R = S.bend(k[0], k[1], q.B) * z; d = Math.min(d, Math.max(R * 0.25, px * 0.5)); turn += (k[0] === 'a' ? 1 : -1) * Math.sign(q.B) * d / R; } }); // field into the paper turns a positive charge left
                        a += turn; var to = { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d };
                        for (var w = 0; w < o.walls.length; w++) { var f = through(o.walls[w], at, to); if (f > 0) { if (k[0] !== 'g') { stop = true; break; } left -= S.muAt(o.walls[w].s.mu, k[1]) * f * d / z; if (left <= 0) stop = true; } }
                        if (stop && k[0] !== 'g') break; x = to.x; y = to.y; gone += d; pts.push(x, y);
                    }
                    out.push({ k: k[0], pts: pts, end: stop || (gone >= most && most < far), seed: rnd(i * 3 + ki) });
                }
            });
        }); return out;
    }
    var COL = { a: '255,107,107', b: '91,168,255', g: '255,214,10' };
    function pipe(e) { // steam from the reactor to the turbine
        var f = X.steamFrom(e); if (!f) return null; var a = L.map(P.shown(f))(M[f.kind].port[0], M[f.kind].port[1]), b = L.map(P.shown(e))(M.turbine.port[0], 0), mx = (a.x + b.x) / 2; return [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b];
    }
    X.under = function (c) {
        if (!A.doc || !X.any()) return; var t = performance.now();
        c.save(); c.setLineDash([]);
        if (A.settings.nucMap) {
            var v = A.doc.view, key = [v.cx, v.cy, v.scale, A.cw, A.ch].join();
            if (!view.at || key !== view.key || (run && !P.paused && t - view.at > Math.max(120, view.cost * 6))) { view.map = drawMap(); view.key = key; view.at = performance.now(); view.cost = view.at - t; }
            c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(view.map, 0, 0, A.cw, A.ch);
        }
        A.doc.ents.forEach(function (e) {
            if (e.type !== 'elec' || e.kind !== 'turbine' || !A.visible(e)) return; var q = pipe(e); if (!q) return; q = q.map(A.w2s); var w = Math.max(2, 200 * e.s * A.doc.view.scale), x = run && run.byId[e.id];
            [['#0d1014', w + 2], ['#7f8b99', w], ['#2b333d', w * 0.6]].forEach(function (l) { c.strokeStyle = l[0]; c.lineWidth = l[1]; c.lineJoin = 'round'; c.beginPath(); q.forEach(function (p, i) { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); c.stroke(); });
            if (x && x.can > 0) { c.strokeStyle = 'rgba(235,242,250,0.9)'; c.lineWidth = w * 0.34; c.setLineDash([w * 0.9, w * 0.9]); c.lineDashOffset = -(run.time * 60) % (w * 1.8); c.beginPath(); q.forEach(function (p, i) { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); c.stroke(); c.setLineDash([]); }
        });
        c.restore();
    };
    function glow(c, p, r, col, a) { var g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, 'rgba(' + col + ',' + a + ')'); g.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fill(); }
    function drawPaths(c) {
        var t = performance.now(), v = A.doc.view, key = [v.cx, v.cy, v.scale, A.cw, A.ch].join(); if (!view.paths || !scene || view.pkey !== key || (run && t - view.pat > 250) || !run) { view.paths = paths(); view.pkey = key; view.pat = t; }
        view.paths.forEach(function (l) {
            var n = l.pts.length / 2, q = []; if (n < 2) return; for (var i = 0; i < n; i++) q.push(A.w2s({ x: l.pts[i * 2], y: l.pts[i * 2 + 1] }));
            c.lineWidth = 1.4; c.strokeStyle = 'rgba(' + COL[l.k] + (l.k === 'g' ? ',0.4)' : ',0.65)'); c.setLineDash(l.k === 'g' ? [5, 5] : []); c.beginPath(); q.forEach(function (p, i) { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); c.stroke(); c.setLineDash([]);
            c.fillStyle = 'rgba(' + COL[l.k] + ',1)'; if (l.end) { c.beginPath(); c.arc(q[n - 1].x, q[n - 1].y, 2.4, 0, TAU); c.fill(); }
            if (run) { var u = (run.time * (l.k === 'g' ? 26 : 16) / Math.max(20, n) + l.seed) % 1 * (n - 1), k = Math.floor(u), a = q[k], b = q[Math.min(n - 1, k + 1)]; c.beginPath(); c.arc(a.x + (b.x - a.x) * (u - k), a.y + (b.y - a.y) * (u - k), l.k === 'a' ? 3.6 : 2.6, 0, TAU); c.fill(); }
        });
    }
    var over = L.overlay;
    L.overlay = function (c) {
        over.apply(this, arguments); if (!A.doc || !X.any()) return; c.save();
        if (A.settings.nucRays !== false) drawPaths(c);
        A.doc.ents.forEach(function (e) {
            if (!isNuc(e) || !A.visible(e)) return; var sh = P.shown(e), b = L.corners(sh).map(A.w2s), big = Math.max(M[e.kind].w, M[e.kind].h) * e.s * A.doc.view.scale, x = run && run.byId[e.id];
            if (x && x.r) { var mid = A.w2s(L.map(sh)(0, -750)); if (x.r.melted || x.r.clad) glow(c, mid, big * (0.55 + 0.05 * Math.sin(run.time * 5)), x.r.melted ? '255,80,30' : '255,170,40', x.r.melted ? 0.75 : 0.4); else if (x.r.n > 0.03) glow(c, mid, big * 0.36, '80,190,255', 0.45 * Math.min(1, x.r.n)); }
            if (x && x.s && x.s.on) [-1, 1].forEach(function (d) { glow(c, A.w2s(L.map(sh)(d * 1450, 0)), big * 0.3, '255,170,250', 0.5 * Math.min(1, x.s.T / 12)); });
            if (M[e.kind].pins || (big < 22 && e.kind !== 'geiger')) return; if (!A.settings.elecRead && e.kind !== 'geiger' && e.kind !== 'badge') return;
            var t = X.lines(e); if (t) L.tag(c, (b[0].x + b[2].x) / 2, Math.max(b[0].y, b[1].y, b[2].y, b[3].y) + 6, t, Math.min(b[0].y, b[1].y, b[2].y, b[3].y));
        });
        var gx = 12, gy = A.settings.magMap && A.mag.any() ? 88 : 52; if (P.active) gy += 24;
        c.font = '10px "Segoe UI", Roboto, sans-serif'; c.textBaseline = 'top';
        if (A.settings.nucMap) { var g = c.createLinearGradient(gx, 0, gx + 150, 0); RAMP.slice(1).forEach(function (r, i) { g.addColorStop(i / 4, 'rgb(' + r.slice(0, 3).join(',') + ')'); }); c.fillStyle = g; c.fillRect(gx, gy, 150, 7); c.fillStyle = '#c9d1db'; c.textAlign = 'left'; c.fillText('3 \u00b5Sv/h', gx, gy + 10); c.textAlign = 'right'; c.fillText('1 Sv/h', gx + 150, gy + 10); gy += 30; }
        if (A.settings.nucRays !== false && view.paths && view.paths.length) { c.textAlign = 'left'; [['a', 'Alpha'], ['b', 'Beta'], ['g', 'Gamma']].forEach(function (k) { if (!view.paths.some(function (l) { return l.k === k[0]; })) return; c.fillStyle = 'rgb(' + COL[k[0]] + ')'; c.fillRect(gx, gy + 4, 14, 3); c.fillStyle = '#c9d1db'; c.fillText(k[1], gx + 19, gy); gx += 62; }); }
        c.restore();
    };

    // ---------- settings ----------
    var span = function (s) { return s > 2 * YEAR ? +(s / YEAR).toPrecision(3) + ' years' : s > 2 * 86400 ? +(s / 86400).toPrecision(3) + ' days' : +(s / 3600).toPrecision(3) + ' hours'; };
    X.info = function (e, info, p, g, r) {
        var x = run && run.byId[e.id], k = kindOf(e), h = A.ui.h;
        if (k === 'source') { var i = ISO[p.iso]; info('Gives off', [i.a && 'alpha', i.b && 'beta', i.g && 'gamma'].filter(Boolean).join(', ')); info('Half-life', span(i.half)); info('Activity now', L.si(X.activity(e), 'Bq')); info('Dose rate at 1 m', dose(S.dose(Object.assign({ A: X.activity(e) }, i), 1, []).total) + '/h'); }
        if (k === 'reactor') {
            if (x && (x.why || x.r.melted)) { var fix = h('button', { class: 'Button Primary', text: x.r.melted || x.r.clad ? 'Rebuild reactor' : 'Restart' }); fix.addEventListener('click', function () { if (x.r.melted || x.r.clad) x.r = S.reactor(Object.assign({}, L.params(e), { start: 'cold' })); else x.r.tripped = false; x.why = null; A.ui.renderProps(); }); r.group(x.r.melted ? 'Meltdown' : 'Attention', [h('div', { class: 'Elec_Why', text: x.why || '' }), h('div', { class: 'Joint_Apply' }, [fix])]); }
            info('Fuel melts at', Math.round(S.FUEL_MELT - 273) + ' \u00b0C'); if (x) info('k (1 is steady)', x.r.k.toFixed(4)); info('Turbines on it', String(A.doc.ents.filter(function (t) { return kindOf(t) === 'turbine' && X.steamFrom(t) === e; }).length));
        }
        if (k === 'fusion') info('Lawson goal', '3 \u00d7 10\u00b2\u00b9 keV\u00b7s/m\u00b3');
        if (k === 'turbine') { var f = X.steamFrom(e); info('Steam from', f ? L.name(f) : 'nothing yet: add a reactor'); }
        if (k === 'rtg') { var heat = p.grams * 0.567 * Math.exp(-S.lambda('pu238') * p.age * YEAR); info('Heat', L.si(heat, 'W')); info('Power it can give', L.si(heat * p.eff, 'W')); info('Half-life', span(ISO.pu238.half)); }
        if (k === 'shield') { var s = S.SHIELDS[p.material], t = Math.min(M[e.kind].w, M[e.kind].h) * e.s / m_(); info('Thickness', +(t * 100).toPrecision(3) + ' cm'); info('Halves gamma every', +(69.3 / s.mu).toPrecision(2) + ' cm'); info('Lets through', +(100 * Math.exp(-s.mu * t)).toPrecision(2) + '% (at 1 MeV)'); }
        if (k === 'geiger') { var d = X.doseAt(tip(e)); info('Here', dose(d.total) + '/h'); info('A year here', dose(d.total * 8766)); info('Natural background', '0.1 \u00b5Sv/h'); }
        if (k === 'badge' && x) info('Total so far', dose(x.sum));
    };
    X.shapeRows = function (e, r) {
        if (e.type === 'elec' || e.type === 'hatch' || !E.loop(e) || !(X.any() || e.shield)) return;
        r.group('Shielding', [r.row('Material', r.sel([['', 'Lets radiation through']].concat(MATS), e.shield || '', function (k) { A.snapshot(); if (k) e.shield = k; else delete e.shield; A.changed(); }))]);
    };
    X.worldRows = function (r) {
        if (!X.any()) return; var W = P.world();
        r.group('Nuclear', [r.row('Clock speed', r.sel(CLOCKS.map(function (c) { return [String(c[0]), c[1]]; }), String(X.clock()), function (v) { W.nucTime = +v; A.changed(); A.emit('sim'); })), r.row('Drawn at (times real size)', r.num(W, X.scale, function (v) { if (v > 0) W.nucScale = v; }))]);
    };
    var toggle = function (key, on) { return function () { A.settings[key] = on ? A.settings[key] === false : !A.settings[key]; A.saveSettings(); view.at = 0; A.emit('sim'); A.redraw(); }; };
    A.define('NUCRAYS', [], toggle('nucRays', true), { instant: true, label: 'Radiation paths' });
    A.define('NUCMAP', [], toggle('nucMap'), { instant: true, label: 'Radiation map' });
    A.define('NUCCLOCK', [], function () {
        var b = document.querySelector('.Ribbon [data-cmd=NUCCLOCK]') || document.querySelector('[data-cmd=NUCCLOCK]'); if (!b) return;
        A.ui.menu(b, CLOCKS.map(function (c) { return { label: c[1], checked: c[0] === X.clock(), fn: function () { P.world().nucTime = c[0]; A.toast('Nuclear clock: ' + c[1].toLowerCase()); A.emit('sim'); A.ui.renderProps(); } }; }));
    }, { instant: true, label: 'Nuclear clock speed' });
    A.on('sim', function () { [['NUCRAYS', A.settings.nucRays !== false], ['NUCMAP', A.settings.nucMap], ['NUCCLOCK', A.doc && X.clock() !== 1]].forEach(function (x) { document.querySelectorAll('[data-cmd=' + x[0] + ']').forEach(function (b) { b.classList.toggle('On', !!x[1]); }); }); });
    A.define('NUCPARTS', ['NUCLEAR'], function () {
        L.gallery(L.shownButton('nucparts'), 'nucparts', 'Nuclear parts', 'Pick a part, then tap where it goes. Any closed shape can be a shield too: select it and set Shielding in Properties.', A.NUC_GROUPS.map(function (g) { return { name: g, items: Object.keys(M).filter(function (k) { return M[k].group === g; }).map(function (k) { return { cmd: 'ELECPLACE', arg: k, name: M[k].name, note: M[k].note, pic: A.elecSvg(k, 46) }; }) }; }));
    }, { instant: true, label: 'Nuclear parts' });
    A.define('NUCSETS', [], function () {
        L.gallery(L.shownButton('nucsets'), 'nucsets', 'Ready-made nuclear models', 'Tap one, tap where it goes, then press Play.', [{ wide: true, items: Object.keys(L.SETS).filter(function (k) { return L.SETS[k].nuc; }).map(function (k) { var s = L.SETS[k]; return { cmd: 'ELECSET', arg: k, name: s.name, note: s.note, pic: A.elecSvg(s.icon, 46) }; }) }]);
    }, { instant: true, label: 'Ready-made nuclear models' });

    // ---------- ready-made models: unit = how many times real size one sheet unit per millimetre is ----------
    var T = function (e, k) { return L.terminals(e)[k]; };
    function lamps(s, t, n, x0, volts, watts, icon) { // a switch and a row of lamps on a turbine
        var a = s.rel(T(t, 0)), b = s.rel(T(t, 1)), w = s.part('switch', b[0] + 90, a[1] + 60, 80), top = a[1] + 60, on = s.rel(T(w, 1)), l = map(n, function (i) { return s.part('bulb', x0 + i * 75, top - 95, 50, { volts: volts, watts: watts }); }), at = function (e, k) { return s.rel(T(e, k))[0]; }, end = at(l[n - 1], 0) + 45, low = top - 175;
        s.wire([T(t, 0), [a[0], top], T(w, 0)]); s.wire([T(w, 1), [end, top], [end, low], [at(l[0], 0), low], T(l[0], 0)]);
        l.slice(1).forEach(function (e) { s.wire([T(e, 0), [at(e, 0), low]]); }); s.wire([T(l[n - 1], 1), [at(l[n - 1], 1), low - 25], [b[0] + 45, low - 25], [b[0] + 45, b[1] + 25], [b[0], b[1] + 25], T(t, 1)]); l.slice(0, -1).forEach(function (e) { s.wire([T(e, 1), [at(e, 1), low - 25]]); }); return on;
    }
    Object.assign(L.SETS, {
        nucplant: { nuc: true, unit: 0.05, name: 'Nuclear power plant', note: 'Reactor, steam turbine and lamps', w: 740, h: 330, icon: 'reactor', build: function (s) {
            s.part('reactor', -270, 10, 130, { rods: 80 }); var t = s.part('turbine', -40, -30, 160); lamps(s, t, 3, 175, 120, 100); s.part('geiger', -130, 90, 34);
        } },
        nucloss: { nuc: true, unit: 0.05, clock: 60, name: 'Cooling failure', note: 'The pump is off: watch why reactors need cooling', w: 560, h: 330, icon: 'reactor', build: function (s) {
            s.part('reactor', -150, 10, 130, { rods: 80, pump: 'off' }); s.part('turbine', 90, 40, 160); s.part('geiger', -10, 130, 34); s.part('badge', 200, -90, 26);
        } },
        nuctok: { nuc: true, unit: 0.04, name: 'Fusion power plant', note: 'A tokamak heats steam for a turbine', w: 780, h: 330, icon: 'fusion', build: function (s) { s.part('fusion', -255, 0, 240); var t = s.part('turbine', -10, -25, 140); lamps(s, t, 3, 195, 120, 100); } },
        nucprobe: { nuc: true, unit: 0.2, name: 'Space probe power', note: 'A nuclear battery runs a lamp for decades', w: 420, h: 260, clock: YEAR, icon: 'rtg', build: function (s) {
            var g = s.part('rtg', -110, 25, 160), w = s.part('switch', 20, -105, 80), b = s.part('bulb', 130, 20, 62, { volts: 28, watts: 100 }), n = s.rel(T(g, 1)), p = s.rel(T(g, 0)), l0 = s.rel(T(b, 0)), l1 = s.rel(T(b, 1));
            s.wire([T(g, 1), [n[0], -105], T(w, 0)]); s.wire([T(w, 1), [l0[0], -105], T(b, 0)]); s.wire([T(g, 0), [p[0], -130], [l1[0], -130], T(b, 1)]);
        } },
        nucwalls: { nuc: true, unit: 0.4, name: 'Shielding test', note: 'The same gamma source behind water, concrete and lead', w: 560, h: 480, icon: 'shieldwall', build: function (s) {
            s.part('gammasource', 0, 0, 26); [['water', 0], ['concrete', Math.PI / 2], ['lead', Math.PI]].forEach(function (k) { s.part('shieldwall', Math.cos(k[1]) * 110, Math.sin(k[1]) * 110, 40, { material: k[0] }, k[1]); });
            s.part('geiger', 215, -28, 36); s.part('geiger', 0, 187, 36); s.part('geiger', -215, -28, 36); s.part('geiger', 0, -243, 36);
            s.text(195, 30, 13, 'Water'); s.text(30, 185, 13, 'Concrete'); s.text(-232, 30, 13, 'Lead'); s.text(30, -245, 13, 'No shield');
        } },
        nucbend: { nuc: true, zone: true, unit: 1, name: 'Rays in a magnetic field', note: 'A field bends beta rays, gamma goes straight', w: 640, h: 330, icon: 'betasource', build: function (s) { s.part('zone', -150, 0, 300, { field: 0.06 }); s.part('betasource', -150, 0, 26); s.part('gammasource', 165, 60, 26); s.part('alphasource', 165, -85, 26); } },
        nucfade: { nuc: true, unit: 1, clock: 3600, name: 'Half-life', note: 'Medical technetium fades: half is gone every 6 seconds here', w: 420, h: 240, icon: 'medsource', build: function (s) { s.part('medsource', -110, 0, 40); s.part('geiger', 90, -60, 90); } }
    });
    X.running = function () { return run; };
})(window.EdgeCAD, window.E);
