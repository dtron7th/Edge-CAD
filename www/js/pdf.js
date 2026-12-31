/* Xuan CAD PDF and printing (Output tab): puts the drawing on a sheet of paper, saves it as a PDF and prints it.
   The drawing is drawn once by the app's own renderer (A.drawEntity) into a recorder that only keeps the lines, fills and words.
   The preview and the PDF are both made from that recording, so they always match, and the PDF stays sharp at every size.
   A drawing is stored in millimetres, so a scale of 1:50 on the sheet is a real 1:50. */
(function (A, E) {
    'use strict';
    var UI = A.ui, h = UI.h, F = A.files, X = A.pdf = {}, TAU = Math.PI * 2, IN = 25.4, STORE = 'xuancad.pdf';
    var icon = function (n) { var s = h('span', { html: window.ICONS[n] || '' }); return s.firstChild || s; };

    // ================= paper =================
    var inch = function (id, name, w, t) { return { id: id, name: name, w: w * IN, h: t * IN, inch: true }; }, mm = function (id, w, t) { return { id: id, name: id, w: w, h: t }; };
    X.PAPERS = [
        ['US paper (ANSI)', [inch('letter', '8.5 \u00d7 11 in \u2013 Letter (ANSI A)', 8.5, 11), inch('legal', '8.5 \u00d7 14 in \u2013 Legal', 8.5, 14), inch('tabloid', '11 \u00d7 17 in \u2013 Tabloid (ANSI B)', 11, 17), inch('ansic', '17 \u00d7 22 in \u2013 ANSI C', 17, 22), inch('ansid', '22 \u00d7 34 in \u2013 ANSI D', 22, 34), inch('ansie', '34 \u00d7 44 in \u2013 ANSI E', 34, 44)]],
        ['Architectural (ARCH)', [inch('archa', '9 \u00d7 12 in \u2013 ARCH A', 9, 12), inch('archb', '12 \u00d7 18 in \u2013 ARCH B', 12, 18), inch('archc', '18 \u00d7 24 in \u2013 ARCH C', 18, 24), inch('archd', '24 \u00d7 36 in \u2013 ARCH D', 24, 36), inch('arche1', '30 \u00d7 42 in \u2013 ARCH E1', 30, 42), inch('arche', '36 \u00d7 48 in \u2013 ARCH E', 36, 48)]],
        ['Metric (ISO)', [mm('A5', 148, 210), mm('A4', 210, 297), mm('A3', 297, 420), mm('A2', 420, 594), mm('A1', 594, 841), mm('A0', 841, 1189)].map(function (p) { p.name = p.id + ' \u2013 ' + p.w + ' \u00d7 ' + p.h + ' mm'; return p; })]
    ];
    var paperOf = function (id) { var out = null; X.PAPERS.forEach(function (g) { g[1].forEach(function (p) { if (p.id === id) out = p; }); }); return out; };
    // the five places the drawing snaps to: how far across and how far down the space inside the margins (0, a half or 1)
    X.SNAPS = [['center', 'Center', 0.5, 0.5], ['tl', 'Top left', 0, 0], ['tr', 'Top right', 1, 0], ['bl', 'Bottom left', 0, 1], ['br', 'Bottom right', 1, 1]];
    var SCALES = [
        ['Size on the paper', [['fit', 'Fit to paper'], ['p75', '75% of the paper'], ['p50', '50% of the paper'], ['p25', '25% of the paper']]],
        ['Feet and inches', [[192, '1/16" = 1\'-0"'], [96, '1/8" = 1\'-0"'], [64, '3/16" = 1\'-0"'], [48, '1/4" = 1\'-0"'], [32, '3/8" = 1\'-0"'], [24, '1/2" = 1\'-0"'], [16, '3/4" = 1\'-0"'], [12, '1" = 1\'-0"'], [8, '1-1/2" = 1\'-0"'], [4, '3" = 1\'-0"']].map(function (s) { return ['f' + s[0], s[1]]; })],
        ['Ratio', [10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 25, 1 / 50, 1 / 100, 1 / 200, 1 / 500, 1 / 1000].map(function (k) { return ['r' + 1 / k, k >= 1 ? k + ':1' + (k === 1 ? ' (full size)' : '') : '1:' + Math.round(1 / k)]; })]
    ];
    var LINES = { thin: 8, normal: 4, thick: 2.5 }; // dots of the renderer in a millimetre of paper: its thinnest line is one dot
    var set = { paper: 'letter', way: 'auto', snap: 'center', scale: 'fit', margin: 12.7, what: 'all', color: 'color', v: 2, lines: 'normal', w: 8.5, h: 11 };
    try { var old = JSON.parse(localStorage.getItem(STORE) || '{}'); if (old.v !== 2) delete old.color; ['paper', 'margin', 'color', 'lines', 'snap', 'w', 'h'].forEach(function (k) { if (typeof old[k] === typeof set[k]) set[k] = old[k]; }); } catch (e) { /* storage blocked: starts with the usual settings */ }
    if (set.paper !== 'custom' && !paperOf(set.paper)) set.paper = 'letter'; if (!LINES[set.lines]) set.lines = 'normal'; if (!X.SNAPS.some(function (s) { return s[0] === set.snap; })) set.snap = 'center';
    var keep = function () { try { localStorage.setItem(STORE, JSON.stringify(set)); } catch (e) { /* kept until the app closes */ } };

    // ================= what was added on the sheet: moved and turned drawings, text and labels (pdf-notes.js) =================
    var NT = A.pdfNotes, ser = A.serialize, load = A.loadInto, sheetOf = function () { var d = A.doc; return d.sheet || (d.sheet = { notes: [], moves: {}, next: 1 }); };
    A.serialize = function (d) { var o = ser(d), t = (d || A.doc).sheet; if (t && (t.notes.length || Object.keys(t.moves).length)) o.sheet = JSON.parse(JSON.stringify(t)); return o; };
    A.loadInto = function (d, data) { load(d, data); d.sheet = data && data.sheet ? NT.cleanSheet(data.sheet) : undefined; };

    // ================= the recorder: looks like a canvas, keeps what is drawn =================
    var pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    function colorOf(v) { // any CSS color to [r, g, b, a]
        if (typeof v !== 'string') return null; pen.fillStyle = '#000'; pen.fillStyle = v; var s = pen.fillStyle, m;
        if (s[0] === '#') { var n = parseInt(s.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255, 1]; }
        m = s.match(/[\d.]+/g); return m ? [+m[0], +m[1], +m[2], m[3] == null ? 1 : +m[3]] : null;
    }
    function Recorder(black) { this.ops = []; this.black = black; this.p = []; this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.part = false; Object.assign(this, { strokeStyle: '#000', fillStyle: '#000', lineWidth: 1, globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif', textAlign: 'left', textBaseline: 'alphabetic', globalCompositeOperation: 'source-over', d: [] }); }
    var KEEP = ['strokeStyle', 'fillStyle', 'lineWidth', 'globalAlpha', 'lineCap', 'lineJoin', 'font', 'textAlign', 'textBaseline', 'globalCompositeOperation', 'd', 'm'], R = Recorder.prototype;
    R.save = function () { var s = {}, me = this; KEEP.forEach(function (k) { s[k] = me[k]; }); this.stack.push(s); this.ops.push({ k: 'q' }); };
    R.restore = function () { var s = this.stack.pop(); if (!s) return; Object.assign(this, s); this.ops.push({ k: 'Q' }); };
    R.transform = function (a, b, c, d, e, f) { var m = this.m; this.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
    R.translate = function (x, y) { this.transform(1, 0, 0, 1, x, y); };
    R.rotate = function (a) { var c = Math.cos(a), s = Math.sin(a); this.transform(c, s, -s, c, 0, 0); };
    R.scale = function (x, y) { this.transform(x, 0, 0, y, 0, 0); };
    R.at = function (x, y) { var m = this.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
    R.grow = function () { var m = this.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); };
    R.beginPath = function () { this.p = []; };
    R.moveTo = function (x, y) { this.p.push(['M'].concat(this.at(x, y))); };
    R.lineTo = function (x, y) { this.p.push([this.p.length ? 'L' : 'M'].concat(this.at(x, y))); };
    R.bezierCurveTo = function (a, b, c, d, x, y) { if (!this.p.length) this.moveTo(a, b); this.p.push(['C'].concat(this.at(a, b), this.at(c, d), this.at(x, y))); this.q = [x, y]; };
    R.quadraticCurveTo = function (a, b, x, y) { if (!this.p.length) this.moveTo(a, b); this.p.push(['V'].concat(this.at(a, b), this.at(x, y))); };
    R.closePath = function () { if (this.p.length) this.p.push(['Z']); };
    R.rect = function (x, y, w, t) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + t); this.lineTo(x, y + t); this.closePath(); };
    R.roundRect = function (x, y, w, t, r) {
        r = Math.min(+(r && r.length ? r[0] : r) || 0, Math.abs(w) / 2, Math.abs(t) / 2); if (!(r > 0)) { this.rect(x, y, w, t); return; }
        this.moveTo(x + r, y); this.arc(x + w - r, y + r, r, -TAU / 4, 0); this.arc(x + w - r, y + t - r, r, 0, TAU / 4); this.arc(x + r, y + t - r, r, TAU / 4, TAU / 2); this.arc(x + r, y + r, r, TAU / 2, TAU * 0.75); this.closePath();
    };
    R.arc = function (x, y, r, a, b, back) { this.ellipse(x, y, r, r, 0, a, b, back); };
    R.ellipse = function (x, y, rx, ry, rot, a, b, back) {
        var d = b - a, c = Math.cos(rot), s = Math.sin(rot), me = this;
        if (!back) { if (d >= TAU) d = TAU; else if (d < 0) d = TAU - (-d % TAU); } else { if (-d >= TAU) d = -TAU; else if (d > 0) d = -(TAU - d % TAU); }
        var at = function (u, v) { u *= rx; v *= ry; return me.at(x + u * c - v * s, y + u * s + v * c); };
        this.p.push([this.p.length ? 'L' : 'M'].concat(at(Math.cos(a), Math.sin(a))));
        var n = Math.ceil(Math.abs(d) / (TAU / 8)), t = n && d / n, k = 4 / 3 * Math.tan(t / 4);
        for (var i = 0; i < n; i++) { var p = a + i * t, q = p + t, c0 = Math.cos(p), s0 = Math.sin(p), c1 = Math.cos(q), s1 = Math.sin(q); this.p.push(['C'].concat(at(c0 - k * s0, s0 + k * c0), at(c1 + k * s1, s1 - k * c1), at(c1, s1))); }
    };
    R.setLineDash = function (d) { this.d = (d || []).slice(); };
    R.getLineDash = function () { return this.d.slice(); };
    // colors stay as they are. Only near-white lines and words turn black, because the paper is white.
    // black and white: lines and words are black, and filled shapes keep their light and dark as grays
    R.ink = function (v, fill) {
        var c = colorOf(v); if (!c) return null; var a = c[3] * this.globalAlpha, l = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255, area = fill && (this.area || this.part); if (!(a > 0.003)) return null;
        if (!this.part && !area && l > 0.9 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 30) c = [0, 0, 0];
        else if (this.black) { var g = area ? Math.round(l * 255) : l > 0.92 ? 255 : 0; c = [g, g, g]; }
        return { c: [c[0], c[1], c[2]], a: Math.min(1, a) };
    };
    R.stroke = function () { var i = this.ink(this.strokeStyle), g = this.grow(); if (i && this.p.length && this.globalCompositeOperation === 'source-over') this.ops.push({ k: 'S', p: this.p.slice(), c: i.c, a: i.a, w: this.lineWidth * g, d: this.d.map(function (x) { return x * g; }), cap: this.lineCap, join: this.lineJoin }); };
    R.fill = function (rule) { var i = this.ink(this.fillStyle, true); if (i && this.p.length && this.globalCompositeOperation === 'source-over') this.ops.push({ k: 'F', p: this.p.slice(), c: i.c, a: i.a, eo: rule === 'evenodd' }); };
    R.clip = function (rule) { this.ops.push({ k: 'W', p: this.p.slice(), eo: rule === 'evenodd' }); };
    R.fillRect = function (x, y, w, t) { var p = this.p; this.p = []; this.rect(x, y, w, t); this.fill(); this.p = p; };
    R.strokeRect = function (x, y, w, t) { var p = this.p; this.p = []; this.rect(x, y, w, t); this.stroke(); this.p = p; };
    R.measureText = function (s) { pen.font = this.font; return pen.measureText(s); };
    R.fillText = function (s, x, y) {
        s = String(s); var i = this.ink(this.fillStyle), z = /([\d.]+)px/.exec(this.font); if (!i || !s.trim() || !z || this.globalCompositeOperation !== 'source-over') return; z = +z[1];
        pen.font = this.font.replace(z + 'px', '100px'); var w = pen.measureText(s).width * z / 100, b = this.textBaseline, al = this.textAlign;
        x -= al === 'center' ? w / 2 : al === 'right' || al === 'end' ? w : 0; y += (b === 'middle' ? 0.34 : b === 'top' || b === 'hanging' ? 0.9 : b === 'bottom' ? -0.21 : 0) * z;
        var m = this.m, q = this.at(x, y); this.ops.push({ k: 'T', s: s, m: [m[0], m[1], m[2], m[3], q[0], q[1]], z: z, w: w, c: i.c, a: i.a, b: /bold|[6-9]00/.test(this.font.split('px')[0]) });
    };
    // pictures under the drawing; the glows that some parts draw as pictures have no width of their own here
    R.drawImage = function (im, x, y, w, t) { if (!(im instanceof HTMLImageElement) || arguments.length !== 5 || !(this.globalAlpha > 0.003)) return; var m = this.m, q = this.at(x, y); this.ops.push({ k: 'I', im: im, m: [m[0], m[1], m[2], m[3], q[0], q[1]], w: w, h: t, a: Math.min(1, this.globalAlpha), g: this.black }); };
    ['strokeText', 'clearRect', 'setTransform', 'resetTransform', 'putImageData'].forEach(function (k) { R[k] = function () { /* not part of a drawing on paper */ }; });
    R.createRadialGradient = R.createLinearGradient = function () { return { addColorStop: function () { /* glows are left out: they need light, not ink */ } }; }; R.createPattern = function () { return null; };

    // ================= what goes on the paper =================
    // the separate drawings: shapes that touch, nearly touch or are in one group belong together; words go with the nearest one
    var plans = [], planOf = {}, hid = {}, marked = [], note = null; // note: the text or label that is picked
    var on = function (e) { return !hid[e.id]; }, some = function () { return Object.keys(hid).length > 0; };
    function findPlans() {
        var all = A.extents(); plans = []; planOf = {}; if (!all) return; var gap = Math.max(all.x2 - all.x1, all.y2 - all.y1) * 0.01, items = [], words = [], up = [], byGroup = {};
        A.doc.ents.forEach(function (e) { if (!A.visible(e)) return; var b = E.bbox(e); if (![b.x1, b.y1, b.x2, b.y2].every(isFinite)) return; (e.type === 'text' ? words : items).push({ e: e, b: b }); });
        var root = function (i) { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, join = function (a, b) { up[root(a)] = root(b); };
        items.sort(function (a, b) { return a.b.x1 - b.b.x1; }); items.forEach(function (o, i) { up[i] = i; var g = o.e.group; if (g) { if (byGroup[g] == null) byGroup[g] = i; else join(i, byGroup[g]); } });
        var live = []; items.forEach(function (o, i) { live = live.filter(function (k) { return items[k].b.x2 + gap >= o.b.x1; }); live.forEach(function (k) { var q = items[k].b; if (q.y1 - gap <= o.b.y2 && q.y2 + gap >= o.b.y1) join(i, k); }); live.push(i); });
        var by = {}, grow = function (p, o) { p.l.push(o.e); p.b = { x1: Math.min(p.b.x1, o.b.x1), y1: Math.min(p.b.y1, o.b.y1), x2: Math.max(p.b.x2, o.b.x2), y2: Math.max(p.b.y2, o.b.y2) }; };
        items.forEach(function (o, i) { var k = root(i); if (!by[k]) plans.push(by[k] = { l: [], b: o.b }); grow(by[k], o); });
        var core = plans.map(function (p) { return p.b; });
        words.forEach(function (o) {
            var best = -1, bd = gap * 8, i; core.forEach(function (q, k) { var d = Math.hypot(Math.max(0, q.x1 - o.b.x2, o.b.x1 - q.x2), Math.max(0, q.y1 - o.b.y2, o.b.y1 - q.y2)); if (d < bd) { bd = d; best = k; } });
            i = best < 0 ? plans.push({ l: [], b: o.b }) - 1 : best; grow(plans[i], o);
        });
        plans.sort(function (a, b) { return a.b.x1 - b.b.x1 || b.b.y2 - a.b.y2; });
        plans.forEach(function (p, i) {
            p.key = Infinity; p.l.forEach(function (e) { planOf[e.id] = p; p.key = Math.min(p.key, e.id); });
            var t = null; p.l.forEach(function (e) { if (e.type === 'text' && e.text && (!t || e.h > t.h)) t = e; }); var g = p.l[0].group, one = g && p.l.every(function (e) { return e.group === g; }) && A.group(g);
            p.name = p.l.every(function (e) { return e.human; }) ? 'Person' : t ? String(t.text).trim().slice(0, 40) : one ? one.name : 'Drawing ' + (i + 1);
        });
    }
    var isOn = function (p) { return p.l.some(on); };
    function keepPlans(list) { hid = {}; if (list.length && list.length < plans.length) plans.forEach(function (p) { if (list.indexOf(p) < 0) p.l.forEach(function (e) { hid[e.id] = 1; }); }); marked = []; note = null; props(); changed(); listPlans(); }
    function listPlans() { // one row for each drawing, with a small picture of it
        if (!win) return; ui.plans.hidden = plans.length < 2 || set.what !== 'all'; var box = ui.plans.querySelector('.Pdf_Plans'); box.textContent = ''; if (ui.plans.hidden) return;
        ui.plans.querySelector('.AI_Link').hidden = !some();
        plans.forEach(function (p) {
            var yes = isOn(p); if (!p.pic) { var c = p.pic = h('canvas', { width: 96, height: 68 }), w = Math.max(p.b.x2 - p.b.x1, 1e-6), t = Math.max(p.b.y2 - p.b.y1, 1e-6), k = Math.min(88 / w, 60 / t), x = c.getContext('2d'), mine = {}; p.l.forEach(function (e) { mine[e.id] = 1; }); x.translate((96 - w * k) / 2, (68 - t * k) / 2); try { replay(x, record(p.b, k, 1, function (e) { return mine[e.id]; })); } catch (e) { /* no small picture then */ } }
            box.appendChild(h('button', { class: yes ? 'On' : '', role: 'checkbox', 'aria-checked': String(yes), title: yes ? 'Leave it out' : 'Put it on the paper', onclick: function () { var l = plans.filter(function (q) { return q === p ? !yes : isOn(q); }); if (!l.length) { A.toast('Keep at least one drawing on the paper', 'warn'); return; } keepPlans(l); } }, [p.pic, h('span', { text: p.name }), h('i')]));
        });
    }
    // where a moved and turned drawing is. World: millimetres of the drawing, y up. Paper: millimetres from the top left corner, y down
    var RAD = Math.PI / 180, STILL = { x: 0, y: 0, a: 0 }, moveOf = function (p) { return (set.what === 'all' && p && A.doc.sheet && A.doc.sheet.moves[p.key]) || STILL; }, mid = function (b) { return { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 }; };
    var planBy = function (key) { return key == null ? null : plans.filter(function (p) { return p.key === key; })[0] || null; };
    function shift(p, q, back) { // a place of drawing p to where it is after the move, or back
        var m = moveOf(p); if (m === STILL) return q; var c = mid(p.b), a = m.a * RAD, k = Math.cos(a), n = Math.sin(a), x, y;
        if (back) { x = q.x - c.x - m.x; y = q.y - c.y - m.y; return { x: c.x + x * k + y * n, y: c.y - x * n + y * k }; } x = q.x - c.x; y = q.y - c.y; return { x: c.x + m.x + x * k - y * n, y: c.y + m.y + x * n + y * k };
    }
    var toPaper = function (l, q, p) { q = p ? shift(p, q) : q; return { x: l.x + (q.x - l.b.x1) * l.s, y: l.y + (l.b.y2 - q.y) * l.s }; };
    var toWorld = function (l, q, p) { q = { x: l.b.x1 + (q.x - l.x) / l.s, y: l.b.y2 - (q.y - l.y) / l.s }; return p ? shift(p, q, true) : q; };
    function planBox(l, p) { var c = toPaper(l, mid(p.b), p), w = (p.b.x2 - p.b.x1) * l.s, t = (p.b.y2 - p.b.y1) * l.s, a = moveOf(p).a * RAD, k = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a)); return { c: c, w: w, t: t, a: a, W: w * k + t * n, T: w * n + t * k }; }
    function planAt(l, x, y) { // the drawing under a place of the paper, the smallest when they overlap
        if (set.what !== 'all') return null; var pad = 8 / (px * l.s), size = function (p) { return (p.b.x2 - p.b.x1) * (p.b.y2 - p.b.y1); };
        return plans.filter(function (p) { if (!isOn(p)) return false; var q = toWorld(l, { x: x, y: y }, p); return q.x > p.b.x1 - pad && q.x < p.b.x2 + pad && q.y > p.b.y1 - pad && q.y < p.b.y2 + pad; }).sort(function (a, b) { return size(a) - size(b); })[0] || null;
    }
    // text and labels: the ones of a drawing that is left out are left out too; loose text stays on the sheet when the paper changes
    var shown = function (n) { var p = planBy(n.on); return !p || isOn(p); };
    var placeOf = function (l) { return function (q, n) { var p = planBy(n.on), v = toPaper(l, q, p); if (!p && n.k === 'text') { v.x = Math.max(l.m, Math.min(l.W - l.m - 5, v.x)); v.y = Math.max(l.m, Math.min(l.H - l.m - n.size * 0.35, v.y)); } return v; }; };
    function noteOps(l) { var out = []; (A.doc.sheet ? A.doc.sheet.notes : []).forEach(function (n) { if (shown(n)) out = out.concat(NT.draw(n, placeOf(l), set.color === 'black').ops); }); return out; }
    function noteAt(l, x, y) {
        var list = A.doc.sheet ? A.doc.sheet.notes : [], pad = 8 / px; for (var i = list.length - 1; i >= 0; i--) {
            var n = list[i]; if (!shown(n)) continue; var g = NT.draw(n, placeOf(l)), dx = x - g.c.x, dy = y - g.c.y, k = Math.cos(g.a), v = Math.sin(g.a), u = dx * k + dy * v, w = dy * k - dx * v, bw = g.box ? g.box.w : g.w, bt = g.box ? g.box.t : g.t;
            if (Math.abs(u) < bw / 2 + pad && Math.abs(w) < bt / 2 + pad) return { n: n, part: 'body' };
            for (var j = 1; j < g.path.length; j++) { var a = g.path[j - 1], b = g.path[j], L2 = Math.pow(b.x - a.x, 2) + Math.pow(b.y - a.y, 2) || 1, t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / L2)); if (Math.hypot(x - a.x - t * (b.x - a.x), y - a.y - t * (b.y - a.y)) < pad) return { n: n, part: 'body' }; }
        } return null;
    }
    // ---------- changes, with their own Undo ----------
    var past = [], future = [], last = { k: '', t: 0 }, quiet = false, snap = function () { return JSON.stringify(sheetOf()); };
    function edit(name, fn) { // name: changes of one kind right after each other are one step
        var now = Date.now(); if (!name || name !== last.k || now - last.t > 1500) { past.push(snap()); if (past.length > 100) past.shift(); } last = { k: name, t: now }; future = []; fn(); saved();
    }
    function saved() { rec = null; quiet = true; try { A.changed(); } finally { quiet = false; } paint(); tools(); }
    function back1(from, to) { if (!from.length) return; to.push(snap()); A.doc.sheet = NT.cleanSheet(JSON.parse(from.pop())); last.k = ''; note = note && A.doc.sheet.notes.filter(function (n) { return n.id === note.id; })[0] || null; saved(); props(); }
    function choose(n) { note = n || null; if (n) marked = []; last.k = ''; props(); paint(); }
    function choosePlans(l) { marked = l; note = null; last.k = ''; props(); paint(); }
    function setMove(p, m) { var t = sheetOf(), a = ((m.a + 180) % 360 + 360) % 360 - 180; a = Math.abs(a) < 0.01 ? 0 : +a.toFixed(2); if (!a && Math.abs(m.x) < 1e-6 && Math.abs(m.y) < 1e-6) delete t.moves[p.key]; else t.moves[p.key] = { x: m.x, y: m.y, a: a }; }
    function resize(fn) { // other paper: text and labels grow or shrink with the drawing, in the Undo steps too
        var a = layout(), b, k; fn(); b = layout(); k = a && b ? b.s / a.s : 1; if (Math.abs(k - 1) > 1e-3 && A.doc.sheet && A.doc.sheet.notes.length) {
            var by = function (t) { var v = function (o, q) { o[q] = +(o[q] * k).toPrecision(4); }; t.notes.forEach(function (n) { v(n, 'size'); if (n.k === 'label') { v(n.arrow, 'size'); v(n.line, 'w'); v(n.circle, 'w'); v(n.circle, 'room'); } }); return t; }, old = function (j) { return JSON.stringify(by(JSON.parse(j))); };
            by(A.doc.sheet); past = past.map(old); future = future.map(old); saved(); props();
        } changed();
    }
    function removeNote() { var n = note; if (!n) return; edit('', function () { var t = sheetOf(); t.notes = t.notes.filter(function (o) { return o !== n; }); }); choose(null); }
    function copyNote() { var n = note, l = layout(), c; if (!n) return; edit('', function () { var t = sheetOf(), by = 14 / px, pl = planBy(n.on), to = function (q) { var v = toPaper(l, q, pl); return toWorld(l, { x: v.x + by, y: v.y + by }, pl); }; c = JSON.parse(JSON.stringify(n)); c.id = t.next++; c.p = to(n.p); t.notes.push(c); }); choose(c); }
    // ---------- the yellow part of the panel: what the picked thing can have ----------
    function props(focus) {
        if (!win) return; var box = ui.props, words = null; box.textContent = ''; box.hidden = !note && !marked.length;
        if (note) words = NT.props(box, note, edit, copyNote, removeNote);
        else if (marked.length) { var l = marked, m = moveOf(l[0]); NT.planProps(box, l.length === 1 ? l[0].name : l.length + ' drawings', m, edit, function (v, fixed) { l.forEach(function (p) { var o = moveOf(p); setMove(p, { x: o.x, y: o.y, a: fixed ? v : o.a + v }); }); if (!fixed) props(); }, function () { l.forEach(function (p) { delete sheetOf().moves[p.key]; }); props(); }); }
        if (!box.hidden) box.scrollIntoView({ block: focus || box.offsetHeight > ui.side.clientHeight ? 'start' : 'nearest' }); if (focus && words) { words.focus({ preventScroll: true }); words.select(); }
    }
    // ---------- the tools ----------
    var tool = 'select', HINT = { select: 'Tap a drawing, text or label to pick it. Drag to move it.', move: 'Drag a drawing to move only that one.', rotate: 'Drag around a drawing or a text to turn it. It snaps every 15\u00b0.', text: 'Tap the paper where the text goes.', label: 'Press on the thing to label, then drag to where the words go.' };
    function use(t) { tool = t; if ((t === 'move' || t === 'rotate') && set.what !== 'all') A.toast('Set What to print to Whole drawing to move or turn one drawing', 'warn'); tools(); paint(); }
    function tools() { if (!win) return; mark(ui.tools, tool); ui.undo.disabled = !past.length; ui.redo.disabled = !future.length; stage.dataset.tool = tool; ui.hint.textContent = HINT[tool]; ui.hint.hidden = tool === 'select'; }
    var like = {}; // the look of the last text and label, for the next one on the same paper
    function addNote(k, l, at, to) {
        var pl = planAt(l, at.x, at.y), f = Math.max(1, Math.min(l.W, l.H) / 215.9), key = k + Math.round(Math.min(l.W, l.H)), n;
        edit('', function () { var t = sheetOf(); n = NT.clean(Object.assign(JSON.parse(JSON.stringify(like[key] || {})), { k: k, id: t.next++, on: pl ? pl.key : null, text: k === 'label' ? 'Label' : 'Text', a: 0, p: toWorld(l, to || at, pl), tip: toWorld(l, at, pl) }), f); t.notes.push(n); like.key = key; });
        use('select'); choose(n); props(true);
    }
    var turnGap = 30; // pixels from the box to the handle that turns it
    function showMarks(l) { // blue boxes around what is picked, with the handles
        sheet.querySelectorAll('.Pdf_Mark, .Pdf_Dot').forEach(function (b) { b.remove(); }); if (set.what !== 'all') marked = []; marked = marked.filter(function (p) { return plans.indexOf(p) >= 0 && isOn(p); });
        var frame = function (c, w, t, a, turn) { var x = w * px + 10, y = t * px + 10; sheet.appendChild(h('div', { class: 'Pdf_Mark', style: 'left:' + (c.x * px - x / 2) + 'px;top:' + (c.y * px - y / 2) + 'px;width:' + x + 'px;height:' + y + 'px;transform:rotate(' + a + 'rad)' }, turn ? [h('i')] : [])); };
        marked.forEach(function (p) { var b = planBox(l, p); frame(b.c, b.w, b.t, -b.a, true); });
        if (note && shown(note)) { var g = NT.draw(note, placeOf(l)); frame(g.c, g.box ? g.box.w : g.w, g.box ? g.box.t : g.t, g.a, note.k === 'text'); if (g.tip) sheet.appendChild(h('div', { class: 'Pdf_Dot', style: 'left:' + g.tip.x * px + 'px;top:' + g.tip.y * px + 'px' })); }
        ui.pick.hidden = !marked.length; ui.pick.firstChild.textContent = marked.length === 1 ? marked[0].name : marked.length + ' drawings';
        ui.pick.querySelectorAll('.Button').forEach(function (b) { b.hidden = marked.length >= plans.filter(isOn).length; });
    }
    function handleAt(l, x, y) { // a turning handle or the tip of a label
        var near = 20 / px, top = function (c, t, a) { var d = t / 2 + (5 + turnGap) / px; return { x: c.x + Math.sin(a) * d, y: c.y - Math.cos(a) * d }; }, hit = function (q) { return Math.hypot(q.x - x, q.y - y) < near; };
        if (note && shown(note)) { var g = NT.draw(note, placeOf(l)); if (g.tip && hit(g.tip)) return { k: 'tip' }; if (note.k === 'text' && hit(top(g.c, g.t, g.a))) return { k: 'turn', c: g.c }; }
        for (var i = 0; i < marked.length; i++) { var b = planBox(l, marked[i]); if (hit(top(b.c, b.t, -b.a))) return { k: 'turn', c: b.c }; } return null;
    }
    function tapPlan(l, x, y) { // a tap on the paper picks the drawing under it, or drops it again
        var p = planAt(l, x, y); if (!p) { choosePlans([]); return; } choosePlans(marked.indexOf(p) >= 0 ? marked.filter(function (q) { return q !== p; }) : marked.concat(p));
    }
    function region() { // the part of the drawing to print, in drawing millimetres
        if (set.what === 'view' && seen) return seen;
        var l = set.what === 'sel' && A.doc.sel.length ? A.selected() : set.what === 'all' && some() ? A.doc.ents.filter(on) : null; return A.extents(l);
    }
    function record(b, s, dots, only) { // b at s paper millimetres for each drawing millimetre, its top left corner at 0, 0
        var d = A.doc, r = new Recorder(set.color === 'black'), keepView = d.view, was = { cw: A.cw, ch: A.ch, css: A.css, light: A.lightCanvas }, k = s * dots, P = A.physics, sel = {};
        d.sel.forEach(function (id) { sel[id] = true; });
        try {
            d.view = Object.assign({}, keepView, { cx: (b.x1 + b.x2) / 2, cy: (b.y1 + b.y2) / 2, scale: k }); A.cw = (b.x2 - b.x1) * k; A.ch = (b.y2 - b.y1) * k;
            A.css = Object.assign({}, A.css, { '--canvas': '#ffffff', '--text': '#000000', '--grid-minor': '#dddddd', '--grid-major': '#bbbbbb' }); A.lightCanvas = true;
            if (set.what === 'view' && !only) { r.beginPath(); r.rect(0, 0, A.cw, A.ch); r.clip(); }
            (A.images ? A.images.first(d.ents) : d.ents).forEach(function (e) {
                if (!A.visible(e) || (only ? !only(e) : (set.what === 'sel' && d.sel.length && !sel[e.id]) || (set.what === 'all' && hid[e.id]))) return;
                var n = r.stack.length; r.part = e.type === 'elec' || e.type === 'joint'; r.area = e.type === 'hatch'; r.save();
                var pl = only ? null : planOf[e.id], mv = moveOf(pl); if (mv !== STILL) { var o = mid(pl.b), ox = (o.x - b.x1) * k, oy = (b.y2 - o.y) * k; r.translate(ox + mv.x * k, oy - mv.y * k); r.rotate(-mv.a * RAD); r.translate(-ox, -oy); }
                var white = r.area && e.pattern === 'SOLID' && /^#(fff|ffffff)$/i.test(e.color || ''); // a shape that was made white stays white, with a thin edge so it shows on the paper
                try { A.drawEntity(r, P && P.active ? P.shown(e) : e, white ? { color: '#ffffff' } : undefined); if (white) { r.strokeStyle = '#8a8a8a'; r.lineWidth = 0.6; r.setLineDash([]); r.stroke(); } } catch (err) { console.warn('PDF: left out ' + e.type, err); }
                while (r.stack.length > n) r.restore();
            });
        } finally { d.view = keepView; A.cw = was.cw; A.ch = was.ch; A.css = was.css; A.lightCanvas = was.light; }
        return r.ops;
    }
    // where everything is, in millimetres from the top left corner of the sheet
    function layout() {
        var b = region(); if (!b) return null;
        var p = set.paper === 'custom' ? { w: set.w * IN, h: set.h * IN, inch: true, name: 'Custom' } : paperOf(set.paper), dw = Math.max(b.x2 - b.x1, 1e-6), dh = Math.max(b.y2 - b.y1, 1e-6), min = Math.min(p.w, p.h), max = Math.max(p.w, p.h);
        if (dw < 1e-3 && dh < 1e-3) { dw = dh = 1; b = { x1: b.x1 - 0.5, y1: b.y1 - 0.5, x2: b.x1 + 0.5, y2: b.y1 + 0.5 }; }
        var wide = set.way === 'auto' ? dw > dh : set.way === 'land', W = wide ? max : min, H = wide ? min : max, m = Math.min(set.margin, min * 0.25), iw = W - 2 * m, ih = H - 2 * m, fit = Math.min(iw / dw, ih / dh), c = String(set.scale), v = +c.slice(1);
        var s = c === 'fit' ? fit : c[0] === 'p' ? fit * v / 100 : 1 / v, w = dw * s, t = dh * s, q = X.SNAPS.filter(function (n) { return n[0] === set.snap; })[0], fx = q ? q[2] : free[0], fy = q ? q[3] : free[1];
        return { b: b, p: p, W: W, H: H, m: m, wide: wide, s: s, w: w, h: t, x: m + (iw - w) * fx, y: m + (ih - t) * fy, iw: iw, ih: ih, over: w > iw * 1.0001 || t > ih * 1.0001, off: w > W * 1.0001 || t > H * 1.0001 };
    }
    var free = [0.5, 0.5], seen = null, rec = null, recKey = '';
    function ops(l) { var key = [l.s, set.color, set.lines, set.what, Object.keys(hid).length + ':' + Object.keys(hid)[0], set.what === 'all' && A.doc.sheet ? JSON.stringify(A.doc.sheet.moves) : '', l.b.x1, l.b.y1, l.b.x2, l.b.y2].join(); if (key !== recKey || !rec) { rec = record(l.b, l.s, LINES[set.lines]); recKey = key; } return rec; }
    var sizeText = function (l) { var f = function (v) { return +(l.p.inch ? v / IN : v).toFixed(2); }; return f(l.W) + ' \u00d7 ' + f(l.H) + (l.p.inch ? ' in' : ' mm'); };
    var ratio = function (s) { var v = s >= 1 ? s : 1 / s, t = v >= 100 ? Math.round(v) : +v.toPrecision(3); return s >= 1 ? t + ':1' : '1:' + t; };

    // ================= preview =================
    function trace(c, p) { c.beginPath(); p.forEach(function (o) { switch (o[0]) { case 'M': c.moveTo(o[1], o[2]); break; case 'L': c.lineTo(o[1], o[2]); break; case 'C': c.bezierCurveTo(o[1], o[2], o[3], o[4], o[5], o[6]); break; case 'V': c.quadraticCurveTo(o[1], o[2], o[3], o[4]); break; default: c.closePath(); } }); }
    var FACE = 'Helvetica, Arial, "Segoe UI", Roboto, sans-serif';
    function replay(c, list) {
        list.forEach(function (o) {
            if (o.k === 'q') { c.save(); return; } if (o.k === 'Q') { c.restore(); return; } if (o.k === 'W') { trace(c, o.p); c.clip(o.eo ? 'evenodd' : 'nonzero'); return; }
            c.globalAlpha = o.a; var col = 'rgb(' + o.c.join(',') + ')';
            if (o.k === 'I') { c.save(); c.transform.apply(c, o.m); if (o.g) c.filter = 'grayscale(1)'; c.drawImage(o.im, 0, 0, o.w, o.h); c.restore(); return; }
            if (o.k === 'F') { trace(c, o.p); c.fillStyle = col; c.fill(o.eo ? 'evenodd' : 'nonzero'); }
            else if (o.k === 'S') { trace(c, o.p); c.strokeStyle = col; c.lineWidth = o.w; c.lineCap = o.cap; c.lineJoin = o.join; c.setLineDash(o.d); c.stroke(); }
            else { c.save(); c.transform.apply(c, o.m); var k = o.z / 100; c.font = o.f ? NT.css(o.f, o.b, 100) : (o.b ? 'bold ' : '') + '100px ' + FACE; if ('fontKerning' in c) c.fontKerning = o.f ? 'none' : 'auto'; var w = c.measureText(o.s).width || 1; c.scale(o.w / w, k); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = col; c.fillText(o.s, 0, 0); if (o.fat) { c.strokeStyle = col; c.lineWidth = 4; c.lineJoin = 'round'; c.setLineDash([]); c.strokeText(o.s, 0, 0); } c.restore(); }
        });
    }

    // ================= the PDF file =================
    var WIDE = {
        n: '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500',
        b: '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556'
    };
    Object.keys(WIDE).forEach(function (k) { WIDE[k] = WIDE[k].split(',').map(Number); }); // Helvetica, for the characters 32 to 255
    var C1 = '\u20ac\0\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\0\u017d\0\0\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\0\u017e\u0178', SAME = { '\u2212': '-', '\u2205': '\u00d8', '\u2300': '\u00d8', '\u03bc': '\u00b5', '\u2032': "'", '\u2033': '"', '\u2009': ' ', '\u202f': ' ', '\u2011': '-' };
    function codes(s) { // the font every PDF reader has knows these characters; null when one is missing
        var out = []; for (var i = 0; i < s.length; i++) { var ch = SAME[s[i]] || s[i], n = ch.charCodeAt(0), j = C1.indexOf(ch); if ((n >= 32 && n < 127) || (n >= 160 && n < 256)) out.push(n); else if (n && j >= 0) out.push(128 + j); else return null; } return out;
    }
    async function squeeze(u8) { // PDF's FlateDecode is the same thing
        if (!window.CompressionStream) return null; try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); } catch (e) { return null; }
    }
    var bytes = function (s) { var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
    var N = function (v) { return String(+v.toFixed(3)); };
    var FKEY = function (f, w) { return A.pdfFonts.indexOf(f) + (w === 700 ? 'b' : 'n'); };
    X.make = async function () { // { data: Uint8Array, layout }
        var l = layout(); if (!l) throw new Error('The drawing is empty');
        var K = 72 / IN, dots = LINES[set.lines], list = ops(l), z = K / dots, g0 = Math.max(0, l.m - 0.5), out = ['q ' + [N(g0 * K), N(g0 * K), N((l.W - 2 * g0) * K), N((l.H - 2 * g0) * K)].join(' ') + ' re W n'], objs = [], pics = [], photos = [], gs = {}, last = {}, lasts = [];
        out.push([z.toFixed(6), 0, 0, (-z).toFixed(6), N(l.x * K), N((l.H - l.y) * K)].join(' ') + ' cm');
        var alpha = function (a) { var k = Math.round(a * 100), n = 'G' + k; gs[n] = k / 100; if (last.a !== n) { out.push('/' + n + ' gs'); last.a = n; } }, rgb = function (c, o) { var t = c.map(function (x) { return N(x / 255); }).join(' ') + ' ' + o; if (last[o] !== t) { out.push(t); last[o] = t; } };
        var path = function (p) {
            var x = 0, y = 0, t = p.map(function (o) {
                var a = o.slice(1); if (o[0] === 'V') { var q = [x + 2 / 3 * (a[0] - x), y + 2 / 3 * (a[1] - y), a[2] + 2 / 3 * (a[0] - a[2]), a[3] + 2 / 3 * (a[1] - a[3])]; a = q.concat(a[2], a[3]); }
                if (a.length) { x = a[a.length - 2]; y = a[a.length - 1]; } return a.map(N).concat({ M: 'm', L: 'l', C: 'c', V: 'c', Z: 'h' }[o[0]]).join(' ');
            }); out.push(t.join('\n'));
        };
        var used = {}, both = [list, noteOps(l)]; if (both[1].length) await NT.load(); // the drawing first, then the text and labels over it in millimetres
        for (var turn = 0; turn < 2; turn++) { list = both[turn]; if (turn) { if (!list.length) break; while (lasts.length) { out.push('Q'); lasts.pop(); } out.push('Q q ' + [K.toFixed(6), 0, 0, (-K).toFixed(6), 0, N(l.H * K)].join(' ') + ' cm'); last = {}; }
        for (var i = 0; i < list.length; i++) {
            var o = list[i];
            if (o.k === 'q') { out.push('q'); lasts.push(Object.assign({}, last)); }
            else if (o.k === 'Q') { out.push('Q'); last = lasts.pop() || {}; }
            else if (o.k === 'W') { if (o.p.length) { path(o.p); out.push(o.eo ? 'W* n' : 'W n'); } }
            else if (o.k === 'I') { alpha(o.a); var u = o.m; photos.push(o); out.push('q ' + [u[0] * o.w, u[1] * o.w, -u[2] * o.h, -u[3] * o.h].map(N).join(' ') + ' ' + N(u[4] + u[2] * o.h) + ' ' + N(u[5] + u[3] * o.h) + ' cm /P' + photos.length + ' Do Q'); }
            else if (o.k === 'F') { alpha(o.a); rgb(o.c, 'rg'); path(o.p); out.push(o.eo ? 'f*' : 'f'); }
            else if (o.k === 'S') {
                alpha(o.a); rgb(o.c, 'RG'); var d = o.d.some(function (x) { return x > 0; }) ? o.d : [], t = N(o.w) + ' w ' + ({ round: 1, square: 2 }[o.cap] || 0) + ' J ' + ({ round: 1, bevel: 2 }[o.join] || 0) + ' j [' + d.map(N).join(' ') + '] 0 d';
                if (last.w !== t) { out.push(t); last.w = t; } path(o.p); out.push('S');
            } else {
                alpha(o.a); var cs = codes(o.s), m = o.m, face = o.f && NT.font(o.f), wt = face && o.b && face.w[700] ? 700 : 400, table = face ? face.w[wt] : WIDE[o.b ? 'b' : 'n']; if (face && cs && cs.some(function (n) { return !table[n - 32]; })) cs = null;
                if (cs) {
                    var w = cs.reduce(function (s, n) { return s + table[n - 32]; }, 0) / 1000 * o.z, fnm = o.b ? 'FB' : 'FN'; rgb(o.c, 'rg'); if (face) { fnm = 'X' + FKEY(face, wt); used[fnm] = { f: face, w: wt }; } if (o.fat) { rgb(o.c, 'RG'); out.push('2 Tr ' + N(o.z * 0.04) + ' w 1 j [] 0 d'); last.w = null; }
                    out.push('BT /' + fnm + ' ' + N(o.z) + ' Tf ' + N(100 * o.w / (w || 1)) + ' Tz ' + [m[0], m[1], -m[2], -m[3]].map(function (v) { return v.toFixed(5); }).join(' ') + ' ' + N(m[4]) + ' ' + N(m[5]) + ' Tm <' + cs.map(function (n) { return ('0' + n.toString(16)).slice(-2); }).join('') + '> Tj ET'); if (o.fat) out.push('0 Tr');
                } else pics.push(o), out.push('q ' + [m[0] * o.w, m[1] * o.w, -m[2] * o.z * 1.4, -m[3] * o.z * 1.4].map(N).join(' ') + ' ' + N(m[4] + m[2] * o.z * 0.4) + ' ' + N(m[5] + m[3] * o.z * 0.4) + ' cm /I' + pics.length + ' Do Q'), last = Object.assign({}, last); // letters the font does not have (Chinese, Greek...) go in as a picture
            }
        } }
        while (lasts.length) { out.push('Q'); lasts.pop(); } out.push('Q');
        var stream = async function (dict, u8) { var q = await squeeze(u8); return [bytes('<< ' + dict + (q ? ' /Filter /FlateDecode' : '') + ' /Length ' + (q || u8).length + ' >>\nstream\n'), q || u8, bytes('\nendstream')]; };
        var add = function (x) { objs.push(typeof x === 'string' ? [bytes(x)] : x); return objs.length; }, xo = [];
        add('<< /Type /Catalog /Pages 2 0 R >>'); add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); objs.push(null);
        var body = add(await stream('', bytes(out.join('\n')))), fn = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), fb = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
        for (var n = 0; n < pics.length; n++) {
            var g = pics[n], cv = document.createElement('canvas'), c = cv.getContext('2d'), k = g.f ? 160 : 64, W = Math.max(1, Math.min(4096, Math.ceil(g.w / g.z * k))), H = Math.ceil(k * 1.4); cv.width = W; cv.height = H;
            c.font = g.f ? NT.css(g.f, g.b, k) : (g.b ? 'bold ' : '') + k + 'px "Segoe UI", Roboto, "Noto Sans", sans-serif'; c.scale(W / (c.measureText(g.s).width || 1), 1); c.fillText(g.s, 0, k);
            var px = c.getImageData(0, 0, W, H).data, mask = new Uint8Array(W * H); for (var j = 0; j < mask.length; j++) mask[j] = px[j * 4 + 3];
            var sm = add(await stream('/Type /XObject /Subtype /Image /Width ' + W + ' /Height ' + H + ' /ColorSpace /DeviceGray /BitsPerComponent 8', mask));
            xo.push('/I' + (n + 1) + ' ' + add(await stream('/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ' + sm + ' 0 R', new Uint8Array(g.c))) + ' 0 R');
        }
        for (n = 0; n < photos.length; n++) { // see-through parts go in a mask of their own
            var ph = photos[n], im = ph.im, pc = document.createElement('canvas'), pw = pc.width = im.naturalWidth || 1, pt = pc.height = im.naturalHeight || 1, px2 = pc.getContext('2d'); px2.drawImage(im, 0, 0, pw, pt);
            var dt = px2.getImageData(0, 0, pw, pt), q2 = dt.data, sm2 = new Uint8Array(pw * pt), clear = false; for (j = 0; j < sm2.length; j++) { sm2[j] = q2[j * 4 + 3]; if (sm2[j] < 255) clear = true; q2[j * 4 + 3] = 255; if (ph.g) q2[j * 4] = q2[j * 4 + 1] = q2[j * 4 + 2] = 0.299 * q2[j * 4] + 0.587 * q2[j * 4 + 1] + 0.114 * q2[j * 4 + 2]; }
            px2.putImageData(dt, 0, 0); var jpg = bytes(atob(pc.toDataURL('image/jpeg', 0.9).split(',')[1])), mk = clear ? add(await stream('/Type /XObject /Subtype /Image /Width ' + pw + ' /Height ' + pt + ' /ColorSpace /DeviceGray /BitsPerComponent 8', sm2)) : 0;
            xo.push('/P' + (n + 1) + ' ' + add([bytes('<< /Type /XObject /Subtype /Image /Width ' + pw + ' /Height ' + pt + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode' + (mk ? ' /SMask ' + mk + ' 0 R' : '') + ' /Length ' + jpg.length + ' >>\nstream\n'), jpg, bytes('\nendstream')]) + ' 0 R');
        }
        var faces = ''; for (var fk in used) { // the fonts of the text and labels go into the file, so it looks the same everywhere
            var uf = used[fk], fd = uf.f.d[uf.w], file = new Uint8Array(await (await fetch(NT.file(uf.f.id, uf.w === 700))).arrayBuffer()), nm = 'XUANCA+' + uf.f.id.replace(/(^|-)(\w)/g, function (_, a, b) { return b.toUpperCase(); }) + (uf.w === 700 ? '-Bold' : ''), ff = add(await stream('/Length1 ' + file.length, file));
            var de = add('<< /Type /FontDescriptor /FontName /' + nm + ' /Flags 32 /FontBBox [' + fd.slice(0, 4).join(' ') + '] /ItalicAngle 0 /Ascent ' + fd[4] + ' /Descent ' + fd[5] + ' /CapHeight ' + fd[6] + ' /StemV ' + (uf.w === 700 ? 140 : 80) + ' /FontFile2 ' + ff + ' 0 R >>');
            faces += ' /' + fk + ' ' + add('<< /Type /Font /Subtype /TrueType /BaseFont /' + nm + ' /FirstChar 32 /LastChar 255 /Widths [' + uf.f.w[uf.w].join(' ') + '] /Encoding /WinAnsiEncoding /FontDescriptor ' + de + ' 0 R >>') + ' 0 R';
        }
        var title = '<FEFF' + Array.from({ length: A.doc.name.length }, function (_, q) { return ('000' + A.doc.name.charCodeAt(q).toString(16)).slice(-4); }).join('') + '>', info = add('<< /Title ' + title + ' /Creator (Xuan CAD) /Producer (Xuan CAD) >>');
        objs[2] = [bytes('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + N(l.W * K) + ' ' + N(l.H * K) + '] /Contents ' + body + ' 0 R /Resources << /Font << /FN ' + fn + ' 0 R /FB ' + fb + ' 0 R' + faces + ' >> /ExtGState << ' + Object.keys(gs).map(function (q) { return '/' + q + ' << /ca ' + gs[q] + ' /CA ' + gs[q] + ' >>'; }).join(' ') + ' >> /XObject << ' + xo.join(' ') + ' >> >> >>')];
        var parts = [bytes('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')], at = parts[0].length, where = [], put = function (u) { parts.push(u); at += u.length; };
        objs.forEach(function (q, x) { where.push(at); put(bytes((x + 1) + ' 0 obj\n')); q.forEach(put); put(bytes('\nendobj\n')); });
        var start = at; put(bytes('xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + where.map(function (v) { return ('000000000' + v).slice(-10) + ' 00000 n \n'; }).join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + start + '\n%%EOF\n'));
        var all = new Uint8Array(at), pos = 0; parts.forEach(function (u) { all.set(u, pos); pos += u.length; }); return { data: all, layout: l };
    };
    var b64 = function (u) { var s = ''; for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
    var fileName = function () { return (A.doc.name || 'Drawing').replace(/\.(ecad|dxf|png|pdf)$/i, '').trim().replace(/[\\/:*?"<>|]+/g, '-') + '.pdf'; };

    // ================= save, share, print =================
    var busy = false;
    function job(fn) { return async function () { if (busy) return; busy = true; buttons(); try { var f = await X.make(); await fn(f, fileName()); } catch (e) { if (!/cancel|abort/i.test(String(e && (e.name + ' ' + e.message)))) A.toast('PDF: ' + (e && e.message || e), 'warn'); } finally { busy = false; buttons(); } }; }
    X.save = job(function (f, name) { return F.exportFile(name, b64(f.data), 'application/pdf', true); });
    X.share = job(async function (f, name) {
        var pl = (window.Capacitor || {}).Plugins || {};
        if (F.native && pl.Share) { var w = await pl.Filesystem.writeFile({ path: name, data: b64(f.data), directory: 'CACHE' }); await pl.Share.share({ title: name, url: w.uri, dialogTitle: 'Send ' + name }); return; }
        var file = new File([f.data], name, { type: 'application/pdf' }); if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: name });
        return F.exportFile(name, b64(f.data), 'application/pdf', true);
    });
    X.print = job(async function (f, name) { // Android's own print window lists the printers; so does the browser's
        var l = f.layout, pl = ((window.Capacitor || {}).Plugins || {}).PrintPdf;
        if (F.native) { if (!pl) throw new Error('update Xuan CAD to print'); await pl.print({ name: name, data: b64(f.data), paper: set.paper, width: Math.round(l.W / IN * 1000), height: Math.round(l.H / IN * 1000), color: set.color !== 'black' }); return; }
        var url = URL.createObjectURL(new Blob([f.data], { type: 'application/pdf' })), old = document.getElementById('Print_Frame'); if (old) { URL.revokeObjectURL(old.src); old.remove(); }
        var fr = h('iframe', { id: 'Print_Frame', title: 'Print', style: 'position:fixed;width:1px;height:1px;right:0;bottom:0;border:0;opacity:0' });
        fr.onload = function () { setTimeout(function () { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { window.open(url, '_blank'); } }, 200); }; fr.src = url; document.body.appendChild(fr);
    });

    // ================= the window =================
    var win = null, stage, sheet, cv, zoom = 1, watch = null, ui = {}, raf = 0, guide = null;
    var picker = function (label, val, list, fn) { var s = h('select', { 'aria-label': label }, list.map(function (g) { return Array.isArray(g[1]) ? h('optgroup', { label: g[0] }, g[1].map(function (o) { return h('option', { value: o[0], text: o[1] }); })) : h('option', { value: g[0], text: g[1] }); })); s.value = val; s.addEventListener('change', function () { fn(s.value); }); return s; };
    var choice = function (label, key, list) { var g = h('div', { class: 'Pdf_Seg', role: 'group', 'aria-label': label }, list.map(function (o) { return h('button', { 'data-v': o[0], text: o[1], onclick: function () { set[key] = o[0]; changed(); } }); })); ui[key] = g; return g; };
    var row = function (label, el) { return h('div', { class: 'Pdf_Row' }, [h('span', { class: 'Pdf_Label', text: label }), el]); };
    var snapIcon = function (s) { var x = 5 + 7 * s[2], y = 3.500 + 11 * s[3]; return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="1.500" width="18" height="21" rx="1.500"/><rect class="g" x="' + x + '" y="' + y + '" width="7" height="6" rx="1"/></svg>'; };
    X.open = function (on) {
        if (on === false) { if (win) { win.remove(); win = null; note = null; marked = []; cancelAnimationFrame(raf); raf = 0; rec = null; if (watch) watch.disconnect(); watch = null; var f = document.getElementById('Print_Frame'); if (f) { URL.revokeObjectURL(f.src); f.remove(); } } return; }
        if (win || !A.doc) return; if (!A.extents()) { A.toast('Draw something first: the drawing is empty', 'warn'); return; }
        if (A.cost) A.cost.market(false); if (UI.closePopups) UI.closePopups(); if (A.req) A.cancel();
        var v = A.doc.view; seen = A.cw && A.ch ? { x1: v.cx - A.cw / 2 / v.scale, y1: v.cy - A.ch / 2 / v.scale, x2: v.cx + A.cw / 2 / v.scale, y2: v.cy + A.ch / 2 / v.scale } : null;
        set.way = 'auto'; set.scale = 'fit'; set.what = 'all'; hid = {}; marked = []; note = null; past = []; future = []; tool = 'select'; findPlans(); NT.load().then(function () { paint(); }); if (!X.SNAPS.some(function (s) { return s[0] === set.snap; })) set.snap = 'center'; zoom = 1; rec = null; ui = {};
        ui.cw = h('input', { type: 'number', min: 1, max: 200, step: 0.5, value: set.w, 'aria-label': 'Width in inches' }); ui.ch = h('input', { type: 'number', min: 1, max: 200, step: 0.5, value: set.h, 'aria-label': 'Height in inches' });
        [[ui.cw, 'w'], [ui.ch, 'h']].forEach(function (q) { q[0].addEventListener('change', function () { var n = +q[0].value; resize(function () { set[q[1]] = n >= 1 && n <= 200 ? n : set[q[1]]; }); q[0].value = set[q[1]]; }); });
        ui.custom = h('div', { class: 'Pdf_Custom' }, [ui.cw, h('span', { text: '\u00d7' }), ui.ch, h('span', { text: 'inches' })]);
        ui.snaps = h('div', { class: 'Pdf_Snaps', role: 'group', 'aria-label': 'Snap to the paper' }, X.SNAPS.map(function (s) { return h('button', { 'data-v': s[0], title: 'Snap to ' + s[1].toLowerCase(), html: snapIcon(s) + '<span>' + s[1] + '</span>', onclick: function () { set.snap = s[0]; changed(); } }); }));
        ui.note = h('p', { class: 'Pdf_Note', role: 'status' }); ui.info = h('span', { class: 'Pdf_Info' }); ui.pct = h('button', { class: 'Pdf_Pct', title: 'Show the whole sheet', onclick: function () { zoomTo(1); } });
        var what = [['all', 'Whole drawing'], ['view', 'What was on the screen']]; if (A.doc.sel.length) what.push(['sel', 'Selected objects (' + A.doc.sel.length + ')']);
        ui.plans = h('div', { class: 'Pdf_Row' }, [h('span', { class: 'Pdf_Label' }, ['Drawings on the paper', h('button', { class: 'AI_Link', text: 'Show all', onclick: function () { keepPlans(plans); } })]), h('div', { class: 'Pdf_Plans' })]);
        ui.pick = h('div', { class: 'Pdf_Pick', role: 'status', hidden: true }, [h('b'), h('button', { class: 'Button Primary', text: 'Show only this', onclick: function () { keepPlans(marked); } }), h('button', { class: 'Button', text: 'Leave out', onclick: function () { keepPlans(plans.filter(function (p) { return isOn(p) && marked.indexOf(p) < 0; })); } }), h('button', { class: 'Icon_Button', title: 'Unselect', 'aria-label': 'Unselect', onclick: function () { choosePlans([]); } }, [icon('close')])]);
        ui.tools = h('div', { class: 'Pdf_Tools', role: 'group', 'aria-label': 'Tools' }, [['select', 'Select', 'pointer'], ['move', 'Move', 'move'], ['rotate', 'Rotate', 'rotate'], ['text', 'Text', 'text'], ['label', 'Label', 'labeltag']].map(function (t) { return h('button', { 'data-v': t[0], title: t[1] + '. ' + HINT[t[0]], onclick: function () { use(t[0]); } }, [icon(t[2]), h('span', { text: t[1] })]); }));
        ui.undo = h('button', { class: 'Icon_Button', title: 'Undo', 'aria-label': 'Undo', onclick: function () { back1(past, future); } }, [icon('undo')]); ui.redo = h('button', { class: 'Icon_Button', title: 'Redo', 'aria-label': 'Redo', onclick: function () { back1(future, past); } }, [icon('redo')]);
        ui.props = h('div', { class: 'Pdf_Props', hidden: true }); ui.hint = h('div', { class: 'Pdf_Hint', role: 'status', hidden: true });
        ui.act = [['Save PDF', 'save', X.save], ['Send', 'share', X.share], ['Print', 'print', X.print]].map(function (b) { return h('button', { class: 'Button' + (b[1] === 'print' ? ' Primary' : ''), title: b[1] === 'print' ? 'Pick a printer and print' : b[1] === 'share' ? 'Send the PDF to another app' : 'Save the PDF', onclick: b[2] }, [icon(b[1]), h('span', { text: b[0] })]); });
        cv = h('canvas', { 'aria-label': 'The drawing on the paper' }); guide = h('div', { class: 'Pdf_Guides' }); sheet = h('div', { class: 'Pdf_Sheet' }, [cv, guide]); stage = h('div', { class: 'Pdf_Stage' }, [sheet]);
        win = h('section', { class: 'Pdf', role: 'dialog', tabindex: '-1', 'aria-label': 'PDF and print' }, [
            h('div', { class: 'Market_Head Pdf_Head' }, [icon('pdf'), h('h2', { text: fileName() }), ui.info, h('div', { class: 'Pdf_Bar' }, [ui.tools, ui.undo, ui.redo])].concat(ui.act, [h('button', { class: 'Icon_Button', title: 'Close', 'aria-label': 'Close', onclick: function () { X.open(false); } }, [icon('close')])])),
            h('div', { class: 'Pdf_Body' }, [
                ui.side = h('div', { class: 'Pdf_Side' }, [
                    row('Paper size', picker('Paper size', set.paper, X.PAPERS.map(function (g) { return [g[0], g[1].map(function (p) { return [p.id, p.name]; })]; }).concat([['Other', [['custom', 'Custom size\u2026']]]]), function (x) { resize(function () { set.paper = x; }); })), ui.custom,
                    row('Paper direction', choice('Paper direction', 'way', [['port', 'Portrait'], ['land', 'Landscape']])),
                    row('Snap to paper', ui.snaps), ui.note,
                    row('Scale', picker('Scale', set.scale, SCALES, function (x) { set.scale = x; changed(); })),
                    row('Margins', picker('Margins', String(set.margin), [['0', 'None'], ['6.35', '1/4 in (6 mm)'], ['12.7', '1/2 in (13 mm)'], ['25.4', '1 in (25 mm)']], function (x) { set.margin = +x; changed(); })),
                    row('What to print', picker('What to print', set.what, what, function (x) { set.what = x; marked = []; props(); changed(); listPlans(); })), ui.plans,
                    row('Color', choice('Color', 'color', [['black', 'Black and white'], ['color', 'Color']])),
                    row('Lines', choice('Lines', 'lines', [['thin', 'Thin'], ['normal', 'Normal'], ['thick', 'Thick']])), ui.props]),
                h('div', { class: 'Pdf_View' }, [stage, ui.pick, ui.hint, h('div', { class: 'Pdf_Zoom' }, [h('button', { class: 'Icon_Button', title: 'Zoom out', 'aria-label': 'Zoom out', onclick: function () { zoomTo(zoom / 1.5); } }, [icon('zoomout')]), ui.pct, h('button', { class: 'Icon_Button', title: 'Zoom in', 'aria-label': 'Zoom in', onclick: function () { zoomTo(zoom * 1.5); } }, [icon('zoomin')])])])])]);
        document.querySelector('.Body').appendChild(win); touch(); if (window.ResizeObserver) { watch = new ResizeObserver(function () { paint(); }); watch.observe(stage); } changed(); listPlans(); tools(); win.focus();
    };
    function buttons() { if (win) ui.act.forEach(function (b) { b.disabled = busy; }); }
    function changed() { keep(); paint(); }
    function show(l) {
        ['color', 'lines'].forEach(function (k) { mark(ui[k], set[k]); }); mark(ui.way, l.wide ? 'land' : 'port'); mark(ui.snaps, set.snap); ui.custom.hidden = set.paper !== 'custom';
        ui.info.textContent = sizeText(l) + ' \u00b7 ' + ratio(l.s); ui.pct.textContent = Math.round(zoom * 100) + '%';
        var full = function (a, b) { return a > b * 0.995; }, x = full(l.w, l.iw), y = full(l.h, l.ih); ui.note.classList.toggle('Bad', l.over);
        ui.note.textContent = l.over ? 'Too big for this paper at this scale, so the edges are cut off. Pick a bigger paper or Fit to paper.' : x && y ? 'The drawing fills the paper. Pick a smaller scale to move it.' : x ? 'It fills the width, so it only moves up and down. Pick 75% or 50% in Scale to move it sideways too.' : y ? 'It fills the height, so it only moves sideways. Pick 75% or 50% in Scale to move it up and down too.' : 'You can also drag it. It snaps to the edges and the middle.' + (plans.length > 1 && set.what === 'all' ? ' Tap one drawing to pick only that one.' : '');
    }
    function mark(g, v) { g.querySelectorAll('button').forEach(function (b) { var on = b.dataset.v === v; b.classList.toggle('On', on); b.setAttribute('aria-pressed', on); }); }
    var px = 1; // screen pixels in a millimetre of paper
    function paint() { if (!raf && win) raf = requestAnimationFrame(function () { raf = 0; if (win) draw(); }); }
    function draw() {
        var l = layout(); if (!l) { X.open(false); return; }
        var fit = Math.min((stage.clientWidth - 48) / l.W, (stage.clientHeight - 48) / l.H); px = Math.max(0.02, fit) * zoom; show(l);
        var dpr = Math.min(window.devicePixelRatio || 1, 3) * (UI.zoom || 1), w = l.W * px, t = l.H * px, k = Math.min(dpr, 4096 / Math.max(w, t)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(t * k));
        sheet.style.width = w + 'px'; sheet.style.height = t + 'px'; if (cv.width !== W) cv.width = W; if (cv.height !== H) cv.height = H;
        var c = cv.getContext('2d'), z = px * k, dots = LINES[set.lines]; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
        var g0 = Math.max(0, l.m - 0.5); c.save(); c.beginPath(); c.rect(g0 * z, g0 * z, (l.W - 2 * g0) * z, (l.H - 2 * g0) * z); c.clip(); // half a millimetre more, so a line on the edge keeps its thickness
        c.setTransform(z / dots, 0, 0, z / dots, l.x * z, l.y * z); replay(c, ops(l)); c.restore(); c.save(); c.setTransform(z, 0, 0, z, 0, 0); replay(c, noteOps(l)); c.restore();
        guide.style.cssText = 'inset:' + l.m * px + 'px'; showMarks(l);
    }
    function zoomTo(z, at) { // at: the point of the stage that stays where it is
        z = Math.max(1, Math.min(16, z)); if (z < 1.02) z = 1; var r = stage.getBoundingClientRect(), u = UI.zoom || 1, q = at || { x: r.left + r.width / 2, y: r.top + r.height / 2 }, s = sheet.getBoundingClientRect(), fx = (q.x - s.left) / s.width, fy = (q.y - s.top) / s.height;
        zoom = z; cancelAnimationFrame(raf); raf = 0; draw(); s = sheet.getBoundingClientRect(); stage.scrollLeft += (s.left + fx * s.width - q.x) / u; stage.scrollTop += (s.top + fy * s.height - q.y) / u;
    }
    function touch() { // one finger on the drawing moves it, next to it moves the sheet; two fingers zoom
        var on = {}, n = 0, act = null;
        var pinch = function () { var p = Object.keys(on).map(function (k) { return on[k]; }); return { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }; };
        var place = function (e) { var r = sheet.getBoundingClientRect(), u = (UI.zoom || 1) * px; return { x: (e.clientX - r.left) / u, y: (e.clientY - r.top) / u }; };
        var begin = function () { if (act.was == null) { past.push(act.was = snap()); if (past.length > 100) past.shift(); future = []; last.k = ''; } }; // Undo goes back to before the drag
        stage.addEventListener('pointerdown', function (e) {
            if (e.button > 1) return; var f = document.activeElement; if (f && f !== win && win.contains(f)) f.blur(); win.focus({ preventScroll: true });
            on[e.pointerId] = { x: e.clientX, y: e.clientY }; n = Object.keys(on).length; try { stage.setPointerCapture(e.pointerId); } catch (err) { /* the finger is already up */ }
            if (n === 2) { if (act && act.ghost) act.ghost.remove(); act = { k: 'pinch', p: pinch(), z: zoom }; guides(); return; } if (n > 2) return;
            var l = layout(), q = place(e), x = q.x, y = q.y, pad = 12 / px, inside = x > l.x - pad && x < l.x + l.w + pad && y > l.y - pad && y < l.y + l.h + pad, over = x >= 0 && y >= 0 && x <= l.W && y <= l.H, o = { x: e.clientX, y: e.clientY, l: l, sx: stage.scrollLeft, sy: stage.scrollTop, at: q };
            act = o; o.k = 'pan'; if (e.button !== 0) return;
            var hd = handleAt(l, x, y), nt = noteAt(l, x, y), pl = planAt(l, x, y);
            if (hd) { o.k = hd.k; o.c = hd.c; }
            else if (tool === 'text' && !nt) o.k = over ? 'text' : 'pan';
            else if (tool === 'label' && !nt) o.k = over ? 'label' : 'pan';
            else if (nt) { choose(nt.n); o.tapped = nt.n; o.k = tool === 'rotate' && nt.n.k === 'text' ? 'turn' : 'note'; if (o.k === 'turn') o.c = NT.draw(nt.n, placeOf(l)).c; }
            else if (tool === 'rotate' && pl) { if (marked.indexOf(pl) < 0) choosePlans([pl]); o.k = 'turn'; o.c = planBox(l, pl).c; o.stay = true; }
            else if (tool === 'move' && pl) { if (marked.indexOf(pl) < 0) choosePlans([pl]); o.k = 'plan'; o.stay = true; o.pl = pl; }
            else if (pl && marked.indexOf(pl) >= 0) { o.k = 'plan'; o.pl = pl; }
            else if (inside && tool === 'select') o.k = 'move';
            if (o.k === 'plan') o.from = marked.map(function (p) { return Object.assign({}, moveOf(p)); });
            if (o.k === 'note') { var g = planBy(note.on), v = placeOf(l)(note.p, note); o.pin = v; o.tipAt = note.tip ? toPaper(l, note.tip, g) : null; }
            if (o.k === 'turn') { o.start = Math.atan2(y - o.c.y, x - o.c.x); o.base = note ? note.a || 0 : 0; o.from = marked.map(function (p) { return Object.assign({}, moveOf(p)); }); }
        });
        stage.addEventListener('pointermove', function (e) {
            if (!on[e.pointerId]) return; on[e.pointerId] = { x: e.clientX, y: e.clientY }; if (!act) return; var u = UI.zoom || 1;
            if (act.k === 'pinch') { if (n === 2) { var p = pinch(); zoomTo(act.z * p.d / act.p.d, p); } return; }
            var dx = (e.clientX - act.x) / u, dy = (e.clientY - act.y) / u; if (!act.go && Math.hypot(dx, dy) < 5) return; act.go = true; var l = act.l, q = place(e), near = 14 / px;
            if (act.k === 'pan') { stage.scrollLeft = act.sx - dx; stage.scrollTop = act.sy - dy; return; }
            if (act.k === 'text') return;
            if (act.k === 'label') { // shows the line while the words are being placed
                if (!act.ghost) sheet.appendChild(act.ghost = h('div', { class: 'Pdf_Ghost' })); var gx = q.x - act.at.x, gy = q.y - act.at.y; act.ghost.style.cssText = 'left:' + act.at.x * px + 'px;top:' + act.at.y * px + 'px;width:' + Math.hypot(gx, gy) * px + 'px;transform:rotate(' + Math.atan2(gy, gx) + 'rad)'; return;
            }
            if (act.k === 'tip') { begin(); var pt = planBy(note.on); note.tip = toWorld(l, q, pt); paint(); return; }
            if (act.k === 'note') { // the words move, the tip of a label stays on its place
                begin(); var pn = planBy(note.on), to = { x: act.pin.x + dx / px, y: act.pin.y + dy / px }, gl = [null, null];
                if (note.k === 'text') { var gt = NT.draw(note, placeOf(l)), cx = l.W / 2 - gt.w / 2, cy = l.H / 2 - gt.t / 2; if (Math.abs(to.x - l.m) < near / 2) { to.x = l.m; gl[0] = l.m; } else if (Math.abs(to.x - cx) < near / 2) { to.x = cx; gl[0] = l.W / 2; } if (Math.abs(to.y - l.m) < near / 2) { to.y = l.m; gl[1] = l.m; } else if (Math.abs(to.y - cy) < near / 2) { to.y = cy; gl[1] = l.H / 2; } }
                else if (Math.abs(to.y - act.tipAt.y) < near / 2) { to.y = act.tipAt.y; gl[1] = to.y; } note.p = toWorld(l, to, pn); lines(l, gl); paint(); return;
            }
            if (act.k === 'turn') {
                begin(); var t = (Math.atan2(q.y - act.c.y, q.x - act.c.x) - act.start) / RAD, stick = function (v) { var r = Math.round(v / 15) * 15; return Math.abs(v - r) < 4 ? r : +v.toFixed(1); }, round = function (v) { return ((v + 180) % 360 + 360) % 360 - 180; }, a;
                if (note) { a = note.a = stick(round(act.base - t)); } else marked.forEach(function (p2, i) { var m = act.from[i]; a = stick(round(m.a - t)); setMove(p2, { x: m.x, y: m.y, a: a }); });
                rec = null; ui.hint.hidden = false; ui.hint.textContent = Math.round(a * 10) / 10 + '\u00b0'; paint(); return;
            }
            if (act.k === 'plan') { // its edges and its middle snap to the margins, the middle of the paper and the other drawings
                begin(); var mx = dx / px, my = dy / px, i0 = marked.indexOf(act.pl), m0 = act.from[i0]; setMove(act.pl, m0); var b = planBox(l, act.pl), others = plans.filter(function (p3) { return isOn(p3) && marked.indexOf(p3) < 0; }).map(function (p3) { return planBox(l, p3); });
                var best = function (c, half, d, goals) { var r = null, bd = near; goals.forEach(function (g) { [-half, 0, half].forEach(function (o3) { var v = g - (c + o3 + d); if (Math.abs(v) < bd) { bd = Math.abs(v); r = { d: d + v, at: g }; } }); }); return r; }, gx2 = [l.m, l.W / 2, l.W - l.m], gy2 = [l.m, l.H / 2, l.H - l.m];
                others.forEach(function (o4) { gx2.push(o4.c.x - o4.W / 2, o4.c.x, o4.c.x + o4.W / 2); gy2.push(o4.c.y - o4.T / 2, o4.c.y, o4.c.y + o4.T / 2); });
                var sx = best(b.c.x, b.W / 2, mx, gx2), sy = best(b.c.y, b.T / 2, my, gy2); if (sx) mx = sx.d; if (sy) my = sy.d; marked.forEach(function (p4, i) { var m = act.from[i]; setMove(p4, { x: m.x + mx / l.s, y: m.y - my / l.s, a: m.a }); });
                rec = null; lines(l, [sx ? sx.at : null, sy ? sy.at : null]); paint(); return;
            }
            var along = function (d, from, size, room) { // 0 to 1 across the space that is left; snaps at 0, a half and 1
                var gap = room - size; if (Math.abs(gap) < 0.01) return 0.5; var v = Math.max(Math.min(0, gap), Math.min(Math.max(0, gap), from - l.m + d / px)), q = [0, 0.5, 1].filter(function (f) { return Math.abs(v - gap * f) < near; }).sort(function (a, b) { return Math.abs(v - gap * a) - Math.abs(v - gap * b); })[0]; return q == null ? v / gap : q; };
            free = [along(dx, l.x, l.w, l.iw), along(dy, l.y, l.h, l.ih)]; var s = X.SNAPS.filter(function (o) { return o[2] === free[0] && o[3] === free[1]; })[0]; set.snap = s ? s[0] : 'free'; guides(free); paint();
        });
        var up = function (e) {
            if (!on[e.pointerId]) return; delete on[e.pointerId]; n = Object.keys(on).length; var a = act; act = null; guides(); tools(); if (!a) return; if (a.ghost) a.ghost.remove();
            if (a.was != null) { saved(); if (a.k === 'turn') props(); return; } if (e.type !== 'pointerup' || a.k === 'pinch') return;
            if (a.k === 'move' && a.go) { keep(); return; }
            if (a.k === 'text' && !a.go) { addNote('text', a.l, a.at); return; }
            if (a.k === 'label') { var q = place(e), sz = 26 * Math.max(1, Math.min(a.l.W, a.l.H) / 215.9) * 0.8; addNote('label', a.l, a.at, a.go ? q : { x: a.at.x + (a.at.x > a.l.W - sz * 2 ? -sz : sz), y: Math.max(a.l.m + 4, a.at.y - sz * 0.7) }); return; }
            if (a.go) return; if (a.tapped) { var now = Date.now(); if (up.n === a.tapped && now - up.t < 450) props(true); up.n = a.tapped; up.t = now; return; } // two taps: type
            if (a.stay || a.k === 'tip' || a.k === 'turn') return; if (note) choose(null); tapPlan(a.l, a.at.x, a.at.y);
        };
        stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
        stage.addEventListener('wheel', function (e) { e.preventDefault(); if (e.shiftKey) stage.scrollLeft += e.deltaY; else zoomTo(zoom * Math.pow(1.0015, -e.deltaY), { x: e.clientX, y: e.clientY }); }, { passive: false });
    }
    function guides(f) { // blue lines along the edge or the middle the drawing has snapped to
        guide.textContent = ''; if (!f) return;
        if ([0, 0.5, 1].indexOf(f[0]) >= 0) guide.appendChild(h('i', { style: 'top:0;bottom:0;width:2px;margin-left:-1px;left:' + f[0] * 100 + '%' })); if ([0, 0.5, 1].indexOf(f[1]) >= 0) guide.appendChild(h('i', { style: 'left:0;right:0;height:2px;margin-top:-1px;top:' + f[1] * 100 + '%' }));
    }

    function lines(l, at) { guide.textContent = ''; if (at[0] != null) guide.appendChild(h('i', { style: 'top:0;bottom:0;width:2px;margin-left:-1px;left:' + (at[0] - l.m) * px + 'px' })); if (at[1] != null) guide.appendChild(h('i', { style: 'left:0;right:0;height:2px;margin-top:-1px;top:' + (at[1] - l.m) * px + 'px' })); }

    // ================= commands and events =================
    A.define('EXPORTPDF', ['PDF', 'PRINT', 'PLOT'], function () { X.open(true); }, { instant: true, label: 'PDF and Print' });
    A.on('doc', function () { X.open(false); });
    A.on('change', function () { if (quiet) return; rec = null; if (win) { findPlans(); marked = []; paint(); listPlans(); } }); // someone in the same drawing changed it
    window.addEventListener('keydown', function (e) { // while this window is open its keys never reach the drawing behind it
        if (!win || document.querySelector('.Modal, .Viewer') || (e.target !== document.body && !win.contains(e.target))) return; e.stopPropagation();
        var typing = e.target.closest && e.target.closest('input, textarea, select'), k = e.key, ctrl = e.ctrlKey || e.metaKey;
        if (k === 'Escape') { e.preventDefault(); if (typing) { e.target.blur(); win.focus(); } else if (tool !== 'select') use('select'); else if (note) choose(null); else if (marked.length) choosePlans([]); else X.open(false); return; }
        if (typing) return; if (ctrl && /^[zy]$/i.test(k)) { e.preventDefault(); if (/y/i.test(k) || e.shiftKey) back1(future, past); else back1(past, future); return; }
        if ((k === 'Delete' || k === 'Backspace') && note) { e.preventDefault(); removeNote(); return; } if (ctrl && /^d$/i.test(k) && note) { e.preventDefault(); copyNote(); return; }
        var w = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k]; if (w && (note || marked.length)) { e.preventDefault(); var l = layout(), st = (e.shiftKey ? 10 : 1) / l.s; edit('nudge', function () { if (note) { var pl = planBy(note.on), a = -moveOf(pl).a * RAD; note.p = { x: note.p.x + (w[0] * Math.cos(a) - w[1] * Math.sin(a)) * st, y: note.p.y + (w[0] * Math.sin(a) + w[1] * Math.cos(a)) * st }; } else marked.forEach(function (p) { var m = moveOf(p); setMove(p, { x: m.x + w[0] * st, y: m.y + w[1] * st, a: m.a }); }); }); }
    }, true);
    var back = UI.closeWindow; UI.closeWindow = function () { if (win) { X.open(false); return true; } return back.apply(this, arguments); };
})(window.EdgeCAD, window.E);
