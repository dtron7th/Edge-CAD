/* Xuan CAD exotic matter, part 1: the physics, without any drawing. SI units, energies in MeV where that is usual.
   Antimatter and its traps, hyperons and hypernuclei, quark-gluon plasma, star matter, fast beams, the Casimir force and,
   marked as theoretical, stable strange matter and negative mass. */
(function (root) {
    'use strict';
    var S = root.ExoSolver = {}, C = S.C = 299792458, QE = S.QE = 1.602176634e-19, HBAR = S.HBAR = 1.054571817e-34, KB = S.KB = 1.380649e-23, EPS = 8.8541878128e-12, ME = 9.1093837e-31, MP = 1.67262192e-27, MN = 1.67492750e-27, MEV = S.MEV = 1.602176634e-13;
    S.G = 6.6743e-11; S.TNT = 4.184e6; // J in a kilogram of TNT

    // ---------- antimatter ----------
    // sv: how readily it annihilates with leftover gas (cross-section times speed, m3/s). gam: gamma rays per annihilation, [energy that counts for shielding, how many], dose: microsieverts an hour at 1 m from a million a second
    // charged: the part of the energy that leaves as charged pions, which a magnetic field can steer
    S.ANTI = {
        positron: { name: 'Positrons', sign: 'e\u207a', m: ME, q: QE, sv: 2e-19, g: [0.511, 2], dose: 0.16, charged: 0 },
        antiproton: { name: 'Antiprotons', sign: 'p\u0305', m: MP, q: -QE, sv: 1.5e-15, g: [3, 4], dose: 90, charged: 0.6 },
        antihydrogen: { name: 'Antihydrogen', sign: 'H\u0305', m: MP + ME, q: 0, sv: 1.5e-15, g: [3, 4], dose: 90, charged: 0.6 }
    };
    S.pairEnergy = function (k) { return 2 * S.ANTI[k].m * C * C; }; // J from one particle and its opposite
    S.burn = function (kg) { return 2 * kg * C * C; }; // J (or W, from kg/s) when kg of antimatter meets as much matter
    S.gas = function (Pa) { return Pa / (KB * 293); }; // gas atoms in a cubic metre at room temperature
    S.lossRate = function (k, Pa) { return S.gas(Pa) * S.ANTI[k].sv; }; // the part that is lost each second. 1 over it is the storage lifetime
    // a Penning trap. r: chamber radius (m), f: how much of its power it gets (0 to 1), B: the whole field there (T)
    S.penning = function (p, B, f, r) {
        var a = S.ANTI[p.species] && S.ANTI[p.species].q ? S.ANTI[p.species] : S.ANTI.antiproton, q = Math.abs(a.q), v = Math.sqrt(2 * KB * p.temp / a.m), o = { v: v }; B = Math.abs(B);
        o.wc = q * B / a.m; o.rL = B > 0 ? a.m * v / (q * B) : Infinity; o.cloud = r / 4; // the particles sit in the middle quarter
        o.push = p.count * QE / (4 * Math.PI * EPS * o.cloud); // volts with which the cloud pushes itself apart
        o.need = 2 * (KB * p.temp / QE + o.push); o.volts = p.volts * f; // the ends hold when they are higher than that
        o.dens = p.count / (4 / 3 * Math.PI * Math.pow(o.cloud, 3)); o.most = EPS * B * B / (2 * a.m); // Brillouin limit
        o.why = o.rL >= r ? 'field' : o.volts < o.need ? 'ends' : o.dens > o.most ? 'full' : ''; o.ok = !o.why; return o;
    };
    // a magnetic bottle for neutral atoms: their own small magnetism holds them, 0.67 K deep for each tesla
    S.DEPTH = 9.2740100783e-24 / KB;
    var erfc = function (x) { var t = 1 / (1 + 0.5 * x); return t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); };
    S.held = function (B, T) { var n = S.DEPTH * Math.abs(B) / Math.max(1e-6, T); return Math.max(0, 1 - erfc(Math.sqrt(n)) - 2 * Math.sqrt(n / Math.PI) * Math.exp(-n)); }; // the part of a gas at T that is too slow to climb out

    // ---------- hypermatter ----------
    // q: quarks, s: strangeness, m: MeV, tau: mean life (s), to: what it turns into. core: the nucleus without its hyperon
    S.HYPER = {
        lambda: { name: 'Lambda (\u039b\u2070)', q: 'uds', s: -1, m: 1115.683, tau: 2.63e-10, to: ['p', '\u03c0\u207b'] },
        sigmap: { name: 'Sigma plus (\u03a3\u207a)', q: 'uus', s: -1, m: 1189.37, tau: 8.02e-11, to: ['p', '\u03c0\u2070'] },
        sigmam: { name: 'Sigma minus (\u03a3\u207b)', q: 'dds', s: -1, m: 1197.45, tau: 1.48e-10, to: ['n', '\u03c0\u207b'] },
        xi0: { name: 'Xi (\u039e\u2070)', q: 'uss', s: -2, m: 1314.86, tau: 2.9e-10, to: ['\u039b', '\u03c0\u2070'] },
        xim: { name: 'Xi minus (\u039e\u207b)', q: 'dss', s: -2, m: 1321.71, tau: 1.64e-10, to: ['\u039b', '\u03c0\u207b'] },
        omega: { name: 'Omega (\u03a9\u207b)', q: 'sss', s: -3, m: 1672.45, tau: 8.21e-11, to: ['\u039b', 'K\u207b'] },
        h3l: { name: 'Hypertriton (\u00b3H with a \u039b)', s: -1, m: 2991.13, tau: 2.4e-10, to: ['\u00b3He', '\u03c0\u207b'], core: 1875.613, n: 3 },
        he5l: { name: 'Hyperhelium-5', s: -1, m: 4839.94, tau: 2.7e-10, to: ['\u2074He + p', '\u03c0\u207b'], core: 3727.379, n: 5 },
        c12l: { name: 'Hypercarbon-12', s: -1, m: 11358.94, tau: 2.12e-10, to: ['\u00b9\u00b2N', '\u03c0\u207b'], core: 10254.02, n: 12 },
        strangelet: { name: 'Strangelet (never seen)', s: null, m: 0, tau: 1e-10, to: ['nuclei', '\u03c0'], n: 9, guess: true }
    };
    S.binding = function (k) { var h = S.HYPER[k]; return h.core ? h.core + S.HYPER.lambda.m - h.m : 0; }; // MeV that hold the hyperon in
    S.STRANGE = 1e17; // kg/m3 of a stable block, if there were one
    S.block = function (r) { var m = S.STRANGE * 4 / 3 * Math.PI * r * r * r; return { m: m, E: m * C * C, g: S.G * m }; }; // g: its pull at 1 m
    // quark-gluon plasma from two nuclei that collide. s: collision energy for each pair of nucleons (GeV), A: nucleons
    S.IONS = { pb: ['Lead', 208], au: ['Gold', 197], xe: ['Xenon', 129], cu: ['Copper', 63], o: ['Oxygen', 16] };
    S.TC = 1.7e12; S.FM = 1e-15 / C; // seconds that light takes for a femtometre
    var HC3 = Math.pow(0.1973269804, 3), DOF = 47.5 * Math.PI * Math.PI / 30, GEVK = 1.160451812e13;
    S.qgp = function (s, A) {
        var e = 5.4 * Math.pow(Math.max(1, s) / 200, 0.39) * Math.cbrt(A / 197), T = Math.pow(e * HC3 / DOF, 0.25) * GEVK; // energy density 1 fm/c after the hit (Bjorken), fitted to what RHIC and LHC measured
        return { e: e, J: e * 1.602176634e35, T: T, ok: T >= S.TC, life: T >= S.TC ? S.FM * Math.pow(T / S.TC, 3) : 0, size: 2.4 * Math.cbrt(A) };
    };
    S.STAR = { white: ['White dwarf (electrons push back)', 1e9], neutron: ['Neutron star (neutrons push back)', 4e17] };
    S.degenerate = function (kind, rho) { // pressure that comes from the exclusion principle, not from heat
        var white = kind === 'white', m = white ? ME : MN, n = rho / (white ? 2 * 1.66053907e-27 : MN), x = HBAR * Math.cbrt(3 * Math.PI * Math.PI * n) / (m * C), k = Math.pow(m, 4) * Math.pow(C, 5) / (24 * Math.PI * Math.PI * Math.pow(HBAR, 3)), w = Math.sqrt(1 + x * x);
        var P = k * (x < 0.05 ? 1.6 * Math.pow(x, 5) : x * (2 * x * x - 3) * w + 3 * Math.asinh(x)), slope = k * 8 * Math.pow(x, 4) / w * x / 3 / P; // slope: how pressure grows with density, 5/3 slow, 4/3 near light speed
        return { P: P, x: x, v: x / w, slope: slope, n: n };
    };

    // ---------- fast beams ----------
    S.BEAM = { electron: ['Electrons', ME, 0.51099895], positron: ['Positrons', ME, 0.51099895], proton: ['Protons', MP, 938.27209], antiproton: ['Antiprotons', MP, 938.27209] };
    S.beam = function (kind, K, R, amps) { // K: kinetic energy (GeV), R: radius of the ring (m)
        var b = S.BEAM[kind], mc = b[2] / 1000, g = 1 + K / mc, be = Math.sqrt(1 - 1 / (g * g)), pc = g * be * mc, P = QE * QE * C / (6 * Math.PI * EPS * R * R) * Math.pow(be * g, 4), turn = 2 * Math.PI * R / (be * C), N = amps * turn / QE;
        return { gamma: g, beta: be, slow: 1 / (g * g * (1 + be)), p: pc, E: K + mc, B: pc / (0.299792458 * R), one: P, perTurn: P * turn / QE, N: N, watts: P * N, light: 1.5 * HBAR * C * g * g * g / R / QE, turn: turn }; // light: energy of its typical photon (eV)
    };

    // ---------- the vacuum, and negative mass ----------
    S.casimir = function (d) { var k = Math.PI * Math.PI * HBAR * C / Math.pow(d, 4); return { P: k / 240, u: -k / 720 }; }; // pull (Pa) and energy density (J/m3) between two metal plates d metres apart
    // speeds after h seconds of gravity. list: { m, x, y, vx, vy }. A negative mass falls toward a positive one, but pushes it away
    S.pull = function (list, h) {
        list.map(function (a) {
            var ax = 0, ay = 0; list.forEach(function (b) { if (a === b) return; var dx = b.x - a.x, dy = b.y - a.y, d2 = Math.max(0.0025, dx * dx + dy * dy), k = S.G * b.m / (d2 * Math.sqrt(d2)); ax += k * dx; ay += k * dy; }); return [ax, ay];
        }).forEach(function (q, i) { list[i].vx += q[0] * h; list[i].vy += q[1] * h; });
    };

    // ---------- in the circuit ----------
    var EL = root.ElecSolver; if (!EL) return;
    var load = function (q, t) { // magnets and cavities: as much current as its volts drive. q.watts: what it takes at its rated volts. q.extra: heat from what hits its walls
        var l = { a: q.a, b: q.b }, g = 1e-9, vv = 0, look = 0; l.set = function (m) { t.g(m, g); };
        return { legs: [l], init: function (s, rated) { rated(Math.max(50, q.p.watts) * 2, 440, 5); vv = 0; q.vin = 0; g = 1e-9; },
            after: function (dt, I, V) {
                var v = V(q.a) - V(q.b); vv += (v - vv) * (1 - Math.exp(-dt / 0.03)); q.vin = Math.abs(vv); look = q.vin;
                var want = Math.max(1e-9, (q.watts || 0) / Math.max(1, q.p.supply * q.p.supply)); if (Math.abs(want - g) > want * 0.004) g += (want - g) * (1 - Math.exp(-dt / 0.02));
                return { v: v, i: I(l), heat: Math.abs(v * I(l)) + (q.extra || 0) };
            }, why: function (si, of) { return q.extra > 1 ? 'antimatter hit its walls' : si(look, 'V') + ' applied' + of(si(q.p.supply, 'V')); } };
    };
    ['penning', 'ioffe', 'ring'].forEach(function (k) { EL.LEGS[k] = load; });
    EL.LEGS.exoengine = function (q, t) { return EL.LEGS.bench(q, t); }; // steady volts, as much current as the annihilation pays for
})(typeof window === 'undefined' ? globalThis : window);
