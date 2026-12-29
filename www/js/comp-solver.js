/* Xuan CAD computing, part 1: the physics of computers. No drawing and no screen here, SI units.
   Chips: P = C V^2 f for every core that works, plus a leak that grows with heat. Heat leaves through a thermal resistance (K/W).
   Heat-up times are shortened to a few seconds, like the electrical parts, so there is something to see. */
(function (root) {
    'use strict';
    var S = root.CompSolver = {}, KB = 1.380649e-23, T0 = 273.15;
    var clamp = S.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
    // what a job asks for, 0 to 1. disk: after the first loading is done
    S.JOBS = {
        idle: { name: 'Idle desktop', cpu: 0.02, gpu: 0.02, ram: 0.03, disk: 0 },
        web: { name: 'Web and office', cpu: 0.2, gpu: 0.06, ram: 0.15, disk: 0.03 },
        game: { name: 'Gaming', cpu: 0.6, gpu: 1, ram: 0.5, disk: 0.1 },
        render: { name: 'Video render', cpu: 1, gpu: 0.35, ram: 0.7, disk: 0.2 },
        ai: { name: 'AI model', cpu: 0.25, gpu: 1, ram: 0.4, disk: 0.05 },
        stress: { name: 'Stress test (everything)', cpu: 1, gpu: 1, ram: 1, disk: 1 }
    };
    S.FILE = 50e9; // bytes loaded at the start: about one big game

    // ---------- processor ----------
    S.LIMIT = 100 + T0; S.TRIP = 115 + T0; // it slows down at 100 C and shuts off at 115 C
    S.cpuPower = function (p, load, k, T) { // k: how far it slows down to stay cool
        var f = p.ghz * (0.2 + 0.8 * Math.min(1, load * 3)) * k, V = 0.7 + Math.max(0, p.volts - 0.7) * f / p.ghz;
        return { ghz: f, volts: V, watts: p.cores * (load * p.nf * V * V * f + 0.9 * V * Math.exp((Math.min(T, 420) - 298) / 60)) }; // nF x GHz = 1
    };
    S.cpuFlops = function (p, ghz) { return p.cores * ghz * 1e9 * 32; }; // two 8-wide multiply-adds each clock
    S.coolerR = function (c) { return c ? 0.14 + 0.16 * Math.pow(1800 / Math.max(100, c.rpm), 0.6) : 9; }; // K/W. A bare chip has almost nothing to give its heat to
    // ---------- graphics card ----------
    S.gpuFlops = function (p, k) { return p.cores * 2 * p.ghz * 1e9 * k; };
    S.gpuPower = function (p, load, k) { return 12 + Math.max(0, p.watts - 12) * load * k * k * k; }; // volts fall with the clock, so watts go with its cube
    S.gpuClock = function (p, watts, load) { return clamp(Math.cbrt((watts - 12) / Math.max(1, (p.watts - 12) * Math.max(0.01, load))), 0.2, 1); }; // the clock some watts can hold
    S.gpuR = function (p) { return 50 / Math.max(5, p.watts); }; // a bigger card has a bigger cooler
    // frames a second: about 60,000 operations for every pixel, and the processor has to prepare each frame
    S.fps = function (gpuFlops, pixels, ghz, mem) { return Math.min(gpuFlops / (pixels * 6e4), ghz * 45 * mem); };
    S.tokens = function (p, k, size) { return (p.vram * 1e9 >= size ? p.vbw * 1e9 : 25e9) / size * k; }; // an AI model is read from memory once for every word piece
    // ---------- memory ----------
    S.ramSpeed = function (p) { return p.mts * 8e6; }; // bytes/s: 64 bits each transfer
    S.ramDelay = function (p) { return 2000 * p.cl / p.mts; }; // ns
    S.ramPower = function (p, load) { return 1 + 3 * load * p.mts / 6000; };
    S.balance = function (flops, bytes) { return clamp(bytes / (flops * 0.05), 0.1, 1); }; // chips wait when memory cannot feed them (the roofline)
    // ---------- storage ----------
    S.seek = function (p) { return p.rpm ? p.seek / 1000 + 30 / p.rpm : p.us * 1e-6; }; // a hard drive waits for its arm and then half a turn
    // ---------- power supply, fans, case ----------
    S.psuIn = function (p, out) { var W = p.watts; return out + (1 - clamp(p.eff, 0.5, 0.99)) * (0.12 * W + 0.5 * out + 0.64 * out * out / W); }; // best near half load
    S.fanFlow = function (rpm) { return 0.012 * rpm / 1200; }; // m3/s for a 120 mm fan in a case. Flow goes with speed, watts with its cube
    S.fanPower = function (rpm) { return 1.8 * Math.pow(rpm / 1200, 3); };
    S.fanNoise = function (rpm) { return 22 + 50 * Math.log10(Math.max(100, rpm) / 1200); };
    S.airRise = function (watts, flow) { return watts / (1.2 * 1005 * (flow + 0.004)); }; // P = m cp dT. A closed case still leaks a little air
    // ---------- limits of nature ----------
    S.landauer = function (T) { return KB * T * Math.LN2; }; // least energy to erase one bit, J
    S.ease = function (v, to, h, tau) { return to + (v - to) * Math.exp(-h / tau); };

    // ---------- in the circuit: a load that draws the watts it is told (q.watts), and the power supply ----------
    var EL = root.ElecSolver; if (!EL) return;
    var AC = { monitor: 1, rack: 1 };
    var load = function (q, t) {
        var l = { a: q.a, b: q.b }, g = 1e-9, vv = 0, ac = AC[q.kind], top = ac ? 270 : 15;
        l.set = function (m) { t.g(m, g); }; q.watts = 0; q.vin = 0;
        return { legs: [l], init: function (s, rated) { rated(100, 440, 1); g = 1e-9; vv = 0; q.vin = 0; },
            after: function (dt, I, V) {
                var v = V(q.a) - V(q.b), i = I(l); vv += ((ac ? v * v : v) - vv) * (1 - Math.exp(-dt / (ac ? 0.05 : 0.01))); q.vin = ac ? Math.sqrt(Math.max(0, vv)) : vv;
                var want = q.watts > 0 && q.vin > (ac ? 60 : 6) ? q.watts / (q.vin * q.vin) : 1e-9; if (Math.abs(want - g) > g * 0.004) g += (want - g) * (1 - Math.exp(-dt / 0.02)); if (Math.abs(want - g) < want * 0.004) g = want;
                return { v: v, i: i, heat: Math.abs(q.vin) > top ? 1e7 : 0 };
            }, why: function (si, of) { return si(ac ? q.s.vk / Math.SQRT2 : q.s.vk, 'V') + ' applied' + of(ac ? '120 or 240V' : '12V'); } };
    };
    ['mobo', 'gpu', 'hdd', 'ssd', 'casefan', 'monitor', 'rack'].forEach(function (k) { EL.LEGS[k] = load; });
    EL.LEGS.outlet = function (q, t) { return EL.LEGS.bench(q, t); };
    EL.LEGS.psu = function (q, t) { // L, N, +, -: mains to a steady 12 V
        var n = q.n, li = { a: n[0], b: n[1] }, lo = { a: n[2], b: n[3] }, g = 1e-9, vv = 0, P = 0, top = 0, over = 0, on = false;
        li.set = function (m) { t.g(m, g); }; lo.set = function (m) { if (on) t.v(m, 12.05, 0.002); else t.g(m, 1e-6); };
        return { legs: [li, lo], init: function (s, rated) { rated(100, 440, 3); vv = P = over = 0; on = false; q.tripped = false; g = 1e-9; },
            after: function (dt, I, V) {
                var vi = V(n[0]) - V(n[1]), v = V(n[2]) - V(n[3]), i = I(lo), ev = null; top = Math.max(Math.abs(vi), top * 0.9995); vv += (vi * vi - vv) * (1 - Math.exp(-dt / 0.05)); q.vin = Math.sqrt(vv);
                P += (Math.max(0, on ? -v * i : 0) - P) * (1 - Math.exp(-dt / 0.02));
                if (on && q.vin < 80) on = false; else if (!on && !q.tripped && q.vin > 95) on = true;
                over = P > q.p.watts * 1.2 ? over + dt : 0; if (over > (P > q.p.watts * 3 ? 0.02 : 0.3)) { on = false; q.tripped = true; over = 0; ev = 'switched itself off: ' + Math.round(P) + 'W asked for (Rated: ' + q.p.watts + 'W). Tap it to reset'; P = 0; }
                q.out = P; q.pin = on ? S.psuIn(q.p, P) : 0; q.on = on; var want = on ? q.pin / Math.max(1, vv) : 1e-9; if (Math.abs(want - g) > want * 0.004) g += (want - g) * Math.min(1, dt / 0.03);
                return { v: v, i: i, heat: q.vin > 270 ? 1e7 : 0, event: ev };
            }, why: function (si, of) { return si(top / Math.SQRT2, 'V') + ' applied' + of('120 or 240V'); } };
    };
})(typeof window === 'undefined' ? globalThis : window);
