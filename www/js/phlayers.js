/* Xuan CAD 2D Layers and Drag (Physics tab).
   2D Layers: which moving parts can touch. Parts on the same layer collide, parts on different layers pass over each other,
   like cut-outs stacked on a table. The ground stops every layer, and hinges, sliders and the other joints hold parts on any layer.
   A shape's layer is e.phys.layer (1 when it has none, 0 = touches every layer). doc.phLayers lists the layers that exist.
   Drag: pull parts around while it plays, like the hand in SketchyPhysics. */
(function (A, E) {
    'use strict';
    var P = A.physics, X = A.phLayers = {}, MAX = 12, h = A.ui.h, win = null, cur = 1;
    var COLORS = ['#4dd0e1', '#ff6fb5', '#ffd54f', '#81c784', '#b388ff', '#ff8a65', '#64b5f6', '#dce775', '#f06292', '#4db6ac', '#ba68c8', '#ffb74d'];
    X.color = function (n) { return n ? COLORS[(n - 1) % COLORS.length] : '#e0e0e0'; };
    var name = function (n) { return n ? 'Layer ' + n : 'All layers'; };

    // ---------- which layer ----------
    var body = function (e) { // every shape of the body this shape belongs to
        var g = e.group && A.group(e.group); if (!g) return [e];
        var k = A.arrays ? A.arrays.bodyKey(e, g) : g.id; return A.groupMembers(g.id).filter(function (m) { return m.type !== 'joint' && (!A.arrays || A.arrays.bodyKey(m, g) === k); });
    };
    X.ofEnts = function (ents) { for (var i = 0; i < ents.length; i++) { var l = ents[i].phys && ents[i].phys.layer; if (l != null) return Math.max(0, Math.min(MAX, l | 0)); } return 1; };
    X.of = function (e) { return X.ofEnts(body(e)); };
    X.list = function () { // the layers of this drawing, and any that a part is on
        var o = {}; (A.doc.phLayers || [1]).forEach(function (n) { o[n] = 1; }); A.doc.ents.forEach(function (e) { var l = e.phys && e.phys.layer; if (l > 0) o[l] = 1; });
        return Object.keys(o).map(Number).sort(function (a, b) { return a - b; });
    };
    X.filter = function (ents, fix) { // for the physics engine: 1 = the ground, 2..4096 = the layers, 32768 = touches all
        var l = X.ofEnts(ents); fix.filterCategoryBits = l ? 1 << l : 32768; fix.filterMaskBits = l ? 1 | 1 << l | 32768 : 65535; return fix;
    };
    X.set = function (ents, n) { ents.forEach(function (e) { body(e).forEach(function (m) { m.phys = Object.assign({}, m.phys, { layer: n }); }); }); };
    // what the selection means: shapes, and for a joint the moving parts that it holds
    X.picked = function () {
        var out = [], put = function (e) { if (e && e.type !== 'joint' && P.kind(e) !== 'none' && out.indexOf(e) < 0) out.push(e); };
        A.selected().forEach(function (e) { if (e.type === 'joint') [e.a, e.b].forEach(function (id) { var s = id != null && A.byId(id); if (s && P.kind(s) === 'dynamic') put(s); }); else put(e); }); return out;
    };
    var bodies = function (ents) { var seen = {}, out = []; ents.forEach(function (e) { var g = e.group && A.group(e.group), k = g ? 'g' + (A.arrays ? A.arrays.bodyKey(e, g) : g.id) : e.id; if (!seen[k]) { seen[k] = 1; out.push(e); } }); return out; };
    var all = function () { return bodies(A.doc.ents.filter(function (e) { return e.type !== 'joint' && P.kind(e) !== 'none'; })); };
    var parts = function (n) { return n + (n === 1 ? ' part' : ' parts'); };

    // ---------- kept in the file and in undo (core.js asks for it) ----------
    var ser = A.serialize; A.serialize = function (d) { var o = ser(d), l = (d || A.doc).phLayers; if (l) o.phLayers = l; return o; };
    var load = A.loadInto; A.loadInto = function (d, data) { load(d, data); var l = data && data.phLayers; d.phLayers = Array.isArray(l) && l.length ? l.filter(function (n) { return n >= 1 && n <= MAX; }) : undefined; };

    // ---------- the window ----------
    var busy = function () { if (P.active) A.toast('Stop the simulation to change the layers', 'warn'); return P.active; };
    X.add = function () {
        if (busy()) return; var l = X.list(), n = 1; while (l.indexOf(n) >= 0) n++;
        if (n > MAX) { A.toast('That is the most: ' + MAX + ' layers', 'warn'); return; }
        A.snapshot(); A.doc.phLayers = l.concat(n).sort(function (a, b) { return a - b; }); cur = n; A.changed(); A.log(name(n) + ' added');
    };
    X.remove = function () {
        if (busy()) return; var l = X.list(); if (l.length < 2) { A.toast('One layer always stays', 'warn'); return; }
        var gone = cur, left = l.filter(function (n) { return n !== gone; }), to = left.filter(function (n) { return n < gone; }).pop() || left[0], mine = all().filter(function (e) { return X.of(e) === gone; });
        A.snapshot(); X.set(mine, to); A.doc.ents.forEach(function (e) { if (e.phys && e.phys.layer === gone) e.phys.layer = to; }); A.doc.phLayers = left; cur = to; A.changed();
        A.toast(name(gone) + ' removed' + (mine.length ? '. Its ' + parts(mine.length) + ' went to ' + name(to) : ''));
    };
    X.put = function () {
        if (busy()) return; var s = bodies(X.picked()); if (!s.length) return;
        A.snapshot(); A.doc.phLayers = X.list(); X.set(s, cur); A.changed(); A.toast(parts(s.length) + ' on ' + name(cur));
    };
    function fill() {
        if (!win) return; var l = X.list(), n = {}, run = P.active; if (l.indexOf(cur) < 0) cur = l[0];
        all().forEach(function (e) { var k = X.of(e); n[k] = (n[k] || 0) + 1; });
        var rows = win.querySelector('.PL_List'), top = rows.scrollTop; rows.textContent = '';
        l.forEach(function (k) {
            var b = h('button', { class: 'PL_Row' + (k === cur ? ' On' : ''), role: 'radio', 'aria-checked': String(k === cur) }, [h('i', { style: 'background:' + X.color(k) }), h('b', { text: name(k) }), h('span', { text: parts(n[k] || 0) })]);
            b.addEventListener('click', function () { cur = k; fill(); A.redraw(); }); rows.appendChild(b);
        });
        rows.scrollTop = top; var on = rows.querySelector('.On'); if (on) { if (on.offsetTop < rows.scrollTop) rows.scrollTop = on.offsetTop; else if (on.offsetTop + on.offsetHeight > rows.scrollTop + rows.clientHeight) rows.scrollTop = on.offsetTop + on.offsetHeight - rows.clientHeight; }
        var s = bodies(X.picked()).length, put = win.querySelector('.PL_Put'); put.textContent = s ? 'Put ' + parts(s) + ' on ' + name(cur) : 'Put on ' + name(cur); put.disabled = !s || run;
        win.querySelector('.PL_Less').disabled = l.length < 2 || run; win.querySelector('.PL_More').disabled = l.length >= MAX || run;
        win.querySelector('.PL_Note').textContent = run ? 'Stop the simulation to change the layers.' : s ? 'Parts on different layers pass over each other in Play.' : 'Select parts or a hinge in the drawing, then put them on a layer.';
    }
    X.open = function () {
        if (win) return; var I = window.ICONS, v = document.querySelector('#viewport');
        var x = h('button', { class: 'Icon_Button Small', title: 'Close', 'aria-label': 'Close', html: I.close }), less = h('button', { class: 'Button PL_Less', title: 'Remove this layer', 'aria-label': 'Remove layer', text: '\u2212' }), more = h('button', { class: 'Button PL_More', title: 'Add a layer', 'aria-label': 'Add layer', text: '+' }), put = h('button', { class: 'Button Primary PL_Put' });
        var head = h('div', { class: 'PL_Head' }, [h('span', { text: '2D Layers' }), less, more, x]);
        win = h('div', { class: 'PL_Win', role: 'dialog', 'aria-label': '2D Layers' }, [head, h('div', { class: 'PL_List', role: 'radiogroup' }), h('div', { class: 'PL_Foot' }, [put, h('p', { class: 'PL_Note' })])]);
        x.addEventListener('click', X.close); less.addEventListener('click', X.remove); more.addEventListener('click', X.add); put.addEventListener('click', X.put);
        var d = null; head.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) return; var z = v.getBoundingClientRect().width / v.offsetWidth || 1; d = { x: e.clientX, y: e.clientY, l: win.offsetLeft, t: win.offsetTop, z: z }; head.setPointerCapture(e.pointerId); });
        head.addEventListener('pointermove', function (e) { if (!d) return; win.style.left = Math.max(4, Math.min(v.offsetWidth - win.offsetWidth - 4, d.l + (e.clientX - d.x) / d.z)) + 'px'; win.style.top = Math.max(4, Math.min(v.offsetHeight - 50, d.t + (e.clientY - d.y) / d.z)) + 'px'; });
        ['pointerup', 'pointercancel'].forEach(function (k) { head.addEventListener(k, function () { d = null; }); });
        v.appendChild(win); fill(); X.lit(); A.redraw();
    };
    X.close = function () { if (win) win.remove(); win = null; X.lit(); A.redraw(); };
    A.define('PHLAYERS', ['2DLAYERS'], function () { if (win) X.close(); else { if (A.tab !== 'doc') { A.tab = 'doc'; A.emit('doc'); } X.open(); } }, { instant: true, label: '2D Layers' });
    ['change', 'doc', 'sel', 'sim'].forEach(function (k) { A.on(k, fill); });

    // ---------- Properties ----------
    X.row = function (ents, r) {
        var v = X.of(ents[0]), same = ents.every(function (e) { return X.of(e) === v; }), o = X.list().map(function (n) { return [String(n), name(n)]; }).concat([['0', 'All layers (touches everything)']]); if (!same) o.unshift(['', '*varies*']);
        return r.row('2D layer', r.sel(o, same ? String(v) : '', function (n) { if (n === '') return; A.snapshot(); A.doc.phLayers = X.list(); X.set(ents, +n); A.changed(); }));
    };

    // ---------- Drag ----------
    X.drag = true;
    A.define('DRAG', ['PHYSDRAG'], function () {
        if (P.active && !P.paused) { X.drag = !X.drag; if (!X.drag) P.pointerUp(); A.toast(X.drag ? 'Drag is on: pull any moving part' : 'Drag is off: your finger moves the view'); }
        else { X.drag = true; P.play(); if (P.active) A.toast('Pull any moving part'); }
        X.lit();
    }, { instant: true, label: 'Drag' });
    X.lit = function () {
        document.querySelectorAll('[data-cmd=DRAG]').forEach(function (b) { b.classList.toggle('On', P.active && X.drag); });
        document.querySelectorAll('[data-cmd=PHLAYERS]').forEach(function (b) { b.classList.toggle('On', !!win); });
    };
    A.on('sim', function () { if (!P.active) X.drag = true; X.lit(); });

    // ---------- drawing ----------
    var rings = P.drawJointOutlines;
    P.drawJointOutlines = function (c, sim) {
        rings(c, sim);
        if (win) { // every object on the chosen layer gets a dotted border in the color of that layer, outside the dashed rings of the joints
            c.save(); c.setLineDash([0.01, 7]); c.lineCap = c.lineJoin = 'round'; c.lineWidth = 3.5; c.strokeStyle = X.color(cur);
            A.doc.ents.forEach(function (e) {
                if (e.type === 'joint' || !A.visible(e) || P.kind(e) === 'none' || X.of(e) !== cur) return;
                var g = e.group && A.group(e.group), r = P.rings[g ? (A.arrays ? A.arrays.bodyKey(e, g) : e.group) : 'e' + e.id];
                if (P.outline(c, sim ? P.shown(e) : e, 8 + (r ? r.cols.length * 5 : 0))) c.stroke();
            }); c.restore();
        }
        var g = sim && P.dragLine(); if (!g) return;
        var a = A.w2s(g.a), b = A.w2s(g.b); c.save(); c.setLineDash([]); c.lineCap = 'round'; c.strokeStyle = c.fillStyle = '#ffd54f'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.beginPath(); c.arc(a.x, a.y, 5, 0, 7); c.fill(); c.beginPath(); c.arc(b.x, b.y, 9, 0, 7); c.stroke(); c.restore();
    };
})(window.EdgeCAD, window.E);
