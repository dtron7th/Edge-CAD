/* Xuan CAD electricity, part 1: the circuit solver. No drawing and no screen here, only physics in SI units.
   Every step builds the Modified Nodal Analysis matrix [G][x] = [z]: x holds the node voltages and the currents through
   sources and coils. Time is stepped with Backward Euler, which stays stable for stiff circuits.
   A part sits between node a (its + side) and node b. v = Va - Vb, i flows through the part from a to b,
   so v * i is the power it uses (negative for a source). */
(function (root) {
    'use strict';
    var S = root.ElecSolver = {}, TAU = Math.PI * 2;
    // rho at 20 C (ohm m), its change per kelvin, melting point (K), density (kg/m3), heat capacity (J/kg K)
    S.MATERIALS = {
        copper: { name: 'Copper', rho: 1.68e-8, alpha: 0.00393, melt: 1358, dens: 8960, cp: 385, color: '#d98a4b' },
        aluminum: { name: 'Aluminum', rho: 2.65e-8, alpha: 0.00429, melt: 933, dens: 2700, cp: 897, color: '#b9c3cf' },
        gold: { name: 'Gold', rho: 2.44e-8, alpha: 0.0034, melt: 1337, dens: 19300, cp: 129, color: '#f0c040' },
        tungsten: { name: 'Tungsten', rho: 5.6e-8, alpha: 0.0045, melt: 3695, dens: 19300, cp: 134, color: '#8f98a6' },
        carbon: { name: 'Carbon (graphite)', rho: 3.5e-5, alpha: -0.0005, melt: 3900, dens: 2200, cp: 710, color: '#6d737d' },
        plastic: { name: 'Plastic / FR4 (insulator)', rho: 1e12, alpha: 0, melt: 520, dens: 1850, cp: 1150, color: '#5fae7a' }
    };
    S.T0 = 293.15; S.AIR_BREAKDOWN = 3e6; // V/m
    var OPEN = 1e-12, HOT = 2800, ARC_G = 2;

    S.wireR = function (mat, len, area, T) { var m = S.MATERIALS[mat] || S.MATERIALS.copper; return m.rho * Math.max(0.05, 1 + m.alpha * ((T || S.T0) - S.T0)) * len / area; };
    S.genK = function (p) { return p.turns * p.field * p.coil; }; // N B A
    S.solarI = function (p, area, sun) { return Math.max(0, sun * area * p.eff * Math.max(0, Math.cos(p.tilt * Math.PI / 180)) / p.vmp); };

    /* Parts with more terminals. Each gives its legs (a, b: nodes; set: what the leg looks like now; check: true while it still has to
       change its mind) and, after a solved step, the volts and amps to show and the heat. q.n holds the nodes of its terminals. */
    var tools = {
        g: function (m, g, c) { m.t = 'g'; m.g = Math.max(1e-12, g); m.c = c || 0; },
        v: function (m, e, r) { m.t = 'v'; m.e = e; m.r = r; },
        row: function (m, v, i, e) { m.t = 'r'; m.v = v; m.i = i; m.e = e; },
        diode: function (a, b, amps, vf, vz) { // vz: lets current back through above this reverse voltage
            var l = { a: a, b: b, guess: 0 }, n = vf * 0.03, nz = vz ? Math.max(0.01, vz * 0.006) : 0;
            l.set = function (m) {
                var v = l.guess, top = vf + 6 * n, x = Math.max(-60, Math.min(6, (v - vf) / n)), i = amps * Math.exp(x), g = i / n, at = v > top ? top : v;
                if (vz) { var y = Math.max(-60, Math.min(6, (-v - vz) / nz)), j = amps * Math.exp(y); i -= j; g += j / nz; if (-v > vz + 6 * nz) at = -vz - 6 * nz; }
                g = Math.max(1e-9, g); tools.g(m, g, i - g * at);
            };
            l.check = function (v) {
                var was = l.guess, e = Math.abs(v - was) > 1e-4 + 1e-4 * Math.abs(v), up = vf - n * 0.8, dn = vz ? -vz + nz * 0.8 : -Infinity;
                if (v > up && v > was) { var f = Math.max(was, up); l.guess = f + n * Math.log(1 + (v - f) / n); } else if (v < dn && v < was) { var d = Math.min(was, dn); l.guess = d - nz * Math.log(1 + (d - v) / nz); } else l.guess = v;
                return e;
            };
            return l;
        }
    };
    S.LEGS = {
        diode: function (q, t) {
            var l; var mk = function () { return t.diode(q.a, q.b, q.p.amps, q.p.vf, q.p.type === 'zener' ? q.p.vz : 0); }; l = mk();
            return { legs: [l], init: function (s, rated) { rated(Math.max(q.p.vf, q.p.type === 'zener' ? q.p.vz : 0) * q.p.amps * 1.4, 440, 1); }, tune: function () { var o = mk(); l.set = o.set; l.check = function (v) { o.guess = l.guess; var r = o.check(v); l.guess = o.guess; return r; }; var set = o.set; l.set = function (m) { o.guess = l.guess; set(m); }; },
                after: function (dt, I, V) { var v = V(q.a) - V(q.b), i = I(l); return { v: v, i: i, heat: v * i }; }, why: function (si, of) { return si(q.s.ik, 'A') + ' went through' + of(si(q.p.amps, 'A')); } };
        },
        rectifier: function (q, t) { // AC1, AC2, +, -
            var n = q.n, d = [[n[0], n[2]], [n[1], n[2]], [n[3], n[0]], [n[3], n[1]]].map(function (k) { return t.diode(k[0], k[1], q.p.amps, q.p.vf / 2); });
            return { legs: d, init: function (s, rated) { rated(q.p.vf * q.p.amps * 1.4, 440, 2); },
                after: function (dt, I, V) { var h = 0; d.forEach(function (l) { h += (V(l.a) - V(l.b)) * I(l); }); return { v: V(n[2]) - V(n[3]), i: -(I(d[0]) + I(d[1])), heat: h }; }, why: function (si, of) { return si(Math.sqrt(q.s.ii), 'A') + ' went through' + of(si(q.p.amps, 'A')); } };
        },
        transformer: function (q, t) { // P+, P-, S+, S-: two coils on one core. Only a changing flux gives volts, so DC does not get across
            var n = q.n, l1 = { a: n[0], b: n[1] }, l2 = { a: n[2], b: n[3] }, k = {}, st = { f: 0, i1: 0, i2: 0, soft: 1 };
            var size = function () { var p = q.p, va = Math.max(0.1, p.va); k.area = 2e-3 * Math.sqrt(va / 100); k.P = 4e-7 * Math.PI * p.mu * k.area / 0.3; k.r = 6e-6 * 100 / va; };
            size(); st.i = [0, 0];
            var row = function (l, own, N, Nother, self, other) { l.set = function (m, dt) {
                var P = k.P * st.soft, lk = 1e-8 * N * N / dt; t.row(m, [[l.a, 1], [l.b, -1]], [[l, -(k.r * N * N + lk + N * N * P / dt)], [other, -(N * Nother * P / dt)]], -(lk * st.i[own] + N * st.f / dt)); }; };
            var wind = function () { row(l1, 0, q.p.np, q.p.ns, l1, l2); row(l2, 1, q.p.ns, q.p.np, l2, l1); }; wind();
            return { legs: [l1, l2], init: function (s, rated) { rated(q.p.va, 393, 5); st.f = 0; st.i = [0, 0]; st.soft = 1; }, tune: function () { size(); wind(); },
                after: function (dt, I, V) {
                    var p = q.p, i1 = I(l1), i2 = I(l2), F = p.np * i1 + p.ns * i2, B; st.f = k.P * st.soft * F; st.i = [i1, i2];
                    B = Math.abs(k.P * F / k.area); st.soft = B < 1.6 ? 1 : (1.6 + 0.4 * Math.tanh((B - 1.6) / 0.4)) / B; // past about 1.6 T the core is full
                    st.v1 = V(n[0]) - V(n[1]); var e = 1 - Math.exp(-dt / 0.12); st.vv = (st.vv || 0) + (st.v1 * st.v1 - (st.vv || 0)) * e; st.ii = (st.ii || 0) + (i1 * i1 - (st.ii || 0)) * e;
                    q.va = Math.sqrt(st.vv * st.ii); q.vin = Math.sqrt(st.vv); var loss = i1 * i1 * k.r * p.np * p.np + i2 * i2 * k.r * p.ns * p.ns;
                    return { v: V(n[2]) - V(n[3]), i: i2, heat: Math.max(loss, q.va * q.va / p.va * 0.8) };
                }, why: function (si, of) { return si(q.va, 'VA') + (st.soft < 0.95 ? ', its core is full (DC or too many volts)' : '') + of(si(q.p.va, 'VA')); } };
        },
        regulator: function (q, t) { // IN, GND, OUT: the same current goes in and out, the volts in between become heat
            var a = q.n[0], g = q.n[1], c = q.n[2], l = { a: a, b: c, mode: 'reg' }, p = function () { return q.p; }, look;
            l.set = function (m) { var k = l.mode; if (k === 'reg') t.row(m, [[c, 1], [g, -1]], [[l, 0.01]], p().volts); else if (k === 'drop') t.v(m, p().drop, 0.02); else if (k === 'lim') t.g(m, 1e-9, p().amps); else t.g(m, 1e-9, 0); };
            l.check = function (v, i, it) {
                var o = look(c) - look(g), set = p().volts, k = l.mode, was = k; if (it > 16) return false;
                if (l.shut) k = 'off'; else if (k === 'reg') k = i < -1e-8 ? 'off' : v < p().drop - 1e-6 ? 'drop' : i > p().amps * 1.0001 ? 'lim' : k; else if (k === 'drop') k = o > set + 1e-6 ? 'reg' : i < -1e-8 ? 'off' : i > p().amps * 1.0001 ? 'lim' : k;
                else if (k === 'lim') k = o > set ? 'reg' : v < p().drop ? 'drop' : k; else if (v > p().drop + 1e-6 && o < set - 1e-6) k = 'reg';
                l.mode = k; return k !== was;
            };
            return { legs: [l], ties: [[a, g]], see: function (V) { look = V; }, init: function (s, rated) { rated(q.p.watts * 1.05, 423, 3); s.C *= 1; s.max = Infinity; l.shut = false; l.mode = 'reg'; },
                after: function (dt, I, V) {
                    var i = I(l), hot = q.s.T, ev = null; if (!l.shut && hot > 423) { l.shut = true; q.shut = true; ev = 'got too hot and shut itself off: ' + Math.round((V(a) - V(c)) * i * 10) / 10 + 'W of heat (it can shed ' + q.p.watts + 'W). It turns back on when it cools'; } else if (l.shut && hot < 373) l.shut = q.shut = false;
                    return { v: V(c) - V(g), i: -i, heat: Math.max(0, (V(a) - V(c)) * i), event: ev };
                } };
        },
        converter: function (q, t) { // IN, GND, OUT: takes just the power it gives, plus a little loss
            var a = q.n[0], g = q.n[1], c = q.n[2]; return supply(q, t, [a, g], [c, g], { e: function () { return q.p.volts; }, amps: function () { return q.p.watts / Math.max(0.01, q.p.volts); }, low: function () { return Math.max(0.8, q.p.volts * 0.1); }, r: 0.005, eff: function () { return q.p.eff; }, smooth: 0.004, loss: 0.12 });
        },
        inverter: function (q, t) { // DC+, DC-, L, N
            return supply(q, t, [q.n[0], q.n[1]], [q.n[2], q.n[3]], { ac: true, e: function (time) { return Math.SQRT2 * q.p.volts * Math.sin(TAU * q.p.hz * time); }, amps: function () { return Math.SQRT2 * 1.6 * q.p.watts / q.p.volts; }, low: function () { return 9; }, r: 0.05, eff: function () { return 0.92; }, smooth: 0.03, loss: 0.1 });
        },
        bench: function (q, t) { // holds its volts until the current limit, then holds the current
            var l = { a: q.a, b: q.b, cc: 0 }, time = 0, cap = 1, e = function () { return q.p.mode === 'ac' ? Math.SQRT2 * q.p.volts * Math.sin(TAU * q.p.hz * time) : q.p.volts; }, lim = function () { return q.p.amps * (q.p.mode === 'ac' ? Math.SQRT2 * cap : 1); };
            l.set = function (m) { if (l.cc) t.g(m, 1e-9, -l.cc * lim()); else t.v(m, e(), 0.001); };
            l.check = function (v, i, it) { var was = l.cc; if (it > 16) return false; if (!l.cc) { if (Math.abs(i) > lim() * 1.0001) l.cc = i < 0 ? 1 : -1; } else if (v * l.cc > e() * l.cc + 1e-6) l.cc = 0; return l.cc !== was; };
            return { legs: [l], init: function () { l.cc = 0; }, begin: function (dt) { time += dt; }, after: function (dt, I, V) { if (Math.sqrt(q.s.ii) > q.p.amps) cap = Math.max(0.5, cap * (1 - dt * 6)); else cap = Math.min(1, cap * (1 + dt * 3)); q.limited = l.cc !== 0 ? 0.2 : Math.max(0, (q.limited || 0) - dt); return { v: V(q.a) - V(q.b), i: I(l), heat: 0 }; } };
        },
        turbine: function (q, t) { return S.LEGS.bench(q, t); }, rtg: function (q, t) { return S.LEGS.bench(q, t); }, // nuclear power: steady volts, as much current as the heat allows
        pot: function (q, t) { // pin 1, wiper, pin 2
            var n = q.n, at = function () { return Math.max(0, Math.min(1, q.p.wiper / 100)); }, l1 = { a: n[0], b: n[1] }, l2 = { a: n[1], b: n[2] }, R = function (k) { return Math.max(q.p.ohms * 1e-4, 1e-3, k * q.p.ohms); };
            l1.set = function (m) { t.g(m, 1 / R(at())); }; l2.set = function (m) { t.g(m, 1 / R(1 - at())); };
            return { legs: [l1, l2], init: function (s, rated) { rated(q.p.watts, 430, 2); }, after: function (dt, I, V) { var h = I(l1) * (V(n[0]) - V(n[1])) + I(l2) * (V(n[1]) - V(n[2])); q.watts = (q.watts || 0) * 0.98 + h * 0.02; return { v: V(n[1]) - V(n[2]), i: I(l1) - I(l2), heat: h }; }, why: function (si, of) { return si(q.watts, 'W') + of(si(q.p.watts, 'W')); } };
        },
        relay: function (q, t) { // coil +, coil -, COM, NO
            var n = q.n, l1 = { a: n[0], b: n[1] }, l2 = { a: n[2], b: n[3] }, lvl = 0; q.closed = false;
            l1.set = function (m) { t.g(m, 1 / Math.max(0.01, q.p.ohms)); }; l2.set = function (m) { t.g(m, q.closed ? 1000 : 1e-12); };
            return { legs: [l1, l2], init: function (s, rated) { rated(4 * q.p.pull * q.p.pull / q.p.ohms * 2, 430, 4); lvl = 0; q.closed = false; },
                after: function (dt, I, V) { var v = V(n[0]) - V(n[1]); lvl = Math.max(Math.abs(v), lvl * Math.exp(-dt / 0.02)); if (!q.closed && lvl >= q.p.pull) q.closed = true; else if (q.closed && lvl < q.p.pull * 0.5) q.closed = false; q.coil = v; return { v: v, i: I(l2), heat: v * I(l1) }; }, why: function (si) { return si(Math.abs(q.coil), 'V') + ' on the coil (Works from: ' + si(q.p.pull, 'V') + ')'; } };
        },
        transistor: function (q, t) { // gate, drain, source
            var n = q.n, l1 = { a: n[0], b: n[2] }, l2 = { a: n[1], b: n[2] }, vg = 0, look; l1.set = function (m) { t.g(m, 1e-7); };
            l2.set = function (m) { t.g(m, Math.max(1e-9, Math.min(1, vg - q.p.vth) / Math.max(1e-4, q.p.ron))); }; // opens over the first volt past its threshold
            l2.check = function (v, i, it) { var w = look(n[0]) - look(n[2]), d = w - vg; if (it > 20) return false; vg += d * (it > 3 ? 0.4 : 0.8); return Math.abs(d) > 1e-3; };
            return { legs: [l1, l2], see: function (V) { look = V; }, init: function (s, rated) { rated(q.p.watts, 440, 1.5); vg = 0; }, after: function (dt, I, V) { var v = V(n[1]) - V(n[2]), i = I(l2); q.vg = vg; q.heat = (q.heat || 0) * 0.98 + v * i * 0.02; return { v: v, i: i, heat: v * i }; }, why: function (si, of) { return si(q.heat, 'W') + ' of heat' + of(si(q.p.watts, 'W')); } };
        }
    };
    function supply(q, t, inn, out, o) { // a converter: a source on one side, and a load on the other that draws the same power
        var lo = { a: out[0], b: out[1], mode: 'on' }, li = { a: inn[0], b: inn[1] }, g = 0, P = 0, wait = 0, time = 0, vin = 0, off = true;
        lo.set = function (m) { var k = lo.mode; if (off) t.g(m, 1e-9); else if (k === 'on') t.v(m, o.e(time), o.r); else t.g(m, 1e-9, -k * o.amps()); };
        lo.check = function (v, i, it) { var was = lo.mode, e = o.e(time); if (off || it > 16) return false; if (was === 'on') { if (Math.abs(i) > o.amps() * 1.0001 && (o.ac || i < 0)) lo.mode = i < 0 ? 1 : -1; else if (!o.ac && i > 1e-7) lo.mode = 0; } else if (was === 0 ? v < e - 1e-6 : v * was > e * was + 1e-6) lo.mode = 'on'; return lo.mode !== was; };
        li.set = function (m) { t.g(m, g); };
        return { legs: [lo, li], init: function (s, rated) { rated(q.p.watts * o.loss * 1.15, 430, 3); lo.mode = 'on'; g = P = wait = 0; off = true; }, begin: function (dt) { time += dt; },
            after: function (dt, I, V) {
                var v = V(out[0]) - V(out[1]), i = I(lo), low = o.low(); vin = V(inn[0]) - V(inn[1]);
                P += (Math.max(o.ac ? -1e9 : 0, off ? 0 : -v * i) - P) * (1 - Math.exp(-dt / o.smooth)); wait -= dt;
                if (off) { if (vin > low * 1.1 && wait <= 0) off = false; } else if (vin < low) { off = true; wait = 0.4; P = 0; } // too little coming in: it lets go and tries again
                var full = Math.max(0, P) / o.eff(); g = off ? 1e-9 : Math.max(1e-9, full / Math.max(vin * vin, 1e-6)); q.vin = vin; q.pin = full; q.off = off; q.limited = !off && lo.mode !== 'on' && lo.mode !== 0;
                return { v: v, i: i, heat: full - Math.max(0, P) };
            }, why: function (si, of) { return si(P, 'W') + of(si(q.p.watts, 'W')); } };
    }

    // parts: { kind, a, b, p: settings, len, area (wire, m and m2), panel (solar, m2), shaft: { w, J } from a turning object }
    // gaps: { a, b, d }: bare ends close to each other, where a spark can jump
    S.create = function (parts, nodes, gaps, env) {
        env = Object.assign({ air: S.T0, sun: 1000 }, env);
        var sim = { parts: parts, gaps: gaps || [], env: env, time: 0, events: [], factored: 0 }, all, ground;
        // parts with three or four terminals are made of legs: small two-ended pieces that are solved together (S.LEGS)
        parts.forEach(function (q) { if (S.LEGS[q.kind]) { q.unit = S.LEGS[q.kind](q, tools); q.legs = q.unit.legs; if (q.unit.see) q.unit.see(function (n) { return x ? x[n] : 0; }); q.legs.forEach(function (l) { l.of = q; l.m = {}; }); } });
        ground = groundNodes(); parts.forEach(init);
        sim.gaps.forEach(function (g) { g.on = false; g.i = 0; g.v = 0; g.seen = 0; });
        all = parts.filter(function (q) { return !q.legs && q.kind !== 'ground'; }).concat(sim.gaps); parts.forEach(function (q) { if (q.legs) all = all.concat(q.legs); });

        function groundNodes() { // one node of every separate circuit is held at 0 V
            var up = []; for (var i = 0; i < nodes; i++) up.push(i);
            var find = function (x) { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
            parts.forEach(function (q) { if (q.legs) { q.legs.forEach(function (l) { up[find(l.a)] = find(l.b); }); (q.unit.ties || []).forEach(function (t) { up[find(t[0])] = find(t[1]); }); } else if (q.kind !== 'ground') up[find(q.a)] = find(q.b); });
            var fixed = {}; parts.forEach(function (q) { if (q.kind === 'ground') fixed[find(q.a)] = q.a; }); // a ground part says which node that is
            sim.gaps = sim.gaps.filter(function (g) { return find(g.a) === find(g.b); });
            return up.map(function (_, i) { var r = find(i); return fixed[r] != null ? fixed[r] === i : r === i; });
        }
        function type(q) { return q.cell ? 'battery' : q.kind; } // every size of battery works the same way
        function init(q) {
            var p = q.p, s = q.s = { v: 0, i: 0, T: env.air, failed: false, vv: 0, ii: 0, pp: 0, ia: 0, va: 0, w: 0, th: 0, spin: 0, arc: 0, vk: 0, vn: 0, ik: 0, hz: 0, born: sim.time };
            s.C = 1; s.hA = 1; s.max = Infinity;
            var rated = function (P, max, tau) { s.hA = P / (max - S.T0); s.C = s.hA * tau; s.max = max; };
            switch (type(q)) {
                case 'wire': var m = S.MATERIALS[p.material] || S.MATERIALS.copper;
                    s.C = m.dens * q.len * q.area * m.cp; s.hA = 15 * 2 * Math.sqrt(Math.PI * q.area) * q.len; s.max = m.melt; break;
                case 'resistor': rated(p.watts, 430, 2); break;
                case 'led': rated(p.vf * p.amps * 1.5, 400, 0.5); break;
                case 'motor': rated(p.watts, 450, 6); s.w = q.shaft ? q.shaft.w * p.gear : 0; break;
                case 'inductor': case 'electromagnet': case 'pickup': rated(p.watts, 430, 4); break;
                case 'fuse': rated(Math.pow(p.amps * 1.3, 2) * p.ohms, 700, 0.4); break;
                case 'bulb': s.max = 3350; s.sig = p.watts / (Math.pow(HOT, 4) - Math.pow(S.T0, 4)); s.C = p.watts * 0.5 / (HOT - S.T0); break;
                case 'battery': s.soc = Math.max(0, Math.min(1, p.soc / 100)); break;
                case 'generator': s.w = q.shaft ? q.shaft.w * p.gear : 0; s.wset = p.rpm * TAU / 60; s.tmax = p.engine / Math.max(1, s.wset); s.J = Math.max(1e-5, s.tmax / Math.max(1, s.wset)); break;
                case 'capacitor': s.v = +p.start || 0; break;
                case 'piezo': s.F = 0; break;
                case 'speaker': rated(p.watts, 430, 1.5); break;
                case 'heater': rated(p.watts * 1.35, p.max + 273.15, 5); break; // at its rated power it stays well below its limit
                case 'breaker': s.trip = 0; break;
                case 'teg': s.hot = env.air; break;
            }
            if (q.unit) q.unit.init(s, rated);
            if (q.shaft) s.J = Math.max(1e-9, q.shaft.J / (p.gear * p.gear)); else if (q.kind === 'motor') s.J = p.inertia;
        }
        function fail(q, why) { if (q.s.failed) return; q.s.failed = true; q.s.failedAt = sim.time; q.s.why = why + ': ' + reason(q); sim.events.push({ part: q, why: q.s.why }); }
        function si(v, u) { var a = Math.abs(v), k = a >= 9.995e5 ? [1e6, 'M'] : a >= 999.5 ? [1e3, 'k'] : a >= 0.9995 || a === 0 ? [1, ''] : a >= 1e-3 ? [1e-3, 'm'] : [1e-6, '\u00b5']; return +(v / k[0]).toPrecision(3) + k[1] + u; }
        function reason(q) { // what it got and what it can take
            var s = q.s, p = q.p, ac = s.vn > 0.3 * s.vk || (swings() && sim.time - (s.born || 0) < 0.05), v = ac ? s.vk / Math.SQRT2 : s.vk, i = ac ? s.ik / Math.SQRT2 : s.ik, w = v * i, of = function (r) { return ' (Rated: ' + r + ')'; };
            switch (type(q)) {
                case 'battery': return 'it was charged with ' + si(i, 'A') + ', and it is not rechargeable';
                case 'bulb': return si(v, 'V') + ' applied' + of(si(p.volts, 'V'));
                case 'fuse': return si(i, 'A') + ' went through' + of(si(p.amps, 'A'));
                case 'led': return si(i, 'A') + ' went through' + of(si(p.amps, 'A'));
                case 'capacitor': return si(v, 'V') + ' applied' + of(si(p.vmax, 'V'));
                case 'resistor': case 'speaker': return si(w, 'W') + of(si(p.watts, 'W'));
                case 'heater': return Math.round(s.T - 273.15) + '\u00b0C at ' + si(w, 'W') + ' (Limit: ' + p.max + '\u00b0C)';
                case 'motor': case 'inductor': case 'electromagnet': case 'pickup': return si(i * i * p.ohms, 'W') + ' of heat in its coil' + of(si(p.watts, 'W'));
                case 'wire': return 'it reached ' + Math.round(s.T - 273.15) + '\u00b0C at ' + si(i, 'A') + ' (use a thicker wire)';
            }
            return q.unit && q.unit.why ? q.unit.why(si, of) : 'too much power';
        }
        // a new part in place of a broken one, while everything else keeps running
        sim.repair = function (q) { init(q); if (q.kind === 'breaker') q.closed = true; A = null; };
        // settings changed while it runs
        sim.retune = function (q, p) {
            var keep = q.s, was = q.p; q.p = p; init(q); var n = q.s; q.s = keep; ['C', 'hA', 'max', 'sig', 'wset', 'tmax', 'J'].forEach(function (k) { if (n[k] !== undefined) keep[k] = n[k]; });
            if (q.unit && q.unit.tune) q.unit.tune(was);
        };

        // what the part looks like to the matrix now. g: i = g v + c (a conductance and a current source). otherwise: v = e + r i
        function model(q, dt, v0) {
            var p = q.p, s = q.s, m = q.m;
            var cond = function (g, c) { m.t = 'g'; m.g = g; m.c = c || 0; }, src = function (e, r, L) { m.t = 'v'; m.e = e - (L ? L * s.i / dt : 0); m.r = r + (L ? L / dt : 0); };
            if (q.of) { if (q.of.s.failed) cond(OPEN); else q.set(m, dt); return; } // one leg of a bigger part
            if (!s) { cond(q.on ? ARC_G : OPEN); return; } // a spark gap between bare ends
            if (s.failed) { cond(OPEN); return; }
            switch (type(q)) {
                case 'wire': cond(1 / Math.max(1e-5, S.wireR(p.material, q.len, q.area, s.T))); break;
                case 'resistor': case 'speaker': case 'heater': cond(1 / Math.max(1e-5, p.ohms)); break;
                case 'breaker': cond(q.closed ? 1000 : OPEN); break;
                case 'teg': src(p.alpha * ((q.hot != null ? q.hot : p.hot + 273.15) - env.air), Math.max(1e-4, p.ohms)); break; // Seebeck: volts for each degree between its faces
                case 'fuse': cond(1 / Math.max(1e-5, p.ohms)); break;
                case 'bulb': cond(1 / bulbR(p, s.T)); break;
                case 'switch': cond(q.closed ? 1000 : s.arc ? ARC_G : OPEN); break;
                case 'spark': cond(s.arc ? ARC_G : OPEN); break;
                case 'capacitor': cond(p.farads / dt, -p.farads / dt * s.v); break;
                case 'piezo': cond(p.farads / dt + 1e-9, -p.farads / dt * s.v - (s.dq || 0) / dt); break;
                case 'inductor': src(0, p.ohms, p.henrys); break;
                case 'electromagnet': case 'pickup': src(q.emf || 0, p.ohms + (q.drag || 0), p.henrys); break; // emf: what moving magnets induce (Faraday)
                case 'through': cond(1 / Math.max(1e-5, p.ohms)); break;
                case 'battery':
                    var e = p.volts * (s.soc < 0.05 ? 0.7 + 6 * s.soc : 1) * (q.cell && p.type === 'single' ? 0.8 + 0.2 * Math.sqrt(s.soc) : 1), r = // an alkaline one gets weaker all the way, NiMH holds steady
                         Math.max(1e-4, p.ohms);
                    if (s.soc <= 0 && s.v < e) r = 1e5; // empty. (A full one still holds its voltage, like one with a charge controller)
                    src(e, r); break;
                case 'generator': case 'motor':
                    // the counter torque is part of the equation: a load slows the shaft and that lowers the voltage in the same step
                    var k = coil(q); src(k * s.w, Math.max(1e-4, p.ohms) + k * k * dt / s.J, p.henrys); break;
                case 'led': diode(p.amps, p.vf, p.vf * 0.03, 0); break;
                case 'solar': var ip = S.solarI(p, q.panel, env.sun); diode(ip, p.vmp * 1.2, p.vmp * 0.03, -ip); break;
            }
            function diode(is, vf, n, base) { // a steep curve, as a straight line through the last guess
                var top = vf + n * 6, x = Math.max(-60, Math.min(6, (v0 - vf) / n)), i = is * Math.exp(x), g = is ? i / n : 0, at = v0 > top ? top : v0;
                m.nl = true; cond(Math.max(1e-9, g), base + i - g * at);
            }
        }
        function bulbR(p, T) { return Math.max(1e-3, p.volts * p.volts / p.watts * (1 + 0.0045 * (T - S.T0)) / (1 + 0.0045 * (HOT - S.T0))); }
        function coil(q) { // volts per rad/s now
            if (q.kind === 'motor') return q.p.kt;
            if (q.p.output !== 'dc') return S.genK(q.p) * Math.sin(q.s.th);
            var t = q.s.th % (Math.PI / 6); if (t < 0) t += Math.PI / 6; // a commutator with 12 parts always picks the coil that is almost at its best
            return S.genK(q.p) * Math.cos(t - Math.PI / 12);
        }

        var A, low = null, high = null, piv = null, size = 0, used = [], x = null;
        function solve() {
            var nv = 0, stale = !A, i;
            all.forEach(function (q, k) { if (q.m.t !== 'g') q.m.row = nodes + nv++; });
            if (nodes + nv !== size) stale = true;
            all.forEach(function (q, k) {
                var m = q.m, val = m.t === 'g' ? m.g : m.r, u = used[k];
                if (m.t === 'r') { if (!u || u.t !== 'r' || u.list.length !== m.v.length + m.i.length || m.v.concat(m.i).some(function (c, n) { return Math.abs(c[1] - u.list[n]) > 1e-9 + 1e-6 * Math.abs(c[1]); })) stale = true; return; }
                if (!u || u.t !== m.t || Math.abs(val - u.val) > Math.abs(u.val) * (m.nl ? 1e-6 : q.kind === 'generator' || q.kind === 'motor' ? 3e-3 : m.t === 'v' ? 1e-6 : 2e-3)) stale = true;
            });
            if (stale) {
                size = nodes + nv; A = []; used = [];
                for (i = 0; i < size; i++) A.push(new Float64Array(size));
                for (i = 0; i < nodes; i++) A[i][i] = ground[i] ? 1 : 1e-9;
                all.forEach(function (q, k) {
                    var m = q.m, a = q.a, b = q.b; used[k] = { t: m.t, val: m.t === 'g' ? m.g : m.r };
                    if (m.t === 'g') { A[a][a] += m.g; A[b][b] += m.g; A[a][b] -= m.g; A[b][a] -= m.g; }
                    else if (m.t === 'r') { // an equation of its own: volts at some nodes and currents of some legs
                        A[a][m.row] += 1; A[b][m.row] -= 1; m.v.forEach(function (c) { A[m.row][c[0]] += c[1]; }); m.i.forEach(function (c) { A[m.row][c[0].m.row] += c[1]; });
                        used[k] = { t: 'r', list: m.v.concat(m.i).map(function (c) { return c[1]; }) };
                    }
                    else { var r = m.row; A[a][r] += 1; A[b][r] -= 1; A[r][a] += 1; A[r][b] -= 1; A[r][r] -= m.r; }
                });
                factor();
            }
            var z = new Float64Array(size);
            all.forEach(function (q) { var m = q.m; if (m.t === 'g') { z[q.a] -= m.c; z[q.b] += m.c; } else z[m.row] = m.e; });
            x = back(z);
        }
        function factor() { // LU with row swaps
            sim.factored++; piv = [];
            for (var c = 0; c < size; c++) {
                var p = c, big = Math.abs(A[c][c]), r, k;
                for (r = c + 1; r < size; r++) if (Math.abs(A[r][c]) > big) { big = Math.abs(A[r][c]); p = r; }
                piv.push(p); if (p !== c) { var t = A[p]; A[p] = A[c]; A[c] = t; }
                var row = A[c], d = row[c] || (row[c] = 1e-30), cols = [];
                for (k = c + 1; k < size; k++) if (row[k]) cols.push(k); // most of the matrix is empty
                for (r = c + 1; r < size; r++) {
                    var R = A[r], f = R[c]; if (!f) continue;
                    f /= d; R[c] = f;
                    for (k = 0; k < cols.length; k++) R[cols[k]] -= f * row[cols[k]];
                }
            }
            low = []; high = [];
            for (c = 0; c < size; c++) { low.push([]); high.push([]); for (k = 0; k < size; k++) if (k !== c && A[c][k]) (k < c ? low : high)[c].push(k); }
        }
        function back(z) {
            var r, k, s, l, R;
            for (r = 0; r < size; r++) { var p = piv[r]; if (p !== r) { s = z[p]; z[p] = z[r]; z[r] = s; } }
            for (r = 0; r < size; r++) { s = z[r]; l = low[r]; R = A[r]; for (k = 0; k < l.length; k++) s -= R[l[k]] * z[l[k]]; z[r] = s; }
            for (r = size - 1; r >= 0; r--) { s = z[r]; l = high[r]; R = A[r]; for (k = 0; k < l.length; k++) s -= R[l[k]] * z[l[k]]; z[r] = s / R[r]; }
            return z;
        }
        all.forEach(function (q) { q.m = q.m || {}; });

        sim.steps = function (h) {
            var f = 0;
            parts.forEach(function (q) { if (q.kind === 'generator' && !q.s.failed) f = Math.max(f, Math.abs(q.s.w) / TAU); if (q.kind === 'inverter' || ((q.kind === 'bench' || q.kind === 'outlet' || q.kind === 'turbine') && q.p.mode === 'ac')) f = Math.max(f, q.p.hz); });
            return Math.max(4, Math.min(parts.length < 60 ? 128 : 64, Math.ceil(h * f * 24 / 4) * 4));
        };
        sim.step = function (h) {
            var n = sim.steps(h), dt = h / n;
            parts.forEach(function (q) { q.s.tau = 0; if (q.shaft) q.s.w = q.shaft.w * q.p.gear; });
            for (var k = 0; k < n; k++) small(dt);
            parts.forEach(function (q) { if (q.shaft) q.shaft.torque = q.s.tau / n * q.p.gear; });
        };
        function small(dt) {
            sim.time += dt;
            parts.forEach(function (q) {
                q.guess = q.s.v; if (q.unit && q.unit.begin) q.unit.begin(dt);
                if (q.kind === 'piezo') { // pressed and let go again and again, or pushed by what rests on it
                    var F = q.force != null ? q.force : q.p.force * Math.max(0, Math.sin(TAU * q.p.rate * sim.time));
                    q.s.dq = q.p.d33 * 1e-12 * (F - q.s.F); q.s.F = F;
                }
            });
            for (var tries = 0; tries < 6; tries++) {
                for (var it = 0; it < 25; it++) {
                    var off = 0;
                    all.forEach(function (q) { q.m.nl = false; model(q, dt, q.guess); });
                    solve();
                    all.forEach(function (q) {
                        if (q.of) { if (q.check && !q.of.s.failed && q.check(x[q.a] - x[q.b], now(q), it)) off = 9; return; }
                        if (!q.m.nl) return;
                        var v = x[q.a] - x[q.b], e = Math.abs(v - q.guess); off = Math.max(off, e / (1e-4 + 1e-4 * Math.abs(v)));
                        var vf = q.kind === 'led' ? q.p.vf : q.p.vmp * 1.2, nn = vf * 0.025, lim = vf - nn; // walk up the steep part of the curve
                        q.guess = v > lim && v > q.guess ? Math.max(q.guess, lim) + nn * Math.log(1 + (v - Math.max(q.guess, lim)) / nn) : v;
                    });
                    if (off < 1) break;
                }
                // sparks: the field in a gap is over what air can hold (3 MV/m), so solve again with the arc burning
                var lit = false;
                all.forEach(function (q) {
                    if (q.of) return;
                    var gap = q.s ? (q.s.failed ? 0 : q.kind === 'spark' ? q.p.gap / 1000 : q.kind === 'switch' && !q.closed ? Math.min(0.004, 0.0001 + 0.1 * (q.s.apart || 0)) : 0) : q.d;
                    if (!gap || (q.s ? q.s.arc : q.on)) return;
                    if (Math.abs(x[q.a] - x[q.b]) / gap > S.AIR_BREAKDOWN) { if (q.s) q.s.arc = 1; else q.on = true; q.low = 0; q.seen = sim.time; lit = true; }
                });
                if (!lit) break;
            }
            var ease = 1 - Math.exp(-dt / 0.12);
            parts.forEach(function (q) { if (q.unit) bigPart(q, dt, ease); });
            all.forEach(function (q) {
                if (q.of) return;
                var m = q.m, v = x[q.a] - x[q.b], i = m.t === 'g' ? m.g * v + m.c : x[m.row], s = q.s, p = q.p;
                var arcing = s ? s.arc && (q.kind === 'spark' || !q.closed) : q.on;
                if (q.kind === 'switch') s.apart = q.closed ? 0 : (s.apart || 0) + dt;
                if (arcing && q.kind === 'switch' && s.apart > 0.08) s.arc = 0; // pulled too far apart
                if (arcing) { q.seen = sim.time; q.low = Math.abs(i) < 0.05 ? (q.low || 0) + dt : 0; if (q.low > 0.0005) { if (s) s.arc = 0; else q.on = false; } }
                else if (s && s.arc) s.arc = 0;
                if (!s) { q.v = v; q.i = i; return; }
                note(s, v, i, dt, ease);
                var heat = 0;
                switch (type(q)) {
                    case 'wire': case 'resistor': case 'bulb': case 'fuse': case 'led': case 'speaker': case 'heater': heat = v * i; break;
                    case 'breaker':
                        var over = Math.abs(i) / p.amps; s.trip = Math.max(0, s.trip + (over > 1 ? (over * over - 1) : -0.5) * dt / Math.max(0.005, p.delay));
                        if (q.closed && (s.trip > 1 || over > 12)) { q.closed = false; s.tripped = true; s.trip = 0; sim.events.push({ part: q, why: 'tripped: ' + si(Math.abs(i), 'A') + ' went through (Set to: ' + si(p.amps, 'A') + '). Tap it to reset', soft: true }); }
                        break;
                    case 'inductor': case 'electromagnet': case 'pickup': heat = i * i * p.ohms; break;
                    case 'capacitor': if (Math.abs(v) > p.vmax) fail(q, 'burst'); break;
                    case 'battery':
                        if (p.type === 'single' && i > 0) { // it cannot store it: gas builds up. A strong charge does it in seconds here, a weak one takes longer
                            var hard = i / (0.1 * p.ah); if (hard > 0.1) { s.gas = (s.gas || 0) + dt * Math.min(4, hard); if (!s.warned) { s.warned = true; sim.events.push({ part: q, why: 'is being charged, but it is not rechargeable. It will leak', soft: true }); } if (s.gas > 12) fail(q, 'leaked'); }
                        } else s.soc = Math.max(0, Math.min(1, s.soc + i * dt / (p.ah * 3600)));
                        break;
                    case 'motor': case 'generator':
                        var k = coil(q), t = k * i, drive = 0;
                        if (q.kind === 'motor') { heat = i * i * p.ohms; if (p.load) { var brake = p.load + 1e-5 * Math.abs(s.w), stop = Math.abs(s.w / dt * s.J + t); drive = -Math.sign(s.w || t) * Math.min(brake, stop); } }
                        else if (!q.shaft) drive = Math.max(0, Math.min(s.tmax, (s.wset - s.w) / (0.03 * s.wset || 1) * s.tmax)); // the engine: gives more the further the speed drops, up to its power
                        s.w += (t + drive) * dt / s.J; s.tau += q.kind === 'motor' ? t + drive : t; s.th = (s.th + s.w * dt) % (TAU * 64);
                        break;
                }
                warm(q, s, heat, dt);
            });
        }
        function now(q) { return q.m.t === 'g' ? q.m.g * (x[q.a] - x[q.b]) + q.m.c : x[q.m.row]; }
        function note(s, v, i, dt, ease) {
            if ((s.v < 0) !== (v < 0) && v >= 0) { var t = sim.time - (s.rise || 0); s.rise = sim.time; if (t > 0 && t < 1) s.hz += (1 / t - s.hz) * 0.3; } else if (sim.time - (s.rise || 0) > 0.3) s.hz = 0;
            s.v = v; s.i = i; var k = Math.exp(-dt / 0.25); s.vk = Math.max(Math.abs(v), s.vk * k); s.ik = Math.max(Math.abs(i), s.ik * k); s.vn = Math.max(-v, s.vn * k);
            s.vv += (v * v - s.vv) * ease; s.ii += (i * i - s.ii) * ease; s.pp += (v * i - s.pp) * ease; s.ia += (i - s.ia) * ease; s.va += (v - s.va) * ease;
        }
        function bigPart(q, dt, ease) {
            var s = q.s, r = s.failed ? { v: 0, i: 0, heat: 0 } : q.unit.after(dt, function (l) { return now(l); }, function (n) { return x[n]; });
            note(s, r.v, r.i, dt, ease); warm(q, s, r.heat || 0, dt);
            if (r.event) sim.events.push({ part: q, why: r.event, soft: true });
        }
        function warm(q, s, heat, dt) {
                if (s.failed) heat = 0;
                if (q.kind === 'bulb') { // a filament loses its heat as light and radiation, with the 4th power of its temperature
                    s.T += (heat - s.sig * (Math.pow(s.T, 4) - Math.pow(env.air, 4))) * dt / s.C; s.T = Math.max(env.air, Math.min(6000, s.T));
                } else { var end = env.air + heat / s.hA; s.T = end + (s.T - end) * Math.exp(-dt * s.hA / s.C); }
                if (s.T > s.max) fail(q, q.kind === 'wire' ? 'melted' : q.kind === 'fuse' ? 'blew' : 'burned out');
        }
        // the numbers to show: rms for alternating current
        var swings = function () { return parts.some(function (q) { return q.kind === 'piezo' || q.kind === 'pickup' || q.kind === 'inverter' || ((q.kind === 'bench' || q.kind === 'outlet' || q.kind === 'turbine') && q.p.mode === 'ac') || (q.kind === 'generator' && q.p.output !== 'dc'); }); };
        sim.read = function (q) {
            var s = q.s, i = Math.sqrt(s.ii), v = Math.sqrt(s.vv), ac = !swings() ? false : i > 1e-9 ? Math.abs(s.ia) < 0.6 * i : Math.abs(s.va) < 0.6 * v;
            return { v: v, i: i, p: Math.abs(s.pp), used: s.pp, ac: ac, vac: swings() && Math.abs(s.va) < 0.6 * v, dir: s.ia < 0 ? -1 : 1, T: s.T, failed: s.failed };
        };
        return sim;
    };
})(typeof window === 'undefined' ? globalThis : window);
