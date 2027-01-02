/* Xuan CAD — particle library, emitters and the particle simulation (Powder Game style).
   Molecules are built in the Chemistry window, exported to the drawing's particle library (doc.particles),
   dragged from the Particles side panel into the drawing as emitter points, then simulated on a grid
   with real densities, heat capacities, melting / boiling points, combustion and reaction enthalpies. */
(function () {
    var A = window.EdgeCAD, D = window.CHEMDATA, PS = A.particleSim = {};
    var TAU = Math.PI * 2, T0 = 293.15;
    var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
    var hex = function (c) { c = (c || '#ffffff').replace('#', ''); if (c.length === 3) c = c.replace(/./g, '$&$&'); var n = parseInt(c, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };

    // ================= units =================
    // volume units: [id, label, cubic metres]
    PS.UNITS = {
        metric: [['nm3', 'nm³ (cubic nanometre)', 1e-27], ['um3', 'µm³ (cubic micrometre)', 1e-18], ['pL', 'pL (picolitre)', 1e-15], ['nL', 'nL (nanolitre)', 1e-12], ['uL', 'µL (microlitre)', 1e-9],
            ['mm3', 'mm³', 1e-9], ['mL', 'mL (millilitre)', 1e-6], ['cm3', 'cm³', 1e-6], ['cL', 'cL (centilitre)', 1e-5], ['dL', 'dL (decilitre)', 1e-4], ['L', 'L (litre)', 1e-3], ['m3', 'm³ (cubic metre)', 1]],
        us: [['minim', 'minim', 6.1611519921875e-8], ['dash', 'dash', 6.16115199e-7], ['tsp', 'teaspoon', 4.92892159375e-6], ['tbsp', 'tablespoon', 1.478676478125e-5], ['floz', 'fluid ounce', 2.95735295625e-5],
            ['cup', 'cup', 2.365882365e-4], ['pt', 'pint', 4.73176473e-4], ['qt', 'quart', 9.46352946e-4], ['gal', 'gallon', 3.785411784e-3], ['bbl', 'barrel (oil, 42 gal)', 0.158987294928],
            ['in3', 'cubic inch', 1.6387064e-5], ['ft3', 'cubic foot', 0.028316846592], ['yd3', 'cubic yard', 0.764554857984], ['acft', 'acre-foot', 1233.48183754752]],
        imperial: [['minim', 'minim', 5.91938802083e-8], ['fldr', 'fluid drachm', 3.5516328125e-6], ['floz', 'fluid ounce', 2.84130625e-5], ['gill', 'gill', 1.420653125e-4], ['pt', 'pint', 5.6826125e-4],
            ['qt', 'quart', 1.1365225e-3], ['gal', 'gallon', 4.54609e-3], ['pk', 'peck', 9.09218e-3], ['bu', 'bushel', 3.636872e-2], ['in3', 'cubic inch', 1.6387064e-5], ['ft3', 'cubic foot', 0.028316846592]]
    };
    PS.SYSTEMS = [['metric', 'Metric (SI)'], ['us', 'US customary'], ['imperial', 'Imperial (UK)']];
    PS.unit = function (sys, id) { var l = PS.UNITS[sys] || PS.UNITS.metric; return l.filter(function (u) { return u[0] === id; })[0] || null; };
    var TEMPU = { C: ['°C', function (k) { return k - 273.15; }, function (v) { return v + 273.15; }], F: ['°F', function (k) { return (k - 273.15) * 9 / 5 + 32; }, function (v) { return (v - 32) * 5 / 9 + 273.15; }], K: ['K', function (k) { return k; }, function (v) { return v; }] };
    PS.fmtT = function (k, u) { var t = TEMPU[u || defTempU()]; return (Math.round(t[1](k) * 10) / 10) + ' ' + t[0]; };
    var defTempU = function () { return A.settings.pTemp || (A.settings.pSys === 'us' ? 'F' : 'C'); };

    // ================= species (real material data) =================
    // ph: 0 static solid, 1 powder, 2 liquid, 3 gas, 4 fire / hot gas.  rho kg/m³, cp J/(kg·K), k = conduction (0..0.24, sped up),
    // temperatures in kelvin; latent = latent heat as kelvin of the cell's own heat (L / cp).
    var S = {};
    var sp = function (key, o) { o.key = key; o.col = hex(o.c); S[key] = o; return o; };
    sp('air', { name: 'Air', c: '#000000', ph: 3, rho: 1.204, cp: 1005, k: 0.03 });
    sp('wall', { name: 'Drawing (wall)', c: '#9aa0a6', ph: 0, rho: 2500, cp: 900, k: 0.05 });
    sp('sand', { name: 'Sand (SiO₂)', c: '#d9c38a', ph: 1, rho: 1600, cp: 830, k: 0.03, melt: 1986, meltTo: 'lava', latent: 170 });
    sp('stone', { name: 'Stone', c: '#8a8a8a', ph: 1, rho: 2600, cp: 790, k: 0.04, melt: 1473, meltTo: 'lava', latent: 500 });
    sp('lava', { name: 'Lava (molten rock)', c: '#ff5a14', ph: 2, rho: 2600, cp: 1000, k: 0.05, T: 1473, freeze: 1000, freezeTo: 'stone', latent: 400, visc: 0.15 });
    sp('water', { name: 'Water (H₂O)', c: '#2f7fe0', ph: 2, rho: 1000, cp: 4186, k: 0.06, freeze: 273.15, freezeTo: 'ice', boil: 373.15, boilTo: 'steam', latent: 80, latentB: 539, expand: 0.3 });
    sp('saltwater', { name: 'Salt water', c: '#4a8fd8', ph: 2, rho: 1025, cp: 3990, k: 0.06, freeze: 271.2, freezeTo: 'ice', boil: 373.8, boilTo: 'steam', latent: 80, latentB: 539, expand: 0.3, leaves: 'salt' });
    sp('ice', { name: 'Ice', c: '#bfe6ff', ph: 0, rho: 917, cp: 2100, k: 0.1, T: 263.15, melt: 273.15, meltTo: 'water', latent: 159 });
    sp('snow', { name: 'Snow', c: '#f4f8ff', ph: 1, rho: 120, cp: 2100, k: 0.02, T: 268.15, melt: 273.15, meltTo: 'water', latent: 159, slide: 0.15 });
    sp('steam', { name: 'Steam (water vapour)', c: '#d8e4ee', ph: 3, rho: 0.6, cp: 2010, k: 0.02, T: 383.15, cond: 372, condTo: 'water', alpha: 0.5 });
    sp('oil', { name: 'Oil (kerosene)', c: '#6b4a12', ph: 2, rho: 810, cp: 2010, k: 0.03, ign: 483, flame: 1300, fuel: 0.02, heat: 120, boil: 573, boilTo: 'smoke', latentB: 120 });
    sp('ethanol', { name: 'Ethanol', c: '#cfe8ff', ph: 2, rho: 789, cp: 2440, k: 0.03, ign: 638, flame: 1200, fuel: 0.05, heat: 100, flameC: '#5aa0ff', boil: 351.4, boilTo: 'ethanolgas', latentB: 350, expand: 0.6, alpha: 0.6 });
    sp('ethanolgas', { name: 'Ethanol vapour', c: '#cfe8ff', ph: 3, rho: 1.59, cp: 1420, k: 0.02, cond: 350, condTo: 'ethanol', ign: 638, flame: 1500, fuel: 1, heat: 200, boom: 0.4, alpha: 0.3 });
    sp('fire', { name: 'Fire', c: '#ff8a1c', ph: 4, rho: 0.3, cp: 1100, k: 0.12, T: 1300, life: [0.25, 0.8], dieTo: 'smoke', dieP: 0.25 });
    sp('blast', { name: 'Fireball', c: '#ffc24a', ph: 4, rho: 0.25, cp: 1100, k: 0.12, T: 2400, life: [0.25, 0.7], dieTo: 'smoke', dieP: 0.4, spawnP: 0.5 });
    sp('smoke', { name: 'Smoke', c: '#5a5a5a', ph: 3, rho: 0.95, cp: 1000, k: 0.02, T: 450, life: [2, 5], alpha: 0.7 });
    sp('spark', { name: 'Spark', c: '#ffd96a', ph: 1, rho: 7874, cp: 450, k: 0.08, T: 1800, life: [0.3, 1.0] });
    sp('iron', { name: 'Iron (Fe)', c: '#9aa3ad', ph: 0, rho: 7874, cp: 449, k: 0.22, melt: 1811, meltTo: 'moltenfe', latent: 600 });
    sp('ironpowder', { name: 'Iron filings (Fe)', c: '#8d939b', ph: 1, rho: 7874, cp: 449, k: 0.18, melt: 1811, meltTo: 'moltenfe', latent: 600 });
    sp('moltenfe', { name: 'Molten iron', c: '#ffb02e', ph: 2, rho: 6980, cp: 820, k: 0.2, T: 1900, freeze: 1811, freezeTo: 'ironpowder', latent: 300, visc: 0.3 });
    sp('rust', { name: 'Rust (Fe₂O₃)', c: '#9b3d1e', ph: 1, rho: 5240, cp: 650, k: 0.03 });
    sp('salt', { name: 'Salt (NaCl)', c: '#f1f1f1', ph: 1, rho: 2160, cp: 880, k: 0.04, melt: 1074, meltTo: 'moltensalt', latent: 550 });
    sp('moltensalt', { name: 'Molten salt', c: '#ffcf8a', ph: 2, rho: 1556, cp: 1000, k: 0.05, T: 1100, freeze: 1074, freezeTo: 'salt', latent: 450 });
    sp('sodium', { name: 'Sodium (Na)', c: '#c9ccd1', ph: 1, rho: 968, cp: 1230, k: 0.14, melt: 370.9, meltTo: 'liqna', latent: 92, alkali: 1 });
    sp('liqna', { name: 'Liquid sodium', c: '#d6d9de', ph: 2, rho: 927, cp: 1380, k: 0.14, freeze: 370.9, freezeTo: 'sodium', latent: 92, alkali: 1 });
    sp('lye', { name: 'Lye solution (NaOH)', c: '#e2f0ff', ph: 2, rho: 1100, cp: 3900, k: 0.06, boil: 380, boilTo: 'steam', latentB: 500, base: 1, alpha: 0.75 });
    sp('acid', { name: 'Sulfuric acid (H₂SO₄)', c: '#c6f04a', ph: 2, rho: 1830, cp: 1340, k: 0.05, acid: 1, boil: 610, boilTo: 'smoke', latentB: 400 });
    sp('chlorine', { name: 'Chlorine gas (Cl₂)', c: '#b8d84a', ph: 3, rho: 3.2, cp: 480, k: 0.01, alpha: 0.55 });
    sp('hydrogen', { name: 'Hydrogen (H₂)', c: '#dfe8ff', ph: 3, rho: 0.0899, cp: 14300, k: 0.05, ign: 773, flame: 2400, fuel: 1, heat: 300, boom: 0.6, burnTo: 'steam', alpha: 0.35 });
    sp('oxygen', { name: 'Oxygen (O₂)', c: '#9ec9ff', ph: 3, rho: 1.429, cp: 918, k: 0.01, oxid: 1, alpha: 0.3 });
    sp('nitrogen', { name: 'Nitrogen (N₂)', c: '#a9b4ff', ph: 3, rho: 1.251, cp: 1040, k: 0.01, alpha: 0.25 });
    sp('co2', { name: 'Carbon dioxide (CO₂)', c: '#c7c7c7', ph: 3, rho: 1.977, cp: 840, k: 0.01, ext: 1, alpha: 0.35 });
    sp('methane', { name: 'Methane (CH₄)', c: '#c8f0c8', ph: 3, rho: 0.657, cp: 2220, k: 0.02, ign: 853, flame: 2200, fuel: 1, heat: 280, boom: 0.45, burnTo: 'co2', alpha: 0.35 });
    sp('ammonia', { name: 'Ammonia (NH₃)', c: '#e8ffd8', ph: 3, rho: 0.73, cp: 2060, k: 0.02, alpha: 0.3 });
    sp('coal', { name: 'Carbon / coal (C)', c: '#2b2b2b', ph: 1, rho: 1500, cp: 710, k: 0.04, ign: 973, flame: 1500, fuel: 0.006, heat: 160, burnTo: 'co2' });
    sp('wood', { name: 'Wood', c: '#8a5a2b', ph: 0, rho: 600, cp: 1700, k: 0.02, ign: 573, flame: 1200, fuel: 0.004, heat: 120, burnTo: 'coal' });
    sp('gunpowder', { name: 'Gunpowder', c: '#5c5c5c', ph: 1, rho: 1700, cp: 1000, k: 0.03, det: 700, power: 4 });
    sp('c4', { name: 'C-4 explosive', c: '#e8e0c8', ph: 0, rho: 1720, cp: 1000, k: 0.03, det: 500, power: 30 });
    sp('nitro', { name: 'Nitroglycerin', c: '#e8f5b0', ph: 2, rho: 1600, cp: 1300, k: 0.03, det: 491, detP: 3, power: 22 });
    sp('mercury', { name: 'Mercury (Hg)', c: '#c0c6cc', ph: 2, rho: 13534, cp: 140, k: 0.15, freeze: 234.3, freezeTo: 'mercurysolid', latent: 82, boil: 629.9, boilTo: 'hgvapor', latentB: 2100 });
    sp('mercurysolid', { name: 'Solid mercury', c: '#d7dce0', ph: 0, rho: 14190, cp: 140, k: 0.15, melt: 234.3, meltTo: 'mercury', latent: 82 });
    sp('hgvapor', { name: 'Mercury vapour', c: '#c0c6cc', ph: 3, rho: 7.0, cp: 104, k: 0.02, cond: 629, condTo: 'mercury', alpha: 0.3 });
    sp('bromine', { name: 'Bromine (Br₂)', c: '#8a1d0f', ph: 2, rho: 3102, cp: 474, k: 0.02, boil: 332, boilTo: 'brgas', latentB: 63 });
    sp('brgas', { name: 'Bromine vapour', c: '#b5502f', ph: 3, rho: 7.59, cp: 230, k: 0.01, cond: 331, condTo: 'bromine', alpha: 0.55 });
    sp('peroxide', { name: 'Hydrogen peroxide (H₂O₂)', c: '#dff6ff', ph: 2, rho: 1450, cp: 2620, k: 0.05, decomp: 423, alpha: 0.7 });
    sp('sugar', { name: 'Sugar (C₆H₁₂O₆)', c: '#fbf7ee', ph: 1, rho: 1590, cp: 1240, k: 0.03, melt: 459, meltTo: 'caramel', latent: 100 });
    sp('caramel', { name: 'Caramel', c: '#b5651d', ph: 2, rho: 1500, cp: 1500, k: 0.03, T: 470, visc: 0.1, ign: 640, flame: 1100, fuel: 0.01, heat: 80 });
    sp('glass', { name: 'Glass', c: '#a8d8d8', ph: 0, rho: 2500, cp: 840, k: 0.05, melt: 1673, meltTo: 'lava', latent: 300, alpha: 0.6 });
    sp('magnesium', { name: 'Magnesium (Mg)', c: '#d8d8d0', ph: 1, rho: 1738, cp: 1020, k: 0.15, ign: 746, flame: 3100, flameC: '#ffffff', fuel: 0.02, heat: 400, burnTo: 'smoke' });
    sp('phosphorus', { name: 'White phosphorus (P)', c: '#f3f0c0', ph: 1, rho: 1823, cp: 770, k: 0.03, ign: 307, flame: 1100, fuel: 0.05, heat: 150, burnTo: 'smoke' });
    sp('sulfur', { name: 'Sulfur (S)', c: '#e9d63a', ph: 1, rho: 2067, cp: 710, k: 0.02, melt: 388, meltTo: 'liqsulfur', latent: 30, ign: 505, flame: 1100, flameC: '#4a7bff', fuel: 0.02, heat: 120, burnTo: 'smoke' });
    sp('liqsulfur', { name: 'Molten sulfur', c: '#c9822a', ph: 2, rho: 1819, cp: 1000, k: 0.02, T: 400, freeze: 388, freezeTo: 'sulfur', latent: 30, ign: 505, flame: 1100, flameC: '#4a7bff', fuel: 0.02, heat: 120, burnTo: 'smoke' });

    // real thermal data: kt = thermal conductivity W/(m·K), M = molar mass kg/mol, Lf / Lv = latent heat of fusion / vaporisation J/kg
    var REAL = {
        air: [0.026, 0.029], wall: [45, 0.056, 0, 0, 7850, 490], sand: [0.3, 0.060, 1.4e5], stone: [2.5, 0.1, 4e5], lava: [1.5, 0.1, 4e5], water: [0.6, 0.018, 3.34e5, 2.257e6], saltwater: [0.58, 0.0185, 3.34e5, 2.257e6],
        ice: [2.2, 0.018, 3.34e5], snow: [0.1, 0.018, 3.34e5], steam: [0.025, 0.018, 0, 2.257e6], oil: [0.15, 0.17, 0, 2.5e5], ethanol: [0.17, 0.046, 0, 8.4e5], ethanolgas: [0.02, 0.046, 0, 8.4e5],
        fire: [0.08, 0.028], blast: [0.08, 0.028], smoke: [0.03, 0.029], spark: [80, 0.0558], iron: [80, 0.0558, 2.47e5], ironpowder: [10, 0.0558, 2.47e5], moltenfe: [35, 0.0558, 2.47e5], rust: [0.5, 0.1597],
        salt: [6, 0.0584, 4.8e5], moltensalt: [0.5, 0.0584, 4.8e5], sodium: [140, 0.023, 1.13e5], liqna: [80, 0.023, 1.13e5], lye: [0.6, 0.02, 0, 2.26e6], acid: [0.3, 0.098, 0, 5e5],
        chlorine: [0.009, 0.0709], hydrogen: [0.18, 0.002], oxygen: [0.026, 0.032], nitrogen: [0.026, 0.028], co2: [0.017, 0.044], methane: [0.034, 0.016], ammonia: [0.025, 0.017],
        coal: [0.2, 0.012], wood: [0.12, 0.162], gunpowder: [0.2, 0.1], c4: [0.2, 0.222], nitro: [0.3, 0.227], mercury: [8.3, 0.2006, 1.14e4, 2.95e5], mercurysolid: [30, 0.2006, 1.14e4], hgvapor: [0.01, 0.2006, 0, 2.95e5],
        bromine: [0.12, 0.1598, 0, 1.9e5], brgas: [0.005, 0.1598, 0, 1.9e5], peroxide: [0.5, 0.034], sugar: [0.15, 0.342, 1.5e5], caramel: [0.2, 0.342, 1.5e5], glass: [1, 0.06, 1.4e5],
        magnesium: [150, 0.0243], phosphorus: [0.24, 0.031], sulfur: [0.2, 0.032, 5.4e4], liqsulfur: [0.2, 0.032, 5.4e4]
    };
    Object.keys(REAL).forEach(function (k) { var r = REAL[k], o = S[k]; if (!o) return; o.kt = r[0]; o.M = r[1]; if (r[2]) o.Lf = r[2]; if (r[3]) o.Lv = r[3]; if (r[4]) o.rho = r[4]; if (r[5]) o.cp = r[5]; });
    S.wall.name = 'Drawing (steel wall)';
    // element densities (g/cm³) for elements not listed above (real values; gases at 0 °C, 1 atm)
    var DENS = { H: 9e-5, He: 1.785e-4, Li: 0.534, Be: 1.85, B: 2.34, C: 2.267, N: 1.2506e-3, O: 1.429e-3, F: 1.696e-3, Ne: 9e-4, Na: 0.971, Mg: 1.738, Al: 2.698, Si: 2.3296, P: 1.82, S: 2.067, Cl: 3.214e-3, Ar: 1.784e-3,
        K: 0.862, Ca: 1.54, Sc: 2.989, Ti: 4.54, V: 6.11, Cr: 7.15, Mn: 7.44, Fe: 7.874, Co: 8.86, Ni: 8.912, Cu: 8.96, Zn: 7.134, Ga: 5.907, Ge: 5.323, As: 5.776, Se: 4.809, Br: 3.122, Kr: 3.733e-3,
        Rb: 1.532, Sr: 2.64, Y: 4.469, Zr: 6.506, Nb: 8.57, Mo: 10.22, Tc: 11.5, Ru: 12.37, Rh: 12.41, Pd: 12.02, Ag: 10.501, Cd: 8.69, In: 7.31, Sn: 7.287, Sb: 6.685, Te: 6.232, I: 4.93, Xe: 5.887e-3,
        Cs: 1.873, Ba: 3.594, La: 6.145, Ce: 6.77, Pr: 6.773, Nd: 7.007, Pm: 7.26, Sm: 7.52, Eu: 5.243, Gd: 7.895, Tb: 8.229, Dy: 8.55, Ho: 8.795, Er: 9.066, Tm: 9.321, Yb: 6.965, Lu: 9.84,
        Hf: 13.31, Ta: 16.654, W: 19.25, Re: 21.02, Os: 22.61, Ir: 22.56, Pt: 21.46, Au: 19.282, Hg: 13.534, Tl: 11.85, Pb: 11.342, Bi: 9.807, Po: 9.32, At: 7, Rn: 9.73e-3,
        Fr: 1.87, Ra: 5.5, Ac: 10.07, Th: 11.72, Pa: 15.37, U: 18.95, Np: 20.45, Pu: 19.84, Am: 13.69, Cm: 13.51, Bk: 14.78, Cf: 15.1, Es: 8.84 };
    // melting points (K) of common metals, for molten versions
    var MELT = { Li: 453.7, K: 336.7, Rb: 312.5, Cs: 301.6, Al: 933.5, Cu: 1357.8, Ag: 1234.9, Au: 1337.3, Pb: 600.6, Sn: 505.1, Zn: 692.7, Ga: 302.9, Ti: 1941, W: 3695, Pt: 2041.4, Ni: 1728, Co: 1768, Cr: 2180, U: 1405.3, Bi: 544.6, Cd: 594.2, In: 429.7, Ca: 1115, Ba: 1000, Sr: 1050, Mn: 1519, Zr: 2128, Mo: 2896, Ta: 3290, Pd: 1828, Ir: 2719, Os: 3306 };
    var ELEMENT_SP = { H: 'hydrogen', O: 'oxygen', N: 'nitrogen', Cl: 'chlorine', Na: 'sodium', Fe: 'ironpowder', C: 'coal', Si: 'sand', Hg: 'mercury', Br: 'bromine', Mg: 'magnesium', P: 'phosphorus', S: 'sulfur' };
    function speciesForElement(sym) {
        if (ELEMENT_SP[sym]) return ELEMENT_SP[sym];
        var key = 'el_' + sym; if (S[key]) return key;
        var e = D.BY[sym] || D.BY.H, rho = (DENS[sym] || (e.phase === 'Gas' ? 0.005 : e.cat === 'nm' ? 2 : 9)) * 1000, col = D.CATS[e.cat].color;
        var alkali = e.cat === 'am' ? 1 : 0, Mm = (parseFloat(String(e.mass).replace(/[\[\]]/g, '')) || 50) / 1000, metal = e.cat !== 'nm' && e.cat !== 'ha' && e.cat !== 'ng' && e.cat !== 'md';
        if (e.phase === 'Gas') sp(key, { name: e.name + ' (' + sym + ')', c: col, ph: 3, rho: rho, cp: (e.cat === 'ng' ? 20.8 : 29.1) / Mm, k: 0.01, kt: 0.02, M: Mm, alpha: 0.35, glowGas: e.cat === 'ng' ? 1 : 0 });
        else {
            var o = { name: e.name + ' (' + sym + ')', c: e.cat === 'tm' || e.cat === 'pt' ? '#a7adb5' : col, ph: 1, rho: rho, cp: 24.9 / Mm, k: metal ? 0.16 : 0.03, kt: metal ? 50 : 0.5, M: Mm, Lf: 1.2e5, alkali: alkali };
            if (sym === 'Cu') o.c = '#c87533'; if (sym === 'Au') o.c = '#e6c34d'; if (sym === 'Ag' || sym === 'Pt') o.c = '#d9dde2'; if (sym === 'Pb') o.c = '#7a7f86';
            if (MELT[sym]) { o.melt = MELT[sym]; o.meltTo = key + '_l'; o.latent = 100; sp(key + '_l', { name: 'Molten ' + e.name.toLowerCase(), c: '#ffb347', ph: 2, rho: rho * 0.92, cp: 30 / Mm, k: 0.15, kt: metal ? 30 : 0.5, M: Mm, Lf: 1.2e5, T: MELT[sym] + 50, freeze: MELT[sym], freezeTo: key, latent: 100, alkali: alkali }); }
            sp(key, o);
        }
        return key;
    }
    var MOLS = { h2o: 'water', nacl: 'salt', co2: 'co2', ch4: 'methane', h2so4: 'acid', hcl: 'acid', hno3: 'acid', naoh: 'lye', sio2: 'sand', caco3: 'stone', fe2o3: 'rust', fe3o4: 'rust', c3h5n3o9: 'nitro', c3h5no33: 'nitro',
        kno3: 'gunpowder', c8h18: 'oil', c7h16: 'oil', c12h26: 'oil', c2h5oh: 'ethanol', c2h6o: 'ethanol', nh3: 'ammonia', h2o2: 'peroxide', c6h12o6: 'sugar', c12h22o11: 'sugar', h2: 'hydrogen', o2: 'oxygen', n2: 'nitrogen', cl2: 'chlorine', br2: 'bromine', c7h5n3o6: 'c4', c3h6n6o6: 'c4' };
    var NAMES = [['fireball', 'blast'], ['blast', 'blast'], ['explosion', 'blast'], ['flame', 'fire'], ['fire', 'fire'], ['smoke', 'smoke'], ['steam', 'steam'], ['lava', 'lava'], ['magma', 'lava'], ['water', 'water'], ['ice', 'ice'], ['snow', 'snow'],
        ['sand', 'sand'], ['salt', 'salt'], ['oil', 'oil'], ['acid', 'acid'], ['spark', 'spark'], ['c-4', 'c4'], ['c4', 'c4'], ['tnt', 'c4'], ['bomb', 'c4'], ['gunpowder', 'gunpowder'], ['nitro', 'nitro'], ['wood', 'wood'],
        ['iron', 'iron'], ['metal', 'iron'], ['stone', 'stone'], ['rock', 'stone'], ['coal', 'coal'], ['mercury', 'mercury'], ['glass', 'glass'], ['sugar', 'sugar'], ['alcohol', 'ethanol'], ['ethanol', 'ethanol'], ['gas', 'methane']];
    var SUB = '₀₁₂₃₄₅₆₇₈₉';
    function speciesForMolecule(f) {
        var raw = String(f || '').replace(/[₀-₉]/g, function (c) { return SUB.indexOf(c); }), low = raw.toLowerCase(), key = low.replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
        if (key === 'h2o') { if (/snow|ice/.test(low) && /snow/.test(low)) return 'snow'; if (/\bice\b|solid/.test(low)) return 'snow'; if (/steam|vapou?r|gas/.test(low)) return 'steam'; return 'water'; }
        return MOLS[key] || null;
    }
    function speciesForName(n) {
        var low = String(n || '').toLowerCase();
        for (var i = 0; i < NAMES.length; i++) if (low.indexOf(NAMES[i][0]) >= 0) return NAMES[i][1];
        return null;
    }
    function custom(key, o) { if (!S[key]) sp(key, o); return key; }

    // ================= compile a Chemistry graph into particle specs =================
    var DEFV = function (n, id, def) { return n.v && n.v[id] !== undefined ? n.v[id] : def; };
    function evalExpr(src, t) {
        var s = String(src || '').replace(/[·×]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'PI').replace(/²/g, '**2').replace(/³/g, '**3').replace(/√/g, 'sqrt').replace(/\^/g, '**');
        if (/[^0-9a-zA-Z_.+\-*/(), ]/.test(s)) return NaN;
        var ok = (s.match(/[a-zA-Z_]+/g) || []).every(function (w) { return w === 't' || w === 'PI' || w === 'E' || typeof Math[w] === 'function'; });
        if (!ok) return NaN;
        try { return +(new Function('t', 'with (Math) { return (' + s + '); }'))(t); } catch (e) { return NaN; }
    }
    PS.compile = function (g) {
        var nodes = {}, links = g.links || [];
        (g.nodes || []).forEach(function (n) { nodes[n.id] = n; });
        var up = function (id, pin) { var l = links.filter(function (x) { return x.to[0] === id && x.to[1] === pin; })[0]; return l ? nodes[l.from[0]] : null; };
        var numv = function (n, id, def) { // a number field, maybe driven by a Value / Random / Expression / Time node
            var s = up(n.id, 'f:' + id);
            if (s) {
                if (s.type === 'value') return { v: +DEFV(s, 'v', 1) };
                if (s.type === 'random') return { rnd: [+DEFV(s, 'min', 0), +DEFV(s, 'max', 1)] };
                if (s.type === 'expression') return { expr: DEFV(s, 'expr', '2*sin(t)') };
                if (s.type === 'time') return { expr: 't' };
            }
            return { v: +DEFV(n, id, def) };
        };
        var material = function (m) {
            if (!m) return { sp: 'sand', color: null, name: 'Sand' };
            var t = m.type, key = null, color = null, name = '';
            if (t === 'element') { var sym = DEFV(m, 'el', 'H'); key = speciesForElement(sym); color = DEFV(m, 'color', '') || null; name = (D.BY[sym] || {}).name || sym; }
            else if (t === 'molecule') {
                var f = DEFV(m, 'formula', 'H₂O'), ph = DEFV(m, 'phys', null); // phys: from the molecule builder, which knows the exact molecule
                key = ph ? custom('mol_' + DEFV(m, 'label', f), Object.assign({ name: DEFV(m, 'label', f), k: 0.03 }, ph)) : speciesForMolecule(f); color = DEFV(m, 'color', null); name = f;
                if (!key) { var a = up(m.id, 'a'), b = up(m.id, 'b'); var ma = a && material(a), mb = b && material(b); var base = ma && mb ? (S[ma.sp].rho >= S[mb.sp].rho ? ma : mb) : ma || mb;
                    var Mm = 0.05, atoms = 3; try { var pf = A.chem.parse(f).reactants[0]; Mm = 0; atoms = 0; Object.keys(pf.atoms).forEach(function (el) { Mm += (parseFloat(String(D.BY[el].mass).replace(/[\[\]]/g, '')) || 0) * pf.atoms[el] / 1000; atoms += pf.atoms[el]; }); } catch (err) { /* keep the guess */ }
                    key = custom('mol_' + f, { name: f, c: color || '#4aa3ff', ph: base ? Math.max(1, Math.min(2, S[base.sp].ph)) : 2, rho: base ? Math.max(800, S[base.sp].rho) : 1100, cp: Math.max(500, 3 * 8.314 * atoms / Math.max(Mm, 0.002)), k: 0.04, kt: 0.4, M: Mm }); }
            } else if (t === 'material') {
                var nm = DEFV(m, 'name', 'Particle'); key = speciesForName(nm); color = DEFV(m, 'color', null); name = nm;
                if (!key) {
                    var dens = +DEFV(m, 'density', 1) * 1000, glow = !!DEFV(m, 'glow', false);
                    key = custom('cm_' + nm + '_' + dens + glow, { name: nm, c: color || '#ffb347', ph: dens < 10 ? 3 : 1, rho: Math.max(0.05, dens), cp: 1000, k: 0.04, T: glow ? 1400 : undefined, life: glow ? [0.6, 1.6] : undefined });
                }
            }
            return { sp: key, color: color, name: name };
        };
        var modsOf = function (path) { // nodes from emitter toward the output: later ones win
            var m = { g: null, gdir: 270, wind: 0, windy: 0, gust: 0, turb: 0, drag: 0, life: 0, lifeRand: 0, c0: null, c1: null, bounce: null, friction: null, temp: null, glow: 0, attr: null, vortex: null };
            path.forEach(function (n) {
                switch (n.type) {
                    case 'gravity': m.g = numv(n, 'g', 9.81); m.gdir = +DEFV(n, 'dir', 270); break;
                    case 'wind': m.wind = +DEFV(n, 'x', 1); m.windy = +DEFV(n, 'y', 0); m.gust = +DEFV(n, 'gust', 0); break;
                    case 'drag': m.drag = +DEFV(n, 'k', 0.1); break;
                    case 'turbulence': m.turb = +DEFV(n, 's', 1); break;
                    case 'attractor': m.attr = { s: +DEFV(n, 's', 5), x: +DEFV(n, 'x', 0), y: +DEFV(n, 'y', 0), r: +DEFV(n, 'r', 50) }; break;
                    case 'vortex': m.vortex = { s: +DEFV(n, 's', 3), x: +DEFV(n, 'x', 0), y: +DEFV(n, 'y', 0) }; break;
                    case 'collision': m.bounce = +DEFV(n, 'bounce', 0.4); m.friction = +DEFV(n, 'friction', 0.2); break;
                    case 'temperature': m.temp = +DEFV(n, 't', 300); break;
                    case 'lifetime': m.life = +DEFV(n, 'sec', 3); m.lifeRand = +DEFV(n, 'rand', 0.5); break;
                    case 'colorLife': m.c0 = DEFV(n, 'c0', '#ffffff'); m.c1 = DEFV(n, 'c1', '#3b82f6'); break;
                    case 'glow': m.glow = +DEFV(n, 'amount', 1); break;
                }
            });
            return m;
        };
        var out = [];
        (g.nodes || []).filter(function (n) { return n.type === 'system'; }).forEach(function (sys) {
            var emitters = [], rules = [];
            var walk = function (n, after) { // after = nodes between here and the output (nearest first)
                if (!n) return [];
                if (n.type === 'emitter') {
                    var mat = material(up(n.id, 'mat'));
                    var em = { sp: mat.sp, name: mat.name, color: mat.color, shape: DEFV(n, 'shape', 'Point'), rate: numv(n, 'rate', 50), speed: numv(n, 'speed', 2), dir: numv(n, 'dir', 90), spread: numv(n, 'spread', 30),
                        burst: !!DEFV(n, 'burst', false), mods: modsOf(after.slice().reverse()) };
                    emitters.push(em); return [em.sp];
                }
                if (n.type === 'reaction') {
                    var sa = walk(up(n.id, 'a'), [n].concat(after)), sb = walk(up(n.id, 'b'), [n].concat(after)), pm = material(up(n.id, 'prod'));
                    sa.forEach(function (a) { sb.forEach(function (b) { rules.push({ a: a, b: b, prod: pm.sp, dH: +DEFV(n, 'energy', 0), chance: clamp(+DEFV(n, 'chance', 1), 0, 1), mods: modsOf(after.slice().reverse()), color: pm.color }); }); });
                    return [pm.sp];
                }
                return walk(up(n.id, 'in'), [n].concat(after));
            };
            walk(up(sys.id, 'in'), []);
            if (!emitters.length) return;
            var first = emitters[0];
            out.push({ name: DEFV(sys, 'name', 'Particles'), max: +DEFV(sys, 'max', 5000), color: first.color || '#' + S[first.sp].col.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''),
                emitters: emitters, rules: rules, species: emitters.map(function (e) { return e.sp; }).concat(rules.map(function (r) { return r.prod; })),
                defs: collectDefs(emitters.map(function (e) { return e.sp; }).concat(rules.map(function (r) { return r.prod; }))) });
        });
        return out;
    };
    // keep custom / element species definitions with the export so a reopened drawing has them
    function collectDefs(keys) {
        var o = {}; keys.forEach(function (k) {
            [k, k + '_l'].forEach(function (kk) { if (S[kk] && /^(el_|cm_|mol_)/.test(kk)) { var c = Object.assign({}, S[kk]); delete c.col; o[kk] = c; } });
        });
        return o;
    }
    function ensureDefs(item) { Object.keys(item.defs || {}).forEach(function (k) { if (!S[k]) sp(k, Object.assign({}, item.defs[k])); }); }
    PS.species = function (key) { return S[key]; };
    PS.knows = speciesForMolecule; // a molecule with real data of its own in the simulator

    // ================= library (doc.particles) =================
    PS.lib = function (d) { d = d || A.doc; if (!d.particles) d.particles = []; return d.particles; };
    PS.item = function (pid, d) { return PS.lib(d).filter(function (p) { return p.id === pid; })[0] || null; };
    var ser = A.serialize; A.serialize = function (d) { var o = ser(d); var L = (d || A.doc).particles; if (L && L.length) o.particles = L; return o; };
    var lin = A.loadInto; A.loadInto = function (d, data) { lin(d, data); d.particles = data && data.particles ? data.particles : []; d.particles.forEach(ensureDefs); };
    PS.exportGraph = function (g) {
        var specs = PS.compile(g), L = PS.lib(), names = [];
        specs.forEach(function (s) {
            var ex = L.filter(function (p) { return p.name === s.name; })[0];
            var item = Object.assign({ id: ex ? ex.id : 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4) }, s, g.mol ? { mol: g.mol } : {});
            if (ex) L[L.indexOf(ex)] = item; else L.push(item);
            names.push(s.name);
        });
        if (names.length) { A.doc.dirty = true; A.emit('change'); A.saveSession(); }
        return names;
    };

    // ================= emitter points =================
    PS.isEmitter = function (e) { return e && e.type === 'point' && !!e.particle; };
    PS.place = function (pid, p) {
        var it = PS.item(pid); if (!it) return null;
        var sys = A.settings.pSys || 'metric', unit = sys === 'metric' ? 'L' : 'qt';
        A.snapshot();
        var e = A.add(A.make({ type: 'point', p: { x: p.x, y: p.y }, particle: { pid: pid, amount: 1, unit: unit, sys: sys } }));
        A.setSel([e]); A.log('Placed particle emitter: ' + it.name);
        return e;
    };
    var cellM = function () { // true size of a sim cell in metres (a drawing unit is 1 mm, as hM in the sim; not the physics world's units per meter)
        var b = simBounds(), res = RES[A.settings.pRes || 'med'];
        return Math.max(b.x2 - b.x1, b.y2 - b.y1) / res / 1000;
    };
    PS.countFor = function (e) {
        var q = e.particle, m = cellM();
        if (q.unit === 'n') return Math.max(1, Math.round(q.amount));
        var u = PS.unit(q.sys, q.unit) || ['L', 'L', 1e-3];
        return Math.max(1, Math.round(q.amount * u[2] / (m * m * m)));
    };
    function polyArea(pts) { var a = 0; for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y); return Math.abs(a / 2); }
    PS.areaCapacity = function (e) { // m³ the area holds (cells inside × cell volume)
        var q = e.particle; if (!q.area) return 0;
        var b = simBounds(), cs = Math.max(b.x2 - b.x1, b.y2 - b.y1) / RES[A.settings.pRes || 'med'], m = cellM();
        return Math.round(polyArea(q.area) / (cs * cs)) * m * m * m;
    };
    PS.drawEmitter = function (c, e, col, o) {
        var it = PS.item(e.particle.pid), q = e.particle, p = A.w2s(e.p), base = it ? it.color : '#888';
        if (q.area && q.area.length > 2 && !(PS.active && PS.filled[e.id])) {
            c.save(); c.beginPath();
            q.area.forEach(function (pt, i) { var s = A.w2s(pt); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); });
            c.closePath(); c.fillStyle = 'rgba(76,175,80,0.24)'; c.fill();
            c.setLineDash([6, 4]); c.lineWidth = 1.5; c.strokeStyle = '#4CAF50'; c.stroke(); c.restore();
        }
        c.save(); c.setLineDash([]);
        if (PS.active) c.globalAlpha *= 0.45;
        c.fillStyle = base; c.strokeStyle = o && o.sel ? col : '#ffffff';
        c.beginPath(); c.arc(p.x, p.y, 5.5, 0, TAU); c.fill(); c.lineWidth = 1.5; c.stroke();
        c.strokeStyle = base; c.lineWidth = 1.5;
        for (var k = 0; k < 8; k++) { var a = k * TAU / 8; c.beginPath(); c.moveTo(p.x + Math.cos(a) * 8, p.y + Math.sin(a) * 8); c.lineTo(p.x + Math.cos(a) * 12, p.y + Math.sin(a) * 12); c.stroke(); }
        c.font = '11px ' + getComputedStyle(document.body).fontFamily; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = '#e6e6e6';
        c.fillText(it ? it.name : 'Missing particle', p.x, p.y + 15);
        c.restore();
    };
    PS.typeName = function (e) { return PS.isEmitter(e) ? 'Particle emitter' : null; };
    // a closed shape with particles inside (a tank, a beaker) is a container: it stays put in the rigid-body sim
    PS.holdsParticles = function (e) {
        var loop = E.loop(e); if (!loop || loop.length < 3) return false; if (A.fuel && A.fuel.grainsIn(loop)) return true;
        return A.doc.ents.some(function (x) {
            if (!PS.isEmitter(x)) return false;
            var a = x.particle.area, c = a && a.length ? { x: a.reduce(function (s, p) { return s + p.x; }, 0) / a.length, y: a.reduce(function (s, p) { return s + p.y; }, 0) / a.length } : x.p;
            var inside2 = false; for (var i = 0, j = loop.length - 1; i < loop.length; j = i++) { var p1 = loop[i], p2 = loop[j]; if ((p1.y > c.y) !== (p2.y > c.y) && c.x < (p2.x - p1.x) * (c.y - p1.y) / (p2.y - p1.y) + p1.x) inside2 = !inside2; }
            return inside2;
        });
    };

    // ---------- properties panel ----------
    PS.emitterRows = function (e, r) {
        var h = A.ui.h, q = e.particle, it = PS.item(q.pid), L = PS.lib(), g = [];
        var set = function (k, v) { A.snapshot(); q[k] = v; A.changed(); A.setSel([e]); };
        var sel = function (opts, val, fn) { return r.sel(opts, val, fn); };
        g.push(r.row('Particle', sel(L.map(function (p) { return [p.id, p.name]; }).concat(it ? [] : [['', 'Missing']]), q.pid, function (v) { if (v) set('pid', v); })));
        if (it) g.push(r.row('Makes', h('input', { type: 'text', readonly: true, value: it.emitters.map(function (m) { return (S[m.sp] || {}).name || m.sp; }).join(' + ') })));
        g.push(r.row('Units', sel(PS.SYSTEMS, q.sys, function (v) {
            A.snapshot(); var u = PS.unit(q.sys, q.unit), m3 = u ? q.amount * u[2] : null;
            q.sys = v; A.settings.pSys = v; A.saveSettings();
            var best = PS.UNITS[v].filter(function (x) { return /^(L|qt)$/.test(x[0]); })[0] || PS.UNITS[v][0];
            if (q.unit !== 'n') { q.unit = best[0]; if (m3 != null) q.amount = +(m3 / best[2]).toPrecision(6); }
            A.changed(); A.setSel([e]);
        })));
        g.push(r.row('Amount', r.num(e, function () { return q.amount; }, function (v) { if (v > 0) q.amount = v; })));
        var units = PS.UNITS[q.sys] || PS.UNITS.metric;
        g.push(r.row('Unit', sel(units.map(function (u) { return [u[0], u[1]]; }).concat([['n', 'particles (count)']]), q.unit, function (v) {
            A.snapshot(); var a = PS.unit(q.sys, q.unit), b = PS.unit(q.sys, v);
            if (a && b) q.amount = +(q.amount * a[2] / b[2]).toPrecision(6); else if (v === 'n') q.amount = PS.countFor(e); else if (a == null && b) { var m = cellM(); q.amount = +(q.amount * m * m * m / b[2]).toPrecision(6); }
            q.unit = v; A.changed(); A.setSel([e]);
        })));
        var m = cellM(), n = PS.countFor(e), room = q.area ? Math.round(PS.areaCapacity(e) / (m * m * m)) : 0, cap = room || (it ? it.max : 5000);
        g.push(r.row('Particles', h('input', { type: 'text', readonly: true, value: '≈ ' + (room ? Math.min(n, room) : n).toLocaleString() + (room && n >= room ? ' (fills the area)' : n > cap ? ' (max ' + cap.toLocaleString() + ')' : ''), title: 'Each particle is one ' + fmtLen(m) + ' cube of material' })));
        g.push(r.row('Particle size', h('input', { type: 'text', readonly: true, value: fmtLen(m) + ' cube' })));
        var tu = defTempU(), T = TEMPU[tu];
        g.push(r.row('Start temp (' + T[0] + ')', r.num(e, function () { return q.temp != null ? T[1](q.temp) : T[1](it && it.emitters[0] && S[it.emitters[0].sp] && S[it.emitters[0].sp].T || A.settings.pAmb || T0); }, function (v) { q.temp = T[2](v); })));
        if (q.temp != null) { var rt = h('button', { class: 'Button', text: 'Use the material’s own temperature' }); rt.addEventListener('click', function () { set('temp', null); }); g.push(h('div', { class: 'Joint_Apply' }, [rt])); }
        var it0 = it && it.emitters[0] && S[it.emitters[0].sp], autoLoop = !!(it0 && it0.ph === 4);
        var loopBox = h('input', { type: 'checkbox' }); loopBox.checked = q.loop != null ? !!q.loop : autoLoop;
        loopBox.addEventListener('change', function () { set('loop', loopBox.checked); });
        g.push(r.row('Keep emitting', h('label', { class: 'P_Check' }, [loopBox, h('span', { text: 'never runs out (a burner, a tap)' })])));
        r.group('Particle emitter', g);
        // area
        var a = [];
        if (q.area) {
            var capM3 = PS.areaCapacity(e), u = PS.unit(q.sys, q.unit);
            a.push(r.row('Area holds', h('input', { type: 'text', readonly: true, value: u ? '≈ ' + (+(capM3 / u[2]).toPrecision(4)) + ' ' + u[1].split(' (')[0] : '≈ ' + Math.round(capM3 / (m * m * m)) + ' particles' })));
            var fill = h('button', { class: 'Button', text: 'Fill the whole area' });
            fill.addEventListener('click', function () { A.snapshot(); var uu = PS.unit(q.sys, q.unit); q.amount = uu ? +(capM3 / uu[2]).toPrecision(4) : Math.round(capM3 / (m * m * m)); A.changed(); A.setSel([e]); });
            var clr = h('button', { class: 'Button Danger', text: 'Clear area' });
            clr.addEventListener('click', function () { set('area', null); });
            a.push(h('div', { class: 'Joint_Apply' }, [fill, clr]));
        }
        var get = h('button', { class: 'Button Primary Get_Area', html: (window.ICONS.eyedropper || '') + '<span>' + (q.area ? 'Get a new area' : 'Get area') + '</span>' });
        get.addEventListener('click', function () { A.run('PARTAREA', { id: e.id }); });
        a.push(h('div', { class: 'Joint_Apply' }, [get]));
        a.push(h('div', { class: 'Prop_Note', text: q.area ? 'The particles fill the green area from the bottom up when the simulation starts. More than it holds is left out.' : 'Get area: tap a closed shape (or press Enter and drag a rectangle). It turns green and the particles fill it. Without an area they pour from the point.' }));
        r.group('Fill area', a);
    };
    function fmtLen(m) {
        var u = [[1, 'm'], [1e-2, 'cm'], [1e-3, 'mm'], [1e-6, 'µm'], [1e-9, 'nm']];
        for (var i = 0; i < u.length; i++) if (m >= u[i][0] * 0.999) return (+(m / u[i][0]).toPrecision(3)) + ' ' + u[i][1];
        return (+(m / 1e-12).toPrecision(3)) + ' pm';
    }
    PS.worldRows = function (r) {
        var g = [], tu = defTempU(), T = TEMPU[tu];
        g.push(r.row('Resolution', r.sel([['low', 'Low (fast)'], ['med', 'Medium'], ['high', 'High (detailed)']], A.settings.pRes || 'med', function (v) { A.settings.pRes = v; A.saveSettings(); A.changed(); })));
        g.push(r.row('Units', r.sel(PS.SYSTEMS, A.settings.pSys || 'metric', function (v) { A.settings.pSys = v; A.settings.pTemp = v === 'us' ? 'F' : 'C'; A.saveSettings(); })));
        g.push(r.row('Temperature', r.sel([['C', '°C'], ['F', '°F'], ['K', 'K']], tu, function (v) { A.settings.pTemp = v; A.saveSettings(); })));
        g.push(r.row('Room temp (' + T[0] + ')', r.num(null, function () { return T[1](A.settings.pAmb || T0); }, function (v) { A.settings.pAmb = T[2](v); A.saveSettings(); })));
        g.push(r.row('Edges', r.sel([['open', 'Open (particles leave)'], ['walls', 'Walls (closed box)']], A.settings.pEdges || 'open', function (v) { A.settings.pEdges = v; A.saveSettings(); })));
        r.group('Particle simulation', g);
    };

    A.define('PARTAREA', [], async function (arg) {
        var e = arg && A.byId(arg.id); if (!PS.isEmitter(e)) return;
        A.setSel([e]);
        var s = await A.getEntity('Get area: tap a closed shape for the particles to fill (Enter to drag a rectangle)', { filter: function (x) { return x.type !== 'joint' && x.type !== 'point' && !!E.loop(x); } });
        var pts = null;
        if (s && s.e) pts = E.loop(s.e).map(function (p) { return { x: p.x, y: p.y }; });
        else {
            var a = await A.getPoint('Area: first corner'); if (!a) { A.setSel([e]); return; }
            var b = await A.getPoint('Area: opposite corner', { base: a, rubber: 'rect' }); if (!b) { A.setSel([e]); return; }
            pts = [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }];
        }
        A.snapshot(); e.particle.area = pts; A.changed(); A.setSel([e]);
        A.log('Area set: the particles will fill it when the simulation starts');
    });
    A.define('PLACEPARTICLE', [], async function (arg) {
        var pid = arg && arg.pid || PS.selected; if (!PS.item(pid)) { A.toast('Export a particle from the Chemistry window first', 'warn'); return; }
        var p = await A.getPoint('Tap where the ' + PS.item(pid).name + ' emitter goes'); if (p) PS.place(pid, p);
    });

    // ================= side panel (Particles) =================
    PS.selected = null;
    PS.renderSide = function (body, actBtn) {
        var h = A.ui.h, I = window.ICONS, L = PS.lib();
        actBtn('chem', 'Open the Chemistry window', function () { A.run('CHEMISTRY'); });
        body.appendChild(h('div', { class: 'Section_Title', html: I.chevdown + '<span>Particles in this drawing</span>' }));
        if (!L.length) { body.appendChild(h('div', { class: 'Empty_Note', html: 'No particles yet. Open <b>Chemistry</b> (Physics tab), build a particle and press <b>Export to drawing</b>.' })); }
        L.forEach(function (it) {
            var names = it.emitters.map(function (m) { var s = S[m.sp]; return s ? s.name : m.sp; }).join(' + ');
            var phase = (S[it.emitters[0].sp] || {}).ph, PH = ['Solid', 'Powder', 'Liquid', 'Gas', 'Fire'];
            var card = h('div', { class: 'P_Card' + (PS.selected === it.id ? ' On' : ''), title: 'Drag into the drawing, or double-click to open it in Chemistry' }, [
                h('span', { class: 'P_Sw', style: 'background:' + it.color }),
                h('div', { class: 'P_Txt' }, [h('b', { text: it.name }), h('span', { text: names + (phase != null ? ' · ' + PH[phase] : '') })]),
                h('button', { class: 'Icon_Button Small P_Place', title: 'Place in the drawing', html: I.point || I.plus || '+' }),
                h('button', { class: 'Icon_Button Small P_Del', title: 'Remove from this drawing', html: I.close })
            ]);
            card.querySelector('.P_Place').addEventListener('click', function (ev) { ev.stopPropagation(); PS.selected = it.id; A.run('PLACEPARTICLE', { pid: it.id }); });
            card.querySelector('.P_Del').addEventListener('click', function (ev) {
                ev.stopPropagation();
                var used = A.doc.ents.filter(function (x) { return PS.isEmitter(x) && x.particle.pid === it.id; }).length;
                if (used && !confirm(it.name + ' is used by ' + used + ' emitter' + (used > 1 ? 's' : '') + '. Remove it anyway?')) return;
                L.splice(L.indexOf(it), 1); A.doc.dirty = true; A.emit('change');
            });
            card.addEventListener('pointerdown', function (ev) { if (ev.target.closest('button')) return; startDrag(ev, it, card); });
            var tap = null; card.addEventListener('click', function (ev) { // two clicks or taps on the same place (a tablet does not always send dblclick)
                if (ev.target.closest('button')) { tap = null; return; } var t = { at: ev.timeStamp, x: ev.clientX, y: ev.clientY };
                if (tap && t.at - tap.at < 450 && Math.hypot(t.x - tap.x, t.y - tap.y) < 24) { tap = null; A.run('CHEMISTRY', { particle: it }); } else tap = t;
            });
            body.appendChild(card);
        });
        if (L.length) body.appendChild(h('div', { class: 'Empty_Note', html: 'Drag a particle into the drawing to make an emitter point, or tap <b>＋</b> and tap a spot. Double-click one to open it in <b>Chemistry</b>. Then press <b>Start particle simulation</b> on the Physics tab.' }));
    };
    function startDrag(ev, it, card) {
        var ghost = null, sx = ev.clientX, sy = ev.clientY, moved = false, id = ev.pointerId;
        try { card.setPointerCapture(id); } catch (err) { /* ok */ }
        var move = function (e) {
            if (e.pointerId !== id) return;
            if (!moved && Math.hypot(e.clientX - sx, e.clientY - sy) < 6) return;
            if (!moved) { moved = true; ghost = A.ui.h('div', { class: 'P_Ghost', html: '<span style="background:' + it.color + '"></span>' + it.name }); document.querySelector('.App').appendChild(ghost); }
            var z = A.measureZoom ? A.measureZoom() : 1;
            ghost.style.left = (e.clientX / z + 12) + 'px'; ghost.style.top = (e.clientY / z + 12) + 'px';
        };
        var up = function (e) {
            if (e.pointerId !== id) return;
            card.removeEventListener('pointermove', move); card.removeEventListener('pointerup', up); card.removeEventListener('pointercancel', up);
            if (ghost) ghost.remove();
            PS.selected = it.id;
            document.querySelectorAll('.P_Card').forEach(function (c) { c.classList.toggle('On', c === card); });
            if (!moved) return;
            var cv = A.canvas, r = cv.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
            var z = r.width / cv.clientWidth || 1;
            PS.place(it.id, A.s2w((e.clientX - r.left) / z, (e.clientY - r.top) / z));
        };
        card.addEventListener('pointermove', move); card.addEventListener('pointerup', up); card.addEventListener('pointercancel', up);
    }

    // ================= simulation =================
    var RES = { low: 220, med: 340, high: 520 };
    var W = 0, H = 0, N = 0, cs = 1, mPer = 0.01, B = null, ty, own, T, vx, vy, life, sh, st, stamp = 1, Aw, Ah, AP, AU, AV, AWall, AF = 4;
    // real-physics state per cell: q = latent heat stored toward a phase change (J) or condensed mass (kg, gas cells),
    // gm = gas amount (1 = air at 1 atm, 20 °C), gv = water-vapour part of gm, PC = absolute pressure (atm), wB = which rigid body a wall cell belongs to
    var KT = new Float32Array(256), GF = new Uint8Array(256), PHA = new Uint8Array(256), CC = new Float64Array(256), CPN = new Float64Array(256);
    var qr; // latent heat already turned into released vapour (J)
    // ox = oxygen in the gas of a cell (1 = fresh air), rOx = in each closed pocket, rOx0 = what it was when the pocket was measured, rGm = gas in it.
    // hM = the true size of a cell in metres (a drawing unit is 1 mm). Heat uses it. mPer follows the physics world's "Units per meter", which motion uses.
    var ox, areg = null, rOx = [], rOx0 = [], rGm = [], aOpen = [], airAt = 0, airTold = false, dryAt = 0, hM = 0.01, noAir = 0, airFire = 0, choked = 0;
    var q, gm, gv, PC, reg, wB, VOL = 1e-6, NAIR = 4e-5, RG = 8.314, HW = 1, BW = 1 /* how fast fuel burns away */, bodiesL = [], stack = null, rN = [], rI = [], rOpen = [], rGv = [], rGv2 = [], rCells = [];
    var KEYS = [], IDX = {}, SPA = [], MODS = [], RX = null, srcs = [], img = null, off = null, offP = null, raf = 0, last = 0, acc = 0, frameN = 0;
    var view = { emission: true, pressure: true, heat: false }, brush = null, brushMode = 'off', cursor = null;
    PS.active = false; PS.paused = false; PS.time = 0; PS.filled = {};
    function simBounds() {
        var d = A.doc, x1 = 1e18, y1 = 1e18, x2 = -1e18, y2 = -1e18;
        var add = function (p) { if (!isFinite(p.x) || !isFinite(p.y)) return; x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); };
        d.ents.forEach(function (e) {
            if (e.type === 'joint' || e.type === 'text' || e.type === 'dim' || e.type === 'elec') return;
            if (PS.isEmitter(e)) { add(e.p); (e.particle.area || []).forEach(add); return; }
            var b = E.bbox(e); if (b) { add({ x: b.x1, y: b.y1 }); add({ x: b.x2, y: b.y2 }); }
        });
        if (x1 > x2) { var v = d.view, hw = A.cw / 2 / v.scale, hh = A.ch / 2 / v.scale; return { x1: v.cx - hw, y1: v.cy - hh, x2: v.cx + hw, y2: v.cy + hh }; }
        var w = Math.max(x2 - x1, 1), hgt = Math.max(y2 - y1, 1), pad = Math.max(w, hgt) * 0.12;
        return { x1: x1 - pad, y1: y1 - pad * 0.5, x2: x2 + pad, y2: y2 + pad * 1.6 };
    }
    function spIndex(key) {
        if (IDX[key] != null) return IDX[key];
        var s = S[key]; if (!s) return 0;
        var i = KEYS.length; KEYS.push(key); IDX[key] = i;
        // derived values used every step
        var C = s.rho * s.cp / 1e6; // volumetric heat capacity (MJ/m³K)
        var gas = s.ph >= 3, kt = s.kt != null ? s.kt : gas ? 0.025 : 0.5, M = s.M || 0.03;
        SPA[i] = { s: s, ph: s.ph, rho: s.rho, k: s.k, cap: clamp(C, 0.02, 6), col: s.col, alpha: s.alpha || (s.ph >= 3 ? 0.6 : 1),
            gas: gas, kt: kt, M: M, m: s.rho * VOL, C: gas ? 0 : s.rho * s.cp * VOL, cpm: s.cp * M, Lf: s.Lf || 0, Lv: s.Lv || 0 };
        KT[i] = kt; GF[i] = gas ? 1 : 0; PHA[i] = s.ph; CC[i] = gas ? 0 : s.rho * s.cp * VOL; CPN[i] = s.cp * M * NAIR; // fast lookups for the heat loop
        ['meltTo', 'freezeTo', 'boilTo', 'condTo', 'dieTo', 'burnTo', 'leaves'].forEach(function (k) { if (s[k]) spIndex(s[k]); });
        return i;
    }
    function rule(a, b, fn) { var ia = spIndex(a), ib = spIndex(b); RX[ia * 256 + ib] = fn; RX[ib * 256 + ia] = function (i, j) { fn(j, i); }; }
    PS.define = function (key, o) { return S[key] || sp(key, o); }; // fuels (fuel.js) are species too
    sp('cleanfire', { name: 'Clean flame', c: '#5aa0ff', ph: 4, rho: 0.3, cp: 1100, k: 0.12, T: 1300, life: [0.2, 0.7], tint: 1 }); // alcohol, hydrogen: blue, no smoke
    function buildRules(userRules) {
        RX = new Array(65536);
        var set = function (i, key, temp) { if (key === 'air') { ty[i] = 0; gm[i] = Math.max(gm[i], 293.15 / Math.max(50, T[i])); } else change(i, key); own[i] = 0; if (temp != null) T[i] = temp; }; // change() keeps the moles right when a gas forms
        var heat = function (i, j, dT) { T[i] += dT; T[j] += dT; };
        // real chemistry (enthalpies in kJ/mol shown as heat released)
        rule('water', 'fire', function (i, j) { if (Math.random() < 0.05) set(j, 'air'); }); // the flame is quenched; the heat it gave the water already went in through conduction

        rule('water', 'lava', function (i, j) { if (Math.random() < 0.02) set(j, 'stone'); }); // quenching: lava crusts over; the water boils from the heat it receives

        rule('water', 'sodium', function (i, j) { if (Math.random() < 0.25) { set(i, 'lye', T[i] + 380); set(j, 'hydrogen', T[j] + 650); addP(j, 0.6); } }); // 2Na + 2H₂O → 2NaOH + H₂, ΔH −368 kJ/mol
        rule('water', 'liqna', function (i, j) { if (Math.random() < 0.35) { set(i, 'lye', T[i] + 400); set(j, 'hydrogen', T[j] + 700); addP(j, 0.6); } });
        rule('sodium', 'chlorine', function (i, j) { if (Math.random() < 0.2) { set(i, 'salt', 1150); set(j, 'fire', 1400); } }); // 2Na + Cl₂ → 2NaCl, ΔH −411 kJ/mol
        rule('liqna', 'chlorine', function (i, j) { if (Math.random() < 0.3) { set(i, 'salt', 1150); set(j, 'fire', 1400); } });
        rule('salt', 'water', function (i, j) { if (Math.random() < 0.01) { set(j, 'saltwater', T[j] - 1); ty[i] = 0; own[i] = 0; } }); // dissolving, +3.9 kJ/mol (cools)
        rule('salt', 'ice', function (i, j) { if (Math.random() < 0.004) { set(j, 'saltwater', T[j]); } }); // melting-point depression
        rule('salt', 'snow', function (i, j) { if (Math.random() < 0.01) { set(j, 'saltwater', T[j]); } });
        rule('acid', 'iron', function (i, j) { if (Math.random() < 0.02) { set(j, 'hydrogen', T[j] + 30); ty[i] = 0; } }); // Fe + H₂SO₄ → FeSO₄ + H₂
        rule('acid', 'ironpowder', function (i, j) { if (Math.random() < 0.04) { set(j, 'hydrogen', T[j] + 30); ty[i] = 0; } });
        rule('acid', 'stone', function (i, j) { if (Math.random() < 0.03) { set(j, 'co2', T[j] + 10); ty[i] = 0; } }); // CaCO₃ + H₂SO₄ → CaSO₄ + H₂O + CO₂
        rule('acid', 'water', function (i, j) { if (Math.random() < 0.02) heat(i, j, 12); }); // dilution is exothermic
        rule('acid', 'lye', function (i, j) { if (Math.random() < 0.2) { set(i, 'water', T[i] + 30); set(j, 'water', T[j] + 30); } }); // neutralisation, ΔH −57 kJ/mol
        rule('acid', 'sodium', function (i, j) { if (Math.random() < 0.3) { set(j, 'hydrogen', T[j] + 500); set(i, 'salt', T[i] + 300); } });
        rule('water', 'cleanfire', function (i, j) { if (Math.random() < 0.05) set(j, 'air'); });
        rule('co2', 'fire', function (i, j) { set(j, 'smoke', 500); }); // smothers fire

        rule('oxygen', 'fire', function (i, j) { set(i, 'fire', 1600); T[j] = Math.max(T[j], 1600); }); // fire burns hotter in oxygen
        rule('peroxide', 'ironpowder', function (i, j) { if (Math.random() < 0.05) { set(i, 'oxygen', T[i] + 60); } }); // catalytic decomposition
        rule('rust', 'magnesium', function (i, j) { if (T[j] > 700 && Math.random() < 0.05) { set(i, 'moltenfe', 2800); set(j, 'fire', 3000); } });
        rule('ironpowder', 'oxygen', function (i, j) { if (T[i] > 900 && Math.random() < 0.05) { set(i, 'rust', T[i] + 300); set(j, 'spark', 1900); } });
        rule('ironpowder', 'water', function (i, j) { if (Math.random() < 0.0004) set(i, 'rust', T[i]); }); // rusting (slow)
        rule('iron', 'water', function (i, j) { if (Math.random() < 0.00005) set(i, 'rust', T[i]); });
        // rules from the user's Reaction nodes: A + B → product, ΔH from the node (negative = gives off heat)
        (userRules || []).forEach(function (u) {
            var dT = clamp(-u.dH * 2, -250, 2500);
            rule(u.a, u.b, function (i, j) { if (Math.random() < u.chance * 0.3) { set(i, u.prod, T[i] + dT); own[i] = u.own || 0; set(j, dT > 300 ? 'fire' : 'air', T[j] + dT); if (ty[j] === IDX.air) ty[j] = 0; } });
        });
    }
    function inside(pt, poly) { var c = false; for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) { var a = poly[i], b = poly[j]; if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; }
    var cellOf = function (p) { return { x: Math.floor((p.x - B.x1) / cs), y: Math.floor((B.y2 - p.y) / cs) }; };
    function wallCell(x, y, id) {
        if (x < 0 || y < 0 || x >= W || y >= H) return; var k = x + y * W; if (ty[k] === 1) return;
        if (GF[ty[k]] && gm[k] > 0) giveGas(k); // the gas it covers moves next door (nothing is destroyed)
        if (ty[k] > 1) shove(k); // a moving body pushes the particle out of its way
        if (ty[k] === 0 || ty[k] === undefined || ty[k] < 2) { if (ty[k] === 0) { T[k] = id ? T[k] : (A.settings.pAmb || T0); } ty[k] = 1; wB[k] = id; gm[k] = 0; gv[k] = 0; q[k] = 0; }
    }
    function wallLine(a, b, id) {
        var p = cellOf(a), qq = cellOf(b), dx = Math.abs(qq.x - p.x), dy = Math.abs(qq.y - p.y), sx = p.x < qq.x ? 1 : -1, sy = p.y < qq.y ? 1 : -1, err = dx - dy, x = p.x, y = p.y, guard = 0;
        while (guard++ < 100000) {
            wallCell(x, y, id); if (x === qq.x && y === qq.y) break;
            var e2 = 2 * err, both = e2 > -dy && e2 < dx; if (e2 > -dy) { err -= dy; x += sx; } if (both) wallCell(x, y, id); /* a slanted wall has no gaps at its corners */ if (e2 < dx) { err += dx; y += sy; }
        }
    }
    var fitting = false; // walls and parts are being put in place: the air where they stand is just gone, it is not squeezed into what is next to them
    function giveGas(k) {
        if (fitting) { gm[k] = 0; gv[k] = 0; return; }
        var x = k % W, y = (k / W) | 0, nb = [x > 0 ? k - 1 : -1, x + 1 < W ? k + 1 : -1, y > 0 ? k - W : -1, y + 1 < H ? k + W : -1];
        for (var n = 0; n < 4; n++) { var j = nb[n]; if (j >= 0 && ty[j] !== 1 && GF[ty[j]]) { if (gm[j] < 0) gm[j] = 0; ox[j] = (ox[j] * gm[j] + ox[k] * gm[k]) / Math.max(1e-9, gm[j] + gm[k]); gm[j] += gm[k]; gv[j] += gv[k]; gm[k] = 0; gv[k] = 0; return; } }
        // water or walls all around: the gas goes to the nearest gas it can reach through the water, so a boiler never loses steam
        var todo = [k], seen = {}, at = 0; seen[k] = 1; while (at < todo.length && at < 1500) {
            var c = todo[at++], cx = c % W, cy = (c / W) | 0, nx = [cx > 0 ? c - 1 : -1, cx + 1 < W ? c + 1 : -1, cy > 0 ? c - W : -1, cy + 1 < H ? c + W : -1];
            for (var m = 0; m < 4; m++) { var g = nx[m]; if (g < 0 || seen[g] || (ty[g] === 1 && wB[g] <= 0)) continue; seen[g] = 1; if (ty[g] !== 1 && GF[ty[g]]) { if (gm[g] < 0) gm[g] = 0; gm[g] += gm[k]; gv[g] += gv[k]; gm[k] = 0; gv[k] = 0; return; } todo.push(g); }
        }
    }
    function openWay(x0, y0, x1, y1) { var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (var i = 1; i < n; i++) { var c = Math.round(x0 + (x1 - x0) * i / n) + Math.round(y0 + (y1 - y0) * i / n) * W; if (ty[c] === 1 && wB[c] <= 0) return false; } return true; }
    function shove(k) { // move the particle in cell k to a free cell nearby
        var x = k % W, y = (k / W) | 0;
        for (var r = 1; r <= 3; r++) for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
            var xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            var j = xx + yy * W; if (ty[j] === 0 && openWay(x, y, xx, yy)) { if (gm[j] > 0) { var g1 = gm[j], g2 = gv[j]; swap(k, j); gm[k] = g1; gv[k] = g2; giveGas(k); } else swap(k, j); return; }
        }
        // deep in water: it comes out at the nearest free place it can reach, so a boiler does not lose water
        var todo = [k], seen = {}, at = 0; seen[k] = 1; while (at < todo.length && at < 6000) {
            var c = todo[at++], cx = c % W, cy = (c / W) | 0, nx = [cx > 0 ? c - 1 : -1, cx + 1 < W ? c + 1 : -1, cy > 0 ? c - W : -1, cy + 1 < H ? c + W : -1];
            for (var n = 0; n < 4; n++) { var f = nx[n]; if (f < 0 || seen[f] || (ty[f] === 1 && wB[f] <= 0)) continue; seen[f] = 1; if (ty[f] === 0) { var a1 = gm[f], a2 = gv[f]; swap(k, f); if (a1 > 0) { gm[k] = a1; gv[k] = a2; giveGas(k); } return; } todo.push(f); }
        }
        ty[k] = 0; own[k] = 0; // nowhere to go
    }
    function entLines(e, id) {
        var pts = E.loop(e) || E.samples(e); if (!pts || pts.length < 2) return;
        for (var i = 1; i < pts.length; i++) wallLine(pts[i - 1], pts[i], id);
        if (E.loop(e)) wallLine(pts[pts.length - 1], pts[0], id);
    }
    // a moving part is solid: fill its closed outline (gas only pushes on its outside)
    function entFill(e, id) {
        var pts = E.loop(e); if (!pts || pts.length < 3) return;
        var y1 = 1e18, y2 = -1e18; pts.forEach(function (p) { y1 = Math.min(y1, p.y); y2 = Math.max(y2, p.y); });
        var ca = cellOf({ x: 0, y: y2 }).y, cb = cellOf({ x: 0, y: y1 }).y;
        for (var cy = Math.max(0, ca); cy <= Math.min(H - 1, cb); cy++) {
            var wy = B.y2 - (cy + 0.5) * cs, xs = [];
            for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) { var a = pts[i], b = pts[j]; if ((a.y > wy) !== (b.y > wy)) xs.push(a.x + (wy - a.y) * (b.x - a.x) / (b.y - a.y)); }
            xs.sort(function (u, v) { return u - v; });
            for (var k = 0; k + 1 < xs.length; k += 2) {
                var c1 = Math.max(0, Math.ceil((xs[k] - B.x1) / cs - 0.5)), c2 = Math.min(W - 1, Math.floor((xs[k + 1] - B.x1) / cs - 0.5));
                for (var cx = c1; cx <= c2; cx++) { var c = cx + cy * W; if (ty[c] === 1) continue; if (GF[ty[c]] && gm[c] > 0) giveGas(c); if (ty[c] > 1) shove(c); ty[c] = 1; wB[c] = id; gm[c] = 0; gv[c] = 0; q[c] = 0; }
            }
        }
    }
    var skipEnt = function (e) { return e.type === 'point' || e.type === 'joint' || e.type === 'text' || e.type === 'dim' || e.type === 'hatch' || e.type === 'elec'; };
    function rasterWalls() { // the drawing's shapes are walls; shapes on moving rigid bodies are re-drawn every step
        fitting = true;
        for (var i = 0; i < N; i++) if (ty[i] === 1) { ty[i] = 0; gm[i] = 1; wB[i] = 0; }
        bodiesL = [];
        var PH = A.physics, byBody = new Map();
        A.doc.ents.forEach(function (e) {
            if (skipEnt(e)) return;
            var body = PH && PH.active && PH.bodyOf ? PH.bodyOf(e) : null;
            if (body && body.isDynamic && body.isDynamic()) {
                var L = byBody.get(body);
                if (!L) {
                    L = { body: body, ents: [], F: { x: 0, y: 0 }, Tq: 0, n: 0 }; byBody.set(body, L); bodiesL.push(L);
                    // seal friction: a piston in a cylinder is damped by its rings (stops the gas-spring bounce)
                    var slid = A.doc.ents.some(function (j) { return j.type === 'joint' && j.kind === 'slider' && (j.a === e.id || j.b === e.id || (e.group && A.byId(j.a) && A.byId(j.a).group === e.group)); });
                    if (slid) L.slid = true; if (slid && body.setLinearDamping) body.setLinearDamping(Math.max(body.getLinearDamping ? body.getLinearDamping() : 0, 6));
                }
                L.ents.push(e); return;
            }
            entLines(PH && PH.active ? PH.shown(e) : e, 0);
        });
        if (!edgesOpen()) { for (var x = 0; x < W; x++) for (var y = 0; y < H; y++) if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { ty[x + y * W] = 1; gm[x + y * W] = 0; } }
        else if (A.physics && A.physics.world().ground) { for (var x2 = 0; x2 < W; x2++) { ty[x2 + (H - 1) * W] = 1; gm[x2 + (H - 1) * W] = 0; } } // the ground
        bodiesL.forEach(solid);
        moveBodyWalls(); findValves(); fitting = false;
        coarseWalls();
    }
    // lines that are glued into a closed box (a piston drawn with four lines) are one solid part, like a closed outline. A rod on it is thin: steam goes round it
    function solid(L) {
        if (!L.slid) return; var near = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y) < 1; }, segs = [], shut = false;
        L.ents.forEach(function (e) { if (E.loop(e)) { shut = true; return; } var pts = e.type === 'line' ? [e.a, e.b] : e.type === 'pline' ? e.pts : null; if (pts && pts.length > 1) segs.push({ e: e, pts: pts, a: pts[0], b: pts[pts.length - 1] }); });
        var left = segs.slice(), n = -1, meets = function (q, me) { return left.some(function (o) { return o !== me && (near(o.a, q) || near(o.b, q)); }); };
        while (n !== left.length) { n = left.length; left = left.filter(function (g) { return meets(g.a, g) && meets(g.b, g); }); }
        L.fills = []; while (left.length) {
            var g = left.shift(), pts = g.pts.slice(), more = true;
            while (more && !near(pts[0], pts[pts.length - 1])) { more = false; for (var i = 0; i < left.length; i++) { var o = left[i], end = pts[pts.length - 1]; if (near(o.a, end) || near(o.b, end)) { pts = pts.concat((near(o.a, end) ? o.pts : o.pts.slice().reverse()).slice(1)); left.splice(i, 1); more = true; break; } } }
            if (pts.length > 3 && near(pts[0], pts[pts.length - 1])) { L.fills.push({ id: g.e.id, type: 'pline', closed: true, pts: pts.slice(0, -1) }); shut = true; }
        }
        if (shut) L.ents = L.ents.filter(function (e) { return e.type !== 'line' || L.fills.some(function (f) { return f.pts.some(function (q) { return near(q, e.a); }) && f.pts.some(function (q) { return near(q, e.b); }); }); });
    }
    // ---------- the steam valve of an engine ----------
    // A piston on a slider that turns a wheel through a rod (hinges at both ends, the wheel pinned to the background) is a steam engine.
    // The valve sits where the pipe enters the cylinder. Going out, steam from the boiler pushes. Coming back, the pipe is shut and the used steam
    // leaves to the air. Without it the piston would make one stroke and stay there.
    var valves = [], vRun = 0, tooShort = false;
    function findValves() {
        valves = []; bodiesL.forEach(function (L) { L.valve = null; }); var P = A.physics; if (!P || !P.active || !bodiesL.length) return; var J = A.doc.ents.filter(function (e) { return e.type === 'joint'; }), bo = function (id) { var e = id != null && A.byId(id); return e ? P.bodyOf(e) : null; }, moves = function (b) { return !!(b && b.isDynamic()); }, fixed = function (b) { return !b || !b.isDynamic(); };
        var links = J.filter(function (j) { return j.kind === 'hinge' || j.kind === 'motor'; }).map(function (j) { return [bo(j.a), bo(j.b), j]; }), others = function (b) { return links.filter(function (l) { return (l[0] === b && moves(l[1])) || (l[1] === b && moves(l[0])); }).map(function (l) { return l[0] === b ? l[1] : l[0]; }); };
        bodiesL.forEach(function (L, k) {
            var j = J.filter(function (s) { return s.kind === 'slider' && s.p2 && (bo(s.a) === L.body || bo(s.b) === L.body); })[0]; if (!j || (j.params && j.params.valve === false)) return;
            var wheel = null, arm = null; others(L.body).forEach(function (rod) { others(rod).forEach(function (w) { if (w !== L.body && links.some(function (l) { return (l[0] === w && fixed(l[1])) || (l[1] === w && fixed(l[0])); })) { wheel = w; arm = rod; } }); }); if (!wheel) return;
            var dx = j.p2.x - j.p.x, dy = j.p2.y - j.p.y, across = Math.abs(dx) > Math.abs(dy); if (Math.min(Math.abs(dx), Math.abs(dy)) > 0.12 * Math.max(Math.abs(dx), Math.abs(dy))) return; // only cylinders that lie or stand straight
            var x1 = W, x2 = -1, y1 = H, y2 = -1; for (var i = 0; i < N; i++) if (wB[i] === k + 1) { var x = i % W, y = (i / W) | 0; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; } if (x2 < 0) return;
            L.pair = []; [1, -1].forEach(function (s) { // the end of the cylinder on each side: most rows stop at the same wall, the rest is the opening of the pipe
                if (L.valve) return; var a1 = (across ? y1 : x1) + 1, a2 = (across ? y2 : x2) - 1, from = across ? (s > 0 ? x2 : x1) : (s > 0 ? y2 : y1), top = across ? W : H, ends = [], hist = {}, best = 0, head = -1, a, c, at = function (a0, c0) { return across ? c0 + a0 * W : a0 + c0 * W; };
                for (a = a1; a <= a2; a++) { for (c = from + s; c >= 0 && c < top && !(ty[at(a, c)] === 1 && wB[at(a, c)] === 0); c += s); ends[a] = c; if (c > 0 && c < top - 1) { hist[c] = (hist[c] || 0) + 1; if (hist[c] > best) { best = hist[c]; head = c; } } }
                if (best < Math.max(2, (a2 - a1 + 1) * 0.3)) return; var port = []; for (a = a1; a <= a2; a++) if ((ends[a] - head) * s > 0) port.push(at(a, head)); else if ((ends[a] - head) * s < -1) return; if (port.length > (a2 - a1 + 1) * 0.7) return; var way = across ? s : s * W, twin = !port.length; if (twin) { var sp = sidePort(at, a1, a2, head, from, s, across); if (!sp) return; port = sp.port; way = sp.way; }
                var pin = function (b1, b2) { var l = links.filter(function (q2) { return (q2[0] === b1 && (b2 ? q2[1] === b2 : fixed(q2[1]))) || (q2[1] === b1 && (b2 ? q2[0] === b2 : fixed(q2[0]))); })[0]; return P.shown(l[2]).p; }, c1 = pin(wheel, null), c2 = pin(wheel, arm), c3 = pin(L.body, arm);
                // room: how far the piston must go to the end wall for a full turn, and how far it can
                var crank = Math.hypot(c2.x - c1.x, c2.y - c1.y), len = Math.hypot(c3.x - c2.x, c3.y - c2.y), ahead = across ? (c3.x - c1.x) * s : -(c3.y - c1.y) * s, off1 = across ? c3.y - c1.y : c3.x - c1.x, reach = ahead > 0 ? Math.sqrt(Math.max(0, (len + crank) * (len + crank) - off1 * off1)) : -Math.sqrt(Math.max(0, (len - crank) * (len - crank) - off1 * off1));
                var short1 = reach - ahead - ((head - from) * s - 1) * cs, tight = len < crank + Math.abs(off1);
                if (PS.onEngine && (short1 > cs * 0.6 || tight) && !tooShort && !(A.linkage && A.linkage.asking)) { tooShort = true; PS.onEngine(tight ? null : short1 + cs, tight ? null : { body: L.body, dx: across ? -s * (short1 + cs * 1.5) : 0, dy: across ? 0 : s * (short1 + cs * 1.5) }); }
                var vv = { way: way, L: L, wheel: wheel, s: s, across: across, a1: a1, a2: a2, head: head, port: port, at: at, out: false, shut: false, still: 0, turn: 0, gap0: -short1 / cs, stroke: Math.max(1, 2 * crank / cs) }; if (twin) { L.pair.push(vv); return; } L.valve = vv; valves.push(vv);
            });
            // steam on both sides of the piston: a port near each end of the cylinder, and a steam chest over them
            if (!L.valve && L.pair.length === 2) { var m1 = L.pair[0], m2 = L.pair[1]; m2.mate = m1; m1.mateOf = m2; m1.look = 40; m1.both = m2.both = true; L.valve = m1; valves.push(m1, m2); 
                var gear = [wheel]; for (var g0 = 0; g0 < gear.length; g0++) others(gear[g0]).forEach(function (b2) { if (b2 !== L.body && gear.indexOf(b2) < 0) gear.push(b2); }); // rods, rocker and slide valve hang in the air: only the piston is pushed
                bodiesL.forEach(function (M) { if (gear.indexOf(M.body) >= 0) M.ghost = true; }); chest(L, m1.port.concat(m2.port), m1.way); }
        });
    }
    function sidePort(at, a1, a2, head, from, s, across) { // an opening in the long wall of the cylinder, between the piston and the end
        var out = null; [-1, 1].forEach(function (d) {
            if (out) return; var hist = {}, best = 0, wall = -1, c, a, lim = across ? H : W, start = d < 0 ? a1 : a2, first = {};
            for (c = head - s; (c - from) * s > 0; c -= s) { for (a = start; a >= 0 && a < lim && Math.abs(a - start) < 6 && ty[at(a, c)] !== 1; a += d); if (Math.abs(a - start) < 6 && a >= 0 && a < lim) { first[c] = a; hist[a] = (hist[a] || 0) + 1; if (hist[a] > best) { best = hist[a]; wall = a; } } }
            if (!best) return; var port = []; for (c = head - s; (c - from) * s > 0; c -= s) if (ty[at(wall, c)] !== 1 && first[c] !== wall) port.push(at(wall, c));
            if (port.length) out = { port: port, way: across ? d * W : d };
        }); return out;
    }
    function chest(L, ports, way) { // what the ports open into. The slide valve in it is only for show: the steam goes by the place of the piston, so it must not shut the chest off
        var seen = new Uint8Array(N), todo = [], hit = {}, wet = false, open = false, w = IDX.water; ports.forEach(function (i) { seen[i] = 1; }); ports.forEach(function (i) { var o = i + way; if (!seen[o]) { seen[o] = 1; todo.push(o); } });
        while (todo.length) {
            var i = todo.pop(), x = i % W, y = (i / W) | 0; if (ty[i] === 1 && wB[i] <= 0) continue; if (wB[i] > 0) { var M = bodiesL[wB[i] - 1]; if (M === L) continue; hit[wB[i] - 1] = 1; }
            if (w > 1 && ty[i] === w) wet = true; if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { open = true; continue; }
            [i - 1, i + 1, i - W, i + W].forEach(function (n) { if (!seen[n]) { seen[n] = 1; todo.push(n); } });
        }
        Object.keys(hit).forEach(function (k) { if (bodiesL[k].slid) bodiesL[k].ghost = true; }); for (var j = 0; j < N; j++) if (wB[j] > 0 && bodiesL[wB[j] - 1].ghost) { ty[j] = 0; wB[j] = 0; gm[j] = 1; gv[j] = 0; }
        return open ? 'open' : wet ? '' : 'shut';
    }
    function eachInside(v, fn) { // the cells between the piston and the end of the cylinder
        for (var a = v.a1; a <= v.a2; a++) for (var c = v.head - v.s; c >= 0 && c < (v.across ? W : H); c -= v.s) { var i = v.at(a, c); if (wB[i] > 0) break; if (ty[i] !== 1) fn(i); }
    }
    var wetAt = -99, wetYes = false;
    function boiler() { // is there water in this drawing? Then pressure in the boiler is enough to start the engine, also while it is still mostly hot air
        if (Math.abs(frameN - wetAt) < 30) return wetYes; wetAt = frameN; var w = IDX.water; wetYes = false; if (w > 1) for (var i = 0; i < N; i++) if (ty[i] === w) { wetYes = true; break; } return wetYes;
    }
    function runValves(dt) {
        valves.forEach(function (v) {
            var b = v.L.body, q1 = b.getLinearVelocity(), speed = -(v.across ? q1.x : -q1.y) * v.s, w = v.wheel.getAngularVelocity(), wet = 0, was = v.out; v.speed = speed; // speed: away from the end of the cylinder
            if (!v.steam) { v.port.forEach(function (i) { if (v.both) i += v.way; var r = reg[i]; if (r >= 0 && !rOpen[r] && (rGv[r] > 0.05 * rN[r] || (PC[i] > 1.5 && boiler()))) wet++; }); if (!wet) { if (v.both) { v.out = v.shut = true; plug(v); if (v.look && !PS.paused && --v.look === 1 && boiler()) PS.onChest && PS.onChest(chest(v.L, v.port.concat(v.mateOf.port), v.way)); } return; } v.steam = true; if (b.setLinearDamping) b.setLinearDamping(0.4); } // other engines (gas, explosions) are left alone
            var gap = -1; for (var c5 = v.head - v.s; c5 >= 0 && c5 < (v.across ? W : H); c5 -= v.s) { gap++; if (wB[v.at((v.a1 + v.a2) >> 1, c5)] > 0) break; }
            // like the valve gear of a real engine it goes by where the piston is: at the far end the steam is let out, or its pressure would hold the piston there for ever. Near the pipe fresh steam comes in
            var pos = (gap - v.gap0) / v.stroke, turned = v.wheel.getAngle(); if (pos > 0.94) v.out = true; else if (pos < 0.06 || gap <= 1) v.out = false; else if (speed < -0.4) v.out = true; else if (speed > 0.4 || !v.out) v.out = false;
            v.want = v.out; if (v.mate) v.out = v.want = !v.mate.want; // the two ends take turns
            if (v.mark == null || Math.abs(turned - v.mark) > 0.4) { if (v.mark != null) v.turn = turned > v.mark ? 1 : -1; v.mark = turned; v.still = 0; } else v.still += dt; // rocking on the spot is standing still
            v.ready = 0; v.port.forEach(function (i) { var o = i + v.way; if (ty[o] !== 1) v.ready = Math.max(v.ready, PC[o]); }); // the pressure waiting behind the valve
            // a boiler with no pressure left would suck the piston in: shut it off and let air into the cylinder until there is pressure again
            if (v.ready > 0) { if (v.ready < 1.03) v.low = true; else if (v.low && v.ready > 1.3) { v.low = false; if (!v.both) v.out = pos > 0.94; } } if (v.low) v.out = true;
            var before = v.shut; v.shut = v.out || (Math.abs(w) > 2 && pos > 0.4); // the pipe is shut after 40% of the stroke: the steam in the cylinder goes on pushing while it expands
            if (before && !v.shut) { v.port.forEach(function (i) { if (wB[i] === -5) { ty[i] = 0; wB[i] = 0; gm[i] = 1; gv[i] = 0; ox[i] = 0; T[i] = 373; q[i] = 0; } }); newGrid = true; }
            if (v.out !== was) {
                if (v.out) { var o = v.at((v.a1 + v.a2) >> 1, v.head - v.s * 2), n = load > 1 ? 10 : 24, c0 = SPA[spIndex('steam')].col, ox1 = v.across ? o % W : v.a2, oy1 = v.across ? v.a1 - 2 : (o / W) | 0; // a puff of used steam
                    for (var p = 0; p < n && PC[o] > 1.05 && free.length < FREE; p++) free.push({ x: B.x1 + (ox1 + (Math.random() - 0.5) * 3) * cs, y: B.y2 - (oy1 - Math.random() * 3) * cs, vx: (Math.random() - 0.5) * 16 * cs, vy: (22 + Math.random() * 26) * cs, t: 0, L: 1 + Math.random() * 1.6, s: cs * 1.3, c: c0, a: 0.6, g: 0, gas: true, st: 1.5, w: Math.random() * TAU }); }
                newGrid = true;
            }
            if (v.shut) plug(v);
            if (v.out) eachInside(v, function (i) { if (PHA[ty[i]] === 2 && ty[i] > 1) { ty[i] = 0; gm[i] = 1; gv[i] = q[i] = 0; } }); // water in the cylinder is drained with it
        });
    }
    function plug(v) { v.port.forEach(function (i) { if (ty[i] !== 1) { if (GF[ty[i]] && gm[i] > 0) giveGas(i); if (ty[i] > 1) shove(i); ty[i] = 1; wB[i] = -5; gm[i] = gv[i] = q[i] = 0; newGrid = true; } }); }
    function moveBodyWalls() {
        if (!bodiesL.length) return;
        for (var i = 0; i < N; i++) if (wB[i] > 0) { ty[i] = 0; wB[i] = 0; gm[i] = -1; gv[i] = 0; }
        bodiesL.forEach(function (L, k) { if (L.ghost) return; L.ents.concat(L.fills || []).forEach(function (e) { var sh2 = A.physics.shown(e); entLines(sh2, k + 1); entFill(sh2, k + 1); }); });
        for (var f = 0; f < N; f++) if (gm[f] < 0) gm[f] = 0;
        // piston rings: close a gap of one or two cells between a moving part and a wall it slides along
        for (var i2 = 0; i2 < N; i2++) {
            if (wB[i2] <= 0 || ty[i2] !== 1) continue;
            var x = i2 % W, y = (i2 / W) | 0;
            for (var d = -1; d <= 1; d += 2) for (var g = 2; g <= 3; g++) {
                var xx = x + d * g; if (xx >= 0 && xx < W && ty[y * W + xx] === 1 && wB[y * W + xx] === 0) { for (var k2 = 1; k2 < g; k2++) { var c = y * W + x + d * k2; if (ty[c] === 0 || SPA[ty[c]].gas) { ty[c] = 1; wB[c] = wB[i2]; gm[c] = 0; gv[c] = 0; } } }
                var yy = y + d * g; if (yy >= 0 && yy < H && ty[yy * W + x] === 1 && wB[yy * W + x] === 0) { for (var k3 = 1; k3 < g; k3++) { var c2 = (y + d * k3) * W + x; if (ty[c2] === 0 || SPA[ty[c2]].gas) { ty[c2] = 1; wB[c2] = wB[i2]; gm[c2] = 0; gv[c2] = 0; } } }
            }
        }
    }
    function coarseWalls() {
        for (var ay = 0; ay < Ah; ay++) for (var ax = 0; ax < Aw; ax++) {
            var n = 0, w = 0; for (var yy = ay * AF; yy < Math.min(H, ay * AF + AF); yy++) for (var xx = ax * AF; xx < Math.min(W, ax * AF + AF); xx++) { n++; if (ty[xx + yy * W] === 1) w++; }
            AWall[ax + ay * Aw] = w * 2 > n ? 1 : 0;
        }
    }
    function spawn(i, si, temp, o) {
        var s = SPA[si].s; ty[i] = si; own[i] = o || 0; T[i] = temp != null ? temp : (s.T || A.settings.pAmb || T0);
        var m = o ? MODS[o - 1] : null;
        life[i] = m && m.life ? Math.max(0.05, m.life + (Math.random() * 2 - 1) * m.lifeRand) : s.life ? s.life[0] + Math.random() * (s.life[1] - s.life[0]) : 0;
        sh[i] = Math.random() * 255; vx[i] = 0; vy[i] = 0; q[i] = 0;
        if (!SPA[si].gas) ox[i] = 1; else if (KEYS[si] === 'oxygen') ox[i] = 4.76; else if (SPA[si].ph === 3 && KEYS[si] !== 'smoke') ox[i] = 0; // flames and smoke are in the air that was there
        if (SPA[si].gas) { gm[i] = 293.15 / Math.max(50, T[i]); gv[i] = KEYS[si] === 'steam' ? gm[i] : 0; } else { gm[i] = 0; gv[i] = 0; } // gas enters at room pressure
        if (s.spawnP) addP(i, s.spawnP);
    }
    // a burst of gas: a pressure wave (open air) and extra gas (counts in a closed vessel)
    function addP(i, p) {
        var x = i % W, y = (i / W) | 0, a = ((x / AF) | 0) + ((y / AF) | 0) * Aw; if (a >= 0 && a < AP.length) AP[a] += p;
        if (gm && (ty[i] === 0 || SPA[ty[i]].gas)) gm[i] += p * 2;
    }
    function build() {
        var solo = soloNow = !A.doc.ents.some(PS.isEmitter); B = solo && A.fuel ? A.fuel.bounds(RES[A.settings.pRes || 'med']) : simBounds();
        var res = RES[A.settings.pRes || 'med'], bw = B.x2 - B.x1, bh = B.y2 - B.y1;
        cs = B.cs || Math.max(bw, bh) / res; W = Math.max(8, Math.ceil(bw / cs)); H = Math.max(8, Math.ceil(bh / cs)); N = W * H;
        mPer = cs / (A.physics ? A.physics.world().upm || 100 : 100);
        ty = new Uint8Array(N); own = new Uint8Array(N); T = new Float32Array(N); vx = new Float32Array(N); vy = new Float32Array(N); life = new Float32Array(N); sh = new Uint8Array(N); st = new Uint8Array(N);
        q = new Float32Array(N); qr = new Float32Array(N); gm = new Float32Array(N); gv = new Float32Array(N); PC = new Float32Array(N); reg = new Int32Array(N); wB = new Int16Array(N); stack = new Int32Array(N);
        T.fill(A.settings.pAmb || T0); gm.fill(293.15 / (A.settings.pAmb || T0)); PC.fill(1);
        hM = cs / 1000; ox = new Float32Array(N); ox.fill(1); areg = new Int32Array(N); areg.fill(-1); rOx = []; rOx0 = []; rGm = []; aOpen = []; airAt = 0; noAir = airFire = choked = 0;
        VOL = hM * hM * hM; NAIR = 101325 * VOL / (RG * 293.15); // one cell is a cube
        Aw = Math.ceil(W / AF); Ah = Math.ceil(H / AF); AP = new Float32Array(Aw * Ah); AU = new Float32Array(Aw * Ah); AV = new Float32Array(Aw * Ah); AWall = new Uint8Array(Aw * Ah);
        KEYS = []; IDX = {}; SPA = []; MODS = []; flameMods = {}; // the colors of flames are numbered anew each time
        spIndex('air'); spIndex('wall'); // 0 = air, 1 = drawing walls
        img = new ImageData(W, H); off = document.createElement('canvas'); off.width = W; off.height = H;
        offP = document.createElement('canvas'); offP.width = Aw; offP.height = Ah;
        tooShort = false; vRun = A.physics && A.physics.active ? A.physics.runs : 0; full = true; newGrid = true; heatN = heatDt = reactDt = 0; seen32 = null;
        rasterWalls();
        placeGrains();
        // emitters
        srcs = []; PS.filled = {}; var userRules = [];
        A.doc.ents.forEach(function (e) {
            if (!PS.isEmitter(e)) return;
            var it = PS.item(e.particle.pid); if (!it) return;
            ensureDefs(it);
            var total = PS.countFor(e), n = it.emitters.length;
            if (!e.particle.area || e.particle.area.length < 3) total = Math.min(total, it.max || 5000); // an area holds what fits in it
            it.emitters.forEach(function (em, k) {
                MODS.push(em.mods || {}); var o = MODS.length;
                var si0 = spIndex(em.sp), loop = e.particle.loop != null ? !!e.particle.loop : (SPA[si0].ph === 4 && !em.burst);
                var src = { e: e, em: em, si: si0, own: o, left: Math.ceil(total / n), acc: 0, temp: e.particle.temp, k: k, n: n, loop: loop, per: Math.ceil(total / n) };
                if (em.color) { var s0 = SPA[src.si]; src.col = hex(em.color); }
                srcs.push(src);
            });
            (it.rules || []).forEach(function (u) { MODS.push(u.mods || {}); userRules.push(Object.assign({ own: MODS.length }, u)); });
        });
        buildRules(userRules);
        // fill areas now (bottom first)
        srcs.forEach(function (src) {
            var q = src.e.particle; if (!q.area || q.area.length < 3) return;
            var cells = [], bx = { x1: 1e18, y1: 1e18, x2: -1e18, y2: -1e18 };
            q.area.forEach(function (p) { bx.x1 = Math.min(bx.x1, p.x); bx.y1 = Math.min(bx.y1, p.y); bx.x2 = Math.max(bx.x2, p.x); bx.y2 = Math.max(bx.y2, p.y); });
            var a = cellOf({ x: bx.x1, y: bx.y2 }), b = cellOf({ x: bx.x2, y: bx.y1 });
            for (var y = Math.max(0, a.y); y <= Math.min(H - 1, b.y); y++) for (var x = Math.max(0, a.x); x <= Math.min(W - 1, b.x); x++) {
                var i = x + y * W; if (ty[i] !== 0) continue;
                if (inside({ x: B.x1 + (x + 0.5) * cs, y: B.y2 - (y + 0.5) * cs }, q.area)) cells.push(i);
            }
            cells.sort(function (i, j) { return (j / W | 0) - (i / W | 0) || ((i % W) - (j % W)); });
            var want = src.left, put = 0;
            // several materials share the area: interleave them row by row
            for (var c = src.k; c < cells.length && put < want; c += src.n) { var cc = cells[c]; if (ty[cc] === 0) { spawn(cc, src.si, src.temp, src.own); put++; } }
            src.left = 0; PS.filled[src.e.id] = true;
        });
    }
    // ---------- poured fuel and other grains that belong to the drawing (doc.grains, see fuel.js) ----------
    // { cs: cell size (mm), x, y: top left corner, w, h, d: depth (mm), k: species, r: runs of [count, species + 1 or 0] in base 36 }
    PS.decode = function (g) { var o = new Uint8Array(g.w * g.h), i = 0; g.r.split(' ').forEach(function (t) { var q = t.split('.'), n = parseInt(q[0], 36), v = q[1] ? parseInt(q[1], 36) : 0; if (v) o.fill(v, i, i + n); i += n; }); return o; };
    function placeGrains() {
        var g = A.doc.grains; if (!g) return; PS.lib().forEach(ensureDefs); var c = PS.decode(g), k = g.k.map(function (s) { return S[s] ? spIndex(s) : 0; });
        for (var y = g.h - 1; y >= 0; y--) for (var x = 0; x < g.w; x++) { var v = c[x + y * g.w]; if (!v || !k[v - 1]) continue; var p = cellOf({ x: g.x + (x + 0.5) * g.cs, y: g.y - (y + 0.5) * g.cs }); if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) continue; var i = p.x + p.y * W; if (ty[i] === 0) spawn(i, k[v - 1], null, 0); }
    }
    PS.reloadGrains = function () { if (!ty) return; for (var i = 0; i < N; i++) if (ty[i] > 1 && !own[i]) { ty[i] = 0; gm[i] = 1; gv[i] = 0; T[i] = A.settings.pAmb || T0; } placeGrains(); wake(); };
    var keepIt = function (i) { var P = SPA[ty[i]]; return ty[i] > 1 && !own[i] && P.ph < 4 && !P.s.life; };
    PS.encode = function (depth) { // only the box that has grains in it
        if (!ty) return null; var x1 = W, y1 = H, x2 = -1, y2 = -1, i, x, y; for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (keepIt(x + y * W)) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; }
        if (x2 < 0) return null; var keys = [], at = {}, out = [], n = 0, was = -1; for (y = y1; y <= y2; y++) for (x = x1; x <= x2; x++) { i = x + y * W; var v = 0; if (keepIt(i)) { v = at[ty[i]]; if (!v) { keys.push(KEYS[ty[i]]); v = at[ty[i]] = keys.length; } } if (v === was) n++; else { if (n) out.push(n.toString(36) + (was ? '.' + was.toString(36) : '')); was = v; n = 1; } }
        out.push(n.toString(36) + (was ? '.' + was.toString(36) : '')); return { cs: cs, x: B.x1 + x1 * cs, y: B.y2 - y1 * cs, w: x2 - x1 + 1, h: y2 - y1 + 1, d: depth, k: keys, r: out.join(' ') };
    };
    PS.solo = function () { return PS.active && !srcs.length; };
    PS.covers = function (p) { return !!B && p.x > B.x1 && p.x < B.x2 && p.y > B.y1 && p.y < B.y2; };
    PS.rebuild = function () { if (PS.active) { build(); wake(); } };
    PS.flames = function () { var n = 0; if (ty) for (var i = 0; i < N; i++) if (ty[i] > 1 && (SPA[ty[i]].ph === 4 || (SPA[ty[i]].s.fu && SPA[ty[i]].s.ign && !SPA[ty[i]].gas && T[i] >= SPA[ty[i]].s.ign))) n++; return n; };
    PS.wet = function (p, r) { // what can be lit near a point: 'yes', 'no' (something else is there) or null
        if (!ty) return null; var c = cellOf(p), hit = null; for (var y = c.y - r; y <= c.y + r; y++) for (var x = c.x - r; x <= c.x + r; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; var P = SPA[ty[x + y * W]]; if (ty[x + y * W] > 1 && P.ph < 4) { if (P.s.fu && P.s.ign) return { yes: true, key: P.s.key, x: B.x1 + (x + 0.5) * cs, y: B.y2 - (y + 0.5) * cs }; if (P.s.fu) hit = { key: P.s.key }; } } return hit;
    };
    PS.fireAt = function (x1, x2, y, put) { // flames along a line: put some there, or look for some
        if (!ty) return false; var a = cellOf({ x: x1, y: y }), b = cellOf({ x: x2, y: y }); for (var yy = a.y - 3; yy <= a.y + 1; yy++) for (var x = Math.max(0, a.x - 2); x <= Math.min(W - 1, b.x + 2); x++) { if (yy < 0 || yy >= H) continue; var i = x + yy * W; if (put) { if (ty[i] === 0 && Math.random() < 0.1) spawn(i, spIndex('fire'), 1300, 0); } else if (SPA[ty[i]].ph === 4) return true; } if (put) wake(); return false;
    };
    // when nothing moves or burns any more the simulation rests, so an idle drawing costs nothing
    var still = 0, lastSum = 0; function wake() { still = 0; } PS.wake = wake; PS.resting = function () { return still > 90; };
    function rest() { if (srcs.length || brush || PS.match || free.length || (A.physics && A.physics.active)) { still = 0; return; } if (frameN % 15) return; var s = 0, n = 0, hotN = 0; for (var i = 0; i < N; i++) { var t = ty[i]; if (t < 2) continue; if (SPA[t].gas) { hotN += SPA[t].ph === 4 || SPA[t].s.life ? 1 : 0; if (SPA[t].s.fu) hotN += 0; n++; } else { s += (i / W) | 0; n++; if (T[i] > 420) hotN++; } } still = hotN || Math.abs(s - lastSum) > Math.max(1, n * 0.0015) ? 0 : still + 15; lastSum = s; }
    function emit(dt) {
        srcs.forEach(function (src) {
            if (src.left <= 0) return;
            var em = src.em, val = function (f, def) { if (!f) return def; if (f.expr) { var v = evalExpr(f.expr, PS.time); return isFinite(v) ? v : def; } if (f.rnd) return f.rnd[0] + Math.random() * (f.rnd[1] - f.rnd[0]); return isFinite(f.v) ? f.v : def; };
            if (src.loop) src.left = src.per; // a burner keeps going
            var rate = src.loop ? Math.max(val(em.rate, 50), 1) : Math.max(val(em.rate, 50), src.left / 20, 1), speed = val(em.speed, 2) / mPer, dir = val(em.dir, 90) * Math.PI / 180, spread = val(em.spread, 30) * Math.PI / 180;
            var n = em.burst ? src.left : (src.acc += rate * dt) | 0; src.acc -= em.burst ? 0 : n; n = Math.min(n, src.left);
            var c = cellOf(src.e.p);
            if (src.n > 1) { var off2 = (src.k - (src.n - 1) / 2) * 10; c.x -= Math.round(Math.cos(dir) * off2); c.y += Math.round(Math.sin(dir) * off2); } // side by side, facing their direction
            var r = em.burst ? Math.max(2, Math.sqrt(n) * 0.6) : em.shape === 'Line' ? 10 : em.shape === 'Circle' || em.shape === 'Box' ? 3 : 1;
            for (var k = 0; k < n; k++) {
                var x = c.x, y = c.y;
                if (em.shape === 'Line') x += Math.round((Math.random() * 2 - 1) * r);
                else if (r > 1) { var a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * r; x += Math.round(Math.cos(a) * rr); y += Math.round(Math.sin(a) * rr); }
                if (x < 0 || y < 0 || x >= W || y >= H) { src.left--; continue; }
                var i = x + y * W;
                if (ty[i] !== 0) { // look for a free cell nearby
                    var found = -1; for (var t = 0; t < 6 && found < 0; t++) { var xx = x + ((Math.random() * 5) | 0) - 2, yy = y + ((Math.random() * 5) | 0) - 2; if (xx >= 0 && yy >= 0 && xx < W && yy < H && ty[xx + yy * W] === 0) found = xx + yy * W; }
                    if (found < 0) break; i = found;
                }
                spawn(i, src.si, src.temp != null ? src.temp : (em.mods && em.mods.temp) || (em.mods && em.mods.glow ? 1000 + 600 * em.mods.glow : null), src.own);
                var ang = dir + (Math.random() - 0.5) * spread, sp2 = speed * (0.8 + Math.random() * 0.4);
                vx[i] = Math.cos(ang) * sp2; vy[i] = -Math.sin(ang) * sp2;
                src.left--;
            }
        });
    }
    // ---------- no roof: what leaves the grid flies on by itself, over the rest of the drawing ----------
    // The air stands still at the edges of the grid, so gases are let go a little before them, at the speed they had on the way up.
    var free = [], rise = 25, band = 0, out = 0, flow1 = 25, soloNow = false, FREE = 5000, EDGE = 9;
    function edgesOpen() { return soloNow || (A.settings.pEdges || 'open') === 'open'; } // poured fuel is never in a closed box
    function letGo(i, x, y) {
        var P = SPA[ty[i]], gas = P.ph >= 3; if (free.length < (load > 1 ? 1500 : FREE)) { var m = own[i] ? MODS[own[i] - 1] : null, c = m && m.c0 ? hex(m.c0) : own[i] && srcCol[own[i]] ? srcCol[own[i]] : P.col, L = P.ph === 4 ? Math.max(0.15, life[i]) : gas ? (load > 1 ? 2.5 + Math.random() * 2.5 : 5 + Math.random() * 5) : 6, up = P.rho < 1.204;
            free.push({ x: B.x1 + (x + 0.5) * cs, y: B.y2 - (y + 0.5) * cs, vx: clamp(vx[i], -6, 6) * cs, vy: gas && up ? rise * (0.75 + Math.random() * 0.5) * cs : -vy[i] * cs, t: 0, L: L, s: cs, c: c, a: P.ph === 4 ? 0.9 : P.alpha, g: gas ? (up ? 0 : -2) : -(A.physics ? A.physics.world().gravity : 9.81) / mPer, gas: gas, st: ty[i] === IDX.steam && c === P.col ? 1 : 0, w: Math.random() * TAU }); }
        ty[i] = 0; own[i] = 0; if (gas) { gm[i] = 293.15 / Math.max(50, T[i]); gv[i] = 0; }
    }
    function drift(dt) {
        if (!free.length) return; var floor = A.physics && A.physics.world().ground ? B.y1 + cs : -Infinity, n = 0;
        for (var k = 0; k < free.length; k++) { var f = free[k]; f.t += dt; if (f.t >= f.L) continue; f.vy += f.g * f.s * dt; if (f.gas) { f.vx += (Math.sin(f.t * 1.7 + f.w) * 5 * f.s - f.vx) * dt; f.vy *= 1 - 0.12 * dt; } f.x += f.vx * dt; f.y += f.vy * dt; if (f.y < floor) { if (!f.gas) continue; f.y = floor; f.vy = 0; } free[n++] = f; }
        free.length = n;
    }
    var blob = null; function puff() { if (blob) return blob; blob = document.createElement('canvas'); blob.width = blob.height = 64; var x = blob.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(170,210,255,1)'); g.addColorStop(0.4, 'rgba(130,185,255,.5)'); g.addColorStop(1, 'rgba(90,150,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return blob; }
    function plain(o) { if (!o) return true; if (srcCol[o]) return false; var m = MODS[o - 1]; for (var k in m) if (k !== 'life' && k !== 'lifeRand' && m[k]) return false; return true; } // steam that nobody gave a color or a push of its own
    function drawFree(c) {
        if (!free.length) return; var z = A.doc.view.scale, sets = {}, n, key; c.save();
        for (n = 0; n < free.length; n++) { var f = free[n]; if (f.st) continue; var p = A.w2s(f), w = Math.max(1, f.s * z), k = Math.ceil((f.gas ? 1 - f.t / f.L : 1) * f.a * 10); if (k < 1 || p.x < -w || p.y < -w || p.x > A.cw + w || p.y > A.ch + w) continue; key = f.c + '/' + k; (sets[key] || (sets[key] = { c: f.c, a: k / 10, p: [] })).p.push(p.x - w / 2, p.y - w / 2, w); }
        for (key in sets) { var q = sets[key]; c.globalAlpha = q.a; c.fillStyle = 'rgb(' + (q.c[0] | 0) + ',' + (q.c[1] | 0) + ',' + (q.c[2] | 0) + ')'; c.beginPath(); for (n = 0; n < q.p.length; n += 3) c.rect(q.p[n], q.p[n + 1], q.p[n + 2], q.p[n + 2]); c.fill(); }
        c.globalCompositeOperation = 'lighter'; for (n = 0; n < free.length; n++) { var u = free[n]; if (!u.st) continue; var at = A.w2s(u), age = u.t / u.L, d = u.s * z * (4 + 9 * age); if (at.x < -d || at.y < -d || at.x > A.cw + d || at.y > A.ch + d) continue; c.globalAlpha = 0.11 * u.st * (1 - age); c.drawImage(puff(), at.x - d / 2, at.y - d / 2, d, d); } // puffs of steam spread out and fade
        c.restore();
    }
    PS.free = function () { return [free.length, +rise.toFixed(1)]; };
    // ---------- one step ----------
    var G_M = 9.81;
    function step(dt) {
        stamp = stamp >= 250 ? 1 : stamp + 1;
        if (bodiesL.length && A.physics && A.physics.active) { moveBodyWalls(); if (frameN % 6 === 0) coarseWalls(); if (valves.length) runValves(dt); }
        emit(dt);
        var gC = (A.physics ? A.physics.world().gravity : 9.81) / mPer, vmax = 4 / dt, rhoAir = 1.204;
        var dirL = stamp & 1, isOpen = edgesOpen(); ranges();
        for (var y = H - 1; y >= 0; y--) {
            for (var xi = 0, xa = RA[y], xb = RB[y], xn = xb - xa; xi <= xn; xi++) {
                var x = dirL ? xa + xi : xb - xi, i = x + y * W, t = ty[i];
                if (t < 2 || st[i] === stamp) continue;
                var P = SPA[t], ph = P.ph;
                if (ph === 0 || (t === IDX.steam && FL && FL.on[i] && plain(own[i]))) continue; // steam in a closed space goes with the stream (steamFlow)
                if (ph <= 2 && !own[i] && !(life[i] > 0) && x > 0 && y > 0 && x + 1 < W && y + 1 < H) { // deep inside its own kind: nowhere to go, so nothing to work out
                    var uD = ty[i + W], uU = ty[i - W], uL = ty[i - 1], uR = ty[i + 1], uA = ty[i + W - 1], uB = ty[i + W + 1];
                    if ((uD === t || uD === 1) && (uU === t || uU === 1) && (uL === t || uL === 1) && (uR === t || uR === 1) && (uA === t || uA === 1) && (uB === t || uB === 1)) { vx[i] = 0; vy[i] = 0; continue; }
                }
                if (ph >= 3 && isOpen) { if (y < EDGE && P.rho < 1.204) { out++; letGo(i, x, y); continue; } if (x < 2 || x > W - 3) { letGo(i, x, y); continue; } if (y > EDGE + 3 && y < EDGE + 20 && P.rho < 1.204) { band++; } }
                // lifetime
                if (life[i] > 0) { life[i] -= dt; if (life[i] <= 0) { var s0 = P.s; if (s0.dieTo && Math.random() < (s0.dieP || 1)) { ty[i] = spIndex(s0.dieTo); var s1 = S[s0.dieTo]; life[i] = s1.life ? s1.life[0] + Math.random() * (s1.life[1] - s1.life[0]) : 0; own[i] = 0; } else { ty[i] = 0; own[i] = 0; } continue; } }
                var m = own[i] ? MODS[own[i] - 1] : null;
                // forces (grid y points down)
                var gx = 0, gy;
                if (m && m.g) { var gg = (m.g.v != null ? m.g.v : 9.81) / mPer, ga = m.gdir * Math.PI / 180; gx = Math.cos(ga) * gg; gy = -Math.sin(ga) * gg; }
                else gy = gC;
                if (ph >= 3 && !(m && m.g)) { var buoy = clamp(1 - rhoAir / P.rho, -3, 1); gx *= buoy; gy *= buoy; } // gases rise or sink by real density vs. air (a Gravity node sets it directly)
                var a = ((x / AF) | 0) + ((y / AF) | 0) * Aw, au = AU[a], av = AV[a];
                var cpl = ph >= 3 ? 8 : ph === 2 ? 0.2 : clamp(6 / Math.sqrt(P.rho), 0.05, 2);
                var ax = gx + (au - vx[i]) * cpl, ay = gy + (av - vy[i]) * cpl;
                if (ph <= 2) { // pressure difference across the particle: a = −∇p / ρ
                    var pc = PC[i], pl0 = x > 0 && ty[i - 1] !== 1 ? PC[i - 1] : pc, pr0 = x + 1 < W && ty[i + 1] !== 1 ? PC[i + 1] : pc, pu0 = y > 0 && ty[i - W] !== 1 ? PC[i - W] : pc, pd0 = y + 1 < H && ty[i + W] !== 1 ? PC[i + W] : pc;
                    var kpa = 101325 / (2 * mPer * P.rho) / mPer;
                    ax += clamp(-(pr0 - pl0) * kpa, -4000, 4000); ay += clamp(-(pd0 - pu0) * kpa, -4000, 4000);
                }
                if (m) {
                    if (m.wind || m.windy) { ax += (m.wind / mPer - vx[i]) * 0.8 * (1 + m.gust * (Math.random() - 0.5)); ay += (-m.windy / mPer - vy[i]) * 0.8; }
                    if (m.turb) { var tb = m.turb * 3 / mPer * 20; ax += (Math.random() - 0.5) * tb; ay += (Math.random() - 0.5) * tb; }
                    if (m.attr) { var cx = (m.attr.x - B.x1) / cs, cy = (B.y2 - m.attr.y) / cs, dx0 = cx - x, dy0 = cy - y, dd = Math.hypot(dx0, dy0) + 1; if (dd < m.attr.r / cs * 3) { ax += dx0 / dd * m.attr.s / mPer; ay += dy0 / dd * m.attr.s / mPer; } }
                    if (m.vortex) { var vxc = (m.vortex.x - B.x1) / cs, vyc = (B.y2 - m.vortex.y) / cs, ddx = x - vxc, ddy = y - vyc, d2 = Math.hypot(ddx, ddy) + 1; ax += -ddy / d2 * m.vortex.s / mPer; ay += ddx / d2 * m.vortex.s / mPer; }
                }
                if (ph >= 3) { var jit = 30; ax += (Math.random() - 0.5) * jit / dt * 0.05; ay += (Math.random() - 0.5) * jit / dt * 0.05; }
                var drag = (ph >= 3 ? 3 : ph === 2 ? 0.4 : 0.1) + (m && m.drag ? m.drag * 10 : 0) + (P.s.visc ? P.s.visc * 20 : 0);
                vx[i] = clamp((vx[i] + ax * dt) / (1 + drag * dt), -vmax, vmax);
                vy[i] = clamp((vy[i] + ay * dt) / (1 + drag * dt), -vmax, vmax);
                // move along velocity
                var fx = vx[i] * dt, fy = vy[i] * dt;
                var tfx = (fx < 0 ? -1 : 1) * Math.floor(Math.abs(fx) + Math.random()), tfy = (fy < 0 ? -1 : 1) * Math.floor(Math.abs(fy) + Math.random()), steps = Math.max(Math.abs(tfx), Math.abs(tfy)), cur = i, cxp = x, cyp = y, moved = false;
                var bounce = m && m.bounce != null ? m.bounce : ph === 1 ? 0.15 : 0.05;
                for (var k = 1; k <= steps; k++) {
                    var tx = x + Math.round(tfx * k / steps), tyy = y + Math.round(tfy * k / steps); // one cell at a time, never skipping a wall
                    if (tx === cxp && tyy === cyp) continue;
                    if (tx < 0 || tx >= W || tyy < 0 || tyy >= H) { // left the sim box
                        if (isOpen) { letGo(cur, cxp, cyp); moved = true; cur = -1; } break;
                    }
                    var j = tx + tyy * W;
                    if (canEnter(t, j, tyy - cyp)) { swap(cur, j); cur = j; cxp = tx; cyp = tyy; moved = true; }
                    else { if (tx !== cxp) vx[cur] *= -bounce; if (tyy !== cyp) { vy[cur] *= -bounce; if (m && m.friction != null) vx[cur] *= 1 - m.friction; } break; }
                }
                if (cur < 0) continue;
                if (!moved) moved = fallback(cur, cxp, cyp, t, P);
                st[cur] = stamp;
            }
        }
        if (band > 12 && out) flow1 += (out / dt / (band / 16) - flow1) * 0.03; if (flow1) rise = clamp(flow1, 6, 60); band = out = 0; // how fast gas really climbs: how many leave each second for how many there are in a row
        drift(dt);
        thermo(dt);
        if (load < 2 || frameN % 2) air(dt);
        regions(); streaks(dt);
        if (noAir || airFire) { if (airFire) { choked = 0; airTold = false; } else if (++choked > 40 && !airTold && !PS.match) { airTold = true; if (PS.onChoke) PS.onChoke({ x: B.x1 + (dryAt % W + 0.5) * cs, y: B.y2 - (((dryAt / W) | 0) + 0.5) * cs }); } if (frameN - airAt > 9 || airAt > frameN || !airAt) { airAt = frameN || 1; airPockets(); } } noAir = airFire = 0;
        bodyForces();
    }
    function canEnter(t, j, dy) {
        var u = ty[j]; if (u === 0) return true; if (u === 1 || u === t) return false;
        var a = SPA[t], b = SPA[u]; if (b.ph === 0) return false;
        if (dy > 0 && b.ph >= 2 && a.rho > b.rho) return Math.random() < 0.15 + 0.85 * (a.rho - b.rho) / a.rho; // sinks through lighter fluid
        if (dy < 0 && a.ph >= 2 && b.ph >= 2 && a.rho < b.rho) return Math.random() < 0.6 * (b.rho - a.rho) / b.rho + 0.05; // rises through heavier fluid
        if (dy === 0 && b.ph >= 3 && a.ph <= 2) return true; // liquids and powders push gas aside
        if (dy === 0 && a.ph >= 3 && b.ph >= 3) return Math.random() < 0.3; // gases mix
        return false;
    }
    function tryC(t, x, y, dx, dy) { var xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) return -1; var k = xx + yy * W; return canEnter(t, k, dy) ? k : -1; }
    function flow(i, x, y, t, dd, disp) { // spread sideways one cell at a time (never through a wall)
        var best = 0;
        for (var k = 1; k <= disp; k++) { var xx = x + dd * k; if (xx < 0 || xx >= W) break; if (!canEnter(t, xx + y * W, 0)) break; best = k; }
        if (!best) return false;
        var cur = i; for (var k2 = 0; k2 < best; k2++) { swap(cur, cur + dd); cur += dd; }
        vx[cur] = dd * 4; return true;
    }
    function fallback(i, x, y, t, P) { // Powder Game rules when the particle could not follow its velocity
        var ph = P.ph, r = Math.random() < 0.5 ? 1 : -1, j;
        if (ph === 1) {
            if (P.s.slide && Math.random() > P.s.slide * 4) return false;
            if ((j = tryC(t, x, y, r, 1)) >= 0 || (j = tryC(t, x, y, -r, 1)) >= 0) { swap(i, j); return true; }
            return false;
        }
        if (ph === 2) {
            if ((j = tryC(t, x, y, r, 1)) >= 0 || (j = tryC(t, x, y, -r, 1)) >= 0) { swap(i, j); return true; }
            var disp = P.s.visc ? 1 : 3, dirn = vx[i] > 0.5 ? 1 : vx[i] < -0.5 ? -1 : r;
            return flow(i, x, y, t, dirn, disp) || flow(i, x, y, t, -dirn, disp);
        }
        // gas / fire: drift
        var up = P.rho < 1.204 ? -1 : 1;
        if ((j = tryC(t, x, y, r, up)) >= 0 || (j = tryC(t, x, y, r, 0)) >= 0 || (j = tryC(t, x, y, -r, 0)) >= 0) { swap(i, j); return true; }
        return false;
    }
    function swap(i, j) {
        var t;
        t = ty[i]; ty[i] = ty[j]; ty[j] = t; t = own[i]; own[i] = own[j]; own[j] = t; t = T[i]; T[i] = T[j]; T[j] = t;
        t = vx[i]; vx[i] = vx[j]; vx[j] = t; t = vy[i]; vy[i] = vy[j]; vy[j] = t; t = life[i]; life[i] = life[j]; life[j] = t; t = sh[i]; sh[i] = sh[j]; sh[j] = t;
        t = q[i]; q[i] = q[j]; q[j] = t; t = qr[i]; qr[i] = qr[j]; qr[j] = t; t = gm[i]; gm[i] = gm[j]; gm[j] = t; t = gv[i]; gv[i] = gv[j]; gv[j] = t; t = ox[i]; ox[i] = ox[j]; ox[j] = t; t = PC[i]; PC[i] = PC[j]; PC[j] = t;
        st[j] = stamp;
    }
    // ---------- speed: only look where something is ----------
    // RA..RB: the cells of a row that have particles in them. HA..HB: where it is warmer or cooler than the room (or damp). TA..TB: both with a margin, for heat
    var RA, RB, HA, HB, TA, TB, full = true, lastAmb = 0, heatN = 0, heatDt = 0, reactDt = 0, load = 0, msStep = 4, msDraw = 4;
    function ranges() {
        if (!RA || RA.length !== H) { RA = new Int32Array(H); RB = new Int32Array(H); HA = new Int32Array(H); HB = new Int32Array(H); TA = new Int32Array(H); TB = new Int32Array(H); full = true; }
        for (var y = 0; y < H; y++) { var o = y * W, a = 0, b = W - 1; while (a < W && ty[o + a] < 2) a++; if (a < W) while (ty[o + b] < 2) b--; else b = -1; RA[y] = a; RB[y] = b; }
    }
    function warmRanges() {
        var amb = A.settings.pAmb || T0; if (amb !== lastAmb || brush) full = true; lastAmb = amb; if (!RA || RA.length !== H) ranges();
        for (var y = 0; y < H; y++) { if (full) { TA[y] = 0; TB[y] = W - 1; continue; } var a = W, b = -1; for (var k = Math.max(0, y - 2); k <= y + 2 && k < H; k++) { if (RA[k] < a) a = RA[k]; if (RB[k] > b) b = RB[k]; if (HA[k] < a) a = HA[k]; if (HB[k] > b) b = HB[k]; } TA[y] = b < 0 ? W : Math.max(0, a - 2); TB[y] = b < 0 ? -1 : Math.min(W - 1, b + 2); }
        full = false;
    }
    // ---------- heat, phase changes, burning, reactions ----------
    function capOf(i) { var P = SPA[ty[i]]; return P.gas ? Math.max(VOL, gm[i] * NAIR * P.cpm) : P.C; }
    function tBoil(P, p) { var s = P.s; if (!s.boil) return 0; if (!P.Lv) return s.boil; return 1 / (1 / s.boil - RG * Math.log(clamp(p, 0.02, 200)) / (P.Lv * P.M)); } // Clausius–Clapeyron
    function pSat(T) { return Math.exp(2.257e6 * 0.018 / RG * (1 / 373.15 - 1 / Math.max(200, T))); } // water vapour pressure (atm)
    function thermo(dt0) { // heat spreads in every second or third step (with the time of all of them), reactions run in every step
        reactDt += dt0; heatN++; heatDt += dt0; if (load > 1 && !bodiesL.length && frameN % 2) return; dt0 = reactDt; reactDt = 0; // a slow device does two steps' worth at once
        warmRanges(); if (bodiesL.length || heatN >= (load > 1 ? 4 : 2)) { spreadHeat(heatDt, heatN); heatN = 0; heatDt = 0; } react(dt0);
    }
    function spreadHeat(dt0, times) {
        var dt = dt0 * HW, s2 = hM * hM, cMin = VOL, hGas = 10 * s2, hFire = 120 * s2, hLiq = 600 * s2, hBoil = 3000 * s2, hRad = 0.8 * 5.67e-8 * s2, conv = Math.min(1, 0.03 * HW * times), gconv = Math.min(1, 0.12 * HW * times);
        for (var y = 0; y < H; y++) for (var x = TA[y], xe = TB[y]; x <= xe; x++) {
            var i = x + y * W, ti = ty[i], gi = GF[ti], ki = KT[ti], fi = PHA[ti] === 4, Ci = fi ? 1e9 : gi ? Math.max(cMin, gm[i] * CPN[ti]) : CC[ti];
            for (var d = 0; d < 2; d++) {
                var j = d ? (y + 1 < H ? i + W : -1) : (x + 1 < W ? i + 1 : -1); if (j < 0) continue;
                var dT = T[j] - T[i]; if (dT < 0.01 && dT > -0.01) continue;
                var tj = ty[j], gj = GF[tj], kj = KT[tj], fj = PHA[tj] === 4, G = 2 * ki * kj / (ki + kj) * hM; // conduction through the shared face
                if (gi !== gj) { var hh = fi || fj ? hFire : hGas; if (hh > G) G = hh; if (HW > 1 && FL && FL.any && (ti === 1 ? FL.on[j] : tj === 1 && FL.on[i])) G /= HW; } // steam streams through its pipes in real time, so it also cools on their walls in real time // gas ↔ surface: convection (flames also radiate)
                else if (gi) { var h2 = fi || fj ? hFire : hGas * 0.5; if (h2 > G) G = h2; }
                else if (PHA[ti] === 2 !== (PHA[tj] === 2)) { var lq = PHA[ti] === 2, hot = lq ? T[j] : T[i], bp = SPA[lq ? ti : tj].s.boil, h3 = bp && hot > bp + 4 ? hBoil : hLiq; if (h3 > G) G = h3; } // a liquid stirs itself against a warm wall, and much more when it boils there
                else if (d === 0 && ti === tj && PHA[ti] === 2) G = Math.max(G, (SPA[ti].s.visc ? 2000 : 40000) * s2); // warm water rises, and what it pushes aside mixes the pot sideways
                else if (ti !== tj && (T[i] > 600 || T[j] > 600)) G += hRad * (T[i] * T[i] + T[j] * T[j]) * (T[i] + T[j]); // glowing coals shine on the wall they lie against
                var Cj = fj ? 1e9 : gj ? Math.max(cMin, gm[j] * CPN[tj]) : CC[tj], Q = G * dT * dt, Qmax = (dT < 0 ? -dT : dT) * Ci * Cj / (Ci + Cj) * 0.5;
                if (Q > Qmax) Q = Qmax; else if (Q < -Qmax) Q = -Qmax;
                T[i] += Q / Ci; T[j] -= Q / Cj; if (!fi && gi) Ci = Math.max(cMin, gm[i] * CPN[ti]);
            }
            if (!gi && T[i] > 450) shine(i, x, y, dt, hRad);
            // natural convection: warmer fluid below cooler fluid of the same kind rises
            if (y > 0) {
                var up = i - W, tu = ty[up];
                if (tu === ti && PHA[ti] === 2 && T[i] > T[up] + 0.2 && Math.random() < conv) { var tt = T[i]; T[i] = T[up]; T[up] = tt; tt = q[i]; q[i] = q[up]; q[up] = tt; }
                else if (gi && GF[tu] && T[i] > T[up] + 1 && !fi && PHA[tu] !== 4 && Math.random() < gconv) { var t2 = T[i]; T[i] = T[up]; T[up] = t2; t2 = gm[i]; gm[i] = gm[up]; gm[up] = t2; t2 = gv[i]; gv[i] = gv[up]; gv[up] = t2; }
            }
            // water vapour mixes into neighbouring gas (and rises: it is lighter than air)
            if (gi && gv[i] > 0) {
                var jx = x + 1 < W ? i + 1 : i - 1;
                if (GF[ty[jx]] && gm[jx] > 0) { var fx = 0.08 * (gv[i] / gm[i] - gv[jx] / gm[jx]) * Math.min(gm[i], gm[jx]); if (fx > gv[i]) fx = gv[i]; if (fx < -gv[jx]) fx = -gv[jx]; gv[i] -= fx; gv[jx] += fx; }
                var jy = y > 0 ? i - W : -1;
                if (jy >= 0 && GF[ty[jy]] && gm[jy] > 0) { var fy = 0.08 * (gv[i] / gm[i] - gv[jy] / gm[jy]) * Math.min(gm[i], gm[jy]) + 0.02 * gv[i] * (1 - gv[jy] / gm[jy]); if (fy > gv[i]) fy = gv[i]; if (fy < -gv[jy]) fy = -gv[jy]; gv[i] -= fy; gv[jy] += fy; }
            }
        }
    }
    var DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];
    function shine(i, x, y, dt, k) { // a hot surface radiates through the gas in front of it to the first thing that is there (one of its four sides each time)
        var d = (Math.random() * 4) | 0, sx = DX[d], sy = DY[d], n = 0, j = i; while (n++ < 120) { x += sx; y += sy; if (x < 0 || y < 0 || x >= W || y >= H) return; j = x + y * W; if (!GF[ty[j]]) break; } if (n < 2 || n > 120) return;
        var a = T[i], b = T[j]; if (a <= b) return; var Ci = CC[ty[i]], Cj = CC[ty[j]], Q = Math.min(4 * k * (a * a + b * b) * (a + b) * (a - b) * dt, (a - b) * Ci * Cj / (Ci + Cj) * 0.5); T[i] -= Q / Ci; T[j] += Q / Cj;
    }
    function react(dt0) {
        var dt = dt0 * HW, amb = A.settings.pAmb || T0, s2 = hM * hM, hGas = 10 * s2;
        for (var row = 0; row < H; row++) { HA[row] = W; HB[row] = -1; for (var i2 = row * W + TA[row], ie2 = row * W + TB[row]; i2 <= ie2; i2++) {
            var dH = T[i2] - amb; if (dH > 1.5 || dH < -1.5 || gv[i2] > 1e-5) { var hx = i2 - row * W; if (hx < HA[row]) HA[row] = hx; HB[row] = hx; }
            var t = ty[i2]; if (t === 1) { if (reg[i2] === -2) T[i2] += (amb - T[i2]) * Math.min(0.5, 2 * hGas * dt / capOf(i2)); continue; }
            var Ti = T[i2];
            if (t === 0 && gv[i2] <= 1e-6) { // plain air: only cools toward the room if it is open to it
                var dA = amb - Ti; if ((dA > 0.05 || dA < -0.05) && reg[i2] >= 0 && rOpen[reg[i2]]) T[i2] += dA * Math.min(0.5, 2 * hGas * dt0 / Math.max(VOL, gm[i2] * CPN[0])); // gas moves in real time, so it also cools in real time
                continue;
            }
            var P = SPA[t], s = P.s;
            if (P.gas) {
                if (t === 0 || P.ph === 3) { // open air cools toward the room; edges are the atmosphere
                    if (reg[i2] >= 0 && rOpen[reg[i2]]) T[i2] += (amb - Ti) * Math.min(0.5, 2 * hGas * dt0 / capOf(i2));
                }
                if (P.ph === 4 && Ti < (s.T || 1300) * 0.85) T[i2] = Ti = (s.T || 1300) * 0.85; // a flame keeps burning hot (its fuel supplies the heat)
                // condensation of water vapour where it is supersaturated
                if (gv[i2] > 1e-6) {
                    var pv = PC[i2] * gv[i2] / Math.max(gm[i2], 1e-6), ps = pSat(Ti);
                    if (pv > ps * 1.002) {
                        var dg = (gv[i2] - gm[i2] * ps / Math.max(PC[i2], 0.01)) * 0.3, mol = dg * NAIR, Qc = mol * 0.018 * 2.257e6, C = capOf(i2), dTc = Qc / C;
                        if (dTc > 40) { dg *= 40 / dTc; mol = dg * NAIR; dTc = 40; }
                        gv[i2] -= dg; gm[i2] -= dg; T[i2] += dTc; q[i2] += mol * 0.018; // latent heat released, water collects
                        var mw = SPA[spIndex('water')].m;
                        if (q[i2] >= mw) { var rest = gm[i2], put = false; [i2 - W, i2 + 1, i2 - 1, i2 + W].forEach(function (j) { if (!put && j >= 0 && j < N && SPA[ty[j]].gas && ty[j] !== 1) { gm[j] += rest; put = true; } }); ty[i2] = spIndex('water'); gm[i2] = 0; gv[i2] = 0; q[i2] = 0; own[i2] = 0; life[i2] = 0; T[i2] = Math.min(T[i2], 372); continue; }
                    }
                }
                if (t === IDX.steam && gv[i2] < gm[i2] * 0.25) { ty[i2] = 0; continue; } // vapour thinned out: it's air again
                if (t === 0 && gv[i2] > gm[i2] * 0.4) ty[i2] = spIndex('steam');
                if (s.cond && t !== IDX.steam && Ti <= s.cond && Math.random() < 0.03 * HW) { change(i2, s.condTo); T[i2] = s.cond - 1; continue; }
                if (s.fu) { if (s.ign && (Ti >= s.ign || nearFire(i2))) burnFuel(i2, s, dt0 * BW); }
                else if (s.ign && Ti >= s.ign) burn(i2, s);
            } else {
                // phase changes with real latent heat: the extra heat goes into q until the whole cell has melted / boiled
                var C2 = P.C, pr = PC[i2] || 1, Tb = tBoil(P, pr);
                if (s.melt && Ti > s.melt) { q[i2] += (Ti - s.melt) * C2; T[i2] = Ti = s.melt; if (q[i2] >= (P.Lf || 1e5) * P.m) { var ex = q[i2] - (P.Lf || 1e5) * P.m; change(i2, s.meltTo); T[i2] = s.melt + ex / Math.max(SPA[ty[i2]].C, 1e-9) * 0 + 0.1; continue; } }
                else if (Tb && Ti > Tb) {
                    q[i2] += (Ti - Tb) * C2; T[i2] = Ti = Tb;
                    if (row && ty[i2 - W] === t && q[i2] > qr[i2]) { var bub = (q[i2] - qr[i2]) * 0.8; q[i2] -= bub; q[i2 - W] += bub; } // bubbles take the heat up: they warm cooler liquid there, or leave at the surface
                    // vapour leaves the surface as it forms (smooth boiling, no sudden pressure kicks)
                    if (q[i2] > qr[i2] && P.Lv) {
                        var xs = i2 % W, js = i2 >= W && GF[ty[i2 - W]] ? i2 - W : xs > 0 && GF[ty[i2 - 1]] ? i2 - 1 : xs + 1 < W && GF[ty[i2 + 1]] ? i2 + 1 : -1;
                        if (js >= 0) { var dn = (q[i2] - qr[i2]) / (P.Lv * P.M) / NAIR; gm[js] += dn; if (s.boilTo === 'steam') gv[js] += dn; qr[i2] = q[i2]; }
                    }
                    if (q[i2] >= (P.Lv || 2e5) * P.m) {
                        if (s.leaves && Math.random() < 0.3) { change(i2, s.leaves); T[i2] = Tb; continue; }
                        change(i2, s.boilTo); T[i2] = Tb + 0.5; if (s.expand) addP(i2, s.expand * 0.2); continue;
                    }
                } else if (s.freeze && Ti < s.freeze) { q[i2] -= (s.freeze - Ti) * C2; T[i2] = Ti = s.freeze; if (q[i2] <= -(P.Lf || 1e5) * P.m) { change(i2, s.freezeTo); T[i2] = s.freeze - 0.1; continue; } }
                else if (q[i2] > 0) { var lim = Tb && Ti < Tb ? (Tb - Ti) * C2 : s.melt && Ti < s.melt ? (s.melt - Ti) * C2 : q[i2]; var e = Math.min(q[i2] - qr[i2], lim); if (e > 0) { q[i2] -= e; T[i2] += e / C2; } }
                else if (q[i2] < 0 && s.freeze && Ti > s.freeze) { var e2 = Math.min(-q[i2], (Ti - s.freeze) * C2); q[i2] += e2; T[i2] -= e2 / C2; }
                if (s.decomp && Ti >= s.decomp && Math.random() < 0.05) { change(i2, Math.random() < 0.5 ? 'water' : 'oxygen'); T[i2] += 100; addP(i2, 0.3); continue; }
                if (s.det && (Ti >= s.det || (s.detP && pressureAt(i2) + PC[i2] - 1 > s.detP) || touches(i2, 4))) { explode(i2, s.power); continue; }
                if (s.fu) { if (s.ign && (Ti >= s.ign || (Ti >= s.flash && nearFire(i2)))) burnFuel(i2, s, dt0 * BW); }
                else if (s.ign && Ti >= s.ign) burn(i2, s);
            }
            // neighbour reaction
            var x0 = i2 % W, y0 = (i2 / W) | 0, rnd = (Math.random() * 4) | 0, j3 = rnd === 0 ? (x0 + 1 < W ? i2 + 1 : -1) : rnd === 1 ? (x0 > 0 ? i2 - 1 : -1) : rnd === 2 ? (y0 + 1 < H ? i2 + W : -1) : (y0 > 0 ? i2 - W : -1);
            if (j3 >= 0 && t > 1) { var fn = RX[t * 256 + ty[j3]]; if (fn) fn(i2, j3); }
        } }
    }
    // ---------- gas pressure: each connected pocket of gas has one pressure (sound is much faster than anything we draw) ----------
    var newGrid = true;
    function regions() {
        if (!bodiesL.length && frameN % (soloNow ? (load ? 30 : 12) : load > 1 ? 6 : 2) && !newGrid) return; newGrid = false; // 30 times a second is plenty, except when gas pushes moving parts (no delay then)
        var open = edgesOpen(), nr = 0;
        reg.fill(-1);
        rN.length = 0; rI.length = 0; rOpen.length = 0; rGv.length = 0; rGv2.length = 0;
        for (var i = 0; i < N; i++) {
            if (reg[i] !== -1) continue;
            var t = ty[i];
            if (t === 1) { reg[i] = -3; continue; }
            if (!GF[t]) { reg[i] = -4; continue; }
            var sp2 = 0, n = 0, inv = 0, op = false, g2 = 0;
            stack[sp2++] = i; reg[i] = nr;
            while (sp2) {
                var k = stack[--sp2], x = k % W, y = (k / W) | 0;
                n++; inv += 293.15 / Math.max(50, T[k]); g2 += gm[k]; rGv[nr] = (rGv[nr] || 0) + gv[k];
                if (open && (x === 0 || y === 0 || x === W - 1 || y === H - 1)) op = true;
                if (x > 0 && reg[k - 1] === -1 && GF[ty[k - 1]]) { reg[k - 1] = nr; stack[sp2++] = k - 1; }
                if (x + 1 < W && reg[k + 1] === -1 && GF[ty[k + 1]]) { reg[k + 1] = nr; stack[sp2++] = k + 1; }
                if (y > 0 && reg[k - W] === -1 && GF[ty[k - W]]) { reg[k - W] = nr; stack[sp2++] = k - W; }
                if (y + 1 < H && reg[k + W] === -1 && GF[ty[k + W]]) { reg[k + W] = nr; stack[sp2++] = k + W; }
            }
            rN[nr] = g2; rI[nr] = inv; rOpen[nr] = op || n > N * 0.6; rCells[nr] = n; nr++;
        }
        valves.forEach(function (v) { if (v.out) eachInside(v, function (i) { if (reg[i] >= 0) { rOpen[reg[i]] = true; gv[i] *= 0.7; } }); });
        var pr = new Float32Array(nr);
        for (var r = 0; r < nr; r++) pr[r] = rOpen[r] ? 1 : clamp(rN[r] / Math.max(rI[r], 1e-9), 0.001, 1000);
        // a bubble in a liquid that is open to the air has the pressure of that liquid, however much gas is in it (it just grows)
        for (var bu = false, r1 = 0; r1 < nr; r1++) if (!rOpen[r1] && rCells[r1] < 60 && pr[r1] > 1.02) bu = true;
        if (bu) {
            var free1 = new Uint8Array(N), sb = 0, c1, d1, pass1 = function (c) { return !free1[c] && (GF[ty[c]] || PHA[ty[c]] === 2); }; for (c1 = 0; c1 < N; c1++) if (reg[c1] >= 0 && rOpen[reg[c1]]) { free1[c1] = 1; stack[sb++] = c1; if (sb > N - 8) break; }
            while (sb) { c1 = stack[--sb]; var xb = c1 % W; if (xb > 0 && pass1(d1 = c1 - 1)) { free1[d1] = 1; stack[sb++] = d1; } if (xb + 1 < W && pass1(d1 = c1 + 1)) { free1[d1] = 1; stack[sb++] = d1; } if (c1 >= W && pass1(d1 = c1 - W)) { free1[d1] = 1; stack[sb++] = d1; } if (c1 + W < N && pass1(d1 = c1 + W)) { free1[d1] = 1; stack[sb++] = d1; } }
            for (c1 = 0; c1 < N; c1++) if (free1[c1] && reg[c1] >= 0 && !rOpen[reg[c1]] && rCells[reg[c1]] < 60 && pr[reg[c1]] > 1.02) pr[reg[c1]] = 1.02;
        }
        steamFlow(nr, pr);
        // every cell of a pocket at that pressure (ideal gas: n = pV/RT); vapour keeps its share
        for (var i2 = 0; i2 < N; i2++) {
            var rr = reg[i2]; if (rr < 0) continue;
            var f = gm[i2] > 0 ? gv[i2] / gm[i2] : 0, ng = pr[rr] * 293.15 / Math.max(50, T[i2]);
            gm[i2] = ng; gv[i2] = f * ng; rGv2[rr] = (rGv2[rr] || 0) + gv[i2]; PC[i2] = pr[rr];
            var x = i2 % W, y = (i2 / W) | 0; if (rOpen[rr] && (x === 0 || y === 0 || x === W - 1 || y === H - 1)) gv[i2] *= 0.5; // vapour leaves at the open edges
        }
        for (var i3 = 0; i3 < N; i3++) { var r3 = reg[i3]; if (r3 < 0) continue; if (rGv2[r3] > 0 && !rOpen[r3]) gv[i3] *= rGv[r3] / rGv2[r3]; if (gv[i3] > gm[i3]) gv[i3] = gm[i3]; }
        // liquids and powders feel the pressure of the gas touching them
        for (var pass = 0; pass < 2; pass++) for (var k2 = pass ? N - 1 : 0; pass ? k2 >= 0 : k2 < N; pass ? k2-- : k2++) {
            if (reg[k2] !== -4) continue;
            var xx = k2 % W, yy = (k2 / W) | 0, sum = 0, c = 0;
            if (xx > 0 && ty[k2 - 1] !== 1) { sum += PC[k2 - 1]; c++; } if (xx + 1 < W && ty[k2 + 1] !== 1) { sum += PC[k2 + 1]; c++; }
            if (yy > 0 && ty[k2 - W] !== 1) { sum += PC[k2 - W]; c++; } if (yy + 1 < H && ty[k2 + W] !== 1) { sum += PC[k2 + W]; c++; }
            if (c) PC[k2] = sum / c;
        }
        // walls next to open air lose heat to the room (marked −2)
        var isOpen = function (k) { var r = reg[k]; return r >= 0 && rOpen[r]; };
        for (var w = W; w < N - W; w++) if (ty[w] === 1 && (isOpen(w - 1) || isOpen(w + 1) || isOpen(w - W) || isOpen(w + W))) reg[w] = -2;
    }
    // ---------- gas pressure and the weight of particles push rigid bodies (Physics tab sim) ----------
    // ---------- how steam streams through boilers, pipes and cylinders ----------
    // Pressure evens out at the speed of sound, far faster than a frame, so one closed space has one pressure. What is left is the stream: boiling, a moving piston and
    // heating put too much gas in some cells and too little in others, and that difference has to travel through the space. The flow that does it with the least effort is
    // F = -grad(phi), with div F = the surplus (a Poisson equation on the cells). So nothing is lost, and the same steam goes faster where a pipe is narrow.
    // Solved with conjugate gradients; blocks of cells are solved exactly first, so that far ends of long pipes know of each other at once.
    var FL = null, FA = 0, tracers = [];
    function steamFlow(nr, pr) {
        if (!FL || FL.N !== N) { var f32 = function () { return new Float32Array(N); }, f64 = function () { return new Float64Array(N); }; FL = { N: N, on: new Uint8Array(N), phi: f32(), u: f32(), v: f32(), li: new Int32Array(N), at: new Int32Array(N), co: new Int32Array(N), b: f64(), res: f64(), z: f64(), d: f64(), q: f64(), m: f32(), deg: f64(), rt: new Int32Array(N), dn: new Int32Array(N), cp: new Int32Array(N), n: 0, its: 0, any: false }; FA = frameN - 1; tracers = []; }
        var t0 = performance.now(), F = FL, li = F.li, at = F.at, phi = F.phi, res = F.res, z = F.z, d = F.d, Q = F.q, deg = F.deg, co = F.co, m = F.m, n = 0, i, k, r, gap = clamp(frameN - FA, 1, 8); FA = frameN;
        var use = [], any = false; for (r = 0; r < nr; r++) { use[r] = !rOpen[r] && rCells[r] >= 60 && rGv[r] > 0.004 * rN[r]; if (use[r]) any = true; }
        if (!any) { if (F.any) { F.on.fill(0); F.u.fill(0); F.v.fill(0); phi.fill(0); F.any = false; } F.n = 0; return; }
        F.any = true;
        for (i = 0; i < N; i++) { r = reg[i]; if (r >= 0 && use[r]) { F.on[i] = 1; at[i] = n; li[n++] = i; } else { at[i] = -1; if (F.on[i]) { F.on[i] = 0; F.u[i] = F.v[i] = phi[i] = 0; } } }
        F.n = n; var sum = new Float64Array(nr);
        for (k = 0; k < n; k++) { i = li[k]; m[k] = Math.max(1e-6, gm[i]); F.b[k] = gm[i] - pr[reg[i]] * 293.15 / Math.max(50, T[i]); sum[reg[i]] += F.b[k]; }
        for (k = 0; k < n; k++) F.b[k] -= sum[reg[li[k]]] / rCells[reg[li[k]]];
        // blocks of 4 by 4 cells (only cells that touch inside the block belong together)
        var K = 0, BL = 4, e, a, b, x, y, st1; co.fill(-1, 0, n);
        for (k = 0; k < n; k++) {
            if (co[k] >= 0) continue; i = li[k]; var bx = ((i % W) / BL) | 0, by = (((i / W) | 0) / BL) | 0; st1 = [k]; co[k] = K;
            while (st1.length) { a = li[st1.pop()]; for (e = 0; e < 4; e++) { x = a % W + DX[e]; y = ((a / W) | 0) + DY[e]; if (x < 0 || y < 0 || x >= W || y >= H || ((x / BL) | 0) !== bx || ((y / BL) | 0) !== by) continue; b = at[x + y * W]; if (b >= 0 && co[b] < 0) { co[b] = K; st1.push(b); } } } K++;
        }
        var nb = []; for (k = 0; k < K; k++) nb.push(new Map());
        for (k = 0; k < n; k++) { i = li[k]; deg[k] = 0; }
        var rt = F.rt, dn = F.dn, cp = F.cp; for (k = 0; k < n; k++) { i = li[k]; for (e = 0; e < 2; e++) { b = e ? (i + W < N ? at[i + W] : -1) : (i % W + 1 < W ? at[i + 1] : -1); if (e) dn[k] = b; else rt[k] = b; if (b < 0) continue; deg[k]++; deg[b]++; if (co[b] !== co[k]) { nb[co[k]].set(co[b], (nb[co[k]].get(co[b]) || 0) + 1); nb[co[b]].set(co[k], (nb[co[b]].get(co[k]) || 0) + 1); } } }
        // the blocks in the order of their distance, so that the matrix is a narrow band, and its Cholesky factor
        var ord = [], pos = new Int32Array(K).fill(-1); for (k = 0; k < K; k++) if (pos[k] < 0) { pos[k] = ord.length; ord.push(k); for (var h = ord.length - 1; h < ord.length; h++) nb[ord[h]].forEach(function (w, o) { if (pos[o] < 0) { pos[o] = ord.length; ord.push(o); } }); }
        var rows = [], from = []; for (k = 0; k < K; k++) { var lo = k, dg = 1e-4; nb[ord[k]].forEach(function (w, o) { dg += w; if (pos[o] < lo) lo = pos[o]; }); var row = new Float64Array(k - lo + 1); row[k - lo] = dg; nb[ord[k]].forEach(function (w, o) { if (pos[o] < k) row[pos[o] - lo] = -w; }); from.push(lo); rows.push(row);
            for (var j = lo; j <= k; j++) { var rj = rows[j], lj = from[j], t = row[j - lo]; for (var g = Math.max(lo, lj); g < j; g++) t -= row[g - lo] * rj[g - lj]; row[j - lo] = j < k ? t / rj[j - lj] : Math.sqrt(Math.max(t, 1e-9)); } }
        var cs1 = new Float64Array(K); for (k = 0; k < n; k++) { cp[k] = pos[co[k]]; deg[k] = deg[k] ? 1 / deg[k] : 0; }
        function pre() { // z = a good guess of the answer for what is left (res)
            cs1.fill(0); for (k = 0; k < n; k++) cs1[cp[k]] += res[k]; var g, o, w0;
            for (k = 0; k < K; k++) { w0 = cs1[k]; o = rows[k]; for (g = from[k]; g < k; g++) w0 -= o[g - from[k]] * cs1[g]; cs1[k] = w0 / o[k - from[k]]; }
            for (k = K - 1; k >= 0; k--) { o = rows[k]; w0 = cs1[k] /= o[k - from[k]]; for (g = from[k]; g < k; g++) cs1[g] -= o[g - from[k]] * w0; }
            for (k = 0; k < n; k++) z[k] = cs1[cp[k]] + res[k] * deg[k];
        }
        function mul(v, out) { out.fill(0, 0, n); for (var a1 = 0; a1 < n; a1++) { var c = v[a1], o = rt[a1], f = 0, g; if (o >= 0) { g = c - v[o]; f += g; out[o] -= g; } if ((o = dn[a1]) >= 0) { g = c - v[o]; f += g; out[o] -= g; } out[a1] += f; } }
        for (k = 0; k < n; k++) z[k] = phi[li[k]]; mul(z, Q); var bb0 = 0, rz = 0, rr = 0, r1 = 0; for (k = 0; k < n; k++) { res[k] = F.b[k] - Q[k]; bb0 += F.b[k] * F.b[k]; r1 += res[k] * res[k]; }
        if (r1 > bb0) for (k = 0; k < n; k++) { z[k] = 0; res[k] = F.b[k]; } var ph = F.ph && F.ph.length >= n ? F.ph : (F.ph = new Float64Array(N)); for (k = 0; k < n; k++) ph[k] = z[k];
        pre(); for (k = 0; k < n; k++) { d[k] = z[k]; rz += res[k] * z[k]; }
        var most = load > 1 ? 16 : 24, it = 0; for (; it < most && rz > 0; it++) {
            mul(d, Q); var dq = 0; for (k = 0; k < n; k++) dq += d[k] * Q[k]; if (!(dq > 0)) break; var al = rz / dq; rr = 0; for (k = 0; k < n; k++) { ph[k] += al * d[k]; res[k] -= al * Q[k]; rr += res[k] * res[k]; }
            if (rr < 1e-3 * bb0) break; pre(); var r2 = 0; for (k = 0; k < n; k++) r2 += res[k] * z[k]; var be = r2 / rz; rz = r2; for (k = 0; k < n; k++) d[k] = z[k] + be * d[k];
        }
        F.its = it; F.err = bb0 > 0 ? Math.sqrt(rr / bb0) : 0;
        // the stream takes vapour and heat along. Going from high phi to low phi every cell knows what flows into it, so any speed works
        var min = 1e30, max = -1e30; for (k = 0; k < n; k++) { if (ph[k] < min) min = ph[k]; if (ph[k] > max) max = ph[k]; } var NB = 4096, sc = (NB - 1) / Math.max(max - min, 1e-12), cnt = new Int32Array(NB + 1), so = F.so && F.so.length === N ? F.so : (F.so = new Int32Array(N));
        for (k = 0; k < n; k++) cnt[(((max - ph[k]) * sc) | 0) + 1]++; for (k = 0; k < NB; k++) cnt[k + 1] += cnt[k]; for (k = 0; k < n; k++) so[cnt[((max - ph[k]) * sc) | 0]++] = k;
        for (k = 0; k < n; k++) z[k] = clamp(gv[li[k]] / m[k], 0, 1);
        var rate = 60 / gap, sm = 0.35;
        for (var o1 = 0; o1 < n; o1++) {
            k = so[o1]; i = li[k]; var inn = 0, vap = gv[i], ht = m[k] * T[i], fx = 0, fy = 0, me = ph[k], o2, f1;
            if ((x = i % W) > 0 && (o2 = at[i - 1]) >= 0) { f1 = ph[o2] - me; fx += f1; if (f1 > 0) { inn += f1; vap += f1 * z[o2]; ht += f1 * T[i - 1]; } }
            if (x + 1 < W && (o2 = at[i + 1]) >= 0) { f1 = ph[o2] - me; fx -= f1; if (f1 > 0) { inn += f1; vap += f1 * z[o2]; ht += f1 * T[i + 1]; } }
            if (i >= W && (o2 = at[i - W]) >= 0) { f1 = ph[o2] - me; fy += f1; if (f1 > 0) { inn += f1; vap += f1 * z[o2]; ht += f1 * T[i - W]; } }
            if (i + W < N && (o2 = at[i + W]) >= 0) { f1 = ph[o2] - me; fy -= f1; if (f1 > 0) { inn += f1; vap += f1 * z[o2]; ht += f1 * T[i + W]; } }
            var tot = m[k] + inn; z[k] = Math.min(1, vap / tot); T[i] = ht / tot; // z: the share of vapour, for the cells further on
            F.u[i] += (fx * 0.5 / m[k] * rate - F.u[i]) * sm; F.v[i] += (fy * 0.5 / m[k] * rate - F.v[i]) * sm; phi[i] = ph[k];
        }
        for (k = 0; k < n; k++) { i = li[k]; gv[i] = z[k] * gm[i]; }
        F.ms = (F.ms || 0) * 0.95 + (performance.now() - t0) * 0.05;
    }
    function streaks(dt) { // light specks that go along with the steam, so that you can see it stream
        var F = FL; if (!F || !F.n) { if (tracers.length) tracers = []; return; } var want = Math.min(load > 1 ? 60 : 140, F.n / 14);
        for (var a = 0; a < 5 && tracers.length < want; a++) { var i = F.li[(Math.random() * F.n) | 0]; if (gv[i] > 0.3 * gm[i] && Math.abs(F.u[i]) + Math.abs(F.v[i]) > 2) tracers.push({ x: i % W + 0.5, y: ((i / W) | 0) + 0.5, l: 0.5 + Math.random() * 0.7, p: [] }); }
        tracers = tracers.filter(function (t) {
            t.l -= dt; if (t.l <= 0) return false; t.p.push(t.x, t.y); if (t.p.length > 10) t.p.splice(0, 2); var c = (t.x | 0) + (t.y | 0) * W, u = F.u[c], v = F.v[c], s1 = Math.hypot(u, v) * dt, n = Math.min(6, Math.ceil(s1)), k; if (s1 > 5) { u *= 5 / s1; v *= 5 / s1; }
            for (k = 0; k < n; k++) { var nx = t.x + u * dt / n, ny = t.y + v * dt / n; if (nx < 0 || ny < 0 || nx >= W || ny >= H) return false; if (!F.on[(nx | 0) + (ny | 0) * W]) { if (F.on[(nx | 0) + (t.y | 0) * W]) ny = t.y; else if (F.on[(t.x | 0) + (ny | 0) * W]) nx = t.x; else break; } t.x = nx; t.y = ny; }
            return F.on[(t.x | 0) + (t.y | 0) * W] === 1;
        });
    }
    function drawStreaks(c, tl, z) {
        if (!tracers.length || view.heat) return; c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(1.5, Math.min(5, z * 0.7));
        tracers.forEach(function (t) { c.globalAlpha = Math.min(0.28, t.l); c.beginPath(); for (var k = 0; k < t.p.length; k += 2) c[k ? 'lineTo' : 'moveTo'](tl.x + t.p[k] * z, tl.y + t.p[k + 1] * z); c.lineTo(tl.x + t.x * z, tl.y + t.y * z); c.stroke(); }); c.restore();
    }
    PS.steamAt = function (p) { var c = cellOf(p), i = c.x + c.y * W; return FL && FL.on[i] ? { u: FL.u[i] * hM, v: -FL.v[i] * hM, share: gv[i] / Math.max(gm[i], 1e-6), its: FL.its, err: FL.err, ms: FL.ms, n: FL.n } : null; }; // speed in m/s
    function bodyForces() {
        if (!bodiesL.length) return;
        var pa = 101325 * mPer * mPer, g = (A.physics ? A.physics.world().gravity : 9.81), upm = A.physics.world().upm || 100;
        bodiesL.forEach(function (L) { L.F = { x: 0, y: 0 }; L.Tq = 0; L.n = 0; L.cx = 0; L.cy = 0; });
        for (var i = 0; i < N; i++) {
            var k = wB[i]; if (k <= 0 || ty[i] !== 1) continue;
            var L = bodiesL[k - 1], x = i % W, y = (i / W) | 0, fx = 0, fy = 0;
            // gauge pressure on each open face pushes into the wall (grid y points down; world y points up)
            if (x > 0 && ty[i - 1] !== 1) fx += (PC[i - 1] + pressureAt(i - 1) - 1) * pa;
            if (x + 1 < W && ty[i + 1] !== 1) fx -= (PC[i + 1] + pressureAt(i + 1) - 1) * pa;
            if (y > 0 && ty[i - W] !== 1) fy -= (PC[i - W] + pressureAt(i - W) - 1) * pa;
            if (y + 1 < H && ty[i + W] !== 1) fy += (PC[i + W] + pressureAt(i + W) - 1) * pa;
            // the weight of the column of particles resting on top
            if (y > 0 && ty[i - W] > 1 && !SPA[ty[i - W]].gas) { var m = 0; for (var j = i - W, c = 0; j >= 0 && c < 400 && ty[j] > 1 && !SPA[ty[j]].gas; j -= W, c++) m += SPA[ty[j]].rho * mPer * mPer * mPer; fy -= m * g; }
            if (!fx && !fy) continue;
            var wx = (B.x1 + (x + 0.5) * cs) / upm, wy = (B.y2 - (y + 0.5) * cs) / upm;
            L.F.x += fx; L.F.y += fy; L.Tq += wx * fy - wy * fx; L.n++;
        }
        bodiesL.forEach(function (L) {
            if (!L.S) L.S = { x: L.F.x, y: L.F.y, t: L.Tq };
            var k = 1; L.S.x += (L.F.x - L.S.x) * k; L.S.y += (L.F.y - L.S.y) * k; L.S.t += (L.Tq - L.S.t) * k;
        });
    }
    function applyBodyForces() { // called before every rigid-body step
        if (!PS.active || PS.paused || !bodiesL.length) return;
        var pl = A.physics.planck && A.physics.planck();
        bodiesL.forEach(function (L) {
            if (!L.S || !pl) return;
            var b = L.body, c = b.getWorldCenter(), F = { x: L.S.x, y: L.S.y, t: L.S.t }, sz = Math.hypot(F.x, F.y), most = 250 * (L.pull || (L.pull = train(L.body)));
            if (L.valve && L.valve.steam) { // the governor: less steam when the wheel is fast enough. And a hand on the wheel when it stands still at the end of a stroke
                var v = L.valve; if (v.both && v.out && L.pair[1].steam) v = L.pair[1]; var w = v.wheel.getAngularVelocity(); most *= 0.35 * clamp(1.4 - Math.abs(w) / 7, 0, 1);
                if (v.still > 0.8 && !v.low && (sz > 1 || (v.out && v.ready > 1.04))) v.wheel.applyTorque((v.turn || 1) * v.wheel.getInertia() * Math.min(14, 3 + v.still * 3), true);
            }
            if (sz > most) { var k = most / sz; F.x *= k; F.y *= k; F.t *= k; } // a drawing's parts weigh little: more push than this would only tear the pins out
            b.applyForceToCenter(pl.Vec2(F.x, F.y), true);
            b.applyTorque(F.t - (c.x * F.y - c.y * F.x), true); // torque of the forces about the body's centre
        });
    }
    function train(body) { // the weight of everything that is pinned to this body
        var seen = [body], m = 0, i, e; for (i = 0; i < seen.length && i < 40; i++) { m += seen[i].getMass(); for (e = seen[i].getJointList(); e; e = e.next) if (e.other && e.other.isDynamic() && seen.indexOf(e.other) < 0) seen.push(e.other); } return Math.max(1e-6, m);
    }
    function change(i, key) {
        var was = SPA[ty[i]], si = spIndex(key), now = SPA[si]; ty[i] = si; var s = S[key];
        life[i] = s.life ? s.life[0] + Math.random() * (s.life[1] - s.life[0]) : 0; if (now.gas && !was.gas) ox[i] = key === 'oxygen' ? 4.76 : 0;
        var released = was.Lv && q[i] > 0 ? Math.min(1, qr[i] / (was.Lv * was.m)) : 0; q[i] = 0; qr[i] = 0;
        if (now.gas && !was.gas) { gm[i] = was.m * (1 - released) / (now.M * NAIR); gv[i] = key === 'steam' ? gm[i] : 0; } // a liquid or solid turned to gas: the moles not released yet
        else if (!now.gas) { gm[i] = 0; gv[i] = 0; }
    }
    function boiling(i) { return q[i] > 0; }
    function touches(i, ph) { var x = i % W, y = (i / W) | 0; var nb = [x + 1 < W ? i + 1 : -1, x > 0 ? i - 1 : -1, y + 1 < H ? i + W : -1, y > 0 ? i - W : -1]; for (var k = 0; k < 4; k++) if (nb[k] >= 0 && SPA[ty[nb[k]]].ph === ph) return true; return false; }
    function pressureAt(i) { var x = i % W, y = (i / W) | 0; return AP[((x / AF) | 0) + ((y / AF) | 0) * Aw]; }
    function nearFire(i) { var x = i % W; return (x > 0 && PHA[ty[i - 1]] === 4) || (x + 1 < W && PHA[ty[i + 1]] === 4) || (i >= W && PHA[ty[i - W]] === 4) || (i + W < N && PHA[ty[i + W]] === 4); }
    // ---------- air for fires: a pocket of gas with no way out only has the oxygen that is in it ----------
    // Air finds its way between loose grains, so a heap of coal does not seal anything. Walls and liquids do.
    function airPockets() {
        var u, r, n = 0, o = [], T1 = function (t) { return GF[t] || PHA[t] === 1; };
        for (u = 0; u < N; u++) { r = areg[u]; if (r >= 0 && GF[ty[u]] && rOx[r] !== rOx0[r]) ox[u] *= rOx0[r] > 0 ? rOx[r] / rOx0[r] : 0; } // what fires used since last time
        areg.fill(-1); rOx = []; rGm = []; aOpen = [];
        for (u = 0; u < N; u++) {
            if (areg[u] >= 0 || !GF[ty[u]]) continue; var s = 1, g = 0, o2 = 0, op = false; stack[0] = u; areg[u] = n;
            while (s) {
                var k = stack[--s], x = k % W, d; if (GF[ty[k]]) { g += gm[k]; o2 += gm[k] * ox[k]; if (reg[k] >= 0 && rOpen[reg[k]]) op = true; }
                if (x > 0 && areg[d = k - 1] < 0 && T1(ty[d])) { areg[d] = n; stack[s++] = d; } if (x + 1 < W && areg[d = k + 1] < 0 && T1(ty[d])) { areg[d] = n; stack[s++] = d; }
                if (k >= W && areg[d = k - W] < 0 && T1(ty[d])) { areg[d] = n; stack[s++] = d; } if (k + W < N && areg[d = k + W] < 0 && T1(ty[d])) { areg[d] = n; stack[s++] = d; }
            }
            aOpen[n] = op; rGm[n] = g; rOx[n] = op ? 1 : g > 0 ? o2 / g : 0; n++;
        }
        rOx0 = rOx.slice(); for (u = 0; u < N; u++) if (areg[u] >= 0 && GF[ty[u]] && KEYS[ty[u]] !== 'oxygen') ox[u] = rOx[areg[u]];
    }
    function airFor(j, need, lim) { // j: a gas cell beside the fuel. need: how many cells of fresh air this much burning uses up. Gives back how well it burns, 0 to 1
        var r = areg[j], in1 = r >= 0, have = in1 ? (aOpen[r] ? 1 : rOx[r]) : ox[j];
        if (have <= lim + 0.01) { noAir++; dryAt = j; return 0; } airFire++; var f = Math.min(1, (have - lim) / 0.2);
        if (in1) { if (!aOpen[r]) rOx[r] = Math.max(0, have - need * f / Math.max(0.5, rGm[r])); } else ox[j] = Math.max(0, have - need * f); return f;
    }
    function smother(i, s, dt) { if (T[i] > 560) T[i] -= (T[i] - 560) * Math.min(0.5, dt / 90); } // no air: the glow dies in a few minutes
    function burnFuel(i, s, dt) { // dt: seconds of burning in this step. It needs air beside it, and goes at the real rate of that fuel
        var x = i % W, r = (Math.random() * 4) | 0, j = -1, k, k9 = -1, near = false; for (k = 0; k < 4; k++) { var d = (r + k) & 3, q2 = d === 0 ? (i >= W ? i - W : -1) : d === 1 ? (x > 0 ? i - 1 : -1) : d === 2 ? (x + 1 < W ? i + 1 : -1) : (i + W < N ? i + W : -1); if (q2 < 0) continue; if (ty[q2] === 0 || KEYS[ty[q2]] === 'oxygen') { j = q2; break; } if (PHA[ty[q2]] === 4) { near = true; if (k9 < 0) k9 = q2; } else if (k9 < 0 && KEYS[ty[q2]] === 'smoke') k9 = q2; }
        if (j < 0 && k9 < 0) return; // smoke is air too, as long as there is oxygen left in it
        var solid = PHA[ty[i]] === 1, use = SPA[ty[i]].gas ? 0.3 : Math.min(0.12, dt * s.rate / (s.rho * cs / 1000)), f = airFor(j >= 0 ? j : k9, use * (s.air || 0), solid ? 0.35 : 0.68); if (!f) { smother(i, s, dt / BW * HW); return; } // glowing coals live on thinner air than flames
        if (T[i] < s.ign + 15) T[i] = s.ign + 15; if (solid && T[i] < s.flame) T[i] = Math.min(s.flame, T[i] + (s.power || 0.4) / hM * f * dt / BW * HW); // a bed of coals heats itself up
        if (j >= 0 && Math.random() < s.tongue * f) { spawn(j, spIndex(s.fire), s.flame); if (s.flameC) own[j] = flameOwn(s.flameC); }
        var gone = use * f; // the chance that this grain is used up now
        var nx = x + ((Math.random() * 3) | 0) - 1, ny = ((i / W) | 0) + ((Math.random() * 3) | 0) - 1; // fire crosses from grain to grain at that fuel's own speed
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) { var nb = nx + ny * W, ns = SPA[ty[nb]].s; if (nb !== i && ns.fu && ns.ign && T[nb] < ns.ign && Math.random() < Math.max(8 * gone, dt * ns.run / (cs / 1000))) T[nb] = ns.ign + 15; }
        if (Math.random() < gone) { ty[i] = 0; own[i] = 0; gm[i] = 293.15 / Math.max(300, T[i]); gv[i] = 0; ox[i] = 0; q[i] = 0; T[i] = Math.min(T[i], 900); }
    }
    function burn(i, s) { // needs oxygen: air or O₂ next to the fuel
        var x = i % W, y = (i / W) | 0, cands = [];
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var xx = x + d[0], yy = y + d[1]; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { var j = xx + yy * W; if (ty[j] === 0 || KEYS[ty[j]] === 'oxygen') cands.push(j); } });
        if (!cands.length && s.fuel < 1) return;
        if (s.fuel < 1 && !airFor(cands[0], s.fuel * s.rho * 8, 0.6)) return; // about 10 kg of air for each kg of fuel
        var j = cands.length ? cands[(Math.random() * cands.length) | 0] : i;
        if (s.fuel >= 1) { // a fuel gas burns at once (combustion with the oxygen in air)
            change(i, 'fire'); T[i] = s.flame; if (s.boom) addP(i, s.boom);
            if (s.burnTo && Math.random() < 0.5 && j !== i) { change(j, s.burnTo); T[j] = s.flame * 0.6; }
            return;
        }
        if (Math.random() < 0.25) { spawn(j, spIndex('fire'), s.flame); if (s.flameC) { /* coloured flame */ own[j] = flameOwn(s.flameC); } }
        T[i] += s.heat * 0.05;
        if (Math.random() < s.fuel) { if (s.burnTo) { change(i, s.burnTo); } else { ty[i] = 0; own[i] = 0; } }
    }
    var flameMods = {};
    function flameOwn(c) { if (flameMods[c]) return flameMods[c]; if (MODS.length >= 250) return 0; MODS.push({ c0: c, c1: c, flame: true }); flameMods[c] = MODS.length; return MODS.length; }
    function explode(i, power) {
        var x0 = i % W, y0 = (i / W) | 0, r = Math.round(3 + power * 0.35);
        ty[i] = spIndex('blast'); T[i] = 3000;
        for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
            var x = x0 + dx, y = y0 + dy, d = Math.hypot(dx, dy); if (d > r || x < 0 || y < 0 || x >= W || y >= H) continue;
            var j = x + y * W, u = ty[j]; if (u === 1) continue;
            var f = 1 - d / r;
            if (u === 0 || SPA[u].ph >= 3) { if (Math.random() < f) { spawn(j, spIndex('blast'), 2600 * f + 900); } }
            else { T[j] += 1500 * f; var s = SPA[u].s; if (s.det) T[j] = Math.max(T[j], s.det + 10); }
            if (d > 0) { vx[j] += dx / d * power * 30 * f; vy[j] += dy / d * power * 30 * f; }
        }
        addP(i, power);
    }
    // ---------- air pressure and wind (coarse grid) ----------
    function air(dt) {
        var n = Aw * Ah, KP = 0.6, KD = 0.25, VM = 3 / dt;
        for (var y = 0; y < Ah; y++) for (var x = 0; x < Aw; x++) {
            var a = x + y * Aw; if (AWall[a]) { AU[a] = 0; AV[a] = 0; continue; }
            var pl = x > 0 ? AP[a - 1] : 0, pr = x + 1 < Aw ? AP[a + 1] : 0, pu = y > 0 ? AP[a - Aw] : 0, pd = y + 1 < Ah ? AP[a + Aw] : 0;
            if (x > 0 && AWall[a - 1]) pl = AP[a]; if (x + 1 < Aw && AWall[a + 1]) pr = AP[a]; if (y > 0 && AWall[a - Aw]) pu = AP[a]; if (y + 1 < Ah && AWall[a + Aw]) pd = AP[a];
            AU[a] = clamp((AU[a] + (pl - pr) * KP / dt * 0.02) * 0.985, -VM, VM);
            AV[a] = clamp((AV[a] + (pu - pd) * KP / dt * 0.02) * 0.985, -VM, VM);
        }
        var spill = edgesOpen() ? 0.8 : 0.996;
        for (var y2 = 0; y2 < Ah; y2++) for (var x2 = 0; x2 < Aw; x2++) {
            var b = x2 + y2 * Aw; if (AWall[b]) { AP[b] *= 0.9; continue; }
            var ul = x2 > 0 ? AU[b - 1] : AU[b], ur = x2 + 1 < Aw ? AU[b + 1] : AU[b], vu = y2 > 0 ? AV[b - Aw] : AV[b], vd = y2 + 1 < Ah ? AV[b + Aw] : AV[b];
            AP[b] -= ((ur - ul) + (vd - vu)) * KD * dt * 0.5;
            var edge = x2 === 0 || y2 === 0 || x2 === Aw - 1 || y2 === Ah - 1;
            AP[b] *= edge ? spill : 0.996; // pressure escapes to the atmosphere
        }
        if (frameN % 2 === 0) for (var k = Aw + 1; k < n - Aw - 1; k++) if (!AWall[k]) AP[k] = AP[k] * 0.8 + (AP[k - 1] + AP[k + 1] + AP[k - Aw] + AP[k + Aw]) * 0.05;
    }

    // ---------- brushes while the sim runs (pour / heat / cool / erase) ----------
    function applyBrush(dt) {
        if (PS.match) { // a match held to the fuel until it catches: how long that takes depends on the fuel
            var mp = PS.match, mc = cellOf(mp); mp.t += dt; for (var my = -2; my <= 2; my++) for (var mx = -2; mx <= 2; mx++) { var qx = mc.x + mx, qy = mc.y + my; if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue; var mi = qx + qy * W, ms = SPA[ty[mi]].s; if (ty[mi] === 0) { if (my < 1 && Math.random() < 0.12) spawn(mi, spIndex('fire'), 1300, 0); } else if (ms.fu && ms.ign) T[mi] = Math.max(T[mi], Math.min(ms.ign + 20, 293 + (ms.ign - 273) * mp.t / Math.max(0.2, ms.light))); }
            if (mp.t > mp.need + 0.4) PS.match = null;
        }
        if (!brush || brushMode === 'off') return;
        if (brushMode === 'fuel' || brushMode === 'unfuel') { // Volume: comes out of the spot under the pointer, all along the way it moved
            var to = cellOf(brush), from = lastB || to, R = Math.max(1, Math.round(PS.pourSize || 5)), pk = brushMode === 'fuel' ? spIndex(PS.pourKey) : 0, n0 = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / R)); lastB = to;
            for (var s2 = 1; s2 <= n0; s2++) { var ccx = Math.round(from.x + (to.x - from.x) * s2 / n0), ccy = Math.round(from.y + (to.y - from.y) * s2 / n0); for (var by = -R; by <= R; by++) for (var bx = -R; bx <= R; bx++) { if (bx * bx + by * by > R * R) continue; var px = ccx + bx, py = ccy + by; if (px < 0 || py < 0 || px >= W || py >= H) continue; var pi = px + py * W; if (ty[pi] === 1) continue; if (pk) { if ((ty[pi] === 0 || SPA[ty[pi]].gas || SPA[ty[pi]].ph === 4) && Math.random() < 0.3 && clearWay(ccx, ccy, px, py)) { if (GF[ty[pi]] && gm[pi] > 0) giveGas(pi); spawn(pi, pk, null, 0); } /* flames and smoke make way */ } else if (ty[pi] > 1) { ty[pi] = 0; own[pi] = 0; gm[pi] = 1; gv[pi] = 0; T[pi] = A.settings.pAmb || T0; } } } return;
        }
        var c = cellOf(brush), r = 4;
        var it = PS.item(PS.selected) || PS.lib()[0], si = it ? spIndex(it.emitters[0].sp) : 0;
        if (it) ensureDefs(it);
        for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
            if (dx * dx + dy * dy > r * r) continue;
            var x = c.x + dx, y = c.y + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
            var i = x + y * W; if (ty[i] === 1) continue;
            if (brushMode === 'pour' && ty[i] === 0 && si && Math.random() < 0.25) spawn(i, si, null, 0);
            else if (brushMode === 'heat') T[i] += 900 * dt;
            else if (brushMode === 'cool') T[i] = Math.max(20, T[i] - 600 * dt);
            else if (brushMode === 'erase' && ty[i] > 1) { ty[i] = 0; own[i] = 0; }
        }
    }

    var lastB = null;
    function clearWay(x0, y0, x1, y1) { var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (var i = 1; i < n; i++) if (ty[Math.round(x0 + (x1 - x0) * i / n) + Math.round(y0 + (y1 - y0) * i / n) * W] === 1) return false; return true; } // a big brush never pours through a wall

    // ---------- drawing ----------
    function bb(Tk) { // incandescence colour (black body, approximate)
        var t = clamp((Tk - 700) / 2300, 0, 1.4);
        return [255 * clamp(t * 2.4, 0, 1), 255 * clamp((t - 0.2) * 1.5, 0, 1), 255 * clamp((t - 0.55) * 1.6, 0, 1)];
    }
    var BBT = [], HCT = [], seen32 = null, glow = null; // colors of heat, looked up instead of worked out for every cell
    for (var bt = 0; bt < 500; bt++) { BBT.push(bb(bt * 10)); HCT.push(heatCol(bt * 10)); }
    var hot10 = function (l, t) { t = (t / 10) | 0; return l[t < 0 ? 0 : t > 499 ? 499 : t]; }, rgbOf = {}, col3 = function (c) { return rgbOf[c] || (rgbOf[c] = hex(c)); };
    // steam is a soft glow, not cells. Its color is its pressure: blue = about that of the room, white = a few atm, gold and red = a lot
    var mist = null, PRC = []; (function () { var st = [[1, 40, 120, 255], [2, 70, 170, 255], [4, 190, 230, 255], [10, 255, 190, 70], [25, 255, 70, 35]]; for (var k = 0; k < 128; k++) { var p = Math.exp(k / 127 * Math.log(25)), a = 0; while (a < 3 && p > st[a + 1][0]) a++; var f = Math.log(p / st[a][0]) / Math.log(st[a + 1][0] / st[a][0]); f = f > 1 ? 1 : f; PRC.push([1, 2, 3].map(function (q) { return st[a][q] + (st[a + 1][q] - st[a][q]) * f; })); } })();
    function prCol(p) { return PRC[p > 1 ? Math.min(127, (Math.log(p) * 39.45) | 0) : 0]; }
    function mistFor() { // core: steam in pipes and boilers, cell by cell (drawn smooth). fog: loose puffs, spread out on a grid of half the size
        if (mist && mist.w === W && mist.h === H) return mist; var o = { w: W, h: H, fw: Math.ceil(W / 2), fh: Math.ceil(H / 2) }; o.im = new ImageData(W, H); o.b32 = new Uint32Array(o.im.data.buffer); o.cv = document.createElement('canvas'); o.cv.width = W; o.cv.height = H;
        o.f = new Float32Array(o.fw * o.fh); o.g = new Float32Array(o.fw * o.fh); o.fim = new ImageData(o.fw, o.fh); o.fcv = document.createElement('canvas'); o.fcv.width = o.fw; o.fcv.height = o.fh; o.was = false; return (mist = o);
    }
    function drawMist(c, tl, z, M, core, fog, u1, v1, u2, v2) {
        c.save(); c.globalCompositeOperation = 'lighter'; c.imageSmoothingEnabled = true;
        if (core || M.was) M.cv.getContext('2d').putImageData(M.im, 0, 0, u1, v1, u2 - u1 + 1, v2 - v1 + 1); M.was = core;
        if (core) c.drawImage(M.cv, u1, v1, u2 - u1 + 1, v2 - v1 + 1, tl.x + u1 * z, tl.y + v1 * z, (u2 - u1 + 1) * z, (v2 - v1 + 1) * z);
        if (fog) {
            var w = M.fw, h = M.fh, f = M.f, g = M.g, x, y, k, d = M.fim.data, t; for (var pass = 0; pass < 2; pass++) { for (y = 0; y < h; y++) for (x = 0; x < w; x++) { k = y * w + x; g[k] = f[k] * 0.5 + ((x ? f[k - 1] : 0) + (x + 1 < w ? f[k + 1] : 0)) * 0.25; } for (y = 0; y < h; y++) for (x = 0; x < w; x++) { k = y * w + x; f[k] = g[k] * 0.5 + ((y ? g[k - w] : 0) + (y + 1 < h ? g[k + w] : 0)) * 0.25; } }
            for (k = 0; k < w * h; k++) { t = f[k]; d[k * 4] = 150; d[k * 4 + 1] = 195; d[k * 4 + 2] = 255; d[k * 4 + 3] = t > 0.004 ? Math.min(170, t * 420) : 0; }
            M.fcv.getContext('2d').putImageData(M.fim, 0, 0); c.drawImage(M.fcv, tl.x, tl.y, w * 2 * z, h * 2 * z);
        }
        c.restore();
    }
    PS.draw = function (c) {
        if (!PS.active || !img) { if (A.fuel && A.doc.grains) A.fuel.drawGrains(c); return; }
        var d0 = performance.now(), amb = A.settings.pAmb || T0, x1 = W, y1 = H, x2 = -1, y2 = -1, x, y, i, k; if (!TA || TA.length !== H) { ranges(); warmRanges(); full = true; }
        for (y = 0; y < H; y++) { var ra = view.heat ? TA[y] : Math.max(0, Math.min(RA[y], TA[y])), rb = view.heat ? TB[y] : Math.max(RB[y], TB[y]); if (rb < ra) continue; if (ra < x1) x1 = ra; if (rb > x2) x2 = rb; if (y < y1) y1 = y; y2 = y; }
        if (!seen32) seen32 = { b: new Uint32Array(img.data.buffer), x1: 0, y1: 0, x2: W - 1, y2: H - 1 };
        var b32 = seen32.b, u1 = Math.min(x1, seen32.x1), v1 = Math.min(y1, seen32.y1), u2 = Math.max(x2, seen32.x2), v2 = Math.max(y2, seen32.y2); // what was drawn last time has to be wiped too
        var gW = Math.ceil(W / 4), gH = Math.ceil(H / 4), lit = false, glowing = view.emission; if (glowing) { if (!glow || glow.w !== gW || glow.h !== gH) { glow = { w: gW, h: gH, a: new Float32Array(gW * gH * 3), b: new Float32Array(gW * gH * 3), cv: document.createElement('canvas') }; glow.cv.width = gW; glow.cv.height = gH; glow.im = new ImageData(gW, gH); } glow.a.fill(0); }
        var M = mistFor(), mb = M.b32, core = false, fog = false, si = IDX.steam || -1; M.f.fill(0);
        for (y = v1; y <= v2; y++) { b32.fill(0, y * W + u1, y * W + u2 + 1); if (M.was) mb.fill(0, y * W + u1, y * W + u2 + 1); if (y < y1 || y > y2) continue; for (x = x1; x <= x2; x++) {
            i = y * W + x; var t = ty[i], Tk = T[i]; if (!view.heat && (t === si ? plain(own[i]) : t === 0 && gv[i] > 0.03 * gm[i])) {
                var fs = gv[i] / Math.max(gm[i], 1e-6), pcol = prCol(PC[i]); if (fs > 1) fs = 1;
                if (FL && FL.on[i]) { core = true; mb[i] = (fs * (130 + Math.min(100, (PC[i] - 1) * 20))) << 24 | pcol[2] << 16 | pcol[1] << 8 | pcol[0]; if (glowing) { lit = true; k = ((y >> 2) * gW + (x >> 2)) * 3; var ks = fs * Math.min(0.75, 0.28 + (PC[i] - 1) * 0.06); if (ks > 0) { glow.a[k] += pcol[0] * ks; glow.a[k + 1] += pcol[1] * ks; glow.a[k + 2] += pcol[2] * ks; } } }
                else { fog = true; M.f[(y >> 1) * M.fw + (x >> 1)] += (life[i] > 0 ? Math.min(1, life[i]) : 1) * fs * 0.5; }
                if (t === si) continue;
            }
            if (t < 2 && Tk < 650 && Tk >= 258 && !view.heat) continue; var tint = null;
            if (t < 2) { if (view.heat && t === 0 && Math.abs(Tk - amb) > 4) { var hc = hot10(HCT, Tk); b32[i] = 90 << 24 | hc[2] << 16 | hc[1] << 8 | hc[0]; } }
            else {
                var P = SPA[t], ph = P.ph, m = own[i] ? MODS[own[i] - 1] : null, q0 = P.col, r0, g0, b0, al;
                if (view.heat) { q0 = hot10(HCT, Tk); b32[i] = 255 << 24 | q0[2] << 16 | q0[1] << 8 | q0[0]; }
                else {
                    if (m && m.c0) { q0 = col3(m.c0); if (m.c1 && m.c1 !== m.c0) { var a1 = col3(m.c1), f = m.life ? clamp(1 - life[i] / Math.max(0.05, m.life), 0, 1) : 0; q0 = [q0[0] + (a1[0] - q0[0]) * f, q0[1] + (a1[1] - q0[1]) * f, q0[2] + (a1[2] - q0[2]) * f]; } } else if (own[i] && srcCol[own[i]]) q0 = srcCol[own[i]];
                    r0 = q0[0]; g0 = q0[1]; b0 = q0[2];
                    if (P.s.tint) tint = q0; else if (ph === 4) { var fc = hot10(BBT, Tk); r0 = r0 * 0.4 + fc[0] * 0.6; g0 = g0 * 0.4 + fc[1] * 0.6; b0 = b0 * 0.4 + fc[2] * 0.6; } else if (Tk > 900) { var h2 = hot10(BBT, Tk), w = Math.min(0.85, (Tk - 900) / 900); r0 += (h2[0] - r0) * w; g0 += (h2[1] - g0) * w; b0 += (h2[2] - b0) * w; }
                    if (ph === 2 && Tk > 300 && P.Lv && boiling(i) && Math.random() < 0.22) { r0 += (255 - r0) * 0.55; g0 += (255 - g0) * 0.55; b0 += (255 - b0) * 0.55; } // it boils here
                    k = 0.9 + sh[i] / 1275; r0 *= k; g0 *= k; b0 *= k; al = ph === 4 ? 255 * clamp(life[i] / 0.4 + 0.3, 0.3, 1) : P.alpha * 255;
                    b32[i] = al << 24 | (b0 > 255 ? 255 : b0) << 16 | (g0 > 255 ? 255 : g0) << 8 | (r0 > 255 ? 255 : r0);
                }
            }
            if (glowing && t !== 1) { // hot things glow, cold things have a frosty shine
                var e2, k2; if (Tk > 650) { e2 = tint || hot10(BBT, Tk + 300); k2 = (Tk - 650) / 900; if (k2 > 1) k2 = 1; } else if (Tk < 258 && t > 1) { e2 = FROST; k2 = Math.min(1, (258 - Tk) / 60) * 0.8; } else continue;
                lit = true; k = ((y >> 2) * gW + (x >> 2)) * 3; glow.a[k] += e2[0] * k2; glow.a[k + 1] += e2[1] * k2; glow.a[k + 2] += e2[2] * k2;
            }
        } }
        seen32.x1 = x1; seen32.y1 = y1; seen32.x2 = x2; seen32.y2 = y2;
        if (u2 >= u1 && v2 >= v1) off.getContext('2d').putImageData(img, 0, 0, u1, v1, u2 - u1 + 1, v2 - v1 + 1);
        var z = cs * A.doc.view.scale, tl = A.w2s({ x: B.x1, y: B.y2 });
        c.save();
        // pressure (gases, steam, explosions): red = higher, blue = lower than the room
        if (view.pressure && load < 2) {
            var ip = PS._ip && PS._ip.width === Aw && PS._ip.height === Ah ? PS._ip : (PS._ip = new ImageData(Aw, Ah)), dp = ip.data, any = false; dp.fill(0);
            for (var ay = 0; ay < Ah; ay++) for (var ax = 0; ax < Aw; ax++) {
                var a = ax + ay * Aw, ci = Math.min(H - 1, ay * AF + 1) * W + Math.min(W - 1, ax * AF + 1), p = AP[a] + (ty[ci] !== 1 ? PC[ci] - 1 : 0);
                if (Math.abs(p) < 0.01 || (FL && FL.on[ci] && gv[ci] > 0.1 * gm[ci])) continue; /* steam shows its own pressure */ any = true; var oo = a * 4;
                if (p > 0) { dp[oo] = 255; dp[oo + 1] = 120 + clamp(60 - p * 20, 0, 60); dp[oo + 2] = 40; } else { dp[oo] = 60; dp[oo + 1] = 140; dp[oo + 2] = 255; }
                dp[oo + 3] = 255 * clamp(0.08 + Math.abs(p) * 0.1, 0, 0.35);
            }
            if (any) { offP.getContext('2d').putImageData(ip, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(offP, tl.x, tl.y, Aw * AF * z, Ah * AF * z); }
        }
        c.imageSmoothingEnabled = false;
        if (x2 >= x1) c.drawImage(off, x1, y1, x2 - x1 + 1, y2 - y1 + 1, tl.x + x1 * z, tl.y + y1 * z, (x2 - x1 + 1) * z, (y2 - y1 + 1) * z);
        if ((core || fog || M.was) && u2 >= u1) drawMist(c, tl, z, M, core, fog, u1, v1, u2, v2);
        if (tracers.length) drawStreaks(c, tl, z);
        if (lit) { // the glow is worked out on a grid 16 times smaller, softened there and stretched
            var ga = glow.a, gb = glow.b, gx, gy, q; for (gy = 0; gy < gH; gy++) for (gx = 0; gx < gW; gx++) for (q = 0; q < 3; q++) { k = (gy * gW + gx) * 3 + q; gb[k] = ga[k] * 0.4 + ((gx ? ga[k - 3] : 0) + (gx + 1 < gW ? ga[k + 3] : 0)) * 0.3; }
            var gd = glow.im.data; for (gy = 0; gy < gH; gy++) for (gx = 0; gx < gW; gx++) { var o4 = (gy * gW + gx) * 4, top = 0; for (q = 0; q < 3; q++) { k = (gy * gW + gx) * 3 + q; var v = (gb[k] * 0.4 + ((gy ? gb[k - gW * 3] : 0) + (gy + 1 < gH ? gb[k + gW * 3] : 0)) * 0.3) / 9; gd[o4 + q] = v; if (v > top) top = v; } gd[o4 + 3] = top > 0.5 ? 255 : 0; }
            glow.cv.getContext('2d').putImageData(glow.im, 0, 0); c.globalCompositeOperation = 'lighter'; c.imageSmoothingEnabled = true; c.globalAlpha = 0.85; c.drawImage(glow.cv, tl.x, tl.y, gW * 4 * z, gH * 4 * z);
        }
        c.restore();
        drawFree(c);
        PS.drawThermoPin(c); msDraw += (performance.now() - d0 - msDraw) * 0.1;
    };
    var srcCol = {}, FROST = [175, 225, 255];
    function heatCol(Tk) { var t = clamp((Tk - 200) / 1400, 0, 1); var stops = [[40, 60, 220], [40, 200, 230], [80, 220, 80], [250, 220, 40], [250, 90, 30], [255, 255, 255]]; var f = t * (stops.length - 1), k = Math.min(stops.length - 2, f | 0), u = f - k; return [stops[k][0] + (stops[k + 1][0] - stops[k][0]) * u, stops[k][1] + (stops[k + 1][1] - stops[k][1]) * u, stops[k][2] + (stops[k + 1][2] - stops[k][2]) * u]; }

    // ---------- run ----------
    function frame(now) {
        if (!PS.active) return;
        var dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (!PS.paused) {
            acc += dt; var h = 1 / 60, n = 0;
            if (PS.resting()) acc = 0;
            var t0 = performance.now(), most = acc > h * 2 && msStep * 3 + msDraw < 14 ? 3 : msStep * 2 + msDraw < 19 ? 2 : 1; // smooth pictures come first: a second step only when there is time for it
            while (acc >= h && n < most) { rest(); applyBrush(h); step(h); PS.time += h; PS.heatTime += h * HW; acc -= h; n++; frameN++; }
            if (n === most) acc = Math.min(acc, h * 0.9); if (n) msStep += ((performance.now() - t0) / n - msStep) * 0.1; pace(now);
        }
        if (PS.onTick) PS.onTick(); if (!PS.active) return;
        if (PS.resting()) { raf = requestAnimationFrame(frame); return; }
        if (frameN % 6 < 2) updateBar(); A.redraw();
        raf = requestAnimationFrame(frame);
    }
    // when a device cannot keep up: less often heat, then no pressure colors and thinner smoke. It goes back up when there is room
    var paceAt = 0, paceN = 0; function pace(now) { paceN++; if (!paceAt || now - paceAt > 4000) { paceAt = now; paceN = 0; return; } if (now - paceAt < 1200) return; var f = paceN * 1000 / (now - paceAt); paceAt = now; paceN = 0; if (f < 45 && load < 2) load++; else if (f > 56 && load && msStep + msDraw < 7) load--; }
    PS.speed = function () { return { load: load, step: +msStep.toFixed(2), draw: +msDraw.toFixed(2) }; };
    var startedPhysics = false;
    PS.start = function (pour) {
        if (PS.active) { if (PS.paused) { PS.paused = false; last = performance.now(); updateBar(); } return; }
        if (pour !== true && !A.doc.grains && !A.doc.ents.some(PS.isEmitter)) { A.toast('Drag a particle from the Particles panel into the drawing first', 'warn'); A.ui.setSide('particles'); return; }
        if (A.req || A.cmd) A.cancel();
        hookCanvas(); // taps on the drawing (thermometer, pour, heat…) — the canvas exists by now
        // pistons, wheels and other jointed parts move with the rigid-body sim, pushed by the gas pressure
        startedPhysics = false;
        if (pour !== true && A.physics && !A.physics.active && A.doc.ents.some(function (e) { return e.type === 'joint'; })) { A.physics.play(); startedPhysics = A.physics.active; }
        if (A.physics && A.physics.beforeStep && A.physics.beforeStep.indexOf(applyBodyForces) < 0) { A.physics.beforeStep.push(applyBodyForces); A.physics.push = applyBodyForces; A.physics.pushed = function () { return PS.active && !PS.paused && bodiesL.some(function (L) { return L.S && Math.hypot(L.S.x, L.S.y) > 1; }); }; }
        build();
        srcCol = {}; FL = null; tracers = []; srcs.forEach(function (s) { if (s.col) srcCol[s.own] = s.col; });
        PS.active = true; PS.paused = false; PS.time = 0; PS.heatTime = 0; acc = 0; last = performance.now();
        document.body.classList.add('Particles_On');
        makeBar(); updateBar(); A.emit('psim');
        if (srcs.length && BW !== HW) { HW = 1; BW = 1; } wake(); if (srcs.length) A.log('Particle simulation: ' + W + ' × ' + H + ' cells of ' + fmtLen(hM) + ' · ' + srcs.length + ' emitter' + (srcs.length === 1 ? '' : 's'));
        var hot = srcs.some(function (s) { return SPA[s.si].ph === 4 || (SPA[s.si].s.T || 0) > 600; }), boils = srcs.some(function (s) { return SPA[s.si].ph === 2 && SPA[s.si].s.boil; });
        if (hot && boils && HW === 1) setTimeout(function () { if (PS.active && HW === 1) A.toast('Real time: a flame takes many minutes to boil water. To see steam sooner, set Heat to ×600 on the particle bar.'); }, 1200);
        raf = requestAnimationFrame(frame);
    };
    PS.pause = function () { if (!PS.active) return; PS.paused = !PS.paused; last = performance.now(); updateBar(); A.emit('psim'); };
    PS.stop = function () {
        if (!PS.active) return;
        PS.active = false; PS.paused = false; cancelAnimationFrame(raf); brushMode = 'off'; brush = null;
        PS.match = null; free = []; rise = 25; ty = own = T = vx = vy = life = sh = st = null; q = gm = gv = PC = reg = wB = null; mist = null; bodiesL = []; valves = []; img = null; PS.filled = {}; closeThermo();
        if (startedPhysics && A.physics.active) A.physics.stop(); startedPhysics = false;
        document.body.classList.remove('Particles_On');
        updateBar(); A.emit('psim'); A.redraw();
    };
    PS.count = function () { if (!ty) return 0; var n = 0; for (var i = 0; i < N; i++) if (ty[i] > 1) n++; return n; };
    PS.probe = function (wx, wy) { // what is at a drawing point (for the readout and tests)
        if (!PS.active) return null; var c = cellOf({ x: wx, y: wy }); if (c.x < 0 || c.y < 0 || c.x >= W || c.y >= H) return null;
        var i = c.x + c.y * W, P = SPA[ty[i]], pr = (ty[i] === 1 ? 1 : PC[i]) + pressureAt(i), tb = tBoil(P, pr);
        return { name: ty[i] === 0 ? (gv[i] > 0.02 * gm[i] ? 'Air + water vapour' : 'Air') : P.s.name, key: KEYS[ty[i]], T: T[i], p: pressureAt(i) + (ty[i] === 1 ? 0 : PC[i] - 1), pAbs: pr, ph: P.ph,
            boil: tb || null, melt: P.s.melt || null, freeze: P.s.freeze || null, prog: P.gas ? 0 : (tb && q[i] > 0 ? q[i] / ((P.Lv || 2e5) * P.m) : P.s.melt && q[i] > 0 ? q[i] / ((P.Lf || 1e5) * P.m) : q[i] < 0 && P.s.freeze ? -q[i] / ((P.Lf || 1e5) * P.m) : 0),
            vapour: P.gas && gm[i] > 0 ? gv[i] / gm[i] : 0, wall: ty[i] === 1, body: wB[i], i: i };
    };
    PS.census = function () { var o = {}; if (!ty) return o; for (var i = 0; i < N; i++) if (ty[i] > 1) { var k = KEYS[ty[i]]; o[k] = (o[k] || 0) + 1; } return o; };
    PS.grid = function () { return { W: W, H: H, cs: cs, m: mPer, B: B }; };
    PS._step = function (dt) { step(dt); };
    PS.airNear = function (p, r) { // the oxygen around a point (1 = fresh air), and the middle of that closed pocket. null: it is open to the outside, or there is no gas here
        if (!ty || !ox) return null; if (reg[0] === undefined) return null; airPockets(); var c = cellOf(p), best = -1, bd = 1e9; for (var y = c.y - r; y <= c.y + r; y++) for (var x = c.x - r; x <= c.x + r; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; var i = x + y * W, d = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y); if (d < bd && areg[i] >= 0) { bd = d; best = i; } }
        if (best < 0 || aOpen[areg[best]]) return null; var a = areg[best], n = 0, sx = 0, sy = 0; for (i = 0; i < N; i++) if (areg[i] === a && GF[ty[i]]) { n++; sx += i % W; sy += (i / W) | 0; }
        return n ? { ox: rOx[a], x: B.x1 + (sx / n + 0.5) * cs, y: B.y2 - (sy / n + 0.5) * cs } : null;
    };
    PS._valves = function () { return valves.map(function (v) { return { out: v.out, steam: !!v.steam, speed: v.speed, port: v.port.length, still: v.still }; }); };
    PS._air = function () { return { noAir: noAir, airFire: airFire, choked: choked, rOx: rOx.slice(0, 6), open: aOpen.slice(0, 6), ox: ox, areg: areg }; };
    PS._tick = function (h) { rest(); applyBrush(h); step(h); PS.time += h; PS.heatTime += h * HW; frameN++; }; // one step by hand, for tests
    PS._parts = function (dt) { var a = performance.now(); thermo(dt); var b = performance.now(); regions(); var c = performance.now(); air(dt); var d = performance.now(); bodyForces(); return [b - a, c - b, d - c, performance.now() - d]; };
    PS._dbg = function () { return { ty: ty, T: T, vx: vx, vy: vy, cellOf: cellOf, SPA: SPA, KEYS: KEYS, wB: wB, PC: PC, reg: reg, gv: gv, gm: gm, valves: valves, bodies: bodiesL, flow: FL, q: q }; };
    PS.maxT = function () { var m = 0; if (!T) return 0; for (var i = 0; i < N; i++) if (ty[i] > 1 && T[i] > m) m = T[i]; return m; };
    PS.maxP = function () { var m = 0; if (!AP) return 0; for (var i = 0; i < AP.length; i++) m = Math.max(m, Math.abs(AP[i])); if (PC) for (var k = 0; k < N; k++) if (ty[k] !== 1) m = Math.max(m, Math.abs(PC[k] - 1)); return m; };
    PS.bodyForce = function () { return bodiesL.map(function (L) { return { F: L.F, n: L.n }; }); };
    PS.setHeatView = function (on) { view.heat = !!on; wake(); };
    PS.brushMode = function () { return brushMode; };
    PS.setWarp = function (w) { HW = w; BW = w; updateBar(); };
    PS.setBurn = function (w) { BW = w; HW = Math.min(60, w); }; // fire and heat on one clock
    PS.setBrush = function (mode) { hookCanvas(); brushMode = mode; updateBar(); };

    // ---------- bar over the drawing ----------
    var bar = null;
    function makeBar() {
        if (bar) return;
        var h = A.ui.h, I = window.ICONS;
        var btn = function (ic, title, fn, cls) { var b = h('button', { class: 'Sim_Btn ' + (cls || ''), title: title, html: I[ic] || ic }); b.addEventListener('click', fn); return b; };
        var tog = function (k, label, title) { var b = h('button', { class: 'P_Tog' + (view[k] ? ' On' : ''), text: label, title: title }); b.addEventListener('click', function () { view[k] = !view[k]; b.classList.toggle('On', view[k]); A.redraw(); }); return b; };
        var tool = function (m, label, title) { var b = h('button', { class: 'P_Tog P_Tool', 'data-m': m, text: label, title: title }); b.addEventListener('click', function () { PS.setBrush(brushMode === m ? 'off' : m); }); return b; };
        bar = h('div', { class: 'Sim_Bar P_Bar', hidden: true }, [
            h('span', { class: 'Sim_Dot' }), h('span', { class: 'Sim_Time P_Time', text: '0.0 s' }), h('span', { class: 'P_Count' }),
            btn('play', 'Run', PS.start, 'Sim_Play'), btn('pause', 'Pause', PS.pause, 'Sim_Pause'), btn('stop', 'Stop the particle simulation', PS.stop, 'Sim_Stop'),
            h('span', { class: 'P_Sep' }),
            tog('emission', 'Glow', 'Show heat and cold emission'), tog('pressure', 'Pressure', 'Show air pressure from gases, steam and explosions'), tog('heat', 'Heat map', 'Colour everything by temperature'),
            h('span', { class: 'P_Sep' }),
            tool('pour', 'Pour', 'Drag in the drawing to pour the selected particle'), tool('heat', 'Heat', 'Drag to heat things up'), tool('cool', 'Cool', 'Drag to cool things down'), tool('erase', 'Erase', 'Drag to remove particles'),
            h('span', { class: 'P_Sep' }),
            warpSel(),
            (function () { var b = h('button', { class: 'P_Tog P_Tool P_Thermo', 'data-m': 'thermo', title: 'Thermometer: tap anything to read its temperature', html: I.thermo + '<span>Thermometer</span>' }); b.addEventListener('click', function () { var on = brushMode !== 'thermo'; PS.setBrush(on ? 'thermo' : 'off'); if (on) A.toast('Thermometer: tap anything in the drawing to read its temperature'); }); return b; })(),
            h('span', { class: 'P_Read' })
        ]);
        document.querySelector('#viewport').appendChild(bar);
    }
    function warpSel() {
        var sel = A.ui.h('select', { class: 'P_Warp', title: 'Heat time: heating, cooling, melting and boiling run in real time (×1) or faster so you don’t wait minutes for water to boil. Motion stays real time.' });
        [[1, 'Heat ×1 (real time)'], [10, 'Heat ×10'], [60, 'Heat ×60 (1 min/s)'], [600, 'Heat ×600 (10 min/s)']].forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
        sel.addEventListener('change', function () { HW = BW = +sel.value; updateBar(); });
        return sel;
    }
    function fmtDur(sec) { if (sec < 60) return sec.toFixed(1) + ' s'; if (sec < 3600) return Math.floor(sec / 60) + ' min ' + Math.floor(sec % 60) + ' s'; return Math.floor(sec / 3600) + ' h ' + Math.floor(sec % 3600 / 60) + ' min'; }
    function updateBar() {
        if (!bar) return;
        bar.hidden = !PS.active || PS.solo();
        bar.classList.toggle('Paused', PS.paused);
        bar.classList.toggle('Below', !!(A.physics && A.physics.active));
        bar.querySelector('.P_Time').textContent = (PS.paused ? 'Paused  ' : '') + PS.time.toFixed(1) + ' s' + (HW > 1 || PS.heatTime > PS.time + 0.5 ? ' · heat time ' + fmtDur(PS.heatTime) : '');
        var ws = bar.querySelector('.P_Warp'); if (ws && +ws.value !== HW) ws.value = String(HW);
        if (frameN % 15 === 0) bar.querySelector('.P_Count').textContent = PS.count().toLocaleString() + ' particles';
        bar.querySelectorAll('.P_Tool').forEach(function (b) { b.classList.toggle('On', b.dataset.m === brushMode); });
        var rd = bar.querySelector('.P_Read');
        if (cursor) { var pr = PS.probe(cursor.x, cursor.y); rd.textContent = pr ? pr.name + ' · ' + PS.fmtT(pr.T) + ' · ' + (pr.p * 101.3 >= 0 ? '+' : '') + (pr.p * 101.3).toFixed(1) + ' kPa' : ''; }
        document.body.classList.toggle('P_Brush', PS.active && brushMode !== 'off' && brushMode !== 'thermo');
        document.body.classList.toggle('P_Thermo_Cur', PS.active && brushMode === 'thermo');
        updateThermo();
    }
    // pointer: readout everywhere, brushes when a tool is on
    function evWorld(e) { var cv = A.canvas, r = cv.getBoundingClientRect(), z = r.width / cv.clientWidth || 1; return A.s2w((e.clientX - r.left) / z, (e.clientY - r.top) / z); }
    var fingers = {}, spot = function (e) { var cv = A.canvas, r = cv.getBoundingClientRect(), z = r.width / cv.clientWidth || 1; return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z }; };
    function pinch() { var a = Object.keys(fingers).map(function (k) { return fingers[k]; }); return a.length === 2 ? { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) } : null; }
    function hookCanvas() {
        var cv = A.canvas; if (!cv || cv._psHooked) return; cv._psHooked = true;
        cv.addEventListener('pointermove', function (e) { if (!PS.active) return; cursor = evWorld(e); if (fingers[e.pointerId]) { var was = pinch(); fingers[e.pointerId] = spot(e); var is = pinch(); if (was && is) { A.panBy(is.x - was.x, is.y - was.y); if (was.d > 10) A.zoomAt(is.x, is.y, is.d / was.d); e.stopImmediatePropagation(); return; } } if (brush) { brush = cursor; wake(); } if (brushMode !== 'off') { A.mouse.touch = e.pointerType !== 'mouse'; A.mouse.inside = true; A.mouse.w = cursor; if (PS.resting()) A.redraw(); if (!(e.buttons & 6)) e.stopImmediatePropagation(); } }, true);
        cv.addEventListener('pointerdown', function (e) {
            if (!PS.active || brushMode === 'off' || e.button === 1 || e.button === 2 || A.spaceDown || A.panMode) return;
            if (PS.onDown && PS.onDown(brushMode, evWorld(e)) === false) return; // someone else takes this tap
            if (e.pointerType === 'touch') { fingers[e.pointerId] = spot(e); if (pinch()) { if (brush && PS.onPinch) PS.onPinch(); brush = null; lastB = null; e.stopImmediatePropagation(); e.preventDefault(); return; } } // two fingers move the view
            if (brushMode === 'match') { e.stopImmediatePropagation(); e.preventDefault(); return; }
            lastB = null; wake();
            if (brushMode === 'thermo') { placeThermo(evWorld(e), e); PS.setBrush('off'); e.stopImmediatePropagation(); e.preventDefault(); return; }
            brush = evWorld(e); try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ok */ } e.stopImmediatePropagation(); e.preventDefault(); }, true);
        var end = function (e) { delete fingers[e.pointerId]; if (brush) { brush = null; lastB = null; e.stopImmediatePropagation(); if (PS.onUp) PS.onUp(); } };
        cv.addEventListener('pointerup', end, true); cv.addEventListener('pointercancel', end, true);
    }
    setTimeout(hookCanvas, 0); A.on('ready', hookCanvas);
    // rebuild walls when the drawing changes during the sim; follow moving bodies of the rigid-body sim
    A.on('change', function () { if (PS.active && ty && !PS.hush) { rasterWalls(); wake(); } });
    // Play and Stop make new bodies: the gas has to push those, not the ones that are gone
    A.on('sim', function () { if (!PS.active) return; var P = A.physics, now = P && P.active ? P.runs : 0; if (ty && now !== vRun) { vRun = now; tooShort = false; rasterWalls(); wake(); } updateBar(); });
    A.on('psim', function () { document.querySelectorAll('[data-cmd=PARTSIM]').forEach(function (b) { b.classList.toggle('On', PS.active && !PS.paused); }); });

    // ================= thermometer =================
    var th = null; // { at: world point, body, local, win, docked, hist: [] }
    PS.thermoDocked = function () { return !!(th && th.docked); };
    function placeThermo(p, ev) {
        var c = cellOf(p), i = c.x >= 0 && c.y >= 0 && c.x < W && c.y < H ? c.x + c.y * W : -1;
        var t = { at: p, hist: [], docked: th ? th.docked : false };
        try { // on a moving part: follow it
            if (i >= 0 && wB[i] > 0 && bodiesL[wB[i] - 1] && A.physics.planck) { var b = bodiesL[wB[i] - 1].body, upm = A.physics.world().upm || 100; t.body = b; t.local = b.getLocalPoint(A.physics.planck().Vec2(p.x / upm, p.y / upm)); }
        } catch (err) { t.body = null; }
        closeThermo(true); th = t;
        if (!th.docked) openThermoWin(ev); else A.ui.renderProps();
        updateThermo();
    }
    function thermoPoint() {
        if (!th) return null;
        if (th.body) { var upm = A.physics.world().upm || 100, w = th.body.getWorldPoint(th.local); return { x: w.x * upm, y: w.y * upm }; }
        return th.at;
    }
    function thermoHTML() {
        var I = window.ICONS;
        return '<div class="TH_Head"><span class="TH_Ic">' + I.thermo + '</span><b>Thermometer</b><span class="TH_Grow"></span>' +
            '<button class="TH_Pin' + (th && th.docked ? ' On' : '') + '" title="' + (th && th.docked ? 'Unpin: float this window again' : 'Pin to the Properties panel') + '">' + I.pin + '</button><button class="TH_X" title="Close">' + I.close + '</button></div>' +
            '<div class="TH_Body"><div class="TH_Mat">—</div><div class="TH_Big">—</div><div class="TH_Alt"></div><canvas class="TH_Graph" width="240" height="54"></canvas><div class="TH_Rows"></div></div>';
    }
    function wireThermo(box) {
        box.querySelector('.TH_X').addEventListener('click', function () { closeThermo(); });
        box.querySelector('.TH_Pin').addEventListener('click', function () { if (!th) return; th.docked = !th.docked; if (th.docked) { if (th.win) th.win.remove(); th.win = null; A.ui.renderProps(); } else { A.ui.renderProps(); openThermoWin(null); } updateThermo(); });
    }
    function openThermoWin(ev) {
        var h = A.ui.h, box = h('div', { class: 'TH_Win', html: thermoHTML() });
        document.querySelector('#viewport').appendChild(box); th.win = box; wireThermo(box);
        var vp = document.querySelector('#viewport').getBoundingClientRect(), z = A.measureZoom ? A.measureZoom() : 1;
        var x = ev ? (ev.clientX - vp.left) / z + 18 : 80, y = ev ? (ev.clientY - vp.top) / z - 30 : 80;
        box.style.left = Math.max(8, Math.min(x, vp.width / z - 270)) + 'px'; box.style.top = Math.max(60, Math.min(y, vp.height / z - 260)) + 'px';
        // drag by the header
        var hd = box.querySelector('.TH_Head');
        hd.addEventListener('pointerdown', function (e) {
            if (e.target.closest('button')) return;
            var sx = e.clientX, sy = e.clientY, ox = parseFloat(box.style.left), oy = parseFloat(box.style.top), id = e.pointerId;
            try { hd.setPointerCapture(id); } catch (err) { /* ok */ }
            var mv = function (e2) { box.style.left = (ox + (e2.clientX - sx) / z) + 'px'; box.style.top = (oy + (e2.clientY - sy) / z) + 'px'; };
            var upf = function () { hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', upf); };
            hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', upf);
        });
    }
    function closeThermo(keep) { if (th && th.win) th.win.remove(); var wasDocked = th && th.docked; th = null; if (wasDocked && !keep) A.ui.renderProps(); A.redraw && A.redraw(); }
    PS.thermoRows = function (body) { // the pinned thermometer at the top of the Properties panel
        if (!th || !th.docked) return;
        var box = A.ui.h('div', { class: 'TH_Dock', html: thermoHTML() });
        body.insertBefore(box, body.firstChild); wireThermo(box); updateThermo();
    };
    var phName = ['Solid', 'Powder', 'Liquid', 'Gas', 'Flame / hot gas'];
    function updateThermo() {
        if (!th) return;
        var pt = thermoPoint(), pr = PS.active && pt ? PS.probe(pt.x, pt.y) : null;
        var boxes = document.querySelectorAll('.TH_Win, .TH_Dock'); if (!boxes.length) return;
        if (pr && frameN % 4 === 0) { th.hist.push(pr.T); if (th.hist.length > 180) th.hist.shift(); }
        var tu = defTempU(), others = ['C', 'F', 'K'].filter(function (u) { return u !== tu; });
        boxes.forEach(function (box) {
            if (!pr) { box.querySelector('.TH_Mat').textContent = PS.active ? 'Outside the simulation' : 'Start the particle simulation to measure'; box.querySelector('.TH_Big').textContent = '—'; return; }
            box.querySelector('.TH_Mat').textContent = pr.name + (pr.wall && pr.body ? ' (moving part)' : '');
            box.querySelector('.TH_Big').textContent = PS.fmtT(pr.T, tu);
            box.querySelector('.TH_Alt').textContent = others.map(function (u) { return PS.fmtT(pr.T, u); }).join('  ·  ');
            var rows = [['State', pr.wall ? 'Solid (drawing)' : phName[pr.ph] || '—'], ['Pressure', (pr.pAbs * 101.325).toFixed(1) + ' kPa (' + (pr.pAbs >= 1 ? '+' : '') + ((pr.pAbs - 1) * 101.325).toFixed(1) + ' gauge)']];
            if (pr.boil) rows.push(['Boils at', PS.fmtT(pr.boil, tu) + (Math.abs(pr.pAbs - 1) > 0.01 ? ' at this pressure' : '')]);
            if (pr.melt) rows.push(['Melts at', PS.fmtT(pr.melt, tu)]); else if (pr.freeze) rows.push(['Freezes at', PS.fmtT(pr.freeze, tu)]);
            if (pr.prog > 0.001) rows.push([pr.boil && pr.T >= pr.boil - 0.5 ? 'Boiling' : pr.freeze && pr.T <= pr.freeze + 0.5 ? 'Freezing' : 'Melting', Math.round(clamp(pr.prog, 0, 1) * 100) + '% of the latent heat']);
            if (pr.vapour > 0.005) rows.push(['Water vapour', Math.round(pr.vapour * 100) + '% of the gas']);
            rows.push(['Heat time', fmtDur(PS.heatTime || 0) + (HW > 1 ? ' (×' + HW + ')' : '')]);
            box.querySelector('.TH_Rows').innerHTML = rows.map(function (r) { return '<div><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('');
            // temperature over the last ~12 s
            var cv = box.querySelector('.TH_Graph'), g = cv.getContext('2d'), Hh = th.hist; g.clearRect(0, 0, cv.width, cv.height);
            if (Hh.length > 1) {
                var lo = Math.min.apply(null, Hh), hi = Math.max.apply(null, Hh); if (hi - lo < 2) { hi += 1; lo -= 1; }
                g.strokeStyle = '#ff7a3a'; g.lineWidth = 2; g.beginPath();
                Hh.forEach(function (v, k) { var X = k / 179 * cv.width, Y = cv.height - 4 - (v - lo) / (hi - lo) * (cv.height - 8); if (k) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.stroke();
                g.fillStyle = '#8a8a8a'; g.font = '10px sans-serif'; g.fillText(PS.fmtT(hi, tu), 4, 11); g.fillText(PS.fmtT(lo, tu), 4, cv.height - 3);
            }
        });
    }
    PS.drawThermoPin = function (c) { // a small thermometer where it is measuring
        if (!th || !PS.active) return; var pt = thermoPoint(); if (!pt) return; var s = A.w2s(pt);
        c.save(); c.strokeStyle = '#fff'; c.fillStyle = '#ff5a36'; c.lineWidth = 1.5;
        c.beginPath(); c.arc(s.x, s.y, 4, 0, TAU); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(s.x, s.y - 4); c.lineTo(s.x, s.y - 18); c.stroke(); c.restore();
    };
    PS.placeThermo = placeThermo;

    A.define('PARTSIM', ['PARTICLES SIM', 'PSIM'], function () { if (PS.active) PS.pause(); else PS.start(); }, { instant: true, label: 'Start particle simulation' });
    A.define('PARTSTOP', ['PSTOP'], function () { PS.stop(); }, { instant: true, label: 'Stop particle simulation' });
    A.on('doc', function () { if (PS.active) PS.stop(); });
})();
