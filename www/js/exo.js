/* Xuan CAD exotic matter, part 2: the parts, the "Exotic, Hypermatter & Antimatter" section of the Physics tab, and running it with Play.
   The parts are electrical-style models (elec-models.js), so placing, moving, saving and wiring work the same way.
   Traps and the storage ring draw power from the circuit, the annihilation engine feeds it, and what annihilates shines into
   the radiation paths, map and Geiger counters of the Nuclear section (X.sources).
   world.exoTime = seconds of real time in each second of Play for things that live an instant. Storage follows the nuclear clock. */
(function (A, E) {
    'use strict';
    var S = window.ExoSolver, M = A.elecModels, L = A.elec, P = A.physics, X = A.exo = {}, TAU = Math.PI * 2;
    var DARK = '#23282f', STEEL = '#7f8b99', LEAD = '#c3cad3', RED = '#e5484d', BLUE = '#3b82f6', CU = '#c87b3e', HOLE = '#0d1117', PINK = '#ff7ad9', VIO = '#a78bfa';
    var F = function (key, label, unit, min, tip, more) { return Object.assign({ key: key, label: label, unit: unit || '', min: min, tip: tip }, more || {}); };
    var map = function (n, f) { var o = []; for (var i = 0; i < n; i++) o.push(f(i)); return o; };
    var names = function (t, f) { return Object.keys(t).map(function (k) { return [k, f(t[k])]; }); }, nameOf = function (t) { return t.name || t[0]; };
    var REAL = 'Real', BRIEF = 'Real, very brief', STARS = 'Real, in dead stars', THEORY = 'Theory only';
    var SUPPLY = [F('supply', 'Works at', 'V', 0.1, 'DC'), F('watts', 'Power it needs', 'W', 0.1)], VAC = F('vac', 'Vacuum pressure', 'Pa', 0, 'Leftover gas eats the antimatter. The best traps reach 1e-16'), COUNT = F('count', 'Particles', '', 1), TEMP = F('temp', 'Temperature', 'K', 0.000001);

    M.penning = { name: 'Penning trap', group: 'Antimatter', w: 500, h: 300, pins: [[-60, -150, '+'], [60, -150, '\u2212']], exo: 'penning', tier: REAL,
        note: 'Holds charged antimatter: its magnet keeps the particles off the walls and charged ends keep them from leaving. Unwired it has its own supply. Tap it while it runs to cut the power, tap again to refill it.',
        params: { species: 'antiproton', count: 1e8, temp: 4.2, field: 5, volts: 100, vac: 1e-12, supply: 24, watts: 200 },
        fields: [F('species', 'Holds', '', null, '', { opts: [['antiproton', 'Antiprotons'], ['positron', 'Positrons']] }), COUNT, TEMP, F('field', 'Magnetic field', 'T', 0, '', { max: 45 }), F('volts', 'Voltage on its ends', 'V', 0), VAC].concat(SUPPLY),
        art: [['r', -230, -112, 460, 224, STEEL]].concat(map(12, function (i) { return ['r', -210 + i * 35.5, 66, 29, 34, CU]; }), map(12, function (i) { return ['r', -210 + i * 35.5, -100, 29, 34, CU]; }), [['r', -250, -45, 500, 90, LEAD], ['r', -205, -36, 410, 72, HOLE],
            ['p', [-205, -36, -160, -36, -140, 0, -160, 36, -205, 36], '#e0b64a'], ['p', [205, -36, 160, -36, 140, 0, 160, 36, 205, 36], '#e0b64a'], ['p', [-40, 36, 40, 36, 24, 27, -24, 27], '#e0b64a'], ['p', [-40, -36, 40, -36, 24, -27, -24, -27], '#e0b64a'], ['l', [-60, -112, -60, -150], RED], ['l', [60, -112, 60, -150], BLUE]]) };
    M.ioffe = { name: 'Magnetic bottle', group: 'Antimatter', w: 600, h: 320, pins: [[-60, -160, '+'], [60, -160, '\u2212']], exo: 'ioffe', tier: REAL,
        note: 'Holds antihydrogen, which has no charge, by its own tiny magnetism. It only works on atoms colder than about half a degree above absolute zero. Unwired it has its own supply. Tap it to cut the power, tap again to refill it.',
        params: { species: 'antihydrogen', count: 1000, temp: 0.1, field: 0.8, vac: 1e-12, supply: 24, watts: 400 },
        fields: [COUNT, TEMP, F('field', 'Field at the walls above the middle', 'T', 0, 'Each tesla holds atoms up to 0.67 K', { max: 20 }), VAC].concat(SUPPLY),
        art: [['r', -280, -112, 560, 224, '#4a5563'], ['r', -262, 48, 60, 74, CU], ['r', 202, 48, 60, 74, CU], ['r', -262, -122, 60, 74, CU], ['r', 202, -122, 60, 74, CU]].concat(map(4, function (i) { return ['r', -180, 52 + i * 14, 360, 9, i % 2 ? '#d9a441' : CU]; }), map(4, function (i) { return ['r', -180, -61 - i * 14, 360, 9, i % 2 ? '#d9a441' : CU]; }), [['r', -300, -44, 600, 88, LEAD], ['r', -250, -36, 500, 72, HOLE], ['l', [-60, -112, -60, -160], RED], ['l', [60, -112, 60, -160], BLUE]]) };
    M.loose = { name: 'Loose antimatter', group: 'Antimatter', w: 80, h: 80, exo: 'loose', tier: REAL,
        note: 'Antimatter with no trap around it. It touches the air and all of it turns to energy at once. A microgram is worth 43 kg of TNT; people have only ever made billionths of a gram.',
        params: { species: 'antihydrogen', grams: 1e-6, wait: 1.5 }, fields: [F('species', 'Kind', '', null, '', { opts: names(S.ANTI, nameOf) }), F('grams', 'Mass', 'g', 1e-18), F('wait', 'Touches air after', 's', 0, '', { max: 60 })],
        art: [['c', 0, 0, 40, '#3a2342'], ['c', 0, 0, 33, '#7a3d8c'], ['c', 0, 0, 22, PINK], ['c', -7, 8, 7, '#ffe3f7'], ['l', [-13, -4, 13, -4], '#2a1230']] };
    M.exoengine = { name: 'Annihilation engine', group: 'Antimatter', w: 2000, h: 1000, pins: [[-60, 500, '+'], [300, 500, '\u2212']], exo: 'engine', tier: 'Real physics',
        note: 'Feeds antimatter into matter and turns the energy into DC: a magnetic nozzle slows the charged pions, and the gamma rays heat a turbine. The physics is real, but nobody has made this much fuel. Tap it while it runs to stop or start the feed.',
        params: { species: 'antiproton', feed: 20, fuel: 100, nozzle: 0.6, heat: 0.33, volts: 120, mode: 'dc', amps: 0 },
        fields: [F('species', 'Fuel', '', null, 'Positrons make only gamma rays, so the nozzle has nothing to catch', { opts: [['antiproton', 'Antiprotons'], ['positron', 'Positrons']] }), F('feed', 'Fuel used', 'pg/s', 0), F('fuel', 'Fuel in its trap', 'ng', 0), F('nozzle', 'Nozzle efficiency', '0\u20131', 0, 'Share of the pions\u2019 energy it catches', { max: 1 }), F('heat', 'Heat to power', '0\u20131', 0, '', { max: 0.6 }), F('volts', 'Voltage', 'V', 1)],
        art: [['r', -960, -420, 1920, 70, DARK], ['r', -960, -190, 520, 380, STEEL], ['r', -920, -140, 430, 280, HOLE]].concat(map(5, function (i) { return ['r', -905 + i * 84, 150, 62, 60, CU]; }), map(5, function (i) { return ['r', -905 + i * 84, -210, 62, 60, CU]; }), [['r', -440, -40, 260, 80, LEAD], ['p', [-240, -120, -80, -170, 900, -350, 900, 350, -80, 170, -240, 120], '#3a4350'], ['p', [-200, -80, -60, -125, 860, -300, 860, 300, -60, 125, -200, 80], HOLE]],
            map(6, function (i) { var x = -40 + i * 160, y = 155 + i * 30; return ['r', x, y + 6, 70, 74, CU]; }), map(6, function (i) { var x = -40 + i * 160, y = 155 + i * 30; return ['r', x, -y - 80, 70, 74, CU]; }), [['r', -140, 330, 520, 120, '#3f6ea5'], ['l', [-60, 450, -60, 500], RED], ['l', [300, 450, 300, 500], BLUE]]) };

    M.hypercore = { name: 'Hypermatter', group: 'Hypermatter and dense matter', w: 100, h: 100, exo: 'hyper', tier: BRIEF,
        note: 'Matter with strange quarks in it. It falls apart in about a ten-billionth of a second, so Play shows it in extreme slow motion (Slow motion in the ribbon). Turn on Stable to try the theory that strange matter could last.',
        params: { species: 'lambda', count: 1e6, stable: 'off' }, fields: [F('species', 'Kind', '', null, '', { opts: names(S.HYPER, nameOf) }), COUNT, F('stable', 'Stable (theory)', '', null, 'The strange matter idea of Bodmer and Witten: a solid block as dense as an atomic nucleus', { opts: [['off', 'Off, it decays'], ['on', 'On, a solid block']] })],
        art: [['c', 0, 0, 50, LEAD], ['c', 0, 0, 44, '#161226'], ['c', 0, 0, 36, '#2f2458'], ['c', -13, -9, 13, '#ff5a5f'], ['c', 14, -8, 13, '#3ddc84'], ['c', 0, 14, 13, '#4d9bff']] };
    M.qgp = { name: 'Quark-gluon plasma chamber', group: 'Hypermatter and dense matter', real: 5, w: 1600, h: 800, exo: 'qgp', tier: BRIEF,
        note: 'Smashes heavy atoms together until protons and neutrons melt into loose quarks and gluons, the hottest matter ever made. Drawn as large as a real detector. Tap it while it runs for another collision.',
        params: { ion: 'pb', energy: 5020 }, fields: [F('ion', 'Atoms', '', null, '', { opts: names(S.IONS, nameOf) }), F('energy', 'Collision energy (each pair)', 'GeV', 2, 'RHIC reaches 200, the LHC 5,360', { max: 1e5 })],
        art: [['r', -800, -34, 1600, 68, LEAD], ['c', 0, 0, 400, '#8c2f39'], ['c', 0, 0, 340, STEEL], ['c', 0, 0, 290, '#3f6ea5'], ['c', 0, 0, 235, HOLE], ['c', 0, 0, 40, '#ffb347']].concat(map(12, function (i) { var a = i * TAU / 12, c = Math.cos(a), s = Math.sin(a); return ['l', [c * 340, s * 340, c * 395, s * 395], DARK]; })) };
    M.starmatter = { name: 'Star matter', group: 'Hypermatter and dense matter', w: 100, h: 100, exo: 'star', tier: STARS,
        note: 'What dead stars are made of. No heat holds it up: its particles refuse to share the same place (the Pauli principle). On Earth it would fly apart at once.',
        params: { kind: 'neutron', dens: 4e17 }, fields: [F('kind', 'Kind', '', null, '', { opts: names(S.STAR, nameOf) }), F('dens', 'Density', 'kg/m\u00b3', 1, 'White dwarfs: about 1e9. Neutron stars: about 4e17')],
        art: [['c', 0, 0, 50, LEAD], ['c', 0, 0, 44, '#0f1c33']].concat([].concat.apply([], map(7, function (i) { return map(7, function (j) { var x = -33 + i * 11 + (j % 2) * 5.5 - 2.7, y = -30 + j * 10; return Math.hypot(x, y) < 38 ? ['c', x, y, 4.6, (i + j) % 3 ? '#8fb8ff' : '#dbe8ff'] : null; }); })).filter(Boolean)) };

    M.ring = { name: 'Storage ring', group: 'Beams and vacuum', w: 6000, h: 6000, hollow: true, pins: [[300, -3000, '+'], [-300, -3000, '\u2212']], exo: 'ring', tier: REAL,
        note: 'Keeps a beam running in circles at almost the speed of light. Bending it makes it give off light (synchrotron radiation), and the circuit has to pay that energy back on every lap. Unwired it has its own supply.',
        params: { beam: 'electron', energy: 0.5, amps: 0.1, bmax: 1.5, supply: 120, watts: 500 }, fields: [F('beam', 'Beam', '', null, '', { opts: names(S.BEAM, nameOf) }), F('energy', 'Beam energy', 'GeV', 0.000001), F('amps', 'Beam current', 'A', 0), F('bmax', 'Strongest its magnets go', 'T', 0.001, 'Iron magnets reach about 2, the LHC 8.3'), F('supply', 'Works at', 'V', 1, 'DC'), F('watts', 'Power for its magnets', 'W', 0.1)],
        art: map(48, function (i) { var a = i * TAU / 48, b = a + TAU / 48, q = function (r, t) { return [Math.cos(t) * r, Math.sin(t) * r]; }; return ['p', [].concat(q(2380, a), q(2620, a), q(2620, b), q(2380, b)), LEAD]; })
            .concat(map(8, function (i) { var a = (i + 0.5) * TAU / 8, o = [], k; for (k = -3; k <= 3; k++) o.push(Math.cos(a + k * 0.075) * 2860, Math.sin(a + k * 0.075) * 2860); for (k = 3; k >= -3; k--) o.push(Math.cos(a + k * 0.075) * 2140, Math.sin(a + k * 0.075) * 2140); return ['p', o, i % 2 ? '#3f6ea5' : '#345d8c']; }), [['r', -420, 2230, 840, 540, CU], ['r', -420, -2770, 840, 540, DARK], ['l', [300, -2770, 300, -3000], RED], ['l', [-300, -2770, -300, -3000], BLUE]]) };
    M.casimir = { name: 'Casimir plates', group: 'Beams and vacuum', w: 120, h: 120, exo: 'casimir', tier: REAL,
        note: 'Two bare metal plates in empty space pull together, because fewer quantum waves fit between them than outside. It is only strong at billionths of a meter. The gap is drawn far bigger than it is.',
        params: { gap: 100, area: 1 }, fields: [F('gap', 'Gap', 'nm', 1), F('area', 'Area of each plate', 'cm\u00b2', 0.000001)],
        art: [['r', -60, -60, 120, 12, DARK], ['r', -30, -44, 12, 100, '#e6c35c'], ['r', 18, -44, 12, 100, '#e6c35c'], ['r', -34, -50, 20, 8, STEEL], ['r', 14, -50, 20, 8, STEEL]] };

    var mass = function (name, sign, c1, c2, mark, note, tier) { return { name: name, group: 'Theory', w: 240, h: 240, solid: 'round', body: 'dynamic', exo: 'mass', tier: tier, note: note, params: { mass: sign * 2e9 }, fields: [F('mass', 'Mass', 'kg', null, 'Below 0 is negative mass. It takes billions of kilograms for gravity to show')], art: [['c', 0, 0, 120, DARK], ['c', 0, 0, 108, c1], ['c', 0, 0, 78, c2]].concat(mark) }; };
    M.negmass = mass('Negative mass', -1, '#3b2a6b', VIO, [['l', [-38, 0, 38, 0], '#1a1033']], 'Matter that weighs less than nothing. It falls toward ordinary mass, but pushes ordinary mass away, so the two chase each other forever.', THEORY);
    M.posmass = mass('Heavy mass', 1, '#5a6573', LEAD, [['l', [-38, 0, 38, 0], DARK], ['l', [0, -38, 0, 38], DARK]], 'Ordinary matter, as heavy as a mountain, floating in space. Put it near Negative mass.', REAL);
    Object.keys(M).forEach(function (k) { var m = M[k]; if (m.exo && m.pins) { m.a = m.pins[0]; m.b = m.pins[1]; } });
    A.EXO_GROUPS = ['Antimatter', 'Hypermatter and dense matter', 'Beams and vacuum', 'Theory'];

    // ---------- numbers ----------
    var isExo = function (e) { return e.type === 'elec' && !!M[e.kind] && !!M[e.kind].exo; }, kindOf = function (e) { return isExo(e) ? M[e.kind].exo : null; };
    var SUP = '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079';
    var big = X.big = function (v, u) { // 5.2 x 10^13
        if (!v) return '0 ' + u; var a = Math.abs(v); if (a >= 0.001 && a < 1e5) return +v.toPrecision(3) + ' ' + u; var t = v.toExponential(1).split('e'), m = t[0].replace('-', '\u2212'), e = +t[1];
        return m + ' \u00d7 10' + String(e).replace(/-/, '\u207b').replace(/\d/g, function (d) { return SUP[d]; }) + ' ' + u;
    };
    var si = function (v, u) { return Math.abs(v) >= 1e15 || (v && Math.abs(v) < 1e-12) ? big(v, u) : L.si(v, u); };
    var energy = X.energy = function (J) { var t = J / S.TNT; return si(J, 'J') + (t >= 1e6 ? ' (' + +(t / 1e6).toPrecision(3) + ' kilotons of TNT)' : t >= 1000 ? ' (' + +(t / 1000).toPrecision(3) + ' tons of TNT)' : t >= 0.1 ? ' (' + +t.toPrecision(3) + ' kg of TNT)' : ''); };
    var many = function (n) { return n < 0.5 ? 'none' : n < 1e5 ? String(Math.round(n)) : big(n, '').trim(); };
    var time = function (s) { return !isFinite(s) ? 'forever' : s < 1e-3 ? big(s, 's') : s < 120 ? +s.toPrecision(3) + ' s' : s < 7200 ? +(s / 60).toPrecision(3) + ' minutes' : s < 172800 ? +(s / 3600).toPrecision(3) + ' hours' : s < 3.156e7 ? +(s / 86400).toPrecision(3) + ' days' : +(s / 3.156e7).toPrecision(3) + ' years'; };
    var LOOKS = [[1e-11, 'Ten times slower'], [1e-10, 'Normal: 1 s shows a ten-billionth of a second'], [1e-9, 'Ten times faster']];
    X.clock = function () { return +P.world().exoTime || 1e-10; };
    X.any = function () { return A.doc.ents.some(function (e) { return isExo(e) && A.visible(e); }); };
    X.setUp = function (set) { if (set.clock) { P.world().nucTime = set.clock; A.emit('sim'); } };
    var chamber = function (e) { return 0.036 * e.s; }, ringR = function (e) { return 2.5 * e.s; }, coreR = function (e) { return 0.05 * e.s; }; // metres: 1 unit is 1 mm
    function zoneField(p) { var B = 0; A.doc.ents.forEach(function (e) { if (e.type === 'elec' && e.kind === 'zone' && A.visible(e) && G.pointInPoly(p, L.corners(e))) B += L.params(e).field; }); return B; }

    // ---------- running ----------
    var run = null;
    X.start = function () {
        run = null; if (!X.any()) return; var sim = L.sim(), bare = {}; L.network().bare.forEach(function (b) { bare[b.e.id] = (bare[b.e.id] || 0) + 1; });
        run = { list: [], byId: {}, time: 0 };
        A.doc.ents.forEach(function (e) {
            if (!isExo(e) || !A.visible(e)) return; var k = kindOf(e), p = L.params(e), x = { e: e, k: k, t: 0, rate: 0, E: 0, spark: [] };
            x.part = sim && sim.parts.filter(function (q) { return q.e.id === e.id; })[0]; x.own = !!M[e.kind].pins && bare[e.id] > 0; // nothing wired: its own supply
            x.f = x.own ? 1 : 0; x.warm = 0; if (k === 'penning' || k === 'ioffe') fill(x, p); if (k === 'engine') { x.fuel = p.fuel * 1e-12; x.on = true; } if (k === 'hyper') x.N = p.count;
            if (k === 'ring') { x.K = p.energy; x.live = 1; } if (k === 'mass') { x.b = P.bodyOf(e); x.vx = x.vy = 0; if (x.b) x.b.setGravityScale(0); }
            run.list.push(x); run.byId[e.id] = x;
        });
        run.list.forEach(function (x) { if (x.k === 'penning' || x.k === 'ioffe' || x.k === 'ring') need(x, L.params(x.e)); });
    };
    X.stop = function () { run = null; };
    X.running = function () { return run; };
    function fill(x, p) { x.N0 = p.count; x.N = p.count; x.free = 0; x.why = null; x.E = 0; x.cut = false; x.first = true; }
    function need(x, p) { if (x.part) x.part.watts = x.own ? 0 : x.k === 'ring' ? p.watts + (x.bm ? 2 * x.bm.watts * x.live : 0) : p.watts; } // its cavities waste about half
    function say(x, text) { text = L.name(x.e) + ' ' + text; x.why = text; A.toast(text, 'warn'); A.log(text, 'warn'); if (A.doc.sel.indexOf(x.e.id) >= 0) setTimeout(function () { A.ui.renderProps(); }, 0); }
    function power(x, p, h, slow) { // how much of its field it has: magnets take a moment to fill and to fade
        var got = x.own ? (x.cut ? 0 : 1) : x.part && !x.part.s.failed && !x.cut ? Math.min(1.2, (x.part.vin || 0) / Math.max(0.1, p.supply)) : 0;
        x.f += (got - x.f) * Math.min(1, h / (got > x.f ? 0.12 : slow)); return got;
    }
    var pop = function (x, at, size) { x.spark.push({ t: run.time, x: at[0], y: at[1], s: size }); if (x.spark.length > 60) x.spark.shift(); };
    function step(h) {
        run.time += h; var store = A.nuc ? A.nuc.clock() : 1, masses = [];
        run.list.forEach(function (x) {
            var p = L.params(x.e), k = x.k, r; x.t += h; if (x.spark.length) x.spark = x.spark.filter(function (s) { return run.time - s.t < 0.7; });
            if (k === 'penning' || k === 'ioffe') {
                power(x, p, h, 0.8); need(x, p); x.B = p.field * x.f + (k === 'penning' ? zoneField(x.e.p) : 0); var out = 0, eat = S.lossRate(p.species, p.vac), was = x.N, ready = run.time > 0.6 || x.own; // give a wired trap a moment to switch on
                if (k === 'penning') {
                    r = x.trap = S.penning(Object.assign({}, p, { count: Math.max(1, x.N) }), x.B, x.f, chamber(x.e)); r.B = x.B;
                    if (!r.ok && x.N > 0.5 && ready) { out = x.N * (1 - Math.exp(-h / 0.25)); if (!x.why) say(x, r.why === 'full' ? 'is too full: its field cannot hold that many particles' : x.f < 0.7 ? 'lost its power. The antimatter is hitting its walls' : r.why === 'field' ? 'cannot hold them: their circles are wider than the chamber. It needs more field' : 'is leaking: the cloud pushes itself out with ' + si(r.push, 'V') + '. Its ends need ' + si(r.need, 'V')); }
                } else {
                    var can = S.held(x.B, p.temp), hold = x.N0 * can; x.can = can; if (ready && x.N > hold) { out = (x.N - hold) * (1 - Math.exp(-h / 0.3)); if (can < 0.5 && !x.why) say(x, x.f < 0.7 ? 'lost its power. The antihydrogen is drifting into its walls' : 'cannot hold most of them: ' + p.temp + ' K is too warm for its field'); }
                }
                x.gas = x.N * (1 - Math.exp(-h * store * eat)); x.N = Math.max(0, x.N - out - x.gas); if (x.N < 0.5) x.N = 0; if (x.gas > x.N0 * 0.001 && !x.air && eat > 0.2) { x.air = true; if (!x.why) say(x, 'has too much air left in it: the gas is eating the antimatter'); }
                var gone = was - x.N; x.rate = gone / h; x.E += gone * S.pairEnergy(p.species); if (x.part) x.part.extra = x.rate * S.pairEnergy(p.species) * 0.5;
                x.mode = gone > 0.5 ? (out > x.gas ? 'wall' : 'gas') : ''; var W = k === 'penning' ? 130 : 230, wall = 34;
                if (gone > 0 && Math.random() < Math.min(0.8, gone / x.N0 * 40 + (gone > 0.01 ? 0.02 : 0))) pop(x, out > x.gas ? [(Math.random() * 2 - 1) * W, Math.random() < 0.5 ? wall : -wall] : [(Math.random() * 2 - 1) * W * 0.6, (Math.random() * 2 - 1) * 14], 1);
                if (x.first && k === 'ioffe') x.first = false;
            } else if (k === 'loose') {
                x.rate = 0; if (!x.done && x.t >= p.wait) { x.done = run.time; x.E = S.burn(p.grams / 1000); x.rate = x.E / S.pairEnergy(p.species) / h; say(x, 'touched the air and all of it annihilated: ' + energy(x.E)); blast(x); }
            } else if (k === 'engine') {
                var mdot = x.on && x.fuel > 0 ? p.feed * 1e-15 : 0; if (mdot && x.t < 1) mdot *= x.t; x.fuel = Math.max(0, x.fuel - mdot * h * store); if (mdot && !x.fuel) say(x, 'used up its antimatter');
                x.W = S.burn(mdot); x.rate = x.W / S.pairEnergy(p.species); var ch = S.ANTI[p.species].charged; x.made = x.W * (ch * p.nozzle + (1 - ch) * p.heat); if (x.part) x.part.p.amps = Math.max(1e-6, x.made / Math.max(1, p.volts));
            } else if (k === 'hyper') { if (p.stable !== 'on') { x.age = (x.age || 0) + h * X.clock(); var N = p.count * Math.exp(-x.age / S.HYPER[p.species].tau); if (x.N > 0.5 && Math.random() < Math.min(0.9, (x.N - N) / p.count * 30)) x.spark.push({ t: run.time, a: Math.random() * TAU }); x.N = N < 0.5 ? 0 : N; } else pullAll(x, h); }
            else if (k === 'qgp') { if (x.shot == null || x.t - x.shot > 5) x.shot = x.t; }
            else if (k === 'ring') {
                power(x, p, h, 0.5); var full = S.beam(p.beam, p.energy, ringR(x.e), p.amps); x.bm = full; need(x, p); x.K = p.energy;
                if (x.live > 0 && (run.time > 0.6 || x.own)) { var bad = full.B > p.bmax ? 'cannot bend this beam: it needs ' + si(full.B, 'T') + ' and its magnets reach ' + si(p.bmax, 'T') : x.f < 0.7 ? 'lost its power. The beam gave its energy away as light and hit the wall' : ''; if (bad) { if (!x.why) say(x, bad); x.live = Math.max(0, x.live - h / 0.5); } }
                if (x.why && x.live <= 0 && x.f > 0.95 && full.B <= p.bmax) { x.why = null; x.live = 0.01; } if (!x.why) x.live = Math.min(1, x.live + h / 1.5);
            } else if (k === 'mass' && x.b) { var c = P.shown(x.e).p; masses.push({ x: c.x / 1000, y: c.y / 1000, vx: x.vx, vy: x.vy, m: p.mass, o: x }); }
        });
        if (masses.length) { // gravity between them, in real metres
            var pl = P.planck(), u = 1000 / (P.world().upm || 100); S.pull(masses, h); run.mom = run.ke = 0;
            masses.forEach(function (q) { q.o.vx = Math.max(-11, Math.min(11, q.vx)); q.o.vy = Math.max(-11, Math.min(11, q.vy)); q.o.b.setAwake(true); q.o.b.setLinearVelocity(pl.Vec2(q.o.vx * u, q.o.vy * u)); run.mom += q.m * q.o.vx; run.ke += q.m * (q.o.vx * q.o.vx + q.o.vy * q.o.vy) / 2; });
        }
    }
    P.beforeStep.push(function (h) { if (run) step(h); });
    var movers = function (f) { var seen = []; A.doc.ents.forEach(function (e) { var b = !isExo(e) && P.bodyOf(e); if (b && b.isDynamic() && seen.indexOf(b) < 0) { seen.push(b); f(b); } }); };
    function pullAll(x, h) { // a stable block is so heavy that things fall toward it. Held to 30 g so the drawing stays in one piece
        var pl = P.planck(), upm = P.world().upm || 100, c = P.shown(x.e).p, g = S.block(coreR(x.e)).g;
        movers(function (b) { var q = b.getWorldCenter(), dx = (c.x / upm - q.x) * upm / 1000, dy = (c.y / upm - q.y) * upm / 1000, d = Math.max(0.05, Math.hypot(dx, dy)), a = Math.min(294, g / (d * d)) * b.getMass(); b.applyForceToCenter(pl.Vec2(dx / d * a, dy / d * a), true); });
    }
    function blast(x) { // the push of the shock wave: it grows with energy to the power 2/3 and fades with distance
        var pl = P.planck(), upm = P.world().upm || 100, c = P.shown(x.e).p, W = x.E / S.TNT;
        movers(function (b) { var q = b.getWorldCenter(), dx = q.x * upm - c.x, dy = q.y * upm - c.y, d = Math.max(50, Math.hypot(dx, dy)), v = Math.min(60, 2.3 * Math.pow(W, 2 / 3) / (d / 1000)) , n = b.getLinearVelocity(); if (v > 0.01) { b.setAwake(true); b.setLinearVelocity(pl.Vec2(n.x + dx / d * v, n.y + dy / d * v)); b.setAngularVelocity(b.getAngularVelocity() + (Math.random() - 0.5) * Math.min(12, v)); } });
    }
    // what shines from here into the Nuclear section
    X.sources = function () {
        var o = []; if (run) run.list.forEach(function (x) {
            if (!(x.rate > 0) && !(x.k === 'ring' && x.why && x.live > 0)) return; var a = S.ANTI[L.params(x.e).species], at = P.shown(x.e); if (!a) return;
            var A_ = x.rate * (x.k === 'engine' ? 1e-7 : 1); o.push({ e: x.e, p: x.k === 'engine' ? L.map(at)(-120, 0) : at.p, A: A_, g: a.g, gam: a.dose, rays: A_ > 100 }); // the engine's housing stops nearly all of it
        }); return o;
    };
    // tap: cut the power, refill, stop the feed, collide again
    var down = P.pointerDown;
    P.pointerDown = function (w) {
        if (run) {
            var hit = null; run.list.forEach(function (x) { if (x.k === 'mass') return; var q = P.shown(x.e); if (x.k === 'ring' ? Math.abs(G.dist(w, q.p) / q.s - 2500) < 400 : G.pointInPoly(w, L.corners(q))) hit = x; });
            if (hit) {
                var x = hit, p = L.params(x.e); A.setSel([x.e]);
                if (x.k === 'penning' || x.k === 'ioffe') { if (x.cut || x.N < x.N0 * 0.5) { fill(x, p); x.air = false; x.f = x.own ? 1 : x.f; A.toast(L.name(x.e) + ' refilled'); } else { x.cut = true; A.toast('Power cut: its field is fading'); } }
                else if (x.k === 'engine') { x.on = !x.on; A.toast(x.on ? 'Antimatter feed on' : 'Antimatter feed off'); } else if (x.k === 'qgp') x.shot = x.t; else if (x.k === 'hyper') { x.age = 0; x.N = p.count; }
                A.ui.renderProps(); A.redraw(); return true;
            }
        }
        return down(w);
    };

    // ---------- the numbers under a part ----------
    X.lines = function (e) {
        var x = run && run.byId[e.id], p = L.params(e), k = kindOf(e); if (k === 'casimir') { var c = S.casimir(p.gap * 1e-9); return [si(c.P, 'Pa'), 'pull ' + si(c.P * p.area * 1e-4, 'N')]; }
        if (!x) return null;
        if (k === 'penning' || k === 'ioffe') { var a = S.ANTI[p.species], st = x.cut ? 'Power cut, tap to refill' : x.N < 0.5 ? 'Empty, tap to refill' : x.why && (x.mode === 'wall' || x.f < 0.7) ? 'ESCAPING' : 'Held'; return [st, many(x.N) + ' ' + a.sign, si(Math.abs(x.B || 0), 'T'), k === 'penning' && x.trap && isFinite(x.trap.rL) ? 'circles ' + si(x.trap.rL, 'm') : 'holds ' + Math.round((x.can || 0) * 100) + '%'].concat(x.E > 0 && x.why ? ['released ' + si(x.E, 'J')] : []); }
        if (k === 'loose') return x.done ? [energy(x.E)] : [si(p.grams, 'g') + ' of antimatter'];
        if (k === 'engine') return [x.on ? (x.fuel > 0 ? 'Running' : 'Out of fuel') : 'Feed off, tap to start', si(x.W || 0, 'W') + ' annihilating', si(x.made || 0, 'W') + ' to the circuit', si(x.fuel * 1000, 'g') + ' left'];
        if (k === 'hyper') { if (p.stable === 'on') { var b = S.block(coreR(e)); return ['THEORY: stable', big(b.m, 'kg'), 'pull at 1 m: ' + Math.round(b.g / 9.81) + ' g']; } return [x.N ? Math.max(1, Math.round(100 * x.N / p.count)) + '% left' : 'All decayed']; }
        if (k === 'qgp') { var q = S.qgp(p.energy, S.IONS[p.ion][1]); return [q.ok ? 'Quarks set free' : 'Too cool to melt', big(q.T, 'K'), +q.e.toPrecision(3) + ' GeV/fm\u00b3']; }
        if (k === 'star') return [big(S.degenerate(p.kind, p.dens).P, 'Pa'), 'a teaspoon: ' + big(p.dens * 5e-6, 'kg')];
        if (k === 'ring' && x.bm) return x.why ? [x.live > 0 ? 'Beam lost' : 'No beam', si(x.bm.B, 'T') + ' needed'] : [x.live < 1 ? 'Filling' : 'Beam stored', si(p.energy * 1e9, 'eV'), 'light ' + si(x.bm.watts * x.live, 'W'), '\u03b3 ' + big(x.bm.gamma, '').trim()];
        if (k === 'mass') return [big(p.mass, 'kg'), +Math.hypot(x.vx, x.vy).toPrecision(2) + ' m/s'];
        return null;
    };
    var reading = L.reading;
    L.reading = function (e) { if (!isExo(e)) return reading(e); var t = reading(e); if (t && /burned out/.test(t[0])) return t; var x = run && run.byId[e.id], l = X.lines(e); return x && l && !x.own && !x.cut && x.f < 0.7 && (x.k === 'ring' || x.k === 'penning' || x.k === 'ioffe') ? l.concat(['only ' + si(x.part && x.part.vin > 0.001 ? x.part.vin : 0, 'V') + ' of ' + si(L.params(e).supply, 'V')]) : l; };

    // ---------- pictures ----------
    function glow(c, x, y, r, col, a) { if (!(r > 0)) return; var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(' + col + ',' + a + ')'); g.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    var dot = function (c, q, r, col) { c.fillStyle = col; c.beginPath(); c.arc(q.x, q.y, r, 0, TAU); c.fill(); }, rnd = function (i) { var v = Math.sin(i * 127.1 + 4.7) * 43758.5453; return v - Math.floor(v); };
    var QC = { u: '#ff5a5f', d: '#4d9bff', s: '#3ddc84' };
    function density(e) { // energy in a cubic metre
        var p = L.params(e), x = run && run.byId[e.id], k = kindOf(e);
        if (k === 'penning') return (x ? x.N : p.count) * S.pairEnergy(p.species) / (4 / 3 * Math.PI * Math.pow(chamber(e) / 4, 3)); if (k === 'ioffe') return (x ? x.N : p.count) * S.pairEnergy(p.species) / (Math.PI * 0.4 * e.s * Math.pow(chamber(e), 2));
        if (k === 'loose') return x && x.done ? 0 : S.burn(p.grams / 1000) / (4 / 3 * Math.PI * Math.pow(0.04 * e.s, 3)); if (k === 'engine') return x && x.W ? x.W / (S.C * 0.02) : 0; if (k === 'hyper') return p.stable === 'on' ? S.STRANGE * S.C * S.C : (x ? x.N : p.count) * (S.HYPER[p.species].m || 9000) * S.MEV / (4 / 3 * Math.PI * Math.pow(coreR(e), 3));
        if (k === 'qgp') return S.qgp(p.energy, S.IONS[p.ion][1]).J; if (k === 'star') return p.dens * S.C * S.C; if (k === 'casimir') return S.casimir(p.gap * 1e-9).u; if (k === 'mass') return p.mass * S.C * S.C / (4 / 3 * Math.PI * Math.pow(0.12 * e.s, 3));
        if (k === 'ring') { var b = S.beam(p.beam, p.energy, ringR(e), p.amps); return (x ? x.live : 1) * b.N * b.E * 1000 * S.MEV / (TAU * ringR(e) * 1e-4); } return 0;
    }
    X.density = density;
    var RAMP = ['59,130,246', '46,200,130', '250,204,21', '249,115,22', '239,68,68', '255,240,220'];
    X.under = function (c) { // the energy map: color goes by powers of ten
        if (!A.doc || !A.settings.exoMap || !X.any()) return; c.save();
        A.doc.ents.forEach(function (e) {
            if (!isExo(e) || !A.visible(e)) return; var u = density(e), t = Math.max(0, Math.min(0.9999, (Math.log10(Math.abs(u) + 1e-30) + 3) / 39)); if (!u) return; var q = A.w2s(P.shown(e).p), col = u < 0 ? '167,100,255' : RAMP[Math.floor(t * RAMP.length)];
            glow(c, q.x, q.y, Math.max(24, Math.max(M[e.kind].w, M[e.kind].h) * e.s * A.doc.view.scale * (0.75 + 0.35 * t)), col, 0.75);
        }); c.restore();
    };
    var paint = { // each draws in the part's own millimetres: at(x, y) gives the screen, px is pixels in a millimetre
        penning: function (c, x, p, at, px) { trapped(c, x, p, at, px, 125, true); }, ioffe: function (c, x, p, at, px) { trapped(c, x, p, at, px, 215, false); },
        loose: function (c, x, p, at, px) {
            var o = at(0, 0), t = run.time - x.done; if (!x.done) { glow(c, o.x, o.y, 70 * px * (1 + 0.1 * Math.sin(run.time * 9)), '255,122,217', 0.55); return; }
            glow(c, o.x, o.y, 26 * px, '20,16,24', 0.9); if (t > 1.6) return; var R = Math.min(Math.max(A.cw, A.ch), Math.max(60, 90 * px * (1 + 5 * Math.cbrt(x.E / S.TNT)))), k = Math.pow(t / 1.6, 0.4), a = 1 - t / 1.6;
            glow(c, o.x, o.y, R * (0.4 + 0.8 * k), '255,240,200', a); glow(c, o.x, o.y, R * 0.6, '255,255,255', a); c.strokeStyle = 'rgba(255,220,160,' + a + ')'; c.lineWidth = 3; c.beginPath(); c.arc(o.x, o.y, R * k * 1.2, 0, TAU); c.stroke();
        },
        engine: function (c, x, p, at, px) {
            map(9, function (i) { if (i / 9 > x.fuel / Math.max(1e-30, p.fuel * 1e-12)) return; var a = run.time * (2 + rnd(i)) + i; dot(c, at(-705 + 150 * Math.sin(a * 0.7 + i * 2), 80 * Math.cos(a)), Math.max(1.5, 12 * px), PINK); });
            var W = x.W || 0; if (!W) return; var o = at(-120, 0), k = Math.min(1, 0.45 + 0.05 * Math.log10(1 + W)); glow(c, o.x, o.y, 190 * px * (1 + 0.08 * Math.random()), '255,235,190', k); glow(c, o.x, o.y, 80 * px, '255,255,255', 0.9);
            for (var i = 0; i < 4; i++) dot(c, at(-440 + 320 * ((run.time * 1.4 + i / 4) % 1), 0), Math.max(1.5, 13 * px), PINK);
            if (A.settings.exoPaths === false) return; var charged = S.ANTI[p.species].charged > 0;
            if (charged) for (i = 0; i < 12; i++) { // pions, steered out by the nozzle
                var u = (run.time * 0.9 + rnd(i)) % 1, sg = i % 2 ? 1 : -1, y0 = (rnd(i + 30) * 2 - 1) * 0.8, pts = []; for (var j = 0; j <= 8; j++) { var v = Math.max(0, u - j * 0.018), X_ = -120 + 960 * v; pts.push(at(X_, y0 * (30 + 240 * v) + sg * 16 * Math.sin(v * 34 + i))); }
                c.strokeStyle = sg > 0 ? 'rgba(255,107,107,0.85)' : 'rgba(91,168,255,0.85)'; c.lineWidth = Math.max(1.2, 7 * px); c.beginPath(); pts.forEach(function (q, n) { if (n) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); }); c.stroke(); dot(c, pts[0], Math.max(1.6, 11 * px), sg > 0 ? '#ff6b6b' : '#5ba8ff');
            }
            c.strokeStyle = 'rgba(255,214,10,0.8)'; c.lineWidth = 1.4; for (i = 0; i < (charged ? 5 : 10); i++) { var g = (run.time * 1.3 + rnd(i + 60)) % 1, an = -1.1 + 2.2 * rnd(i + 80 + Math.floor(run.time * 1.3 + rnd(i + 60))), r1 = 60 + 230 * g; wave(c, at(-120 + Math.cos(an) * r1, Math.sin(an) * r1), at(-120 + Math.cos(an) * (r1 + 70), Math.sin(an) * (r1 + 70)), Math.max(2, 9 * px)); }
        },
        hyper: function (c, x, p, at, px) {
            var o = at(0, 0), h = S.HYPER[p.species], live = p.stable === 'on' ? 1 : x.N / p.count;
            if (p.stable === 'on') { glow(c, o.x, o.y, 90 * px * (1 + 0.05 * Math.sin(run.time * 3)), '167,139,250', 0.55); c.strokeStyle = 'rgba(167,139,250,0.55)'; c.lineWidth = 1.4; if (A.settings.exoPaths !== false) for (var r = 0; r < 4; r++) { var k = 1 - (run.time * 0.4 + r / 4) % 1; c.globalAlpha = 1 - k; c.beginPath(); c.arc(o.x, o.y, (50 + 170 * k) * px, 0, TAU); c.stroke(); } c.globalAlpha = 1; }
            dot(c, o, 44 * px, '#161226'); var n = p.stable === 'on' ? 60 : Math.round(26 * live), q = h.q || 'uds';
            for (var i = 0; i < n; i++) { var a = i * 2.399 + run.time * (p.stable === 'on' ? 0.05 : 0.5 + rnd(i)), d = 36 * Math.sqrt((i + 0.5) / (p.stable === 'on' ? 60 : 26)); dot(c, at(Math.cos(a) * d, Math.sin(a) * d), Math.max(1.2, (p.stable === 'on' ? 4.6 : 3.6) * px), QC[q[i % 3]]); }
            if (A.settings.exoPaths !== false) x.spark.forEach(function (s) { if (s.a == null) return; var t = (run.time - s.t) / 0.7, f = 1 - t, l = at(Math.cos(s.a) * (30 + 110 * t), Math.sin(s.a) * (30 + 110 * t)), m = at(-Math.cos(s.a) * (30 + 45 * t), -Math.sin(s.a) * (30 + 45 * t)); c.globalAlpha = f; dot(c, l, Math.max(1.5, 3 * px), '#ffd60a'); dot(c, m, Math.max(1.8, 4.4 * px), '#ff6b6b'); if (px > 1.1) { c.font = Math.round(9 * px) + 'px "Segoe UI", Roboto, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffe58a'; c.fillText(h.to[1], l.x, l.y - 8 * px); c.fillStyle = '#ffb3b3'; c.fillText(h.to[0], m.x, m.y - 9 * px); } c.globalAlpha = 1; });
        },
        qgp: function (c, x, p, at, px) { // two flattened nuclei meet, melt, spread and freeze into ordinary particles
            var t = x.t - x.shot, q = S.qgp(p.energy, S.IONS[p.ion][1]), o = at(0, 0), i, d; dot(c, o, 235 * px, HOLE);
            if (t < 1) { [-1, 1].forEach(function (s) { d = at(s * 740 * (1 - t), 0); for (i = 0; i < 18; i++) { var y = (rnd(i) * 2 - 1) * 46, w = (rnd(i + 20) * 2 - 1) * 9; d = at(s * 740 * (1 - t) + w, y); dot(c, d, Math.max(1.4, 9 * px), i % 2 ? '#ff8a65' : '#9fb4cc'); } }); return; }
            t -= 1; var life = q.ok ? 1.6 : 0, k = Math.min(1, t / 1.8);
            if (q.ok && t < life) { var R = (50 + 90 * t / life) * px, heat = 1 - t / life; glow(c, o.x, o.y, R * 2, '255,' + Math.round(120 + 120 * heat) + ',' + Math.round(60 + 160 * heat), 0.95); for (i = 0; i < 46; i++) { var a = rnd(i) * TAU + t * (rnd(i + 9) - 0.5) * 5, r = Math.sqrt(rnd(i + 50)) * R; dot(c, { x: o.x + Math.cos(a) * r, y: o.y + Math.sin(a) * r }, Math.max(1.3, 6 * px), QC['uds'[i % 3]]); } }
            if (t < 0.25) glow(c, o.x, o.y, 220 * px, '255,255,255', 1 - t * 4);
            if (t > life * 0.7 && A.settings.exoPaths !== false) { d = t - life * 0.7; for (i = 0; i < 40; i++) { var b = i * 2.399, l = Math.min(232, 330 * d * (0.6 + 0.4 * rnd(i))), cv = (rnd(i + 7) - 0.5) * 1.4, col = ['255,107,107', '91,168,255', '255,214,10', '61,220,132'][i % 4], f = Math.max(0, 1 - Math.max(0, d - 1.2)); if (!f) continue; c.strokeStyle = 'rgba(' + col + ',' + 0.8 * f + ')'; c.lineWidth = Math.max(1, 4 * px); c.beginPath(); for (var j = 0; j <= 6; j++) { var z = l * j / 6, th = b + cv * z / 232, w2 = at(Math.cos(th) * z, Math.sin(th) * z); if (j) c.lineTo(w2.x, w2.y); else c.moveTo(w2.x, w2.y); } c.stroke(); } }
        },
        star: function (c, x, p, at, px) { var o = at(0, 0), d = S.degenerate(p.kind, p.dens); glow(c, o.x, o.y, 72 * px, '143,184,255', 0.35 + 0.35 * d.v); if (A.settings.exoPaths === false) return; c.strokeStyle = 'rgba(200,222,255,0.9)'; c.lineWidth = Math.max(1.2, 2 * px); for (var i = 0; i < 8; i++) { var a = i * TAU / 8, r = 54 + 8 * ((run.time * 1.5) % 1), q = at(Math.cos(a) * r, Math.sin(a) * r), w = at(Math.cos(a) * (r + 14), Math.sin(a) * (r + 14)); arrow(c, q, w); } },
        ring: function (c, x, p, at, px) {
            var b = x.bm; if (!b || x.live <= 0) return; var n = Math.max(3, Math.round(14 * x.live)), R = 2500, dir = p.beam === 'electron' || p.beam === 'antiproton' ? -1 : 1, w = 2.2, lit = Math.max(0, Math.min(1, 0.4 + 0.25 * Math.log10(1 + b.watts))) * x.live, light = b.light;
            var o = at(0, 0); c.strokeStyle = 'rgba(120,230,255,' + 0.55 * x.live + ')'; c.lineWidth = Math.max(1.5, 40 * px); c.beginPath(); c.arc(o.x, o.y, R * px, 0, TAU); c.stroke();
            for (var i = 0; i < n; i++) { var a = dir * (run.time * w) + i * TAU / n, q = at(Math.cos(a) * R, Math.sin(a) * R); dot(c, q, Math.max(2.2, 55 * px), '#e8fbff'); }
            if (A.settings.exoPaths === false || light < 1e-3) return; var col = light < 1.6 ? '255,90,70' : light < 3.2 ? '120,220,120' : light < 100 ? '150,120,255' : '200,225,255'; // red, green, ultraviolet, X-rays
            for (i = 0; i < 8; i++) { var m = (i + 0.5) * TAU / 8, tx = -Math.sin(m) * dir, ty = Math.cos(m) * dir, s0 = [Math.cos(m) * 2560, Math.sin(m) * 2560], len = 1500; for (var k = 0; k < 2; k++) { var u = (run.time * 0.8 + k / 2 + rnd(i)) % 1; c.strokeStyle = 'rgba(' + col + ',' + lit * (1 - u) + ')'; c.lineWidth = 2.2; wave(c, at(s0[0] + tx * len * u, s0[1] + ty * len * u), at(s0[0] + tx * (len * u + 420), s0[1] + ty * (len * u + 420)), Math.max(2, 34 * px)); } }
        },
        casimir: function (c, x, p, at, px) { if (A.settings.exoPaths === false) return; var t = run.time; c.lineWidth = 1.3; [[-56, -36, 1], [36, 56, -1]].forEach(function (s) { for (var i = 0; i < 3; i++) { c.strokeStyle = 'rgba(120,190,255,0.75)'; wave(c, at(s[0], -20 + i * 26 + 2 * Math.sin(t * 3 + i)), at(s[1], -20 + i * 26 + 2 * Math.sin(t * 3 + i)), Math.max(2, 5 * px)); } }); c.strokeStyle = 'rgba(120,190,255,0.4)'; wave(c, at(-16, 8), at(16, 8), Math.max(1.5, 3 * px)); c.strokeStyle = '#ffe14d'; c.lineWidth = Math.max(1.6, 2.4 * px); var k = 3 * Math.sin(t * 4); arrow(c, at(-56 + k, 48), at(-34 + k, 48)); arrow(c, at(56 - k, 48), at(34 - k, 48)); },
        mass: function (c, x, p, at, px) { if (A.settings.exoPaths === false) return; var o = at(0, 0), v = Math.hypot(x.vx, x.vy); x.trail = x.trail || []; var w = P.shown(x.e).p, l = x.trail[x.trail.length - 1]; if (!l || Math.hypot(l.x - w.x, l.y - w.y) > 60) x.trail.push({ x: w.x, y: w.y }); if (x.trail.length > 90) x.trail.shift(); c.strokeStyle = p.mass < 0 ? 'rgba(167,139,250,0.6)' : 'rgba(195,202,211,0.5)'; c.lineWidth = 2; c.setLineDash([6, 6]); c.beginPath(); x.trail.forEach(function (q, i) { q = A.w2s(q); if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); }); c.stroke(); c.setLineDash([]); if (v > 0.02) { var e = Math.min(1.6, 0.4 + v * 0.3) * 120 * px, a = Math.atan2(-x.vy, x.vx); c.strokeStyle = '#ffe14d'; c.lineWidth = 2.6; arrow(c, { x: o.x + Math.cos(a) * 125 * px, y: o.y + Math.sin(a) * 125 * px }, { x: o.x + Math.cos(a) * (125 * px + e), y: o.y + Math.sin(a) * (125 * px + e) }); } }
    };
    function trapped(c, x, p, at, px, W, spiral) { // helical paths in the field, wider as it fades, and flashes where they hit
        var n = x.N > 0.5 ? Math.max(1, Math.round(16 * x.N / x.N0)) : 0, wide = x.trap ? Math.min(30, Math.max(3.2, 3.2 / Math.max(0.08, Math.abs(x.B) / Math.max(0.01, p.field)))) : 0, col = p.species === 'positron' ? '91,168,255' : '255,122,217', drift = 1 + 1.6 * (1 - Math.min(1, x.f)), o = at(0, 0);
        if (n) glow(c, o.x, o.y, (spiral ? 60 : 110) * px, col, 0.35 * Math.min(1, x.N / x.N0 + 0.2));
        if (A.settings.exoPaths !== false || !spiral) for (var i = 0; i < n; i++) {
            var pts = [], y0 = (rnd(i) * 2 - 1) * (spiral ? 9 : 15) * drift, ph = rnd(i + 40) * TAU, w = 0.8 + rnd(i + 80) * 0.7; for (var j = 0; j < (spiral ? 26 : 8); j++) { var t = run.time - j * 0.012 * (spiral ? 1 : 2.4), z = Math.sin(t * w * 2 + ph) * W * (spiral ? 0.62 : 0.8) * (0.4 + 0.6 * rnd(i + 11)), y = y0 + (spiral ? wide * Math.cos(t * 26 + ph) : 9 * Math.sin(t * w * 3.1 + ph)); pts.push(at(z, Math.max(-34, Math.min(34, y)))); }
            if (A.settings.exoPaths !== false) { c.strokeStyle = 'rgba(' + col + ',0.6)'; c.lineWidth = Math.max(1, 1.5 * px); c.beginPath(); pts.forEach(function (q, k) { if (k) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); }); c.stroke(); } dot(c, pts[0], Math.max(1.6, 2.6 * px), spiral ? 'rgb(' + col + ')' : '#ffb3ec');
        }
        x.spark.forEach(function (s) { var a = 1 - (run.time - s.t) / 0.7, q = at(s.x, s.y); glow(c, q.x, q.y, Math.max(8, 34 * px) * (1.2 - a * 0.4), '255,244,210', a); });
        var k = Math.max(0, Math.min(1, x.f)), l = at(-90, 122), m = at(90, 122), z = at(-90 + 180 * k, 122); if (180 * px > 40) { c.lineWidth = Math.max(3, 8 * px); c.lineCap = 'round'; c.strokeStyle = '#1b1f26'; c.beginPath(); c.moveTo(l.x, l.y); c.lineTo(m.x, m.y); c.stroke(); c.strokeStyle = x.why || k < 0.7 ? '#ff453a' : '#34c759'; if (k > 0.01) { c.beginPath(); c.moveTo(l.x, l.y); c.lineTo(z.x, z.y); c.stroke(); } } // how strong its field is
    }
    function wave(c, a, b, h) { var d = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d; c.beginPath(); for (var i = 0; i <= 16; i++) { var t = i / 16, s = Math.sin(t * Math.PI * 6) * h * Math.sin(t * Math.PI), x = a.x + (b.x - a.x) * t + nx * s, y = a.y + (b.y - a.y) * t + ny * s; if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
    function arrow(c, a, b) { var n = Math.atan2(b.y - a.y, b.x - a.x), r = Math.min(9, Math.hypot(b.x - a.x, b.y - a.y) * 0.5); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.moveTo(b.x - Math.cos(n - 0.5) * r, b.y - Math.sin(n - 0.5) * r); c.lineTo(b.x, b.y); c.lineTo(b.x - Math.cos(n + 0.5) * r, b.y - Math.sin(n + 0.5) * r); c.stroke(); }
    var over = L.overlay;
    L.overlay = function (c) {
        if (run && A.doc) { c.save(); c.setLineDash([]); c.lineCap = 'round'; c.lineJoin = 'round'; A.doc.ents.forEach(function (e) { var x = run.byId[e.id]; if (!x || !A.visible(e)) return; var q = P.shown(e), w = L.map(q); paint[x.k](c, x, L.params(e), function (a, b) { return A.w2s(w(a, b)); }, e.s * A.doc.view.scale); c.globalAlpha = 1; }); c.restore(); }
        over.apply(this, arguments); if (!A.doc || !X.any()) return; c.save();
        if (A.settings.elecRead) A.doc.ents.forEach(function (e) { // parts without terminals. The others get theirs with the rest of the circuit
            if (!isExo(e) || M[e.kind].pins || !A.visible(e) || Math.max(M[e.kind].w, M[e.kind].h) * e.s * A.doc.view.scale < 22) return; var t = X.lines(e), b = L.corners(P.shown(e)).map(A.w2s); if (t) L.tag(c, (b[0].x + b[2].x) / 2, Math.max(b[0].y, b[1].y, b[2].y, b[3].y) + 6, t, Math.min(b[0].y, b[1].y, b[2].y, b[3].y));
        });
        if (A.settings.exoMap) { var gx = 12, gy = 68 + (P.active ? 24 : 0) + (A.settings.magMap && A.mag.any() ? 36 : 0) + (A.settings.nucMap ? 30 : 0), g = c.createLinearGradient(gx, 0, gx + 150, 0); RAMP.forEach(function (r, i) { g.addColorStop(i / 5, 'rgb(' + r + ')'); }); c.fillStyle = g; c.fillRect(gx, gy, 150, 7); c.fillStyle = 'rgb(167,100,255)'; c.fillRect(gx + 160, gy, 14, 7); c.font = '10px "Segoe UI", Roboto, sans-serif'; c.textBaseline = 'top'; c.fillStyle = '#c9d1db'; c.textAlign = 'left'; c.fillText('0.001', gx, gy + 10); c.fillText('below zero', gx + 160, gy + 10); c.textAlign = 'right'; c.fillText('10\u00b3\u2076 J/m\u00b3', gx + 150, gy + 10); }
        c.restore();
    };

    // ---------- settings ----------
    X.info = function (e, info, p, g, r) {
        var k = kindOf(e), x = run && run.byId[e.id], h = A.ui.h; info('Status', M[e.kind].tier === BRIEF && p.stable === 'on' ? THEORY : p.species === 'strangelet' ? THEORY : k === 'mass' ? (p.mass < 0 ? THEORY : REAL) : M[e.kind].tier);
        if (x && x.why) r.group('Attention', [h('div', { class: 'Elec_Why', text: x.why })]);
        if (k === 'penning') { var t = S.penning(p, p.field + zoneField(e.p), 1, chamber(e)); info('Circles at', si(t.wc / TAU, 'Hz')); info('Size of the circles', si(t.rL, 'm')); info('Ends need at least', si(t.need, 'V')); info('Can hold them', t.ok ? 'Yes' : t.why === 'field' ? 'No, more field' : t.why === 'ends' ? 'No, more volts' : 'No, too many'); }
        if (k === 'ioffe') { info('Holds atoms colder than', +(S.DEPTH * p.field).toPrecision(3) + ' K'); info('Part it can hold', Math.round(100 * S.held(p.field, p.temp)) + '%'); }
        if (k === 'penning' || k === 'ioffe') { info('Lasts in this vacuum', time(1 / S.lossRate(p.species, p.vac))); info('Energy if it all escapes', si(p.count * S.pairEnergy(p.species), 'J')); }
        if (k === 'loose') { info('Energy', energy(S.burn(p.grams / 1000))); info('Gives off', p.species === 'positron' ? '511 keV gamma rays' : 'pions and gamma rays'); }
        if (k === 'engine') { var W = S.burn(p.feed * 1e-15), c = S.ANTI[p.species].charged, m = W * (c * p.nozzle + (1 - c) * p.heat); info('Annihilation', si(W, 'W')); info('Power it can give', si(m, 'W')); info('Fuel lasts', p.feed > 0 ? time(p.fuel * 1000 / p.feed) : 'forever'); }
        if (k === 'hyper') { var y = S.HYPER[p.species]; if (y.q) info('Quarks', y.q.split('').join(' ')); if (y.s != null) info('Strangeness', String(y.s).replace('-', '\u2212')); if (y.m) info('Mass', +y.m.toFixed(1) + ' MeV/c\u00b2'); if (y.core) info('Holds its \u039b with', S.binding(p.species).toFixed(2) + ' MeV'); info('Lives', p.stable === 'on' ? 'forever (theory)' : big(y.tau, 's') + (y.guess ? ' (a guess)' : '')); if (p.stable !== 'on') { info('Turns into', y.to.join(' + ')); if (x) { info('Left', many(x.N)); info('Time gone by', big(x.age || 0, 's')); } } else { var b = S.block(coreR(e)); info('Weighs', big(b.m, 'kg')); info('Density', '10\u00b9\u2077 kg/m\u00b3'); info('Pull at 1 m', Math.round(b.g / 9.81) + ' times Earth\u2019s'); } }
        if (k === 'qgp') { var q = S.qgp(p.energy, S.IONS[p.ion][1]); info('Temperature', big(q.T, 'K')); info('Melts above', '1.7 \u00d7 10\u00b9\u00b2 K'); info('Energy density', +q.e.toPrecision(3) + ' GeV/fm\u00b3'); info('Plasma lasts', q.ok ? big(q.life, 's') : 'none is made'); }
        if (k === 'star') { var d = S.degenerate(p.kind, p.dens); info('Pressure', big(d.P, 'Pa')); info('Fastest particles', Math.round(d.v * 100) + '% of light speed'); info('Pressure grows as', 'density^' + d.slope.toFixed(2)); info('A teaspoon weighs', big(p.dens * 5e-6, 'kg')); }
        if (k === 'ring') { var f = S.beam(p.beam, p.energy, ringR(e), p.amps); info('Ring radius', +ringR(e).toPrecision(3) + ' m'); info('Lorentz factor \u03b3', big(f.gamma, '').trim()); info('Slower than light by', big(f.slow * S.C, 'm/s')); info('Momentum', si(f.p * 1e9, 'eV/c')); info('Field it needs', si(f.B, 'T')); info('Lost on each lap', si(f.perTurn, 'eV')); info('Light it gives off', si(f.watts, 'W')); info('Power it needs', si(p.watts + 2 * f.watts, 'W')); }
        if (k === 'casimir') { var z = S.casimir(p.gap * 1e-9); info('Pull on each plate', si(z.P * p.area * 1e-4, 'N')); info('Pressure', si(z.P, 'Pa')); info('Energy between them', big(z.u, 'J/m\u00b3')); }
        if (k === 'mass' && x && run.mom != null) { info('Speed', +Math.hypot(x.vx, x.vy).toPrecision(3) + ' m/s'); info('Momentum of all', big(run.mom, 'kg\u00b7m/s')); info('Motion energy of all', si(run.ke, 'J')); }
        if (x && x.part && !x.own && (k === 'penning' || k === 'ioffe' || k === 'ring')) info('Gets', si(x.part.vin || 0, 'V'));
    };
    X.worldRows = function (r) { if (X.any()) r.group('Exotic matter', [r.row('Slow motion', r.sel(LOOKS.map(function (c) { return [String(c[0]), c[1]]; }), String(X.clock()), function (v) { P.world().exoTime = +v; A.changed(); A.emit('sim'); }))]); };
    var toggle = function (key, on) { return function () { A.settings[key] = on ? A.settings[key] === false : !A.settings[key]; A.saveSettings(); A.emit('sim'); A.redraw(); }; };
    A.define('EXOPATHS', [], toggle('exoPaths', true), { instant: true, label: 'Exotic particle paths' });
    A.define('EXOMAP', [], toggle('exoMap'), { instant: true, label: 'Energy density map' });
    A.define('EXOCLOCK', [], function () {
        var b = document.querySelector('.Ribbon [data-cmd=EXOCLOCK]') || document.querySelector('[data-cmd=EXOCLOCK]'); if (!b) return;
        A.ui.menu(b, LOOKS.map(function (c) { return { label: c[1], checked: c[0] === X.clock(), fn: function () { P.world().exoTime = c[0]; A.emit('sim'); A.ui.renderProps(); } }; }));
    }, { instant: true, label: 'Slow motion for hypermatter' });
    A.on('sim', function () { [['EXOPATHS', A.settings.exoPaths !== false], ['EXOMAP', A.settings.exoMap], ['EXOCLOCK', A.doc && X.clock() !== 1e-10]].forEach(function (x) { document.querySelectorAll('[data-cmd=' + x[0] + ']').forEach(function (b) { b.classList.toggle('On', !!x[1]); }); }); });
    A.define('EXOPARTS', ['EXOTIC', 'ANTIMATTER', 'HYPERMATTER'], function () {
        L.gallery(L.shownButton('exoparts'), 'exoparts', 'Exotic matter', 'Pick a part, then tap where it goes. Status in Properties says what is real and what is theory. Geiger counters and shields are in Nuclear parts.', A.EXO_GROUPS.map(function (g) { return { name: g, items: Object.keys(M).filter(function (k) { return M[k].group === g; }).map(function (k) { return { cmd: 'ELECPLACE', arg: k, name: M[k].name, note: M[k].note, pic: A.elecSvg(k, 46) }; }) }; }));
    }, { instant: true, label: 'Exotic, hypermatter and antimatter parts' });
    A.define('EXOSETS', [], function () {
        L.gallery(L.shownButton('exosets'), 'exosets', 'Ready-made exotic models', 'Tap one, tap where it goes, then press Play.', [{ wide: true, items: Object.keys(L.SETS).filter(function (k) { return L.SETS[k].exo; }).map(function (k) { var s = L.SETS[k]; return { cmd: 'ELECSET', arg: k, name: s.name, note: s.note, pic: A.elecSvg(s.icon, 46) }; }) }]);
    }, { instant: true, label: 'Ready-made exotic models' });

    // ---------- ready-made models: drawn in real millimetres ----------
    var T = function (e, k) { return L.terminals(e)[k]; };
    Object.assign(L.SETS, {
        exotrap: { exo: true, clock: 1, name: 'Antimatter trap', note: 'Tap the switch: without power it hits the walls', icon: 'penning', build: function (s) {
            var t = s.part('penning', 0, 0), b = s.part('battery', -600, -400, { volts: 24, ah: 100 }), w = s.part('switch', -400, -200), fat = { area: 10 };
            s.wire([T(b, 0), [-677, -200], T(w, 0)], fat); s.wire([T(w, 1), [-60, -200], T(t, 0)], fat); s.wire([T(b, 1), [-523, -265], [60, -265], T(t, 1)], fat); s.part('geiger', 420, -60);
        } },
        exobottle: { exo: true, clock: 1, name: 'Cold and warm antihydrogen', note: 'The same bottle at 0.1 K and at 1 K', icon: 'ioffe', build: function (s) { s.part('ioffe', 0, 300, { temp: 0.1 }); s.part('ioffe', 0, -300, { temp: 1 }); s.text(-300, 480, 40, '0.1 K'); s.text(-300, -120, 40, '1 K'); } },
        exovac: { exo: true, clock: 86400, name: 'Why traps need a vacuum', note: 'A day each second: worse vacuum, shorter life', icon: 'penning', build: function (s) { [[1e-10, '10\u207b\u00b9\u2070 Pa'], [1e-12, '10\u207b\u00b9\u00b2 Pa'], [1e-16, '10\u207b\u00b9\u2076 Pa']].forEach(function (k, i) { s.part('penning', 0, 480 - i * 480, { vac: k[0] }); s.text(-250, 650 - i * 480, 40, k[1]); }); } },
        exoplant: { exo: true, clock: 1, name: 'Antimatter power plant', note: 'An annihilation engine lights three lamps', icon: 'exoengine', build: function (s) { A.nuc.lamps(s, s.part('exoengine', 0, 0, { feed: 8 }), 3, 120, 100); s.part('geiger', 1250, -350); } },
        exoblast: { exo: true, clock: 1, name: 'One microgram, loose', note: 'It touches air next to a stack of crates', icon: 'loose', build: function (s) { s.part('loose', 0, 40); for (var i = 0; i < 4; i++) for (var j = 0; j < 4 - i; j++) s.poly([[0, 0], [400, 0], [400, 400], [0, 400]].map(function (q) { return [q[0] + 1300 + j * 430 + i * 215, q[1] + i * 402]; }), { phys: { body: 'dynamic', density: 0.5, friction: 0.5, bounce: 0.1 } }); } },
        exohyper: { exo: true, name: 'Hypermatter decay', note: 'Five kinds with strange quarks, in slow motion', icon: 'hypercore', build: function (s) { [['lambda', '\u039b\u2070'], ['sigmap', '\u03a3\u207a'], ['xi0', '\u039e\u2070'], ['omega', '\u03a9\u207b'], ['h3l', '\u00b3H with \u039b']].forEach(function (k, i) { s.part('hypercore', i * 300, 0, { species: k[0] }); s.text(i * 300 - 45, 95, 26, k[1]); }); } },
        exoblock: { exo: true, name: 'Stable strange matter', note: 'Theory: a ball that outweighs a mountain pulls things in', icon: 'hypercore', build: function (s) { s.part('hypercore', 0, 1000, { species: 'strangelet', stable: 'on' }); [[-900, 0], [-450, 0], [450, 0], [900, 0]].forEach(function (q) { s.poly([[-80, 0], [80, 0], [80, 160], [-80, 160]].map(function (z) { return [z[0] + q[0], z[1] + q[1]]; }), { phys: { body: 'dynamic', density: 1, friction: 0.5, bounce: 0.1 } }); }); } },
        exoqgp: { exo: true, name: 'Melting protons', note: 'Lead atoms at LHC energy make quark-gluon plasma', icon: 'qgp', build: function (s) { s.part('qgp', 0, 0); } },
        exoring: { exo: true, name: 'Synchrotron light source', note: 'Fast electrons give off X-rays as they turn', icon: 'ring', build: function (s) {
            var r = s.part('ring', 0, 0), b = s.part('bench', -900, -3500, { volts: 120, amps: 20 }), p = s.rel(T(b, 0)), n = s.rel(T(b, 1)), fat = { area: 6 }; s.wire([T(b, 0), [p[0], -3850], [300, -3850], T(r, 0)], fat); s.wire([T(b, 1), [n[0], -3720], [-300, -3720], T(r, 1)], fat);
        } },
        exorun: { exo: true, name: 'Runaway pair', note: 'Theory: negative mass chases ordinary mass', icon: 'negmass', build: function (s) { s.part('negmass', 0, 0); s.part('posmass', 1000, 0); } },
        exocas: { exo: true, name: 'Casimir force', note: 'Half the gap, 16 times the pull', icon: 'casimir', build: function (s) { [200, 100, 50].forEach(function (g, i) { s.part('casimir', i * 260, 0, { gap: g }); s.text(i * 260 - 45, 85, 24, g + ' nm'); }); } }
    });
})(window.EdgeCAD, window.E);
