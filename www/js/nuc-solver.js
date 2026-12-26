/* Xuan CAD nuclear, part 1: the physics, without any drawing. SI units, energies in MeV where that is usual.
   The reactor is a teaching model of a small water-cooled power plant: point kinetics with one group of delayed neutrons,
   warm fuel that slows the reaction down, decay heat and cooling. How much its rods can add is capped on purpose. */
(function (root) {
    'use strict';
    var S = root.NucSolver = {}, MEV = S.MEV = 1.60218e-13, LN2 = Math.LN2, YEAR = 3.156e7;
    // half: half-life (s). gam: dose rate from its gammas, microsieverts an hour at 1 m from 1 MBq. a, b: energy of its alpha and beta particles; g: [energy, how many per decay]; q: heat per decay (MeV)
    // cobalt, cesium and iodine sit in a sealed capsule that stops their weak beta
    S.ISOTOPES = {
        co60: { name: 'Cobalt-60', half: 5.271 * YEAR, g: [1.25, 2], gam: 0.35, q: 2.6 },
        cs137: { name: 'Cesium-137', half: 30.08 * YEAR, g: [0.662, 0.85], gam: 0.092, q: 0.81 },
        am241: { name: 'Americium-241', half: 432.6 * YEAR, a: 5.49, g: [0.06, 0.36], gam: 0.004, q: 5.6 },
        sr90: { name: 'Strontium-90', half: 28.8 * YEAR, b: 1.13, q: 1.13 },
        i131: { name: 'Iodine-131', half: 8.02 * 86400, g: [0.364, 0.82], gam: 0.066, q: 0.57 },
        tc99m: { name: 'Technetium-99m', half: 6.01 * 3600, g: [0.14, 0.89], gam: 0.022, q: 0.14 },
        pu238: { name: 'Plutonium-238', half: 87.7 * YEAR, a: 5.5, q: 5.59 }
    };
    // mu: gamma attenuation at 1 MeV, mn: fast neutron removal (both per metre)
    S.SHIELDS = {
        water: { name: 'Water', dens: 1000, mu: 7.1, mn: 10.3, color: '#3b7fc4' }, concrete: { name: 'Concrete', dens: 2300, mu: 15, mn: 8.9, color: '#8d9299' },
        steel: { name: 'Steel', dens: 7870, mu: 47, mn: 16.8, color: '#7f8fa3' }, lead: { name: 'Lead', dens: 11340, mu: 77, mn: 11.6, color: '#5d6470' },
        tungsten: { name: 'Tungsten', dens: 19250, mu: 125, mn: 20, color: '#8f98a6' }, aluminum: { name: 'Aluminum', dens: 2700, mu: 16.6, mn: 7.9, color: '#c5ced8' }, copper: { name: 'Copper', dens: 8960, mu: 52, mn: 16, color: '#d98a4b' }, gold: { name: 'Gold', dens: 19300, mu: 130, mn: 18, color: '#f0c040' }
    };
    S.AIR_MU = 0.008;
    S.lambda = function (iso) { return LN2 / S.ISOTOPES[iso].half; };
    S.decay = function (N, iso, dt) { return N * Math.exp(-S.lambda(iso) * dt); };
    S.muAt = function (mu, E) { return mu * Math.pow(Math.max(0.05, E), -0.45); }; // softer gammas are stopped sooner
    // dose rate (Sv/h) at distance r from a source of A decays a second, through walls [{ mu, mn, x }]. x in metres
    S.dose = function (src, r, walls) {
        r = Math.max(0.005, r); var spread = 1 / (4 * Math.PI * r * r), solid = 0, out = { g: 0, b: 0, n: 0, count: 0 };
        walls.forEach(function (w) { solid += w.x; });
        if (src.g) { var E = src.g[0], att = Math.exp(-S.muAt(S.AIR_MU, E) * r - walls.reduce(function (t, w) { return t + S.muAt(w.mu, E) * w.x; }, 0)), f = src.A * src.g[1] * spread * att; out.g = src.A * att / (r * r) * (src.gam || 0.14 * E * src.g[1]) * 1e-12; out.count += f * 1e-4 * 5 * 0.02; }
        if (src.b && solid < 0.0005 * src.b * 4) { var reach = 4 * src.b, k = Math.max(0, 1 - r / reach); out.b = src.A * spread * k * 0.2 * MEV * 3600; out.count += src.A * spread * k * 5e-4; }
        if (src.a && solid < 1e-5 && r < 0.04) out.count += src.A * spread * 5e-4; // counted, but it does not get through skin: no dose from outside
        if (src.n) { var fn = src.n * spread * Math.exp(-walls.reduce(function (t, w) { return t + w.mn * w.x; }, 0)); out.n = fn * 4e-14 * 3600; out.count += fn * 1e-6; }
        out.total = out.g + out.b + out.n; return out;
    };
    // radius of the path of a charged particle in a field B (T), for a kinetic energy in MeV
    S.bend = function (kind, E, B) { var m = kind === 'a' ? 3727.4 : 0.511, z = kind === 'a' ? 2 : 1, p = Math.sqrt(E * E + 2 * E * m); return p / (299.792458 * z * Math.max(1e-9, Math.abs(B))); };

    // ---------- the reactor ----------
    var BETA = 0.0065, GEN = 1e-4, LAM = 0.08, WASTE = [[0.022, 10], [0.02, 600], [0.024, 4e4]], ROOM = 293;
    S.FUEL_MELT = 3138; S.CLAD_FAIL = 2125;
    S.reactor = function (p) { // p: watts (rated heat), rods (% pulled out), pump, scram (automatic), start
        var r = { p: p, n: 1e-6, c: 0, tf: 330, tc: 320, waste: [0, 0, 0], rod: p.rods / 100, level: 1, tripped: false, melted: false, clad: false, out: 0, k: 1, heat: 0, relief: 0 };
        r.c = r.n * BETA / (GEN * LAM);
        if (p.start !== 'cold') { r.n = 0.5; r.c = 0.5 * BETA / (GEN * LAM); r.tf = 900; r.tc = 570; r.waste = [0.5, 0.5, 0.5]; for (var i = 0; i < 6000; i++) S.reactorStep(r, 0.05, p.watts * 1.1); }
        return r;
    };
    S.rodWorth = function (x) { return x < 0.5 ? -0.09 * Math.pow(1 - x / 0.5, 1.4) : 0.0095 * (x - 0.5) / 0.5; };
    // the steam valves open as the water gets hot, so the rods decide how much power there is
    S.steam = function (tc, most) { return most * Math.max(0, Math.min(1, (tc - 560) / 25)); };
    // most: watts of heat its turbines can take as steam
    S.reactorStep = function (r, dt, most) {
        var p = r.p, W = p.watts, G = W / 600, ev = null, goal = r.tripped ? 0 : p.rods / 100, left = dt;
        while (left > 1e-9) {
            var h = Math.min(0.02, left); left -= h;
            var climb = r.n / Math.max(1e-12, r.c * GEN * LAM / BETA); // rods move slowly but drop fast. They wait while power climbs quickly, and go back in a little when it climbs too quickly
            if (climb > 2.2 && r.n > 1e-4 && !r.tripped) r.rod -= h * 0.02; else r.rod += Math.max(-h * (r.tripped ? 0.8 : 0.12), Math.min(climb > 1.6 || (r.n > 0.02 && climb > 1.1) ? 0 : h * 0.06, goal - r.rod));
            var rho = S.rodWorth(r.rod) - 1.6e-5 * (r.tf - 600) - 6e-5 * (r.tc - 570); rho -= 0.08 * (1 - r.level); if (r.melted) rho = -0.1; // no water, nothing left to slow the neutrons
            rho = Math.min(rho, 0.8 * BETA); r.k = 1 / (1 - rho);
            // implicit step for the neutrons and the delayed ones together
            var a = 1 - h * (rho - BETA) / GEN, d = 1 + h * LAM, n = (r.n + 1e-9 + h * LAM * r.c / d) / (a - h * LAM * h * BETA / GEN / d);
            r.n = Math.max(1e-9, Math.min(8, n)); r.c = (r.c + h * BETA / GEN * r.n) / d;
            var heat = r.n * 0.934; WASTE.forEach(function (w, i) { r.waste[i] += (r.n - r.waste[i]) * (1 - Math.exp(-h / w[1])); heat += w[0] * r.waste[i]; });
            r.heat = heat * W; var on = p.pump !== 'off', g = Math.max(G * 0.0008, (on ? G : G * 0.25) * r.level), f = Math.exp(-h * g / (G * 4)), across = (r.tf - r.tc) , flow;
            var end = r.tc + r.heat / g, tf = end + (r.tf - end) * f; flow = r.heat - (tf - r.tf) * G * 4 / h; r.tf = tf; // fuel hands its heat to the water
            r.relief = r.tc > 612 ? (r.tc - 612) * W / 12 : 0; r.out = r.level > 0.15 ? S.steam(r.tc, most) : 0; r.level = Math.max(0, Math.min(1, r.level + (on ? h / 20 : -h * (r.relief + r.out) / (W * 12.5)))); // without the pump nothing comes back
            r.tc = Math.max(ROOM, r.tc + (flow - r.out - r.relief - W * 2e-5 * (r.tc - ROOM)) * h / (G * 25));
            if (p.scram !== 'off' && !r.tripped && !r.melted && (r.tf > 1500 || r.tc > 625 || r.n > 1.6)) { r.tripped = true; ev = 'shut itself down: ' + (r.tf > 1500 ? 'the fuel got too hot' : r.tc > 625 ? 'the water got too hot' : 'power rose too far') + '. Its rods dropped in'; }
            if (!r.dry && r.level < 0.5) { r.dry = true; ev = 'is losing its cooling water: the pump is off'; } else if (r.level > 0.9) r.dry = false;
            if (!r.clad && r.tf > S.CLAD_FAIL) { r.clad = true; ev = 'has damaged fuel: the tubes around it passed ' + Math.round(S.CLAD_FAIL - 273) + '\u00b0C and radiation gets out'; }
            if (!r.melted && r.tf > S.FUEL_MELT) { r.melted = true; ev = 'core melted: the fuel reached ' + Math.round(r.tf - 273) + '\u00b0C (Limit: ' + Math.round(S.FUEL_MELT - 273) + '\u00b0C)' + (p.pump === 'off' ? ', its cooling pump was off' : ''); }
        }
        return ev;
    };
    S.efficiency = function (hot, cold) { return Math.max(0, 0.7 * (1 - (cold || 303) / Math.max(hot, 304))); }; // 70% of what Carnot allows

    // ---------- fusion: deuterium and tritium ----------
    S.sigmaV = function (T) { // m3/s at T keV (Bosch and Hale)
        T = Math.max(0.2, Math.min(100, T)); var t = T / (1 - T * (0.0151361 + T * (0.00460643 - T * 0.00010675)) / (1 + T * (0.0751886 + T * (0.0135 + T * 0.00001366)))), x = Math.cbrt(34.3827 * 34.3827 / (4 * t));
        return 1.17302e-9 * t * Math.sqrt(x / (1124656 * T * T * T)) * Math.exp(-3 * x) * 1e-6;
    };
    S.plasma = function () { return { T: 0.1, on: false, fusion: 0, tau: 0, triple: 0, Q: 0 }; };
    S.plasmaStep = function (s, p, B, dt) { // p: dens (1e20 per m3), vol (m3), heat (W)
        var n = p.dens * 1e20, KEV = 1.60218e-16, was = s.on; s.tau = 4 * Math.pow(Math.abs(B) / 5, 2); s.on = Math.abs(B) > 1;
        if (!s.on) { s.T = Math.max(0.03, s.T * Math.exp(-dt / 0.05)); s.fusion = 0; s.Q = 0; s.triple = 0; return was; }
        var h = dt / 8; for (var i = 0; i < 8; i++) {
            s.fusion = n * n / 4 * S.sigmaV(s.T) * 17.6 * MEV * p.vol; // fuel is half deuterium, half tritium
            var gain = s.fusion / 5 + p.heat, cap = 3 * n * KEV * p.vol; s.T = Math.max(0.03, (s.T + h * gain / cap) / (1 + h / s.tau)); s.T = Math.min(s.T, 0.026 * B * B / (8e-7 * Math.PI) / (2 * n * KEV)); // the field can only hold so much pressure (beta 2.6%)
        }
        s.triple = n * s.T * s.tau; s.Q = p.heat > 0 ? s.fusion / p.heat : Infinity; return false;
    };
})(typeof window === 'undefined' ? globalThis : window);
