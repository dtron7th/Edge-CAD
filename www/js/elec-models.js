/* Xuan CAD electricity, part 2: the models. Each is drawn in millimetres at its real size, middle at 0,0, y up.
   The few that are drawn bigger or smaller than they are have `real`: the size (times the drawing below) that is true to life.
   art items: ['t', x, y, height, words, color] words that read upward, ['r', x, y, w, h, fill], ['c', x, y, radius, fill], ['p', [x, y, ...], fill] closed shapes, ['l', [x, y, ...], color] open lines.
   An item with a 5th/6th/… extra 'spin' turns with the shaft. a is the + terminal, b the other one. */
(function (A) {
    'use strict';
    var M = A.elecModels = {}, STEEL = '#59636f', DARK = '#23282f', CU = '#c87b3e', LEAD = '#c3cad3', RED = '#e5484d', BLUE = '#3b82f6';
    var plus = function (x, y, r) { return [['l', [x - r, y, x + r, y], RED], ['l', [x, y - r, x, y + r], RED]]; };
    var minus = function (x, y, r) { return [['l', [x - r, y, x + r, y], BLUE]]; };
    var ring = function (n, r, f) { var o = []; for (var i = 0; i < n; i++) o = o.concat(f(Math.PI * 2 * i / n, r)); return o; };
    var box = function (a, r1, r2, half) { // a block on a ring, turned to angle a
        var c = Math.cos(a), s = Math.sin(a), o = []; [[r1, -half], [r2, -half], [r2, half], [r1, half]].forEach(function (q) { o.push(q[0] * c - q[1] * s, q[0] * s + q[1] * c); }); return o;
    };
    var F = function (key, label, unit, min, tip, more) { return Object.assign({ key: key, label: label, unit: unit || '', min: min, tip: tip }, more || {}); };
    var GEAR = F('gear', 'Gear ratio', '', 0.001, 'Turns of this shaft for one turn of the object it sits on');

    // non-rechargeable ones only give power. Charging one makes it leak
    var TYPE = F('type', 'Type', '', null, 'A non-rechargeable battery leaks when it is charged', { opts: [['single', 'Non-rechargeable'], ['recharge', 'Rechargeable']], also: function (e, v) { var c = M[e.kind].cell; return c ? c[v] : {}; } });
    M.generator = { name: 'Generator', group: 'Make power', w: 900, h: 740, a: [-60, 390], b: [60, 390], shaft: true,
        note: 'Turns motion into electricity. Put its middle on a turning object to drive it with that, or let its own engine turn it.',
        params: { turns: 100, field: 0.5, coil: 0.009, ohms: 0.5, henrys: 0.001, output: 'ac', rpm: 3600, engine: 5000, gear: 1 },
        fields: [F('output', 'Output', '', null, '', { opts: [['ac', 'AC (alternating)'], ['dc', 'DC (commutator)']] }), F('turns', 'Coil turns', '', 1), F('field', 'Magnetic field', 'T', 0), F('coil', 'Coil area', 'm\u00b2', 0), F('ohms', 'Coil resistance', '\u03a9', 0.0001), F('rpm', 'Engine speed', 'rpm', 1), F('engine', 'Engine power', 'W', 1), GEAR],
        art: [['p', [-380, -350, 380, -350, 300, -230, -300, -230], DARK], ['r', -120, 270, 240, 90, STEEL], ['c', 0, 0, 300, '#3f6ea5'], ['c', 0, 0, 245, DARK]]
            .concat(ring(6, 0, function (t) { return [['p', box(t, 185, 240, 48), CU]]; }), [['c', 0, 0, 165, '#8f98a6', 'spin'], ['p', [-60, 0, 60, 0, 60, 150, -60, 150], RED, 'spin'], ['p', [-60, -150, 60, -150, 60, 0, -60, 0], BLUE, 'spin'], ['c', 0, 0, 34, LEAD, 'spin'], ['l', [-60, 360, -60, 390], LEAD], ['l', [60, 360, 60, 390], LEAD]], plus(-60, 315, 20), minus(60, 315, 20)) };
    M.battery = { name: 'Battery', group: 'Make power', w: 260, h: 200, a: [-77, 100], b: [77, 100],
        note: 'Steady DC. Its voltage drops a little under load, and it runs down as it is used.',
        params: { type: 'recharge', volts: 12, ohms: 0.01, ah: 60, soc: 80 },
        fields: [TYPE, F('volts', 'Voltage', 'V', 0), F('ohms', 'Inner resistance', '\u03a9', 0.0001), F('ah', 'Capacity', 'Ah', 0.001), F('soc', 'Charge at start', '%', 0)],
        art: [['r', -130, -100, 260, 160, '#2b3340'], ['r', -130, 60, 260, 16, '#475263'], ['r', -95, 76, 36, 24, RED], ['r', 59, 76, 36, 24, '#6a7686'], ['r', -100, -70, 200, 90, '#e0a030'], ['p', [8, 12, -34, -32, -4, -32, -12, -62, 34, -16, 4, -16], '#2b3340']].concat(plus(-77, 42, 9), minus(77, 42, 9)) };
    // household batteries, real size in mm. single: alkaline, recharge: NiMH (typical volts, amp hours and inner resistance of a fresh one)
    var CELLS = [['a23', 'A23', 10.3, 28.5, 5.5, [12, 0.055, 10], [9.6, 0.03, 8], 'Small but 12 volts: 8 tiny cells in a stack. Used in garage and car remotes.'], ['n', 'N', 12, 30.2, 5, [1.5, 1, 0.3], [1.2, 0.5, 0.1], 'Short and thin, for small gadgets such as doorbells and laser pointers.'],
        ['aaaa', 'AAAA', 8.3, 42.5, 3.8, [1.5, 0.6, 0.5], [1.2, 0.4, 0.12], 'The thinnest one, for tablet pens and small lights.'], ['aaa', 'AAA', 10.5, 44.5, 3.8, [1.5, 1.2, 0.25], [1.2, 0.8, 0.05], 'Triple A, for remotes and small devices.'],
        ['aa', 'AA', 14.5, 50.5, 5.5, [1.5, 2.8, 0.15], [1.2, 2, 0.03], 'Double A, the most common battery of all.'], ['c', 'C', 26.2, 50, 7.5, [1.5, 8, 0.12], [1.2, 5, 0.015], 'For flashlights, toys and radios.'],
        ['9v', '9V', 26.5, 48.5, 0, [9, 0.55, 1.7], [8.4, 0.25, 1], 'Six small cells in a box, for smoke alarms and guitar pedals. Both terminals are on top.'], ['d', 'D', 34.2, 61.5, 9.5, [1.5, 17, 0.1], [1.2, 10, 0.01], 'The biggest household size, for large flashlights and radios.']];
    CELLS.forEach(function (c) {
        var name = c[1], w = c[2], h = c[3], nub = Math.max(1, h * 0.03), top = h / 2 - nub, low = -h / 2, cut = low + (top - low) * 0.62, x = w / 2, b = w * 0.06, m = Math.min(w * 0.13, 3), nine = c[0] === '9v', set = function (v) { return { volts: v[0], ah: v[1], ohms: v[2] }; };
        var art = nine ? [['r', -10.6, top, 8.5, nub + 0.7, LEAD], ['r', 3.6, top, 5.5, nub + 0.7, '#e3e8ee']] : [['r', -c[4] / 2, top, c[4], nub, LEAD]];
        art = art.concat([['p', [-x, low + b, -x + b, low, x - b, low, x, low + b, x, cut, -x, cut], '#20242a'], ['p', [-x, cut, x, cut, x, top - b, x - b, top, -x + b, top, -x, top - b], 'cell'], ['r', -x, low + h * 0.155, w, h * 0.018, 'cell'],
            ['l', [x * 0.62, low + h * 0.2, x * 0.62, top - h * 0.05], 'rgba(255,255,255,0.28)'], ['t', 0, (cut + low + h * 0.17) / 2, Math.min(w * 0.42, 9), name, '#aeb6c0']]);
        var y = top - Math.max(m * 2.2, h * 0.09); art = art.concat(nine ? [['l', [6.35 - m, y, 6.35 + m, y], '#14181d'], ['l', [6.35, y - m, 6.35, y + m], '#14181d'], ['l', [-6.35 - m, y, -6.35 + m, y], '#14181d']] : [['l', [-m, y, m, y], '#14181d'], ['l', [0, y - m, 0, y + m], '#14181d'], ['l', [-m, low + h * 0.08, m, low + h * 0.08], '#8fdfe4']]);
        M['bat' + c[0]] = { name: name + ' battery', group: 'Batteries', w: w, h: h, a: nine ? [6.35, h / 2] : [0, h / 2], b: nine ? [-6.35, h / 2] : [0, low], cell: { single: set(c[5]), recharge: set(c[6]), size: name, dim: nine ? '26.5 \u00d7 48.5 \u00d7 17.5 mm' : w + ' \u00d7 ' + h + ' mm' },
            note: c[7] + (nine ? '' : ' Put them end to end, + against \u2212, to add up their volts.'), params: Object.assign({ type: 'single', soc: 100 }, set(c[5])), fields: M.battery.fields, art: art };
    });
    M.solar = { name: 'Solar panel', group: 'Make power', w: 1700, h: 1060, a: [-70, -530], b: [70, -530],
        note: 'Makes DC from sunlight. A bigger panel makes more current.',
        params: { eff: 0.2, vmp: 34, tilt: 0, area: 0 },
        fields: [F('area', 'Panel area', 'm\u00b2', 0, '0 uses the size it is drawn at'), F('eff', 'Efficiency', '0\u20131', 0), F('vmp', 'Working voltage', 'V', 0.1), F('tilt', 'Angle off the sun', '\u00b0', 0, '0 faces the sun, 90 is edge on')],
        art: [['r', -850, -470, 1700, 1000, LEAD], ['r', -815, -435, 1630, 930, '#1d3f78']].concat([1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (i) { return ['l', [-815 + 163 * i, -435, -815 + 163 * i, 495], '#7fa6dd']; }), [1, 2, 3, 4, 5].map(function (i) { return ['l', [-815, -435 + 155 * i, 815, -435 + 155 * i], '#7fa6dd']; }), [['r', -120, -510, 240, 40, DARK], ['l', [-70, -510, -70, -530], RED], ['l', [70, -510, 70, -530], BLUE]]) };
    M.piezo = { name: 'Piezo disc', group: 'Make power', w: 60, h: 72, a: [-9, -42], b: [9, -42], shaft: false,
        note: 'Makes a short pulse each time it is pressed. Here it is pressed again and again.',
        params: { d33: 600, force: 1000, rate: 1, farads: 5e-8 },
        fields: [F('force', 'Force', 'N', 0), F('rate', 'Presses per second', '', 0), F('d33', 'Charge per force', 'pC/N', 0), F('farads', 'Capacitance', 'F', 1e-12)],
        art: [['l', [-9, -20, -9, -42], RED], ['l', [9, -26, 9, -42], BLUE], ['c', 0, 0, 30, '#d9b24a'], ['c', 0, 0, 21, '#eceff3'], ['c', -9, -14, 2.5, LEAD]] };

    M.bulb = { name: 'Light bulb', group: 'Use power', w: 60, h: 106, a: [-10, -53], b: [10, -53],
        note: 'Glows as its tungsten wire heats up. Too many volts burn it out.',
        params: { volts: 12, watts: 21 }, fields: [F('volts', 'Rated voltage', 'V', 0.01), F('watts', 'Rated power', 'W', 0.001)],
        art: [['p', [-14, -4, -24, 6, -30, 22, -27, 38, -16, 50, 0, 53, 16, 50, 27, 38, 30, 22, 24, 6, 14, -4], '#f2ecd6'], ['l', [-7, -4, -9, 20, -4, 26, 0, 19, 4, 26, 9, 20, 7, -4], '#8a6d3b'], ['r', -14, -14, 28, 10, LEAD], ['r', -14, -25, 28, 10, LEAD], ['r', -12, -36, 24, 10, LEAD], ['p', [-10, -36, 10, -36, 6, -42, -6, -42], DARK], ['l', [-10, -36, -10, -53], RED], ['l', [10, -36, 10, -53], BLUE]] };
    M.led = { name: 'LED', group: 'Use power', w: 10, h: 28, a: [-2.5, -14], b: [2.5, -14],
        note: 'Light from a small current, one way only. It needs a resistor in line or it burns out.',
        params: { vf: 2, amps: 0.02, color: '#ff4d4d' }, fields: [F('vf', 'Voltage', 'V', 0.1), F('amps', 'Rated current', 'A', 1e-6), F('color', 'Color', '', null, '', { opts: [['#ff4d4d', 'Red'], ['#4dff88', 'Green'], ['#4da3ff', 'Blue'], ['#ffd24d', 'Yellow'], ['#ffffff', 'White']] })],
        art: [['l', [-2.5, 1, -2.5, -14], RED], ['l', [2.5, 1, 2.5, -14], BLUE], ['p', [-4.5, 1, -4.5, 9, -4, 11, -2.5, 13, 0, 14, 2.5, 13, 4, 11, 4.5, 9, 4.5, 1], 'led'], ['r', -5, -1, 10, 2, 'led'], ['p', [-2.5, 2, -2.5, 7, 1, 8, 1, 6, -1, 5, -1, 2], '#5b6470']] };
    M.motor = { name: 'Electric motor', group: 'Use power', w: 260, h: 250, a: [-28, 135], b: [28, 135], shaft: true,
        note: 'DC motor. Put its middle on an object that can turn (a wheel on a hinge) and it turns that.',
        params: { ohms: 0.4, henrys: 0.0005, kt: 0.07, inertia: 0.0005, load: 0.1, watts: 150, gear: 1 },
        fields: [F('kt', 'Torque per amp', 'N\u00b7m/A', 0.000001), F('ohms', 'Coil resistance', '\u03a9', 0.0001), F('load', 'Load on the shaft', 'N\u00b7m', 0), F('watts', 'Most heat it can take', 'W', 0.001), GEAR],
        art: [['p', [-110, -115, 110, -115, 85, -75, -85, -75], DARK], ['r', -50, 90, 100, 32, STEEL], ['c', 0, 0, 105, '#3c8a63'], ['c', 0, 0, 84, DARK], ['p', box(0, 62, 82, 34), RED], ['p', box(Math.PI, 62, 82, 34), BLUE], ['c', 0, 0, 54, '#8f98a6', 'spin']]
            .concat(ring(3, 0, function (t) { return [['p', box(t + 0.5, 16, 50, 15), CU, 'spin']]; }), [['c', 0, 0, 13, LEAD, 'spin'], ['l', [-28, 122, -28, 135], RED], ['l', [28, 122, 28, 135], BLUE]]) };
    M.resistor = { name: 'Resistor', group: 'Use power', w: 60, h: 16, a: [-30, 0], b: [30, 0],
        note: 'Holds the current back and gets warm. Past its rated power it burns out.',
        params: { ohms: 100, watts: 5 }, fields: [F('ohms', 'Resistance', '\u03a9', 0.00001), F('watts', 'Rated power', 'W', 0.0001)],
        art: [['l', [-30, 0, -17, 0], LEAD], ['l', [17, 0, 30, 0], LEAD], ['p', [-17, -5, -14, -8, -9, -8, -7, -6, 7, -6, 9, -8, 14, -8, 17, -5, 17, 5, 14, 8, 9, 8, 7, 6, -7, 6, -9, 8, -14, 8, -17, 5], '#d9c39a'], ['r', -13, -8, 3, 16, '#7a4a26'], ['r', -5, -6, 3, 12, '#b03a2e'], ['r', 1, -6, 3, 12, '#7a4a26'], ['r', 10, -8, 3, 16, '#d4a72c']] };

    M['switch'] = { name: 'Switch', group: 'Control and protect', w: 110, h: 50, a: [-55, 0], b: [55, 0],
        note: 'Tap it while the simulation runs to turn it on or off.',
        params: { closed: true }, fields: [F('closed', 'At start', '', null, '', { opts: [['1', 'On (closed)'], ['0', 'Off (open)']], bool: true })],
        art: [['r', -45, -18, 90, 14, '#4a5462'], ['l', [-55, 0, -30, 0], LEAD], ['l', [30, 0, 55, 0], LEAD], ['r', -34, -6, 10, 12, LEAD], ['r', 24, -6, 10, 12, LEAD], ['p', [-31, -2, 33, -2, 33, 3, -31, 3], CU, 'lever'], ['c', 38, 0.5, 6, RED, 'lever'], ['c', -29, 0, 4, STEEL]] };
    M.fuse = { name: 'Fuse', group: 'Control and protect', w: 64, h: 16, a: [-32, 0], b: [32, 0],
        note: 'Melts and cuts the circuit when the current is too high.',
        params: { amps: 10, ohms: 0.005 }, fields: [F('amps', 'Rated current', 'A', 0.00001), F('ohms', 'Resistance', '\u03a9', 0.00001)],
        art: [['l', [-32, 0, -24, 0], LEAD], ['l', [24, 0, 32, 0], LEAD], ['r', -16, -7, 32, 14, '#c9dcec'], ['l', [-16, 0, -5, 2, 5, -2, 16, 0], STEEL, 'melt'], ['r', -24, -8, 9, 16, LEAD], ['r', 15, -8, 9, 16, LEAD]] };
    M.capacitor = { name: 'Capacitor', group: 'Store', w: 26, h: 70, a: [-6, -35], b: [6, -35],
        note: 'Fills up with charge and gives it back, which smooths out bumps.',
        params: { farads: 0.001, vmax: 50, start: 0 }, fields: [F('farads', 'Capacitance', 'F', 1e-15), F('vmax', 'Most volts', 'V', 0.001), F('start', 'Volts at start', 'V', null)],
        art: [['l', [-6, -8, -6, -35], RED], ['l', [6, -8, 6, -35], BLUE], ['r', -13, -8, 26, 43, '#2d5fb0'], ['r', 5, -8, 6, 43, '#c9d6ea'], ['l', [-13, 31, 13, 31], '#8fb2e6'], ['l', [6.5, 14, 9.5, 14], '#2b3340']] };
    M.inductor = { name: 'Coil (inductor)', group: 'Store', w: 84, h: 28, a: [-42, 0], b: [42, 0],
        note: 'Holds energy in a magnetic field and keeps the current steady.',
        params: { henrys: 0.01, ohms: 0.1, watts: 20 }, fields: [F('henrys', 'Inductance', 'H', 1e-9), F('ohms', 'Coil resistance', '\u03a9', 0.00001), F('watts', 'Most heat it can take', 'W', 0.0001)],
        art: [['l', [-42, 0, -28, 0], LEAD], ['l', [28, 0, 42, 0], LEAD], ['r', -31, -6, 62, 12, '#4a515c']].concat([0, 1, 2, 3, 4, 5, 6].map(function (i) { var x = -26 + i * 7.4; return ['p', [x, -11, x + 1.5, -13, x + 4.5, -13, x + 6, -11, x + 6, 11, x + 4.5, 13, x + 1.5, 13, x, 11], CU]; })) };
    M.spark = { name: 'Spark gap', group: 'Control and protect', w: 90, h: 60, a: [-45, -30], b: [45, -30],
        note: 'A spark jumps across when the voltage is too high for the air between (3,000 volts per mm).',
        params: { gap: 1 }, fields: [F('gap', 'Gap', 'mm', 0.001)],
        art: [['r', -40, -28, 80, 6, '#4a5462'], ['l', [-45, -30, -30, -30, -30, 10], LEAD], ['l', [45, -30, 30, -30, 30, 10], LEAD], ['l', [-30, 10, -18, 10], LEAD], ['l', [30, 10, 18, 10], LEAD], ['c', -14, 10, 9, CU], ['c', 14, 10, 9, CU]] };

    // ---------- parts with more terminals: pins are [x, y, name], in the order the solver expects ----------
    var CASE = '#323a46', FACE = '#46505f', WHITE = '#e9edf2', lead = function (x1, y1, x2, y2, c) { return ['l', [x1, y1, x2, y2], c || LEAD]; };
    var wave = function (x, y, w, h, c) { var o = []; for (var i = 0; i <= 16; i++) o.push(x + w * i / 16, y + Math.sin(i / 16 * Math.PI * 2) * h); return ['l', o, c]; }, flat = function (x, y, w, c) { return [['l', [x, y + 3, x + w, y + 3], c], ['l', [x, y - 3, x + w * 0.28, y - 3], c], ['l', [x + w * 0.36, y - 3, x + w * 0.64, y - 3], c], ['l', [x + w * 0.72, y - 3, x + w, y - 3], c]]; };
    var fins = function (x, y, w, h, n) { var o = []; for (var i = 0; i < n; i++) o.push(['r', x + w * i / n, y, w / n * 0.55, h, '#7b8696']); return o; };
    M.bench = { name: 'Bench power supply', group: 'Make power', w: 240, h: 190, pins: [[-60, -95, '+'], [60, -95, '\u2212']], note: 'A lab supply for safe testing. Past its current limit it holds the current down instead of burning your parts.',
        params: { mode: 'dc', volts: 12, hz: 60, amps: 5 }, fields: [F('mode', 'Mode', '', null, '', { opts: [['dc', 'DC'], ['ac', 'AC']] }), F('volts', 'Voltage', 'V', 0, '0 to 480', { max: 480 }), F('hz', 'Frequency', 'Hz', 0.01, 'For AC', { max: 1000 }), F('amps', 'Current limit', 'A', 0.0001)],
        art: [['r', -120, -70, 240, 160, CASE], ['r', -104, 10, 130, 62, '#0f1a14'], ['l', [-68, 28, -68, 54], '#5dff9b', 'digits'], ['l', [-48, 54, -32, 54, -32, 41, -48, 41, -48, 28, -32, 28], '#5dff9b', 'digits'], ['c', 74, 44, 26, FACE], ['l', [74, 44, 88, 60], WHITE], ['c', 74, -18, 15, FACE], ['l', [74, -18, 66, -9], WHITE], ['c', -60, -42, 13, RED], ['c', 60, -42 - 8, 13, '#1b1f26'], lead(-60, -42, -60, -95, RED), lead(60, -50, 60, -95, BLUE)] };
    M.teg = { name: 'Heat generator (TEG)', group: 'Make power', w: 80, h: 56, pins: [[-20, -28, '+'], [20, -28, '\u2212']], note: 'Makes DC from heat: the hotter its top is than the air, the more volts. Put it against a heating element.',
        params: { alpha: 0.05, ohms: 2, hot: 20 }, fields: [F('alpha', 'Volts per degree', 'V/\u00b0C', 0), F('ohms', 'Inner resistance', '\u03a9', 0.0001), F('hot', 'Hot side when nothing touches it', '\u00b0C', -273)],
        art: [['r', -40, 14, 80, 10, '#e07a5f'], ['r', -40, -14, 80, 10, '#5b8fe0']].concat([0, 1, 2, 3, 4, 5].map(function (i) { return ['r', -36 + i * 12.6, -4, 9, 18, i % 2 ? '#c9d1da' : '#59636f']; }), [lead(-20, -14, -20, -28, RED), lead(20, -14, 20, -28, BLUE)]) };
    M.speaker = { name: 'Speaker', group: 'Use power', w: 100, h: 110, pins: [[-18, -55, '+'], [18, -55, '\u2212']], note: 'Turns AC into sound you can hear: the frequency is the note. DC only pushes the cone once.',
        params: { ohms: 8, watts: 10, sound: 'on' }, fields: [F('ohms', 'Impedance', '\u03a9', 0.01), F('watts', 'Rated power', 'W', 0.0001), F('sound', 'Sound', '', null, '', { opts: [['on', 'On'], ['off', 'Off']] })],
        art: [['r', -50, -42, 100, 97, CASE], ['c', 0, 7, 42, '#1b1f26'], ['c', 0, 7, 36, FACE], ['c', 0, 7, 24, '#2b323c'], ['c', 0, 7, 11, LEAD], lead(-18, -42, -18, -55, RED), lead(18, -42, 18, -55, BLUE)] };
    M.heater = { name: 'Heating element', group: 'Use power', w: 170, h: 70, pins: [[-60, -35, '+'], [60, -35, '\u2212']], note: 'Turns all its power into heat and glows when it is hot. Things that touch it get warm too.',
        params: { ohms: 28.8, watts: 500, max: 600 }, fields: [F('ohms', 'Resistance', '\u03a9', 0.0001), F('watts', 'Rated power', 'W', 0.001), F('max', 'Highest temperature', '\u00b0C', 50)],
        art: [['l', [-60, -35, -60, -8, -78, -8, -78, 26, -56, 26, -56, 2, -34, 2, -34, 26, -12, 26, -12, 2, 12, 2, 12, 26, 34, 26, 34, 2, 56, 2, 56, 26, 78, 26, 78, -8, 60, -8, 60, -35], 'coil'], ['r', -72, -22, 24, 9, WHITE], ['r', 48, -22, 24, 9, WHITE]] };

    M.transformer = { name: 'Transformer', group: 'Convert and regulate', real: 0.5, w: 200, h: 170, pins: [[-100, 40, 'P+'], [-100, -40, 'P\u2212'], [100, 40, 'S+'], [100, -40, 'S\u2212']], note: 'Changes AC volts up or down by its turns. DC does not get through, and too much power overheats it.',
        params: { np: 500, ns: 50, mu: 4000, va: 100 }, fields: [F('np', 'Primary turns', '', 1), F('ns', 'Secondary turns', '', 1), F('mu', 'Core permeability', '', 1), F('va', 'Most power', 'VA', 0.001)],
        art: [['r', -62, -80, 124, 160, '#7b8696'], ['r', -34, -52, 68, 104, '#1b1f26']].concat([0, 1, 2, 3, 4, 5, 6].map(function (i) { return ['r', -72, -48 + i * 14, 48, 11, CU]; }), [0, 1, 2, 3, 4].map(function (i) { return ['r', 24, -48 + i * 20, 48, 15, '#d9a441']; }), [lead(-72, 40, -100, 40, RED), lead(-72, -40, -100, -40, BLUE), lead(72, 40, 100, 40, RED), lead(72, -40, 100, -40, BLUE)]) };
    M.rectifier = { name: 'Bridge rectifier', group: 'Convert and regulate', real: 0.3, w: 120, h: 90, pins: [[-60, 24, '~1'], [-60, -24, '~2'], [60, 24, '+'], [60, -24, '\u2212']], note: 'Turns AC into DC with four diodes. Put a capacitor across + and \u2212 to smooth it.',
        params: { vf: 1.4, amps: 10 }, fields: [F('vf', 'Voltage it keeps', 'V', 0.02, 'For the two diodes the current goes through'), F('amps', 'Most current', 'A', 0.0001)],
        art: [['r', -44, -42, 88, 84, CASE], ['l', [-28, 0, 0, 28, 28, 0, 0, -28, -28, 0], LEAD], ['p', [-20, 8, -9, 11, -17, 19], WHITE], ['p', [9, 27, 7, 15, 18, 17], WHITE], ['p', [-19, -16, -9, -13, -12, -23], WHITE], ['p', [20, -8, 10, -10, 17, -19], WHITE], lead(-44, 24, -60, 24), lead(-44, -24, -60, -24), lead(44, 24, 60, 24, RED), lead(44, -24, 60, -24, BLUE)] };
    M.regulator = { name: 'Voltage regulator', group: 'Convert and regulate', real: 0.25, w: 80, h: 120, pins: [[-24, -60, 'IN'], [0, -60, 'GND'], [24, -60, 'OUT']], note: 'Holds its output at one voltage. What it takes off becomes heat, and it shuts itself off when it gets too hot.',
        params: { volts: 5, drop: 1.5, amps: 1.5, watts: 15 }, fields: [F('volts', 'Output voltage', 'V', 0.1), F('drop', 'Volts it needs on top', 'V', 0.01), F('amps', 'Most current', 'A', 0.0001), F('watts', 'Heat it can shed', 'W', 0.001)],
        art: [['r', -40, 20, 80, 38, LEAD], ['c', 0, 41, 9, '#1b1f26'], ['r', -40, -22, 80, 44, '#1b1f26'], ['l', [-22, 0, -10, 0], WHITE], ['l', [-10, -8, 10, -8, 10, 8, -10, 8, -10, -8], WHITE], ['l', [10, 0, 22, 0], WHITE], lead(-24, -22, -24, -60, RED), lead(0, -22, 0, -60), lead(24, -22, 24, -60, '#ffd24d')] };
    M.converter = { name: 'DC-DC converter', group: 'Convert and regulate', real: 0.5, w: 150, h: 100, pins: [[-75, 25, 'IN'], [0, -50, 'GND'], [75, 25, 'OUT']], note: 'Steps DC up or down and wastes very little, unlike a regulator.',
        params: { volts: 12, eff: 0.92, watts: 100 }, fields: [F('volts', 'Output voltage', 'V', 0.1), F('eff', 'Efficiency', '0\u20131', 0.05, '', { max: 1 }), F('watts', 'Most power', 'W', 0.001)],
        art: [['r', -58, -34, 116, 80, '#1f5b45'], ['r', -44, -8, 36, 36, FACE], ['c', -26, 10, 13, CU], ['c', -26, 10, 6, FACE], ['r', 6, 2, 26, 26, '#1b1f26'], ['c', 44, 12, 9, LEAD], ['p', [-20, -24, 14, -24, 14, -29, 26, -20, 14, -11, 14, -16, -20, -16], '#ffd24d'], lead(-58, 25, -75, 25, RED), lead(0, -34, 0, -50), lead(58, 25, 75, 25, '#ffd24d')] };
    M.inverter = { name: 'Inverter', group: 'Convert and regulate', w: 220, h: 130, pins: [[-110, 28, '+'], [-110, -28, '\u2212'], [110, 28, 'L'], [110, -28, 'N']], note: 'Makes household AC from a battery or solar panel. It needs at least 9 volts coming in.',
        params: { volts: 120, hz: 60, watts: 300 }, fields: [F('volts', 'Output', '', null, '', { opts: [['120', '120 V'], ['240', '240 V']], num: true }), F('hz', 'Frequency', '', null, '', { opts: [['60', '60 Hz'], ['50', '50 Hz']], num: true }), F('watts', 'Most power', 'W', 0.001)],
        art: [['r', -90, -62, 180, 124, CASE]].concat(fins(-84, 44, 168, 14, 12), flat(-66, 4, 40, WHITE), [['l', [-14, 0, 12, 0, 5, 6, 12, 0, 5, -6], '#ffd24d'], wave(26, 0, 44, 13, '#ffd24d'), lead(-90, 28, -110, 28, RED), lead(-90, -28, -110, -28, BLUE), lead(90, 28, 110, 28, '#ffd24d'), lead(90, -28, 110, -28)]) };

    M.diode = { name: 'Diode', group: 'Control and protect', real: 0.5, w: 64, h: 20, pins: [[-32, 0, 'A'], [32, 0, 'K']], note: 'Lets current through one way, toward the stripe. A Zener also lets it back above its Zener voltage, which holds spikes down.',
        params: { type: 'standard', vf: 0.7, vz: 5.1, amps: 1 }, fields: [F('type', 'Type', '', null, '', { opts: [['standard', 'Standard'], ['zener', 'Zener']] }), F('vf', 'Forward drop', 'V', 0.01), F('vz', 'Zener voltage', 'V', 0.1, 'Used by the Zener type'), F('amps', 'Most current', 'A', 0.00001)],
        art: [lead(-32, 0, -17, 0), lead(17, 0, 32, 0), ['r', -17, -8, 34, 16, '#1b1f26'], ['r', 8, -8, 5, 16, LEAD], ['p', [-10, -5, -10, 5, 1, 0], '#8b95a1']] };
    M.pot = { name: 'Dimmer (potentiometer)', group: 'Control and protect', real: 0.4, w: 90, h: 100, pins: [[-28, -50, '1'], [0, -50, 'W'], [28, -50, '2']], note: 'A resistor with a sliding contact. Drag its knob left or right while it runs, or use the slider here.',
        params: { ohms: 100, wiper: 50, watts: 5 }, fields: [F('wiper', 'Wiper', '%', 0, '', { slider: true, max: 100 }), F('ohms', 'Whole resistance', '\u03a9', 0.001), F('watts', 'Rated power', 'W', 0.0001)],
        art: [['r', -40, -30, 80, 16, '#8a6d3b'], ['c', 0, 8, 40, CASE], ['c', 0, 8, 28, LEAD], ['p', [-3, 10, 3, 10, 3, 34, -3, 34], RED, 'knob'], lead(-28, -30, -28, -50), lead(0, -30, 0, -50, '#ffd24d'), lead(28, -30, 28, -50)] };
    M.breaker = { name: 'Circuit breaker', group: 'Control and protect', real: 0.65, w: 90, h: 130, pins: [[0, 65, '1'], [0, -65, '2']], note: 'Opens when the current stays too high. Tap it to switch it back on, nothing needs replacing.',
        params: { amps: 10, delay: 1 }, fields: [F('amps', 'Trips above', 'A', 0.0001), F('delay', 'Trip delay', 's', 0.005, 'Shorter when the current is much too high')],
        art: [['r', -34, -52, 68, 104, WHITE], ['r', -20, -26, 40, 52, '#1b1f26'], ['r', -12, 0, 24, 22, 'breaker', 'handle'], ['r', -26, 34, 52, 8, '#7b8696'], lead(0, 52, 0, 65), lead(0, -52, 0, -65)] };
    M.relay = { name: 'Relay', group: 'Control and protect', real: 0.3, w: 160, h: 110, pins: [[-80, 26, 'C+'], [-80, -26, 'C\u2212'], [80, 26, 'COM'], [80, -26, 'NO']], note: 'A small voltage on the coil closes a big switch.',
        params: { pull: 9, ohms: 100 }, fields: [F('pull', 'Closes from', 'V', 0.01), F('ohms', 'Coil resistance', '\u03a9', 0.01)],
        art: [['r', -64, -52, 128, 104, 'rgba(120,160,200,0.22)'], ['r', -46, -30, 30, 60, STEEL]].concat([0, 1, 2, 3, 4].map(function (i) { return ['r', -52, -26 + i * 11, 42, 8, CU]; }), [['c', 34, 26, 5, LEAD], ['c', 34, -26, 5, LEAD], ['p', [31, 26, 37, 26, 37, -22, 31, -22], CU, 'contact'], lead(-52, 26, -80, 26, RED), lead(-52, -26, -80, -26, BLUE), lead(34, 26, 80, 26), lead(34, -26, 80, -26)]) };
    M.transistor = { name: 'Transistor', group: 'Control and protect', real: 0.25, w: 80, h: 120, pins: [[-24, -60, 'G'], [0, -60, 'D'], [24, -60, 'S']], note: 'An electronic switch: volts on the gate let current run from drain to source.',
        params: { vth: 2, ron: 0.05, watts: 50 }, fields: [F('vth', 'Threshold voltage', 'V', 0.01), F('ron', 'On-resistance', '\u03a9', 0.0001), F('watts', 'Most heat it can take', 'W', 0.001)],
        art: [['p', [-40, -22, 40, -22, 40, 26, 26, 44, -26, 44, -40, 26], '#1b1f26'], ['l', [-22, 8, -8, 8], WHITE], ['l', [-8, -6, -8, 22], WHITE], ['l', [-2, 18, 14, 18, 14, 30], WHITE], ['l', [-2, -2, 14, -2, 14, -12], WHITE], ['l', [-2, -6, -2, 22], WHITE], lead(-24, -22, -24, -60, '#ffd24d'), lead(0, -22, 0, -60, RED), lead(24, -22, 24, -60, BLUE)] };
    M.ground = { name: 'Ground (GND)', group: 'Control and protect', w: 44, h: 44, pins: [[0, 22, 'GND']], note: 'Marks the 0 volt point. All ground marks in a drawing are joined.', params: {}, fields: [], art: [lead(0, 22, 0, 4), lead(-20, 4, 20, 4), lead(-13, -6, 13, -6), lead(-6, -16, 6, -16)] };
    Object.keys(M).forEach(function (k) { var m = M[k]; if (m.pins) { m.a = m.pins[0]; m.b = m.pins[1] || m.pins[0]; } });
    A.realSize = function (kind) { return M[kind].real || 1; };
    A.ELEC_GROUPS = ['Make power', 'Batteries', 'Use power', 'Convert and regulate', 'Control and protect', 'Store'];
    // a small picture for the menus
    A.elecSvg = function (kind, px) {
        var m = M[kind], k = 1, w = m.w * 1.08, h = m.h * 1.08, y0 = (m.cy || 0), pts = function (l) { var o = []; for (var i = 0; i < l.length; i += 2) o.push(l[i] + ',' + -l[i + 1]); return o.join(' '); };
        var fill = function (f) { return f === 'cell' ? '#35b8c0' : f === 'pw' ? '#34c759' : String(f).slice(0, 3) === 'act' ? '#ffb020' : f === 'screen' ? '#24507f' : f === 'led' ? '#ff4d4d' : f === 'N' ? '#e5484d' : f === 'S' ? '#3b82f6' : f === 'coil' ? '#8f98a6' : f === 'breaker' ? '#34c759' : f === 'fuel' ? '#e08a3c' : f === 'water' ? '#2f8fd0' : f === 'plasma' ? '#e58cff' : f === 'mat' ? m.nuc ? '#6f7885' : (m.mag === 'weak' ? '#d98a4b' : '#8b95a1') : f; };
        return '<svg viewBox="' + [-w / 2, -h / 2 - y0, w, h].join(' ') + '" style="max-width:100%;height:' + px + 'px" aria-hidden="true">' + m.art.map(function (a) {
            var st = ' stroke="#0d1014" stroke-width="' + Math.max(m.w, m.h) * 0.008 + '"', t = Math.max(m.w, m.h) * 0.02;
            if (a[0] === 'r') return '<rect x="' + a[1] + '" y="' + (-a[2] - a[4]) + '" width="' + a[3] + '" height="' + a[4] + '" fill="' + fill(a[5]) + '"' + st + '/>';
            if (a[0] === 'c') return '<circle cx="' + a[1] + '" cy="' + -a[2] + '" r="' + a[3] + '" fill="' + fill(a[4]) + '"' + st + '/>';
            if (a[0] === 't') return '<text transform="translate(' + a[1] + ' ' + -a[2] + ') rotate(-90)" font-size="' + a[3] + '" font-family="Segoe UI, Roboto, sans-serif" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="' + a[5] + '">' + a[4] + '</text>';
            if (a[0] === 'p') return '<polygon points="' + pts(a[1]) + '" fill="' + fill(a[2]) + '"' + st + '/>';
            return '<polyline points="' + pts(a[1]) + '" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="' + fill(a[2]) + '" stroke-width="' + t + '"/>';
        }).join('') + '</svg>';
    };
})(window.EdgeCAD);
