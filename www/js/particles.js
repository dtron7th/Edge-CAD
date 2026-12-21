/* Edge CAD — particle library, emitters and the particle simulation (Powder Game style).
   Particles are made in the Chemistry window, exported to the drawing's particle library (doc.particles),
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
        var alkali = e.cat === 'am' ? 1 : 0;
        if (e.phase === 'Gas') sp(key, { name: e.name + ' (' + sym + ')', c: col, ph: 3, rho: rho, cp: 520, k: 0.01, alpha: 0.35, glowGas: e.cat === 'ng' ? 1 : 0 });
        else {
            var o = { name: e.name + ' (' + sym + ')', c: e.cat === 'tm' || e.cat === 'pt' ? '#a7adb5' : col, ph: 1, rho: rho, cp: 400, k: e.cat === 'nm' || e.cat === 'ha' ? 0.03 : 0.16, alkali: alkali };
            if (sym === 'Cu') o.c = '#c87533'; if (sym === 'Au') o.c = '#e6c34d'; if (sym === 'Ag' || sym === 'Pt') o.c = '#d9dde2'; if (sym === 'Pb') o.c = '#7a7f86';
            if (MELT[sym]) { o.melt = MELT[sym]; o.meltTo = key + '_l'; o.latent = 100; sp(key + '_l', { name: 'Molten ' + e.name.toLowerCase(), c: '#ffb347', ph: 2, rho: rho * 0.92, cp: 450, k: 0.15, T: MELT[sym] + 50, freeze: MELT[sym], freezeTo: key, latent: 100, alkali: alkali }); }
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
        var nodes = {}, links = g.links || [], C = A.chem && A.chem.DEF;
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
                var f = DEFV(m, 'formula', 'H₂O'); key = speciesForMolecule(f); color = DEFV(m, 'color', null); name = f;
                if (!key) { var a = up(m.id, 'a'), b = up(m.id, 'b'); var ma = a && material(a), mb = b && material(b); var base = ma && mb ? (S[ma.sp].rho >= S[mb.sp].rho ? ma : mb) : ma || mb;
                    key = custom('mol_' + f, { name: f, c: color || '#4aa3ff', ph: base ? Math.max(1, Math.min(2, S[base.sp].ph)) : 2, rho: base ? Math.max(800, S[base.sp].rho) : 1100, cp: 2000, k: 0.04 }); }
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

    // ================= library (doc.particles) =================
    PS.lib = function (d) { d = d || A.doc; if (!d.particles) d.particles = []; return d.particles; };
    PS.item = function (pid, d) { return PS.lib(d).filter(function (p) { return p.id === pid; })[0] || null; };
    var ser = A.serialize; A.serialize = function (d) { var o = ser(d); var L = (d || A.doc).particles; if (L && L.length) o.particles = L; return o; };
    var lin = A.loadInto; A.loadInto = function (d, data) { lin(d, data); d.particles = data && data.particles ? data.particles : []; d.particles.forEach(ensureDefs); };
    PS.exportGraph = function (g) {
        var specs = PS.compile(g), L = PS.lib(), names = [];
        specs.forEach(function (s) {
            var ex = L.filter(function (p) { return p.name === s.name; })[0];
            var item = Object.assign({ id: ex ? ex.id : 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4) }, s);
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
    var cellM = function () { // metres per sim cell for the current drawing (same grid the sim will use)
        var b = simBounds(), res = RES[A.settings.pRes || 'med'];
        return Math.max(b.x2 - b.x1, b.y2 - b.y1) / res / (A.physics ? A.physics.world().upm || 100 : 100);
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
        var n = PS.countFor(e), cap = it ? it.max : 5000, m = cellM();
        g.push(r.row('Particles', h('input', { type: 'text', readonly: true, value: '≈ ' + n.toLocaleString() + (n > cap ? ' (max ' + cap.toLocaleString() + ')' : ''), title: 'Each particle is one ' + fmtLen(m) + ' cube of material' })));
        g.push(r.row('Particle size', h('input', { type: 'text', readonly: true, value: fmtLen(m) + ' cube' })));
        var tu = defTempU(), T = TEMPU[tu];
        g.push(r.row('Start temp (' + T[0] + ')', r.num(e, function () { return q.temp != null ? T[1](q.temp) : T[1](it && it.emitters[0] && S[it.emitters[0].sp] && S[it.emitters[0].sp].T || A.settings.pAmb || T0); }, function (v) { q.temp = T[2](v); })));
        if (q.temp != null) { var rt = h('button', { class: 'Button', text: 'Use the material’s own temperature' }); rt.addEventListener('click', function () { set('temp', null); }); g.push(h('div', { class: 'Joint_Apply' }, [rt])); }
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
        a.push(h('div', { class: 'Prop_Note', text: q.area ? 'The particles fill the green area from the bottom up when the simulation starts.' : 'Get area: tap a closed shape (or press Enter and drag a rectangle). It turns green and the particles fill it. Without an area they pour from the point.' }));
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
            var card = h('div', { class: 'P_Card' + (PS.selected === it.id ? ' On' : ''), title: 'Drag into the drawing' }, [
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
            body.appendChild(card);
        });
        if (L.length) body.appendChild(h('div', { class: 'Empty_Note', html: 'Drag a particle into the drawing to make an emitter point, or tap <b>＋</b> and tap a spot. Then press <b>Start particle simulation</b> on the Physics tab.' }));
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
    var KEYS = [], IDX = {}, SPA = [], MODS = [], RX = null, srcs = [], img = null, off = null, offE = null, offP = null, raf = 0, last = 0, acc = 0, frameN = 0;
    var view = { emission: true, pressure: true, heat: false }, brush = null, brushMode = 'off', cursor = null;
    PS.active = false; PS.paused = false; PS.time = 0; PS.filled = {};
    function simBounds() {
        var d = A.doc, x1 = 1e18, y1 = 1e18, x2 = -1e18, y2 = -1e18;
        var add = function (p) { if (!isFinite(p.x) || !isFinite(p.y)) return; x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); };
        d.ents.forEach(function (e) {
            if (e.type === 'joint' || e.type === 'text' || e.type === 'dim') return;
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
        SPA[i] = { s: s, ph: s.ph, rho: s.rho, k: s.k, cap: clamp(C, 0.02, 6), col: s.col, alpha: s.alpha || (s.ph >= 3 ? 0.6 : 1) };
        ['meltTo', 'freezeTo', 'boilTo', 'condTo', 'dieTo', 'burnTo', 'leaves'].forEach(function (k) { if (s[k]) spIndex(s[k]); });
        return i;
    }
    function rule(a, b, fn) { var ia = spIndex(a), ib = spIndex(b); RX[ia * 256 + ib] = fn; RX[ib * 256 + ia] = function (i, j) { fn(j, i); }; }
    function buildRules(userRules) {
        RX = new Array(65536);
        var set = function (i, key, temp) { ty[i] = spIndex(key); own[i] = 0; if (temp != null) T[i] = temp; var s = S[key]; life[i] = s.life ? s.life[0] + Math.random() * (s.life[1] - s.life[0]) : 0; };
        var heat = function (i, j, dT) { T[i] += dT; T[j] += dT; };
        // real chemistry (enthalpies in kJ/mol shown as heat released)
        rule('water', 'fire', function (i, j) { if (Math.random() < 0.3) { set(j, 'steam', 380); if (Math.random() < 0.15) set(i, 'steam', 373); addP(i, 0.15); } });
        rule('water', 'blast', function (i, j) { if (Math.random() < 0.3) set(i, 'steam', 390); });
        rule('water', 'lava', function (i, j) { set(j, 'stone', 900); set(i, 'steam', 400); addP(i, 0.5); });
        rule('water', 'moltenfe', function (i, j) { set(i, 'steam', 400); T[j] -= 150; addP(i, 0.5); });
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
        rule('co2', 'fire', function (i, j) { set(j, 'smoke', 500); }); // smothers fire
        rule('ice', 'fire', function (i, j) { if (Math.random() < 0.2) set(i, 'water', 280); });
        rule('snow', 'fire', function (i, j) { if (Math.random() < 0.3) set(i, 'water', 280); });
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
    function rasterWalls() {
        for (var i = 0; i < N; i++) if (ty[i] === 1) ty[i] = 0;
        var line = function (a, b) {
            var p = cellOf(a), q = cellOf(b), dx = Math.abs(q.x - p.x), dy = Math.abs(q.y - p.y), sx = p.x < q.x ? 1 : -1, sy = p.y < q.y ? 1 : -1, err = dx - dy, x = p.x, y = p.y, guard = 0;
            while (guard++ < 100000) {
                if (x >= 0 && y >= 0 && x < W && y < H) { var k = x + y * W; if (ty[k] === 0) { ty[k] = 1; T[k] = A.settings.pAmb || T0; } }
                if (x === q.x && y === q.y) break;
                var e2 = 2 * err; if (e2 > -dy) { err -= dy; x += sx; } if (e2 < dx) { err += dx; y += sy; }
            }
        };
        var shown = function (e) { return A.physics && A.physics.active && A.physics.shown ? A.physics.shown(e) : e; };
        A.doc.ents.forEach(function (e0) {
            if (e0.type === 'point' || e0.type === 'joint' || e0.type === 'text' || e0.type === 'dim' || e0.type === 'hatch') return;
            var e = shown(e0), pts = E.loop(e) || E.samples(e);
            if (!pts || pts.length < 2) return;
            for (var i = 1; i < pts.length; i++) line(pts[i - 1], pts[i]);
            if (E.loop(e)) line(pts[pts.length - 1], pts[0]);
        });
        if ((A.settings.pEdges || 'open') === 'walls') { for (var x = 0; x < W; x++) for (var y = 0; y < H; y++) if (x === 0 || y === 0 || x === W - 1 || y === H - 1) ty[x + y * W] = 1; }
        else if (A.physics && A.physics.world().ground) { for (var x2 = 0; x2 < W; x2++) ty[x2 + (H - 1) * W] = 1; } // the ground
        for (var ay = 0; ay < Ah; ay++) for (var ax = 0; ax < Aw; ax++) {
            var n = 0, w = 0; for (var yy = ay * AF; yy < Math.min(H, ay * AF + AF); yy++) for (var xx = ax * AF; xx < Math.min(W, ax * AF + AF); xx++) { n++; if (ty[xx + yy * W] === 1) w++; }
            AWall[ax + ay * Aw] = w * 2 > n ? 1 : 0;
        }
    }
    function spawn(i, si, temp, o) {
        var s = SPA[si].s; ty[i] = si; own[i] = o || 0; T[i] = temp != null ? temp : (s.T || A.settings.pAmb || T0);
        var m = o ? MODS[o - 1] : null;
        life[i] = m && m.life ? Math.max(0.05, m.life + (Math.random() * 2 - 1) * m.lifeRand) : s.life ? s.life[0] + Math.random() * (s.life[1] - s.life[0]) : 0;
        sh[i] = Math.random() * 255; vx[i] = 0; vy[i] = 0;
        if (s.spawnP) addP(i, s.spawnP);
    }
    function addP(i, p) { var x = i % W, y = (i / W) | 0, a = ((x / AF) | 0) + ((y / AF) | 0) * Aw; if (a >= 0 && a < AP.length) AP[a] += p; }
    function build() {
        B = simBounds();
        var res = RES[A.settings.pRes || 'med'], bw = B.x2 - B.x1, bh = B.y2 - B.y1;
        cs = Math.max(bw, bh) / res; W = Math.max(8, Math.ceil(bw / cs)); H = Math.max(8, Math.ceil(bh / cs)); N = W * H;
        mPer = cs / (A.physics ? A.physics.world().upm || 100 : 100);
        ty = new Uint8Array(N); own = new Uint8Array(N); T = new Float32Array(N); vx = new Float32Array(N); vy = new Float32Array(N); life = new Float32Array(N); sh = new Uint8Array(N); st = new Uint8Array(N);
        T.fill(A.settings.pAmb || T0);
        Aw = Math.ceil(W / AF); Ah = Math.ceil(H / AF); AP = new Float32Array(Aw * Ah); AU = new Float32Array(Aw * Ah); AV = new Float32Array(Aw * Ah); AWall = new Uint8Array(Aw * Ah);
        KEYS = []; IDX = {}; SPA = []; MODS = [];
        spIndex('air'); spIndex('wall'); // 0 = air, 1 = drawing walls
        img = new ImageData(W, H); off = document.createElement('canvas'); off.width = W; off.height = H;
        offE = document.createElement('canvas'); offE.width = W; offE.height = H;
        offP = document.createElement('canvas'); offP.width = Aw; offP.height = Ah;
        rasterWalls();
        // emitters
        srcs = []; PS.filled = {}; var userRules = [];
        A.doc.ents.forEach(function (e) {
            if (!PS.isEmitter(e)) return;
            var it = PS.item(e.particle.pid); if (!it) return;
            ensureDefs(it);
            var total = Math.min(PS.countFor(e), it.max || 5000), n = it.emitters.length;
            it.emitters.forEach(function (em, k) {
                MODS.push(em.mods || {}); var o = MODS.length;
                var src = { e: e, em: em, si: spIndex(em.sp), own: o, left: Math.ceil(total / n), acc: 0, temp: e.particle.temp, k: k, n: n };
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
    function emit(dt) {
        srcs.forEach(function (src) {
            if (src.left <= 0) return;
            var em = src.em, val = function (f, def) { if (!f) return def; if (f.expr) { var v = evalExpr(f.expr, PS.time); return isFinite(v) ? v : def; } if (f.rnd) return f.rnd[0] + Math.random() * (f.rnd[1] - f.rnd[0]); return isFinite(f.v) ? f.v : def; };
            var rate = Math.max(val(em.rate, 50), src.left / 20, 1), speed = val(em.speed, 2) / mPer, dir = val(em.dir, 90) * Math.PI / 180, spread = val(em.spread, 30) * Math.PI / 180;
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
    // ---------- one step ----------
    var G_M = 9.81;
    function step(dt) {
        stamp = stamp >= 250 ? 1 : stamp + 1;
        emit(dt);
        var gC = (A.physics ? A.physics.world().gravity : 9.81) / mPer, vmax = 4 / dt, rhoAir = 1.204;
        var dirL = stamp & 1;
        for (var y = H - 1; y >= 0; y--) {
            for (var xi = 0; xi < W; xi++) {
                var x = dirL ? xi : W - 1 - xi, i = x + y * W, t = ty[i];
                if (t < 2 || st[i] === stamp) continue;
                var P = SPA[t], ph = P.ph;
                if (ph === 0) continue;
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
                        if ((A.settings.pEdges || 'open') === 'open') { ty[cur] = 0; own[cur] = 0; moved = true; cur = -1; } break;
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
        thermo(dt);
        air(dt);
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
        st[j] = stamp;
    }
    // ---------- heat, phase changes, burning, reactions ----------
    function thermo(dt) {
        var amb = A.settings.pAmb || T0, KS = 1.0;
        for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
            var i = x + y * W, Ti = T[i], dR = x + 1 < W ? T[i + 1] - Ti : 0, dD = y + 1 < H ? T[i + W] - Ti : 0;
            if (ty[i] === 0) { if (Ti - amb > 0.05 || amb - Ti > 0.05) T[i] += (amb - Ti) * 0.006; } // air loses heat to the room
            else if (ty[i] === 1) T[i] += (amb - Ti) * 0.002;
            if (dR < 0.02 && dR > -0.02 && dD < 0.02 && dD > -0.02) continue;
            var a = SPA[ty[i]], ki = a.k, ci = a.cap;
            if (dR !== 0) { var j = i + 1, b = SPA[ty[j]], F = Math.min(ki, b.k) * KS * dR * Math.min(ci, b.cap); T[i] += F / ci; T[j] -= F / b.cap; }
            if (dD !== 0) { var j2 = i + W, b2 = SPA[ty[j2]], F2 = Math.min(ki, b2.k) * KS * (T[j2] - T[i]) * Math.min(ci, b2.cap); T[i] += F2 / ci; T[j2] -= F2 / b2.cap; }
        }
        for (var i2 = 0; i2 < N; i2++) {
            var t = ty[i2]; if (t < 2) continue;
            var s = SPA[t].s, Ti = T[i2];
            if (s.ph === 4) { if (Ti < (s.T || 1300) * 0.7) T[i2] = Ti = (s.T || 1300) * 0.7; }
            if (s.melt && Ti >= s.melt && Math.random() < (Ti - s.melt) / (s.latent || 50) + 0.02) { change(i2, s.meltTo); T[i2] = s.melt + 0.5; continue; }
            if (s.freeze && Ti <= s.freeze && Math.random() < (s.freeze - Ti) / (s.latent || 50) + 0.002) { change(i2, s.freezeTo); T[i2] = s.freeze - 0.5; continue; }
            if (s.boil && Ti >= s.boil && Math.random() < (Ti - s.boil) / (s.latentB || 100) + 0.01) {
                if (s.leaves && Math.random() < 0.5) { change(i2, s.leaves); T[i2] = s.boil; continue; }
                change(i2, s.boilTo); T[i2] = s.boil + 2; if (s.expand) addP(i2, s.expand); continue;
            }
            if (s.cond && Ti <= s.cond && Math.random() < 0.03) { change(i2, s.condTo); T[i2] = s.cond - 1; continue; }
            if (s.decomp && Ti >= s.decomp && Math.random() < 0.05) { change(i2, Math.random() < 0.5 ? 'water' : 'oxygen'); T[i2] += 100; addP(i2, 0.3); continue; }
            if (s.det && (Ti >= s.det || (s.detP && pressureAt(i2) > s.detP) || touches(i2, 4))) { explode(i2, s.power); continue; }
            if (s.ign && Ti >= s.ign) burn(i2, s);
            // neighbour reaction
            var x0 = i2 % W, y0 = (i2 / W) | 0, rnd = (Math.random() * 4) | 0, j3 = rnd === 0 ? (x0 + 1 < W ? i2 + 1 : -1) : rnd === 1 ? (x0 > 0 ? i2 - 1 : -1) : rnd === 2 ? (y0 + 1 < H ? i2 + W : -1) : (y0 > 0 ? i2 - W : -1);
            if (j3 >= 0) { var fn = RX[t * 256 + ty[j3]]; if (fn) fn(i2, j3); }
        }
    }
    function change(i, key) { var si = spIndex(key); ty[i] = si; var s = S[key]; if (s.life) life[i] = s.life[0] + Math.random() * (s.life[1] - s.life[0]); else life[i] = 0; if (key !== 'water' && key !== 'ice') own[i] = own[i]; }
    function touches(i, ph) { var x = i % W, y = (i / W) | 0; var nb = [x + 1 < W ? i + 1 : -1, x > 0 ? i - 1 : -1, y + 1 < H ? i + W : -1, y > 0 ? i - W : -1]; for (var k = 0; k < 4; k++) if (nb[k] >= 0 && SPA[ty[nb[k]]].ph === ph) return true; return false; }
    function pressureAt(i) { var x = i % W, y = (i / W) | 0; return AP[((x / AF) | 0) + ((y / AF) | 0) * Aw]; }
    function burn(i, s) { // needs oxygen: air or O₂ next to the fuel
        var x = i % W, y = (i / W) | 0, cands = [];
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var xx = x + d[0], yy = y + d[1]; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { var j = xx + yy * W; if (ty[j] === 0 || KEYS[ty[j]] === 'oxygen') cands.push(j); } });
        if (!cands.length && s.fuel < 1) return;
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
        for (var y2 = 0; y2 < Ah; y2++) for (var x2 = 0; x2 < Aw; x2++) {
            var b = x2 + y2 * Aw; if (AWall[b]) { AP[b] *= 0.9; continue; }
            var ul = x2 > 0 ? AU[b - 1] : AU[b], ur = x2 + 1 < Aw ? AU[b + 1] : AU[b], vu = y2 > 0 ? AV[b - Aw] : AV[b], vd = y2 + 1 < Ah ? AV[b + Aw] : AV[b];
            AP[b] -= ((ur - ul) + (vd - vu)) * KD * dt * 0.5;
            var edge = x2 === 0 || y2 === 0 || x2 === Aw - 1 || y2 === Ah - 1;
            AP[b] *= edge && (A.settings.pEdges || 'open') === 'open' ? 0.8 : 0.996; // pressure escapes to the atmosphere
        }
        if (frameN % 2 === 0) for (var k = Aw + 1; k < n - Aw - 1; k++) if (!AWall[k]) AP[k] = AP[k] * 0.8 + (AP[k - 1] + AP[k + 1] + AP[k - Aw] + AP[k + Aw]) * 0.05;
    }

    // ---------- brushes while the sim runs (pour / heat / cool / erase) ----------
    function applyBrush(dt) {
        if (!brush || brushMode === 'off') return;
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

    // ---------- drawing ----------
    function bb(Tk) { // incandescence colour (black body, approximate)
        var t = clamp((Tk - 700) / 2300, 0, 1.4);
        return [255 * clamp(t * 2.4, 0, 1), 255 * clamp((t - 0.2) * 1.5, 0, 1), 255 * clamp((t - 0.55) * 1.6, 0, 1)];
    }
    PS.draw = function (c) {
        if (!PS.active || !img) return;
        var d = img.data, pd = null; hot = false;
        var ctxE = offE.getContext('2d'), ie = ctxE.createImageData(W, H), de = ie.data;
        for (var i = 0; i < N; i++) {
            var t = ty[i], o = i * 4, Tk = T[i];
            if (t < 2) {
                d[o + 3] = 0;
                if (view.heat && t === 0 && Math.abs(Tk - (A.settings.pAmb || T0)) > 4) { var hc = heatCol(Tk); d[o] = hc[0]; d[o + 1] = hc[1]; d[o + 2] = hc[2]; d[o + 3] = 90; }
            } else {
                var P = SPA[t], col = P.col, m = own[i] ? MODS[own[i] - 1] : null, r0 = col[0], g0 = col[1], b0 = col[2];
                if (m && m.c0) {
                    var a0 = hex(m.c0), a1 = hex(m.c1 || m.c0), f = m.life ? clamp(1 - life[i] / Math.max(0.05, m.life), 0, 1) : 0;
                    r0 = a0[0] + (a1[0] - a0[0]) * f; g0 = a0[1] + (a1[1] - a0[1]) * f; b0 = a0[2] + (a1[2] - a0[2]) * f;
                } else if (own[i] && srcCol[own[i]]) { var sc = srcCol[own[i]]; r0 = sc[0]; g0 = sc[1]; b0 = sc[2]; }
                if (P.ph === 4) { var f2 = P.s.life ? clamp(life[i] / P.s.life[1], 0, 1) : 1, fc = bb(Tk); r0 = r0 * 0.4 + fc[0] * 0.6; g0 = g0 * 0.4 + fc[1] * 0.6; b0 = b0 * 0.4 + fc[2] * 0.6; }
                else if (Tk > 900) { var h2 = bb(Tk), w = clamp((Tk - 900) / 900, 0, 0.85); r0 += (h2[0] - r0) * w; g0 += (h2[1] - g0) * w; b0 += (h2[2] - b0) * w; }
                var jitter = 0.9 + (sh[i] / 255) * 0.2;
                d[o] = clamp(r0 * jitter, 0, 255); d[o + 1] = clamp(g0 * jitter, 0, 255); d[o + 2] = clamp(b0 * jitter, 0, 255);
                d[o + 3] = P.ph === 4 ? 255 * clamp(life[i] / 0.4 + 0.3, 0.3, 1) : P.alpha * 255;
                if (view.heat) { var hc2 = heatCol(Tk); d[o] = hc2[0]; d[o + 1] = hc2[1]; d[o + 2] = hc2[2]; d[o + 3] = 255; }
            }
            // emission: glow of hot things, frost glow of cold things
            if (view.emission && t !== 1) {
                if (Tk > 650) { hot = true; var e2 = bb(Tk + 300), k2 = clamp((Tk - 650) / 900, 0, 1); de[o] = e2[0]; de[o + 1] = e2[1]; de[o + 2] = e2[2]; de[o + 3] = 255 * k2; }
                else if (Tk < 258 && t > 1) { hot = true; var k3 = clamp((258 - Tk) / 60, 0, 1); de[o] = 175; de[o + 1] = 225; de[o + 2] = 255; de[o + 3] = 200 * k3; }
            }
        }
        off.getContext('2d').putImageData(img, 0, 0);
        if (view.emission) ctxE.putImageData(ie, 0, 0);
        var tl = A.w2s({ x: B.x1, y: B.y2 }), wpx = W * cs * A.doc.view.scale, hpx = H * cs * A.doc.view.scale;
        c.save();
        // pressure (gases, steam, explosions): red = higher, blue = lower than the room
        if (view.pressure) {
            var pc = offP.getContext('2d'), ip = pc.createImageData(Aw, Ah), dp = ip.data, any = false;
            for (var a = 0; a < Aw * Ah; a++) { var p = AP[a]; if (Math.abs(p) < 0.03) continue; any = true; var oo = a * 4; if (p > 0) { dp[oo] = 255; dp[oo + 1] = 120 + clamp(60 - p * 20, 0, 60); dp[oo + 2] = 40; } else { dp[oo] = 60; dp[oo + 1] = 140; dp[oo + 2] = 255; } dp[oo + 3] = 255 * clamp(Math.abs(p) * 0.35, 0, 0.55); }
            if (any) { pc.putImageData(ip, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(offP, tl.x, tl.y, Aw * AF * cs * A.doc.view.scale, Ah * AF * cs * A.doc.view.scale); }
        }
        c.imageSmoothingEnabled = false;
        c.drawImage(off, tl.x, tl.y, wpx, hpx);
        if (view.emission && hot) {
            // blur on small grid-sized canvases, then scale up smoothly (fast on tablets)
            if (!offB1) { offB1 = document.createElement('canvas'); offB2 = document.createElement('canvas'); }
            if (offB1.width !== W) { offB1.width = W; offB1.height = H; offB2.width = Math.ceil(W / 3); offB2.height = Math.ceil(H / 3); }
            var b1 = offB1.getContext('2d'), b2 = offB2.getContext('2d');
            b1.clearRect(0, 0, W, H); b1.filter = 'blur(1.5px)'; b1.drawImage(offE, 0, 0); b1.filter = 'none';
            b2.clearRect(0, 0, offB2.width, offB2.height); b2.filter = 'blur(2px)'; b2.drawImage(offE, 0, 0, offB2.width, offB2.height); b2.filter = 'none';
            c.globalCompositeOperation = 'lighter'; c.imageSmoothingEnabled = true;
            c.globalAlpha = 0.9; c.drawImage(offB1, tl.x, tl.y, wpx, hpx);
            c.globalAlpha = 0.75; c.drawImage(offB2, tl.x, tl.y, wpx, hpx);
        }
        c.restore();
    };
    var srcCol = {}, offB1 = null, offB2 = null, hot = false;
    function heatCol(Tk) { var t = clamp((Tk - 200) / 1400, 0, 1); var stops = [[40, 60, 220], [40, 200, 230], [80, 220, 80], [250, 220, 40], [250, 90, 30], [255, 255, 255]]; var f = t * (stops.length - 1), k = Math.min(stops.length - 2, f | 0), u = f - k; return [stops[k][0] + (stops[k + 1][0] - stops[k][0]) * u, stops[k][1] + (stops[k + 1][1] - stops[k][1]) * u, stops[k][2] + (stops[k + 1][2] - stops[k][2]) * u]; }

    // ---------- run ----------
    function frame(now) {
        if (!PS.active) return;
        var dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (!PS.paused) {
            acc += dt; var h = 1 / 60, n = 0;
            while (acc >= h && n < 2) { applyBrush(h); step(h); PS.time += h; acc -= h; n++; frameN++; }
            if (n === 2) acc = 0;
        }
        updateBar(); A.redraw();
        raf = requestAnimationFrame(frame);
    }
    PS.start = function () {
        if (PS.active) { if (PS.paused) { PS.paused = false; last = performance.now(); updateBar(); } return; }
        if (!A.doc.ents.some(PS.isEmitter)) { A.toast('Drag a particle from the Particles panel into the drawing first', 'warn'); A.ui.setSide('particles'); return; }
        if (A.req || A.cmd) A.cancel();
        build();
        srcCol = {}; srcs.forEach(function (s) { if (s.col) srcCol[s.own] = s.col; });
        PS.active = true; PS.paused = false; PS.time = 0; acc = 0; last = performance.now();
        document.body.classList.add('Particles_On');
        makeBar(); updateBar(); A.emit('psim');
        A.log('Particle simulation: ' + W + ' × ' + H + ' cells of ' + fmtLen(mPer) + ' · ' + srcs.length + ' emitter' + (srcs.length === 1 ? '' : 's'));
        raf = requestAnimationFrame(frame);
    };
    PS.pause = function () { if (!PS.active) return; PS.paused = !PS.paused; last = performance.now(); updateBar(); A.emit('psim'); };
    PS.stop = function () {
        if (!PS.active) return;
        PS.active = false; PS.paused = false; cancelAnimationFrame(raf); brushMode = 'off'; brush = null;
        ty = own = T = vx = vy = life = sh = st = null; img = null; PS.filled = {};
        document.body.classList.remove('Particles_On');
        updateBar(); A.emit('psim'); A.redraw();
    };
    PS.count = function () { if (!ty) return 0; var n = 0; for (var i = 0; i < N; i++) if (ty[i] > 1) n++; return n; };
    PS.probe = function (wx, wy) { // what is at a drawing point (for the readout and tests)
        if (!PS.active) return null; var c = cellOf({ x: wx, y: wy }); if (c.x < 0 || c.y < 0 || c.x >= W || c.y >= H) return null;
        var i = c.x + c.y * W; return { name: ty[i] === 0 ? 'Air' : SPA[ty[i]].s.name, key: KEYS[ty[i]], T: T[i], p: pressureAt(i) };
    };
    PS.census = function () { var o = {}; if (!ty) return o; for (var i = 0; i < N; i++) if (ty[i] > 1) { var k = KEYS[ty[i]]; o[k] = (o[k] || 0) + 1; } return o; };
    PS.grid = function () { return { W: W, H: H, cs: cs, m: mPer, B: B }; };
    PS._step = function (dt) { step(dt); };
    PS._dbg = function () { return { ty: ty, T: T, vx: vx, vy: vy, cellOf: cellOf, SPA: SPA, KEYS: KEYS }; };
    PS.maxT = function () { var m = 0; if (!T) return 0; for (var i = 0; i < N; i++) if (ty[i] > 1 && T[i] > m) m = T[i]; return m; };
    PS.maxP = function () { var m = 0; if (!AP) return 0; for (var i = 0; i < AP.length; i++) m = Math.max(m, Math.abs(AP[i])); return m; };
    PS.setBrush = function (mode) { brushMode = mode; updateBar(); };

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
            h('span', { class: 'P_Read' })
        ]);
        document.querySelector('#viewport').appendChild(bar);
    }
    function updateBar() {
        if (!bar) return;
        bar.hidden = !PS.active;
        bar.classList.toggle('Paused', PS.paused);
        bar.classList.toggle('Below', !!(A.physics && A.physics.active));
        bar.querySelector('.P_Time').textContent = (PS.paused ? 'Paused  ' : '') + PS.time.toFixed(1) + ' s';
        if (frameN % 15 === 0) bar.querySelector('.P_Count').textContent = PS.count().toLocaleString() + ' particles';
        bar.querySelectorAll('.P_Tool').forEach(function (b) { b.classList.toggle('On', b.dataset.m === brushMode); });
        var rd = bar.querySelector('.P_Read');
        if (cursor) { var pr = PS.probe(cursor.x, cursor.y); rd.textContent = pr ? pr.name + ' · ' + PS.fmtT(pr.T) + ' · ' + (pr.p * 101.3 >= 0 ? '+' : '') + (pr.p * 101.3).toFixed(1) + ' kPa' : ''; }
        document.body.classList.toggle('P_Brush', PS.active && brushMode !== 'off');
    }
    // pointer: readout everywhere, brushes when a tool is on
    function evWorld(e) { var cv = A.canvas, r = cv.getBoundingClientRect(), z = r.width / cv.clientWidth || 1; return A.s2w((e.clientX - r.left) / z, (e.clientY - r.top) / z); }
    function hookCanvas() {
        var cv = A.canvas; if (!cv || cv._psHooked) return; cv._psHooked = true;
        cv.addEventListener('pointermove', function (e) { if (!PS.active) return; cursor = evWorld(e); if (brush) brush = cursor; if (brushMode !== 'off') { e.stopImmediatePropagation(); } }, true);
        cv.addEventListener('pointerdown', function (e) { if (!PS.active || brushMode === 'off' || e.button === 1 || e.button === 2) return; brush = evWorld(e); try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ok */ } e.stopImmediatePropagation(); e.preventDefault(); }, true);
        var end = function (e) { if (brush) { brush = null; e.stopImmediatePropagation(); } };
        cv.addEventListener('pointerup', end, true); cv.addEventListener('pointercancel', end, true);
    }
    setTimeout(hookCanvas, 0); A.on('ready', hookCanvas);
    // rebuild walls when the drawing changes during the sim; follow moving bodies of the rigid-body sim
    A.on('change', function () { if (PS.active && ty) rasterWalls(); });
    A.on('sim', function () { if (PS.active) updateBar(); });
    A.on('psim', function () { document.querySelectorAll('[data-cmd=PARTSIM]').forEach(function (b) { b.classList.toggle('On', PS.active && !PS.paused); }); });

    A.define('PARTSIM', ['PARTICLES SIM', 'PSIM'], function () { if (PS.active) PS.pause(); else PS.start(); }, { instant: true, label: 'Start particle simulation' });
    A.define('PARTSTOP', ['PSTOP'], function () { PS.stop(); }, { instant: true, label: 'Stop particle simulation' });
    A.on('doc', function () { if (PS.active) PS.stop(); });
})();
