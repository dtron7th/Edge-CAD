/* Xuan CAD electricity, part 2: the models. Each is drawn in millimetres at its real size, middle at 0,0, y up.
   art items: ['r', x, y, w, h, fill], ['c', x, y, radius, fill], ['p', [x, y, ...], fill] closed shapes, ['l', [x, y, ...], color] open lines.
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

    M.generator = { name: 'Generator', group: 'Make power', w: 900, h: 740, a: [-60, 390], b: [60, 390], shaft: true,
        note: 'Turns motion into electricity. Put its middle on a turning object to drive it with that, or let its own engine turn it.',
        params: { turns: 100, field: 0.5, coil: 0.009, ohms: 0.5, henrys: 0.001, output: 'ac', rpm: 3600, engine: 5000, gear: 1 },
        fields: [F('output', 'Output', '', null, '', { opts: [['ac', 'AC (alternating)'], ['dc', 'DC (commutator)']] }), F('turns', 'Coil turns', '', 1), F('field', 'Magnetic field', 'T', 0), F('coil', 'Coil area', 'm\u00b2', 0), F('ohms', 'Coil resistance', '\u03a9', 0.0001), F('rpm', 'Engine speed', 'rpm', 1), F('engine', 'Engine power', 'W', 1), GEAR],
        art: [['p', [-380, -350, 380, -350, 300, -230, -300, -230], DARK], ['r', -120, 270, 240, 90, STEEL], ['c', 0, 0, 300, '#3f6ea5'], ['c', 0, 0, 245, DARK]]
            .concat(ring(6, 0, function (t) { return [['p', box(t, 185, 240, 48), CU]]; }), [['c', 0, 0, 165, '#8f98a6', 'spin'], ['p', [-60, 0, 60, 0, 60, 150, -60, 150], RED, 'spin'], ['p', [-60, -150, 60, -150, 60, 0, -60, 0], BLUE, 'spin'], ['c', 0, 0, 34, LEAD, 'spin'], ['l', [-60, 360, -60, 390], LEAD], ['l', [60, 360, 60, 390], LEAD]], plus(-60, 315, 20), minus(60, 315, 20)) };
    M.battery = { name: 'Battery', group: 'Make power', w: 260, h: 200, a: [-77, 100], b: [77, 100],
        note: 'Steady DC. Its voltage drops a little under load, and it runs down as it is used.',
        params: { volts: 12, ohms: 0.01, ah: 60, soc: 80 },
        fields: [F('volts', 'Voltage', 'V', 0), F('ohms', 'Inner resistance', '\u03a9', 0.0001), F('ah', 'Capacity', 'Ah', 0.001), F('soc', 'Charge at start', '%', 0)],
        art: [['r', -130, -100, 260, 160, '#2b3340'], ['r', -130, 60, 260, 16, '#475263'], ['r', -95, 76, 36, 24, RED], ['r', 59, 76, 36, 24, '#6a7686'], ['r', -100, -70, 200, 90, '#e0a030'], ['p', [8, 12, -34, -32, -4, -32, -12, -62, 34, -16, 4, -16], '#2b3340']].concat(plus(-77, 42, 9), minus(77, 42, 9)) };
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

    M['switch'] = { name: 'Switch', group: 'Control', w: 110, h: 50, a: [-55, 0], b: [55, 0],
        note: 'Tap it while the simulation runs to turn it on or off.',
        params: { closed: true }, fields: [F('closed', 'At start', '', null, '', { opts: [['1', 'On (closed)'], ['0', 'Off (open)']], bool: true })],
        art: [['r', -45, -18, 90, 14, '#4a5462'], ['l', [-55, 0, -30, 0], LEAD], ['l', [30, 0, 55, 0], LEAD], ['r', -34, -6, 10, 12, LEAD], ['r', 24, -6, 10, 12, LEAD], ['p', [-31, -2, 33, -2, 33, 3, -31, 3], CU, 'lever'], ['c', 38, 0.5, 6, RED, 'lever'], ['c', -29, 0, 4, STEEL]] };
    M.fuse = { name: 'Fuse', group: 'Control', w: 64, h: 16, a: [-32, 0], b: [32, 0],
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
    M.spark = { name: 'Spark gap', group: 'Control', w: 90, h: 60, a: [-45, -30], b: [45, -30],
        note: 'A spark jumps across when the voltage is too high for the air between (3,000 volts per mm).',
        params: { gap: 1 }, fields: [F('gap', 'Gap', 'mm', 0.001)],
        art: [['r', -40, -28, 80, 6, '#4a5462'], ['l', [-45, -30, -30, -30, -30, 10], LEAD], ['l', [45, -30, 30, -30, 30, 10], LEAD], ['l', [-30, 10, -18, 10], LEAD], ['l', [30, 10, 18, 10], LEAD], ['c', -14, 10, 9, CU], ['c', 14, 10, 9, CU]] };
    A.ELEC_GROUPS = ['Make power', 'Use power', 'Control', 'Store'];
    // a small picture for the menus
    A.elecSvg = function (kind, px) {
        var m = M[kind], k = 1, w = m.w * 1.08, h = m.h * 1.08, y0 = (m.cy || 0), pts = function (l) { var o = []; for (var i = 0; i < l.length; i += 2) o.push(l[i] + ',' + -l[i + 1]); return o.join(' '); };
        var fill = function (f) { return f === 'led' ? '#ff4d4d' : f === 'N' ? '#e5484d' : f === 'S' ? '#3b82f6' : f === 'mat' ? (m.mag === 'weak' ? '#d98a4b' : '#8b95a1') : f; };
        return '<svg viewBox="' + [-w / 2, -h / 2 - y0, w, h].join(' ') + '" style="max-width:100%;height:' + px + 'px" aria-hidden="true">' + m.art.map(function (a) {
            var st = ' stroke="#0d1014" stroke-width="' + Math.max(m.w, m.h) * 0.008 + '"', t = Math.max(m.w, m.h) * 0.02;
            if (a[0] === 'r') return '<rect x="' + a[1] + '" y="' + (-a[2] - a[4]) + '" width="' + a[3] + '" height="' + a[4] + '" fill="' + fill(a[5]) + '"' + st + '/>';
            if (a[0] === 'c') return '<circle cx="' + a[1] + '" cy="' + -a[2] + '" r="' + a[3] + '" fill="' + fill(a[4]) + '"' + st + '/>';
            if (a[0] === 'p') return '<polygon points="' + pts(a[1]) + '" fill="' + fill(a[2]) + '"' + st + '/>';
            return '<polyline points="' + pts(a[1]) + '" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="' + a[2] + '" stroke-width="' + t + '"/>';
        }).join('') + '</svg>';
    };
})(window.EdgeCAD);
