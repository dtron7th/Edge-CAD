/* Xuan CAD fuels, part 2: the Fuels section of the Physics tab, filling shapes with fuel (Volume), lighting it (Match) and running fire with Play.
   Any closed shape can hold fuel: e.fuel = { kind, V (m3), depth (mm into the drawing), lit (burns from the start) }. Solids and liquids settle to
   a level, gases fill the whole shape and are squeezed when there is more than fits. The physics is in fuel-solver.js.
   A fuel generator is an electrical part (elec-models.js), so placing and wiring it works like every other part.
   world.fuelTime = seconds of burning in each second of Play. What burns is only gone until Stop. */
(function (A, E) {
    'use strict';
    var S = window.FuelSolver, FU = S.FUELS, M = A.elecModels, L = A.elec, P = A.physics, X = A.fuel = {}, TAU = Math.PI * 2, LIT = false;
    var isTank = function (e) { return !!(e.fuel && FU[e.fuel.kind] && e.fuel.V > 0 && e.type !== 'elec'); }, canHold = function (e) { return e.type !== 'elec' && e.type !== 'hatch' && !e.human && !!E.loop(e); };
    var burns = function (k) { return FU[k].state !== 'nuclear'; }, depthOf = function (e) { return e.fuel && e.fuel.depth > 0 ? e.fuel.depth : set().depth; };
    X.any = function () { return A.doc.ents.some(function (e) { return A.visible(e) && (isTank(e) || e.kind === 'fuelgen'); }); };
    X.clock = function () { return +P.world().fuelTime || 1; };
    A.on('sim', function () { if (A.particleSim.active && A.particleSim.solo()) { A.particleSim.setBurn(X.clock()); A.particleSim.setHeatView(A.settings.fuelHeat); } });
    var CLOCKS = [[1, 'Real time'], [10, '10 times faster'], [60, 'A minute each second'], [600, '10 minutes each second']];
    var air = function () { var t = P.world().air; return t == null ? 20 : +t; };

    // ---------- the generator ----------
    var opts = Object.keys(FU).filter(function (k) { return FU[k].state === 'liquid' || FU[k].state === 'gas'; }).map(function (k) { return [k, FU[k].name]; }), CU = '#c87b3e', DARK = '#23282f', STEEL = '#7f8b99';
    var N = function (key, label, unit, min, more) { return Object.assign({ key: key, label: label, unit: unit, min: min }, more || {}); };
    M.fuelgen = { name: 'Fuel generator', group: 'Fuels', w: 800, h: 600, pins: [[-60, 300, '1'], [300, 300, '2']], fuel: true, note: 'Burns fuel from its tank to make power. The more you connect, the faster it drinks.',
        params: { fuel: 'gasoline', liters: 15, eff: 0.25, most: 5000, volts: 120, hz: 60, mode: 'ac', amps: 41 },
        fields: [N('fuel', 'Fuel', '', null, { opts: opts }), N('liters', 'Fuel in its tank', 'L', 0), N('eff', 'Efficiency', '0\u20131', 0.01, { max: 0.6, tip: 'Small gasoline sets about 0.2, big diesels 0.4' }), N('most', 'Most power', 'W', 1), N('volts', 'Voltage', 'V', 1)],
        art: [['r', -400, -270, 800, 40, DARK], ['r', -380, 130, 760, 40, DARK], ['r', -380, -230, 36, 370, DARK], ['r', 344, -230, 36, 370, DARK], ['r', -320, 0, 330, 125, '#d64545'], ['r', -200, 125, 80, 26, STEEL], ['r', -320, -230, 250, 220, STEEL], ['r', -300, -200, 210, 24, DARK], ['r', -300, -155, 210, 24, DARK], ['r', -300, -110, 210, 24, DARK], ['c', -130, -60, 38, LEADC()], ['r', -50, -220, 330, 200, CU], ['r', -30, -200, 290, 160, '#8f5426'], ['r', 40, 20, 270, 100, '#2f3a48'], ['c', 95, 70, 28, '#9fe0b8'], ['c', 180, 70, 16, '#e9eef5'], ['c', 240, 70, 16, '#e9eef5'], ['l', [-60, 170, -60, 300], '#e5484d'], ['l', [300, 170, 300, 300], '#3b82f6']] };
    function LEADC() { return '#c3cad3'; }
    M.fuelgen.a = M.fuelgen.pins[0]; M.fuelgen.b = M.fuelgen.pins[1];

    // ---------- shapes that hold fuel ----------
    var area = function (p) { return Math.abs(G.polyArea(p)); };
    function below(p, y) { // the part of an outline under a height
        var o = [], i, a, b, t; for (i = 0; i < p.length; i++) { a = p[i]; b = p[(i + 1) % p.length]; if (a.y <= y) o.push(a); if ((a.y <= y) !== (b.y <= y)) { t = (y - a.y) / (b.y - a.y); o.push({ x: a.x + (b.x - a.x) * t, y: y }); } } return o;
    }
    X.capacity = function (e) { return area(E.loop(e)) * depthOf(e) / 1e9; }; // m3
    function level(p, want) { // how high it stands: { y, pts, tops: the stretches of open surface }
        var lo = 1e18, hi = -1e18, all = area(p), i; p.forEach(function (q) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }); var top = hi;
        if (want < all * 0.9995) { for (i = 0; i < 26; i++) { var m = (lo + hi) / 2; if (area(below(p, m)) < want) lo = m; else hi = m; } top = (lo + hi) / 2; } var want0 = top;
        var min = Math.min.apply(null, p.map(function (q) { return q.y; })), max = Math.max.apply(null, p.map(function (q) { return q.y; })), xx = p.map(function (q) { return q.x; }), wide = Math.max.apply(null, xx) - Math.min.apply(null, xx);
        var cut = function (y) { var xs = [], t = [], i; for (i = 0; i < p.length; i++) { var a = p[i], b = p[(i + 1) % p.length]; if ((a.y <= y) !== (b.y <= y)) xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)); } xs.sort(function (a, b) { return a - b; }); for (i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1e-6) t.push([xs[i], xs[i + 1]]); return t; };
        var y = Math.min(top, max - 1e-6 * Math.max(1, max - min)), tops = cut(y), sum = tops.reduce(function (v, t) { return v + t[1] - t[0]; }, 0);
        if (top > max - 0.06 * (max - min) && sum < 0.4 * wide) { tops = cut(max - 0.06 * (max - min)); top = max - 0.06 * (max - min); } // a round tank filled to the top is open near its top, not only at its tip
        return { y: top, pts: want < all * 0.9995 ? below(p, want0) : p, tops: tops };
    }
    X.level = function (e, V) { // the fuel in a shape right now
        var q = P.shown(e), p = E.loop(q), d = depthOf(e), gas = FU[e.fuel.kind].state === 'gas', o = level(p, gas ? 1e18 : V * 1e9 / d); o.W = 0; o.tops.forEach(function (t) { o.W += t[1] - t[0]; }); o.area = o.W * d / 1e6; o.press = gas ? V / Math.max(1e-12, area(p) * d / 1e9) : 1; o.x = o.tops.length ? (o.tops[0][0] + o.tops[o.tops.length - 1][1]) / 2 : p[0].x; o.loop = p; return o;
    };

    // ---------- running ----------
    var run = null;
    X.start = function () {
        if (jet.on) X.pour(false); if (PS.active && PS.solo()) { if (!PS.flames()) commit(); PS.stop(); } if (A.doc.grains && !PS.active) { jet.held = { doc: A.doc, g: A.doc.grains }; begin(); }
        run = null; if (!X.any()) { arm(false); return; } var sim = L.sim(); run = { list: [], byId: {}, gens: {}, time: 0 };
        A.doc.ents.forEach(function (e) {
            if (!A.visible(e)) return; if (e.kind === 'fuelgen') { var p = L.params(e), part = sim && sim.parts.filter(function (q) { return q.e.id === e.id; })[0]; run.gens[e.id] = { e: e, part: part, V0: p.liters / 1000, V: p.liters / 1000, p: 0, burn: 0 }; return; }
            if (!isTank(e)) return; var x = { e: e, k: e.fuel.kind, V: e.fuel.V, V0: e.fuel.V, T: air(), at: 0, seed: e.id * 7.3 % 97, heat: 0, flux: 0 }; run.list.push(x); run.byId[e.id] = x; x.lv = X.level(e, x.V);
            if (e.fuel.lit && burns(x.k)) { x.lit = true; x.at = x.lv.x; x.front = x.lv.W; }
        });
    };
    X.stop = function () { run = null; arm(false); if (jet.held) { var q = jet.held; jet.held = null; if (PS.active && PS.solo()) PS.stop(); q.doc.grains = q.g; seen = { g: null }; } }; // Stop puts back what burned while it played
    X.running = function () { return run; };
    var nameOf = function (x) { return FU[x.k].name; };
    function light(x, at) { if (x.lit || x.V <= 0) return; x.lit = true; x.at = at == null ? x.lv.x : at; x.front = Math.min(60, x.lv.W); x.hold = 0; }
    function step(h) {
        var c = X.clock(), dt = h * c, W, i; run.time += h;
        run.list.forEach(function (x) { if (x.V > 0) x.lv = X.level(x.e, x.V); });
        run.list.forEach(function (x) {
            x.Q = x.H = x.rad = 0; if (!x.lit) return; var f = FU[x.k], lv = x.lv, near = 0, far = 0; lv.tops.forEach(function (t) { near = Math.max(near, Math.abs(t[0] - x.at), Math.abs(t[1] - x.at)); });
            x.front = Math.min(2 * near + 1, x.front + 2 * f.run * 1000 * Math.min(dt, 5)); far = x.front / 2; W = 0; x.hot = lv.tops.map(function (t) { return [Math.max(t[0], x.at - far), Math.min(t[1], x.at + far)]; }).filter(function (t) { return t[1] > t[0]; }); x.hot.forEach(function (t) { W += t[1] - t[0]; });
            var r = S.fire(x.k, Math.max(1e-6, W * depthOf(x.e) / 1e6)), k = f.state === 'gas' ? Math.max(0.3, Math.min(3, Math.pow(lv.press, 0.25))) : 1; x.grow = Math.min(1, (x.grow || 0) + h / 0.8);
            x.m = r.m * k; x.Q = r.Q * k * x.grow; x.H = r.H * Math.pow(k, 0.4) * x.grow; x.rad = r.rad * k * x.grow; var was = x.V; x.V = Math.max(0, x.V - x.m * dt / f.d); x.heat += (was - x.V) * f.d * f.e * 1e6 * 0.9;
            if (x.V <= x.V0 * 1e-4) { x.V = 0; x.lit = false; x.out = run.time; x.Q = x.H = x.rad = 0; A.toast(nameOf(x) + ' has burned up: ' + kwh(x.heat) + ' of heat'); }
        });
        run.list.forEach(function (x) { // fires warm what is around them, and light it once it is hot enough
            if (x.lit || x.V <= 0 || !burns(x.k)) return; var f = FU[x.k], q = 0, touch = false, p = { x: x.lv.x, y: x.lv.y };
            run.list.forEach(function (o) { if (!o.lit || !o.rad) return; var a = nearest(p, o), dx = Math.max(0, gap(x, o)) / 1000, dy = (p.y - a.y) / 1000; q += S.flux(o.rad, Math.pow(Math.hypot(dx + 0.05, (o.H * 0.4 - dy) * 0.6), 2) < 0.04 ? 0.2 : Math.hypot(dx + 0.05, (o.H * 0.4 - dy) * 0.6)); if (dx < 0.5 * o.H && dy > -1 && dy < o.H) touch = true; });
            q = Math.min(q, 90000); x.flux = q; if (q > 50 || x.T > air() + 0.5) x.T = S.warm(x.k, x.T, q, air(), dt);
            if (q > 200 && x.T >= (touch ? f.flash : f.auto)) { var s = run.list.filter(function (o) { return o.lit; }).sort(function (a, b) { return gap(x, a) - gap(x, b); })[0]; light(x, s && s.lv.x < x.lv.x ? x.lv.tops[0] && x.lv.tops[0][0] : x.lv.tops.length ? x.lv.tops[x.lv.tops.length - 1][1] : null); A.toast('The fire spread to the ' + low(nameOf(x)), 'warn'); }
        });
        if (PS.active) run.list.forEach(function (x) { if (x.lit) (x.hot || []).forEach(function (t) { PS.fireAt(t[0], t[1], x.lv.y, true); }); else if (x.V > 0 && burns(x.k) && x.lv.tops.length && PS.fireAt(x.lv.tops[0][0], x.lv.tops[x.lv.tops.length - 1][1], x.lv.y)) { x.T = Math.max(x.T, Math.min(FU[x.k].auto, x.T + 60 * h)); if (x.T >= FU[x.k].flash) { light(x); A.toast('The fire spread to the ' + low(nameOf(x)), 'warn'); } } });
        if (match.x) { var x = match.x, f = FU[x.k]; if (x.lit || x.V <= 0) match.x = null; else { x.hold = (x.hold || 0) + h; if (x.hold >= Math.max(0.25, f.light)) { light(x, match.at); A.toast(nameOf(x) + ' is burning'); match.x = null; } } }
        Object.keys(run.gens).forEach(function (id) { // a generator burns what its load asks for, plus a little to keep turning
            var g = run.gens[id], p = L.params(g.e), f = FU[p.fuel], r = g.part && L.sim() && L.sim().read(g.part), J = f.d * f.e * 1e6; if (!g.part || !r) return; g.p = g.V > 0 && !r.failed ? r.p : 0; var need = g.V > 0 ? (g.p + p.most * 0.06) / p.eff : 0; g.burn = need / J; g.V = Math.max(0, g.V - g.burn * dt); g.part.p.amps = g.V > 0 ? p.most / p.volts : 1e-6; if (!g.V && !g.dry) { g.dry = true; A.toast('The fuel generator ran out of fuel', 'warn'); }
        });
    }
    var low = function (s) { return /^(LNG|E1|Jet)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1); };
    function nearest(p, o) { return { x: Math.max(o.lv.x - o.lv.W / 2, Math.min(o.lv.x + o.lv.W / 2, p.x)), y: o.lv.y }; }
    function gap(a, b) { return Math.abs(a.lv.x - b.lv.x) - (a.lv.W + b.lv.W) / 2; } // open space between two surfaces, mm
    P.beforeStep.push(function (h) { if (run) step(h); });

    // ---------- the match ----------
    var match = { x: null, at: 0, miss: null };
    function arm(on) { if (LIT === on) return; LIT = on; match.x = null; if (!on && A.particleSim.active && A.particleSim.brushMode() === 'match') A.particleSim.setBrush('off'); A.emit('sim'); A.redraw(); }
    X.armed = function () { return LIT; };
    function tankAt(w, slack) { var hit = null, best = 1e18; run.list.forEach(function (x) { var p = x.lv.loop, b = area(p), s = slack || 0, on = G.pointInPoly(w, p) || (s && x.lv.tops.some(function (t) { return w.x > t[0] - s && w.x < t[1] + s && Math.abs(w.y - x.lv.y) < s; })); if (on && b < best) { best = b; hit = x; } }); return hit; }
    A.define('FUELMATCH', ['MATCH', 'IGNITE'], function () {
        if (LIT) { arm(false); return; }
        X.pour(false); var tanks = A.doc.ents.some(function (e) { return isTank(e) && A.visible(e); }), loose = !!A.doc.grains || (PS.active && Object.keys(totals()).length);
        if (!tanks && !loose) { A.toast('There is no fuel to light yet. Pour some with Volume', 'warn'); return; }
        var jointed = A.doc.ents.some(function (e) { return e.type === 'joint'; }); engineNote = ''; // pistons and wheels must run too, or steam from the fire pushes on nothing
        if (tanks || jointed) { if (!P.active) P.play(); else if (P.paused) P.pause(); if (!P.active && tanks) return; } if (loose) begin(); arm(true); if (loose) PS.setBrush('match');
        A.toast('Tap fuel to light it. Tap Match again to put the match away' + (engineNote ? '. ' + engineNote : ''), engineNote ? 'warn' : undefined);
    }, { instant: true, label: 'Match: light a fire' });
    var down = P.pointerDown;
    P.pointerDown = function (w) {
        if (run && LIT && !P.paused) {
            var x = tankAt(w, 24 / A.doc.view.scale); match.miss = { x: w.x, y: w.y, t: run.time };
            if (!x) A.toast('Nothing to light there. Tap a shape with fuel in it');
            else if (!burns(x.k)) A.toast(nameOf(x) + ' does not burn. Its energy comes from splitting atoms: use a reactor from Nuclear parts', 'warn');
            else if (x.V <= 0) A.toast('That fuel is all burned up'); else if (x.lit) A.toast('It is already burning');
            else { var t = x.lv.tops, a = t.length ? Math.max(t[0][0], Math.min(t[t.length - 1][1], w.x)) : x.lv.x; match.x = x; match.at = a; x.hold = 0; if (FU[x.k].light >= 3) A.toast(nameOf(x) + ' is slow to catch. Holding the flame on it\u2026'); }
            return true;
        }
        return down(w);
    };

    // ---------- words ----------
    var num = function (v, d) { return String(+(+v).toPrecision(d || 3)); };
    var kwh = X.kwh = function (J) { var k = J / 3.6e6; return k >= 1e6 ? num(k / 1e6) + ' GWh' : k >= 1000 ? num(k / 1000) + ' MWh' : k >= 0.1 ? num(k) + ' kWh' : num(k * 1000) + ' Wh'; };
    var kilos = function (m) { return A.units.imperial() ? (m >= 907 ? num(m / 907.185) + ' tons' : num(m / 0.45359237) + ' lb') : m >= 1000 ? num(m / 1000) + ' t' : m >= 1 ? num(m) + ' kg' : num(m * 1000) + ' g'; };
    var unitNow = function () { return set().unit; };
    var amount = X.amount = function (k, V, u) { u = u || (A.units.imperial() ? (FU[k].state === 'liquid' ? 'gal' : 'ft3') : FU[k].state === 'liquid' ? 'L' : 'm3'); if (u === 'm3' && V < 0.1) u = 'L'; return num(S.fromVolume(k, V, u)) + ' ' + ({ L: 'L', gal: 'gal', m3: 'm\u00b3', ft3: 'ft\u00b3', kg: 'kg', lb: 'lb' })[u]; };
    var degrees = function (t) { return A.units.imperial() ? Math.round(t * 1.8 + 32) + ' \u00b0F' : Math.round(t) + ' \u00b0C'; }, dist = function (m) { return A.units.imperial() ? num(m / 0.3048, 2) + ' ft' : num(m, 2) + ' m'; };
    var time = function (s) { return s < 100 ? Math.round(s) + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : s < 172800 ? num(s / 3600, 2) + ' h' : num(s / 86400, 2) + ' days'; };
    X.lines = function (e) {
        if (e.kind === 'fuelgen') { var g = run && run.gens[e.id], gp = L.params(e); return g ? [g.V > 0 ? 'Running' : 'Out of fuel', L.si(g.p, 'W'), amount(gp.fuel, g.V) + ' left'].concat(g.V > 0 && g.burn > 0 ? [time(g.V / g.burn) + ' to go'] : []) : null; }
        var x = run && run.byId[e.id], k = e.fuel.kind, f = FU[k]; if (!x) return [f.name, amount(k, e.fuel.V)];
        if (x.lit) return [f.name, amount(k, x.V) + ' left', L.si(x.Q, 'W'), dist(x.H) + ' flames'].concat(x.m > 0 ? [time(x.V * f.d / x.m) + ' to go'] : []);
        if (x.V <= 0) return ['Burned up', kwh(x.heat) + ' of heat']; if (match.x === x) return [f.name, 'Catching\u2026 ' + Math.min(99, Math.round(100 * (x.hold || 0) / Math.max(0.25, f.light))) + '%']; return [f.name, amount(k, x.V)].concat(x.T > air() + 3 ? ['warming up: ' + degrees(x.T)] : []);
    };
    var reading = L.reading; L.reading = function (e) { if (e.kind !== 'fuelgen') return reading(e); var t = reading(e); return t && /burned out/.test(t[0]) ? t : X.lines(e); };

    // ---------- pictures ----------
    var rnd = function (i) { var v = Math.sin(i * 127.1 + 9.3) * 43758.5453; return v - Math.floor(v); }, tiles = {};
    function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
    function lumps(c, k) { // a pattern of pieces for solids
        if (tiles[k]) return tiles[k]; var cv = document.createElement('canvas'), q, i, base = rgb(FU[k].color); cv.width = cv.height = 48; q = cv.getContext('2d'); q.fillStyle = 'rgb(' + base.map(function (v) { return Math.round(v * 0.62); }) + ')'; q.fillRect(0, 0, 48, 48);
        var wood = /hardwood|softwood/.test(k); for (i = 0; i < 26; i++) { var x = (i % 5) * 10 + rnd(i) * 6, y = Math.floor(i / 5) * 9.6 + rnd(i + 30) * 4, r = 4 + rnd(i + 60) * 2.6, s = 0.85 + rnd(i + 90) * 0.4; q.fillStyle = 'rgb(' + base.map(function (v) { return Math.min(255, Math.round(v * s)); }) + ')'; [-48, 0, 48].forEach(function (ox) { [-48, 0, 48].forEach(function (oy) { q.beginPath(); if (wood) q.rect(x + ox - 9, y + oy - 2.4, 18, 4.8); else q.arc(x + ox, y + oy, r, 0, TAU); q.fill(); }); }); }
        return (tiles[k] = c.createPattern(cv, 'repeat'));
    }
    function trace(c, p) { c.beginPath(); p.forEach(function (q, i) { q = A.w2s(q); if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); }); c.closePath(); }
    X.under = function (c) { // the fuel, under the outlines
        if (!A.doc) return; var any = false; A.doc.ents.forEach(function (e) {
            if (!isTank(e) || !A.visible(e)) return; any = true; var x = run && run.byId[e.id], V = x ? x.V : e.fuel.V; if (!(V > 0)) return; var lv = x && x.lv && P.active ? x.lv : X.level(e, V), f = FU[e.fuel.kind], col = rgb(f.color); c.save(); trace(c, lv.pts);
            if (f.state === 'gas') { c.fillStyle = 'rgba(' + col + ',' + Math.min(0.5, 0.13 + 0.07 * Math.log2(1 + lv.press)) + ')'; c.fill(); }
            else if (f.state === 'liquid') { c.fillStyle = 'rgba(' + col + ',0.72)'; c.fill(); }
            else { var pat = lumps(c, e.fuel.kind), o = A.w2s({ x: 0, y: 0 }); pat.setTransform(new DOMMatrix([1, 0, 0, 1, o.x % 48, o.y % 48])); c.fillStyle = pat; c.fill(); }
            if (f.state !== 'gas') { c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1.4; lv.tops.forEach(function (t) { var a = A.w2s({ x: t[0], y: lv.y }), b = A.w2s({ x: t[1], y: lv.y }); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); }); }
            if (x && x.lit && f.state === 'solid') { trace(c, lv.pts); c.clip(); (x.hot || []).forEach(function (t) { var a = A.w2s({ x: t[0], y: lv.y }), b = A.w2s({ x: t[1], y: lv.y }), d = Math.max(10, Math.min(90, (b.x - a.x) * 0.3)), g = c.createLinearGradient(0, a.y, 0, a.y + d); g.addColorStop(0, 'rgba(255,' + Math.round(120 + 40 * Math.sin(run.time * 5 + x.seed)) + ',30,0.95)'); g.addColorStop(1, 'rgba(200,30,0,0)'); c.fillStyle = g; c.fillRect(a.x, a.y, b.x - a.x, d); }); }
            c.restore();
        });
        if (any && A.settings.fuelHeat && run) heatMap(c);
    };
    var RINGS = [[1600, '70,150,255', 'safe to stand'], [5000, '250,204,21', 'burns skin in 15 s'], [12500, '249,115,22', 'lights wood'], [37500, '239,68,68', 'damages steel']];
    function heatMap(c) { run.list.forEach(function (x) { if (!x.lit || !x.rad) return; var o = A.w2s({ x: (x.hot && x.hot.length ? (x.hot[0][0] + x.hot[x.hot.length - 1][1]) / 2 : x.lv.x), y: x.lv.y + x.H * 400 }); RINGS.forEach(function (r) { var R = S.reach(x.rad, r[0]) * 1000 * A.doc.view.scale; if (R < 4) return; c.fillStyle = 'rgba(' + r[1] + ',0.13)'; c.strokeStyle = 'rgba(' + r[1] + ',0.7)'; c.lineWidth = 1.2; c.beginPath(); c.arc(o.x, o.y, R, 0, TAU); c.fill(); c.stroke(); }); }); }
    // colors from the outside of a flame to its core, and how solid it looks
    var LOOK = { orange: [['255,70,10', 0.5], ['255,150,30', 0.65], ['255,225,130', 0.75]], yellow: [['255,90,10', 0.5], ['255,175,40', 0.7], ['255,240,170', 0.8]], gas: [['60,120,255', 0.5], ['255,160,50', 0.5], ['255,225,140', 0.6]], blue: [['50,90,255', 0.4], ['80,150,255', 0.4], ['190,225,255', 0.35]], paleblue: [['60,110,255', 0.24], ['120,180,255', 0.24], ['210,235,255', 0.2]], ghost: [['120,150,255', 0.15], ['170,190,255', 0.14], ['255,215,235', 0.13]], ember: [['255,60,10', 0.45], ['255,120,30', 0.45], ['255,200,110', 0.45]] };
    function flames(c, x) {
        var f = FU[x.k], sc = A.doc.view.scale, H = x.H * 1000 * sc, t = run.time, y0 = A.w2s({ x: 0, y: x.lv.y }).y, look = LOOK[f.look] || LOOK.orange, sp = 1 / Math.max(0.5, Math.sqrt(x.H)); if (H < 2) H = 2;
        (x.hot || []).forEach(function (s, si) {
            var a = A.w2s({ x: s[0], y: 0 }).x, w = (s[1] - s[0]) * sc, n = Math.max(2, Math.min(24, Math.round(w / Math.max(9, H * 0.075)))), i, j;
            if (f.soot > 0.02) { // smoke
                var m = Math.round(6 + 12 * f.soot); for (i = 0; i < m; i++) { var u = (t * 0.22 * sp + i / m) % 1, r = Math.max(4, (w * 0.22 + H * 0.1) * (0.5 + 1.9 * u)), gx = a + w * (0.25 + 0.5 * rnd(i + x.seed)) + Math.sin(t * 0.7 + i * 2) * H * 0.07 + u * H * 0.16, gy = y0 - H * (0.62 + 1.25 * u), al = f.soot * 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.05)) * x.grow; if (al <= 0.005) continue; var g = c.createRadialGradient(gx, gy, 0, gx, gy, r), k = Math.round(150 - 62 * f.soot); g.addColorStop(0, 'rgba(' + k + ',' + k + ',' + (k + 3) + ',' + al + ')'); g.addColorStop(1, 'rgba(' + k + ',' + k + ',' + (k + 3) + ',0)'); c.fillStyle = g; c.beginPath(); c.arc(gx, gy, r, 0, TAU); c.fill(); }
            }
            c.globalCompositeOperation = 'lighter'; var gl = c.createRadialGradient(a + w / 2, y0 - H * 0.3, 0, a + w / 2, y0 - H * 0.3, Math.max(w, H) * 0.8); gl.addColorStop(0, 'rgba(' + look[1][0] + ',' + look[1][1] * 0.3 + ')'); gl.addColorStop(1, 'rgba(' + look[1][0] + ',0)'); c.fillStyle = gl; c.beginPath(); c.arc(a + w / 2, y0 - H * 0.3, Math.max(w, H) * 0.8, 0, TAU); c.fill(); c.globalCompositeOperation = 'source-over';
            for (j = 0; j < 3; j++) for (i = 0; i < n; i++) { // tongues, wide and tall ones first
                var q = i + 0.5, id = i * 3.7 + x.seed + si * 11, mid = 1 - Math.pow(Math.abs(q / n - 0.5) * 2, 2) * 0.55, fl = 0.72 + 0.16 * Math.sin(t * 9 * sp + id * 5) + 0.12 * Math.sin(t * 15.7 * sp + id * 9), hh = H * mid * fl * [1, 0.72, 0.42][j], ww = Math.max(3, w / n * [1.25, 0.85, 0.5][j]), cx = a + w * q / n, sway = (Math.sin(t * 5 * sp + id * 2) * 0.1 + (0.5 - q / n) * 0.35) * Math.min(hh, w * 1.2);
                var g2 = c.createLinearGradient(0, y0, 0, y0 - hh), col = look[j][0]; g2.addColorStop(0, 'rgba(' + (j < 2 && f.look !== 'ember' ? look[Math.min(2, j + 1)][0] : col) + ',' + look[j][1] + ')'); g2.addColorStop(0.55, 'rgba(' + col + ',' + look[j][1] * 0.9 + ')'); g2.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = g2;
                c.beginPath(); c.moveTo(cx - ww / 2, y0); c.bezierCurveTo(cx - ww * 0.75, y0 - hh * 0.4, cx + sway - ww * 0.12, y0 - hh * 0.6, cx + sway, y0 - hh); c.bezierCurveTo(cx + sway + ww * 0.12, y0 - hh * 0.6, cx + ww * 0.75, y0 - hh * 0.4, cx + ww / 2, y0); c.closePath(); c.fill();
            }
            if (f.state === 'solid') for (i = 0; i < 10; i++) { var v = (t * 0.5 * sp + rnd(i + 5)) % 1; c.fillStyle = 'rgba(255,190,90,' + (1 - v) + ')'; c.beginPath(); c.arc(a + w * rnd(i + 17) + Math.sin(t * 3 + i) * 8, y0 - v * H * 1.3, 1.3, 0, TAU); c.fill(); } // sparks
        });
    }
    function stick(c, x, y, lit) { // the match itself: its head at x, y
        c.save(); c.translate(x, y); c.rotate(0.6); c.lineCap = 'round'; c.strokeStyle = '#e8cf9d'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 4); c.lineTo(0, 44); c.stroke(); c.fillStyle = '#c0392b'; c.beginPath(); c.arc(0, 2, 4.2, 0, TAU); c.fill(); c.restore();
        if (!lit) return; var t = performance.now() / 1000, h = 20 + 3 * Math.sin(t * 17); [['255,120,20', 1, 0.75], ['255,220,110', 0.6, 0.95]].forEach(function (k) { c.fillStyle = 'rgba(' + k[0] + ',' + k[2] + ')'; c.beginPath(); c.moveTo(x - 6 * k[1], y); c.bezierCurveTo(x - 8 * k[1], y - h * 0.5 * k[1], x, y - h * 0.7 * k[1], x + Math.sin(t * 9) * 2, y - h * k[1]); c.bezierCurveTo(x, y - h * 0.7 * k[1], x + 8 * k[1], y - h * 0.5 * k[1], x + 6 * k[1], y); c.arc(x, y, 6 * k[1], 0, Math.PI); c.fill(); });
    }
    var over = L.overlay;
    L.overlay = function (c) {
        if (!A.doc) return; if (run) { c.save(); c.setLineDash([]); run.list.filter(function (x) { return x.lit && x.V > 0; }).sort(function (a, b) { return b.H - a.H; }).forEach(function (x) { flames(c, x); c.globalAlpha = 1; }); c.restore(); }
        over.apply(this, arguments); var loose = !!A.doc.grains || (PS.active && PS.solo()); if (!X.any() && !loose) return; c.save(); if (!P.active) L.clearTags(); if (loose && A.settings.fuelRead !== false) pourLabels(c); pourCursor(c); if (PS.match) { var ms = A.w2s(PS.match); stick(c, ms.x, ms.y - 4, false); } else if (LIT && !run && A.mouse.inside && !A.mouse.touch) { var mm = A.w2s(A.mouse.w); stick(c, mm.x, mm.y, true); }
        if (A.settings.fuelRead !== false) A.doc.ents.forEach(function (e) { if (!isTank(e) || !A.visible(e)) return; var b = E.bbox(P.shown(e)), p = A.w2s({ x: (b.x1 + b.x2) / 2, y: b.y1 }); if (Math.max(b.x2 - b.x1, b.y2 - b.y1) * A.doc.view.scale < 24) return; L.tag(c, p.x, p.y + 6, X.lines(e), null); });
        if (run && A.settings.fuelHeat && run.list.some(function (x) { return x.lit; })) { var gy = 92; c.font = '11px "Segoe UI", Roboto, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; RINGS.forEach(function (r, i) { c.fillStyle = 'rgb(' + r[1] + ')'; c.fillRect(12, gy + i * 16 - 4, 14, 8); c.fillStyle = '#d5dce5'; c.fillText(r[0] / 1000 + ' kW/m\u00b2, ' + r[2], 32, gy + i * 16); }); }
        if (run && LIT) { if (match.x) { var s = A.w2s({ x: match.at, y: match.x.lv.y }); stick(c, s.x, s.y - 2, true); } else if (A.mouse.inside && !A.mouse.touch) { var m = A.w2s(A.mouse.w); stick(c, m.x, m.y, true); } else if (match.miss && run.time - match.miss.t < 0.9) { var q = A.w2s(match.miss); stick(c, q.x, q.y, true); } }
        c.restore();
    };

    // ---------- Volume: how much fuel goes in ----------
    function set() { var im = A.units && A.units.imperial(); var o = Object.assign({ kind: 'gasoline', n: im ? 5 : 20, unit: im ? 'gal' : 'L', depth: im ? 609.6 : 500 }, A.settings.fuelSet || {}); if (!FU[o.kind]) o.kind = 'gasoline'; if (!S.UNITS[o.unit]) o.unit = 'L'; return o; }
    var keep = function (o) { A.settings.fuelSet = Object.assign(set(), o); A.saveSettings(); };
    var wantV = function () { var s = set(); return S.toVolume(s.kind, s.n, s.unit); };
    function pour(e, k, V, full) { // adds to what is there. A different fuel takes the place of the old one
        var s = set(), old = isTank(e) ? e.fuel : null, same = old && old.kind === k, o = { kind: k, V: same ? old.V : 0, depth: old ? old.depth : s.depth }; if (old && old.lit && burns(k)) o.lit = true; e.fuel = o; var cap = X.capacity(e), gas = FU[k].state === 'gas'; if (full) o.V = cap; else { o.V += V; if (!gas && o.V > cap) { A.toast('That shape is full: it holds ' + amount(k, cap, unitNow()), 'warn'); o.V = cap; } }
        if (old && !same) A.toast(FU[k].name + ' took the place of the ' + low(FU[old.kind].name)); return e;
    }
    function shapeAt(w) { var hit = null, best = 1e18; A.doc.ents.forEach(function (e) { if (!A.pickable(e) || !canHold(e) || (A.human && e.layer === A.human.LAYER)) return; var p = E.loop(e), a = area(p); if (a < best && G.pointInPoly(w, p)) { best = a; hit = e; } }); return hit; }
    A.define('FUELFILL', [], async function () {
        for (;;) { var s = set(), p = await A.getPoint('Tap inside a closed shape to add ' + num(s.n) + ' ' + s.unit + ' of ' + low(FU[s.kind].name) + ' (Enter to finish)'); if (!p) break; var e = shapeAt(A.mouse.w) || shapeAt(p); if (!e) { A.toast('Tap inside a closed shape, like a rectangle or a circle', 'warn'); continue; } A.snapshot(); pour(e, s.kind, wantV()); A.changed(); }
    }, { label: 'Fill shapes with fuel' });
    A.define('FUELBLOCK', [], async function () { // a new box, just big enough
        var s = set(), V = wantV(), d = s.depth, a = V * 1e9 / d, side = Math.sqrt(a), mk = function (q) { return A.make({ type: 'pline', closed: true, pts: [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(function (k) { return { x: q.x + k[0] * side / 2, y: q.y + k[1] * side }; }) }); };
        if (!(V > 0)) return; var v = A.viewTarget(), now = side * v.scale, scr = Math.min(A.cw || 800, A.ch || 600); if (now < 24 || now > scr * 0.9) { var k = side / (now < 24 ? 90 : scr * 0.6) / 2; A.zoomTo({ x1: v.cx - k * A.cw * 0.9, y1: v.cy - k * A.ch * 0.9, x2: v.cx + k * A.cw * 0.9, y2: v.cy + k * A.ch * 0.9 }); }
        var p = await A.getPoint('Specify where the ' + low(FU[s.kind].name) + ' goes', { preview: function (c) { return [mk(c)]; } }); if (!p) return; A.snapshot(); var e = A.add(mk(p)); e.fuel = { kind: s.kind, V: V, depth: d }; A.changed(); setTimeout(function () { if (!A.cmd && A.byId(e.id)) A.setSel([e]); }, 0);
    }, { label: 'Place a block of fuel' });
    X.panel = function (b) {
        var h = A.ui.h, UI = A.ui, sel = A.selected().filter(canHold); UI.closePopups(); if (b) b.classList.add('Open'); var s = set(), one = sel.length === 1 ? sel[0] : null; if (one && isTank(one)) { keep({ kind: one.fuel.kind, depth: one.fuel.depth }); s = set(); }
        var info = h('div', { class: 'Fuel_Facts' }), kind = h('select', {}, S.GROUPS.map(function (g, i) { return h('optgroup', { label: g }, Object.keys(FU).filter(function (k) { return FU[k].group === i; }).map(function (k) { return h('option', { value: k, text: FU[k].name, selected: k === s.kind }); })); }));
        var n = h('input', { type: 'text', inputmode: 'decimal', value: num(s.n, 6) }), unit = h('select', {}, Object.keys(S.UNITS).map(function (u) { return h('option', { value: u, text: S.UNITS[u][0], selected: u === s.unit }); })), deep = h('input', { type: 'text', value: A.units.format(s.depth) });
        var row = function (l, c) { return h('div', { class: 'Prop_Row' }, [h('label', { text: l, title: l }), c]); }, btn = function (t, fn, cls) { return h('button', { class: 'Fuel_Btn' + (cls || ''), text: t, onclick: fn }); };
        var fact = function (l, v) { info.appendChild(h('div', {}, [h('span', { text: l }), h('b', { text: v })])); };
        function show() { s = set(); var V = wantV(), f = FU[s.kind], q = S.facts(s.kind, V); info.innerHTML = ''; fact('Weight', kilos(q.m)); fact('Energy', kwh(q.J)); if (f.co2) fact('CO\u2082 when burned', kilos(q.co2)); if (one) { var cap = area(E.loop(one)) * s.depth / 1e9, has = isTank(one) && one.fuel.kind === s.kind ? one.fuel.V : 0; fact('In the shape now', isTank(one) ? amount(one.fuel.kind, one.fuel.V, one.fuel.kind === s.kind ? s.unit : null) : 'empty'); fact(f.state === 'gas' ? 'Holds, without pressure' : 'Holds when full', amount(s.kind, cap, s.unit)); if (range) { range.value = Math.min(100, has / cap * 100); pct.textContent = Math.round(has / cap * 100) + '%'; } } }
        var range = one ? h('input', { type: 'range', min: 0, max: 100, step: 1 }) : null, pct = h('output', {}), snapped = false;
        if (range) { range.addEventListener('pointerdown', function () { snapped = false; }); range.addEventListener('input', function () { if (!snapped) { A.snapshot(); snapped = true; } var v = +range.value; one.fuel = { kind: s.kind, V: 0, depth: s.depth, lit: one.fuel && one.fuel.lit && burns(s.kind) || undefined }; one.fuel.V = X.capacity(one) * v / 100; if (!v) delete one.fuel; A.redraw(); show(); }); range.addEventListener('change', function () { snapped = false; A.changed(); A.ui.renderProps(); }); }
        kind.addEventListener('change', function () { keep({ kind: kind.value }); show(); }); unit.addEventListener('change', function () { var V = wantV(); keep({ unit: unit.value, n: +S.fromVolume(s.kind, V, unit.value).toPrecision(4) }); n.value = num(set().n, 6); show(); });
        n.addEventListener('input', function () { var v = parseFloat(n.value); if (v > 0) { keep({ n: v }); show(); } }); deep.addEventListener('change', function () { var v = A.units.parse(deep.value); if (v > 0) { keep({ depth: v }); if (one && isTank(one)) { A.snapshot(); one.fuel.depth = v; if (FU[one.fuel.kind].state !== 'gas') one.fuel.V = Math.min(one.fuel.V, X.capacity(one)); A.changed(); } } deep.value = A.units.format(set().depth); show(); });
        var put = function (full) { return function () { A.snapshot(); sel.forEach(function (e) { pour(e, set().kind, wantV(), full); }); A.changed(); A.ui.renderProps(); show(); }; }, stop = function () { if (P.active) P.stop(); };
        var many = sel.length > 1 ? sel.length + ' shapes' : 'this shape', acts = sel.length ? [btn('Add to ' + many, put(false), ' Main'), btn('Fill it up', put(true)), btn('Empty', function () { A.snapshot(); sel.forEach(function (e) { delete e.fuel; }); A.changed(); A.ui.renderProps(); show(); })] : [btn('Fill a shape', function () { UI.closePopups(); A.run('FUELFILL'); }, ' Main'), btn('New block of fuel', function () { UI.closePopups(); A.run('FUELBLOCK'); })]; stop();
        var m = h('div', { class: 'Menu Human_Menu Fuel_Menu', 'data-for': 'fuelvol' }, [h('h3', { text: 'Fuel volume' }), row('Fuel', kind), row('Amount', h('div', { class: 'Fuel_Two' }, [n, unit])), row('Depth', deep), one ? row('Fill level', h('div', { class: 'Elec_Slide' }, [range, pct])) : null, info, h('div', { class: 'Fuel_Acts' }, acts), h('p', { text: sel.length ? 'Tap Add again to put in more.' : 'Fill a shape: tap inside any closed shape. Each tap adds this much.' })].filter(Boolean)); show();
        UI.place(m, b || { left: innerWidth / 2 - 160, right: innerWidth / 2 + 160, top: 60, bottom: 60 });
    };
    A.define('FUELVOLUME', ['VOLUME', 'POUR'], function () { X.pour(!X.pouring()); }, { instant: true, label: 'Volume: pour fuel into the drawing' });

    // ---------- Volume: press and hold, and fuel pours out of that spot (like Powder Game) ----------
    // The grains move in the particle simulation (particles.js). What lies still belongs to the drawing: doc.grains, saved and undone with it.
    var PS = A.particleSim, OTHER = [['water', 'Water'], ['sand', 'Sand']], hexed = {};
    Object.keys(FU).forEach(function (k) {
        var f = FU[k], gas = f.state === 'gas', clean = /blue|ghost/.test(f.look);
        PS.define('fu_' + k, { name: f.name, c: f.color, ph: gas ? 3 : f.state === 'liquid' ? 2 : 1, rho: f.d, cp: gas ? 2000 : f.state === 'liquid' ? 2100 : f.state === 'nuclear' ? 130 : 1400, k: 0.03, alpha: gas ? 0.4 : f.state === 'liquid' ? 0.88 : 1, visc: k === 'oil6' ? 0.12 : 0, fu: k,
            ign: f.burn ? f.auto + 273 : 0, flash: f.flash + 273, light: f.light, run: f.run || 0, air: f.d * f.e / 3 / 1.204 /* cells of air that one cell of fuel needs */, power: f.burn * 3 * f.e * 1e6 / f.d / 1400 /* K m/s: how fast a lit grain heats itself up */, rate: f.burn * (f.state === 'solid' ? 3 : 1), flame: f.look === 'ember' ? 1150 : 1350, tongue: f.look === 'ember' ? 0.14 : f.look === 'ghost' ? 0.25 : 0.5, fire: clean || f.look === 'gas' ? 'cleanfire' : 'fire', flameC: f.look === 'blue' ? '#4f8dff' : f.look === 'paleblue' ? '#5b78c8' : f.look === 'ghost' ? '#6f7bb8' : f.look === 'gas' ? '#7f9dff' : null });
    });
    var keyOf = function (k) { return FU[k] ? 'fu_' + k : k; }, bare = function (k) { return k.replace(/^fu_/, ''); }, label = function (k) { k = bare(k); return FU[k] ? FU[k].name : (PS.species(k) || {}).name || k; };
    var ser = A.serialize; A.serialize = function (d) { var o = ser(d), g = (d || A.doc).grains; if (g) o.grains = g; return o; };
    var lin = A.loadInto; A.loadInto = function (d, data) { lin(d, data); d.grains = data && data.grains && data.grains.r ? data.grains : null; };
    var walls = function (e) { return A.visible(e) && !/^(point|joint|text|dim|hatch|elec)$/.test(e.type); };
    X.bounds = function (res) { // where grains can be: the view, down to the ground, and wherever fuel already lies
        var v = A.doc.view, hw = A.cw / 2 / v.scale, hh = A.ch / 2 / v.scale, g = A.doc.grains, b = { x1: v.cx - hw, x2: v.cx + hw, y1: v.cy - hh, y2: v.cy + hh * 1.15 }, lowest = Infinity;
        if (P.world().ground) { if (P.active && P.groundY != null) lowest = P.groundY; else A.doc.ents.forEach(function (e) { if (walls(e)) lowest = Math.min(lowest, E.bbox(e).y1); }); }
        var cs = g ? g.cs : Math.max(b.x2 - b.x1, b.y2 - b.y1) / res; if (isFinite(lowest) && lowest < b.y2 && lowest > b.y1 - hh * 2) b.y1 = lowest - cs;
        if (g) { var most = 200000; if ((b.x2 - b.x1) * (b.y2 - b.y1) / cs / cs > most) { var k = Math.sqrt(most * cs * cs / ((b.x2 - b.x1) * (b.y2 - b.y1))), cx = Math.max(b.x1, Math.min(b.x2, g.x + g.w * cs / 2)), w = (b.x2 - b.x1) * k / 2; b.x1 = cx - w; b.x2 = cx + w; b.y2 = b.y1 + (b.y2 - b.y1) * k; }
            b.x1 = Math.min(b.x1, g.x - 6 * cs); b.x2 = Math.max(b.x2, g.x + (g.w + 6) * cs); b.y1 = Math.min(b.y1, g.y - g.h * cs); b.y2 = Math.max(b.y2, g.y + 20 * cs);
            b.x1 = g.x - Math.ceil((g.x - b.x1) / cs) * cs; b.y2 = g.y + Math.ceil((b.y2 - g.y) / cs) * cs; } // the same grid as before, so nothing shifts
        else b.x1 = Math.floor(b.x1 / cs) * cs;
        b.cs = cs; return b;
    };
    var seen = { g: null }; // the resting grains as a picture
    function grid() { var g = A.doc.grains; if (!g) return null; if (seen.g === g) return seen; seen = { g: g, c: PS.decode(g), pic: null }; return seen; }
    X.drawGrains = function (c) {
        var s = grid(); if (!s) return; var g = s.g; if (!s.pic) { var cv = s.pic = document.createElement('canvas'); cv.width = g.w; cv.height = g.h; var x = cv.getContext('2d'), im = x.createImageData(g.w, g.h), k = g.k.map(function (n) { return PS.species(n); }); for (var i = 0; i < s.c.length; i++) { var q = s.c[i] && k[s.c[i] - 1]; if (!q) continue; var j = 0.9 + rnd(i) * 0.2; im.data[i * 4] = Math.min(255, q.col[0] * j); im.data[i * 4 + 1] = Math.min(255, q.col[1] * j); im.data[i * 4 + 2] = Math.min(255, q.col[2] * j); im.data[i * 4 + 3] = 255 * (q.alpha || 1); } x.putImageData(im, 0, 0); }
        var p = A.w2s({ x: g.x, y: g.y }), z = g.cs * A.doc.view.scale; c.save(); c.imageSmoothingEnabled = false; c.drawImage(s.pic, p.x, p.y, g.w * z, g.h * z); c.restore();
    };
    X.grainsIn = function (loop) { var s = grid(); if (!s) return false; var g = s.g, i, n = s.c.length, st = Math.max(1, Math.floor(n / 4000)); for (i = 0; i < n; i += st) if (s.c[i] && G.pointInPoly({ x: g.x + (i % g.w + 0.5) * g.cs, y: g.y - (Math.floor(i / g.w) + 0.5) * g.cs }, loop)) return true; return false; };
    function totals() { // m3 of each kind, and where it lies (drawing units)
        var o = {}, g, c, w, h, k, i, x0, y0, cs, d = (A.doc.grains && A.doc.grains.d) || set().depth; if (PS.active) { var q = PS._dbg(), r = PS.grid(); c = q.ty; w = r.W; h = r.H; cs = r.cs; x0 = r.B.x1; y0 = r.B.y2; k = function (v) { return v > 1 && q.SPA[v].ph < 4 && !q.SPA[v].s.life ? q.KEYS[v] : null; }; }
        else { g = grid(); if (!g) return o; c = g.c; g = g.g; w = g.w; h = g.h; cs = g.cs; x0 = g.x; y0 = g.y; k = function (v) { return v ? g.k[v - 1] : null; }; }
        for (i = 0; i < w * h; i++) { if (!c[i]) continue; var n = k(c[i]); if (!n) continue; var t = o[n] || (o[n] = { n: 0, x: 0, low: 0 }); t.n++; t.x += i % w; t.low = Math.max(t.low, (i / w) | 0); }
        Object.keys(o).forEach(function (n) { var t = o[n]; t.V = t.n * cs * cs * d / 1e9; t.x = x0 + (t.x / t.n + 0.5) * cs; t.y = y0 - (t.low + 1) * cs; }); return o;
    }
    X.totals = totals;
    var jet = { on: false, erase: false, bar: null, at: 0, tot: {}, fire: 0, put: 0, held: null };
    X.pouring = function () { return jet.on; };
    function commit() { if (!PS.active) return; var g = PS.encode((A.doc.grains && A.doc.grains.d) || set().depth); if (JSON.stringify(g) === JSON.stringify(A.doc.grains || null)) return; A.doc.grains = g; seen = { g: null }; PS.hush = true; A.changed(); PS.hush = false; }
    function begin() { if (P.world().fuelTime == null) { P.world().fuelTime = 60; A.emit('sim'); } if (!PS.active) PS.start(true); PS.setBurn(X.clock()); PS.setHeatView(A.settings.fuelHeat); return PS.active; }
    function brushNow() { var s = set(); PS.pourKey = keyOf(s.pour || s.kind); var g = PS.grid(); PS.pourSize = Math.max(1, (s.size || 14) / A.doc.view.scale / (g.cs || 1)); if (PS.brushMode() !== (jet.erase ? 'unfuel' : 'fuel')) PS.setBrush(jet.erase ? 'unfuel' : 'fuel'); }
    // While it plays (an engine, a boiler, a fire) fuel goes into what is running, like a shovel of coal: nothing restarts. Stop takes it out again.
    var busy = function () { return PS.active && (P.active || !PS.solo() || PS.flames() > 0); };
    X.feeding = function () { return jet.on && jet.feed; };
    X.pour = function (on) {
        if (on === jet.on) return;
        if (on && busy()) { arm(false); if (PS.paused) PS.pause(); if (P.active && P.paused) P.pause(); jet.on = jet.feed = true; jet.erase = false; document.body.classList.add('Fuel_Feed'); brushNow(); showBar(); A.toast('Press and hold in the furnace to add fuel. It keeps running'); A.emit('sim'); A.redraw(); return; }
        jet.feed = false; document.body.classList.remove('Fuel_Feed');
        if (on && P.active) P.stop(); if (on) { arm(false); if (PS.active && !PS.solo()) PS.stop(); if (!begin()) return; jet.on = true; jet.erase = false; brushNow(); showBar(); }
        else { jet.on = false; if (PS.active) PS.setBrush('off'); if (jet.bar) { jet.bar.remove(); jet.bar = null; } }
        A.emit('sim'); A.redraw();
    };
    PS.onDown = function (mode, w) {
        if (mode === 'match') return strike(w); if (mode !== 'fuel' && mode !== 'unfuel') return true;
        if (jet.feed) { if (!PS.covers(w)) { A.toast('That is outside the part that is running. Stop first to pour there', 'warn'); return false; } brushNow(); jet.stroke = true; jet.put = 0; return true; } // no undo step: the drawing itself does not change
        if (!PS.covers(w)) { commit(); PS.rebuild(); PS.setBurn(X.clock()); } A.snapshot(); brushNow(); jet.put = performance.now(); jet.stroke = true; return true;
    };
    PS.onChoke = function (p) { jet.shut = p ? { x: p.x, y: p.y, at: PS.airNear(p, 6) } : null; A.toast('The fire went out: it used up the air, and no fresh air gets in. Leave an opening to the outside, like a chimney.', 'warn'); };
    var engineNote = '';
    // Too little room for a full turn: offer to move the piston, rod and wheel together, away from the end of the cylinder
    var asked = {};
    function makeRoom(fix) {
        var ids = {}, first = fix.body, moves = {}, J = A.doc.ents.filter(function (e) { return e.type === 'joint'; }), more = true, bodyOf = function (id) { var e = id != null && A.byId(id); return e ? P.bodyOf(e) : null; };
        var take = function (b) { A.doc.ents.forEach(function (e) { if (P.bodyOf(e) === b) ids[e.id] = 1; }); }, have = [first]; take(first);
        while (more) { more = false; J.forEach(function (j) { var a = bodyOf(j.a), b = bodyOf(j.b), A1 = have.indexOf(a) >= 0, B1 = have.indexOf(b) >= 0; if (A1 || B1) moves[j.id] = 1; if (A1 !== B1) { var o = A1 ? b : a; if (o && o.isDynamic()) { have.push(o); take(o); more = true; } } }); }
        var lit = LIT, up = A.units.imperial() ? 25.4 : 10, round = function (v) { return Math.sign(v) * Math.ceil(Math.abs(v) / up) * up; }, m = G.mat.translate(round(fix.dx), round(fix.dy)); if (PS.active) PS.stop(); if (P.active) P.stop();
        A.snapshot(); A.doc.ents.forEach(function (e) { if (ids[e.id] || moves[e.id]) E.transform(e, m); }); A.changed();
        A.toast('Moved. Now the wheel can go all the way round' + (lit ? '. Light the fire again' : '')); setTimeout(function () { A.run(lit ? 'FUELMATCH' : 'PARTSIM'); }, 60);
    }
    PS.onEngine = function (more, fix) {
        if (fix && !asked[A.doc.uid]) { asked[A.doc.uid] = true; setTimeout(function () {
            A.ui.choiceDialog('This engine can\u2019t make a full turn', 'The piston hits the end of the cylinder before the wheel gets round, so it can only rock back and forth. I can move the piston, rod and wheel ' + E.len(Math.max(Math.abs(fix.dx), Math.abs(fix.dy)), 0) + (A.units.feet() ? '' : ' ' + A.units.unit()) + ' away from that end. Undo puts them back.', [{ label: 'Run it like this', value: false }, { label: 'Make room and restart', value: true, primary: true }]).then(function (yes) { if (yes) makeRoom(fix); });
        }, 0); return; } if (more != null) { var u1 = A.units.imperial() ? 25.4 : 10; more = Math.ceil(more / u1) * u1; } engineNote = more == null ? 'The rod is too short for this wheel to go all the way round. Make it longer, or put its pin closer to the middle of the wheel.' : 'The wheel can\u2019t go all the way round: the piston hits the end of the cylinder. Make the cylinder ' + E.len(more, 0) + (A.units.feet() ? '' : ' ' + A.units.unit()) + ' longer there, or put the rod\u2019s pin closer to the middle of the wheel.'; A.toast(engineNote, 'warn'); };
    PS.onPinch = function () { if (!jet.stroke) return; jet.stroke = false; if (jet.feed) return; if (performance.now() - jet.put < 350 && !PS.flames()) { A.doc.undo.pop(); PS.reloadGrains(); } else if (!PS.flames()) commit(); }; // a second finger so soon means zoom, not pour
    PS.onUp = function () { if (jet.stroke) { jet.stroke = false; if (jet.feed) return; jet.fire = PS.flames(); if (!jet.fire) commit(); } };
    PS.onTick = function () { // twice a second: the amounts, and when all is quiet the drawing keeps what is there
        if (!PS.active) return; var t = performance.now(), slow = t - jet.at > 400; if (!slow) return; jet.at = t; if (jet.shut && !PS.paused) jet.shut.at = PS.airNear(jet.shut, 6); if (!PS.solo()) { if (jet.feed) { jet.tot = totals(); report(); } return; } jet.tot = totals(); jet.fire = PS.flames(); if (jet.fire) jet.burnt = true; report();
        if (!P.active && PS.resting() && !jet.done) { jet.done = true; commit(); if (!jet.on && !LIT) { PS.stop(); } } else if (!PS.resting()) jet.done = false;
    };
    A.on('grains', function () { seen = { g: null }; if (PS.active) PS.reloadGrains(); }); A.on('doc', function () { if (jet.on) X.pour(false); if (PS.active && PS.solo()) PS.stop(); seen = { g: null }; jet.tot = {}; });
    A.on('psim', function () { if (!PS.active) jet.shut = null; if (!PS.active && jet.on) X.pour(false); if (!PS.active && LIT && !run) arm(false); });
    function report() { if (!jet.bar) return; var s = set(), k = keyOf(s.pour || s.kind), t = jet.tot[k], b = jet.bar.querySelector('.Pour_Sum'); b.textContent = t ? (FU[bare(k)] ? amount(bare(k), t.V) : (A.units.imperial() ? num(t.V / 0.003785411784) + ' gal' : num(t.V * 1000) + ' L')) + ' in the drawing' : 'Press and hold to pour'; }
    function showBar() {
        var h = A.ui.h, s = set(), kind = h('select', { title: 'What pours out' }, S.GROUPS.map(function (g, i) { return h('optgroup', { label: g }, Object.keys(FU).filter(function (k) { return FU[k].group === i; }).map(function (k) { return h('option', { value: k, text: FU[k].name, selected: k === (s.pour || s.kind) }); })); }).concat([h('optgroup', { label: 'Other' }, OTHER.map(function (o) { return h('option', { value: o[0], text: o[1], selected: o[0] === s.pour }); }))]).concat(PS.lib().length ? [h('optgroup', { label: 'Particles in this drawing' }, PS.lib().map(function (p) { return h('option', { value: p.emitters[0].sp, text: p.name, selected: p.emitters[0].sp === s.pour }); }))] : []));
        kind.addEventListener('change', function () { keep(FU[kind.value] ? { kind: kind.value, pour: null } : { pour: kind.value }); jet.erase = false; er.classList.remove('On'); brushNow(); report(); });
        var size = h('input', { type: 'range', min: 4, max: 60, step: 1, value: s.size || 14, title: 'Brush size' }); size.addEventListener('input', function () { keep({ size: +size.value }); brushNow(); PS.wake(); A.redraw(); });
        var er = h('button', { class: 'P_Tog', text: 'Erase', title: 'Press and hold to take fuel away' }); er.addEventListener('click', function () { jet.erase = !jet.erase; er.classList.toggle('On', jet.erase); brushNow(); });
        var clear = h('button', { class: 'P_Tog', text: 'Clear', title: 'Take out all the poured fuel' }); clear.addEventListener('click', function () { if (!A.doc.grains && !Object.keys(totals()).length) return; A.snapshot(); A.doc.grains = null; seen = { g: null }; PS.rebuild(); jet.tot = {}; report(); A.changed(); });
        var exact = h('button', { class: 'P_Tog', text: 'Exact amount\u2026', title: 'Fill a closed shape with a set amount' }); exact.addEventListener('click', function () { X.pour(false); X.panel(L.shownButton('fuelvol')); });
        var done = h('button', { class: 'P_Tog Pour_Done', text: 'Done' }); done.addEventListener('click', function () { X.pour(false); });
        jet.bar = h('div', { class: 'Sim_Bar Pour_Bar' }, [kind, h('span', { class: 'Pour_Dot' }), size, er].concat(jet.feed ? [] : [clear, exact], [h('span', { class: 'Pour_Sum' }), done])); document.querySelector('#viewport').appendChild(jet.bar); jet.tot = totals(); report();
    }
    function strike(w) { // the match on poured fuel
        if (run && tankAt(w, 24 / A.doc.view.scale)) return false; var hit = PS.covers(w) ? PS.wet(w, Math.max(3, Math.round(16 / A.doc.view.scale / PS.grid().cs))) : null;
        if (!hit) { if (run) return false; A.toast('Nothing to light there. Tap some fuel'); return true; }
        var f = FU[bare(hit.key)]; if (!hit.yes) { A.toast(f.name + ' does not burn. Its energy comes from splitting atoms: use a reactor from Nuclear parts', 'warn'); return true; }
        if (!P.active && !PS.flames()) { commit(); A.snapshot(); } PS.match = { x: hit.x, y: hit.y, t: 0, need: Math.max(0.3, f.light) }; PS.wake();
        var air = PS.airNear(hit, 6); jet.shut = air && air.ox < (f.state === 'solid' ? 0.42 : 0.72) ? { x: hit.x, y: hit.y, at: air } : null;
        if (jet.shut) A.toast('It can\u2019t catch: this space is closed and its air is used up. Open a way to the outside, like a chimney, then light it again.', 'warn'); else if (f.light >= 3) A.toast(f.name + ' is slow to catch. Holding the flame on it\u2026'); return true;
    }
    function pourLabels(c) { var no = PS.active && jet.shut && jet.shut.at; if (no && no.ox < 0.72) { var np = A.w2s(no); L.tag(c, np.x, np.y - 10, ['No air left', 'closed space'], '#ff9f0a'); }
        var t = PS.active ? jet.tot : totals(); Object.keys(t).forEach(function (k) { var q = t[k], n = bare(k); if (q.n < 25) return; var p = A.w2s(q), w = [label(k), FU[n] ? amount(n, q.V) : A.units.imperial() ? num(q.V / 0.003785411784) + ' gal' : num(q.V * 1000) + ' L']; if (jet.fire && FU[n] && burns(n)) w[1] += ' left'; L.tag(c, p.x, p.y + 6, w, null); }); }
    function pourCursor(c) { if (!jet.on || !A.mouse.inside) return; var m = A.w2s(A.mouse.w), s = set(), k = keyOf(s.pour || s.kind), q = PS.species(k); c.setLineDash([]); c.lineWidth = 1.5; c.strokeStyle = jet.erase ? '#ff6b6b' : 'rgba(255,255,255,0.85)'; c.beginPath(); c.arc(m.x, m.y, Math.max(3, s.size || 14), 0, TAU); c.stroke(); if (!jet.erase && q) { c.fillStyle = 'rgba(' + q.col + ',0.35)'; c.fill(); } }

    // ---------- the list, settings and buttons ----------
    var pic = function (k) { var f = FU[k], c = f.color, hi = 'rgba(255,255,255,0.45)'; return '<svg width="34" height="40" viewBox="0 0 34 40">' + (f.state === 'liquid' ? '<path d="M17 3C23 13 29 18 29 26a12 12 0 0 1-24 0C5 18 11 13 17 3z" fill="' + c + '" stroke="' + hi + '"/>' : f.state === 'gas' ? '<rect x="8" y="9" width="18" height="29" rx="8" fill="' + c + '" stroke="' + hi + '"/><path d="M13 9V4h8v5" fill="none" stroke="' + hi + '" stroke-width="2"/>' : f.state === 'nuclear' ? '<rect x="11" y="4" width="12" height="32" rx="3" fill="' + c + '" stroke="' + hi + '"/><path d="M11 12h12M11 20h12M11 28h12" stroke="rgba(0,0,0,0.4)"/>' : '<path d="M4 34l5-13 8-4 8 5 5 12z" fill="' + c + '" stroke="' + hi + '"/><path d="M9 21l7 5 9-4M16 26l-2 8" fill="none" stroke="' + hi + '"/>') + '</svg>'; };
    A.define('FUELPICK', [], function (k) { if (FU[k]) keep({ kind: k, pour: null }); setTimeout(function () { X.pour(false); X.pour(true); }, 0); }, { instant: true });
    var per = function (f) { return f.e >= 1e6 ? num(f.e / 1e6) + ' TJ/kg' : f.e >= 1000 ? num(f.e / 1000) + ' GJ/kg' : num(f.e) + ' MJ/kg'; };
    A.define('FUELPARTS', ['FUEL', 'FUELS'], function () {
        L.gallery(L.shownButton('fuelparts'), 'fuelparts', 'Fuels', 'Pick a fuel, then press and hold in the drawing to pour it. MJ/kg is the energy in each kilogram.', S.GROUPS.map(function (g, i) { return { name: g, items: Object.keys(FU).filter(function (k) { return FU[k].group === i; }).map(function (k) { return { cmd: 'FUELPICK', arg: k, name: FU[k].name, note: per(FU[k]) + ', ' + num(FU[k].d) + ' kg/m\u00b3', pic: pic(k) }; }) }; }).concat([{ name: 'Uses fuel', items: [{ cmd: 'ELECPLACE', arg: 'fuelgen', name: M.fuelgen.name, note: M.fuelgen.note, pic: A.elecSvg('fuelgen', 46) }] }]));
    }, { instant: true, label: 'Fuels' });
    A.define('FUELSETS', [], function () { L.gallery(L.shownButton('fuelsets'), 'fuelsets', 'Ready-made fires', 'Tap one, tap where it goes, then press Play or Match.', [{ wide: true, items: Object.keys(L.SETS).filter(function (k) { return L.SETS[k].fuel; }).map(function (k) { var s = L.SETS[k]; return { cmd: 'ELECSET', arg: k, name: s.name, note: s.note, pic: s.icon === 'fuelgen' ? A.elecSvg('fuelgen', 46) : pic(s.icon) }; }) }]); }, { instant: true, label: 'Ready-made fires' });
    var toggle = function (key, on) { return function () { A.settings[key] = on ? A.settings[key] === false : !A.settings[key]; A.saveSettings(); A.emit('sim'); A.redraw(); }; };
    A.define('FUELHEAT', [], toggle('fuelHeat'), { instant: true, label: 'Heat around a fire' }); A.define('FUELREAD', [], toggle('fuelRead', true), { instant: true, label: 'Fuel labels' });
    A.define('FUELCLOCK', [], function () { var b = document.querySelector('.Ribbon [data-cmd=FUELCLOCK]') || document.querySelector('[data-cmd=FUELCLOCK]'); if (!b) return; A.ui.menu(b, CLOCKS.map(function (c) { return { label: c[1], checked: c[0] === X.clock(), fn: function () { P.world().fuelTime = c[0]; A.emit('sim'); A.ui.renderProps(); } }; })); }, { instant: true, label: 'Burn speed' });
    A.on('sim', function () { [['FUELVOLUME', jet.on], ['FUELMATCH', LIT], ['FUELHEAT', A.settings.fuelHeat], ['FUELREAD', A.settings.fuelRead !== false], ['FUELCLOCK', A.doc && X.clock() !== 1]].forEach(function (x) { document.querySelectorAll('[data-cmd=' + x[0] + ']').forEach(function (b) { b.classList.toggle('On', !!x[1]); }); }); });
    X.setUp = function (s) { if (s.clock) { P.world().fuelTime = s.clock; A.emit('sim'); } };
    X.shapeRows = function (e, r) {
        if (!canHold(e)) return; var h = A.ui.h, f = isTank(e) && FU[e.fuel.kind], g = [], list = [['', 'None']].concat(Object.keys(FU).map(function (k) { return [k, FU[k].name]; }));
        g.push(r.row('Fuel', r.sel(list, f ? e.fuel.kind : '', function (k) { A.snapshot(); if (!k) delete e.fuel; else if (isTank(e)) { e.fuel.kind = k; if (!burns(k)) delete e.fuel.lit; if (FU[k].state !== 'gas') e.fuel.V = Math.min(e.fuel.V, X.capacity(e)); } else { e.fuel = { kind: k, V: 0, depth: set().depth }; e.fuel.V = X.capacity(e); } A.changed(); })));
        if (f) {
            var u = A.units.imperial() ? 'gal' : 'L', q = S.facts(e.fuel.kind, e.fuel.V), info = function (l, v) { g.push(r.row(l, r.ro(v))); };
            g.push(r.row('Volume (' + u + ')', r.num(e, function () { return S.fromVolume(e.fuel.kind, e.fuel.V, u); }, function (v) { if (v > 0) { e.fuel.V = S.toVolume(e.fuel.kind, v, u); if (f.state !== 'gas') e.fuel.V = Math.min(e.fuel.V, X.capacity(e)); } }))); g.push(r.row('Depth', r.len(e, function () { return depthOf(e); }, function (d) { if (d > 0) { e.fuel.depth = d; if (f.state !== 'gas') e.fuel.V = Math.min(e.fuel.V, X.capacity(e)); } })));
            if (burns(e.fuel.kind)) g.push(r.row('Burning at the start', r.sel([['', 'No'], ['1', 'Yes']], e.fuel.lit ? '1' : '', function (v) { A.snapshot(); if (v) e.fuel.lit = true; else delete e.fuel.lit; A.changed(); })));
            info(f.state === 'gas' ? 'Pressure' : 'Full', f.state === 'gas' ? num(e.fuel.V / X.capacity(e)) + ' atm' : Math.round(100 * e.fuel.V / X.capacity(e)) + '%'); info('Weight', kilos(q.m)); info('Energy', kwh(q.J)); info('Energy per kg', per(f) + (f.est && /e/.test(f.est) ? ' (typical)' : '')); info('Density', num(f.d) + ' kg/m\u00b3' + (f.est ? ' (typical)' : '')); 
            if (burns(e.fuel.kind)) { info('A flame lights it at', f.flash < -150 ? 'any temperature' : degrees(f.flash)); info('Lights by itself at', degrees(f.auto)); if (f.co2) info('CO\u2082 when burned', kilos(q.co2)); }
        }
        r.group('Fuel', g);
    };
    X.info = function (e, info, p) { var f = FU[p.fuel]; info('Energy in its tank', kwh(p.liters / 1000 * f.d * f.e * 1e6)); info('Lasts at full power', p.liters > 0 ? time(p.liters / 1000 * f.d * f.e * 1e6 / (p.most * 1.06 / p.eff)) : 'empty'); };
    X.worldRows = function (r) { if (X.any() || A.doc.grains) r.group('Fuels', [r.row('Burn speed', r.sel(CLOCKS.map(function (c) { return [String(c[0]), c[1]]; }), String(X.clock()), function (v) { P.world().fuelTime = +v; A.changed(); A.emit('sim'); }))]); };

    // ---------- ready-made models, in real millimetres ----------
    var fixed = { body: 'static' }, box = function (s, x, y, w, h, k, full, more) { var e = s.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { phys: fixed }); e.fuel = Object.assign({ kind: k, V: w * h * 400 / 1e9 * full, depth: 400 }, more || {}); return e; };
    Object.assign(L.SETS, {
        firewood: { fuel: true, clock: 10, name: 'Wood fire', note: 'A pile of hardwood to light with Match', icon: 'hardwood', build: function (s) { box(s, 0, 0, 900, 260, 'hardwood', 1); } },
        firerace: { fuel: true, clock: 10, name: 'Five fuels side by side', note: 'The same volume of each: which burns hottest?', icon: 'gasoline', build: function (s) { ['gasoline', 'diesel', 'ethanol', 'hardwood', 'bitcoal'].forEach(function (k, i) { box(s, i * 2600, 0, 700, 200, k, 0.7, { lit: true }); }); } },
        firespread: { fuel: true, clock: 10, name: 'Fire that spreads', note: 'Light the gasoline and watch its neighbors heat up', icon: 'diesel', build: function (s) { box(s, 0, 0, 1200, 400, 'gasoline', 0.8); box(s, 1800, 0, 800, 300, 'softwood', 1); box(s, 3100, 0, 800, 400, 'gasoline', 0.8); box(s, 5000, 0, 800, 300, 'bitcoal', 1); } },
        firegas: { fuel: true, clock: 1, name: 'Gas flames', note: 'Methane, propane, acetylene and nearly invisible hydrogen', icon: 'propane', build: function (s) { ['methane', 'propane', 'acetylene', 'hydrogen'].forEach(function (k, i) { box(s, i * 1700, 0, 220, 700, k, 60, { lit: true }); }); } },
        firegen: { fuel: true, clock: 60, name: 'Generator and lamps', note: 'Gasoline into light', icon: 'fuelgen', build: function (s) { A.nuc.lamps(s, s.part('fuelgen', 0, 300), 3, 120, 100); } }
    });
})(window.EdgeCAD, window.E);
