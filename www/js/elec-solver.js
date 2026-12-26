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

    // parts: { kind, a, b, p: settings, len, area (wire, m and m2), panel (solar, m2), shaft: { w, J } from a turning object }
    // gaps: { a, b, d }: bare ends close to each other, where a spark can jump
    S.create = function (parts, nodes, gaps, env) {
        env = Object.assign({ air: S.T0, sun: 1000 }, env);
        var sim = { parts: parts, gaps: gaps || [], env: env, time: 0, events: [], factored: 0 }, all, ground = groundNodes();
        parts.forEach(init);
        sim.gaps.forEach(function (g) { g.on = false; g.i = 0; g.v = 0; g.seen = 0; });
        all = parts.concat(sim.gaps);

        function groundNodes() { // one node of every separate circuit is held at 0 V
            var up = []; for (var i = 0; i < nodes; i++) up.push(i);
            var find = function (x) { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
            parts.forEach(function (q) { up[find(q.a)] = find(q.b); });
            sim.gaps = sim.gaps.filter(function (g) { return find(g.a) === find(g.b); });
            return up.map(function (_, i) { return find(i) === i; });
        }
        function init(q) {
            var p = q.p, s = q.s = { v: 0, i: 0, T: env.air, failed: false, vv: 0, ii: 0, pp: 0, ia: 0, va: 0, w: 0, th: 0, spin: 0, arc: 0 };
            s.C = 1; s.hA = 1; s.max = Infinity;
            var rated = function (P, max, tau) { s.hA = P / (max - S.T0); s.C = s.hA * tau; s.max = max; };
            switch (q.kind) {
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
            }
            if (q.shaft) s.J = Math.max(1e-9, q.shaft.J / (p.gear * p.gear)); else if (q.kind === 'motor') s.J = p.inertia;
        }
        function fail(q, why) { if (q.s.failed) return; q.s.failed = true; q.s.failedAt = sim.time; sim.events.push({ part: q, why: why }); }

        // what the part looks like to the matrix now. g: i = g v + c (a conductance and a current source). otherwise: v = e + r i
        function model(q, dt, v0) {
            var p = q.p, s = q.s, m = q.m;
            var cond = function (g, c) { m.t = 'g'; m.g = g; m.c = c || 0; }, src = function (e, r, L) { m.t = 'v'; m.e = e - (L ? L * s.i / dt : 0); m.r = r + (L ? L / dt : 0); };
            if (!s) { cond(q.on ? ARC_G : OPEN); return; } // a spark gap between bare ends
            if (s.failed) { cond(OPEN); return; }
            switch (q.kind) {
                case 'wire': cond(1 / Math.max(1e-5, S.wireR(p.material, q.len, q.area, s.T))); break;
                case 'resistor': cond(1 / Math.max(1e-5, p.ohms)); break;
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
                    var e = p.volts * (s.soc < 0.05 ? 0.7 + 6 * s.soc : 1), r = Math.max(1e-4, p.ohms);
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

        var A = null, low = null, high = null, piv = null, size = 0, used = [], x = null;
        function solve() {
            var nv = 0, stale = !A, i;
            all.forEach(function (q, k) { if (q.m.t === 'v') q.m.row = nodes + nv++; });
            if (nodes + nv !== size) stale = true;
            all.forEach(function (q, k) {
                var m = q.m, val = m.t === 'g' ? m.g : m.r, u = used[k];
                if (!u || u.t !== m.t || Math.abs(val - u.val) > Math.abs(u.val) * (m.nl ? 1e-6 : q.kind === 'generator' || q.kind === 'motor' ? 3e-3 : m.t === 'v' ? 1e-6 : 2e-3)) stale = true;
            });
            if (stale) {
                size = nodes + nv; A = []; used = [];
                for (i = 0; i < size; i++) A.push(new Float64Array(size));
                for (i = 0; i < nodes; i++) A[i][i] = ground[i] ? 1 : 1e-9;
                all.forEach(function (q, k) {
                    var m = q.m, a = q.a, b = q.b; used[k] = { t: m.t, val: m.t === 'g' ? m.g : m.r };
                    if (m.t === 'g') { A[a][a] += m.g; A[b][b] += m.g; A[a][b] -= m.g; A[b][a] -= m.g; }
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
        all.forEach(function (q) { q.m = {}; });

        sim.steps = function (h) {
            var f = 0;
            parts.forEach(function (q) { if (q.kind === 'generator' && !q.s.failed) f = Math.max(f, Math.abs(q.s.w) / TAU); });
            return Math.max(4, Math.min(64, Math.ceil(h * f * 24 / 4) * 4));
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
                q.guess = q.s.v;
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
                    var gap = q.s ? (q.s.failed ? 0 : q.kind === 'spark' ? q.p.gap / 1000 : q.kind === 'switch' && !q.closed ? Math.min(0.004, 0.0001 + 0.1 * (q.s.apart || 0)) : 0) : q.d;
                    if (!gap || (q.s ? q.s.arc : q.on)) return;
                    if (Math.abs(x[q.a] - x[q.b]) / gap > S.AIR_BREAKDOWN) { if (q.s) q.s.arc = 1; else q.on = true; q.low = 0; q.seen = sim.time; lit = true; }
                });
                if (!lit) break;
            }
            var ease = 1 - Math.exp(-dt / 0.12);
            all.forEach(function (q) {
                var m = q.m, v = x[q.a] - x[q.b], i = m.t === 'g' ? m.g * v + m.c : x[m.row], s = q.s, p = q.p;
                var arcing = s ? s.arc && (q.kind === 'spark' || !q.closed) : q.on;
                if (q.kind === 'switch') s.apart = q.closed ? 0 : (s.apart || 0) + dt;
                if (arcing && q.kind === 'switch' && s.apart > 0.08) s.arc = 0; // pulled too far apart
                if (arcing) { q.seen = sim.time; q.low = Math.abs(i) < 0.05 ? (q.low || 0) + dt : 0; if (q.low > 0.0005) { if (s) s.arc = 0; else q.on = false; } }
                else if (s && s.arc) s.arc = 0;
                if (!s) { q.v = v; q.i = i; return; }
                s.v = v; s.i = i;
                s.vv += (v * v - s.vv) * ease; s.ii += (i * i - s.ii) * ease; s.pp += (v * i - s.pp) * ease; s.ia += (i - s.ia) * ease; s.va += (v - s.va) * ease;
                var heat = 0;
                switch (q.kind) {
                    case 'wire': case 'resistor': case 'bulb': case 'fuse': case 'led': heat = v * i; break;
                    case 'inductor': case 'electromagnet': case 'pickup': heat = i * i * p.ohms; break;
                    case 'capacitor': if (Math.abs(v) > p.vmax) fail(q, 'too many volts'); break;
                    case 'battery': s.soc = Math.max(0, Math.min(1, s.soc + i * dt / (p.ah * 3600))); break;
                    case 'motor': case 'generator':
                        var k = coil(q), t = k * i, drive = 0;
                        if (q.kind === 'motor') { heat = i * i * p.ohms; if (p.load) { var brake = p.load + 1e-5 * Math.abs(s.w), stop = Math.abs(s.w / dt * s.J + t); drive = -Math.sign(s.w || t) * Math.min(brake, stop); } }
                        else if (!q.shaft) drive = Math.max(0, Math.min(s.tmax, (s.wset - s.w) / (0.03 * s.wset || 1) * s.tmax)); // the engine: gives more the further the speed drops, up to its power
                        s.w += (t + drive) * dt / s.J; s.tau += q.kind === 'motor' ? t + drive : t; s.th = (s.th + s.w * dt) % (TAU * 64);
                        break;
                }
                if (s.failed) heat = 0;
                if (q.kind === 'bulb') { // a filament loses its heat as light and radiation, with the 4th power of its temperature
                    s.T += (heat - s.sig * (Math.pow(s.T, 4) - Math.pow(env.air, 4))) * dt / s.C; s.T = Math.max(env.air, Math.min(6000, s.T));
                } else { var end = env.air + heat / s.hA; s.T = end + (s.T - end) * Math.exp(-dt * s.hA / s.C); }
                if (s.T > s.max) fail(q, q.kind === 'wire' ? 'melted' : q.kind === 'fuse' ? 'blew' : 'burned out');
            });
        }
        // the numbers to show: rms for alternating current
        var swings = parts.some(function (q) { return q.kind === 'piezo' || q.kind === 'pickup' || (q.kind === 'generator' && q.p.output !== 'dc'); });
        sim.read = function (q) {
            var s = q.s, i = Math.sqrt(s.ii), v = Math.sqrt(s.vv), ac = !swings ? false : i > 1e-9 ? Math.abs(s.ia) < 0.6 * i : Math.abs(s.va) < 0.6 * v;
            return { v: v, i: i, p: Math.abs(s.pp), used: s.pp, ac: ac, dir: s.ia < 0 ? -1 : 1, T: s.T, failed: s.failed };
        };
        return sim;
    };
})(typeof window === 'undefined' ? globalThis : window);
