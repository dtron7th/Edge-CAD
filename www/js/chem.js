/* Xuan CAD — Chemistry window (Physics tab > Particles > Chemistry): a molecule builder.
   Structural formulas are drawn by placing atoms and dragging bonds, by typing a formula or a name, or from the ready-made
   molecules. "Export to drawing" puts each molecule in the Particles panel. Molecules are saved with the drawing (doc.chem.mol).
   The chemistry itself (bonds, hydrogens, layouts, library) is in mol.js. */
(function () {
    var A = window.EdgeCAD, D = window.CHEMDATA, I = window.ICONS, M = window.MOL, L = 64; // L: pixels per bond
    var h = function (tag, attrs, kids) { return A.ui.h(tag, attrs, kids); };
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var COL = { H: '#f2f2f2', C: '#c3c8cf', N: '#6d9bff', O: '#ff6257', F: '#8fe06a', Cl: '#4fd35f', Br: '#d0693c', I: '#b06be0', S: '#f2cf3b', P: '#ff9d3a', Na: '#b18cff', K: '#b18cff', Li: '#b18cff', Ca: '#6fd08c', Mg: '#6fd08c', Fe: '#e08a4a', Si: '#e0b98a', B: '#f0a5a0' };
    var color = function (el) { return COL[el] || (D.CATS[(D.BY[el] || {}).cat] || {}).color || '#dddddd'; };
    var QUICK = ['C', 'H', 'O', 'N', 'F', 'P', 'S', 'Cl', 'Br', 'I', 'Na'];

    // ---------- state ----------
    var el = null, view = { x: 0, y: 0, s: 1 }, sel = {}, undo = [], redo = [], ai = true, snap = true, zoomK = 1, tool = 'build', cur = 'C', hs = [], extra = null;
    var fresh = function (name) { return { name: name, atoms: [], bonds: [], next: 1, autoH: true }; };
    var book = function () {
        var d = A.doc; if (!d.chem) d.chem = { sheets: [], cur: 0 };
        if (!d.chem.sheets) d.chem = { sheets: [Object.assign({ name: 'Sheet 1' }, d.chem)], cur: 0 }; // a node graph of an old version: kept in the file
        var b = d.chem.mol || (d.chem.mol = { sheets: [], cur: 0 });
        if (!b.sheets.length) b.sheets.push(fresh('Sheet 1'));
        if (!(b.cur >= 0 && b.cur < b.sheets.length)) b.cur = 0;
        return b;
    };
    var sheet = function () { var b = book(); return b.sheets[b.cur]; };
    var atom = function (id) { return sheet().atoms.filter(function (a) { return a.id === id; })[0]; };
    var bond = function (a, b) { return sheet().bonds.filter(function (x) { return (x.a === a && x.b === b) || (x.a === b && x.b === a); })[0]; };

    var saveT = null, mine = false, drawn = '';
    function push() { undo.push(JSON.stringify(sheet())); if (undo.length > 100) undo.shift(); redo = []; }
    function changed() {
        drawn = JSON.stringify(sheet());
        A.doc.dirty = true; mine = true; A.emit('change'); mine = false;
        clearTimeout(saveT); saveT = setTimeout(function () { A.saveSession(); }, 600);
    }
    function restore(s) { var b = book(), g = JSON.parse(s); g.name = b.sheets[b.cur].name; b.sheets[b.cur] = g; sel = {}; render(); changed(); }
    function doUndo() { if (!undo.length) return; redo.push(JSON.stringify(sheet())); restore(undo.pop()); }
    function doRedo() { if (!redo.length) return; undo.push(JSON.stringify(sheet())); restore(redo.pop()); }
    function setSheet(i) {
        var b = book(); if (i === b.cur || !b.sheets[i]) { sheetsUI(); return; }
        b.cur = i; undo = []; redo = []; sel = {}; closeMenu(); render(); changed(); fit();
    }
    function newSheet() {
        var b = book(), n = b.sheets.length + 1, names = b.sheets.map(function (s) { return s.name; });
        while (names.indexOf('Sheet ' + n) >= 0) n++;
        b.sheets.push(fresh('Sheet ' + n)); setSheet(b.sheets.length - 1); A.toast('New sheet: Sheet ' + n);
    }
    function sheetsUI() {
        if (!el) return;
        var b = book(), s = el.querySelector('.Ch_SheetSel');
        s.innerHTML = b.sheets.map(function (sh, i) { var n = M.parts(sh).length; return '<option value="' + i + '">' + esc(sh.name) + (n ? '  (' + n + ')' : '') + '</option>'; }).join('') +
            '<option disabled>──────────</option><option value="new">＋ New sheet</option><option value="rename">Rename sheet…</option>' + (b.sheets.length > 1 ? '<option value="delete">Delete this sheet</option>' : '');
        s.value = String(b.cur);
    }
    function sheetMenu(v) {
        var b = book(), sh = b.sheets[b.cur];
        if (v === 'new') newSheet();
        else if (v === 'rename') { var nm = prompt('Sheet name', sh.name); if (nm && nm.trim()) { sh.name = nm.trim(); changed(); } sheetsUI(); }
        else if (v === 'delete') {
            if (sh.atoms.length && !confirm('Delete “' + sh.name + '” and its molecules?')) { sheetsUI(); return; }
            b.sheets.splice(b.cur, 1); var c = Math.max(0, b.cur - 1); b.cur = -1; setSheet(c);
        } else setSheet(+v);
    }

    // ---------- drawing (also used for the pictures in the library) ----------
    var half = function (e) { return e.length > 1 ? 17 : 13; };
    function bondsSVG(m, hyd, s) {
        var at = M.byId(m), out = '', mid = {};
        M.rings(m).forEach(function (r) { // the second line of a double bond goes inside its ring
            var c = { x: 0, y: 0 }; r.forEach(function (i) { c.x += at[i].x * s / r.length; c.y += at[i].y * s / r.length; });
            r.forEach(function (i, k) { var j = r[(k + 1) % r.length], key = Math.min(i, j) + '_' + Math.max(i, j); if (!mid[key]) mid[key] = c; });
        });
        var line = function (x1, y1, x2, y2, c) { return '<line class="Mo_B' + (c || '') + '" x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '"/>'; };
        var one = function (ax, ay, bx, by, ea, eb, o, c, center) {
            var dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, flat = Math.abs(ux);
            var ta = 12 + (half(ea) - 11) * flat, tb = 12 + (half(eb) - 11) * flat; if (ta + tb > d - 6) ta = tb = Math.max(0, (d - 6) / 2);
            var off = function (k, cut) { out += line(ax + ux * (ta + cut) - uy * k, ay + uy * (ta + cut) + ux * k, bx - ux * (tb + cut) - uy * k, by - uy * (tb + cut) + ux * k, c); };
            if (o === 2 && center) { off(0, 0); var side = (center.x - ax) * -uy + (center.y - ay) * ux > 0 ? 1 : -1; off(7 * side, 3); }
            else if (o === 2) { off(-3.6, 0); off(3.6, 0); } else if (o === 3) { off(0, 0); off(-6.5, 0); off(6.5, 0); } else off(0, 0);
        };
        m.bonds.forEach(function (b) { var p = at[b.a], q = at[b.b]; if (p && q) one(p.x * s, p.y * s, q.x * s, q.y * s, p.el, q.el, b.o, M.ionic(p.el, q.el) && b.o === 1 ? ' Ion' : '', mid[Math.min(b.a, b.b) + '_' + Math.max(b.a, b.b)]); });
        hyd.forEach(function (x) { var p = at[x.p]; one(p.x * s, p.y * s, x.x * s, x.y * s, p.el, 'H', 1, ''); });
        return out;
    }
    function atomsSVG(m, hyd, s) {
        return hyd.map(function (x) { return '<text class="Mo_A Auto" fill="' + COL.H + '" x="' + (x.x * s).toFixed(1) + '" y="' + (x.y * s).toFixed(1) + '">H</text>'; }).join('') +
            m.atoms.map(function (a) {
                var x = a.x * s, y = a.y * s, q = a.q || 0, w = half(a.el) - 3;
                return '<text class="Mo_A" fill="' + color(a.el) + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '">' + a.el + '</text>' +
                    (q || a.rad ? '<text class="Mo_Q" fill="' + (q ? '#ffd479' : '#f2f2f2') + '" x="' + (x + w) + '" y="' + (y - 9) + '">' + (q ? (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '−') : '') + (a.rad ? '•' : '') + '</text>' : '');
            }).join('');
    }
    function box(pts, pad) { var b = { x1: 1e9, y1: 1e9, x2: -1e9, y2: -1e9 }; pts.forEach(function (p) { b.x1 = Math.min(b.x1, p.x); b.y1 = Math.min(b.y1, p.y); b.x2 = Math.max(b.x2, p.x); b.y2 = Math.max(b.y2, p.y); }); pad = pad || 0; return { x1: b.x1 - pad, y1: b.y1 - pad, x2: b.x2 + pad, y2: b.y2 + pad }; }
    function picture(m) {
        var hyd = M.hydrogens(m), b = box(m.atoms.concat(hyd).map(function (p) { return { x: p.x * L, y: p.y * L }; }), 24), w = Math.max(b.x2 - b.x1, 190), t = Math.max(b.y2 - b.y1, 130), cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2;
        return '<svg viewBox="' + (cx - w / 2) + ' ' + (cy - t / 2) + ' ' + w + ' ' + t + '" aria-hidden="true">' + bondsSVG(m, hyd, L) + atomsSVG(m, hyd, L) + '</svg>';
    }

    // every molecule on the sheet, with what it is
    function molecules() {
        var s = sheet(), nb = M.neighbors(s), at = M.byId(s);
        return M.parts(s).map(function (ids) {
            var m = M.sub(s, ids), info = M.identify(m, s.autoH), open = 0;
            if (!s.autoH) ids.forEach(function (i) { open += M.open(at[i], nb); });
            return Object.assign(info, { ids: ids, mol: m, open: open });
        });
    }
    function render() {
        if (!el) return;
        var s = sheet(), at = M.byId(s), nb = M.neighbors(s), out = '';
        Object.keys(sel).forEach(function (i) { if (!at[i]) delete sel[i]; });
        hs = s.autoH ? M.hydrogens(s, L) : [];
        s.atoms.forEach(function (a) { if (sel[a.id]) out += '<circle class="Mo_Sel" cx="' + a.x + '" cy="' + a.y + '" r="21"/>'; else if (!s.autoH && M.open(a, nb)) out += '<circle class="Mo_Open" cx="' + a.x + '" cy="' + a.y + '" r="19"/>'; });
        out += bondsSVG(s, hs, 1);
        if (extra) out += '<line class="Mo_B New" x1="' + extra.a.x + '" y1="' + extra.a.y + '" x2="' + extra.b.x + '" y2="' + extra.b.y + '"/>' + (extra.el ? '<text class="Mo_A" fill="' + color(extra.el) + '" x="' + extra.b.x + '" y="' + extra.b.y + '">' + extra.el + '</text>' : '<circle class="Mo_Sel" cx="' + extra.b.x + '" cy="' + extra.b.y + '" r="21"/>');
        out += atomsSVG(s, hs, 1);
        var mols = molecules();
        mols.forEach(function (q) {
            var own = {}; q.ids.forEach(function (i) { own[i] = 1; });
            var b = box(q.mol.atoms.concat(hs.filter(function (x) { return own[x.p]; }))), x = (b.x1 + b.x2) / 2, y = b.y2 + 42;
            if (q.name) { out += '<text class="Mo_Name" x="' + x + '" y="' + y + '">' + esc(q.name) + '</text>'; y += 18; }
            out += '<text class="Mo_Info" x="' + x + '" y="' + y + '">' + esc(q.pretty) + ' · ' + (Math.round(q.mass * 100) / 100) + ' g/mol</text>';
            if (q.open) out += '<text class="Mo_Info Warn" x="' + x + '" y="' + (y + 18) + '">' + q.open + ' open bond' + (q.open > 1 ? 's' : '') + '</text>';
        });
        el.querySelector('.Mo_World').innerHTML = out;
        el.querySelector('.Ch_Empty').hidden = !!s.atoms.length;
        el.querySelector('.Ch_Count').textContent = mols.length + ' molecule' + (mols.length === 1 ? '' : 's');
        var n = Object.keys(sel).length, sc = el.querySelector('.Ch_SelCount'); sc.hidden = !n; sc.textContent = n + ' selected';
        el.querySelectorAll('[data-g=del],[data-g=dup]').forEach(function (b) { b.disabled = !n; });
        el.querySelector('[data-g=undo]').disabled = !undo.length; el.querySelector('[data-g=redo]').disabled = !redo.length;
        el.querySelector('[data-g=autoh]').classList.toggle('On', s.autoH);
        sheetsUI(); applyView();
    }
    function toolsUI() {
        if (!el) return;
        el.querySelectorAll('[data-tool-b]').forEach(function (b) { b.classList.toggle('On', b.dataset.toolB === tool); });
        el.querySelector('.Ch_View').dataset.tool = tool;
        var list = QUICK.indexOf(cur) < 0 ? QUICK.concat(cur) : QUICK;
        el.querySelector('.Mo_Els').innerHTML = list.map(function (e) { return '<button data-el="' + e + '" title="' + esc(D.BY[e].name) + '" style="--mc:' + color(e) + '"' + (e === cur && tool === 'build' ? ' class="On"' : '') + '>' + e + '</button>'; }).join('') + '<button class="Mo_More" data-el="" title="Choose from the periodic table">More…</button>';
        el.querySelector('.Ch_Hint').textContent = tool === 'build' ? 'tap the grid to place ' + cur + ' · drag from an atom to bond · tap an H to swap it for ' + cur + ' · tap a bond for double or triple · drag the grid to pan' :
            tool === 'move' ? 'drag a molecule to move it · tap an atom first to move just that atom · drag on the grid to select' : 'tap an atom or a bond to erase it';
    }
    function setTool(t, e) { tool = t; if (e) cur = e; toolsUI(); }

    // ---------- view ----------
    function applyView() {
        var v = el.querySelector('.Ch_View'), gs = 16 * view.s;
        el.querySelector('.Mo_World').setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.s + ')');
        v.style.backgroundSize = (gs * 8) + 'px ' + (gs * 8) + 'px, ' + (gs * 8) + 'px ' + (gs * 8) + 'px, ' + gs + 'px ' + gs + 'px, ' + gs + 'px ' + gs + 'px';
        v.style.backgroundPosition = view.x + 'px ' + view.y + 'px';
        el.querySelector('.Ch_Zoom').textContent = Math.round(view.s * 100) + '%';
    }
    var toWorld = function (p) { return { x: (p.x - view.x) / view.s, y: (p.y - view.y) / view.s }; };
    function local(e) { var r = el.querySelector('.Ch_View').getBoundingClientRect(); return { x: (e.clientX - r.left) / zoomK, y: (e.clientY - r.top) / zoomK }; }
    function zoomAt(p, k) { var s = Math.max(0.25, Math.min(3, view.s * k)); k = s / view.s; view.x = p.x - (p.x - view.x) * k; view.y = p.y - (p.y - view.y) * k; view.s = s; applyView(); }
    function fit() {
        if (!el) return;
        var s = sheet(), v = el.querySelector('.Ch_View'), W = v.clientWidth, H = v.clientHeight;
        if (!s.atoms.length) { view = { x: W / 2, y: H / 2, s: 1 }; applyView(); return; }
        var b = box(s.atoms.concat(hs), 60); b.y2 += 40;
        view.s = Math.max(0.25, Math.min(1.4, Math.min(W / (b.x2 - b.x1), (H - 40) / (b.y2 - b.y1))));
        view.x = W / 2 - (b.x1 + b.x2) / 2 * view.s; view.y = (H - 30) / 2 - (b.y1 + b.y2) / 2 * view.s; applyView();
    }

    // ---------- building ----------
    var name = function (e) { return (D.BY[e] || {}).name || e; };
    var room = function (a) { return M.maxBonds(a) - M.used(a, M.neighbors(sheet())); };
    function full(a) { A.toast(name(a.el) + ' has no free bond left here (it makes ' + M.maxBonds(a) + ')', 'warn'); }
    function newAtom(e, x, y) { var s = sheet(), a = { id: s.next++, el: e, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }; s.atoms.push(a); return a; }
    function setOrder(b, o) {
        var s = sheet(), p = atom(b.a), q = atom(b.b), d = o - b.o;
        if (d > 0 && room(p) < d) { full(p); return false; } if (d > 0 && room(q) < d) { full(q); return false; }
        push(); s.bonds[s.bonds.indexOf(b)].o = o; render(); changed(); return true;
    }
    function cycle(b) { // single, double, triple as far as both atoms allow, then single again
        var most = Math.min(3, b.o + Math.min(room(atom(b.a)), room(atom(b.b))));
        if (most === 1) { A.toast('These two atoms can only share a single bond', 'warn'); return; }
        setOrder(b, b.o < most ? b.o + 1 : 1);
    }
    function link(a, b) { // drag from one atom to another
        var x = bond(a.id, b.id); if (x) { if (x.o < 3) setOrder(x, x.o + 1); return; }
        if (room(a) < 1) { full(a); return; } if (room(b) < 1) { full(b); return; }
        push(); sheet().bonds.push({ a: a.id, b: b.id, o: 1 }); render(); changed();
    }
    function grow(a, p) { // a new atom bonded to a
        if (room(a) < 1) { full(a); return; }
        if (M.maxBonds({ el: cur }) < 1) { A.toast(name(cur) + ' doesn’t bond', 'warn'); return; }
        push(); var n = newAtom(cur, p.x, p.y); sheet().bonds.push({ a: a.id, b: n.id, o: 1 }); render(); changed();
    }
    function swap(a, e) {
        if (a.el === e) return;
        var u = M.used(a, M.neighbors(sheet()));
        if (M.maxBonds({ el: e }) < u) { A.toast(name(e) + ' can’t hold ' + u + ' bonds', 'warn'); return; }
        push(); a = atom(a.id); a.el = e; delete a.q; delete a.rad; render(); changed();
    }
    function charge(a, d) { // d: +1, −1, or 'rad'
        var t = { el: a.el, q: a.q || 0, rad: a.rad || 0 }, u = M.used(a, M.neighbors(sheet()));
        if (d === 'rad') t.rad = t.rad ? 0 : 1; else t.q += d;
        if (Math.abs(t.q) > 4 || M.maxBonds(t) < u) { A.toast('That doesn’t fit the bonds ' + name(a.el) + ' has here', 'warn'); return; }
        push(); if (t.q) a.q = t.q; else delete a.q; if (t.rad) a.rad = 1; else delete a.rad; render(); changed();
    }
    function erase(ids, b) {
        push(); var s = sheet();
        if (b) s.bonds.splice(s.bonds.indexOf(b), 1);
        else { s.atoms = s.atoms.filter(function (a) { return ids.indexOf(a.id) < 0; }); s.bonds = s.bonds.filter(function (x) { return ids.indexOf(x.a) < 0 && ids.indexOf(x.b) < 0; }); }
        render(); changed();
    }
    function delSel() { var ids = Object.keys(sel).map(Number); if (ids.length) { sel = {}; erase(ids); } }
    var whole = function (id) { return M.parts(sheet()).filter(function (l) { return l.indexOf(id) >= 0; })[0] || []; };
    function pick(ids) { sel = {}; ids.forEach(function (i) { sel[i] = 1; }); render(); }
    function extent(ids) { // room a molecule takes, with its hydrogens and its name
        var o = {}; ids.forEach(function (i) { o[i] = 1; }); var b = box(sheet().atoms.filter(function (a) { return o[a.id]; }).concat(hs.filter(function (x) { return o[x.p]; })), 40);
        b.y2 += 50; if (b.x2 - b.x1 < 190) { var c = (b.x1 + b.x2) / 2; b.x1 = c - 95; b.x2 = c + 95; } return b;
    }
    // puts molecules (bond length 1) in the free space nearest the middle of the view
    function insert(list) {
        var s = sheet(), v = el.querySelector('.Ch_View'), made = [], c = toWorld({ x: v.clientWidth / 2, y: v.clientHeight / 2 });
        var busy = M.parts(s).map(extent), group = [], x = 0, y = 0, tall = 0;
        list.forEach(function (m) {
            var map = {}, ids = [];
            m.atoms.forEach(function (a) { var n = newAtom(a.el, a.x * L, a.y * L); if (a.q) n.q = a.q; if (a.rad) n.rad = a.rad; map[a.id] = n.id; ids.push(n.id); });
            m.bonds.forEach(function (b) { s.bonds.push({ a: map[b.a], b: map[b.b], o: b.o }); });
            if (!s.autoH) { var part = M.sub(s, ids); M.hydrogens(part, L).forEach(function (q) { var n = newAtom('H', q.x, q.y); s.bonds.push({ a: q.p, b: n.id, o: 1 }); ids.push(n.id); }); }
            hs = s.autoH ? M.hydrogens(s, L) : [];
            var b = extent(ids), w = b.x2 - b.x1; if (x && x + w > 1000) { x = 0; y += tall + 10; tall = 0; } // several: rows, like text
            shift(ids, x - b.x1, y - b.y1); x += w + 10; tall = Math.max(tall, b.y2 - b.y1); group.push(ids); made = made.concat(ids);
        });
        hs = s.autoH ? M.hydrogens(s, L) : [];
        var gb = box([].concat.apply([], group.map(extent).map(function (b) { return [{ x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 }]; }))), W = gb.x2 - gb.x1, T = gb.y2 - gb.y1;
        var x0 = c.x - W / 2, y0 = c.y - T / 2, free = function (x, y) { return !busy.some(function (b) { return b.x1 < x + W && b.x2 > x && b.y1 < y + T && b.y2 > y; }); };
        for (var r = 0, found = free(x0, y0); !found && r < 400; r++) for (var k = 0; k < 24 && !found; k++) { // the nearest free place, sideways first
            var g = k * Math.PI / 12, tx = c.x - W / 2 + Math.cos(g) * r * 32, ty = c.y - T / 2 + Math.sin(g) * r * 20; if (free(tx, ty)) { x0 = tx; y0 = ty; found = true; }
        }
        shift(made, x0 - gb.x1, y0 - gb.y1);
        sel = {}; render(); changed();
        var a = toWorld({ x: 0, y: 0 }), z = toWorld({ x: v.clientWidth, y: v.clientHeight }); if (x0 < a.x || y0 < a.y || x0 + W > z.x || y0 + T > z.y) fit();
        return made;
    }
    function shift(ids, dx, dy) { var o = {}; ids.forEach(function (i) { o[i] = 1; }); sheet().atoms.forEach(function (a) { if (o[a.id]) { a.x += dx; a.y += dy; } }); }
    function tidy() { // straightens the selected molecules, or all of them
        var s = sheet(), all = M.parts(s), some = all.filter(function (l) { return l.some(function (i) { return sel[i]; }); }); if (some.length) all = some; if (!s.atoms.length) return;
        push();
        all.forEach(function (ids) {
            var m = M.sub(s, ids), b = box(m.atoms), c = { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 }; if (m.atoms.length < 2) return;
            M.layout(m, s.autoH); var n = box(m.atoms); m.atoms.forEach(function (a) { a.x = (a.x - (n.x1 + n.x2) / 2) * L + c.x; a.y = (a.y - (n.y1 + n.y2) / 2) * L + c.y; });
        });
        hs = s.autoH ? M.hydrogens(s, L) : []; // tidy ones may have grown: keep them off each other
        var put = []; M.parts(s).forEach(function (ids) {
            for (var t = 0, hit = true; hit && t < 60; t++) { hit = false; var b = extent(ids); put.forEach(function (p) { if (hit) return; var q = extent(p); if (b.x1 < q.x2 && b.x2 > q.x1 && b.y1 < q.y2 && b.y2 > q.y1) { shift(ids, q.x2 - b.x1 + 2, 0); hs = s.autoH ? M.hydrogens(s, L) : []; hit = true; } }); }
            put.push(ids);
        });
        render(); changed();
    }
    function toggleH() {
        var s = sheet(); push();
        if (s.autoH) { M.hydrogens(s, L).forEach(function (q) { var n = newAtom('H', q.x, q.y); s.bonds.push({ a: q.p, b: n.id, o: 1 }); }); s.autoH = false; A.toast('Hydrogens are ordinary atoms now. Open bonds are marked instead of filled'); }
        else { s.autoH = true; A.toast('Open bonds are filled with hydrogen'); }
        render(); changed();
    }
    function dupSel() {
        var ids = Object.keys(sel).map(Number); if (!ids.length) return;
        push(); var s = sheet(), map = {}, b = extent(ids), dx = b.x2 - b.x1;
        ids.forEach(function (i) { var a = atom(i), n = newAtom(a.el, a.x + dx, a.y); if (a.q) n.q = a.q; if (a.rad) n.rad = a.rad; map[i] = n.id; });
        s.bonds.slice().forEach(function (x) { if (map[x.a] && map[x.b]) s.bonds.push({ a: map[x.a], b: map[x.b], o: x.o }); });
        sel = {}; ids.forEach(function (i) { sel[map[i]] = 1; }); render(); changed();
    }

    // ---------- pointer ----------
    var ptrs = {}, act = null, lp = null;
    function hit(p) {
        var best = null, s = sheet(), r = Math.max(20, 16 / view.s), try1 = function (d, lim, o) { if (d < lim && (!best || d < best.d)) best = Object.assign(o, { d: d }); };
        s.atoms.forEach(function (a) { try1(Math.hypot(a.x - p.x, a.y - p.y), r, { a: a }); });
        hs.forEach(function (x) { try1(Math.hypot(x.x - p.x, x.y - p.y), Math.min(r, 22), { h: x, a: atom(x.p) }); });
        if (best) return best;
        var at = M.byId(s);
        s.bonds.forEach(function (b) { var q = at[b.a], w = at[b.b], dx = w.x - q.x, dy = w.y - q.y, t = ((p.x - q.x) * dx + (p.y - q.y) * dy) / (dx * dx + dy * dy || 1); if (t > 0.1 && t < 0.9) try1(Math.hypot(q.x + dx * t - p.x, q.y + dy * t - p.y), Math.max(13, 13 / view.s), { b: b }); });
        return best || {};
    }
    function target(from, p) { // where a dragged bond ends: another atom, or a new one at a neat angle
        var t = hit(p); if (t.a && !t.h && t.a.id !== from.id) return { b: { x: t.a.x, y: t.a.y }, to: t.a };
        var a = Math.atan2(p.y - from.y, p.x - from.x), d = Math.hypot(p.x - from.x, p.y - from.y);
        if (snap) { a = Math.round(a / (Math.PI / 12)) * Math.PI / 12; d = L * Math.max(1, Math.round(d / L)); }
        return { b: { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d }, el: cur };
    }
    function drop() { clearTimeout(lp); if (act && act.type === 'move' && act.moved) changed(); act = null; extra = null; if (el) el.querySelector('.Ch_Box').style.display = 'none'; }
    function onDown(e) {
        if (e.button === 2 || e.target.closest('.Ch_Menu')) return;
        var v = el.querySelector('.Ch_View'); closeMenu();
        if (document.activeElement && document.activeElement !== v && el.contains(document.activeElement)) document.activeElement.blur();
        v.focus({ preventScroll: true });
        ptrs[e.pointerId] = local(e); try { v.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
        var ids = Object.keys(ptrs);
        if (ids.length === 2) {
            drop(); render(); var a = ptrs[ids[0]], b = ptrs[ids[1]];
            act = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), s0: view.s, c0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: { x: view.x, y: view.y } }; return;
        }
        if (ids.length > 2) return;
        var p = ptrs[e.pointerId], w = toWorld(p), t = hit(w), add = e.shiftKey || e.ctrlKey || e.metaKey;
        if (e.button === 1) { act = { type: 'pan', p0: p, v0: { x: view.x, y: view.y } }; e.preventDefault(); return; }
        if (tool === 'build') act = t.a ? { type: 'bond', p0: p, a: t.a, h: t.h } : t.b ? { type: 'order', p0: p, b: t.b } : { type: 'pan', p0: p, v0: { x: view.x, y: view.y }, tap: w };
        else if (tool === 'move') act = t.a ? { type: 'move', p0: p, a: t.a, add: add } : { type: 'box', p0: p, add: add };
        else act = { type: 'erase', p0: p, t: t };
        var here = act; clearTimeout(lp);
        if (e.pointerType !== 'mouse') lp = setTimeout(function () { if (act === here && !act.moved) { drop(); render(); openMenu(p); } }, 520);
    }
    function onMove(e) {
        if (!ptrs[e.pointerId]) return;
        var p = ptrs[e.pointerId] = local(e); if (!act) return;
        if (act.type === 'pinch') {
            var ids = Object.keys(ptrs); if (ids.length < 2) return;
            var a = ptrs[ids[0]], b = ptrs[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, s = Math.max(0.25, Math.min(3, act.s0 * d / Math.max(1, act.d0))), k = s / act.s0;
            view.s = s; view.x = c.x - (act.c0.x - act.v0.x) * k; view.y = c.y - (act.c0.y - act.v0.y) * k; applyView(); return;
        }
        var dx = p.x - act.p0.x, dy = p.y - act.p0.y;
        if (!act.moved && Math.hypot(dx, dy) < 7) return;
        var first = !act.moved; act.moved = true; clearTimeout(lp);
        if (act.type === 'pan') { view.x = act.v0.x + dx; view.y = act.v0.y + dy; applyView(); }
        else if (act.type === 'bond') { var w = toWorld(p), t = target(act.a, w); act.t = Math.hypot(w.x - act.a.x, w.y - act.a.y) > 26 ? t : null; extra = act.t ? { a: act.a, b: t.b, el: t.el } : null; render(); }
        else if (act.type === 'move') {
            if (first) { push(); if (!sel[act.a.id]) pick(whole(act.a.id)); act.from = {}; sheet().atoms.forEach(function (q) { if (sel[q.id]) act.from[q.id] = { x: q.x, y: q.y }; }); }
            sheet().atoms.forEach(function (q) { var o = act.from[q.id]; if (o) { q.x = o.x + dx / view.s; q.y = o.y + dy / view.s; } }); render();
        } else if (act.type === 'box') {
            act.p1 = p; el.querySelector('.Ch_Box').style.cssText = 'display:block;left:' + Math.min(act.p0.x, p.x) + 'px;top:' + Math.min(act.p0.y, p.y) + 'px;width:' + Math.abs(dx) + 'px;height:' + Math.abs(dy) + 'px';
        }
    }
    function onUp(e) {
        if (!ptrs[e.pointerId]) return;
        delete ptrs[e.pointerId]; clearTimeout(lp);
        var a = act; if (!a) return;
        if (a.type === 'pinch') { if (!Object.keys(ptrs).length) act = null; return; }
        act = null; extra = null; el.querySelector('.Ch_Box').style.display = 'none';
        if (e.type === 'pointercancel') { if (a.type === 'move' && a.moved) changed(); render(); return; }
        if (a.type === 'pan') {
            if (!a.moved && a.tap) { push(); var x = a.tap.x, y = a.tap.y; if (snap) { x = Math.round(x / 16) * 16; y = Math.round(y / 16) * 16; } newAtom(cur, x, y); sel = {}; render(); changed(); }
        } else if (a.type === 'bond') {
            if (a.moved) { if (a.t && a.t.to) link(a.a, a.t.to); else if (a.t) grow(a.a, a.t.b); render(); }
            else if (a.h) { if (cur !== 'H') { var k = 1 / M.HL; grow(a.a, { x: a.a.x + (a.h.x - a.a.x) * k, y: a.a.y + (a.h.y - a.a.y) * k }); } }
            else if (a.a.el !== cur) swap(a.a, cur); else pick(sel[a.a.id] ? [] : [a.a.id]);
        } else if (a.type === 'order') { if (!a.moved) cycle(a.b); }
        else if (a.type === 'move') { if (a.moved) changed(); else if (a.add) { if (sel[a.a.id]) delete sel[a.a.id]; else sel[a.a.id] = 1; render(); } else pick([a.a.id]); }
        else if (a.type === 'box') {
            if (!a.add) sel = {};
            if (a.p1) { var p = toWorld(a.p0), q = toWorld(a.p1); sheet().atoms.forEach(function (o) { if (o.x > Math.min(p.x, q.x) && o.x < Math.max(p.x, q.x) && o.y > Math.min(p.y, q.y) && o.y < Math.max(p.y, q.y)) sel[o.id] = 1; }); }
            render();
        } else if (a.type === 'erase' && !a.moved) {
            if (a.t.h) A.toast('That hydrogen fills an open bond by itself. Turn off Auto H to edit hydrogens', 'warn');
            else if (a.t.a) erase([a.t.a.id]); else if (a.t.b) erase(null, a.t.b);
        }
    }

    // ---------- right-click / long-press menu ----------
    var menuEl = null;
    function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
    function openMenu(at) {
        closeMenu();
        var v = el.querySelector('.Ch_View'), t = hit(toWorld(at)), rows = [], a = t.a, b = t.b, title = 'Molecules';
        if (a) {
            title = name(a.el) + (t.h ? ' (its hydrogen)' : '');
            rows = [['Change element…', function () { openTable(function (e) { swap(atom(a.id), e.sym); }); }], ['Charge +1', function () { charge(a, 1); }], ['Charge −1', function () { charge(a, -1); }], [a.rad ? 'Pair the electron' : 'Unpaired electron (radical)', function () { charge(a, 'rad'); }],
                ['Select the whole molecule', function () { setTool('move'); pick(whole(a.id)); }], ['Tidy this molecule', function () { pick(whole(a.id)); tidy(); }], ['Delete atom', function () { erase([a.id]); }], ['Delete molecule', function () { erase(whole(a.id)); }]];
        } else if (b) {
            title = 'Bond'; rows = [['Single bond', 1], ['Double bond', 2], ['Triple bond', 3]].filter(function (r) { return r[1] !== b.o; }).map(function (r) { return [r[0], function () { setOrder(b, r[1]); }]; }).concat([['Delete bond', function () { erase(null, b); }]]);
        } else rows = [['Ready-made molecules…', function () { openLibrary(); }], ['Math and periodic table…', function () { openMath(); }], ['Select all', selAll], ['Tidy all', function () { sel = {}; tidy(); }], ['Frame all', fit]];
        menuEl = h('div', { class: 'Ch_Menu' }, [h('div', { class: 'Ch_Menu_Head', html: '<b>' + esc(title) + '</b>' }), h('div', { class: 'Ch_Menu_List' }, rows.map(function (r) { return h('button', { text: r[0], onclick: function () { closeMenu(); r[1](); } }); }))]);
        v.appendChild(menuEl);
        menuEl.style.left = Math.max(8, Math.min(at.x, v.clientWidth - 248)) + 'px'; menuEl.style.top = Math.max(8, Math.min(at.y, v.clientHeight - menuEl.offsetHeight - 8)) + 'px';
    }
    function selAll() { setTool('move'); pick(sheet().atoms.map(function (a) { return a.id; })); }

    // ---------- ready-made molecules ----------
    // only: show just these (a formula with several shapes); done(x): what to do with the chosen one
    function openLibrary(only, title, done) {
        var win, body = h('div', { class: 'Mo_Lib' }), cards = h('div', { class: 'Mo_Cards' }), search = h('input', { type: 'text', class: 'PT_Search', placeholder: 'Search a name or formula' }), tabs = h('div', { class: 'Mo_Lib_Tabs' }), group = 'All';
        var all = only || M.library(), fill = function () {
            var q = search.value.trim().toLowerCase().replace(/[₀-₉]/g, function (d) { return SUBS.indexOf(d); });
            var list = all.filter(function (x) { return (group === 'All' || q || x.group === group) && (!q || x.name.toLowerCase().indexOf(q) >= 0 || x.formula.toLowerCase().indexOf(q) === 0 || x.also.some(function (n) { return n.toLowerCase().indexOf(q) >= 0; })); });
            cards.innerHTML = list.map(function (x) { return '<button class="Mo_Card" data-i="' + all.indexOf(x) + '">' + picture(x.mol) + '<b>' + esc(x.name) + '</b><span>' + esc(x.pretty) + '</span></button>'; }).join('') || '<div class="Mo_None">Nothing by that name. Type its formula in the box above the grid instead.</div>';
            tabs.querySelectorAll('button').forEach(function (b) { b.classList.toggle('On', b.textContent === group); });
        };
        ['All'].concat(M.groups).forEach(function (g) { tabs.appendChild(h('button', { text: g, onclick: function () { group = g; search.value = ''; fill(); } })); });
        search.addEventListener('input', fill); search.addEventListener('keydown', function (ev) { if (ev.key !== 'Escape') ev.stopPropagation(); });
        cards.addEventListener('click', function (ev) { var c = ev.target.closest('[data-i]'); if (!c) return; var x = all[+c.dataset.i]; win.close(); if (done) done(x); else { push(); insert([x.mol]); A.toast('Added ' + x.name); } });
        if (!only) body.appendChild(h('div', { class: 'Mo_Lib_Top' }, [search, tabs]));
        body.appendChild(cards); fill();
        win = overlay('Mo_LibWin', I.molecule + '<span>' + esc(title || 'Ready-made molecules') + '</span>', body);
    }

    // ---------- a formula or a name → molecules ----------
    // "H2O", "glucose", "H2O + CO2", "H2O, CO2" or a reaction: each different molecule is placed once
    function buildText(text, after) {
        var jobs = [], seen = {}, notes = [], loose = [];
        String(text || '').split(/[,;\n]/).forEach(function (part, i, all) {
            if (!part.trim() && all.length > 1) return;
            var byName = M.findName(part); if (byName) { if (!seen[byName.key]) { seen[byName.key] = 1; jobs.push({ x: [byName], f: byName.pretty }); } return; }
            var eq = parseChem(part), dH = eq.products.length ? enthalpy(eq) : null, bad = eq.products.length ? balanceNote(eq) : [];
            if (bad.length) notes.push('not balanced: ' + bad.join(', ')); else if (dH != null) notes.push('ΔH = ' + dH + ' kJ/mol (' + (dH < 0 ? 'gives off heat' : dH > 0 ? 'takes in heat' : 'no heat change') + ')');
            eq.reactants.concat(eq.products).forEach(function (c) {
                if (seen[c.f]) return; seen[c.f] = 1;
                var sup = /(?:\^?(\d)|([²³⁴]))?([+\-⁺⁻−])$/.exec(c.f), sign = sup ? (/[+⁺]/.test(sup[3]) ? 1 : -1) : 0, body = sup ? c.f.slice(0, sup.index) : c.f, n = 1;
                if (sup) { n = sup[2] ? '⁰¹²³⁴'.indexOf(sup[2]) : /\^\d/.test(sup[0]) ? +sup[1] : 1; if (sup[1] && !/\^/.test(sup[0])) body += sup[1]; }
                var counts = parseFormula(body).atoms, x = M.findFormula(body, counts, sign * n);
                if (x.length) { jobs.push({ x: x, f: c.pretty }); return; }
                if (sign) { var one = Object.keys(counts); if (one.length === 1 && counts[one[0]] === 1) { jobs.push({ m: { atoms: [{ id: 1, el: one[0], x: 0, y: 0, q: sign * n }], bonds: [] }, f: c.pretty }); return; } throw new Error('I don’t have the ion ' + c.pretty + '. Build it without the charge, then right-click or hold an atom to set its charge'); }
                var k = Object.keys(counts); // a single atom that gets no hydrogens stays an atom
                var m = k.length === 1 && counts[k[0]] === 1 ? { atoms: [{ id: 1, el: k[0], x: 0, y: 0 }], bonds: [] } : M.fromCounts(counts);
                if (k.length === 1 && counts[k[0]] === 1 && M.open(m.atoms[0], { 1: [] })) { M.open(m.atoms[0], { 1: [] }); notes.push('a lone ' + k[0] + ' atom fills up with hydrogen; turn off Auto H to keep it bare'); }
                M.layout(m, true); jobs.push({ m: m, f: c.pretty }); if (k.length > 1 || counts[k[0]] > 2) loose.push(c.pretty);
            });
        });
        if (!jobs.length) throw new Error('Write a formula or a name first, e.g. H₂O, C₆H₆ or glucose');
        var picked = [], step = function (i) { // formulas with several known shapes ask which one
            if (!el) return;
            if (i < jobs.length) { var j = jobs[i]; if (j.m) { picked.push(j); step(i + 1); } else if (j.x.length === 1) { picked.push({ m: j.x[0].mol, f: j.x[0].name }); step(i + 1); } else openLibrary(j.x, j.f + ' has several shapes. Which one?', function (x) { picked.push({ m: x.mol, f: x.name }); step(i + 1); }); return; }
            push(); insert(picked.map(function (p) { return p.m; }));
            if (loose.length) notes.unshift('one possible shape for ' + loose.join(', ') + '; change it if you need another');
            A.toast('Built ' + picked.map(function (p) { return p.f; }).join(', ') + (notes.length ? ' · ' + notes.join(' · ') : ''), bad(notes) ? 'warn' : undefined);
            if (after) after();
        }, bad = function (l) { return l.some(function (n) { return /^not balanced/.test(n); }); };
        return function () { step(0); };
    }
    function tryBuild(text, box, before) {
        try { var go = buildText(text, function () { if (box) box.value = ''; }); if (before) before(); go(); return true; }
        catch (err) { A.toast(err.message || String(err), 'warn'); if (box) box.focus(); return false; }
    }

    // ---------- molecules → particles ----------
    // the selected molecules, or all of them. Real data where there is any; otherwise an estimate from the size of the molecule
    function exportAll() {
        var list = molecules(), some = list.filter(function (q) { return q.ids.some(function (i) { return sel[i]; }); }), seen = {}, names = [], rough = [];
        if (some.length) list = some;
        if (!list.length) { A.toast('Nothing to export: build a molecule first', 'warn'); return; }
        var open = list.filter(function (q) { return q.open; }); if (open.length) { A.toast('Fill the open bonds first: ' + open.map(function (q) { return q.pretty; }).join(', ') + '. Auto H does it for you', 'warn'); return; }
        var label = {}; list.forEach(function (q) {
            var key = M.key(q.mol, sheet().autoH) + q.pretty; if (seen[key]) return; seen[key] = 1;
            var nm = q.name ? q.name + ' (' + q.pretty + ')' : q.pretty; while (label[nm]) nm += ' ' + (++label[nm]); label[nm] = 1;
            var single = q.mol.atoms.length === 1 && Object.keys(q.counts).length === 1 && !q.q, mat;
            if (single) mat = { id: 1, type: 'element', v: { el: q.mol.atoms[0].el } };
            else {
                var known = q.lib && !q.lib.phys && !q.q && A.particleSim.knows(q.lib.formula), p = q.lib && q.lib.phys; if (!known && !p) { p = M.guess(q.counts); rough.push(q.pretty); }
                var phys = null; if (!known) { phys = { ph: p.ph, rho: p.rho, cp: p.cp, M: q.mass / 1000, kt: p.ph === 3 ? 0.025 : 0.2, c: tint(q.counts) }; if (p.ph === 3) phys.alpha = 0.4;
                    if (p.ign) Object.assign(phys, p.ph === 3 ? { ign: p.ign, flame: 2200, fuel: 1, heat: 280, boom: 0.45, burnTo: q.counts.S ? 'smoke' : 'co2' } : { ign: p.ign, flame: 1300, fuel: 0.04, heat: 110 }); }
                mat = { id: 1, type: 'molecule', v: Object.assign({ formula: known ? q.lib.formula : q.pretty, label: nm, color: '' }, phys ? { phys: phys } : {}) };
            }
            names = names.concat(A.particleSim.exportGraph({ nodes: [mat, { id: 2, type: 'emitter', v: { speed: 1 } }, { id: 3, type: 'system', v: { name: nm } }], links: [{ from: [1, 'mat'], to: [2, 'mat'] }, { from: [2, 'out'], to: [3, 'in'] }],
                mol: JSON.parse(JSON.stringify({ atoms: q.mol.atoms, bonds: q.mol.bonds, autoH: sheet().autoH })) })); // mol: to open it here again
        });
        A.toast('Exported ' + names.join(', ') + '. Find ' + (names.length > 1 ? 'them' : 'it') + ' in the Particles panel (flask icon, left bar) and drag into the drawing' + (rough.length ? ' · density and state of ' + rough.join(', ') + ' are estimates' : ''));
        var b = el.querySelector('[data-g=export]'); b.classList.add('Done'); setTimeout(function () { b.classList.remove('Done'); }, 1200);
        return names;
    }
    // ---------- a particle of the Particles panel → its molecule here ----------
    var PLAIN = { steam: ['H2O'], ice: ['H2O'], snow: ['H2O'], saltwater: ['H2O', 'NaCl'], ethanolgas: ['ethanol'], brgas: ['Br2'], moltensalt: ['NaCl'], liqna: ['Na'], moltenfe: ['Fe'], liqsulfur: ['S'], mercurysolid: ['Hg'], hgvapor: ['Hg'] }; // materials whose name has no formula
    function lookUp(text) { // "Benzene (C₆H₆)", "glucose" or "NaCl" → { m, bare }, or null when it is not a molecule
        var t = String(text || '').trim(), p = /^(.*?)\s*\(([^()]*)\)$/.exec(t), x = M.findName(t) || (p && M.findName(p[1])); if (x) return { m: x.mol };
        var f = (p ? p[2] : t).replace(/[₀-₉]/g, function (d) { return SUBS.indexOf(d); }); if (!/^([A-Z][a-z]?\d*|[()]\d*)+$/.test(f) || (!p && !/\d|[A-Z].*[A-Z]/.test(f))) return null;
        try {
            var c = parseFormula(f).atoms, k = Object.keys(c); if (!k.length || k.some(function (e) { return !D.BY[e]; })) return null;
            if (k.length === 1 && c[k[0]] === 1) return { m: { atoms: [{ id: 1, el: k[0], x: 0, y: 0 }], bonds: [] }, bare: true }; // one atom: no hydrogens on it
            x = M.findFormula(f, c, 0); if (x.length) return { m: x[0].mol }; var m = M.fromCounts(c); M.layout(m, true); return { m: m };
        } catch (err) { return null; }
    }
    function moleculesOf(it) {
        if (it.mol) return [{ m: { atoms: it.mol.atoms.map(function (a) { return Object.assign({}, a, { x: a.x / L, y: a.y / L }); }), bonds: it.mol.bonds }, bare: !it.mol.autoH }];
        var got = [], keys = {}, add = function (q) { if (!q) return false; var k = M.key(q.m, !q.bare); if (!keys[k]) { keys[k] = 1; got.push(q); } return true; };
        if (it.emitters.length === 1 && add(lookUp(it.name))) return got;
        it.emitters.forEach(function (e) { var s = A.particleSim.species(e.sp); if (!add(lookUp(e.name)) && !(s && add(lookUp(s.name)))) (PLAIN[e.sp] || []).forEach(function (f) { add(lookUp(f)); }); });
        return got;
    }
    function show(it) { // opens the sheet that has it, or puts it on a sheet of its own
        var want = moleculesOf(it); if (!want.length) { A.toast(it.name + ' is not a single molecule, so there is nothing to show in Chemistry', 'warn'); return; }
        open(); var b = book(), keys = want.map(function (q) { return M.key(q.m, !q.bare); }), on = function (s) { // the atoms of all of them on this sheet, or null
            var ids = [], have = M.parts(s).map(function (l) { return { ids: l, k: M.key(M.sub(s, l), s.autoH) }; }); return keys.every(function (k) { var h1 = have.filter(function (h2) { return h2.k === k; })[0]; if (h1) ids = ids.concat(h1.ids); return h1; }) ? ids : null;
        };
        var at = [b.cur].concat(b.sheets.map(function (s, i) { return i; })).filter(function (i) { return on(b.sheets[i]); })[0], ids;
        if (at != null) { setSheet(at); ids = on(sheet()); }
        else {
            var bare = want.some(function (q) { return q.bare; }); if (sheet().atoms.length || !sheet().autoH || bare) {
                var names = b.sheets.map(function (s) { return s.name; }), n = it.name, i = 2; while (names.indexOf(n) >= 0) n = it.name + ' ' + i++; b.sheets.push(fresh(n)); setSheet(b.sheets.length - 1);
            }
            ids = insert(want.map(function (q) { return q.m; })); if (bare) { sheet().autoH = false; render(); changed(); } undo = []; // exactly as it is, without extra hydrogens
        }
        pick(ids); var v = el.querySelector('.Ch_View'), e = extent(ids); view.s = Math.max(0.25, Math.min(1.4, v.clientWidth / (e.x2 - e.x1), (v.clientHeight - 40) / (e.y2 - e.y1)));
        view.x = v.clientWidth / 2 - (e.x1 + e.x2) / 2 * view.s; view.y = (v.clientHeight - 30) / 2 - (e.y1 + e.y2) / 2 * view.s; applyView();
    }
    function tint(c) { // a color between those of its atoms, without the hydrogens
        var t = [0, 0, 0], n = 0; Object.keys(c).forEach(function (e) { if (e === 'H') return; var x = parseInt(color(e).slice(1), 16), w = c[e] * (e === 'C' ? 0.5 : 1); t[0] += (x >> 16 & 255) * w; t[1] += (x >> 8 & 255) * w; t[2] += (x & 255) * w; n += w; });
        return n ? '#' + t.map(function (v) { return ('0' + Math.round(v / n).toString(16)).slice(-2); }).join('') : '#f2f2f2';
    }

    // ---------- particle graphs built by Xuan AI ----------
    // Xuan AI still describes particles as nodes and links. They go straight to the particle engine and are not shown here.
    var P_IN = { id: 'in', label: 'Particles', t: 'particles' }, P_OUT = { id: 'out', label: 'Particles', t: 'particles' };
    var num = function (id, label, def, sock) { return { id: id, label: label, kind: 'num', def: def, sock: sock !== false }; };
    var DEF = {
        emitter: { ins: [{ id: 'mat', label: 'Material', t: 'material' }], outs: [P_OUT], fields: [
            { id: 'shape', label: 'Shape', kind: 'sel', def: 'Point', opts: ['Point', 'Line', 'Circle', 'Box', 'Selected shapes'] },
            num('rate', 'Rate /s', 50), num('speed', 'Speed m/s', 2), num('dir', 'Direction °', 90), num('spread', 'Spread °', 30),
            { id: 'burst', label: 'Burst once', kind: 'bool', def: false }] },
        element: { ins: [], outs: [{ id: 'mat', label: 'Material', t: 'material' }], fields: [
            { id: 'el', label: 'Element', kind: 'elem', def: 'H' }, num('size', 'Size', 2), { id: 'color', label: 'Color', kind: 'color', def: '' }] },
        molecule: { ins: [{ id: 'a', label: 'Part A', t: 'material' }, { id: 'b', label: 'Part B', t: 'material' }, { id: 'c', label: 'Part C', t: 'material' }, { id: 'd', label: 'Part D', t: 'material' }], outs: [{ id: 'mat', label: 'Material', t: 'material' }], fields: [
            { id: 'formula', label: 'Formula', kind: 'text', def: 'H₂O' }, num('size', 'Size', 3), { id: 'color', label: 'Color', kind: 'color', def: '#4aa3ff' }] },
        material: { ins: [], outs: [{ id: 'mat', label: 'Material', t: 'material' }], fields: [
            { id: 'name', label: 'Name', kind: 'text', def: 'Particle' }, num('density', 'Density', 1), num('size', 'Size', 2),
            { id: 'color', label: 'Color', kind: 'color', def: '#ffb347' }, { id: 'glow', label: 'Glow', kind: 'bool', def: false }] },
        gravity: { ins: [P_IN], outs: [P_OUT], fields: [num('g', 'Strength m/s²', 9.81), num('dir', 'Direction °', 270)] },
        wind: { ins: [P_IN], outs: [P_OUT], fields: [num('x', 'X m/s', 1), num('y', 'Y m/s', 0), num('gust', 'Gusts', 0)] },
        drag: { ins: [P_IN], outs: [P_OUT], fields: [num('k', 'Amount', 0.1)] },
        turbulence: { ins: [P_IN], outs: [P_OUT], fields: [num('s', 'Strength', 1), num('scale', 'Scale', 1)] },
        attractor: { ins: [P_IN], outs: [P_OUT], fields: [num('s', 'Strength', 5), num('x', 'X', 0), num('y', 'Y', 0), num('r', 'Radius', 50)] },
        vortex: { ins: [P_IN], outs: [P_OUT], fields: [num('s', 'Spin', 3), num('x', 'X', 0), num('y', 'Y', 0)] },
        collision: { ins: [P_IN], outs: [P_OUT], fields: [num('bounce', 'Bounce', 0.4), num('friction', 'Friction', 0.2),
            { id: 'shapes', label: 'Hit drawing', kind: 'bool', def: true }, { id: 'self', label: 'Hit each other', kind: 'bool', def: false }] },
        reaction: { ins: [{ id: 'a', label: 'Reactant A', t: 'particles' }, { id: 'b', label: 'Reactant B', t: 'particles' }, { id: 'prod', label: 'Product', t: 'material' }], outs: [P_OUT], fields: [
            { id: 'eq', label: 'Equation', kind: 'text', def: 'A + B → AB' }, num('energy', 'ΔH kJ/mol', 0), num('chance', 'Chance', 1)] },
        temperature: { ins: [P_IN], outs: [P_OUT], fields: [num('t', 'Kelvin', 300), num('expand', 'Expansion', 0)] },
        lifetime: { ins: [P_IN], outs: [P_OUT], fields: [num('sec', 'Seconds', 3), num('rand', 'Random ±', 0.5)] },
        colorLife: { ins: [P_IN], outs: [P_OUT], fields: [{ id: 'c0', label: 'Start', kind: 'color', def: '#ffffff' }, { id: 'c1', label: 'End', kind: 'color', def: '#3b82f6' }] },
        sizeLife: { ins: [P_IN], outs: [P_OUT], fields: [num('s0', 'Start', 2), num('s1', 'End', 0.5)] },
        glow: { ins: [P_IN], outs: [P_OUT], fields: [num('amount', 'Amount', 1)] },
        value: { ins: [], outs: [{ id: 'v', label: 'Value', t: 'value' }], fields: [num('v', 'Value', 1, false)] },
        expression: { ins: [], outs: [{ id: 'v', label: 'Value', t: 'value' }], fields: [{ id: 'expr', label: 'f(t) =', kind: 'text', def: '2·sin(t)', math: true }] },
        random: { ins: [], outs: [{ id: 'v', label: 'Value', t: 'value' }], fields: [num('min', 'Min', 0, false), num('max', 'Max', 1, false)] },
        time: { ins: [], outs: [{ id: 'v', label: 't (s)', t: 'value' }], fields: [] },
        system: { ins: [P_IN], outs: [], fields: [{ id: 'name', label: 'Name', kind: 'text', def: 'Particles' }, num('max', 'Max particles', 5000, false), { id: 'show', label: 'Show in drawing', kind: 'bool', def: true }] }
    };

    function pinType(n, pin, out) {
        var d = DEF[n.type]; if (!d) return null;
        var list = out ? d.outs : d.ins, p = list.filter(function (x) { return x.id === pin; })[0];
        if (p) return p.t;
        if (!out) { var f = d.fields.filter(function (x) { return 'f:' + x.id === pin; })[0]; if (f) return 'value'; }
        return null;
    }

    // spec: { nodes: [{ ref, type, values }], links: [{ from: 'ref.pin', to: 'ref.pin' }] }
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
        var ids = {}, g = { nodes: list.map(function (n, i) { ids[n.ref] = i + 1; return { id: i + 1, type: n.type, v: byRef[n.ref].v }; }), links: [] };
        ends.forEach(function (e) { g.links.push({ from: [ids[e[0][0]], e[0][1]], to: [ids[e[1][0]], e[1][1]] }); });
        var state = {}, walk = function (i) { if (state[i] === 1) fail('The links make a loop'); if (state[i]) return; state[i] = 1; g.links.forEach(function (l) { if (l.from[0] === i) walk(l.to[0]); }); state[i] = 2; };
        g.nodes.forEach(function (n) { walk(n.id); });
        return { graph: g, ids: ids };
    }

    // ---------- chat, for when Xuan AI is not connected ----------
    function chatAdd(who, html) { var log = el.querySelector('.Ch_Log'); log.appendChild(h('div', { class: 'Ch_Msg ' + who, html: html })); log.scrollTop = log.scrollHeight; }
    function send(text) {
        text = (text || '').trim(); if (!text) return;
        chatAdd('Me', esc(text));
        chatAdd('Bot', tryBuild(text) ? 'Done. Change any atom or bond on the grid.' : 'Xuan AI isn’t connected, so I only know formulas and the names in the library. Try <b>benzene</b> or <b>C2H6O</b>.');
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
    // the periodic table: used inside the Math window and when choosing an element to draw with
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

    function openTable(pickEl) {
        var win, body = buildTable({ useLabel: function (e) { return pickEl ? 'Use ' + e.sym : 'Draw with ' + e.sym; }, onUse: function (e) { win.close(); if (pickEl) pickEl(e); else setTool('build', e.sym); } });
        win = overlay('PT_Win', (I.ptable || '') + '<span>Periodic Table of the Elements</span><span class="Ch_Pick">Tap an element, then the blue button</span>', body);
    }

    // ---------- chemical formulas ----------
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
                c = c.replace(/^\s*[₀-₉]+/, function (n) { return n.replace(/[₀-₉]/g, function (x) { return SUBS.indexOf(x); }); }); // ₂H₂O means 2 H₂O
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

    // ---------- Math ----------
    function insertText(inp, t) {
        var s = inp.selectionStart != null ? inp.selectionStart : inp.value.length, e2 = inp.selectionEnd != null ? inp.selectionEnd : s;
        inp.value = inp.value.slice(0, s) + t + inp.value.slice(e2);
        try { inp.setSelectionRange(s + t.length, s + t.length); } catch (err) { /* ok */ }
        inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new Event('change'));
    }
    var mathArea = 0;
    function openMath(startArea) {
        var area = startArea != null ? startArea : mathArea, PT = D.MATH.length, body = h('div', { class: 'MT_Body' }), tabs = h('div', { class: 'MT_Tabs' }), grid = h('div', { class: 'MT_Grid' }), scroll = h('div', { class: 'MT_Scroll' }, [grid]), table = null;
        var pad = h('input', { type: 'text', class: 'MT_Pad', placeholder: 'Write an equation or a chemical formula, e.g. 2H₂ + O₂ → 2H₂O' });
        var mol = h('button', { class: 'Button MT_Gen MT_Mol', html: I.molecule + '<span>Build molecule</span>', title: 'Build the molecules in the box, e.g. H₂O. For several, put + or a comma between them' });
        var copy = h('button', { class: 'Button', text: 'Copy' }), ins = h('button', { class: 'Button Primary', text: 'Send to chat' }), clear = h('button', { class: 'Button', text: 'Clear' });
        pad.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') return; ev.stopPropagation(); if (ev.key === 'Enter') mol.click(); });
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
                if (!table) table = buildTable({ top: chemRow(), onCell: function (e) { insertText(pad, e.sym); }, useLabel: function (e) { return 'Draw with ' + e.sym; }, onUse: function (e) { win.close(); setTool('build', e.sym); } });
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
            var c = el.querySelector('.Ch_AI .Ch_Input'); if (!c) { A.toast('Enter your Pro key in the chat first', 'warn'); return; }
            if (!ai) el.querySelector('[data-g=ai]').click();
            insertText(c, (c.value && !/\s$/.test(c.value) ? ' ' : '') + t); win.close(); c.focus();
        });
        mol.addEventListener('click', function () { tryBuild(pad.value, pad, function () { win.close(); }); });
        body.appendChild(h('div', { class: 'MT_Top' }, [pad, clear, copy, mol, ins]));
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
        undo = []; redo = []; sel = {}; ptrs = {}; act = null; extra = null;
        if (window.innerWidth / (zoomK || 1) < 760) ai = false;
        el = h('div', { class: 'Chem' + (ai ? '' : ' No_AI') });
        el.innerHTML =
            '<div class="Ch_Bar">' +
            '<div class="Ch_Crumb">' + I.chem + '<span>Chemistry</span><i>›</i><b>' + esc(A.doc.name || 'Drawing') + '</b><span class="Ch_Tag">Molecules</span></div>' +
            '<div class="Ch_Pill"><button data-g="lib" class="Ch_Add" title="Ready-made molecules">' + I.molecule + ' Library</button><button data-g="sheet" class="Ch_Add" title="Create a new, empty sheet">' + I.newsheet + ' New sheet</button><select class="Ch_SheetSel" title="Sheets"></select></div>' +
            '<div class="Ch_Pill"><button data-g="undo" title="Undo (Ctrl+Z)">' + I.undo + '</button><button data-g="redo" title="Redo (Ctrl+Y)">' + I.redo + '</button></div>' +
            '<div class="Ch_Pill"><button data-g="selall" title="Select all (Ctrl+A)">' + I.selall + '</button><button data-g="dup" title="Duplicate (Ctrl+D)" disabled>' + I.copy + '</button><button data-g="del" title="Delete (Del)" disabled>' + (I.erase || I.close) + '</button></div>' +
            '<div class="Ch_Pill"><button data-g="out" title="Zoom out (−)">' + I.zoomout + '</button><span class="Ch_Zoom">100%</span><button data-g="in" title="Zoom in (+)">' + I.zoomin + '</button><button data-g="fit" title="Frame all (F)">' + I.zoomext + '</button></div>' +
            '<button data-g="snap" class="Ch_Tog' + (snap ? ' On' : '') + '" title="Snap atoms to the grid and bonds to neat angles">' + I.snap + '<span>Snap</span></button>' +
            '<button data-g="ai" class="Ch_Tog' + (ai ? ' On' : '') + '" title="Show or hide the AI chat">' + I.ai + '<span>AI</span></button>' +
            '<button data-g="math" class="Ch_Tog Ch_MathBtn" title="Math symbols, equations, chemical formulas and the periodic table">' + I.math + '<span>Math</span></button>' +
            '<span class="Ch_Grow"></span><button data-g="export" class="Ch_Export" title="Put the selected molecules, or all of them, in the Particles panel">' + I.psim + '<span>Export to drawing</span></button><button data-g="close" class="Ch_X" title="Close (Esc)">' + I.close + '</button></div>' +
            '<div class="Ch_Main"><div class="Mo_Col"><div class="Mo_Bar">' +
            '<div class="Ch_Pill Mo_Mode"><button data-tool-b="build">Build</button><button data-tool-b="move">Move</button><button data-tool-b="erase">Erase</button></div><div class="Ch_Pill Mo_Els"></div>' +
            '<button data-g="autoh" class="Ch_Tog" title="Fill open bonds with hydrogen">Auto H</button><button data-g="tidy" class="Ch_Tog" title="Straighten the selected molecules, or all of them">Tidy</button>' +
            '<form class="Mo_Type"><input type="text" placeholder="Formula or name: H2O, C6H6, glucose" aria-label="Formula or name" autocapitalize="off" autocomplete="off" spellcheck="false"><button class="Button Primary">Build</button></form></div>' +
            '<div class="Ch_View" tabindex="-1"><svg class="Mo_Svg"><g class="Mo_World"></g></svg><div class="Ch_Box"></div>' +
            '<div class="Ch_Empty" hidden>' + I.molecule + '<p>Build a molecule</p><p class="Dim">Tap the grid to place an atom, then drag from it to add the next one.<br>Or type a formula above, or open the <b>Library</b>.</p></div>' +
            '<div class="Ch_Foot"><span class="Ch_Count"></span><span class="Ch_Count Ch_SelCount" hidden></span><span class="Ch_Hint"></span></div>' +
            '</div></div>' +
            '<div class="Ch_AI"><div class="Ch_AI_Head">' + I.ai + '<b>Xuan AI</b><span>Chemistry</span></div>' +
            '<div class="Ch_Log"></div>' +
            '<div class="Ch_Compose"><textarea class="Ch_Input" rows="2" placeholder="A formula or a name, e.g. benzene"></textarea><button class="Ch_Send" title="Send">' + I.send + '</button></div></div></div>';
        document.querySelector('.App').appendChild(el);
        document.body.classList.add('Chem_Open');
        if (A.ai && A.ai.live) A.ai.mount(el.querySelector('.Ch_AI')); // the real agent, the same chat as beside the drawing
        else {
            chatAdd('Bot', 'Which molecule do you want?<div class="Ch_Chips">' + ['water', 'ethanol', 'benzene', 'glucose', 'caffeine'].map(function (k) { return '<button class="Ch_Chip" data-say="' + k + '">' + k + '</button>'; }).join('') + '</div>');
            var inp = el.querySelector('.Ch_Input');
            inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(inp.value); inp.value = ''; } });
            el.querySelector('.Ch_Send').addEventListener('click', function () { send(inp.value); inp.value = ''; });
            el.querySelector('.Ch_Log').addEventListener('click', function (e) { var c = e.target.closest('[data-say]'); if (c) send(c.dataset.say); });
        }
        var v = el.querySelector('.Ch_View');
        v.addEventListener('pointerdown', onDown); v.addEventListener('pointermove', onMove); v.addEventListener('pointerup', onUp); v.addEventListener('pointercancel', onUp);
        v.addEventListener('contextmenu', function (e) { e.preventDefault(); if (e.target.closest('.Ch_Menu') || e.pointerType === 'touch') return; openMenu(local(e)); });
        v.addEventListener('wheel', function (e) { if (e.target.closest('.Ch_Menu')) return; e.preventDefault(); zoomAt(local(e), Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
        el.addEventListener('click', function (e) {
            var b = e.target.closest('[data-g], [data-tool-b], [data-el]'); if (!b || b.closest('.Ch_Over')) return;
            var a = b.dataset.g, c = { x: v.clientWidth / 2, y: v.clientHeight / 2 };
            if (b.dataset.toolB) setTool(b.dataset.toolB);
            else if (b.dataset.el != null) { if (b.dataset.el) setTool('build', b.dataset.el); else openTable(); }
            else if (a === 'close') { close(); return; }
            else if (a === 'export') exportAll(); else if (a === 'lib') openLibrary(); else if (a === 'math') openMath();
            else if (a === 'undo') doUndo(); else if (a === 'redo') doRedo(); else if (a === 'del') delSel(); else if (a === 'dup') dupSel(); else if (a === 'selall') selAll();
            else if (a === 'in') zoomAt(c, 1.2); else if (a === 'out') zoomAt(c, 1 / 1.2); else if (a === 'fit') fit();
            else if (a === 'snap') { snap = !snap; b.classList.toggle('On', snap); }
            else if (a === 'sheet') newSheet(); else if (a === 'autoh') toggleH(); else if (a === 'tidy') tidy();
            else if (a === 'ai') { ai = !ai; el.classList.toggle('No_AI', !ai); b.classList.toggle('On', ai); }
            if (!el.querySelector('.Ch_Over')) v.focus({ preventScroll: true });
        });
        el.querySelector('.Ch_SheetSel').addEventListener('change', function (e) { sheetMenu(e.target.value); });
        var type = el.querySelector('.Mo_Type'), box1 = type.querySelector('input');
        type.addEventListener('submit', function (e) { e.preventDefault(); tryBuild(box1.value, box1); });
        el.addEventListener('keydown', keys);
        render(); toolsUI(); drawn = JSON.stringify(sheet()); fit(); v.focus();
    }
    function keys(e) {
        e.stopPropagation();
        var k = e.key, c = e.ctrlKey || e.metaKey, o = el.querySelectorAll('.Ch_Over');
        if (k === 'Escape') { if (o.length) o[o.length - 1].close(); else if (menuEl) closeMenu(); else if (e.target.closest('input, textarea')) e.target.blur(); else close(); return; }
        if (o.length || e.target.closest('input, textarea, select')) return;
        var v = el.querySelector('.Ch_View'), m = { x: v.clientWidth / 2, y: v.clientHeight / 2 };
        if (c && /^z$/i.test(k)) { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
        else if (c && /^y$/i.test(k)) { e.preventDefault(); doRedo(); }
        else if (c && /^d$/i.test(k)) { e.preventDefault(); dupSel(); }
        else if (c && /^a$/i.test(k)) { e.preventDefault(); selAll(); }
        else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); delSel(); }
        else if (k === 'f' || k === 'F' || k === 'Home') fit();
        else if (k === '=' || k === '+') zoomAt(m, 1.2); else if (k === '-') zoomAt(m, 1 / 1.2);
    }
    function close() {
        if (!el) return;
        clearTimeout(saveT); clearTimeout(lp); A.saveSession();
        if (A.ai && A.ai.live) A.ai.unmount();
        el.remove(); el = null; menuEl = null; act = null; extra = null; ptrs = {};
        document.body.classList.remove('Chem_Open');
    }
    A.on('change', function () { // somebody else changed the molecules (Collaboration)
        if (!el || mine || act) return; var s = JSON.stringify(sheet()); if (s !== drawn) { drawn = s; render(); }
    });
    // the molecules on every sheet, for Xuan AI
    function list() {
        var c = A.doc.chem && A.doc.chem.mol; if (!c) return [];
        return c.sheets.map(function (s) { return { sheet: s.name, molecules: M.parts(s).map(function (ids) { var q = M.identify(M.sub(s, ids), s.autoH); return { name: q.name || undefined, formula: q.pretty, g_per_mol: Math.round(q.mass * 100) / 100 }; }) }; });
    }

    A.define('CHEMISTRY', ['CHEM', 'PARTICLES', 'MOLECULE'], function (arg) { if (arg && arg.particle) show(arg.particle); else open(); }, { instant: true, label: 'Chemistry window (molecule builder)' });
    A.chem = { open: open, show: show, close: close, openTable: openTable, openMath: openMath, openLibrary: openLibrary, send: send, build: tryBuild, exportAll: exportAll, list: list, parse: parseChem, enthalpy: enthalpy, newSheet: newSheet, setSheet: setSheet, applyGraph: applyGraph, isOpen: function () { return !!el; } };
})();
