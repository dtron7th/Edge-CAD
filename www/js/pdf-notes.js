/* Xuan CAD text and labels on a sheet (used by js/pdf.js). They are kept with the drawing in doc.sheet = { notes, moves, next }:
   notes: { id, k: 'text' | 'label', on, p, tip, text, ...style }. Places are in drawing millimetres, so they follow the scale of the
   sheet; `on` is the drawing they belong to, so they move and turn with it. Sizes (size, arrow.size, line.w...) are on the paper.
   moves: { drawing key: { x, y, a } }: how far a drawing was moved on the sheet, in drawing millimetres, and turned, in degrees.
   The model itself never changes. */
(function (A) {
    'use strict';
    var N = A.pdfNotes = {}, h = A.ui.h, FONTS = A.pdfFonts, PT = 25.4 / 72, HEX = /^#[0-9a-f]{6}$/i;
    var icon = function (n) { var s = h('span', { html: window.ICONS[n] || '' }); return s.firstChild || s; };
    N.TIPS = [['arrow', 'Filled arrow'], ['open', 'Open arrow'], ['hollow', 'Hollow arrow'], ['dot', 'Dot'], ['ring', 'Ring'], ['square', 'Square'], ['slash', 'Slash'], ['none', 'None']];
    N.SHAPES = [['none', 'None'], ['circle', 'Circle'], ['pill', 'Rounded box'], ['box', 'Box']];
    var WAYS = [['elbow', 'Elbow'], ['straight', 'Straight'], ['curve', 'Curved']], DASH = [['solid', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted']];

    // ================= fonts =================
    var ready = {}, fontOf = N.font = function (id) { return FONTS.filter(function (f) { return f.id === id; })[0] || FONTS[0]; };
    var weight = function (f, bold) { return bold && f.w[700] ? 700 : 400; };
    N.file = function (id, bold) { var f = fontOf(id); return 'fonts/' + f.id + '-' + weight(f, bold) + '.ttf'; };
    N.face = function (id) { var f = fontOf(id); return '"XC ' + f.id + '", Roboto, "Noto Sans", ' + f.like; };
    N.css = function (id, bold, px) { return weight(fontOf(id), bold) + ' ' + px + 'px ' + N.face(id); };
    N.load = function () { // every built-in font, once; true when they can be used
        return ready.all || (ready.all = Promise.all([].concat.apply([], FONTS.map(function (f) { return Object.keys(f.w).map(function (w) {
            var ff = new FontFace('XC ' + f.id, 'url(' + N.file(f.id, w === '700') + ')', { weight: w }); document.fonts.add(ff); return ff.load().catch(function (e) { console.warn('Font ' + f.id, e); }); }); }))).then(function () { return true; }));
    };

    // ================= the notes =================
    var num = function (v, d, lo, hi) { v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }, pick = function (v, list, d) { return list.some(function (o) { return o[0] === v; }) ? v : d; }, col = function (v, d) { return HEX.test(v || '') ? v.toLowerCase() : d; };
    var pt = function (p) { return p && isFinite(p.x) && isFinite(p.y) ? { x: +p.x, y: +p.y } : null; };
    // everything a note can have, with the usual value; also cleans what comes from a file. f: 1 on letter paper, more on bigger paper
    N.clean = function (n, f) {
        f = f || 1; n = n || {}; var k = n.k === 'label' ? 'label' : 'text', p = pt(n.p), tip = pt(n.tip), q = n.arrow || {}, l = n.line || {}, c = n.circle || {}; if (!p || (k === 'label' && !tip)) return null;
        var r1 = function (v) { return +(v * f).toPrecision(2); };
        var o = { id: +n.id || 0, k: k, on: n.on != null && isFinite(n.on) ? +n.on : null, p: p, text: String(n.text == null ? '' : n.text).slice(0, 4000), font: fontOf(n.font).id, size: num(n.size, Math.round((k === 'label' ? 11 : 14) * f), 1, 2000), bold: !!n.bold, italic: !!n.italic, under: !!n.under, strike: !!n.strike, align: pick(n.align, [['left'], ['center'], ['right']], k === 'label' ? 'center' : 'left'), space: num(n.space, 1.2, 0.7, 4), color: col(n.color, '#000000') };
        if (k === 'text') { o.a = num(n.a, 0, -360, 360); return o; }
        o.tip = tip; o.arrow = { tip: pick(q.tip, N.TIPS, 'arrow'), end: pick(q.end, N.TIPS, 'none'), size: num(q.size, r1(3), 0.2, 500) };
        o.line = { way: pick(l.way, WAYS, 'elbow'), w: num(l.w, r1(0.75), 0.05, 100), dash: pick(l.dash, DASH, 'solid'), color: col(l.color, '#000000') };
        o.circle = { shape: pick(c.shape, N.SHAPES, 'none'), room: num(c.room, r1(1.5), 0, 500), w: num(c.w, r1(0.75), 0, 100), color: col(c.color, '#000000'), fill: c.fill === 'none' ? 'none' : col(c.fill, '#ffffff') };
        return o;
    };
    N.cleanSheet = function (s) {
        var o = { notes: [], moves: {}, next: 1 }, seen = {}; if (!s || typeof s !== 'object') return o;
        (Array.isArray(s.notes) ? s.notes : []).slice(0, 2000).forEach(function (n) { n = N.clean(n); if (!n) return; if (!n.id || seen[n.id]) n.id = 0; seen[n.id] = 1; o.notes.push(n); o.next = Math.max(o.next, n.id + 1); });
        o.notes.forEach(function (n) { if (!n.id) n.id = o.next++; });
        Object.keys(s.moves || {}).forEach(function (k) { var m = s.moves[k] || {}; if (isFinite(k) && isFinite(m.x) && isFinite(m.y) && isFinite(m.a)) o.moves[k] = { x: +m.x, y: +m.y, a: +m.a % 360 }; }); return o;
    };

    // ================= drawing one: a list of the same steps that pdf.js records, in millimetres of paper =================
    var pen = document.createElement('canvas').getContext('2d'); if ('fontKerning' in pen) pen.fontKerning = 'none';
    var wide = function (n, s, z) { pen.font = N.css(n.font, n.bold, 100); return pen.measureText(s).width * z / 100; };
    var rgb = function (hex) { var v = parseInt(hex.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
    // at(point, note): where a place is on the paper. Gives { ops, c: middle of the words, w, t: their size, a: turned, tip, path }
    N.draw = function (n, at, black) {
        var ops = [], gray = function (hex, area) { var c = rgb(hex); if (!black) return c; var l = Math.round(0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]); l = area ? l : l > 235 ? 255 : 0; return [l, l, l]; };
        var fill = function (p, hex) { ops.push({ k: 'F', p: p, c: gray(hex, true), a: 1 }); }, line = function (p, hex, w, dash) { if (w > 0) ops.push({ k: 'S', p: p, c: gray(hex), a: 1, w: w, d: dash === 'dash' ? [w * 5, w * 3.5] : dash === 'dot' ? [0.01, w * 2.6] : [], cap: 'round', join: 'round' }); };
        var z = n.size * PT, L = (n.text || ' ').split('\n'), W = L.map(function (s) { return wide(n, s, z); }), w = Math.max(z * 0.3, Math.max.apply(null, W)), lh = z * n.space, t = z + lh * (L.length - 1), a = n.k === 'text' ? -(n.a || 0) * Math.PI / 180 : 0, ca = Math.cos(a), sa = Math.sin(a), p = at(n.p, n), c = n.k === 'text' ? { x: p.x + w / 2, y: p.y + t / 2 } : p, out = { ops: ops, c: c, w: w, t: t, a: a, path: [] };
        var turn = function (x, y) { return [c.x + x * ca - y * sa, c.y + x * sa + y * ca]; }, oval = function (rx, ry) { var k = 0.5522848, x = c.x, y = c.y; return [['M', x + rx, y], ['C', x + rx, y + ry * k, x + rx * k, y + ry, x, y + ry], ['C', x - rx * k, y + ry, x - rx, y + ry * k, x - rx, y], ['C', x - rx, y - ry * k, x - rx * k, y - ry, x, y - ry], ['C', x + rx * k, y - ry, x + rx, y - ry * k, x + rx, y], ['Z']]; };
        if (n.k === 'label') {
            var q = n.arrow, l = n.line, o = n.circle, lw = l.w * PT, tip = out.tip = at(n.tip, n), side = tip.x > c.x ? 1 : -1, sh = o.shape, room = o.room, hw = w / 2 + (sh === 'none' ? room * 0.6 : room), ht = t / 2 + (sh === 'none' ? 0 : room), rad = Math.hypot(w, t) / 2 + room, from, bend = null, S = q.size;
            if (sh === 'circle') hw = ht = rad; out.box = { w: hw * 2, t: Math.max(ht, t / 2) * 2 };
            if (l.way === 'straight') { // from the edge of the circle or the box, straight to the tip
                var dx = tip.x - c.x, dy = tip.y - c.y, d = Math.hypot(dx, dy) || 1, k = sh === 'circle' ? rad / d : Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-6 ? Math.max(ht, t / 2) / Math.abs(dy) : 1e9); from = { x: c.x + dx * Math.min(1, k), y: c.y + dy * Math.min(1, k) };
            } else { from = { x: c.x + side * hw, y: c.y }; var far = Math.abs(tip.x - from.x), way = (tip.x - from.x) * side > 0; bend = l.way === 'curve' ? { x: from.x + side * (way ? far * 0.65 : S * 3), y: c.y } : { x: from.x + side * (way ? Math.min(far, S * 1.8) : S * 1.8), y: c.y }; }
            var before = bend || from, dir = Math.atan2(tip.y - before.y, tip.x - before.x), back = bend ? Math.atan2(from.y - bend.y, from.x - bend.x) : dir + Math.PI;
            var short = function (kind) { return kind === 'arrow' || kind === 'hollow' ? S * 0.85 : kind === 'ring' ? S * 0.32 : 0; }, pull = function (e, ang, by) { return { x: e.x - Math.cos(ang) * by, y: e.y - Math.sin(ang) * by }; };
            var e1 = pull(tip, dir, short(q.tip)), e0 = pull(from, back, short(q.end));
            line(bend ? l.way === 'curve' ? [['M', e0.x, e0.y], ['V', bend.x, bend.y, e1.x, e1.y]] : [['M', e0.x, e0.y], ['L', bend.x, bend.y], ['L', e1.x, e1.y]] : [['M', e0.x, e0.y], ['L', e1.x, e1.y]], l.color, lw, l.dash);
            var head = function (kind, e, ang) {
                var P = function (x, y) { return [e.x + x * Math.cos(ang) - y * Math.sin(ang), e.y + x * Math.sin(ang) + y * Math.cos(ang)]; }, M = function (k2, v) { return [k2].concat(v); }, tri = [M('M', P(0, 0)), M('L', P(-S, S * 0.3)), M('L', P(-S, -S * 0.3)), ['Z']], r = S * 0.32, kk = 0.5522848 * r, dot = [M('M', [e.x + r, e.y]), ['C', e.x + r, e.y + kk, e.x + kk, e.y + r, e.x, e.y + r], ['C', e.x - kk, e.y + r, e.x - r, e.y + kk, e.x - r, e.y], ['C', e.x - r, e.y - kk, e.x - kk, e.y - r, e.x, e.y - r], ['C', e.x + kk, e.y - r, e.x + r, e.y - kk, e.x + r, e.y], ['Z']];
                if (kind === 'arrow') { fill(tri, black ? '#000000' : l.color); } else if (kind === 'hollow') { fill(tri, '#ffffff'); line(tri, l.color, lw); } else if (kind === 'open') line([M('M', P(-S, S * 0.36)), M('L', P(0, 0)), M('L', P(-S, -S * 0.36))], l.color, lw);
                else if (kind === 'dot') fill(dot, black ? '#000000' : l.color); else if (kind === 'ring') { fill(dot, '#ffffff'); line(dot, l.color, lw); } else if (kind === 'square') fill([M('M', P(r, r)), M('L', P(-r, r)), M('L', P(-r, -r)), M('L', P(r, -r)), ['Z']], black ? '#000000' : l.color); else if (kind === 'slash') line([M('M', P(-S * 0.35, S * 0.35)), M('L', P(S * 0.35, -S * 0.35))], l.color, lw * 1.4);
            };
            head(q.tip, tip, dir); head(q.end, from, back); out.path = bend ? [from, bend, tip] : [from, tip];
            if (sh !== 'none') {
                var r2 = Math.min(ht, hw) * 0.55, x0 = c.x - hw, x1 = c.x + hw, y0 = c.y - ht, y1 = c.y + ht, k1 = r2 * 0.4477, shape = sh === 'circle' ? oval(rad, rad) : sh === 'box' ? [['M', x0, y0], ['L', x1, y0], ['L', x1, y1], ['L', x0, y1], ['Z']] : [['M', x0 + r2, y0], ['L', x1 - r2, y0], ['C', x1 - k1, y0, x1, y0 + k1, x1, y0 + r2], ['L', x1, y1 - r2], ['C', x1, y1 - k1, x1 - k1, y1, x1 - r2, y1], ['L', x0 + r2, y1], ['C', x0 + k1, y1, x0, y1 - k1, x0, y1 - r2], ['L', x0, y0 + r2], ['C', x0, y0 + k1, x0 + k1, y0, x0 + r2, y0], ['Z']];
                if (o.fill !== 'none') fill(shape, o.fill); line(shape, o.color, o.w * PT);
            }
        }
        var f = fontOf(n.font);
        L.forEach(function (s, i) {
            var x = n.align === 'center' ? -W[i] / 2 : n.align === 'right' ? w / 2 - W[i] : -w / 2, y = -t / 2 + z * 0.81 + lh * i, q3 = turn(x, y), sk = n.italic ? -0.21 : 0; // the slant is part of the letters' own grid
            if (s.trim()) ops.push({ k: 'T', s: s, m: [ca, sa, -sa + ca * sk, ca + sa * sk, q3[0], q3[1]], z: z, w: W[i], c: gray(n.color), a: 1, f: n.font, b: n.bold, fat: n.bold && !f.w[700] });
            [[n.under, 0.13], [n.strike, -0.28]].forEach(function (u) { if (u[0] && s.trim()) line([['M'].concat(turn(x, y + u[1] * z)), ['L'].concat(turn(x + W[i], y + u[1] * z))], n.color, z * 0.055); });
        });
        return out;
    };

    // ================= properties =================
    var row = function (label, el) { return h('div', { class: 'Pdf_Row' }, [h('span', { class: 'Pdf_Label', text: label }), el]); }, two = function (a, b) { return h('div', { class: 'Pdf_Two' }, [a, b]); };
    function select(label, val, list, fn) { var s = h('select', { 'aria-label': label }, list.map(function (o) { return h('option', { value: o[0], text: o[1], style: o[2] || null }); })); s.value = val; s.addEventListener('change', function () { fn(s.value); }); return row(label, s); }
    function number(label, val, unit, step, lo, hi, fn) {
        var i = h('input', { type: 'number', step: 'any', min: lo, max: hi, value: +(+val).toFixed(2), 'aria-label': label }), go = function (v) { if (!isFinite(v) || i.value === '') { i.value = val; return; } val = +Math.max(lo, Math.min(hi, v)).toFixed(2); i.value = val; fn(val); };
        i.addEventListener('change', function () { go(+i.value); }); i.addEventListener('keydown', function (e) { if (e.key === 'Enter') i.blur(); }); var by = function () { return typeof step === 'function' ? step(val) : step; };
        return row(label + (unit ? ' (' + unit + ')' : ''), h('div', { class: 'Pdf_Num' }, [h('button', { text: '\u2212', 'aria-label': label + ': less', onclick: function () { go(+val - by()); } }), i, h('button', { text: '+', 'aria-label': label + ': more', onclick: function () { go(+val + by()); } })]));
    }
    var INK = ['#000000', '#6b7280', '#ffffff', '#e5484d', '#f59e0b', '#2e9e5b', '#1d6fe0', '#8b4513'];
    function color(label, val, none, fn) {
        var box = h('div', { class: 'Pdf_Ink' }), any = h('input', { type: 'color', value: val === 'none' ? '#ffffff' : val, 'aria-label': label + ': any color', title: 'Any color' }), show = function () { box.querySelectorAll('button').forEach(function (b) { b.classList.toggle('On', b.dataset.c === val); }); }, use = function (c) { val = c; if (c !== 'none') any.value = c; show(); fn(c); };
        (none ? ['none'] : []).concat(INK).forEach(function (c) { box.appendChild(h('button', { 'data-c': c, class: c === 'none' ? 'No' : '', style: c === 'none' ? null : 'background:' + c, title: c === 'none' ? 'None' : c, 'aria-label': label + ' ' + c, onclick: function () { use(c); } })); });
        any.addEventListener('input', function () { use(any.value); }); box.appendChild(any); show(); return row(label, box);
    }
    var title = function (t, acts) { return h('div', { class: 'Pdf_Title' }, [h('b', { text: t })].concat(acts || [])); }, act = function (ic, t, fn) { return h('button', { class: 'Icon_Button Small', title: t, 'aria-label': t, onclick: fn }, [icon(ic)]); };
    // edit(name, change): pdf.js keeps what it was for Undo, then runs the change and draws again
    N.props = function (box, n, edit, copy, remove) {
        var set = function (name, fn) { return function (v) { edit(name, function () { fn(v); }); }; }, small = function (v) { return v < 1 ? 0.05 : v < 5 ? 0.25 : v < 20 ? 1 : v < 80 ? 2 : 10; };
        var t = h('textarea', { rows: '2', 'aria-label': 'Text', placeholder: 'Type here', spellcheck: 'true' }); t.value = n.text; t.addEventListener('input', function () { edit('text', function () { n.text = t.value; }); });
        var tog = [['bold', 'B', 'Bold'], ['italic', 'I', 'Italic'], ['under', 'U', 'Underline'], ['strike', 'S', 'Strikethrough']].map(function (b) { return h('button', { class: 'Tog_' + b[1] + (n[b[0]] ? ' On' : ''), text: b[1], title: b[2], 'aria-label': b[2], 'aria-pressed': String(n[b[0]]), onclick: function () { var me = this; edit(b[0], function () { n[b[0]] = !n[b[0]]; }); me.classList.toggle('On', n[b[0]]); me.setAttribute('aria-pressed', n[b[0]]); } }); });
        var al = ['left', 'center', 'right'].map(function (v) { return h('button', { class: n.align === v ? 'On' : '', title: 'Align ' + v, 'aria-label': 'Align ' + v, html: '<svg class="ic" viewBox="0 0 24 24"><path d="M4 6h16M' + { left: '4 12h10', center: '7 12h10', right: '10 12h10' }[v] + 'M4 18h16"/></svg>', onclick: function () { edit('align', function () { n.align = v; }); al.forEach(function (b, i) { b.classList.toggle('On', ['left', 'center', 'right'][i] === v); }); } }); });
        [title(n.k === 'label' ? 'Label' : 'Text', [act('clipcopy', 'Make a copy', copy), act('trash', 'Delete', remove)]), t,
            select('Font', n.font, FONTS.map(function (f) { return [f.id, f.name, "font-family:'XC " + f.id + "'"]; }), set('font', function (v) { n.font = v; })),
            two(number('Size', n.size, 'pt', small, 1, 2000, set('size', function (v) { n.size = v; })), number('Line spacing', n.space, '', 0.1, 0.7, 4, set('space', function (v) { n.space = v; }))),
            h('div', { class: 'Pdf_Two' }, [h('div', { class: 'Pdf_Seg', role: 'group', 'aria-label': 'Style' }, tog), h('div', { class: 'Pdf_Seg', role: 'group', 'aria-label': 'Align' }, al)]),
            color('Text color', n.color, false, set('color', function (v) { n.color = v; })), n.k === 'text' ? number('Angle', n.a, '\u00b0', 15, -360, 360, set('a', function (v) { n.a = v; })) : null
        ].forEach(function (e) { if (e) box.appendChild(e); });
        if (n.k === 'text') return t;
        var q = n.arrow, l = n.line, o = n.circle, more = h('div', { class: 'Pdf_More', hidden: o.shape === 'none' }, [number('Room around the text', o.room, 'mm', small, 0, 500, set('room', function (v) { o.room = v; })), color('Fill', o.fill, true, set('fill', function (v) { o.fill = v; })), color('Edge color', o.color, false, set('edge', function (v) { o.color = v; })), number('Edge thickness', o.w, 'pt', small, 0, 100, set('edgew', function (v) { o.w = v; }))]);
        [title('Arrow'), two(select('Tip', q.tip, N.TIPS, set('tip', function (v) { q.tip = v; })), select('Other end', q.end, N.TIPS, set('end', function (v) { q.end = v; }))),
            two(number('Arrow size', q.size, 'mm', small, 0.2, 500, set('asize', function (v) { q.size = v; })), number('Line thickness', l.w, 'pt', small, 0.05, 100, set('lw', function (v) { l.w = v; }))),
            two(select('Line shape', l.way, WAYS, set('way', function (v) { l.way = v; })), select('Line style', l.dash, DASH, set('dash', function (v) { l.dash = v; }))), color('Line color', l.color, false, set('lcolor', function (v) { l.color = v; })),
            title('Circle'), select('Shape around the text', o.shape, N.SHAPES, function (v) { edit('shape', function () { o.shape = v; }); more.hidden = v === 'none'; }), more
        ].forEach(function (e) { box.appendChild(e); });
        return t;
    };
    N.planProps = function (box, name, m, edit, turn, reset) { // a drawing that was picked on the sheet
        [title(name), number('Angle', m.a, '\u00b0', 15, -360, 360, function (v) { edit('angle', function () { turn(v, true); }); }),
            h('div', { class: 'Pdf_Two' }, [h('button', { class: 'Button', text: 'Turn left 90\u00b0', onclick: function () { edit('', function () { turn(90); }); } }), h('button', { class: 'Button', text: 'Turn right 90\u00b0', onclick: function () { edit('', function () { turn(-90); }); } })]),
            h('button', { class: 'Button', text: 'Put it back where it was', onclick: function () { edit('', reset); } }), h('p', { class: 'Pdf_Note', text: 'This only changes the paper. Your model stays the same.' })].forEach(function (e) { box.appendChild(e); });
    };
})(window.EdgeCAD);
