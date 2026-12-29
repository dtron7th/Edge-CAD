/* Xuan CAD — Chemistry window (Physics tab > Particles > Chemistry).
   A full-screen window like Barn IDE's Graph window: a particle node graph (Barn IDE style blocks and wires),
   a tool strip (Periodic Table, Math) and an AI chat on the right for making particles with Claude.
   The graph is saved with the drawing (doc.chem). */
(function () {
    var A = window.EdgeCAD, D = window.CHEMDATA, I = window.ICONS;
    var h = function (tag, attrs, kids) { return A.ui.h(tag, attrs, kids); };
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

    // ---------- node library ----------
    var CAT = {
        Source: { head: '#8f3646' }, Material: { head: '#1f6668' }, Force: { head: '#245f80' }, Interaction: { head: '#6a5f22' },
        Appearance: { head: '#4c4489' }, Math: { head: '#2c6a4a' }, Output: { head: '#7b2f45' }
    };
    var PIN = { particles: '#d0d0d0', material: '#56b6c2', value: '#98c379' };
    var P_IN = { id: 'in', label: 'Particles', t: 'particles' }, P_OUT = { id: 'out', label: 'Particles', t: 'particles' };
    var num = function (id, label, def, sock) { return { id: id, label: label, kind: 'num', def: def, sock: sock !== false }; };
    var DEF = {
        emitter: { title: 'Emitter', cat: 'Source', ins: [{ id: 'mat', label: 'Material', t: 'material' }], outs: [P_OUT], fields: [
            { id: 'shape', label: 'Shape', kind: 'sel', def: 'Point', opts: ['Point', 'Line', 'Circle', 'Box', 'Selected shapes'] },
            num('rate', 'Rate /s', 50), num('speed', 'Speed m/s', 2), num('dir', 'Direction °', 90), num('spread', 'Spread °', 30),
            { id: 'burst', label: 'Burst once', kind: 'bool', def: false }] },
        element: { title: 'Element', cat: 'Material', ins: [], outs: [{ id: 'mat', label: 'Material', t: 'material' }], fields: [
            { id: 'el', label: 'Element', kind: 'elem', def: 'H' }, num('size', 'Size', 2), { id: 'color', label: 'Color', kind: 'color', def: '' }] },
        molecule: { title: 'Molecule', cat: 'Material', ins: [{ id: 'a', label: 'Part A', t: 'material' }, { id: 'b', label: 'Part B', t: 'material' }, { id: 'c', label: 'Part C', t: 'material' }, { id: 'd', label: 'Part D', t: 'material' }], outs: [{ id: 'mat', label: 'Material', t: 'material' }], fields: [
            { id: 'formula', label: 'Formula', kind: 'text', def: 'H₂O' }, num('size', 'Size', 3), { id: 'color', label: 'Color', kind: 'color', def: '#4aa3ff' }] },
        material: { title: 'Custom Material', cat: 'Material', ins: [], outs: [{ id: 'mat', label: 'Material', t: 'material' }], fields: [
            { id: 'name', label: 'Name', kind: 'text', def: 'Particle' }, num('density', 'Density', 1), num('size', 'Size', 2),
            { id: 'color', label: 'Color', kind: 'color', def: '#ffb347' }, { id: 'glow', label: 'Glow', kind: 'bool', def: false }] },
        gravity: { title: 'Gravity', cat: 'Force', ins: [P_IN], outs: [P_OUT], fields: [num('g', 'Strength m/s²', 9.81), num('dir', 'Direction °', 270)] },
        wind: { title: 'Wind', cat: 'Force', ins: [P_IN], outs: [P_OUT], fields: [num('x', 'X m/s', 1), num('y', 'Y m/s', 0), num('gust', 'Gusts', 0)] },
        drag: { title: 'Drag', cat: 'Force', ins: [P_IN], outs: [P_OUT], fields: [num('k', 'Amount', 0.1)] },
        turbulence: { title: 'Turbulence', cat: 'Force', ins: [P_IN], outs: [P_OUT], fields: [num('s', 'Strength', 1), num('scale', 'Scale', 1)] },
        attractor: { title: 'Attractor', cat: 'Force', ins: [P_IN], outs: [P_OUT], fields: [num('s', 'Strength', 5), num('x', 'X', 0), num('y', 'Y', 0), num('r', 'Radius', 50)] },
        vortex: { title: 'Vortex', cat: 'Force', ins: [P_IN], outs: [P_OUT], fields: [num('s', 'Spin', 3), num('x', 'X', 0), num('y', 'Y', 0)] },
        collision: { title: 'Collision', cat: 'Interaction', ins: [P_IN], outs: [P_OUT], fields: [num('bounce', 'Bounce', 0.4), num('friction', 'Friction', 0.2),
            { id: 'shapes', label: 'Hit drawing', kind: 'bool', def: true }, { id: 'self', label: 'Hit each other', kind: 'bool', def: false }] },
        reaction: { title: 'Reaction', cat: 'Interaction', ins: [{ id: 'a', label: 'Reactant A', t: 'particles' }, { id: 'b', label: 'Reactant B', t: 'particles' }, { id: 'prod', label: 'Product', t: 'material' }], outs: [P_OUT], fields: [
            { id: 'eq', label: 'Equation', kind: 'text', def: 'A + B → AB' }, num('energy', 'ΔH kJ/mol', 0), num('chance', 'Chance', 1)] },
        temperature: { title: 'Temperature', cat: 'Interaction', ins: [P_IN], outs: [P_OUT], fields: [num('t', 'Kelvin', 300), num('expand', 'Expansion', 0)] },
        lifetime: { title: 'Lifetime', cat: 'Appearance', ins: [P_IN], outs: [P_OUT], fields: [num('sec', 'Seconds', 3), num('rand', 'Random ±', 0.5)] },
        colorLife: { title: 'Color over Life', cat: 'Appearance', ins: [P_IN], outs: [P_OUT], fields: [{ id: 'c0', label: 'Start', kind: 'color', def: '#ffffff' }, { id: 'c1', label: 'End', kind: 'color', def: '#3b82f6' }] },
        sizeLife: { title: 'Size over Life', cat: 'Appearance', ins: [P_IN], outs: [P_OUT], fields: [num('s0', 'Start', 2), num('s1', 'End', 0.5)] },
        glow: { title: 'Glow', cat: 'Appearance', ins: [P_IN], outs: [P_OUT], fields: [num('amount', 'Amount', 1)] },
        value: { title: 'Value', cat: 'Math', ins: [], outs: [{ id: 'v', label: 'Value', t: 'value' }], fields: [num('v', 'Value', 1, false)] },
        expression: { title: 'Expression', cat: 'Math', ins: [], outs: [{ id: 'v', label: 'Value', t: 'value' }], fields: [{ id: 'expr', label: 'f(t) =', kind: 'text', def: '2·sin(t)', math: true }] },
        random: { title: 'Random', cat: 'Math', ins: [], outs: [{ id: 'v', label: 'Value', t: 'value' }], fields: [num('min', 'Min', 0, false), num('max', 'Max', 1, false)] },
        time: { title: 'Time', cat: 'Math', ins: [], outs: [{ id: 'v', label: 't (s)', t: 'value' }], fields: [] },
        system: { title: 'Particle System', cat: 'Output', ins: [P_IN], outs: [], fields: [{ id: 'name', label: 'Name', kind: 'text', def: 'Particles' }, num('max', 'Max particles', 5000, false), { id: 'show', label: 'Show in drawing', kind: 'bool', def: true }] }
    };
    var ORDER = ['Source', 'Material', 'Force', 'Interaction', 'Appearance', 'Math', 'Output'];

    // ---------- state ----------
    var el = null, view = { x: 80, y: 60, s: 1 }, sel = {}, undo = [], redo = [], ai = true, snap = true, zoomK = 1;
    // the drawing keeps a book of sheets; each sheet is its own node graph
    var book = function () {
        var d = A.doc;
        if (!d.chem) d.chem = { sheets: [], cur: 0 };
        if (!d.chem.sheets) { var old = d.chem; d.chem = { sheets: [{ name: 'Sheet 1', nodes: old.nodes || [], links: old.links || [], next: old.next || 1, view: old.view }], cur: 0 }; }
        if (!d.chem.sheets.length) d.chem.sheets.push({ name: 'Sheet 1', nodes: [], links: [], next: 1 });
        if (!(d.chem.cur >= 0 && d.chem.cur < d.chem.sheets.length)) d.chem.cur = 0;
        return d.chem;
    };
    var graph = function () { var b = book(); return b.sheets[b.cur]; };
    var nodeById = function (id) { return graph().nodes.filter(function (n) { return n.id === id; })[0]; };
    var val = function (n, f) { return n.v && n.v[f.id] !== undefined ? n.v[f.id] : f.def; };
    var linkTo = function (id, pin) { return graph().links.filter(function (l) { return l.to[0] === id && l.to[1] === pin; })[0]; };

    var saveT = null;
    function push() { undo.push(JSON.stringify(graph())); if (undo.length > 100) undo.shift(); redo = []; }
    function changed() {
        var d = A.doc; d.dirty = true; A.emit('change');
        clearTimeout(saveT); saveT = setTimeout(function () { A.saveSession(); }, 600);
    }
    function restore(s) { var b = book(), g = JSON.parse(s); g.name = b.sheets[b.cur].name; b.sheets[b.cur] = g; sel = {}; render(); changed(); }
    function setSheet(i) {
        var b = book(); if (i === b.cur || !b.sheets[i]) { sheetsUI(); return; }
        b.cur = i; undo = []; redo = []; sel = {}; closeMenu();
        var g = graph(); view = g.view ? { x: g.view.x, y: g.view.y, s: g.view.s } : { x: 80, y: 60, s: 1 };
        render(); changed(); if (!g.view && g.nodes.length) setTimeout(fit, 30);
    }
    function newSheet() {
        var b = book(), n = b.sheets.length + 1, names = b.sheets.map(function (s) { return s.name; });
        while (names.indexOf('Sheet ' + n) >= 0) n++;
        b.sheets.push({ name: 'Sheet ' + n, nodes: [], links: [], next: 1 });
        setSheet(b.sheets.length - 1);
        A.toast('New sheet: Sheet ' + n);
    }
    function sheetsUI() {
        if (!el) return;
        var b = book(), s = el.querySelector('.Ch_SheetSel');
        s.innerHTML = b.sheets.map(function (sh, i) { return '<option value="' + i + '"' + (i === b.cur ? ' selected' : '') + '>' + esc(sh.name) + (sh.nodes.length ? '  (' + sh.nodes.length + ')' : '') + '</option>'; }).join('') +
            '<option disabled>──────────</option><option value="new">＋ New sheet</option><option value="rename">Rename sheet…</option>' + (b.sheets.length > 1 ? '<option value="delete">Delete this sheet</option>' : '');
        s.value = String(b.cur);
    }
    function sheetMenu(v) {
        var b = book(), sh = b.sheets[b.cur];
        if (v === 'new') newSheet();
        else if (v === 'rename') { var nm = prompt('Sheet name', sh.name); if (nm && nm.trim()) { sh.name = nm.trim(); changed(); } sheetsUI(); }
        else if (v === 'delete') {
            if (sh.nodes.length && !confirm('Delete “' + sh.name + '” and its ' + sh.nodes.length + ' nodes?')) { sheetsUI(); return; }
            b.sheets.splice(b.cur, 1); b.cur = Math.max(0, b.cur - 1); var c = b.cur; b.cur = -1; setSheet(c);
        }
        else setSheet(+v);
    }
    function doUndo() { if (!undo.length) return; redo.push(JSON.stringify(graph())); restore(undo.pop()); }
    function doRedo() { if (!redo.length) return; undo.push(JSON.stringify(graph())); restore(redo.pop()); }

    function addNode(type, x, y, v) {
        var g = graph(), n = { id: g.next++, type: type, x: Math.round(x), y: Math.round(y), v: Object.assign({}, v || {}) };
        g.nodes.push(n); return n;
    }
    function connect(from, fp, to, tp) {
        var g = graph();
        g.links = g.links.filter(function (l) { return !(l.to[0] === to && l.to[1] === tp); });
        if (from !== to) g.links.push({ from: [from, fp], to: [to, tp] });
    }
    function pinType(n, pin, out) {
        var d = DEF[n.type]; if (!d) return null;
        var list = out ? d.outs : d.ins, p = list.filter(function (x) { return x.id === pin; })[0];
        if (p) return p.t;
        if (!out) { var f = d.fields.filter(function (x) { return 'f:' + x.id === pin; })[0]; if (f) return 'value'; }
        return null;
    }

    // ---------- drawing ----------
    function fieldHTML(n, f) {
        var v = val(n, f), linked = f.sock && linkTo(n.id, 'f:' + f.id), sock = f.sock ? '<span class="Ch_Sk in" data-pin="f:' + f.id + '" style="--pc:' + PIN.value + '"></span>' : '';
        var inner;
        if (linked) inner = '<span class="Ch_Fv Linked">linked</span>';
        else if (f.kind === 'num') inner = '<input class="Ch_In" data-f="' + f.id + '" type="text" inputmode="decimal" value="' + esc(v) + '">';
        else if (f.kind === 'text') inner = '<input class="Ch_In Wide" data-f="' + f.id + '" type="text" value="' + esc(v) + '">';
        else if (f.kind === 'sel') inner = '<select class="Ch_In" data-f="' + f.id + '">' + f.opts.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
        else if (f.kind === 'bool') inner = '<input class="Ch_Chk" data-f="' + f.id + '" type="checkbox"' + (v ? ' checked' : '') + '>';
        else if (f.kind === 'color') { var auto = !v && n.type === 'element'; inner = '<input class="Ch_Col" data-f="' + f.id + '" type="color" value="' + esc(auto ? (D.CATS[(D.BY[val(n, DEF.element.fields[0])] || {}).cat] || {}).color || '#ffffff' : v || '#ffffff') + '">' + (auto ? '<span class="Ch_Auto">auto</span>' : ''); }
        else if (f.kind === 'elem') { var e = D.BY[v] || D.BY.H; inner = '<button class="Ch_Elem" data-elem="' + f.id + '" style="--ec:' + D.CATS[e.cat].color + '"><b>' + e.sym + '</b><span>' + esc(e.name) + '</span></button>'; }
        return '<div class="Ch_Field' + (f.kind === 'text' ? ' Text' : '') + '">' + sock + '<span class="Ch_Fl">' + esc(f.label) + '</span>' + inner + '</div>';
    }
    function nodeHTML(n) {
        var d = DEF[n.type], c = CAT[d.cat], title = d.title;
        if (n.type === 'element') { var e = D.BY[val(n, d.fields[0])]; if (e) title = e.sym + ' · ' + e.name; }
        if (n.type === 'system') title = val(n, d.fields[0]) || d.title;
        var rows = '';
        var len = Math.max(d.ins.length, d.outs.length);
        for (var i = 0; i < len; i++) {
            var a = d.ins[i], b = d.outs[i];
            rows += '<div class="Ch_Row">' +
                (a ? '<span class="Ch_Pin"><span class="Ch_Sk in" data-pin="' + a.id + '" style="--pc:' + PIN[a.t] + '"></span>' + esc(a.label) + '</span>' : '<span></span>') +
                (b ? '<span class="Ch_Pin Out">' + esc(b.label) + '<span class="Ch_Sk out" data-pin="' + b.id + '" style="--pc:' + PIN[b.t] + '"></span></span>' : '') + '</div>';
        }
        return '<div class="Ch_H" style="--hc:' + c.head + '"><span class="Ch_Dot"></span><span class="Ch_T">' + esc(title) + '</span><span class="Ch_Cat">' + d.cat + '</span></div>' +
            '<div class="Ch_Rows">' + rows + d.fields.map(function (f) { return fieldHTML(n, f); }).join('') + '</div>';
    }
    function render() {
        if (!el) return;
        var world = el.querySelector('.Ch_World'), g = graph();
        world.querySelectorAll('.Ch_N').forEach(function (x) { x.remove(); });
        g.nodes.forEach(function (n) {
            if (!DEF[n.type]) return;
            var div = h('div', { class: 'Ch_N' + (sel[n.id] ? ' Sel' : ''), 'data-id': n.id, html: nodeHTML(n) });
            div.style.transform = 'translate(' + n.x + 'px,' + n.y + 'px)';
            world.appendChild(div);
        });
        el.querySelector('.Ch_Empty').hidden = !!g.nodes.length;
        el.querySelector('.Ch_Count').textContent = g.nodes.length + ' node' + (g.nodes.length === 1 ? '' : 's');
        sheetsUI();
        bindFields();
        applyView();
        requestAnimationFrame(wires);
    }
    function sockPos(id, pin, out) {
        var n = el.querySelector('.Ch_N[data-id="' + id + '"]'); if (!n) return null;
        var s = n.querySelector('.Ch_Sk.' + (out ? 'out' : 'in') + '[data-pin="' + pin + '"]'); if (!s) return null;
        var r = s.getBoundingClientRect(), v = el.querySelector('.Ch_View').getBoundingClientRect();
        return toWorld({ x: (r.left + r.width / 2 - v.left) / zoomK, y: (r.top + r.height / 2 - v.top) / zoomK });
    }
    var curve = function (a, b) { var dx = Math.max(40, Math.abs(b.x - a.x) * 0.5); return 'M' + a.x + ' ' + a.y + 'C' + (a.x + dx) + ' ' + a.y + ' ' + (b.x - dx) + ' ' + b.y + ' ' + b.x + ' ' + b.y; };
    var temp = null;
    function wires() {
        if (!el) return;
        var svg = el.querySelector('.Ch_Wires'), out = '';
        graph().links.forEach(function (l) {
            var a = sockPos(l.from[0], l.from[1], true), b = sockPos(l.to[0], l.to[1], false);
            if (!a || !b) return;
            var t = pinType(nodeById(l.from[0]), l.from[1], true), hot = sel[l.from[0]] || sel[l.to[0]];
            out += '<path class="' + (hot ? 'Hot' : '') + '" style="stroke:' + (PIN[t] || '#888') + '" d="' + curve(a, b) + '"/>';
        });
        if (temp) out += '<path class="Temp" style="stroke:' + (PIN[temp.t] || '#888') + '" d="' + (temp.out ? curve(temp.a, temp.b) : curve(temp.b, temp.a)) + '"/>';
        svg.innerHTML = out;
    }
    function applyView() {
        var w = el.querySelector('.Ch_World'), v = el.querySelector('.Ch_View'), gs = 16 * view.s;
        w.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.s + ')';
        v.style.backgroundSize = (gs * 8) + 'px ' + (gs * 8) + 'px, ' + (gs * 8) + 'px ' + (gs * 8) + 'px, ' + gs + 'px ' + gs + 'px, ' + gs + 'px ' + gs + 'px';
        v.style.backgroundPosition = view.x + 'px ' + view.y + 'px';
        el.querySelector('.Ch_Zoom').textContent = Math.round(view.s * 100) + '%';
        graph().view = { x: view.x, y: view.y, s: view.s };
    }
    var toWorld = function (p) { return { x: (p.x - view.x) / view.s, y: (p.y - view.y) / view.s }; };
    function local(e) { var r = el.querySelector('.Ch_View').getBoundingClientRect(); return { x: (e.clientX - r.left) / zoomK, y: (e.clientY - r.top) / zoomK }; }
    function zoomAt(p, k) {
        var s = Math.max(0.25, Math.min(2.5, view.s * k)); k = s / view.s;
        view.x = p.x - (p.x - view.x) * k; view.y = p.y - (p.y - view.y) * k; view.s = s; applyView(); wires();
    }
    function fit() {
        if (!el) return;
        var ns = el.querySelectorAll('.Ch_N'), v = el.querySelector('.Ch_View');
        if (!ns.length) { view = { x: 80, y: 60, s: 1 }; applyView(); return; }
        var x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
        graph().nodes.forEach(function (n) { var d = el.querySelector('.Ch_N[data-id="' + n.id + '"]'); if (!d) return; x1 = Math.min(x1, n.x); y1 = Math.min(y1, n.y); x2 = Math.max(x2, n.x + d.offsetWidth); y2 = Math.max(y2, n.y + d.offsetHeight); });
        var W = v.clientWidth - 140, H = v.clientHeight - 80;
        view.s = Math.max(0.25, Math.min(1.2, Math.min(W / (x2 - x1), H / (y2 - y1))));
        view.x = 60 + (W - (x2 - x1) * view.s) / 2 - x1 * view.s; view.y = 40 + (H - (y2 - y1) * view.s) / 2 - y1 * view.s;
        applyView(); wires();
    }

    // ---------- fields inside nodes ----------
    function bindFields() {
        el.querySelectorAll('.Ch_N').forEach(function (div) {
            var n = nodeById(+div.dataset.id);
            div.querySelectorAll('[data-f]').forEach(function (inp) {
                var f = DEF[n.type].fields.filter(function (x) { return x.id === inp.dataset.f; })[0];
                var commit = function () {
                    var v = f.kind === 'bool' ? inp.checked : f.kind === 'num' ? parseFloat(String(inp.value).replace('−', '-')) : inp.value;
                    if (f.kind === 'num' && !isFinite(v)) { inp.value = val(n, f); return; }
                    if (v === val(n, f)) return;
                    push(); n.v = n.v || {}; n.v[f.id] = v; changed();
                    if (f.kind === 'color' || (n.type === 'system' && f.id === 'name')) render();
                };
                inp.addEventListener(f.kind === 'bool' || f.kind === 'sel' || f.kind === 'color' ? 'change' : 'change', commit);
                inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') inp.blur(); });
            });
            div.querySelectorAll('[data-elem]').forEach(function (b) {
                b.addEventListener('click', function () {
                    openTable(function (e) { push(); n.v = n.v || {}; n.v.el = e.sym; changed(); render(); });
                });
            });
        });
    }

    // ---------- pointer: pan, zoom, select, move, wire ----------
    var ptrs = {}, act = null, lp = null;
    function onDown(e) {
        if (e.button === 2) return;
        var t = e.target, v = el.querySelector('.Ch_View');
        if (t.closest('input, select, textarea, .Ch_Elem, .Ch_Menu, .Ch_Tools')) return;
        closeMenu();
        ptrs[e.pointerId] = local(e);
        try { v.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
        var ids = Object.keys(ptrs);
        if (ids.length === 2) { // pinch
            clearTimeout(lp); temp = null; el.querySelector('.Ch_Box').style.display = 'none';
            var a = ptrs[ids[0]], b = ptrs[ids[1]];
            act = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), s0: view.s, c0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: { x: view.x, y: view.y } };
            return;
        }
        var p = ptrs[e.pointerId], sk = t.closest('.Ch_Sk'), nd = t.closest('.Ch_N');
        if (e.button === 1) { act = { type: 'pan', p0: p, v0: { x: view.x, y: view.y } }; e.preventDefault(); return; }
        if (sk && nd) {
            var id = +nd.dataset.id, pin = sk.dataset.pin, out = sk.classList.contains('out');
            if (!out) { // pick up the wire already in this input, or start one backwards
                var l = linkTo(id, pin);
                if (l) { push(); graph().links.splice(graph().links.indexOf(l), 1); var src = nodeById(l.from[0]); act = { type: 'wire', from: l.from, t: pinType(src, l.from[1], true), out: true, pushed: true }; temp = { a: sockPos(l.from[0], l.from[1], true), b: toWorld(p), t: act.t, out: true }; wires(); return; }
                act = { type: 'wire', to: [id, pin], t: pinType(nodeById(id), pin, false), out: false }; temp = { a: sockPos(id, pin, false), b: toWorld(p), t: act.t, out: false }; return;
            }
            act = { type: 'wire', from: [id, pin], t: pinType(nodeById(id), pin, true), out: true }; temp = { a: sockPos(id, pin, true), b: toWorld(p), t: act.t, out: true }; return;
        }
        if (nd) {
            var nid = +nd.dataset.id;
            var toggle = e.shiftKey || e.ctrlKey || e.metaKey, was = !!sel[nid];
            if (toggle) { if (was) delete sel[nid]; else sel[nid] = 1; }
            else if (!was) { sel = {}; sel[nid] = 1; }
            markSel();
            var start = {}; graph().nodes.forEach(function (n) { if (sel[n.id]) start[n.id] = { x: n.x, y: n.y }; });
            act = { type: 'move', p0: p, start: start, moved: false, id: nid, narrow: !toggle && was };
            return;
        }
        // empty space: drag a box to select (Shift / Ctrl adds); two fingers or the middle mouse button pan; long-press = Add menu
        act = { type: 'box', p0: p, add: e.shiftKey || e.ctrlKey || e.metaKey, moved: false };
        clearTimeout(lp);
        lp = setTimeout(function () { if (act && act.type === 'box' && !act.moved) { act = null; openMenu(p); } }, 520);
    }
    function onMove(e) {
        if (!ptrs[e.pointerId]) return;
        var p = ptrs[e.pointerId] = local(e);
        if (!act) return;
        if (act.type === 'pinch') {
            var ids = Object.keys(ptrs); if (ids.length < 2) return;
            var a = ptrs[ids[0]], b = ptrs[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            var s = Math.max(0.25, Math.min(2.5, act.s0 * d / Math.max(1, act.d0))), k = s / act.s0;
            view.s = s; view.x = c.x - (act.c0.x - act.v0.x) * k; view.y = c.y - (act.c0.y - act.v0.y) * k;
            applyView(); wires(); return;
        }
        var dx = p.x - (act.p0 ? act.p0.x : p.x), dy = p.y - (act.p0 ? act.p0.y : p.y);
        if (act.type === 'pan') {
            if (Math.hypot(dx, dy) > 4) { act.moved = true; clearTimeout(lp); }
            view.x = act.v0.x + dx; view.y = act.v0.y + dy; applyView(); return;
        }
        if (act.type === 'move') {
            if (!act.moved && Math.hypot(dx, dy) < 3) return;
            if (!act.moved) { push(); act.moved = true; }
            graph().nodes.forEach(function (n) {
                var s0 = act.start[n.id]; if (!s0) return;
                var x = s0.x + dx / view.s, y = s0.y + dy / view.s;
                if (snap) { x = Math.round(x / 16) * 16; y = Math.round(y / 16) * 16; }
                n.x = x; n.y = y;
                var d = el.querySelector('.Ch_N[data-id="' + n.id + '"]'); if (d) d.style.transform = 'translate(' + x + 'px,' + y + 'px)';
            });
            wires(); return;
        }
        if (act.type === 'wire') { temp.b = toWorld(p); wires(); return; }
        if (act.type === 'box') {
            if (!act.moved && Math.hypot(dx, dy) < 5) return;
            act.moved = true; clearTimeout(lp);
            var bx = el.querySelector('.Ch_Box'), x0 = Math.min(act.p0.x, p.x), y0 = Math.min(act.p0.y, p.y);
            bx.style.cssText = 'display:block;left:' + x0 + 'px;top:' + y0 + 'px;width:' + Math.abs(dx) + 'px;height:' + Math.abs(dy) + 'px';
            act.p1 = p;
            var wa = toWorld(act.p0), wb = toWorld(p), qx1 = Math.min(wa.x, wb.x), qx2 = Math.max(wa.x, wb.x), qy1 = Math.min(wa.y, wb.y), qy2 = Math.max(wa.y, wb.y);
            graph().nodes.forEach(function (n) { var d = el.querySelector('.Ch_N[data-id="' + n.id + '"]'); if (d) d.classList.toggle('Sel', (act.add && !!sel[n.id]) || (n.x < qx2 && n.x + d.offsetWidth > qx1 && n.y < qy2 && n.y + d.offsetHeight > qy1)); });
        }
    }
    function onUp(e) {
        if (!ptrs[e.pointerId]) return;
        var p = ptrs[e.pointerId]; delete ptrs[e.pointerId];
        clearTimeout(lp);
        if (!act) return;
        if (act.type === 'pinch') { if (!Object.keys(ptrs).length) act = null; return; }
        if (act.type === 'pan' && act.tap && !act.moved) { sel = {}; markSel(); }
        if (act.type === 'move' && act.moved) changed();
        if (act.type === 'move' && !act.moved && act.narrow) { sel = {}; sel[act.id] = 1; markSel(); } // tap one node of a selection: select just it
        if (act.type === 'wire') {
            var hit = document.elementFromPoint(e.clientX, e.clientY), sk = hit && hit.closest('.Ch_Sk'), nd = hit && hit.closest('.Ch_N');
            if (sk && nd) {
                var id = +nd.dataset.id, pin = sk.dataset.pin, isOut = sk.classList.contains('out'), n = nodeById(id);
                if (act.out && !isOut && pinType(n, pin, false) === act.t) { if (!act.pushed) push(); connect(act.from[0], act.from[1], id, pin); changed(); act.done = true; }
                else if (!act.out && isOut && pinType(n, pin, true) === act.t) { push(); connect(id, pin, act.to[0], act.to[1]); changed(); act.done = true; }
                else if (sk) A.toast('Those sockets don’t match: ' + (act.t || '') + ' wires connect to ' + (act.t || '') + ' sockets', 'warn');
            }
            if (act.pushed && !act.done) changed(); // wire pulled off and dropped: it stays removed
            temp = null; render();
        }
        if (act.type === 'box' && !act.p1 && !act.add) { sel = {}; markSel(); } // tap on empty grid clears
        if (act.type === 'box' && act.p1) {
            el.querySelector('.Ch_Box').style.display = 'none';
            if (!act.add) sel = {};
            var a = toWorld(act.p0), b = toWorld(act.p1), x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
            graph().nodes.forEach(function (n) { var d = el.querySelector('.Ch_N[data-id="' + n.id + '"]'); if (d && n.x < x2 && n.x + d.offsetWidth > x1 && n.y < y2 && n.y + d.offsetHeight > y1) sel[n.id] = 1; });
            markSel();
        }
        act = null;
    }
    function markSel() {
        el.querySelectorAll('.Ch_N').forEach(function (d) { d.classList.toggle('Sel', !!sel[d.dataset.id]); });
        var any = Object.keys(sel).length;
        el.querySelectorAll('[data-g=del],[data-g=dup]').forEach(function (b) { b.disabled = !any; });
        var sc = el.querySelector('.Ch_SelCount'); sc.hidden = !any; sc.textContent = any + ' selected';
        wires();
    }
    function delSel() {
        var ids = Object.keys(sel).map(Number); if (!ids.length) return;
        push(); var g = graph();
        g.nodes = g.nodes.filter(function (n) { return ids.indexOf(n.id) < 0; });
        g.links = g.links.filter(function (l) { return ids.indexOf(l.from[0]) < 0 && ids.indexOf(l.to[0]) < 0; });
        sel = {}; render(); changed();
    }
    function dupSel() {
        var ids = Object.keys(sel).map(Number); if (!ids.length) return;
        push(); var g = graph(), map = {};
        ids.forEach(function (id) { var n = nodeById(id); if (!n) return; var c = addNode(n.type, n.x + 32, n.y + 32, n.v); map[id] = c.id; });
        g.links.slice().forEach(function (l) { if (map[l.from[0]] && map[l.to[0]]) g.links.push({ from: [map[l.from[0]], l.from[1]], to: [map[l.to[0]], l.to[1]] }); });
        sel = {}; Object.keys(map).forEach(function (k) { sel[map[k]] = 1; });
        render(); changed();
    }

    // ---------- Add menu ----------
    var menuEl = null;
    function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
    function openMenu(at) {
        closeMenu();
        var v = el.querySelector('.Ch_View'), wp = toWorld(at);
        menuEl = h('div', { class: 'Ch_Menu' });
        var search = h('input', { type: 'text', placeholder: 'Search nodes…', class: 'Ch_Search' }), list = h('div', { class: 'Ch_Menu_List' });
        var fill = function () {
            var q = search.value.trim().toLowerCase(), out = '';
            ORDER.forEach(function (c) {
                var items = Object.keys(DEF).filter(function (k) { return DEF[k].cat === c && (!q || DEF[k].title.toLowerCase().indexOf(q) >= 0 || c.toLowerCase().indexOf(q) >= 0); });
                if (!items.length) return;
                out += '<div class="Ch_Menu_Cat"><span style="background:' + CAT[c].head + '"></span>' + c + '</div>' + items.map(function (k) { return '<button data-add="' + k + '">' + esc(DEF[k].title) + '</button>'; }).join('');
            });
            list.innerHTML = out || '<div class="Ch_Menu_None">No nodes match</div>';
        };
        search.addEventListener('input', fill);
        search.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Escape') closeMenu(); if (ev.key === 'Enter') { var b = list.querySelector('[data-add]'); if (b) b.click(); } });
        list.addEventListener('click', function (ev) {
            var b = ev.target.closest('[data-add]'); if (!b) return;
            push(); var n = addNode(b.dataset.add, snap ? Math.round(wp.x / 16) * 16 : wp.x, snap ? Math.round(wp.y / 16) * 16 : wp.y);
            sel = {}; sel[n.id] = 1; closeMenu(); render(); changed();
        });
        menuEl.appendChild(h('div', { class: 'Ch_Menu_Head', html: '<b>Add node</b>' }));
        menuEl.appendChild(search); menuEl.appendChild(list);
        fill();
        v.appendChild(menuEl);
        var W = v.clientWidth, H = v.clientHeight;
        menuEl.style.left = Math.max(8, Math.min(at.x, W - 250)) + 'px';
        menuEl.style.top = Math.max(8, Math.min(at.y, H - Math.min(420, H - 16) - 8)) + 'px';
        if (!('ontouchstart' in window)) search.focus();
    }

    // ---------- starter graphs (used by the chat until Claude is connected) ----------
    var RECIPES = {
        fire: { name: 'Fire', words: ['fire', 'flame', 'burn', 'torch', 'campfire'], chain: [
            ['material', { name: 'Flame', color: '#ff7a1a', glow: true, size: 3 }], ['emitter', { shape: 'Circle', rate: 120, speed: 1.5, dir: 90, spread: 25 }],
            ['turbulence', { s: 1.5 }], ['gravity', { g: 2, dir: 90 }], ['lifetime', { sec: 1.2, rand: 0.4 }], ['colorLife', { c0: '#ffd34d', c1: '#ff3b1a' }], ['sizeLife', { s0: 3, s1: 0.5 }], ['system', { name: 'Fire' }]] },
        smoke: { name: 'Smoke', words: ['smoke', 'steam', 'fog', 'mist'], chain: [
            ['material', { name: 'Smoke', color: '#888888', size: 3 }], ['emitter', { shape: 'Circle', rate: 40, speed: 0.8, dir: 90, spread: 20 }],
            ['wind', { x: 0.6, y: 0, gust: 0.3 }], ['turbulence', { s: 0.8, scale: 2 }], ['lifetime', { sec: 4, rand: 1 }], ['colorLife', { c0: '#9a9a9a', c1: '#222222' }], ['sizeLife', { s0: 2, s1: 8 }], ['system', { name: 'Smoke' }]] },
        rain: { name: 'Rain', words: ['rain', 'water', 'drip', 'drop', 'h2o', 'spray', 'fountain'], water: true, chain: [
            ['molecule', { formula: 'H₂O', color: '#4aa3ff', size: 1.5 }], ['emitter', { shape: 'Line', rate: 200, speed: 6, dir: 270, spread: 4 }],
            ['gravity', {}], ['collision', { bounce: 0.1, friction: 0.4 }], ['lifetime', { sec: 3, rand: 0.5 }], ['system', { name: 'Rain' }]] },
        snow: { name: 'Snow', words: ['snow', 'ice', 'frost', 'winter'], water: true, chain: [
            ['molecule', { formula: 'H₂O (ice)', color: '#ffffff', size: 2 }], ['emitter', { shape: 'Line', rate: 60, speed: 0.6, dir: 270, spread: 15 }],
            ['gravity', { g: 1.2 }], ['wind', { x: 0.4, gust: 0.5 }], ['turbulence', { s: 0.5 }], ['collision', { bounce: 0, friction: 0.9 }], ['lifetime', { sec: 8, rand: 2 }], ['system', { name: 'Snow' }]] },
        sparks: { name: 'Sparks', words: ['spark', 'sparks', 'weld', 'grind', 'firework'], chain: [
            ['element', { el: 'Fe', size: 1, color: '#fff4b0' }], ['emitter', { shape: 'Point', rate: 300, speed: 8, dir: 90, spread: 180, burst: true }],
            ['gravity', {}], ['collision', { bounce: 0.6, friction: 0.1 }], ['lifetime', { sec: 1, rand: 0.4 }], ['colorLife', { c0: '#fff4b0', c1: '#ff6a00' }], ['glow', { amount: 1.5 }], ['system', { name: 'Sparks' }]] },
        explosion: { name: 'Explosion', words: ['explosion', 'explode', 'blast', 'boom', 'bomb'], chain: [
            ['material', { name: 'Blast', color: '#ffb347', glow: true, size: 4 }], ['emitter', { shape: 'Point', rate: 800, speed: 15, dir: 90, spread: 360, burst: true }],
            ['drag', { k: 0.8 }], ['lifetime', { sec: 1.5, rand: 0.5 }], ['colorLife', { c0: '#fff2a8', c1: '#5a1a00' }], ['sizeLife', { s0: 4, s1: 1 }], ['glow', { amount: 2 }], ['system', { name: 'Explosion' }]] },
        salt: { name: 'Sodium + chlorine → salt', words: ['salt', 'nacl', 'sodium', 'chlorine', 'reaction', 'react'], salt: true }
    };
    function layoutChain(chain, x0, y0) {
        var prev = null, out = [];
        chain.forEach(function (c, i) {
            var row = Math.floor(i / 4), colI = i % 4; // 4 nodes per row, rows read left to right
            var n = addNode(c[0], x0 + colI * 256, y0 + row * 288 + (colI % 2) * 24, c[1]); out.push(n);
            if (prev) {
                if (DEF[n.type].ins.some(function (p) { return p.t === 'material'; }) && DEF[prev.type].outs[0] && DEF[prev.type].outs[0].t === 'material') connect(prev.id, 'mat', n.id, 'mat');
                else if (DEF[prev.type].outs[0] && DEF[prev.type].outs[0].t === 'particles' && DEF[n.type].ins[0]) connect(prev.id, 'out', n.id, 'in');
            }
            prev = n;
        });
        return out;
    }
    function build(key) {
        var r = RECIPES[key], g = graph(), y0 = 0;
        g.nodes.forEach(function (n) { y0 = Math.max(y0, n.y + 400); });
        push();
        if (r.salt) {
            var na = addNode('element', 0, y0, { el: 'Na' }), cl = addNode('element', 0, y0 + 220, { el: 'Cl' });
            var e1 = addNode('emitter', 256, y0, { shape: 'Point', rate: 40, speed: 2, dir: 0, spread: 30 }), e2 = addNode('emitter', 256, y0 + 280, { shape: 'Point', rate: 40, speed: 2, dir: 180, spread: 30 });
            var salt = addNode('molecule', 256, y0 + 560, { formula: 'NaCl', color: '#f2f2f2', size: 3 });
            var rx = addNode('reaction', 544, y0 + 140, { eq: '2Na + Cl₂ → 2NaCl', energy: -411, chance: 1 });
            var col = addNode('collision', 832, y0 + 140, { self: true }), sys = addNode('system', 1088, y0 + 140, { name: 'Salt reaction' });
            connect(na.id, 'mat', e1.id, 'mat'); connect(cl.id, 'mat', e2.id, 'mat'); connect(e1.id, 'out', rx.id, 'a'); connect(e2.id, 'out', rx.id, 'b');
            connect(salt.id, 'mat', rx.id, 'prod'); connect(rx.id, 'out', col.id, 'in'); connect(col.id, 'out', sys.id, 'in');
        } else {
            var ns = layoutChain(r.chain, r.water ? 256 : 0, y0);
            if (r.water) {
                var hN = addNode('element', 0, y0 - 40, { el: 'H' }), oN = addNode('element', 0, y0 + 200, { el: 'O' });
                connect(hN.id, 'mat', ns[0].id, 'a'); connect(oN.id, 'mat', ns[0].id, 'b');
            }
        }
        sel = {}; render(); changed(); setTimeout(fit, 30);
        return r.name;
    }

    // ---------- graphs built by Xuan AI ----------
    // spec: { sheet: 'new' | 'add' | 'replace', sheet_name, nodes: [{ ref, type, values }], links: [{ from: 'ref.pin', to: 'ref.pin' }] }
    function applyGraph(spec) {
        var fail = function (m) { throw new Error(m + '. No nodes were added.'); }, byRef = {}, list = spec.nodes || [], links = spec.links || [];
        if (list.length > 200) fail('Use at most 200 nodes');
        list.forEach(function (n) {
            var d = Object.prototype.hasOwnProperty.call(DEF, n.type) && DEF[n.type];
            if (!d) fail('There is no node type "' + n.type + '" (there is: ' + Object.keys(DEF).join(', ') + ')');
            if (!n.ref || byRef[n.ref] || /\./.test(n.ref)) fail('Each node needs its own ref, without a dot');
            var v = {};
            Object.keys(n.values || {}).forEach(function (k) {
                var f = d.fields.filter(function (x) { return x.id === k; })[0], x = n.values[k];
                if (!f) fail('A ' + n.type + ' node has no field "' + k + '" (it has: ' + (d.fields.map(function (q) { return q.id; }).join(', ') || 'none') + ')');
                if (f.kind === 'num') { x = +x; if (!isFinite(x)) fail(n.ref + '.' + k + ' needs a number'); }
                else if (f.kind === 'bool') x = !!x;
                else if (f.kind === 'sel') { if (f.opts.indexOf(x) < 0) fail(n.ref + '.' + k + ' must be one of ' + f.opts.join(', ')); }
                else if (f.kind === 'elem') { if (!D.BY[x]) fail(x + ' is not an element symbol'); }
                else if (f.kind === 'color') { if (x && !/^#[0-9a-f]{6}$/i.test(x)) fail(n.ref + '.' + k + ' must be "#rrggbb"'); }
                else { x = String(x).slice(0, 120); if (k === 'formula') x = toSub(x); }
                v[k] = x;
            });
            byRef[n.ref] = { type: n.type, v: v };
        });
        var ends = links.map(function (l) {
            var cut = function (s) { s = String(s); var i = s.indexOf('.'); return [s.slice(0, i), s.slice(i + 1)]; }, a = cut(l.from), b = cut(l.to);
            if (!byRef[a[0]] || !byRef[b[0]]) fail('The link ' + l.from + ' -> ' + l.to + ' uses a ref that is not in nodes');
            var ta = pinType(byRef[a[0]], a[1], true), tb = pinType(byRef[b[0]], b[1], false);
            if (!ta) fail(l.from + ' is not an output pin'); if (!tb) fail(l.to + ' is not an input pin');
            if (ta !== tb) fail(l.from + ' (' + ta + ') cannot be wired into ' + l.to + ' (' + tb + ')');
            return [a, b];
        });
        // columns: each node sits to the right of everything wired into it
        var col = {}; list.forEach(function (n) { col[n.ref] = 0; });
        for (var pass = 0, moved = true; moved; pass++) { if (pass > list.length) fail('The links make a loop'); moved = false; ends.forEach(function (e) { if (col[e[1][0]] <= col[e[0][0]]) { col[e[1][0]] = col[e[0][0]] + 1; moved = true; } }); }
        var b = book(), empty = !graph().nodes.length;
        if (spec.sheet !== 'add' && spec.sheet !== 'replace' && !empty) newSheet();
        push();
        var g = graph(), y0 = 0, fill = {}, ids = {};
        if (spec.sheet === 'replace') { g.nodes = []; g.links = []; }
        if (spec.sheet_name && spec.sheet !== 'add') b.sheets[b.cur].name = String(spec.sheet_name).slice(0, 60);
        g.nodes.forEach(function (n) { y0 = Math.max(y0, n.y + 400); });
        list.forEach(function (n) {
            var c = col[n.ref], d = DEF[n.type], y = fill[c] || 0;
            ids[n.ref] = addNode(n.type, c * 272, y0 + y, byRef[n.ref].v).id;
            fill[c] = y + 80 + 30 * (Math.max(d.ins.length, d.outs.length) + d.fields.length);
        });
        ends.forEach(function (e) { connect(ids[e[0][0]], e[0][1], ids[e[1][0]], e[1][1]); });
        sel = {}; render(); changed(); setTimeout(function () { if (el) fit(); }, 40);
        return { graph: g, ids: ids };
    }

    // ---------- AI chat ----------
    function chatAdd(who, html) {
        var log = el.querySelector('.Ch_Log');
        log.appendChild(h('div', { class: 'Ch_Msg ' + who, html: html }));
        log.scrollTop = log.scrollHeight;
    }
    function send(text) {
        text = (text || '').trim(); if (!text) return;
        chatAdd('Me', esc(text));
        var low = text.toLowerCase(), key = null;
        Object.keys(RECIPES).some(function (k) { if (RECIPES[k].words.some(function (w) { return low.indexOf(w) >= 0; })) { key = k; return true; } return false; });
        setTimeout(function () {
            if (key) {
                var name = build(key);
                chatAdd('Bot', 'I added a <b>' + esc(name) + '</b> particle graph. Change any value in the nodes, or wire in more forces from <b>Add</b>.<div class="Ch_Note">Claude isn’t connected to Xuan CAD yet, so this came from a built-in starter. When it is, Claude will build the graph from what you describe.</div>');
            } else {
                chatAdd('Bot', 'Claude isn’t connected to Xuan CAD yet, so I can’t build that from a description. For now I can add a starter graph: ' +
                    Object.keys(RECIPES).map(function (k) { return '<button class="Ch_Chip" data-say="' + esc(RECIPES[k].words[0]) + '">' + esc(RECIPES[k].name) + '</button>'; }).join(' '));
            }
        }, 250);
    }

    // ---------- Periodic table ----------
    function overlay(cls, title, body, onClose) {
        var back = h('div', { class: 'Ch_Over' }), box = h('div', { class: 'Ch_Win ' + cls });
        var x = h('button', { class: 'Ch_Win_X', html: I.close || '×', title: 'Close' });
        var close = function () { back.remove(); if (onClose) onClose(); };
        x.addEventListener('click', close);
        back.addEventListener('pointerdown', function (e) { if (e.target === back) close(); });
        box.appendChild(h('div', { class: 'Ch_Win_Head' }, [h('div', { class: 'Ch_Win_Title', html: title }), x]));
        box.appendChild(body); back.appendChild(box); el.appendChild(back);
        back.close = close;
        return back;
    }
    // the periodic table: used inside the Math window and when picking an element for a node
    // opts: onCell(e) on every tap, useLabel(e) / onUse(e) for the button on the info card
    function buildTable(opts) {
        var body = h('div', { class: 'PT_Body' }), grid = h('div', { class: 'PT_Grid' }), info = h('div', { class: 'PT_Info' });
        var legend = h('div', { class: 'PT_Legend' }), search = h('input', { type: 'text', class: 'PT_Search', placeholder: 'Search element, symbol or number' });
        Object.keys(D.CATS).forEach(function (k) { legend.appendChild(h('button', { 'data-cat': k, html: '<span style="background:' + D.CATS[k].color + '"></span>' + D.CATS[k].name })); });
        var cells = D.ELEMENTS.map(function (e) {
            var c = h('button', { class: 'PT_Cell', 'data-z': e.z, style: 'grid-column:' + e.col + ';grid-row:' + (e.row + 1) + ';--ec:' + D.CATS[e.cat].color,
                html: '<i>' + e.z + '</i><b>' + e.sym + '</b><span>' + esc(e.name) + '</span><em>' + e.mass + '</em>' });
            grid.appendChild(c); return c;
        });
        grid.appendChild(h('div', { class: 'PT_Ref', style: 'grid-column:3;grid-row:7', html: '57–71' }));
        grid.appendChild(h('div', { class: 'PT_Ref', style: 'grid-column:3;grid-row:8', html: '89–103' }));
        for (var g = 1; g <= 18; g++) grid.appendChild(h('div', { class: 'PT_GNum', style: 'grid-column:' + g + ';grid-row:1/2', text: g }));
        grid.appendChild(info);
        var show = function (e) {
            cells.forEach(function (c) { c.classList.toggle('Cur', +c.dataset.z === e.z); });
            info.style.setProperty('--ec', D.CATS[e.cat].color);
            info.innerHTML = '<div class="PT_Big"><i>' + e.z + '</i><b>' + e.sym + '</b><em>' + e.mass + '</em></div><div class="PT_Facts"><h4>' + esc(e.name) + '</h4>' +
                '<div><span>Category</span>' + D.CATS[e.cat].name + '</div><div><span>Atomic mass</span>' + e.mass + ' u</div>' +
                '<div><span>Group / Period</span>' + (e.group || '—') + ' / ' + e.period + '</div><div><span>Block · State</span>' + e.block + '-block · ' + e.phase + '</div>' +
                '<div class="PT_Act"><button class="Button Primary" data-use>' + opts.useLabel(e) + '</button></div></div>';
            info.querySelector('[data-use]').addEventListener('click', function () { opts.onUse(e); });
        };
        grid.addEventListener('click', function (ev) { var c = ev.target.closest('.PT_Cell'); if (!c) return; var e = D.ELEMENTS[c.dataset.z - 1]; show(e); if (opts.onCell) opts.onCell(e); });
        legend.addEventListener('click', function (ev) {
            var bt = ev.target.closest('[data-cat]'); if (!bt) return;
            var on = !bt.classList.contains('On');
            legend.querySelectorAll('button').forEach(function (x) { x.classList.remove('On'); });
            bt.classList.toggle('On', on);
            cells.forEach(function (c) { c.classList.toggle('Dim', on && D.ELEMENTS[c.dataset.z - 1].cat !== bt.dataset.cat); });
        });
        search.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
        search.addEventListener('input', function () {
            var q = search.value.trim().toLowerCase(), first = null;
            cells.forEach(function (c) {
                var e = D.ELEMENTS[c.dataset.z - 1], hit = !q || e.name.toLowerCase().indexOf(q) === 0 || e.sym.toLowerCase() === q || String(e.z) === q;
                c.classList.toggle('Dim', !hit); if (hit && q && !first) first = e;
            });
            if (first) show(first);
        });
        body.appendChild(h('div', { class: 'PT_Top' }, [search, legend]));
        if (opts.top) body.appendChild(opts.top);
        body.appendChild(h('div', { class: 'PT_Scroll' }, [grid]));
        show(D.BY.H);
        return body;
    }
    function addElementNode(e) {
        push(); var v = el.querySelector('.Ch_View'), wp = toWorld({ x: v.clientWidth / 2 - 100, y: v.clientHeight / 2 - 80 });
        var n = addNode('element', Math.round(wp.x / 16) * 16, Math.round(wp.y / 16) * 16, { el: e.sym }); sel = {}; sel[n.id] = 1; render(); changed();
    }
    function openTable(pick) { // pick an element for a node
        var win, body = buildTable({ useLabel: function (e) { return pick ? 'Use ' + e.sym + ' in node' : 'Add ' + e.sym + ' to graph'; }, onUse: function (e) { if (pick) pick(e); else addElementNode(e); win.close(); } });
        win = overlay('PT_Win', (I.ptable || '') + '<span>Periodic Table of the Elements</span>' + (pick ? '<span class="Ch_Pick">Tap an element to use it</span>' : ''), body);
    }

    // ---------- chemical formulas → nodes ----------
    var SUBS = '₀₁₂₃₄₅₆₇₈₉';
    var toSub = function (f) { return f.replace(/(\d+)/g, function (d) { return d.split('').map(function (c) { return SUBS[+c]; }).join(''); }); };
    // standard enthalpies of formation, ΔHf° in kJ/mol (elements in their standard state are 0)
    var DHF = { H2O: -285.8, CO2: -393.5, CO: -110.5, CH4: -74.8, C2H6: -84.7, C3H8: -103.8, C8H18: -250.1, C2H5OH: -277.7, CH3OH: -238.7, C6H12O6: -1273.3, C12H22O11: -2226.1,
        NaCl: -411.2, NaOH: -425.6, Na2O: -414.2, HCl: -92.3, KCl: -436.7, KOH: -424.8, NH3: -45.9, NO: 90.3, NO2: 33.2, N2O: 82.1, H2SO4: -814.0, SO2: -296.8, SO3: -395.7, H2S: -20.6,
        H2O2: -187.8, HNO3: -174.1, CaCO3: -1207.6, CaO: -635.1, 'Ca(OH)2': -985.2, MgO: -601.6, Al2O3: -1675.7, Fe2O3: -824.2, Fe3O4: -1118.4, FeO: -272.0, CuO: -157.3, ZnO: -350.5,
        SiO2: -910.7, KNO3: -494.6, NaHCO3: -950.8, Na2CO3: -1130.7, HF: -273.3, HBr: -36.3, HI: 26.5, O3: 142.7, C2H2: 226.7, C2H4: 52.4, C6H6: 49.1, CH3COOH: -484.3, AgCl: -127.0, PbO: -219.0 };
    function parseFormula(str) { // "Ca(OH)2·2H2O" → { atoms: {Ca:1,O:4,H:6}, order: [...] }
        var s = String(str).replace(/[₀-₉]/g, function (c) { return SUBS.indexOf(c); }).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]|\^?\d*[+-]$/g, '').replace(/\((aq|s|l|g)\)/gi, '').replace(/\s/g, '');
        var parts = s.split(/[·•.*]/), atoms = {}, order = [], pos = 0, src = '';
        var group = function () {
            var out = {};
            while (pos < src.length) {
                var ch = src[pos];
                if (ch === '(' || ch === '[') { pos++; var inner = group(); if (src[pos] !== ')' && src[pos] !== ']') throw new Error('Missing ) in ' + str); pos++; var m = /^\d+/.exec(src.slice(pos)), k = m ? +m[0] : 1; if (m) pos += m[0].length; Object.keys(inner).forEach(function (e) { out[e] = (out[e] || 0) + inner[e] * k; }); }
                else if (ch === ')' || ch === ']') return out;
                else { var mm = /^([A-Z][a-z]?)(\d*)/.exec(src.slice(pos)); if (!mm) throw new Error('I can’t read “' + src.slice(pos) + '” in ' + str); if (!D.BY[mm[1]]) throw new Error(mm[1] + ' isn’t an element'); pos += mm[0].length; out[mm[1]] = (out[mm[1]] || 0) + (mm[2] ? +mm[2] : 1); if (order.indexOf(mm[1]) < 0) order.push(mm[1]); }
            }
            return out;
        };
        parts.forEach(function (p) {
            var m = /^(\d+)(.*)$/.exec(p), k = 1; if (m && /^[A-Z(\[]/.test(m[2])) { k = +m[1]; p = m[2]; }
            src = p; pos = 0; var g = group(); if (pos < src.length) throw new Error('Extra ) in ' + str);
            Object.keys(g).forEach(function (e) { atoms[e] = (atoms[e] || 0) + g[e] * k; });
        });
        if (!order.length) throw new Error('Write a formula like H₂O or 2H₂ + O₂ → 2H₂O');
        return { atoms: atoms, order: order };
    }
    function parseChem(text) {
        var t = String(text || '').trim(); if (!t) throw new Error('Write a formula first, e.g. H₂O or 2H₂ + O₂ → 2H₂O');
        var sides = t.split(/\s*(?:→|⟶|->|=>|⇌|⇄|⟹|=)\s*/);
        if (sides.length > 2) throw new Error('Use one arrow (→) between the reactants and the products');
        var side = function (sd) {
            return sd.split(/\s+\+\s+|\s*\+\s*(?=\d*\s*[A-Z(\[])/).filter(function (x) { return x.trim(); }).map(function (c) {
                var m = /^\s*(\d+(?:\.\d+)?)?\s*(.+?)\s*$/.exec(c), coef = m[1] ? +m[1] : 1, f = m[2].replace(/\((aq|s|l|g)\)/gi, '').trim();
                var p = parseFormula(f), clean = f.replace(/[₀-₉]/g, function (ch) { return SUBS.indexOf(ch); });
                return { coef: coef, f: clean, pretty: toSub(clean), atoms: p.atoms, order: p.order };
            });
        };
        var L = side(sides[0]), R = sides.length > 1 ? side(sides[1]) : [];
        if (!L.length || (sides.length > 1 && !R.length)) throw new Error('Both sides of the arrow need a formula');
        return { reactants: L, products: R };
    }
    function balanceNote(eq) {
        var count = function (list) { var o = {}; list.forEach(function (c) { Object.keys(c.atoms).forEach(function (e) { o[e] = (o[e] || 0) + c.atoms[e] * c.coef; }); }); return o; };
        var l = count(eq.reactants), r = count(eq.products), bad = [];
        Object.keys(Object.assign({}, l, r)).forEach(function (e) { if ((l[e] || 0) !== (r[e] || 0)) bad.push(e + ' ' + (l[e] || 0) + ' → ' + (r[e] || 0)); });
        return bad;
    }
    function enthalpy(eq) { // ΔH = ΣΔHf(products) − ΣΔHf(reactants), per mole of reaction as written
        var sum = function (list) { var t = 0, ok = true; list.forEach(function (c) { var f = c.f.replace(/\s/g, ''), single = c.order.length === 1; var v = DHF[f]; if (v == null) { if (single) v = 0; else ok = false; } t += (v || 0) * c.coef; }); return ok ? t : null; };
        var p = sum(eq.products), r = sum(eq.reactants);
        return p == null || r == null ? null : Math.round((p - r) * 10) / 10;
    }
    // material chain for one compound: element nodes (one per element) → molecule (if more than one element or a multi-atom formula)
    function materialNodes(c, x, y) {
        var made = [];
        if (c.order.length === 1 && c.atoms[c.order[0]] === 1) { var e1 = addNode('element', x + 256, y, { el: c.order[0] }); made.push(e1); return { out: e1, nodes: made, h: 176 }; }
        var mol = addNode('molecule', x + 256, y, { formula: c.pretty });
        made.push(mol);
        var pins = ['a', 'b', 'c', 'd'];
        c.order.slice(0, 4).forEach(function (sym, i) { var en = addNode('element', x, y + i * 176, { el: sym }); made.push(en); connect(en.id, 'mat', mol.id, pins[i]); });
        return { out: mol, nodes: made, h: Math.max(1, Math.min(4, c.order.length)) * 176 };
    }
    function generate(text) {
        var eq = parseChem(text), g = graph(), y0 = 0, x0 = 0, made = [];
        g.nodes.forEach(function (n) { y0 = Math.max(y0, n.y + 420); });
        if (g.nodes.length) x0 = Math.min.apply(null, g.nodes.map(function (n) { return n.x; }));
        push();
        var notes = [];
        if (!eq.products.length) { // one compound: materials → emitter → particle system
            var c = eq.reactants[0], mt = materialNodes(c, x0, y0); made = made.concat(mt.nodes);
            var em = addNode('emitter', x0 + 544, y0, { shape: 'Point', rate: 50, speed: 1, dir: 90, spread: 30 });
            var sys = addNode('system', x0 + 832, y0, { name: c.pretty });
            connect(mt.out.id, 'mat', em.id, 'mat'); connect(em.id, 'out', sys.id, 'in'); made.push(em, sys);
            if (eq.reactants.length > 1) notes.push('only the first compound was used; write an arrow (→) for a reaction');
        } else { // reaction: reactant A and B emitters → reaction (product material) → collision → particle system
            var y = y0, ems = [];
            eq.reactants.slice(0, 2).forEach(function (c, i) {
                var mt = materialNodes(c, x0, y); made = made.concat(mt.nodes);
                var em = addNode('emitter', x0 + 544, y, { shape: 'Point', rate: 40, speed: 2, dir: i ? 180 : 0, spread: 30 });
                connect(mt.out.id, 'mat', em.id, 'mat'); made.push(em); ems.push(em); y += Math.max(mt.h, 304) + 32;
            });
            var pm = materialNodes(eq.products[0], x0, y); made = made.concat(pm.nodes);
            var dH = enthalpy(eq), pretty = eq.reactants.map(function (c) { return (c.coef !== 1 ? c.coef : '') + c.pretty; }).join(' + ') + ' → ' + eq.products.map(function (c) { return (c.coef !== 1 ? c.coef : '') + c.pretty; }).join(' + ');
            var my = y0 + (y - y0) / 2 - 120;
            var rx = addNode('reaction', x0 + 832, my, { eq: pretty, energy: dH == null ? 0 : dH, chance: 1 });
            var col = addNode('collision', x0 + 1120, my, { self: true });
            var sys2 = addNode('system', x0 + 1376, my, { name: eq.products.map(function (c) { return c.pretty; }).join(' + ') });
            connect(ems[0].id, 'out', rx.id, 'a'); if (ems[1]) connect(ems[1].id, 'out', rx.id, 'b');
            connect(pm.out.id, 'mat', rx.id, 'prod'); connect(rx.id, 'out', col.id, 'in'); connect(col.id, 'out', sys2.id, 'in');
            made.push(rx, col, sys2);
            if (dH == null) notes.push('ΔH isn’t in my table for every compound, so the Reaction node’s energy is 0; type the real value in');
            else notes.push('ΔH = ' + dH + ' kJ/mol (' + (dH < 0 ? 'gives off heat' : dH > 0 ? 'takes in heat' : 'no heat change') + ')');
            var bad = balanceNote(eq); if (bad.length) notes.push('not balanced: ' + bad.join(', '));
            if (eq.reactants.length > 2) notes.push('a Reaction node takes 2 reactants, so ' + eq.reactants.slice(2).map(function (c) { return c.pretty; }).join(', ') + ' wasn’t wired in');
            if (eq.products.length > 1) notes.push('the particles become ' + eq.products[0].pretty + ' (the first product)');
        }
        sel = {}; made.forEach(function (n) { sel[n.id] = 1; });
        render(); changed(); setTimeout(fit, 40);
        return { count: made.length, notes: notes };
    }

    // just the molecules that were typed, one node each: no emitters, no particle system
    // "H2O", "H2O + CO2", "H2O, CO2" or a reaction all work; a molecule written twice is placed once, a single atom becomes an Element node
    function placeMolecules(text) {
        var list = [], seen = {};
        String(text || '').split(/[,;\n]/).forEach(function (part, i, all) {
            if (!part.trim() && all.length > 1) return;
            var eq = parseChem(part);
            eq.reactants.concat(eq.products).forEach(function (c) { if (!seen[c.pretty]) { seen[c.pretty] = 1; list.push(c); } });
        });
        if (!list.length) throw new Error('Write a formula first, e.g. H₂O or H₂O + CO₂');
        push();
        var g = graph(), v = el.querySelector('.Ch_View'), old = g.nodes.slice();
        var made = list.map(function (c) {
            return c.order.length === 1 && c.atoms[c.order[0]] === 1 ? addNode('element', 0, 0, { el: c.order[0] }) : addNode('molecule', 0, 0, { formula: c.pretty });
        });
        sel = {}; made.forEach(function (n) { sel[n.id] = 1; });
        render(); // drawn once so the real sizes are known
        var size = function (n) { var d = el.querySelector('.Ch_N[data-id="' + n.id + '"]'); return { w: d ? d.offsetWidth : 208, h: d ? d.offsetHeight : 280 }; };
        var cw = 0, ch = 0, cols = Math.min(4, Math.ceil(Math.sqrt(made.length)));
        made.forEach(function (n) { var z = size(n); cw = Math.max(cw, z.w); ch = Math.max(ch, z.h); });
        var grid = function (q) { return Math.ceil(q / 16) * 16; }, sx = grid(cw + 32), sy = grid(ch + 32);
        var W = cols * sx - 32, H = Math.ceil(made.length / cols) * sy - 32, mid = toWorld({ x: v.clientWidth / 2, y: v.clientHeight / 2 });
        var x0 = grid(mid.x - W / 2), y0 = grid(mid.y - H / 2);
        // the middle of the view, moved right past any node that is already there
        for (var again = true; again;) {
            again = false;
            old.forEach(function (n) { var z = size(n); if (n.x < x0 + W + 16 && n.x + z.w + 16 > x0 && n.y < y0 + H + 16 && n.y + z.h + 16 > y0) { x0 = grid(n.x + z.w + 32); again = true; } });
        }
        made.forEach(function (n, i) { n.x = x0 + (i % cols) * sx; n.y = y0 + Math.floor(i / cols) * sy; });
        render(); changed();
        var a = toWorld({ x: 0, y: 0 }), b = toWorld({ x: v.clientWidth, y: v.clientHeight });
        if (x0 < a.x || y0 < a.y || x0 + W > b.x || y0 + H > b.y) fit(); // never place them out of sight
        return list.map(function (c) { return c.pretty; });
    }

    // ---------- Math ----------
    var lastInput = null;
    function insertText(inp, t) {
        if (!inp || !document.body.contains(inp)) return false;
        var s = inp.selectionStart != null ? inp.selectionStart : inp.value.length, e2 = inp.selectionEnd != null ? inp.selectionEnd : s;
        inp.value = inp.value.slice(0, s) + t + inp.value.slice(e2);
        try { inp.setSelectionRange(s + t.length, s + t.length); } catch (err) { /* ok */ }
        inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new Event('change'));
        return true;
    }
    var mathArea = 0;
    function openMath(startArea) {
        var target = lastInput, area = startArea != null ? startArea : mathArea, PT = D.MATH.length, body = h('div', { class: 'MT_Body' }), tabs = h('div', { class: 'MT_Tabs' }), grid = h('div', { class: 'MT_Grid' }), scroll = h('div', { class: 'MT_Scroll' }, [grid]), table = null;
        var pad = h('input', { type: 'text', class: 'MT_Pad', placeholder: 'Write an equation or a chemical formula, e.g. 2H₂ + O₂ → 2H₂O' });
        var gen = h('button', { class: 'Button MT_Gen', html: I.chem + '<span>Generate nodes</span>', title: 'Build the node set for the chemical formula or reaction in the box' });
        var mol = h('button', { class: 'Button MT_Gen MT_Mol', html: I.molecule + '<span>Add molecule to graph</span>', title: 'Place the typed molecule in the graph, e.g. H₂O. For several, put + or a comma between them' });
        var copy = h('button', { class: 'Button', text: 'Copy' }), ins = h('button', { class: 'Button Primary', text: target ? 'Insert into field' : 'Send to chat' }), node = h('button', { class: 'Button', text: 'Add as Expression node' });
        var clear = h('button', { class: 'Button', text: 'Clear' });
        pad.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
        D.MATH.forEach(function (a, i) { tabs.appendChild(h('button', { 'data-a': i, text: a.area })); });
        tabs.appendChild(h('button', { 'data-a': PT, class: 'MT_PTab', html: I.ptable + '<span>Periodic Table</span>' }));
        var chemRow = function () { // quick keys for writing formulas
            var row = h('div', { class: 'MT_ChemKeys' });
            ['₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉', '₀', '(', ')', ' + ', ' → ', ' ⇌ ', '·', '⁺', '⁻', '(aq)', '(s)', '(l)', '(g)'].forEach(function (k) { row.appendChild(h('button', { 'data-k': k, text: k.trim() })); });
            row.addEventListener('click', function (ev) { var b = ev.target.closest('[data-k]'); if (b) insertText(pad, b.dataset.k); });
            return row;
        };
        var fill = function () {
            mathArea = area;
            tabs.querySelectorAll('button').forEach(function (b) { b.classList.toggle('On', +b.dataset.a === area); });
            if (area === PT) { // periodic table: tap an element to write its symbol
                if (!table) table = buildTable({ top: chemRow(), onCell: function (e) { insertText(pad, e.sym); }, useLabel: function (e) { return 'Add ' + e.sym + ' as Element node'; }, onUse: function (e) { addElementNode(e); win.close(); } });
                scroll.innerHTML = ''; scroll.appendChild(table); scroll.classList.add('PT_In'); return;
            }
            if (scroll.firstChild !== grid) { scroll.innerHTML = ''; scroll.appendChild(grid); scroll.classList.remove('PT_In'); }
            var a = D.MATH[area];
            grid.className = 'MT_Grid' + (a.formulas ? ' Formulas' : '');
            grid.innerHTML = a.items.map(function (it, i) { return '<button data-i="' + i + '" title="' + esc(it[1]) + '"><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></button>'; }).join('');
        };
        tabs.addEventListener('click', function (ev) { var b = ev.target.closest('[data-a]'); if (b) { area = +b.dataset.a; fill(); } });
        grid.addEventListener('click', function (ev) {
            var b = ev.target.closest('[data-i]'); if (!b) return;
            var t = D.MATH[area].items[+b.dataset.i][0];
            if (!D.MATH[area].formulas && pad.value && !/\s$/.test(pad.value) && /^[a-z]/i.test(t) && t.length > 1) t = ' ' + t;
            insertText(pad, t);
        });
        copy.addEventListener('click', function () {
            var t = pad.value; if (!t) return;
            (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { A.toast('Copied ' + t); }, function () { pad.select(); document.execCommand('copy'); A.toast('Copied ' + t); });
        });
        clear.addEventListener('click', function () { pad.value = ''; });
        ins.addEventListener('click', function () {
            var t = pad.value; if (!t) return;
            if (target && insertText(target, t)) { win.close(); return; }
            var c = el.querySelector('.Ch_Input'); insertText(c, (c.value && !/\s$/.test(c.value) ? ' ' : '') + t); win.close(); c.focus();
        });
        node.addEventListener('click', function () {
            var t = pad.value || '2·sin(t)'; push();
            var v = el.querySelector('.Ch_View'), wp = toWorld({ x: v.clientWidth / 2 - 100, y: v.clientHeight / 2 - 50 });
            var n = addNode('expression', Math.round(wp.x / 16) * 16, Math.round(wp.y / 16) * 16, { expr: t }); sel = {}; sel[n.id] = 1; render(); changed(); win.close();
        });
        gen.addEventListener('click', function () {
            try {
                var r = generate(pad.value);
                win.close();
                A.toast('Made ' + r.count + ' nodes from ' + pad.value.trim() + (r.notes.length ? ' · ' + r.notes.join(' · ') : ''), r.notes.some(function (n) { return /not balanced|isn’t in|wasn’t/.test(n); }) ? 'warn' : undefined);
            } catch (err) { A.toast(err.message || String(err), 'warn'); pad.focus(); }
        });
        mol.addEventListener('click', function () {
            try {
                var names = placeMolecules(pad.value);
                win.close();
                A.toast('Added ' + names.join(', ') + ' to the graph');
            } catch (err) { A.toast(err.message || String(err), 'warn'); pad.focus(); }
        });
        pad.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) gen.click(); });
        body.appendChild(h('div', { class: 'MT_Top' }, [pad, clear, copy, mol, gen, node, ins]));
        body.appendChild(h('div', { class: 'MT_Main' }, [tabs, scroll]));
        var win = overlay('MT_Win', (I.math || '') + '<span>Math, Formulas &amp; Periodic Table</span>', body);
        fill();
    }

    // ---------- window ----------
    function open() {
        if (el) return;
        if (A.physics && A.physics.active) A.physics.stop();
        if (A.req || A.cmd) A.cancel();
        zoomK = A.measureZoom ? A.measureZoom() : 1;
        var g = graph(); view = g.view ? { x: g.view.x, y: g.view.y, s: g.view.s } : { x: 80, y: 60, s: 1 };
        undo = []; redo = []; sel = {};
        if (window.innerWidth / (zoomK || 1) < 760) ai = false;
        el = h('div', { class: 'Chem' + (ai ? '' : ' No_AI') });
        el.innerHTML =
            '<div class="Ch_Bar">' +
            '<div class="Ch_Crumb">' + I.chem + '<span>Chemistry</span><i>›</i><b>' + esc(A.doc.name || 'Drawing') + '</b><span class="Ch_Tag">Particles</span></div>' +
            '<div class="Ch_Pill"><button data-g="add" class="Ch_Add" title="Add node (Shift+A)"><b>+</b> Add</button><button data-g="sheet" class="Ch_Add" title="Create a new sheet (a new, empty graph)">' + I.newsheet + ' New sheet</button><select class="Ch_SheetSel" title="Sheets"></select></div>' +
            '<div class="Ch_Pill"><button data-g="undo" title="Undo (Ctrl+Z)">' + I.undo + '</button><button data-g="redo" title="Redo (Ctrl+Y)">' + I.redo + '</button></div>' +
            '<div class="Ch_Pill"><button data-g="selall" title="Select all (Ctrl+A)">' + I.selall + '</button><button data-g="dup" title="Duplicate (Ctrl+D)" disabled>' + I.copy + '</button><button data-g="del" title="Delete (Del)" disabled>' + (I.erase || I.close) + '</button></div>' +
            '<div class="Ch_Pill"><button data-g="out" title="Zoom out (−)">' + I.zoomout + '</button><span class="Ch_Zoom">100%</span><button data-g="in" title="Zoom in (+)">' + I.zoomin + '</button><button data-g="fit" title="Frame all (F)">' + I.zoomext + '</button></div>' +
            '<button data-g="snap" class="Ch_Tog' + (snap ? ' On' : '') + '" title="Snap nodes to the grid">' + I.snap + '<span>Snap</span></button>' +
            '<button data-g="ai" class="Ch_Tog' + (ai ? ' On' : '') + '" title="Show or hide the AI chat">' + I.ai + '<span>AI</span></button>' +
            '<button data-g="math" class="Ch_Tog Ch_MathBtn" title="Math symbols, equations, chemical formulas and the periodic table">' + I.math + '<span>Math</span></button>' +
            '<span class="Ch_Grow"></span><button data-g="export" class="Ch_Export" title="Send the particles made by each Particle System node to the drawing">' + I.psim + '<span>Export to drawing</span></button><button data-g="close" class="Ch_X" title="Close (Esc)">' + I.close + '</button></div>' +
            '<div class="Ch_Main"><div class="Ch_View" tabindex="-1"><div class="Ch_World"><svg class="Ch_Wires" width="1" height="1"></svg></div><div class="Ch_Box"></div>' +
            '<div class="Ch_Empty" hidden>' + I.chem + '<p>Build particles with nodes</p><p class="Dim">Tap <b>+ Add</b>, long-press the grid, or ask the AI on the right.<br>Wire an <b>Element</b> into an <b>Emitter</b>, add forces, and end in a <b>Particle System</b>.</p></div>' +
            '<div class="Ch_Foot"><span class="Ch_Count"></span><span class="Ch_Count Ch_SelCount" hidden></span><span class="Ch_Hint">drag on the grid to select · tap a node to select it · two fingers (or middle mouse) to pan · pinch or wheel to zoom · drag a socket to connect · long-press to add</span></div>' +
            '</div>' +
            '<div class="Ch_AI"><div class="Ch_AI_Head">' + I.ai + '<b>Xuan AI</b><span>Particles</span></div>' +
            '<div class="Ch_Log"></div>' +
            '<div class="Ch_Compose"><textarea class="Ch_Input" rows="2" placeholder="Describe particles to make… e.g. “sparks from a grinder”"></textarea><button class="Ch_Send" title="Send">' + I.send + '</button></div></div></div>';
        document.querySelector('.App').appendChild(el);
        document.body.classList.add('Chem_Open');
        if (A.ai && A.ai.live) A.ai.mount(el.querySelector('.Ch_AI')); // the real agent, the same chat as beside the drawing
        else chatAdd('Bot', 'Hi! Describe the particles you want and I’ll build the node graph for you.<div class="Ch_Chips">' +
            ['fire', 'smoke', 'rain', 'snow', 'sparks', 'explosion', 'salt'].map(function (k) { return '<button class="Ch_Chip" data-say="' + RECIPES[k].words[0] + '">' + RECIPES[k].name + '</button>'; }).join('') + '</div>');
        // events
        var v = el.querySelector('.Ch_View');
        v.addEventListener('pointerdown', onDown);
        v.addEventListener('pointermove', onMove);
        v.addEventListener('pointerup', onUp);
        v.addEventListener('pointercancel', onUp);
        v.addEventListener('contextmenu', function (e) { if (e.target.closest('input, textarea, .Ch_Menu')) return; e.preventDefault(); if (!e.target.closest('.Ch_N')) openMenu(local(e)); });
        v.addEventListener('wheel', function (e) { if (e.target.closest('.Ch_Menu')) return; e.preventDefault(); zoomAt(local(e), Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
        el.querySelector('.Ch_Bar').addEventListener('click', function (e) {
            var b = e.target.closest('[data-g]'); if (!b) return;
            var a = b.dataset.g, c = { x: v.clientWidth / 2, y: v.clientHeight / 2 };
            if (a === 'close') close();
            else if (a === 'export') {
                if (!A.particleSim) return;
                var names = A.particleSim.exportGraph(graph());
                if (!names.length) { A.toast('Nothing to export: wire an Emitter into a Particle System node first', 'warn'); return; }
                A.toast('Exported ' + names.join(', ') + ' — find ' + (names.length > 1 ? 'them' : 'it') + ' in the Particles panel (flask icon, left bar) and drag into the drawing');
                b.classList.add('Done'); setTimeout(function () { b.classList.remove('Done'); }, 1200);
            }
            else if (a === 'add') openMenu({ x: c.x - 120, y: 16 });
            else if (a === 'undo') doUndo(); else if (a === 'redo') doRedo();
            else if (a === 'del') delSel(); else if (a === 'dup') dupSel();
            else if (a === 'in') zoomAt(c, 1.2); else if (a === 'out') zoomAt(c, 1 / 1.2); else if (a === 'fit') fit();
            else if (a === 'snap') { snap = !snap; b.classList.toggle('On', snap); }
            else if (a === 'sheet') newSheet();
            else if (a === 'selall') { graph().nodes.forEach(function (n) { sel[n.id] = 1; }); markSel(); }
            else if (a === 'math') openMath();
            else if (a === 'ai') { ai = !ai; el.classList.toggle('No_AI', !ai); b.classList.toggle('On', ai); setTimeout(wires, 30); }
        });
        el.querySelector('.Ch_SheetSel').addEventListener('change', function (e) { sheetMenu(e.target.value); });
        el.addEventListener('focusin', function (e) { if (e.target.matches('.Ch_N input[type=text], .Ch_Input')) lastInput = e.target; });
        el.addEventListener('click', function (e) { var c = e.target.closest('.Ch_Chip'); if (c) send(c.dataset.say === 'salt' ? 'Make salt from sodium and chlorine' : 'Make ' + c.dataset.say); });
        var inp = el.querySelector('.Ch_Input');
        if (!(A.ai && A.ai.live)) { // the built-in starters; the agent's own box sends by itself
            inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(inp.value); inp.value = ''; } });
            el.querySelector('.Ch_Send').addEventListener('click', function () { send(inp.value); inp.value = ''; });
        }
        el.addEventListener('keydown', keys);
        window.addEventListener('resize', wires);
        render();
        if (!g.view && g.nodes.length) setTimeout(fit, 30);
        v.focus();
    }
    function keys(e) {
        e.stopPropagation();
        if (e.target.closest('input, textarea, select')) return;
        var k = e.key, c = e.ctrlKey || e.metaKey;
        if (k === 'Escape') { var o = el.querySelectorAll('.Ch_Over'); if (o.length) o[o.length - 1].close(); else if (menuEl) closeMenu(); else close(); }
        else if (c && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
        else if (c && (k === 'y' || k === 'Y')) { e.preventDefault(); doRedo(); }
        else if (c && (k === 'd' || k === 'D')) { e.preventDefault(); dupSel(); }
        else if (c && (k === 'a' || k === 'A')) { e.preventDefault(); graph().nodes.forEach(function (n) { sel[n.id] = 1; }); markSel(); }
        else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); delSel(); }
        else if (e.shiftKey && (k === 'A' || k === 'a')) { var v = el.querySelector('.Ch_View'); openMenu({ x: v.clientWidth / 2 - 120, y: 40 }); }
        else if (k === 'f' || k === 'F' || k === 'Home') fit();
        else if (k === '=' || k === '+') { var v1 = el.querySelector('.Ch_View'); zoomAt({ x: v1.clientWidth / 2, y: v1.clientHeight / 2 }, 1.2); }
        else if (k === '-') { var v2 = el.querySelector('.Ch_View'); zoomAt({ x: v2.clientWidth / 2, y: v2.clientHeight / 2 }, 1 / 1.2); }
    }
    function close() {
        if (!el) return;
        clearTimeout(saveT); A.saveSession();
        window.removeEventListener('resize', wires);
        if (A.ai && A.ai.live) A.ai.unmount();
        el.remove(); el = null; menuEl = null; temp = null; act = null; ptrs = {};
        document.body.classList.remove('Chem_Open');
    }

    A.define('CHEMISTRY', ['CHEM', 'PARTICLES'], function () { open(); }, { instant: true, label: 'Chemistry window (particles)' });
    A.chem = { open: open, close: close, openTable: openTable, openMath: openMath, send: send, build: build, generate: generate, placeMolecules: placeMolecules, parse: parseChem, enthalpy: enthalpy, newSheet: newSheet, setSheet: setSheet, DEF: DEF, applyGraph: applyGraph, isOpen: function () { return !!el; } };
})();
