/* Xuan CAD magnetism, part 1: the physics, in SI units and without any drawing.
   A magnetized body is kept as its magnetic moment m (A m2), held as pole strength q (A m) on its faces: north +, south -.
   Far away that is exactly the dipole field, close by it follows the shape of the magnet. Everything lies in the plane of the paper. */
(function (root) {
    'use strict';
    var S = root.MagSolver = {}, MU0 = S.MU0 = 4e-7 * Math.PI, K = MU0 / (4 * Math.PI);
    // mu: relative permeability, sat: most flux density (T), br: remanence of a permanent magnet (T), curie: K, sigma: 1/ohm m
    S.MATERIALS = {
        n52: { name: 'Neodymium N52', type: 'hard', br: 1.48, mu: 1.05, curie: 583, dens: 7500, sigma: 6.7e5, color: '#c9d1da' },
        ferrite: { name: 'Ferrite (ceramic)', type: 'hard', br: 0.4, mu: 1.1, curie: 723, dens: 4900, sigma: 1e-4, color: '#5a5f68' },
        iron: { name: 'Soft iron', type: 'soft', mu: 3500, sat: 2.1, curie: 1043, dens: 7870, sigma: 1e7, color: '#8b95a1' },
        steel: { name: 'Silicon steel', type: 'soft', mu: 4000, sat: 2.0, curie: 1013, dens: 7650, sigma: 2e6, color: '#9fb0c4' },
        copper: { name: 'Copper', type: 'weak', mu: 0.99999, dens: 8960, sigma: 1 / 1.68e-8, color: '#d98a4b' },
        aluminum: { name: 'Aluminum', type: 'weak', mu: 1.00002, dens: 2700, sigma: 1 / 2.65e-8, color: '#c5ced8' },
        gold: { name: 'Gold', type: 'weak', mu: 0.99999, dens: 19300, sigma: 1 / 2.44e-8, color: '#f0c040' }
    };
    // flux density in a core: grows with H, then bends off at saturation
    S.coreB = function (mat, H) { var m = S.MATERIALS[mat]; return !m || m.type !== 'soft' ? MU0 * H : MU0 * H + m.sat * Math.tanh(MU0 * (m.mu - 1) * H / m.sat); };
    S.dipole = function (m, R) { // field of a small magnet m at R
        var d = Math.hypot(R.x, R.y), k = m.x * R.x + m.y * R.y, a = 3 * k / Math.pow(d, 5), b = 1 / Math.pow(d, 3); return { x: K * (a * R.x - b * m.x), y: K * (a * R.y - b * m.y) };
    };

    /* a block: a box in its own body's frame. o = { x, y: middle, w, h, d: size, u: angle of its own x axis, V: volume, mat }
       m is its moment along its own axes. Poles sit a little inside the faces so that touching magnets never meet point on point. */
    S.block = function (o) { var n = 1 / o.w + 1 / o.h + 1 / o.d; o.m = { x: 0, y: 0 }; o.nx = o.nx || 1 / o.w / n; o.ny = o.ny || 1 / o.h / n; o.poles = []; return o; };
    S.setPoles = function (b) { // from b.m to pole strengths, in the body's frame
        var out = b.poles; out.length = 0;
        var face = function (m, len, wide, along) {
            if (Math.abs(m) < 1e-12) return;
            var inset = Math.min(0.12 * len, 0.3 * wide), n = Math.max(2, Math.min(4, Math.round(wide / len * 2) + 1)), q = m / (len - 2 * inset) / n;
            for (var i = 0; i < n; i++) for (var s = -1; s < 2; s += 2) {
                var a = s * (len / 2 - inset), t = ((i + 0.5) / n - 0.5) * wide, x = along ? a : t, y = along ? t : a, c = Math.cos(b.u), v = Math.sin(b.u);
                out.push({ x: b.x + x * c - y * v, y: b.y + x * v + y * c, q: s * q, e: inset * 0.6 });
            }
        };
        face(b.m.x, b.w, b.h, true); face(b.m.y, b.h, b.w, false);
        return out;
    };
    // field at p from poles that are already in world positions (list of { x, y, q, e })
    S.poleField = function (list, x, y, out) {
        for (var i = 0; i < list.length; i++) { var p = list[i], dx = x - p.x, dy = y - p.y, r2 = dx * dx + dy * dy + p.e * p.e, k = K * p.q / (r2 * Math.sqrt(r2)); out.x += k * dx; out.y += k * dy; }
        return out;
    };
    // a round coil seen from the side, as short straight pieces in 3D (Biot-Savart), for 1 ampere. axis: its own y axis
    S.loops = function (radius, length, turns) {
        var segs = [], n = 16, rows = 7;
        for (var r = 0; r < rows; r++) for (var i = 0; i < n; i++) {
            var a = 2 * Math.PI * i / n, b = 2 * Math.PI * (i + 1) / n, y = ((r + 0.5) / rows - 0.5) * length;
            // seen from above (+y) the current turns counter-clockwise, so the field inside points along +y
            segs.push({ x: radius * Math.cos((a + b) / 2), y: y, z: -radius * Math.sin((a + b) / 2), dx: radius * (Math.cos(b) - Math.cos(a)), dz: -radius * (Math.sin(b) - Math.sin(a)), n: turns / rows });
        }
        return { segs: segs, soft: Math.pow(radius * 0.12, 2) };
    };
    S.loopField = function (coil, x, y, out) { // in the coil's own frame
        for (var i = 0; i < coil.segs.length; i++) {
            var s = coil.segs[i], rx = x - s.x, ry = y - s.y, rz = -s.z, r2 = rx * rx + ry * ry + rz * rz + coil.soft, k = K * s.n / (r2 * Math.sqrt(r2));
            out.x += k * -s.dz * ry; out.y += k * (s.dz * rx - s.dx * rz); // dl x R
        }
        return out;
    };
    S.wireField = function (I, dx, dy, soft, out) { var r2 = dx * dx + dy * dy + soft, k = MU0 * I / (2 * Math.PI * r2); out.x -= k * dy; out.y += k * dx; return out; }; // current out of the paper
    // how a soft or weak material answers a field B (along its own axes): its moment, held back by its shape and by saturation
    S.induced = function (b, mat, B, hot) {
        var m = S.MATERIALS[mat], chi = hot ? 0 : m.mu - 1, x = chi / (1 + b.nx * chi) * B.x, y = chi / (1 + b.ny * chi) * B.y, t = Math.hypot(x, y), k = b.V / MU0;
        if (m.sat && t > 1e-15) k *= m.sat * Math.tanh(t / m.sat) / t;
        return { x: x * k, y: y * k };
    };
    S.EDDY = 0.25;
})(typeof window === 'undefined' ? globalThis : window);
