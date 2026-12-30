/* Xuan CAD: Convert to physics model. A group of drawn objects becomes a working part from the Physics tab.
   The part keeps the drawing as its look: e.look = the objects, in the part's own coordinates, e.from = the group's name.
   Its preset is stretched to the box of the drawing (e.fx, e.fy), so terminals land on the edges of the drawing. */
(function (A, E) {
    'use strict';
    var M = A.elecModels, L = A.elec, X = A.convert = {};
    var LEAD = '#c3cad3', POLAR = { generator: 1, battery: 1, solar: 1, piezo: 1, led: 1, capacitor: 1, motor: 1, electromagnet: 1, pickup: 1 };
    X.SECTIONS = [['Electricity', 'ELEC_GROUPS'], ['Computing', 'COMP_GROUPS'], ['Magnetism', 'MAG_GROUPS'], ['Nuclear', 'NUC_GROUPS'], ['Exotic, Hypermatter & Antimatter', 'EXO_GROUPS']];

    // ---------- the drawing on a part ----------
    var cache = new WeakMap();
    var matrix = function (e) { var c = Math.cos(e.rot || 0) * e.s, s = Math.sin(e.rot || 0) * e.s, f = e.flip ? -1 : 1; return [c, s, -s * f, c * f, e.p.x, e.p.y]; };
    L.lookEnts = function (e) {
        var key = [e.p.x, e.p.y, e.s, e.rot || 0, !!e.flip].join(), k = cache.get(e.look); if (k && k.key === key) return k.list;
        var m = matrix(e), list = e.look.map(function (x) { return E.transform(E.clone(x), m); }); cache.set(e.look, { key: key, list: list }); return list;
    };
    L.drawLook = function (c, e) { L.lookEnts(e).forEach(function (x) { c.save(); A.drawEntity(c, x); c.restore(); }); };
    L.lookPins = function (kind) { var m = M[kind], p = POLAR[kind] || m.cell; return m.a ? [[m.a[0], m.a[1], p ? '+' : '1'], [m.b[0], m.b[1], p ? '\u2212' : '2']] : null; };

    // ---------- converting ----------
    X.problem = function (g) { // why this selection cannot be converted
        if (!g) return 'Put the drawing in a group first: select its objects, then right click and pick Group';
        if (A.groupMembers(g.id).some(function (e) { return e.type === 'elec'; })) return 'This group already has physics parts or wires in it. Convert a group with only drawn objects';
        if (A.groupMembers(g.id).some(function (e) { return e.particle; })) return 'This group has a particle emitter in it. Take it out of the group first';
        if (!A.groupMembers(g.id).some(function (e) { return e.type !== 'joint'; })) return 'This group has nothing drawn in it';
        return null;
    };
    var box = function (g) { return A.extents(A.groupMembers(g.id).filter(function (e) { return e.type !== 'joint'; })); };
    var oldScale = function (kind) { return M[kind].mag ? A.mag.drawnAt() : M[kind].nuc ? A.nuc.drawnAt() : 1; };
    // a drawn battery can stand or lie: + goes on the end with the small button (the narrower end)
    function upright(b, list) {
        var wide = b.x2 - b.x1 > b.y2 - b.y1, k = wide ? 'x' : 'y', o = wide ? 'y' : 'x', lo = b[k + '1'], hi = b[k + '2'], near = (hi - lo) * 0.015, end = [[1e18, -1e18], [1e18, -1e18]];
        list.forEach(function (e) { E.prims(e).forEach(function (p) {
            var pts = p.t === 'seg' ? [p.a, p.b] : [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (i) { return G.polar({ x: p.cx, y: p.cy }, p.full ? i * Math.PI / 4 : p.a1 + G.sweep(p.a1, p.a2) * i / 8, p.r); });
            pts.forEach(function (q) { [lo, hi].forEach(function (v, i) { if (Math.abs(q[k] - v) <= near) { end[i][0] = Math.min(end[i][0], q[o]); end[i][1] = Math.max(end[i][1], q[o]); } }); });
        }); });
        var size = b[o + '2'] - b[o + '1'], low = end[0][1] - end[0][0] < end[1][1] - end[1][0] - size * 0.05; // the button is at the left or the bottom
        return wide ? (low ? Math.PI / 2 : -Math.PI / 2) : low ? Math.PI : 0;
    }
    X.make = function (g, kind, keep) {
        var m = M[kind], all = A.groupMembers(g.id), list = all.filter(function (e) { return e.type !== 'joint'; }), b = box(g), at = { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 }, old = oldScale(kind), e;
        if (keep) {
            var w = b.x2 - b.x1, h = b.y2 - b.y1; w = Math.max(w, h * 0.03); h = Math.max(h, w * 0.03); if (!(w > 0)) return null;
            var s = Math.sqrt(w * h / (m.w * m.h)), rot = m.cell && m.cell.size !== '9V' ? upright(b, list) : 0, side = Math.abs(Math.cos(rot)) < 0.5, co = Math.round(Math.cos(rot)), si = Math.round(Math.sin(rot)); e = L.make(kind, at.x, at.y, s, null, rot); e.fx = (side ? h : w) / (m.w * s); e.fy = (side ? w : h) / (m.h * s); e.from = g.name;
            if (kind === 'solar') e.params.area = 0; // makes as much as its drawn size
            var into = [co / s, -si / s, si / s, co / s, -(co * at.x + si * at.y) / s, (si * at.x - co * at.y) / s], own = function (q) { return G.mat.apply(into, q); }; // from the drawing to the part's own coordinates
            e.look = list.map(function (x) { var c = E.transform(E.clone(x), into); c.was = c.id; delete c.id; delete c.group; return c; });
            // a short lead from each terminal to the drawing, where the drawing does not reach it
            var prims = []; list.forEach(function (x) { prims = prims.concat(E.prims(x)); });
            L.terminals(e).forEach(function (t) {
                var best = null, bd = Infinity; prims.forEach(function (p) { var n = G.nearestOnPrim(t, p), d = G.dist(t, n); if (d < bd) { bd = d; best = n; } });
                if (best && bd > Math.max(w, h) * 0.004) e.look.push({ type: 'line', a: own(t), b: own(best), layer: list[0].layer, color: LEAD, lw: 'bylayer', lt: 'Continuous', lead: true });
            });
        } else e = L.make(kind, at.x, at.y, A.realSize(kind) * old, null, m.cell && m.cell.size !== '9V' ? upright(b, list) : 0);
        e.layer = list[0].layer;
        return { e: e, list: list, old: old, joints: A.doc.ents.filter(function (j) { return j.type === 'joint' && list.some(function (x) { return x.id === j.a || x.id === j.b; }); }) };
    };
    X.run = function (g, kind, keep) {
        var r = X.make(g, kind, keep); if (!r) { A.toast('This group is too small to convert', 'warn'); return null; }
        A.snapshot(); if (M[kind].mag) A.mag.firstScale(r.old); if (M[kind].nuc) A.nuc.firstScale(r.old);
        var ids = {}; r.list.forEach(function (x) { ids[x.id] = 1; });
        var e = A.add(r.e); r.joints.forEach(function (j) { if (ids[j.a]) j.a = e.id; if (ids[j.b]) j.b = e.id; if (j.group === g.id) delete j.group; });
        A.doc.ents = A.doc.ents.filter(function (x) { return !ids[x.id]; }); A.doc.sel = []; A.changed(); A.setSel([e]);
        A.toast('"' + g.name + '" is now a ' + M[kind].name.toLowerCase() + (M[kind].a ? '. Wire it to other parts, then press Play' : '. Press Play to run it'));
        if (r.joints.length && !M[kind].solid) A.log('Its joints cannot move a ' + M[kind].name.toLowerCase() + ', because that part does not fall or turn', 'warn');
        return e;
    };
    X.back = function (e) { // the drawing again, in its group
        A.snapshot(); var g = A.newGroup(e.from), ids = {}, first = null;
        var made = L.lookEnts(e).filter(function (x) { return !x.lead; }).map(function (x) { var c = E.clone(x), was = c.was; delete c.was; c.group = g.id; c = A.add(c); ids[was] = c.id; first = first || c.id; return c; });
        A.doc.ents.forEach(function (j) { if (j.type === 'joint') { if (j.a === e.id) j.a = first; if (j.b === e.id) j.b = first; } });
        A.remove(e); A.setSel(made); A.toast('Back to the drawing "' + g.name + '"');
    };
    L.lookRows = function (e, r) {
        var h = A.ui.h, b = h('button', { class: 'Button', text: 'Turn back into drawing' }); b.addEventListener('click', function () { X.back(e); });
        r.group('Made from a drawing', [r.row('Group', r.ro(e.from || 'Group')), h('div', { class: 'Joint_Apply' }, [b])]);
    };

    // ---------- the window ----------
    var last = { sec: 'All', keep: true };
    X.open = function (g) {
        var h = A.ui.h, icon = function (n) { return h('span', { class: 'ic_wrap', html: window.ICONS[n] }).firstChild; }, picked = null, bb = box(g), n = A.groupMembers(g.id).filter(function (e) { return e.type !== 'joint'; }).length;
        A.ui.closePopups(); last.keep = true;
        var close = function () { back.remove(); }, q = h('input', { type: 'text', placeholder: 'Search models', 'aria-label': 'Search models', spellcheck: 'false', autocapitalize: 'off' });
        var chips = h('div', { class: 'Market_Chips', role: 'group', 'aria-label': 'Sections' }, ['All'].concat(X.SECTIONS.map(function (s) { return s[0]; })).map(function (s) { return h('button', { class: 'Market_Chip', text: s, onclick: function () { last.sec = s; list(); grid.scrollTop = 0; } }); }));
        var grid = h('div', { class: 'Convert_List' }), about = h('div', { class: 'Convert_About', role: 'status' }), go = h('button', { class: 'Button Primary', text: 'Convert', disabled: true, onclick: function () { close(); X.run(g, picked, last.keep); } });
        var looks = [[true, 'Keep my drawing'], [false, 'Use the preset\'s picture']].map(function (o) { return h('button', { class: 'Market_Chip', text: o[1], onclick: function () { last.keep = o[0]; say(); } }); });
        var size = function (w, t) { return E.len(w) + ' \u00d7 ' + E.len(t); };
        function say() {
            looks.forEach(function (b, i) { var on = (i === 0) === last.keep; b.classList.toggle('On', on); b.setAttribute('aria-pressed', on); }); go.disabled = !picked; about.innerHTML = '';
            if (!picked) { about.appendChild(h('span', { text: 'Pick what "' + g.name + '" (' + n + (n === 1 ? ' object' : ' objects') + ') should become.' })); return; }
            var m = M[picked], s = A.realSize(picked); about.appendChild(h('b', { text: m.name })); about.appendChild(h('span', { text: m.note }));
            about.appendChild(h('small', { text: 'Your drawing is ' + size(bb.x2 - bb.x1, bb.y2 - bb.y1) + '. The preset is ' + size(m.w * s, m.h * s) + '. ' + (last.keep ? 'It keeps the size and look of your drawing.' : 'Your drawing is replaced by the preset at its real size.') }));
        }
        function list() {
            chips.querySelectorAll('button').forEach(function (b) { var on = b.textContent === last.sec; b.classList.toggle('On', on); b.setAttribute('aria-pressed', on); });
            grid.innerHTML = ''; var t = q.value.trim().toLowerCase(), any = false;
            X.SECTIONS.forEach(function (s) {
                if (last.sec !== 'All' && last.sec !== s[0]) return; var rows = [];
                A[s[1]].forEach(function (gr) {
                    var kinds = Object.keys(M).filter(function (k) { return M[k].group === gr && (!t || (M[k].name + ' ' + gr + ' ' + s[0]).toLowerCase().indexOf(t) >= 0); }); if (!kinds.length) return;
                    rows.push(h('h4', { text: gr })); rows.push(h('div', { class: 'Convert_Grid' }, kinds.map(function (k) {
                        var b = h('button', { class: 'Human_Card' + (k === picked ? ' On' : ''), 'data-kind': k, 'aria-pressed': k === picked, title: M[k].note, onclick: function () { picked = k; grid.querySelectorAll('.Human_Card').forEach(function (c) { var on = c === b; c.classList.toggle('On', on); c.setAttribute('aria-pressed', on); }); say(); } }, [h('span', { class: 'Elec_Pic', html: A.elecSvg(k, 48) }), h('span', { text: M[k].name })]); return b;
                    })));
                });
                if (rows.length) { any = true; grid.appendChild(h('h3', { text: s[0] })); rows.forEach(function (x) { grid.appendChild(x); }); }
            });
            if (!any) grid.appendChild(h('p', { text: 'No model with that name' + (last.sec === 'All' ? '.' : ' in ' + last.sec + '.') }));
        }
        q.addEventListener('input', list);
        var back = h('div', { class: 'Modal_Back', tabindex: '-1' }, [h('div', { class: 'Modal Convert', role: 'dialog', 'aria-label': 'Convert to physics model' }, [
            h('div', { class: 'Market_Head' }, [icon('toparts'), h('h2', { text: 'Convert to physics model' }), h('div', { class: 'Market_Find' }, [icon('search'), q]), h('button', { class: 'Icon_Button', title: 'Close', 'aria-label': 'Close', onclick: close }, [icon('close')])]),
            chips, grid, h('div', { class: 'Convert_Foot' }, [about, h('div', { class: 'Convert_Acts' }, looks.concat([h('span', { class: 'Convert_Gap' }), h('button', { class: 'Button', text: 'Cancel', onclick: close }), go]))])
        ])]);
        back.addEventListener('pointerdown', function (e) { if (e.target === back) close(); });
        back.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') close(); }); // typing here must not reach the command line
        list(); say(); document.querySelector('#popups').appendChild(back); back.focus();
    };
    A.define('PHYSCONVERT', ['CONVERTPHYSICS'], function () {
        var g = A.selectedGroup(), bad = X.problem(g); if (bad) { A.toast(bad, 'warn'); A.log(bad, 'warn'); return; }
        X.open(g);
    }, { instant: true, label: 'Convert to physics model' });
})(window.EdgeCAD, window.E);
