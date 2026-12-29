/* Xuan CAD computing, part 2: the computer parts, the Computing section of the Physics tab, and running it with Play.
   The parts are electrical-style models (elec-models.js) at their real size, so placing, moving, saving and wiring work the same way.
   A processor, memory, an M.2 drive and a cooler work when they sit on a motherboard. The rest takes 12 V by wire and finds the
   nearest motherboard by itself for its data. P.world().compJob is what the computers are doing. */
(function (A, E) {
    'use strict';
    var S = window.CompSolver, M = A.elecModels, L = A.elec, P = A.physics, X = A.comp = {}, TAU = Math.PI * 2, T0 = 273.15;
    var DARK = '#1b1f26', CASE = '#2b323c', STEEL = '#7f8b99', LEAD = '#c3cad3', RED = '#e5484d', BLUE = '#3b82f6', GOLD = '#d4a72c', PCB = '#1f5b45', BLACK = '#14181d', CU = '#c87b3e', WHITE = '#e9edf2';
    var F = function (key, label, unit, min, tip, more) { return Object.assign({ key: key, label: label, unit: unit || '', min: min, tip: tip }, more || {}); };
    var many = function (n, f) { var o = []; for (var i = 0; i < n; i++) o = o.concat(f(i)); return o; };
    var blade = function (cx, cy, r0, r1, n, col, tag) { return many(n, function (i) { var a = i * TAU / n, o = []; [[a, r0], [a + 0.25, r1], [a + 0.62, r1], [a + 0.5, r0]].forEach(function (q) { o.push(cx + Math.cos(q[0]) * q[1], cy + Math.sin(q[0]) * q[1]); }); return [['p', o, col, tag]]; }); };
    var line = function (l, c) { return ['l', l, c]; };

    // ---------- the parts, in millimetres ----------
    M.mobo = { name: 'Motherboard', group: 'Processing', w: 244, h: 305, pins: [[122, 20, '+'], [122, 4, '\u2212']], note: 'Everything plugs into it. Put a processor, memory, an M.2 drive and a cooler on it: they click into place. Tap it while it runs to switch the computer on or off.',
        params: { watts: 18 }, fields: [F('watts', 'Its own power', 'W', 0)],
        art: [['r', -122, -152.5, 244, 305, PCB], ['r', -122, 60, 34, 86, STEEL], ['r', -41, 44, 52, 52, LEAD], ['r', -36, 49, 42, 42, '#3a3222'], ['r', -78, 40, 26, 90, '#59636f'], ['r', -50, 112, 80, 24, '#59636f'],
            ['r', 63, 3, 6, 134, BLACK], ['r', 99, 3, 6, 134, BLACK], ['r', -72, -20, 84, 24, '#17463a'], ['r', -100, -48, 90, 8, BLACK], ['r', -100, -118, 90, 8, BLACK], ['r', 40, -128, 52, 52, '#59636f'], ['r', 112, -4, 10, 32, WHITE], ['c', 108, -140, 5, 'pw']]
            .concat(many(6, function (i) { return [['c', -66 + i * 14, -136, 5, CU]]; }), [line([12, 62, 63, 62], '#2f8a68'), line([12, 74, 99, 74], '#2f8a68'), line([-15, 44, -15, 4], '#2f8a68'), line([-28, 44, -90, -8, -90, -40], '#2f8a68')]) };
    var SLOTS = [['cpu', -15, 70, 0], ['cooler', -15, 70, 0], ['ram', 66, 70, Math.PI / 2], ['ram', 102, 70, Math.PI / 2], ['m2', -30, -8, 0], ['gpu', 25, -95, 0]];
    M.cpu = { name: 'Processor (CPU)', group: 'Processing', w: 45, h: 37.5, note: 'Does the thinking. Every core switches billions of times a second, and each switch costs a little energy that turns to heat: power = C \u00d7 V\u00b2 \u00d7 f. It needs a cooler.',
        params: { cores: 8, ghz: 5, volts: 1.25, nf: 1.75 }, fields: [F('cores', 'Cores', '', 1, '', { max: 256 }), F('ghz', 'Top clock', 'GHz', 0.1, '', { max: 10 }), F('volts', 'Core voltage', 'V', 0.71, 'More volts cost power with their square', { max: 2 }), F('nf', 'Switched capacitance per core', 'nF', 0.01, 'Smaller transistors have less')],
        art: [['r', -22.5, -18.75, 45, 37.5, PCB], ['p', [-19, -14, -16, -16, 16, -16, 19, -14, 19, 14, 16, 16, -16, 16, -19, 14], LEAD], line([-11, 7, 11, 7], '#7b8696'), line([-11, 1, 6, 1], '#7b8696'), line([-11, -5, 9, -5], '#7b8696'), ['p', [-21.5, -17.75, -18, -17.75, -21.5, -14.5], GOLD]] };
    M.gpu = { name: 'Graphics card (GPU)', group: 'Processing', w: 300, h: 130, pins: [[110, 65, '+'], [130, 65, '\u2212']], note: 'Thousands of small cores that work side by side: made for pictures and AI. A slot gives it 75 W at most. Wire its + and \u2212 to 12 V for full speed.',
        params: { cores: 5888, ghz: 2.5, watts: 200, vram: 12, vbw: 504 }, fields: [F('cores', 'Cores', '', 1), F('ghz', 'Clock', 'GHz', 0.1, '', { max: 6 }), F('watts', 'Power limit', 'W', 20, '', { max: 1500 }), F('vram', 'Memory', 'GB', 1), F('vbw', 'Memory speed', 'GB/s', 1)],
        art: [['r', -150, -62, 6, 124, LEAD], ['r', -90, -65, 90, 8, GOLD], ['p', [-144, -57, 140, -57, 150, -47, 150, 46, 138, 57, -144, 57], CASE], ['r', 98, 55, 44, 10, BLACK], line([-138, 50, 90, 50], '#59636f')]
            .concat([-95, 3, 101].reduce(function (o, x) { return o.concat([['c', x, -2, 46, BLACK]], blade(x, -2, 10, 43, 9, '#59636f', 'fan:' + x + ':-2'), [['c', x, -2, 13, '#3a424d']]); }, []), [['r', 60, 52, 26, 4, 'pw']]) };
    M.ram = { name: 'Memory (RAM)', group: 'Processing', w: 133, h: 34, note: 'Holds what the processor is working on. Two sticks work side by side and move twice as much. It forgets everything without power.',
        params: { gb: 16, mts: 6000, cl: 30 }, fields: [F('gb', 'Size', 'GB', 0.001), F('mts', 'Speed', 'MT/s', 100, 'Millions of transfers each second', { max: 20000 }), F('cl', 'CAS latency', 'clocks', 1)],
        art: [['p', [-66.5, -17, -5, -17, -5, -13, -1, -13, -1, -17, 66.5, -17, 66.5, 17, -66.5, 17], '#20603f'], ['r', -64, -17, 57, 5, GOLD], ['r', 1, -17, 63, 5, GOLD]].concat(many(8, function (i) { return [['r', -62 + i * 15.6 + (i > 3 ? 2 : 0), -7, 12, 17, BLACK]]; }), [['r', -60, 13, 120, 3, 'pw']]) };

    M.m2 = { name: 'SSD (M.2)', group: 'Storage', w: 80, h: 22, note: 'Fast storage without moving parts: bits are kept as trapped electrons. It sits right on the motherboard.',
        params: { gb: 1000, read: 7000, us: 50 }, fields: [F('gb', 'Size', 'GB', 1), F('read', 'Read speed', 'MB/s', 1), F('us', 'Time to find data', '\u00b5s', 0.1)],
        art: [['r', -40, -11, 80, 22, '#17324d'], ['r', -40, -9, 4, 18, GOLD], ['r', -31, -7, 14, 14, BLACK], ['r', -13, -8, 20, 16, BLACK], ['r', 11, -8, 20, 16, BLACK], ['c', 38.5, 0, 2.2, LEAD], ['r', 33, -6, 3, 3, 'act']] };
    M.ssd = { name: 'SSD (2.5 inch)', group: 'Storage', w: 100, h: 70, pins: [[-12, 35, '+'], [12, 35, '\u2212']], note: 'Storage without moving parts on a SATA cable, which holds it to about 550 MB/s.',
        params: { gb: 1000, read: 550, us: 90 }, fields: M.m2.fields, art: [['r', -50, -35, 100, 70, CASE], ['r', -42, -26, 84, 40, '#3a424d'], line([-34, 4, 6, 4], LEAD), line([-34, -8, 22, -8], '#7b8696'), ['r', -20, 28, 40, 7, BLACK], ['c', 40, 24, 3, 'act']] };
    M.hdd = { name: 'Hard drive', group: 'Storage', w: 102, h: 147, pins: [[-34, 73.5, '+'], [-14, 73.5, '\u2212']], note: 'Keeps bits as tiny magnets on a spinning disk. It has to move its arm and wait for the disk to turn, so finding data takes hundreds of times longer than an SSD.',
        params: { gb: 4000, read: 180, rpm: 7200, seek: 8.5 }, fields: [F('gb', 'Size', 'GB', 1), F('read', 'Read speed', 'MB/s', 1), F('rpm', 'Disk speed', 'rpm', 100, '', { max: 20000 }), F('seek', 'Arm movement', 'ms', 0.1)],
        art: [['r', -51, -73.5, 102, 147, STEEL], ['r', -46, -68, 92, 136, DARK], ['c', 0, 18, 44, LEAD], ['c', 0, 18, 43, '#aeb8c4'], ['p', [0, 16, 41, 12, 42, 24, 0, 20], '#dfe6ee', 'fan:0:18'], ['p', [0, 16, -41, 12, -42, 24, 0, 20], '#dfe6ee', 'fan:0:18'], ['c', 0, 18, 12, STEEL], ['c', 28, -46, 14, '#59636f'], ['p', [22, -48, 34, -44, 9, 24, 5, 23], WHITE, 'arm'], ['r', -40, -62, 38, 16, PCB], ['c', 40, 62, 3, 'act']] };

    M.psu = { name: 'Power supply (PSU)', group: 'Power and cooling', w: 150, h: 86, pins: [[-75, 15, 'L'], [-75, -15, 'N'], [75, 15, '+'], [75, -15, '\u2212']], note: 'Turns wall AC into the 12 V DC a computer runs on. Asked for much more than its rating, it switches off.',
        params: { watts: 750, eff: 0.9 }, fields: [F('watts', 'Rated power', 'W', 10), F('eff', 'Efficiency', '0\u20131', 0.5, 'At half load, where it is best', { max: 0.99 })],
        art: [['r', -68, -43, 136, 86, CASE], ['c', 0, 0, 38, BLACK]].concat(blade(0, 0, 8, 35, 7, '#59636f', 'fan:0:0'), [['c', 0, 0, 11, '#3a424d'], line([-75, 15, -68, 15], RED), line([-75, -15, -68, -15], BLUE), line([68, 15, 75, 15], '#ffd24d'), line([68, -15, 75, -15], LEAD), ['c', 58, 34, 4, 'pw']]) };
    M.outlet = { name: 'Wall outlet', group: 'Power and cooling', w: 70, h: 115, pins: [[12, -57.5, 'L'], [-12, -57.5, 'N']], note: 'Household AC. Its breaker holds the current at the limit.',
        params: { mode: 'ac', volts: 120, hz: 60, amps: 15 }, fields: [F('volts', 'Voltage', '', null, '', { opts: [['120', '120 V'], ['240', '240 V']], num: true }), F('hz', 'Frequency', '', null, '', { opts: [['60', '60 Hz'], ['50', '50 Hz']], num: true }), F('amps', 'Current limit', 'A', 0.1)],
        art: [['r', -35, -57.5, 70, 115, WHITE]].concat([24, -24].reduce(function (o, y) { return o.concat([['c', 0, y, 19, '#cfd6de'], ['r', -8, y + 1, 3, 10, DARK], ['r', 5, y + 1, 3, 10, DARK], ['c', 0, y - 9, 3, DARK]]); }, [])) };
    M.cooler = { name: 'CPU cooler', group: 'Power and cooling', w: 120, h: 120, note: 'Metal fins and a fan that carry the heat away from the processor. Put it over the processor. More rpm cools better and is louder.',
        params: { rpm: 1800 }, fields: [F('rpm', 'Fan speed', 'rpm', 100, '', { max: 5000 })],
        art: [['p', [-60, -60, 60, -60, 60, 60, -60, 60], 'rgba(120,134,150,0.28)'], ['r', -60, -60, 120, 6, DARK], ['r', -60, 54, 120, 6, DARK], ['r', -60, -54, 6, 108, DARK], ['r', 54, -54, 6, 108, DARK]].concat(blade(0, 0, 14, 53, 7, 'rgba(195,205,216,0.42)', 'fan:0:0'), [['c', 0, 0, 14, 'rgba(58,66,77,0.75)']]) };
    M.casefan = { name: 'Case fan', group: 'Power and cooling', w: 26, h: 120, pins: [[-13, -40, '+'], [-13, -50, '\u2212']], note: 'Seen from the side. It moves air through the case: twice the speed moves twice the air, but takes eight times the power.',
        params: { rpm: 1200 }, fields: M.cooler.fields, art: [['r', -13, -60, 26, 7, DARK], ['r', -13, 53, 26, 7, DARK], ['r', -13, -53, 4, 106, '#3a424d'], ['r', 9, -53, 4, 106, '#3a424d'], ['p', [-7, -50, 5, -50, 7, 0, -5, 0], '#7b8696', 'edge'], ['p', [-5, 0, 7, 0, 5, 50, -7, 50], '#59636f', 'edge'], ['r', -8, -11, 16, 22, '#3a424d']] };

    M.pccase = { name: 'Computer case', group: 'Case, screen and servers', w: 450, h: 480, hollow: true, note: 'A tower with its side off. Everything inside shares its air: without fans that air gets hot.', params: {}, fields: [],
        art: [['r', -225, -240, 450, 480, 'rgba(90,104,122,0.12)'], ['r', -225, 230, 450, 10, LEAD], ['r', -225, -240, 450, 10, LEAD], ['r', -225, -230, 5, 460, LEAD], ['r', 219, -230, 6, 460, STEEL], ['r', -200, -252, 50, 12, DARK], ['r', 150, -252, 50, 12, DARK], ['r', -220, -128, 318, 3, STEEL], ['r', 170, 240, 24, 4, 'pw']] };
    M.monitor = { name: 'Monitor', group: 'Case, screen and servers', w: 614, h: 530, pins: [[12, -265, 'L'], [-12, -265, 'N']], note: 'A 27 inch screen on wall power. It can never show more pictures a second than its refresh rate.',
        params: { px: '2560x1440', hz: 144, watts: 45 }, fields: [F('px', 'Pixels', '', null, '', { opts: [['1920x1080', '1920 \u00d7 1080 (Full HD)'], ['2560x1440', '2560 \u00d7 1440 (QHD)'], ['3840x2160', '3840 \u00d7 2160 (4K)']] }), F('hz', 'Refresh rate', 'Hz', 1, '', { max: 1000 }), F('watts', 'Power', 'W', 1)],
        art: [['r', -120, -265, 240, 10, STEEL], ['r', -28, -255, 56, 160, CASE], ['r', -307, -101, 614, 366, DARK], ['r', -299, -88, 598, 345, 'screen'], ['c', 290, -95, 3, 'pw']] };
    M.keyboard = { name: 'Keyboard', group: 'Case, screen and servers', w: 440, h: 135, note: 'A full-size keyboard from above. You press a key at most about 15 times a second: the computer does billions of steps between two presses.', params: {}, fields: [],
        art: [['r', -220, -67.5, 440, 135, CASE]].concat(many(5, function (r) { return many(21, function (i) { return r === 0 && i > 2 && i < 10 ? i === 3 ? [['r', -210 + 3 * 20, -58, 137, 17, '#59636f']] : [] : [['r', -210 + i * 20, -58 + r * 23, 17, 17, '#59636f']]; }); })) };
    M.mouse = { name: 'Mouse', group: 'Case, screen and servers', w: 64, h: 120, note: 'From above.', params: {}, fields: [], art: [['p', [-20, -58, 20, -58, 30, -40, 32, 0, 28, 40, 16, 58, -16, 58, -28, 40, -32, 0, -30, -40], CASE], line([0, 58, 0, 10], '#59636f'), ['r', -4, 26, 8, 20, LEAD]] };
    M.rack = { name: 'Server rack', group: 'Case, screen and servers', w: 600, h: 2000, pins: [[-20, -1000, 'L'], [20, -1000, 'N']], note: 'A full-height data center rack. Nearly all the power it takes comes out as heat, so it needs a lot of cold air.',
        params: { servers: 20, watts: 500 }, fields: [F('servers', 'Servers', '', 1, '', { max: 20 }), F('watts', 'Power of each at full work', 'W', 10, '', { max: 3000 })],
        art: [['r', -300, -1000, 600, 2000, DARK], ['r', -300, -1000, 48, 2000, STEEL], ['r', 252, -1000, 48, 2000, STEEL]].concat(many(20, function (i) { var y = -920 + i * 92; return [['r', -241, y, 482, 86, '#4a5462', 'srv:' + i], ['r', -160, y + 14, 290, 58, BLACK, 'srv:' + i]].concat(many(5, function (n) { return [['r', -152 + n * 56, y + 18, 50, 50, '#3a424d', 'srv:' + i]]; }), [['c', 180, y + 55, 9, 'act:' + i, 'srv:' + i], ['c', 210, y + 55, 9, 'pw', 'srv:' + i]]); })) };
    var KINDS = ['mobo', 'cpu', 'gpu', 'ram', 'm2', 'ssd', 'hdd', 'psu', 'outlet', 'cooler', 'casefan', 'pccase', 'monitor', 'keyboard', 'mouse', 'rack'];
    KINDS.forEach(function (k) { var m = M[k]; m.comp = k; if (m.pins) { m.a = m.pins[0]; m.b = m.pins[1]; } });
    A.COMP_GROUPS = ['Processing', 'Storage', 'Power and cooling', 'Case, screen and servers'];
    var ONBOARD = { cpu: 1, ram: 1, m2: 1, cooler: 1 }, DISK = { m2: 1, ssd: 1, hdd: 1 };

    // ---------- what sits where ----------
    var isComp = X.is = function (e) { return e.type === 'elec' && M[e.kind] && !!M[e.kind].comp; };
    var all = function () { return A.doc.ents.filter(function (e) { return isComp(e) && A.visible(e); }); };
    X.any = function () { return A.doc.ents.some(function (e) { return isComp(e) && A.visible(e); }); };
    var boardAt = function (p, list) { var b = null; list.forEach(function (e) { if (e.kind === 'mobo' && G.pointInPoly(p, L.corners(e))) b = e; }); return b; };
    // a part that comes close to its slot on a motherboard clicks into it
    X.seat = function (kind, p) {
        var best = null, bd = kind === 'gpu' ? 70 : 45, list = all();
        list.forEach(function (b) {
            if (b.kind !== 'mobo') return;
            SLOTS.forEach(function (s) {
                if (s[0] !== kind) return; var q = L.map(b)(s[1], s[2]), d = G.dist(p, q) / b.s; if (d >= bd) return;
                if (list.some(function (e) { return e.kind === kind && G.dist(e.p, q) < 8 * b.s; })) return; // taken
                bd = d; best = { x: q.x, y: q.y, rot: (b.rot || 0) + s[3] };
            });
        });
        return best || { x: p.x, y: p.y, rot: 0 };
    };
    var job = X.job = function () { var k = P.world().compJob; return S.JOBS[k] ? k : 'game'; };
    X.setUp = function (set) { P.world().compJob = set.job || 'game'; A.emit('sim'); };

    // ---------- running ----------
    var run = null, view = null;
    function gather() { // the computers: every motherboard with what belongs to it
        var o = { list: [], byId: {}, sys: [], time: 0 }, ents = all();
        ents.forEach(function (e) { var x = { e: e, k: e.kind, p: L.params(e), T: 0, ang: 0, rpm: 0, W: 0 }; o.list.push(x); o.byId[e.id] = x; });
        o.list.forEach(function (x) { if (x.k === 'mobo') { x.sys = { board: x, cpu: null, ram: [], gpu: null, disks: [], cooler: null, fans: [], screens: [], psu: null, on: false, sw: true, boot: 0, u: { cpu: 0, gpu: 0, ram: 0 }, k: 1, gk: 1 }; o.sys.push(x.sys); } });
        o.list.forEach(function (x) {
            if (x.k === 'mobo' || M[x.k].comp == null) return; var b = boardAt(x.e.p, ents), host = b && o.byId[b.id].sys;
            x.seated = !!host;
            if (!host && !ONBOARD[x.k]) { var bd = 4000; o.sys.forEach(function (s) { var d = G.dist(s.board.e.p, x.e.p); if (d < bd) { bd = d; host = s; } }); }
            if (!host) return; x.sys = host;
            if (x.k === 'cpu') { if (host.cpu) x.spare = true; else host.cpu = x; }
            if (x.k === 'gpu') { if (host.gpu) x.spare = true; else host.gpu = x; }
            if (x.k === 'cooler') host.cooler = x; if (x.k === 'ram') host.ram.push(x); if (DISK[x.k]) host.disks.push(x); if (x.k === 'casefan') host.fans.push(x); if (x.k === 'monitor') host.screens.push(x); if (x.k === 'psu') host.psu = x;
        });
        o.sys.forEach(function (s) { if (s.cooler && (!s.cpu || G.dist(s.cooler.e.p, s.cpu.e.p) > 40 * s.board.e.s)) { s.cooler.loose = true; s.cooler = null; } });
        o.cases = o.list.filter(function (x) { return x.k === 'pccase'; }); o.cases.forEach(function (c) { var k = L.corners(c.e); c.in = o.list.filter(function (x) { return x !== c && x.k !== 'monitor' && G.pointInPoly(x.e.p, k); }); c.in.forEach(function (x) { x.box = c; }); });
        return o;
    }
    var pixels = function (p) { var q = String(p.px).split('x'); return q[0] * q[1]; };
    var room = function () { var W = P.world(); return (W.air != null ? +W.air : 20) + T0; };
    X.start = function () {
        run = null; view = null; if (!X.any()) return; var o = gather(), sim = L.sim(), air = room();
        o.list.forEach(function (x) { x.part = sim && sim.parts.filter(function (q) { return q.e.id === x.e.id; })[0]; x.T = air; x.done = 0; x.took = 0; }); run = o;
    };
    X.stop = function () { run = null; view = null; };
    function say(x, text) { text = L.name(x.e) + ' ' + text; A.toast(text, 'warn'); A.log(text, 'warn'); if (A.doc.sel.indexOf(x.e.id) >= 0) setTimeout(function () { A.ui.renderProps(); }, 0); }
    var fed = function (x) { return !!x.part && !x.part.s.failed && x.part.vin > (x.fed ? 10 : 11) && x.part.vin < 14; }; // it has its 12 V
    function step(o, h) {
        var J = S.JOBS[job()], air = room(); o.time += h;
        o.list.forEach(function (x) { x.p = L.params(x.e); x.fed = fed(x); x.air = x.box ? x.box.T : air; });
        o.sys.forEach(function (s) { system(s, J, h); });
        o.list.forEach(function (x) {
            var p = x.p, q = x.part, spin = 0;
            if (x.k === 'casefan') { x.W = x.fed ? S.fanPower(p.rpm) : 0; if (q) q.watts = x.W || 0.01; spin = x.fed ? p.rpm : 0; }
            if (x.k === 'psu' && q) { x.on = q.on && !q.s.failed; x.W = x.on ? q.pin - q.out : 0; x.T = S.ease(x.T, x.air + x.W * 0.35, h, 6); spin = x.on ? 600 + 900 * Math.min(1, q.out / p.watts) : 0; }
            if (x.k === 'monitor' && q) { x.on = !q.s.failed && q.vin > 90; q.watts = p.watts; x.W = x.on ? p.watts : 0; x.T = S.ease(x.T, x.air + x.W * 0.25, h, 8); }
            if (x.k === 'rack' && q) {
                x.on = !q.s.failed && q.vin > 90; x.u = S.ease(x.u || 0, x.on ? Math.max(J.cpu, J.gpu) : 0, h, 1); var each = p.watts * (0.35 + 0.65 * x.u); q.watts = p.servers * each; x.W = x.on ? q.watts : 0; x.T = S.ease(x.T, x.air + (x.on ? 5 + 13 * x.u : 0), h, 5);
            }
            if (x.k !== 'cooler' && x.k !== 'gpu' && x.k !== 'hdd') x.rpm = S.ease(x.rpm, spin, h, 0.5);
            x.ang -= Math.min(9, x.rpm / 160) * h; if (q && x.T) q.s.T = q.s.failed ? q.s.T : x.T;
        });
        o.cases.forEach(function (c) { // the air inside: the heat of what is in there against the air the fans move
            var W = 0, Q = 0; c.in.forEach(function (x) { if (x.k === 'casefan') Q += S.fanFlow(x.rpm) * 0.5; if (x.k !== 'psu') W += x.heat != null ? x.heat : x.W; }); // half the fans blow in, half out
            c.W = W; c.flow = Q; c.T = S.ease(c.T, air + Math.min(70, S.airRise(W, Q)), h, 6);
        });
    }
    function system(s, J, h) {
        var b = s.board, c = s.cpu, g = s.gpu, wasOn = s.on, need = !c ? 'needs a processor' : !s.ram.length ? 'needs memory' : null, W = 0, i;
        s.need = need; if (s.hot && c && c.T < 60 + T0) s.hot = false;
        s.on = b.fed && s.sw && !s.hot && !need; if (s.on && !wasOn) { s.boot = 0; s.disks.forEach(function (d) { d.done = 0; d.took = 0; }); } s.boot += h;
        var up = s.up = s.on && s.boot > 1.2, u = s.u, want = function (k) { return up ? J[k] : s.on ? 0.15 : 0; };
        ['cpu', 'gpu', 'ram'].forEach(function (k) { u[k] = S.ease(u[k], want(k), h, 0.5); });
        // memory first: it decides how long the processor waits
        s.bytes = 0; var ch = Math.min(2, s.ram.length); s.gb = 0; for (i = 0; i < s.ram.length; i++) { s.gb += s.ram[i].p.gb; if (i < ch) s.bytes += S.ramSpeed(s.ram[i].p); }
        s.ram.forEach(function (r) { r.on = s.on; r.W = s.on ? S.ramPower(r.p, u.ram) : 0; r.T = S.ease(r.T, r.air + r.W * 6, h, 5); W += r.W; });
        if (c) {
            var R = S.coolerR(s.cooler && s.on ? { rpm: s.cooler.rpm } : s.cooler ? { rpm: 300 } : null), n = S.cpuPower(c.p, u.cpu, s.k, c.T); c.on = s.on; c.W = s.on ? n.watts : 0; c.ghz = s.on ? n.ghz : 0; c.volts = n.volts;
            c.T = S.ease(c.T, c.air + c.W * R, h, s.cooler ? 4 : 16); s.k = S.clamp(s.k + (S.LIMIT - 2 - c.T) * 0.12 * h, 0.15, 1); c.slow = s.on && s.k < 0.97;
            if (s.on && c.T > S.TRIP) { s.hot = true; s.on = false; say(c, 'got too hot and shut the computer off: ' + Math.round(c.T - T0) + ' \u00b0C' + (s.cooler ? '' : '. It has no cooler')); }
            s.peak = S.cpuFlops(c.p, c.ghz); s.mem = s.on ? S.balance(S.cpuFlops(c.p, c.p.ghz), s.bytes) : 0; s.flops = s.peak * u.cpu * s.mem; W += c.W;
        }
        if (s.cooler) { var f = s.cooler; f.on = s.on; f.rpm = S.ease(f.rpm, s.on ? f.p.rpm : 0, h, 0.6); f.W = S.fanPower(f.rpm); W += f.W; }
        s.fans.forEach(function (x) { x.on = x.fed; });
        s.gflops = 0;
        if (g) {
            var card = g.fed, cap = card ? g.p.watts : Math.min(75, g.p.watts), k = S.gpuClock(g.p, cap, u.gpu); g.on = s.on; g.starved = s.on && !card && g.p.watts > 75;
            g.cool = S.clamp((g.cool == null ? 1 : g.cool) + (87 + T0 - g.T) * 0.1 * h, 0.2, 1); g.pace = Math.min(k, g.cool); g.slow = s.on && g.cool < 0.97; g.W = s.on ? S.gpuPower(g.p, u.gpu, g.pace) : 0; g.T = S.ease(g.T, g.air + g.W * S.gpuR(g.p), h, 5);
            var slot = card ? Math.min(66, g.W * 0.2) : g.W; W += slot; g.slot = slot; if (g.part) g.part.watts = card || (s.on && g.part.vin > 10) ? Math.max(0.01, g.W - slot) : 0.01; g.rpm = S.ease(g.rpm, s.on ? 500 + 1700 * S.clamp((g.T - T0 - 35) / 45, 0, 1) : 0, h, 0.6);
            s.gflops = s.on ? S.gpuFlops(g.p, g.pace) : 0;
        }
        s.disks.forEach(function (d) {
            var wired = d.k === 'm2' || d.fed, p = d.p; d.on = s.on && wired; d.rpm = S.ease(d.rpm, d.k === 'hdd' && wired && b.fed && s.sw ? p.rpm : 0, h, 1.2);
            d.ready = up && d.on && (d.k !== 'hdd' || d.rpm > p.rpm * 0.9); var load = d.ready && d.done < S.FILE; d.busy = d.ready ? load ? 1 : J.disk : 0; d.rate = d.busy * p.read * 1e6;
            if (load) { d.took += h; d.done = Math.min(S.FILE, d.done + d.rate * h); if (d.done >= S.FILE) d.done = S.FILE; }
            d.W = d.k === 'hdd' ? 5 * Math.min(1, d.rpm / p.rpm) + 3 * d.busy : wired && s.on ? (d.k === 'm2' ? 1 + 5 * d.busy : 0.5 + 2.5 * d.busy) : 0; d.T = S.ease(d.T, d.air + d.W * (d.k === 'm2' ? 6 : 2.2), h, 6);
            if (d.k === 'm2') W += d.W; else if (d.part) d.part.watts = Math.max(0.01, d.W);
        });
        b.on = s.on; b.W = b.fed ? s.on ? b.p.watts : 0.5 : 0; b.T = S.ease(b.T, b.air + b.W * 0.9, h, 6); if (b.part) b.part.watts = b.fed ? b.W + W : 0.5; s.draw = b.fed ? b.W + W + (g && g.fed ? g.W - g.slot : 0) + s.disks.reduce(function (t, d) { return t + (d.k === 'm2' ? 0 : d.W); }, 0) : 0;
        // what comes out: pictures and words
        s.screens.forEach(function (m) { m.signal = m.on && up; var tf = g && s.on ? s.gflops : s.peak * 0.4; m.fps = m.signal ? S.fps(tf, pixels(m.p), c.ghz, s.mem) : 0; m.shows = Math.min(m.fps, m.p.hz); });
        s.words = up && g && !g.starved ? S.tokens(g.p, 1, 8e9) : up && g ? S.tokens(g.p, g.pace, 8e9) : up ? s.bytes / 8e9 : 0;
    }
    P.beforeStep.push(function (h) { if (run) step(run, h); });
    var down = P.pointerDown;
    P.pointerDown = function (w) {
        if (run) {
            var hit = null; A.doc.ents.forEach(function (e) { if (isComp(e) && A.visible(e) && !M[e.kind].hollow && G.pointInPoly(w, L.corners(e))) hit = e; });
            if (hit) {
                var x = run.byId[hit.id]; A.setSel([hit]);
                if (hit.kind === 'mobo' && x) { x.sys.sw = !x.sys.sw; A.toast(x.sys.sw ? 'Computer switched on' : 'Computer switched off'); }
                if (hit.kind === 'psu' && x && x.part && x.part.tripped) { x.part.tripped = false; A.toast('Power supply reset'); }
                A.redraw(); return true;
            }
        }
        return down(w);
    };

    // ---------- how the parts look ----------
    var st = function (e) { return run && run.byId[e.id]; };
    X.heatOf = function (e) { var x = st(e); return x && x.T && x.k !== 'pccase' && x.k !== 'outlet' ? x.T : 0; };
    X.move = function (e, f, x, y) { // the parts of a picture that move
        var o = st(e), a = o ? o.ang : 0;
        if (f.slice(0, 4) === 'fan:') { if (!a) return { x: x, y: y }; var q = f.split(':'), cx = +q[1], cy = +q[2], c = Math.cos(a), s = Math.sin(a); return { x: cx + (x - cx) * c - (y - cy) * s, y: cy + (x - cx) * s + (y - cy) * c }; }
        if (f === 'edge' && o) return { x: x, y: y * Math.cos(a * 1.3) };
        if (f === 'arm') { var t = o && o.busy > 0.01 ? 0.12 * Math.sin(run.time * 9) + 0.1 * Math.sin(run.time * 23) : o && o.rpm > 1000 ? 0 : -0.55, C = Math.cos(t), N = Math.sin(t); return { x: 28 + (x - 28) * C - (y + 46) * N, y: -46 + (x - 28) * N + (y + 46) * C }; }
        return { x: x, y: y };
    };
    X.hidden = function (e, f) { return f.slice(0, 4) === 'srv:' && +f.slice(4) >= L.params(e).servers; };
    X.fill = function (e, f) {
        var x = st(e);
        if (f === 'pw') return x && (x.on || (x.k === 'pccase' && x.in.some(function (y) { return y.k === 'mobo' && y.on; }))) ? '#34c759' : '#3a424d';
        if (f.slice(0, 3) === 'act') { var n = +f.slice(4) || 0, b = x && x.on && (x.k === 'rack' ? x.u : x.busy); return b > 0.01 && Math.sin(run.time * (11 + n % 5) + n * 2) > 0.6 - 1.4 * b ? '#ffb020' : '#3a424d'; }
        if (f === 'screen') return x && x.on ? x.signal ? '#0d2036' : '#0b0f15' : '#07090c';
        return f;
    };
    var C_ = function (T) { return Math.round(T - T0) + ' \u00b0C'; }, si = function (v, u) { return L.si(v, u); }, W_ = function (v) { return si(v < 0.05 ? 0 : v, 'W'); };
    X.lines = function (e) { // the numbers under a part
        var x = st(e), s = x && x.sys, p = x && x.p, k = e.kind; if (!x) return null; if (x.part && x.part.s.failed) return [L.name(e) + ': burned out'];
        if (ONBOARD[k] && !x.seated) return ['Put it on a motherboard']; if (x.spare) return ['No free slot']; if (x.loose) return ['Put it over the processor'];
        if (k === 'mobo') return !x.fed ? [x.part && x.part.vin < -5 ? '+ and \u2212 are swapped' : s && x.part && x.part.vin > 1 ? L.si(x.part.vin, 'V') + ': it needs 12 V' : 'No 12 V power'] : s.need ? [s.need] : s.hot ? ['Too hot, shut off'] : !s.sw ? ['Off, tap to start'] : !s.up ? ['Starting\u2026'] : [W_(s.draw) + ' in all', s.gb + ' GB at ' + Math.round(s.bytes / 1e9) + ' GB/s'];
        if (k === 'cpu') return x.on ? [x.ghz.toFixed(1) + ' GHz' + (x.slow ? ' (slowed by heat)' : ''), W_(x.W), C_(x.T), si(s.flops, 'FLOPS')] : ['Off', C_(x.T)];
        if (k === 'gpu') return x.on ? [si(s.gflops * s.u.gpu, 'FLOPS'), W_(x.W), C_(x.T)].concat(x.starved ? ['slot power only'] : x.slow ? ['slowed by heat'] : []) : !s ? ['No motherboard near'] : ['Off'];
        if (k === 'ram') return x.on ? [Math.round(S.ramSpeed(p) / 1e9) + ' GB/s', S.ramDelay(p).toFixed(1) + ' ns'] : null;
        if (DISK[k]) return !s ? ['No motherboard near'] : !x.on ? ['Off'] : !x.ready ? ['Starting\u2026'] : x.done < S.FILE ? ['50 GB: ' + Math.floor(x.done / S.FILE * 100) + '%', si(x.rate, 'B/s')] : ['50 GB in ' + (x.took < 120 ? x.took.toFixed(1) + ' s' : (x.took / 60).toFixed(1) + ' min'), 'finds data in ' + si(S.seek(p), 's')];
        if (k === 'psu') { var q = x.part; return !q ? null : q.tripped ? ['Overloaded, tap to reset'] : !x.on ? ['No wall power'] : [W_(q.out) + ' out', q.out > 1 ? Math.round(q.out / q.pin * 100) + '% efficient' : 'standby', W_(x.W) + ' heat']; }
        if (k === 'cooler') return [Math.round(x.rpm) + ' rpm', x.rpm < 300 ? 'silent' : Math.round(S.fanNoise(x.rpm)) + ' dB'];
        if (k === 'casefan') return x.fed ? [Math.round(x.rpm) + ' rpm'] : ['Needs 12 V'];
        if (k === 'pccase') return ['air inside ' + C_(x.T), W_(x.W) + ' of heat'];
        if (k === 'monitor') return !x.on ? ['No wall power'] : !x.signal ? ['No signal'] : [Math.round(x.fps) + ' fps made', Math.round(x.shows) + ' shown'];
        if (k === 'rack') return !x.on ? ['No wall power'] : [W_(x.W), 'air out ' + C_(x.T), si(p.servers * 5e12 * x.u, 'FLOPS')];
        return null;
    };
    var reading = L.reading; L.reading = function (e) { return isComp(e) && e.kind !== 'outlet' ? null : reading(e); }; // shown here, not with the other parts

    // ---------- cables, moving data, air, the screen ----------
    function links(o) { // who talks to whom, and the way there
        var out = [], add = function (a, b, off, rate) { out.push({ a: a.e, b: b.e, off: off, rate: rate }); };
        o.sys.forEach(function (s) {
            var c = s.cpu || s.board; s.ram.forEach(function (r) { if (s.cpu) add(s.cpu, r, false, function () { return s.up ? s.bytes * s.u.ram : 0; }); });
            s.disks.forEach(function (d) { add(d, d.k === 'm2' ? c : s.board, d.k !== 'm2', function () { return d.rate || 0; }); });
            if (s.gpu) add(c, s.gpu, !s.gpu.seated, function () { return s.up ? 12e9 * s.u.gpu : 0; });
            s.screens.forEach(function (m) { add(s.gpu || s.board, m, true, function () { return m.signal ? pixels(m.p) * 3 * m.p.hz : 0; }); });
        }); return out;
    }
    var changed = A.changed; A.changed = function () { view = null; return changed.apply(this, arguments); }; A.on('doc', function () { view = null; });
    function route(l) {
        var a = l.a.p, b = l.b.p, w = L.map(l.b); if (!l.off) return [a, { x: b.x, y: a.y }, b];
        if (l.b.kind === 'monitor') { a = L.map(l.a)(l.a.kind === 'gpu' ? -146 : -110, l.a.kind === 'gpu' ? 0 : 100); b = w(0, -60); } else if (l.b.kind === 'mobo') { b = w(112, -18); a = L.map(l.a)(M[l.a.kind].w * 0.2, M[l.a.kind].h * 0.5); }
        var o = [], d = G.dist(a, b), sag = Math.min(160, d * 0.25); for (var i = 0; i <= 18; i++) { var t = i / 18, u = t * t * (3 - 2 * t); o.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * sag }); } return o;
    }
    function poly(c, pts) { c.beginPath(); pts.forEach(function (p, i) { var s = A.w2s(p); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); }); }
    function along(pts, t) { var n = 0, i, d; for (i = 1; i < pts.length; i++) n += G.dist(pts[i - 1], pts[i]); n *= t; for (i = 1; i < pts.length; i++) { d = G.dist(pts[i - 1], pts[i]); if (n <= d || i === pts.length - 1) return G.lerp(pts[i - 1], pts[i], d ? Math.min(1, n / d) : 0); n -= d; } return pts[0]; }
    function screen(c, x) { // what the monitor shows
        var e = x.e, z = e.s * A.doc.view.scale, m = A.w2s(L.map(e)(0, 84)), w = 598 * z, hh = 345 * z, s = x.sys, J = S.JOBS[job()]; if (w < 60) return;
        c.save(); c.translate(m.x, m.y); c.rotate(-(e.rot || 0)); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#dfe9f5';
        var font = function (k, b) { c.font = (b ? '600 ' : '') + Math.max(6, k * z) + 'px "Segoe UI", Roboto, sans-serif'; };
        if (!x.signal) { font(30); c.fillStyle = '#7b8696'; c.fillText('No signal', 0, 0); c.restore(); return; }
        var ai = job() === 'ai', big = ai ? s.words.toFixed(s.words < 10 ? 1 : 0) : String(Math.round(x.shows)); font(24); c.fillText(J.name, 0, -hh * 0.36); font(84, true); c.fillStyle = '#5dff9b'; c.fillText(big, 0, -hh * 0.12); font(22); c.fillStyle = '#9fb2c8'; c.fillText(ai ? 'word pieces a second' : 'pictures a second', 0, hh * 0.08);
        [['CPU', s.u.cpu, '#5b9bff'], ['GPU', s.gpu ? s.u.gpu : 0, '#34c759'], ['RAM', s.u.ram, '#ffb020']].forEach(function (b, i) { var y = hh * (0.2 + i * 0.1); c.textAlign = 'left'; font(16); c.fillStyle = '#9fb2c8'; c.fillText(b[0], -w * 0.38, y); c.fillStyle = '#1c2d44'; c.fillRect(-w * 0.27, y - hh * 0.025, w * 0.62, hh * 0.05); c.fillStyle = b[2]; c.fillRect(-w * 0.27, y - hh * 0.025, w * 0.62 * b[1], hh * 0.05); });
        c.restore();
    }
    var over = L.overlay;
    L.overlay = function (c) {
        over.apply(this, arguments); if (!A.doc || !X.any()) return; if (!L.sim()) L.clearTags();
        var o = run || view || (view = gather()), px = A.doc.view.scale, flow = A.settings.compFlow !== false; if (!o.links) o.links = links(o);
        c.save(); c.lineCap = c.lineJoin = 'round'; c.setLineDash([]);
        o.links.forEach(function (l) {
            var r = l.pts || (l.pts = route(l)), rate = run ? l.rate() : 0; if (l.off) { c.strokeStyle = '#0d1014'; c.lineWidth = Math.max(2, 7 * px); poly(c, r); c.stroke(); c.strokeStyle = '#5a6b80'; c.lineWidth = Math.max(1, 4 * px); poly(c, r); c.stroke(); }
            if (!flow || rate < 1e5) return; var n = Math.round(S.clamp(Math.log10(rate) - 5, 1, 7)), z = Math.max(1.6, Math.min(4, 3.2 * px)); // more dots, more data: each dot is ten times as much
            c.fillStyle = '#5ce1ff'; for (var i = 0; i < n; i++) { var s = A.w2s(along(r, (i / n + run.time * 0.55) % 1)); c.beginPath(); c.arc(s.x, s.y, z, 0, TAU); c.fill(); }
        });
        if (run) {
            o.list.forEach(function (x) {
                if (x.k === 'monitor' && x.on) screen(c, x);
                if (x.k === 'casefan' && x.rpm > 50 && flow) { var w = L.map(x.e); c.strokeStyle = 'rgba(150,200,255,0.55)'; c.lineWidth = Math.max(1, 1.6 * px); for (var i = 0; i < 5; i++) { var t = (run.time * x.rpm / 1200 * 0.9 + i * 0.37) % 1, a = A.w2s(w(-20 - t * 70, -40 + i * 20)), b = A.w2s(w(-38 - t * 70, -40 + i * 20)); c.globalAlpha = 1 - t; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); } c.globalAlpha = 1; }
            });
            if (A.settings.elecRead) o.list.forEach(function (x) {
                var e = x.e, big = Math.max(M[x.k].w, M[x.k].h) * e.s * px, picked = A.doc.sel.indexOf(e.id) >= 0, small = x.k === 'ram' || x.k === 'cooler' || x.k === 'casefan'; if (!picked && big < (small ? 230 : x.k === 'cpu' ? 24 : 40)) return;
                var t = X.lines(e); if (!t) return; var b = L.corners(e).map(A.w2s), ys = b.map(function (q) { return q.y; }), lo = Math.max.apply(null, ys), hi = Math.min.apply(null, ys); L.tag(c, (b[0].x + b[2].x) / 2, lo + 6, t, hi);
            });
        }
        c.restore();
    };

    // ---------- settings ----------
    X.info = function (e, info, p) {
        var k = e.kind, x = st(e), T = x && x.T ? x.T : room();
        if (k === 'cpu') {
            var n = S.cpuPower(p, 1, 1, 350), fl = S.cpuFlops(p, p.ghz), J = n.watts / fl; info('Power at full work', W_(n.watts)); info('Top speed', si(fl, 'FLOPS')); info('Energy per calculation', si(J, 'J')); info('Least nature allows', S.landauer(T).toExponential(1) + ' J a bit'); info('That is', Math.round(J / 64 / S.landauer(T)).toLocaleString() + ' times more'); info('Light travels', Math.round(299.792 / p.ghz) + ' mm in one clock');
        }
        if (k === 'gpu') { var G1 = S.gpuFlops(p, 1); info('Top speed', si(G1, 'FLOPS')); info('Energy per calculation', si(p.watts / G1, 'J')); info('AI model of 8 GB', Math.round(S.tokens(p, 1, 8e9)) + ' word pieces/s'); if (x && x.on) info('Power from', x.starved ? 'the slot only (75 W)' : 'slot and cable'); }
        if (k === 'ram') { info('Moves', +(S.ramSpeed(p) / 1e9).toPrecision(3) + ' GB/s'); info('First answer after', S.ramDelay(p).toFixed(1) + ' ns'); info('Bits it holds', (p.gb * 8.59e9).toExponential(2)); }
        if (DISK[k]) { info('Finds data in', si(S.seek(p), 's')); info('Finds a second', Math.round(1 / S.seek(p)).toLocaleString()); info('Loads 50 GB in', S.FILE / p.read / 1e6 < 120 ? (S.FILE / p.read / 1e6).toFixed(1) + ' s' : (S.FILE / p.read / 6e7).toFixed(1) + ' min'); if (p.rpm) info('Half a turn takes', (30000 / p.rpm).toFixed(1) + ' ms'); }
        if (k === 'psu') { info('Heat at half load', W_(S.psuIn(p, p.watts / 2) - p.watts / 2)); info('Most current out', si(p.watts / 12, 'A')); }
        if (k === 'cooler') { info('Heat resistance', S.coolerR(p).toFixed(2) + ' K/W'); info('Warms by', Math.round(125 * S.coolerR(p)) + ' \u00b0C at 125 W'); }
        if (k === 'casefan' || k === 'cooler') { info('Noise', Math.round(S.fanNoise(p.rpm)) + ' dB'); info('Power', W_(S.fanPower(p.rpm))); }
        if (k === 'casefan') info('Moves', Math.round(S.fanFlow(p.rpm) * 1000) + ' liters/s');
        if (k === 'monitor') { info('Picture data', +(pixels(p) * 24 * p.hz / 1e9).toPrecision(3) + ' Gbit/s'); info('A new picture every', (1000 / p.hz).toFixed(1) + ' ms'); }
        if (k === 'rack') { var R = p.servers * p.watts; info('At full work', W_(R)); info('Like space heaters', String(+(R / 1500).toPrecision(2))); info('Cold air it needs', +(R / (1.2 * 1005 * 12)).toPrecision(2) + ' m\u00b3/s'); }
        var t = x && X.lines(e); if (t) info('Now', t.join(', '));
    };
    var jobs = function () { return Object.keys(S.JOBS).map(function (k) { return [k, S.JOBS[k].name]; }); };
    X.worldRows = function (r) { if (!X.any()) return; r.group('Computing', [r.row('Workload', r.sel(jobs(), job(), function (v) { P.world().compJob = v; A.changed(); A.emit('sim'); }))]); };
    A.define('COMPJOB', ['WORKLOAD'], function () {
        var b = document.querySelector('.Ribbon [data-cmd=COMPJOB]') || document.querySelector('[data-cmd=COMPJOB]'); if (!b) return;
        A.ui.menu(b, jobs().map(function (j) { return { label: j[1], checked: j[0] === job(), fn: function () { P.world().compJob = j[0]; A.toast('Workload: ' + j[1].toLowerCase()); A.emit('sim'); A.ui.renderProps(); A.redraw(); } }; }));
    }, { instant: true, label: 'Computer workload' });
    A.define('COMPFLOW', [], function () { A.settings.compFlow = A.settings.compFlow === false; A.saveSettings(); A.emit('sim'); A.redraw(); }, { instant: true, label: 'Data flow' });
    A.on('sim', function () { document.querySelectorAll('[data-cmd=COMPFLOW]').forEach(function (b) { b.classList.toggle('On', A.settings.compFlow !== false); }); });
    A.define('COMPPARTS', ['COMPUTER', 'COMPUTING'], function () {
        L.gallery(L.shownButton('compparts'), 'compparts', 'Computer parts', 'Pick a part, then tap where it goes. Parts click into place on a motherboard. Join + and \u2212 with Wire.', A.COMP_GROUPS.map(function (g) { return { name: g, items: KINDS.filter(function (k) { return M[k].group === g; }).map(function (k) { return { cmd: 'ELECPLACE', arg: k, name: M[k].name, note: M[k].note, pic: A.elecSvg(k, 46) }; }) }; }));
    }, { instant: true, label: 'Computer parts' });
    A.define('COMPSETS', [], function () {
        L.gallery(L.shownButton('compsets'), 'compsets', 'Ready-made computers', 'Tap one, tap where it goes, then press Play.', [{ wide: true, items: Object.keys(L.SETS).filter(function (k) { return L.SETS[k].comp; }).map(function (k) { var s = L.SETS[k]; return { cmd: 'ELECSET', arg: k, name: s.name, note: s.note, pic: A.elecSvg(s.icon, 46) }; }) }]);
    }, { instant: true, label: 'Ready-made computers' });

    // ---------- ready-made models, in real millimetres ----------
    var fat = { area: 6 }, T = function (e, k) { return L.terminals(e)[k]; };
    function board(s, x, y, has) { // a motherboard with parts in its slots
        var b = s.part('mobo', x, y), n = {}; has.forEach(function (k) { var i = n[k] = (n[k] || 0) + 1, q = SLOTS.filter(function (l) { return l[0] === k; })[i - 1]; b[k] = s.part(k, x + q[1], y + q[2], null, q[3]); }); return b;
    }
    function bench(s, has, params) { // outlet, power supply and an open motherboard on a table
        var o = s.part('outlet', -400, 60), p = s.part('psu', -210, -70, params), b = board(s, 90, 0, has), a = s.rel(T(o, 0)), z = s.rel(T(o, 1)), l = s.rel(T(p, 0)), n = s.rel(T(p, 1)), u = s.rel(T(p, 2)), v = s.rel(T(p, 3)), c = s.rel(T(b, 0)), d = s.rel(T(b, 1));
        s.wire([T(o, 0), [a[0], l[1]], T(p, 0)]); s.wire([T(o, 1), [z[0], n[1]], T(p, 1)]);
        s.wire([T(p, 2), [-105, u[1]], [-105, -205], [290, -205], [290, c[1]], T(b, 0)], fat); s.wire([T(p, 3), [-120, v[1]], [-120, -225], [265, -225], [265, d[1]], T(b, 1)], fat); return b;
    }
    Object.assign(L.SETS, {
        comppc: { comp: true, name: 'Gaming computer', note: 'A full tower with a screen', job: 'game', icon: 'gpu', build: function (s) {
            s.part('pccase', 0, 0); var b = board(s, -70, 60, ['cpu', 'cooler', 'ram', 'ram', 'm2', 'gpu']), g = b.gpu, p = s.part('psu', -130, -185), h = s.part('hdd', 164, -155), o = s.part('outlet', -400, 0), m = s.part('monitor', 650, 25);
            var f1 = s.part('casefan', 205, 160), f2 = s.part('casefan', 205, 30), f3 = s.part('casefan', -205, 130, null, 0), W = function (l) { s.wire(l, fat); }, r = function (e, k) { return s.rel(T(e, k)); };
            // wall power
            s.wire([T(o, 0), [-388, -170], T(p, 0)]); s.wire([T(o, 1), [-412, -200], T(p, 1)]); s.wire([[-388, -170], [-388, -285], [662, -285], T(m, 0)]); s.wire([[-412, -200], [-412, -305], [638, -305], T(m, 1)]);
            // 12 V: + and - run down beside the graphics card to the power supply
            W([T(b, 0), [111, 80], [111, -170], T(p, 2)]); W([T(b, 1), [107, 64], [107, -200], T(p, 3)]); W([T(g, 0), [r(g, 0)[0], 80]]); W([T(g, 1), [r(g, 1)[0], 64]]);
            W([T(h, 0), [r(h, 0)[0], -58], [111, -58]]); W([T(h, 1), [r(h, 1)[0], -46], [107, -46]]);
            W([T(f1, 0), [168, 120], [168, -58], [r(h, 0)[0], -58]]); W([T(f1, 1), [180, 110], [180, -46], [r(h, 1)[0], -46]]); W([T(f2, 0), [168, -10]]); W([T(f2, 1), [180, -20]]);
            var q = r(f3, 0), t = r(f3, 1); W([T(f3, 0), [q[0], q[1]], [q[0] - 1, q[1]], [q[0] - 1, 222], [75, 222], [75, 80]]); W([T(f3, 1), [t[0] - 5, t[1]], [t[0] - 5, 228], [95, 228], [95, 64]]);
        } },
        compbench: { comp: true, name: 'Open test bench', note: 'Processor, memory and SSD on a table', job: 'render', icon: 'mobo', build: function (s) { bench(s, ['cpu', 'cooler', 'ram', 'ram', 'm2']); } },
        comphot: { comp: true, name: 'No cooler', note: 'Watch a processor slow down and shut off', job: 'stress', icon: 'cpu', build: function (s) { bench(s, ['cpu', 'ram', 'ram']); } },
        compdisk: { comp: true, name: 'Storage race', note: 'M.2, SATA and hard drive load the same 50 GB', job: 'web', icon: 'hdd', build: function (s) {
            bench(s, ['cpu', 'cooler', 'ram', 'ram', 'm2']); var a = s.part('ssd', 400, -95), h = s.part('hdd', 540, -135), r = function (e, k) { return s.rel(T(e, k))[0]; };
            s.wire([T(h, 0), [r(h, 0), 0], [r(a, 0), 0], [290, 0]], fat); s.wire([T(a, 0), [r(a, 0), 0]], fat); s.wire([T(h, 1), [r(h, 1), -30], [r(a, 1), -30], [265, -30]], fat); s.wire([T(a, 1), [r(a, 1), -30]], fat);
        } },
        comprack: { comp: true, name: 'Data center rack', note: '20 servers, 2 m tall, 10 kilowatts of heat', job: 'ai', icon: 'rack', build: function (s) {
            var r = s.part('rack', 0, 0), o = s.part('outlet', -700, -500, { volts: 240, amps: 60 }), big = { area: 25 }; s.wire([T(o, 0), [-688, -1060], [-20, -1060], T(r, 0)], big); s.wire([T(o, 1), [-712, -1100], [20, -1100], T(r, 1)], big);
        } }
    });
    X.running = function () { return run; };
})(window.EdgeCAD, window.E);
