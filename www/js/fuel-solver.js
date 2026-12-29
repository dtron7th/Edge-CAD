/* Xuan CAD fuels, part 1: the fuel list and the physics of fire, without any drawing. SI units, temperatures in Celsius.
   d: density (kg/m3), e: energy (MJ/kg). Numbers come from the "Fuel Database for CAD App" list; `est` names the ones that list
   leaves out (d, e), which are typical handbook values. flash: gives off enough vapor for a flame, auto: lights by itself.
   burn: how fast a big open surface burns (kg/m2 s), kb: how quickly a wider pool reaches that rate, rad: part of the heat that shines out,
   soot 0 to 1, look: color of the flame, co2: kg for each MJ, light: seconds a match takes, run: how fast fire crosses the surface (m/s) */
(function (root) {
    'use strict';
    var S = root.FuelSolver = {}, SIG = 5.670374e-8;
    S.GROUPS = ['Solid fuels', 'Liquid fossil fuels', 'Alcohols, biofuels and synthetics', 'Gas fuels', 'Nuclear fuels'];
    var F = S.FUELS = {}, add = function (g, state, base, list) { list.forEach(function (r) { F[r[0]] = Object.assign({ group: g, state: state }, base, { name: r[1], d: r[2], e: r[3], color: r[4] }, r[5] || {}); }); };
    var WOOD = { flash: 300, auto: 410, burn: 0.013, light: 3, run: 0.004, soot: 0.35, rad: 0.3, look: 'orange', co2: 0.112, kb: 9 }, COAL = { flash: 350, auto: 460, burn: 0.01, light: 9, run: 0.001, soot: 0.4, rad: 0.35, look: 'ember', co2: 0.095, kb: 9 };
    add(0, 'solid', WOOD, [
        ['hardwood', 'Hardwood (air-dried)', 600, 14.5, '#8a5a34'], ['softwood', 'Softwood (air-dried)', 475, 15.5, '#c08d58', { burn: 0.015, light: 2 }],
        ['pellets', 'Wood pellets', 720, 18.6, '#b58450'], ['sawdust', 'Sawdust (kiln-dry)', 144, 18.5, '#d9b27c', { burn: 0.018, light: 1, run: 0.01 }],
        ['charcoal', 'Charcoal', 400, 29, '#2c2c2e', { look: 'ember', soot: 0.03, burn: 0.007, light: 6, flash: 340, run: 0.001 }], ['peat', 'Peat (air-dried)', 640, 11.5, '#4d3a2a', { look: 'ember', burn: 0.006, light: 5, soot: 0.6, co2: 0.106 }]]);
    add(0, 'solid', COAL, [
        ['lignite', 'Lignite coal', 1250, 16.5, '#4a3b31', { est: 'd', light: 7, co2: 0.101 }], ['subbit', 'Sub-bituminous coal', 1300, 20.1, '#35302e', { est: 'd', co2: 0.097 }], ['bitcoal', 'Bituminous coal', 1350, 28.45, '#26262a', { est: 'd', soot: 0.7 }],
        ['anthracite', 'Anthracite coal', 1400, 33, '#1d2026', { light: 14, soot: 0.05, auto: 600, flash: 500, burn: 0.007, co2: 0.098 }], ['coke', 'Coal coke', 900, 28.8, '#55585e', { est: 'd', light: 16, soot: 0.03, auto: 650, flash: 550, burn: 0.008, co2: 0.107 }], ['petcoke', 'Petroleum coke', 1100, 32, '#2f3238', { est: 'de', light: 18, auto: 600, flash: 520, co2: 0.097 }],
        ['corn', 'Corn and cobs', 720, 18.95, '#e3b63e', { est: 'd', look: 'orange', light: 4, co2: 0.1, flash: 290, auto: 400, burn: 0.011 }], ['rubber', 'Pelletized rubber', 650, 37.2, '#222428', { est: 'd', look: 'orange', soot: 1, light: 5, burn: 0.03, co2: 0.085, run: 0.004 }], ['plastic', 'Plastics (general)', 950, 44.2, '#6fa8dc', { est: 'd', look: 'orange', soot: 0.85, light: 4, burn: 0.026, co2: 0.075, flash: 340, auto: 430, run: 0.004 }]]);
    var OIL = { flash: 55, auto: 230, burn: 0.045, light: 3, run: 0.05, soot: 0.8, rad: 0.3, look: 'yellow', co2: 0.074, kb: 2.1 };
    add(1, 'liquid', OIL, [
        ['gasoline', 'Gasoline', 750, 44.4, '#e8b84a', { flash: -43, light: 0.4, auto: 280, burn: 0.055, run: 1.5, soot: 0.65, co2: 0.071 }], ['avgas', 'Aviation gasoline', 715, 46.8, '#5aa9e6', { est: 'd', flash: -46, light: 0.4, auto: 440, burn: 0.055, run: 1.5, soot: 0.6, co2: 0.07 }],
        ['diesel', 'Diesel (#2)', 840, 43.4, '#d99a3d'], ['kerosene', 'Kerosene', 800, 47, '#f0dfa8', { est: 'd', flash: 38, auto: 210, burn: 0.039, kb: 3.5, light: 2 }], ['jet', 'Jet-A / JP-8', 809, 43.2, '#efe3b4', { flash: 38, auto: 210, burn: 0.051, kb: 3.6, light: 2 }],
        ['oil2', 'Heating oil (#2)', 850, 45.4, '#c0453b', { est: 'd' }], ['oil4', 'Fuel oil #4', 900, 44.9, '#5b3d22', { est: 'd', flash: 60, auto: 260, burn: 0.038, light: 5 }], ['oil6', 'Heavy fuel oil #6', 950, 41.4, '#241c17', { flash: 66, auto: 407, burn: 0.035, kb: 1.7, light: 8, soot: 1, co2: 0.078 }],
        ['naphtha', 'Naphtha', 720, 48.4, '#e9e2c0', { est: 'd', flash: -20, light: 0.4, auto: 230, burn: 0.06, run: 1.2, soot: 0.6 }], ['wasteoil', 'Used oil', 890, 41.2, '#2e2417', { est: 'd', flash: 150, auto: 350, burn: 0.035, light: 9, soot: 1 }]]);
    add(2, 'liquid', OIL, [
        ['ethanol', 'Ethanol (E100)', 790, 27, '#dfeefc', { flash: 13, light: 0.4, auto: 365, burn: 0.022, kb: 100, run: 0.8, soot: 0.04, rad: 0.18, look: 'blue', co2: 0.071 }], ['methanol', 'Methanol', 790, 20, '#d5f0f2', { flash: 11, light: 0.4, auto: 464, burn: 0.02, kb: 100, run: 0.8, soot: 0, rad: 0.16, look: 'paleblue', co2: 0.069 }],
        ['biodiesel', 'Biodiesel (B100)', 877, 37.4, '#e2ad33', { flash: 130, auto: 260, burn: 0.036, light: 6, soot: 0.45, co2: 0.076 }], ['hvo', 'Renewable diesel', 780, 44.2, '#eef3e0', { est: 'd', flash: 61, auto: 204, soot: 0.5, co2: 0.071 }], ['svo', 'Vegetable or cooking oil', 920, 36.4, '#e5c23c', { est: 'd', flash: 315, auto: 400, burn: 0.03, light: 14, soot: 0.5, co2: 0.077 }],
        ['liquor', 'Black liquor', 1400, 12, '#1e1712', { est: 'de', flash: 300, auto: 450, burn: 0.01, light: 20, soot: 0.5, co2: 0.095, look: 'orange' }], ['ome', 'Oxymethylene ethers', 1057, 19.3, '#cfe3f5', { flash: 60, auto: 235, burn: 0.03, soot: 0.02, rad: 0.18, look: 'blue', co2: 0.08 }]]);
    var GAS = { flash: -200, auto: 540, burn: 0.08, light: 0, run: 4, soot: 0.12, rad: 0.2, look: 'gas', co2: 0.056, kb: 1.1 };
    add(3, 'gas', GAS, [
        ['natgas', 'Natural gas', 0.8, 46.9, '#9ecbff', { est: 'd' }], ['methane', 'Methane', 0.72, 49.9, '#a8d4ff', { co2: 0.055 }], ['propane', 'Propane gas', 2.02, 46.3, '#c4c8ff', { auto: 470, burn: 0.099, kb: 1.4, soot: 0.3, rad: 0.28, co2: 0.065 }], ['butane', 'Butane gas', 2.67, 46.2, '#cdbfff', { auto: 405, burn: 0.078, kb: 2.7, soot: 0.35, rad: 0.28, co2: 0.066 }], ['ethane', 'Ethane', 1.36, 46.7, '#b5ccff', { auto: 515, soot: 0.2, co2: 0.062 }],
        ['hydrogen', 'Hydrogen gas', 0.089, 121, '#c9f3ff', { auto: 585, burn: 0.017, kb: 6.1, soot: 0, rad: 0.12, look: 'ghost', co2: 0 }], ['biogas', 'Biogas or landfill gas', 1.15, 17.9, '#b9dfb0', { est: 'd', auto: 650, soot: 0.03, look: 'blue', co2: 0.1 }], ['cokegas', 'Coke oven gas', 0.45, 49.6, '#d2c7b0', { est: 'd', auto: 560, look: 'blue', co2: 0.044 }],
        ['bfgas', 'Blast furnace gas', 1.25, 2.74, '#b8b4ad', { est: 'd', auto: 630, look: 'blue', soot: 0, co2: 0.26 }], ['refgas', 'Refinery fuel gas', 0.85, 46, '#d8cfa2', { est: 'de', co2: 0.058 }], ['acetylene', 'Acetylene', 1.1, 48.2, '#ffd9a8', { est: 'de', auto: 305, soot: 0.9, rad: 0.3, look: 'yellow', co2: 0.07 }]]);
    add(3, 'liquid', GAS, [ // the same gases, cold or under pressure
        ['lng', 'Liquefied natural gas (LNG)', 450, 49.4, '#bfe0ff', { est: 'd', burn: 0.078 }], ['lpg', 'Liquid propane (LPG)', 500, 46.3, '#d6d9ff', { est: 'd', auto: 470, burn: 0.099, kb: 1.4, soot: 0.35, rad: 0.28, co2: 0.065 }], ['lbutane', 'Liquid butane', 580, 46.2, '#dccfff', { est: 'd', auto: 405, burn: 0.078, kb: 2.7, soot: 0.35, rad: 0.28, co2: 0.066 }], ['lh2', 'Liquid hydrogen', 71, 121, '#dff8ff', { est: 'd', auto: 585, burn: 0.017, kb: 6.1, soot: 0, rad: 0.12, look: 'ghost', co2: 0 }]]);
    add(4, 'nuclear', { burn: 0 }, [['uranium', 'Natural uranium (reactor)', 19100, 570e3, '#7fbf5a'], ['thorium', 'Thorium (breeder)', 5400, 79e6, '#9fb0bf'], ['ubreeder', 'Uranium (breeder)', 6300, 810e6, '#5fae7a']]);

    // ---------- amounts ----------
    S.UNITS = { L: ['Liters', 0.001], gal: ['Gallons', 0.003785411784], m3: ['Cubic meters', 1], ft3: ['Cubic feet', 0.028316846592], kg: ['Kilograms', 0, 1], lb: ['Pounds', 0, 0.45359237] };
    S.toVolume = function (k, n, unit) { var u = S.UNITS[unit]; return u[1] ? n * u[1] : n * u[2] / F[k].d; }; // m3
    S.fromVolume = function (k, V, unit) { var u = S.UNITS[unit]; return u[1] ? V / u[1] : V * F[k].d / u[2]; };
    S.facts = function (k, V) { var f = F[k], m = V * f.d, J = m * f.e * 1e6; return { m: m, J: J, co2: f.co2 ? J / 1e6 * f.co2 : 0, air: J / 3e6 }; }; // air: burning any fuel frees about 3 MJ from each kg of air

    // ---------- fire ----------
    S.rate = function (k, area) { // kg/s from an open surface of so many m2. Small pools burn slower, a pile of solids burns on three times its top
        var f = F[k], D = 2 * Math.sqrt(area / Math.PI); return !f.burn ? 0 : f.state === 'solid' ? f.burn * 3 * area : f.burn * (1 - Math.exp(-f.kb * D)) * area;
    };
    S.fire = function (k, area) { // the flame over that surface
        var f = F[k], m = S.rate(k, area), Q = m * f.e * 1e6 * 0.9, D = 2 * Math.sqrt(area / Math.PI), H = Math.max(0.25 * D, 0.235 * Math.pow(Q / 1000, 0.4) - 1.02 * D); // Heskestad
        if (f.look === 'ember') H *= 0.35; return { m: m, Q: Q, H: H, D: D, rad: f.rad * Q };
    };
    S.flux = function (rad, r) { return rad / (4 * Math.PI * Math.max(0.05, r * r)); }; // W/m2 at r metres
    S.reach = function (rad, q) { return Math.sqrt(rad / (4 * Math.PI * q)); }; // how far away it is still q W/m2
    S.warm = function (k, T, q, air, h) { // a surface that a fire shines on: its temperature after h seconds
        var c = { solid: 8e3, liquid: 4e4, gas: 5e3 }[F[k].state] || 5e4, a = T + 273.15, b = air + 273.15, n = Math.max(1, Math.ceil(h / 0.5)), i;
        for (i = 0; i < n; i++) { a += h / n * (0.85 * q - 12 * (a - b) - 0.85 * SIG * (Math.pow(a, 4) - Math.pow(b, 4))) / c; a = Math.max(b - 5, Math.min(1800, a)); } return a - 273.15;
    };

    // ---------- a generator in the circuit ----------
    var EL = root.ElecSolver; if (EL) EL.LEGS.fuelgen = function (q, t) { return EL.LEGS.bench(q, t); };
})(typeof window === 'undefined' ? globalThis : window);
