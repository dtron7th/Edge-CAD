// Xuan CAD core: documents, undo, rendering, touch/mouse input, object snap, command prompts.
(function () {
    'use strict';
    var TAU = G.TAU;
    // mouse wheel button anywhere in the app: no browser autoscroll, middle-click paste or "open in new window".
    // Navigation code still gets the pointer events (they come before these).
    document.addEventListener('mousedown', function (e) { if (e.button === 1) { e.preventDefault(); } }, true);
    document.addEventListener('auxclick', function (e) { if (e.button === 1) { e.preventDefault(); } }, true);
    var App = window.EdgeCAD = {
        version: '1.0',
        docs: [], doc: null, tab: 'doc',
        req: null, cmd: null, lastCmd: null, clipboard: null,
        mouse: { sx: 0, sy: 0, w: { x: 0, y: 0 }, inside: false, touch: false },
        snapHit: null, hover: null, win: null, panMode: false,
        commands: {}, aliases: {}, listeners: {},
        CANCEL: { cancel: true }
    };

    // ---------- settings ----------
    App.defaults = {
        grid: true, gridSpacing: 10, gridMajor: 5, gridUnit: 'mm', gridMinorOn: true, gridMajorOn: true, snap: false, snapSpacing: 5, snapY: 5, snapEqual: true, snapUnit: 'mm', lenSnap: false, lenSnapStep: 1, lenPresets: [], presetDots: true, human: true,
        system: 'metric', lenType: 'decimal', lenUnit: 'mm', fracDen: 16, ortho: false, axisNear: true, axisLines: false, osnap: true,
        smoothView: false, osnapModes: { end: true, mid: true, cen: true, gcen: false, node: true, quad: true, int: true, ext: true, ins: true, per: false, tan: false, nea: false, app: false, par: false, eq: true },
        lwt: true, precision: 2, ltscale: 1, textH: 2.5, dimH: 2.5, hatchScale: 1, hatchPattern: 'ANSI31',
        polygonSides: 6, filletR: 0, chamferD1: 1, chamferD2: 1, offsetD: 10, offsetMode: 'whole',
        style: 'devin-dark', customStyles: {}, ribbon: true, cmdline: true, side: 'explorer', right: true,
        crosshair: true, gripSize: 8, aperture: 12, fullBar: true, uiScale: 'auto', groupSel: true, pasteMove: true, showCoords: true
    };
    // which way lines go: free, near (straightened only when close to X or Y) or lock (always along X or Y, AutoCAD's Ortho)
    App.axisMode = function () { return App.settings.ortho ? 'lock' : App.settings.axisNear ? 'near' : 'free'; };
    App.setAxisMode = function (m) { App.settings.ortho = m === 'lock'; App.settings.axisNear = m === 'near'; App.saveSettings(); App.redraw(); };
    // object snap modes, in AutoCAD's order: key, name, what it does
    App.OSNAPS = [
        ['end', 'Endpoint', 'Ends of lines, arcs and polylines'], ['mid', 'Midpoint', 'Middle of a line or arc'], ['cen', 'Center', 'Center of a circle, arc or ellipse'],
        ['gcen', 'Geometric Center', 'Middle of a closed polyline or spline'], ['node', 'Node', 'Points, dimension origins and spline points'], ['quad', 'Quadrant', 'Right, top, left and bottom of a circle'],
        ['int', 'Intersection', 'Where two objects cross'], ['ext', 'Extension', 'Hold on an end for a moment, then move along the extended line or arc'], ['ins', 'Insertion', 'Where a text starts'],
        ['per', 'Perpendicular', 'At a right angle to an object, from the last point'], ['tan', 'Tangent', 'Just touching a circle, arc or curve, from the last point'], ['nea', 'Nearest', 'The nearest spot on an object'],
        ['app', 'Apparent Intersection', 'Where two objects would cross if they were longer'], ['par', 'Parallel', 'Hold on a line for a moment, then draw next to it'],
        ['eq', 'Equal Length', 'A line stops at the same length as another line on the screen']
    ];
    App.loadSettings = function () {
        var s = {};
        try { s = JSON.parse(localStorage.getItem('edgecad.settings') || '{}'); } catch (e) { s = {}; }
        App.settings = Object.assign({}, JSON.parse(JSON.stringify(App.defaults)), s);
        if (s.lenSnapStep == null && s.system === 'imperial') App.settings.lenSnapStep = 25.4 / 16;
        if (s.snapSpacing && !s.snapY) App.settings.snapY = s.snapSpacing; // from before X and Y could differ
        App.settings.osnapModes = Object.assign({}, App.defaults.osnapModes, s.osnapModes || {});
    };
    App.saveSettings = function () {
        try { localStorage.setItem('edgecad.settings', JSON.stringify(App.settings)); } catch (e) { /* storage full or blocked */ }
        App.emit('settings');
    };
    App.loadSettings();

    App.on = function (ev, fn) { (App.listeners[ev] = App.listeners[ev] || []).push(fn); };
    App.emit = function (ev, a) { (App.listeners[ev] || []).forEach(function (f) { try { f(a); } catch (e) { console.error(e); } }); };

    // ---------- documents ----------
    var docCounter = 0;
    App.newDoc = function (name, data) {
        docCounter++;
        var d = {
            uid: 'd' + Date.now().toString(36) + docCounter,
            name: name || ('Drawing' + docCounter + '.ecad'),
            ents: [], layers: [{ name: '0', color: '#ffffff', lw: 'default', lt: 'Continuous', on: true, locked: false }],
            cur: { layer: '0', color: 'bylayer', lw: 'bylayer', lt: 'bylayer' },
            view: { cx: 0, cy: 0, scale: 4 }, groups: [], nextGroup: 1, nextId: 1, undo: [], redo: [], sel: [], dirty: false, saved: false
        };
        var person = !data && App.settings.human;
        if (data) App.loadInto(d, data); else if (person) App.human.addTo(d);
        App.docs.push(d);
        App.setDoc(d);
        if (!data) App.zoomTo(person ? App.human.VIEW : { x1: -10, y1: -10, x2: 200, y2: 130 });
        return d;
    };
    App.loadInto = function (d, data) {
        d.ents = (data.entities || data.ents || []).map(function (e) { return e; });
        d.layers = data.layers && data.layers.length ? data.layers : d.layers;
        d.cur = Object.assign(d.cur, data.current || {});
        if (!d.layers.some(function (l) { return l.name === d.cur.layer; })) d.cur.layer = d.layers[0].name;
        // keep saved ids (joints refer to the shapes they hold by id); number them only if missing or repeated
        var seen = {}, keep = d.ents.every(function (e) { var ok = e.id > 0 && !seen[e.id]; seen[e.id] = 1; return ok; });
        d.nextId = 1;
        d.ents.forEach(function (e) { if (keep) d.nextId = Math.max(d.nextId, e.id + 1); else e.id = d.nextId++; if (!e.layer) e.layer = '0'; if (!e.color) e.color = 'bylayer'; if (!e.lw) e.lw = 'bylayer'; if (!e.lt) e.lt = 'bylayer'; });
        d.groups = (data.groups || []).filter(function (g) { return g && g.id; });
        d.nextGroup = data.nextGroup || d.groups.length + 1;
        if (data.view) d.view = data.view;
        d.chem = data.chem && (data.chem.nodes || data.chem.sheets) ? data.chem : null; // Chemistry window: molecules in chem.mol (node graphs of older versions stay in chem.sheets)
        d.needsExtents = !data.view;
    };
    App.setDoc = function (d) {
        if (App.req) App.cancel();
        if (App.stopViewMotion) App.stopViewMotion(true);
        App.doc = d; App.tab = 'doc';
        if (d.needsExtents && App.canvas) { d.needsExtents = false; App.zoomExtents(); }
        App.emit('doc'); App.redraw();
    };
    App.closeDoc = function (d) {
        var i = App.docs.indexOf(d);
        if (i < 0) return;
        App.docs.splice(i, 1);
        if (!App.docs.length) App.newDoc();
        else if (App.doc === d) App.setDoc(App.docs[Math.max(0, i - 1)]);
        App.emit('doc'); App.saveSession();
    };
    App.serialize = function (d) {
        d = d || App.doc;
        return {
            app: 'Xuan CAD', format: 'ecad', version: 1, name: d.name,
            layers: d.layers, current: d.cur, view: d.view, groups: d.groups || [], nextGroup: d.nextGroup || 1,
            chem: d.chem && ((d.chem.mol && d.chem.mol.sheets.some(function (s) { return s.atoms.length; })) || (d.chem.nodes && d.chem.nodes.length) || (d.chem.sheets && d.chem.sheets.some(function (s) { return s.nodes.length; }))) ? JSON.parse(JSON.stringify(d.chem)) : undefined,
            entities: d.ents.map(function (e) { return E.clone(e); })
        };
    };

    // ---------- layers & properties ----------
    App.layer = function (name, d) {
        d = d || App.doc;
        for (var i = 0; i < d.layers.length; i++) if (d.layers[i].name === name) return d.layers[i];
        return d.layers[0];
    };
    App.effColor = function (e) { return !e.color || e.color === 'bylayer' ? App.layer(e.layer).color : e.color; };
    App.effLw = function (e) {
        var lw = !e.lw || e.lw === 'bylayer' ? App.layer(e.layer).lw : e.lw;
        return lw === 'default' || lw == null ? 0.25 : +lw;
    };
    App.effLt = function (e) { return !e.lt || e.lt === 'bylayer' ? App.layer(e.layer).lt : e.lt; };
    App.visible = function (e) { return App.layer(e.layer).on !== false; };
    App.pickable = function (e) { var l = App.layer(e.layer); return l.on !== false && !l.locked; };

    App.LINETYPES = {
        Continuous: null, Dashed: [6, 3], Hidden: [3, 1.5], Center: [12, 3, 3, 3], Phantom: [12, 3, 3, 3, 3, 3],
        DashDot: [6, 2, 0.01, 2], Dot: [0.01, 2], Border: [6, 2, 6, 2, 0.01, 2]
    };
    App.LINEWEIGHTS = ['default', 0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.53, 0.6, 0.7, 0.8, 0.9, 1, 1.06, 1.2, 1.4, 1.58, 2, 2.11];

    // ---------- entity edits & undo ----------
    App.snapshot = function () {
        var d = App.doc;
        d.undo.push(JSON.stringify({ ents: d.ents, layers: d.layers, cur: d.cur, nextId: d.nextId, groups: d.groups || [], grains: d.grains || undefined, phLayers: d.phLayers, m3: d.m3 }));
        if (d.undo.length > 150) d.undo.shift();
        d.redo = [];
    };
    function restore(s) {
        var d = App.doc, o = JSON.parse(s);
        d.ents = o.ents; d.layers = o.layers; d.cur = o.cur; d.nextId = o.nextId; d.groups = o.groups || []; d.grains = o.grains || null; d.phLayers = o.phLayers; d.m3 = o.m3; App.emit('grains');
        d.sel = d.sel.filter(function (id) { return d.ents.some(function (e) { return e.id === id; }); });
    }
    App.undo = function () {
        var d = App.doc;
        if (App.req) App.cancel();
        if (!d.undo.length) { App.log('Nothing to undo'); return; }
        d.redo.push(JSON.stringify({ ents: d.ents, layers: d.layers, cur: d.cur, nextId: d.nextId, groups: d.groups || [], grains: d.grains || undefined, phLayers: d.phLayers, m3: d.m3 }));
        restore(d.undo.pop());
        App.changed(); App.log('Undo');
    };
    App.redoCmd = function () {
        var d = App.doc;
        if (!d.redo.length) { App.log('Nothing to redo'); return; }
        d.undo.push(JSON.stringify({ ents: d.ents, layers: d.layers, cur: d.cur, nextId: d.nextId, groups: d.groups || [], grains: d.grains || undefined, phLayers: d.phLayers, m3: d.m3 }));
        restore(d.redo.pop());
        App.changed(); App.log('Redo');
    };
    App.make = function (o) {
        var c = App.doc.cur;
        return Object.assign({ layer: c.layer, color: c.color, lw: c.lw, lt: c.lt }, o);
    };
    App.add = function (e) {
        var d = App.doc;
        if (!e.layer) e.layer = d.cur.layer;
        if (!e.color) e.color = d.cur.color;
        if (!e.lw) e.lw = d.cur.lw;
        if (!e.lt) e.lt = d.cur.lt;
        e.id = d.nextId++;
        d.ents.push(e);
        App.changed();
        return e;
    };
    App.remove = function (e) {
        var d = App.doc, i = d.ents.indexOf(e);
        if (i >= 0) d.ents.splice(i, 1);
        d.sel = d.sel.filter(function (id) { return id !== e.id; });
        App.changed();
    };
    App.applyResult = function (r) {
        if (!r) return false;
        if (r.error) { App.log(r.error, 'warn'); return false; }
        App.snapshot();
        (r.remove || []).forEach(App.remove);
        (r.add || []).forEach(function (e) { delete e.id; App.add(e); });
        return true;
    };
    App.byId = function (id) { var d = App.doc; for (var i = 0; i < d.ents.length; i++) if (d.ents[i].id === id) return d.ents[i]; return null; };
    // ---------- groups (AutoCAD GROUP): members carry e.group = group id ----------
    App.group = function (gid, d) { d = d || App.doc; return (d.groups || []).filter(function (g) { return g.id === gid; })[0] || null; };
    App.groupMembers = function (gid) { return App.doc.ents.filter(function (e) { return e.group === gid; }); };
    App.expandGroups = function (list) {
        if (!App.settings.groupSel) return list;
        var out = list.slice(), have = {};
        out.forEach(function (e) { have[e.id] = 1; });
        list.forEach(function (e) {
            if (!e.group) return;
            App.groupMembers(e.group).forEach(function (m) { if (!have[m.id] && App.pickable(m)) { have[m.id] = 1; out.push(m); } });
        });
        return out;
    };
    // the one group the selection is exactly made of, or null
    App.selectedGroup = function () {
        var sel = App.selected();
        if (!sel.length || !sel[0].group) return null;
        var gid = sel[0].group;
        if (!sel.every(function (e) { return e.group === gid; })) return null;
        return App.groupMembers(gid).length === sel.length ? App.group(gid) : null;
    };
    App.selected = function () { return App.doc.sel.map(App.byId).filter(Boolean); };
    App.setSel = function (list) { App.doc.sel = list.map(function (e) { return e.id; }); App.hold(list); App.emit('sel'); App.redraw(); };
    // what the running tool is working on: drawn in green until the tool is done
    App.hold = function (list) { if (App.cmd) { App.cmd.held = list && list.length ? list.map(function (e) { return e.id; }) : null; App.redraw(); } };
    App.clearSel = function () { App.hold(null); if (App.doc.sel.length) { App.doc.sel = []; App.emit('sel'); App.redraw(); } };

    var sessionTimer = null;
    App.changed = function () {
        var dd = App.doc;
        if (dd.groups && dd.groups.length) dd.groups = dd.groups.filter(function (g) { return dd.ents.some(function (e) { return e.group === g.id; }); });
        dd.dirty = true;
        App.emit('change');
        App.redraw();
        clearTimeout(sessionTimer);
        sessionTimer = setTimeout(App.saveSession, 800);
    };
    App.saveSession = function () {
        try {
            localStorage.setItem('edgecad.session', JSON.stringify({
                active: App.docs.indexOf(App.doc),
                docs: App.docs.map(function (d) { return { name: d.name, saved: d.saved, dirty: d.dirty, collab: d.collab || undefined, data: App.serialize(d) }; })
            }));
        } catch (e) { /* storage full: the drawing is still in memory */ }
    };
    App.restoreSession = function () {
        var s;
        try { s = JSON.parse(localStorage.getItem('edgecad.session') || 'null'); } catch (e) { s = null; }
        if (!s || !s.docs || !s.docs.length) return false;
        s.docs.forEach(function (x) {
            var d = App.newDoc(x.name, x.data);
            d.saved = x.saved; d.dirty = x.dirty; d.collab = x.collab;
        });
        App.setDoc(App.docs[Math.max(0, Math.min(App.docs.length - 1, s.active || 0))]);
        return true;
    };

    // ---------- view ----------
    App.w2s = function (p) {
        var v = App.doc.view;
        return { x: (p.x - v.cx) * v.scale + App.cw / 2, y: App.ch / 2 - (p.y - v.cy) * v.scale };
    };
    App.s2w = function (x, y) {
        var v = App.doc.view;
        return { x: (x - App.cw / 2) / v.scale + v.cx, y: (App.ch / 2 - y) / v.scale + v.cy };
    };
    // ---------- view changes, optionally smoothed (Settings > Smooth zoom & pan) ----------
    // With smoothing on, zoom and pan move a target view and the real view glides to it with a damped
    // spring (like Unity's SmoothDamp). A pan that is let go keeps gliding and slows down. Off: instant.
    var vt = null, vtDoc = null, anim = 0, fling = null, lastT = 0;
    var smooth = function () { return !!App.settings.smoothView; };
    App.viewTarget = function () {
        var v = App.doc.view;
        if (!smooth()) return v;
        if (!vt || vtDoc !== App.doc) { vt = { cx: v.cx, cy: v.cy, scale: v.scale }; vtDoc = App.doc; }
        return vt;
    };
    function viewChanged() {
        if (!smooth()) { App.redraw(); App.emit('view'); return; }
        if (!anim) { lastT = performance.now(); anim = requestAnimationFrame(step); }
    }
    function step(now) {
        anim = 0;
        var v = App.doc.view, t = App.viewTarget();
        if (!smooth() || t === v) return;
        var dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000)); lastT = now;
        if (fling) {
            t.cx -= fling.vx * dt / t.scale; t.cy += fling.vy * dt / t.scale;
            var decay = Math.exp(-dt * 4.5);
            fling.vx *= decay; fling.vy *= decay;
            if (Math.hypot(fling.vx, fling.vy) < 15) fling = null;
        }
        var k = 1 - Math.exp(-dt / 0.085);
        v.cx += (t.cx - v.cx) * k; v.cy += (t.cy - v.cy) * k;
        v.scale = Math.exp(Math.log(v.scale) + (Math.log(t.scale) - Math.log(v.scale)) * k);
        var settled = !fling && Math.abs(t.cx - v.cx) * v.scale < 0.25 && Math.abs(t.cy - v.cy) * v.scale < 0.25 && Math.abs(t.scale / v.scale - 1) < 0.0015;
        if (settled) { v.cx = t.cx; v.cy = t.cy; v.scale = t.scale; }
        App.draw(); App.emit('view');
        if (!settled) anim = requestAnimationFrame(step);
    }
    App.stopViewMotion = function (snap) {
        fling = null;
        if (anim) { cancelAnimationFrame(anim); anim = 0; }
        var v = App.doc && App.doc.view;
        if (snap && vt && v && vtDoc === App.doc) { v.cx = vt.cx; v.cy = vt.cy; v.scale = vt.scale; }
        vt = null;
        App.redraw();
    };
    App.stopFling = function () { fling = null; };
    App.panBy = function (dx, dy) { // screen pixels
        var t = App.viewTarget();
        fling = null;
        t.cx -= dx / t.scale; t.cy += dy / t.scale;
        viewChanged();
    };
    App.fling = function (vx, vy) { // screen pixels per second
        if (!smooth() || Math.hypot(vx, vy) < 60) return;
        var cap = 4000, sp = Math.hypot(vx, vy);
        if (sp > cap) { vx *= cap / sp; vy *= cap / sp; }
        fling = { vx: vx, vy: vy };
        viewChanged();
    };
    App.zoomAt = function (sx, sy, f) {
        var t = App.viewTarget();
        var bx = (sx - App.cw / 2) / t.scale + t.cx, by = (App.ch / 2 - sy) / t.scale + t.cy;
        t.scale = Math.max(1e-6, Math.min(1e7, t.scale * f));
        t.cx = bx - (sx - App.cw / 2) / t.scale; t.cy = by - (App.ch / 2 - sy) / t.scale;
        viewChanged();
    };
    App.zoomTo = function (b) {
        var t = App.viewTarget(), w = Math.max(b.x2 - b.x1, 1e-6), h = Math.max(b.y2 - b.y1, 1e-6);
        var cw = App.cw || 800, ch = App.ch || 600;
        fling = null;
        t.cx = (b.x1 + b.x2) / 2; t.cy = (b.y1 + b.y2) / 2;
        t.scale = Math.min(cw / w, ch / h) * 0.9;
        if (!App.canvas || !App.cw) { var v = App.doc.view; v.cx = t.cx; v.cy = t.cy; v.scale = t.scale; }
        viewChanged();
    };
    App.extents = function (ents) {
        var b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
        (ents || App.doc.ents).forEach(function (e) {
            if (!App.visible(e)) return;
            var q = E.bbox(e);
            b.x1 = Math.min(b.x1, q.x1); b.y1 = Math.min(b.y1, q.y1); b.x2 = Math.max(b.x2, q.x2); b.y2 = Math.max(b.y2, q.y2);
        });
        return isFinite(b.x1) ? b : null;
    };
    App.zoomExtents = function () {
        var b = App.extents();
        if (!b) b = { x1: -10, y1: -10, x2: 200, y2: 130 };
        if (b.x2 - b.x1 < 1e-6 && b.y2 - b.y1 < 1e-6) { b.x1 -= 10; b.x2 += 10; b.y1 -= 10; b.y2 += 10; }
        App.zoomTo(b);
    };

    // ---------- style lookup ----------
    App.css = {};
    App.readCss = function () {
        var cs = getComputedStyle(document.documentElement);
        ['--canvas', '--grid-minor', '--grid-major', '--crosshair', '--select', '--accent', '--text', '--axis-x', '--axis-y'].forEach(function (k) {
            App.css[k] = cs.getPropertyValue(k).trim() || '#888';
        });
        App.lightCanvas = luminance(App.css['--canvas']) > 0.5;
        App.redraw();
    };
    function luminance(hex) {
        var m = /^#?([0-9a-f]{6})/i.exec(hex || '');
        if (!m) return 0;
        var n = parseInt(m[1], 16);
        return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
    }
    App.luminance = luminance;
    App.drawColor = function (c) {
        var l = (c || '').toLowerCase();
        if (App.lightCanvas && (l === '#ffffff' || l === '#fff')) return '#000000';
        if (!App.lightCanvas && (l === '#000000' || l === '#000')) return '#ffffff';
        return c;
    };

    // ---------- rendering ----------
    var ctx, dpr = 1, raf = 0;
    App.attach = function (canvas) {
        App.canvas = canvas;
        ctx = canvas.getContext('2d');
        var ro = new ResizeObserver(App.resize);
        ro.observe(canvas.parentElement);
        App.resize();
        bindInput(canvas);
    };
    // UI Scale: the page is zoomed with CSS zoom (like Barn IDE). The canvas keeps working in its own
    // unzoomed CSS pixels; pointer positions are divided by the measured zoom.
    App.uiZoom = 1;
    App.measureZoom = function () {
        var c = App.canvas;
        if (!c || !c.clientWidth) return App.uiZoom;
        var r = c.getBoundingClientRect();
        App.uiZoom = r.width / c.clientWidth || 1;
        return App.uiZoom;
    };
    App.resize = function () {
        var c = App.canvas, p = c.parentElement;
        dpr = window.devicePixelRatio || 1;
        App.cw = Math.max(1, p.clientWidth); App.ch = Math.max(1, p.clientHeight);
        c.style.width = App.cw + 'px'; c.style.height = App.ch + 'px';
        var k = App.measureZoom();
        App.px = dpr * k; // device pixels per canvas pixel
        c.width = Math.round(App.cw * App.px); c.height = Math.round(App.ch * App.px);
        if (App.doc && App.doc.needsExtents) { App.doc.needsExtents = false; App.zoomExtents(); }
        App.draw();
    };
    // the frame counter in the status bar: pictures drawn in a second, while something moves
    var fpsN = 0, fpsAt = 0, fpsOff = null;
    function countFrame() {
        var t = performance.now(), el = document.getElementById('fps'); if (!el) return; if (!fpsOff) { fpsAt = t; fpsN = 0; fpsOff = setInterval(function () { if (performance.now() - App.fpsLast < 700) return; clearInterval(fpsOff); fpsOff = null; el.textContent = 'FPS \u2013'; el.className = 'Status_Item Status_Fps'; App.fps = 0; }, 350); }
        App.fpsLast = t; fpsN++; if (t - fpsAt < 500) return; App.fps = Math.round((fpsN - 1) * 1000 / (t - fpsAt)); fpsAt = t; fpsN = 1; el.textContent = App.fps + ' FPS'; el.className = 'Status_Item Status_Fps ' + (App.fps >= 40 ? 'Good' : App.fps >= 25 ? 'Fair' : 'Slow');
    }
    App.redraw = function () {
        if (!raf) raf = requestAnimationFrame(function () { raf = 0; App.draw(); countFrame(); });
    };

    function hatchSpacing(e) { return 3 * (e.scale || 1); }

    var in3 = function () { return !!(App.three && App.three.proj); }; // drawing through the camera of the 3D view (view3.js)
    App.pathPrims = function (c, prims) {
        var v = App.doc.view, first = true, three = in3();
        prims.forEach(function (p) {
            if (three && p.t !== 'seg') { // a circle looks like an ellipse there
                var sw = p.full ? TAU : G.sweep(p.a1, p.a2), n = Math.max(4, Math.ceil(sw / TAU * 96));
                for (var i = 0; i <= n; i++) { var q = App.w2s(G.polar({ x: p.cx, y: p.cy }, p.rev ? p.a2 - sw * i / n : p.a1 + sw * i / n, p.r)); if (i || (!first && !p.full)) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); }
                first = false; return;
            }
            if (p.t === 'seg') {
                var a = App.w2s(p.a), b = App.w2s(p.b);
                if (first) c.moveTo(a.x, a.y); else c.lineTo(a.x, a.y);
                c.lineTo(b.x, b.y);
            } else {
                var cc = App.w2s({ x: p.cx, y: p.cy }), r = p.r * v.scale;
                if (p.full) {
                    c.moveTo(cc.x + r, cc.y);
                    c.arc(cc.x, cc.y, r, 0, TAU, true);
                } else if (p.rev) {
                    var s2 = App.w2s(G.polar({ x: p.cx, y: p.cy }, p.a2, p.r));
                    if (first) c.moveTo(s2.x, s2.y); else c.lineTo(s2.x, s2.y);
                    c.arc(cc.x, cc.y, r, -p.a2, -p.a1, false);
                } else {
                    var s1 = App.w2s(G.polar({ x: p.cx, y: p.cy }, p.a1, p.r));
                    if (first) c.moveTo(s1.x, s1.y); else c.lineTo(s1.x, s1.y);
                    c.arc(cc.x, cc.y, r, -p.a1, -p.a2, true);
                }
            }
            first = false;
        });
    };

    App.drawEntity = function (c, e, o) {
        o = o || {};
        var v = App.doc.view, col = o.color || App.drawColor(App.effColor(e));
        var lwmm = App.effLw(e), lw = App.settings.lwt ? Math.max(1, lwmm * 4) : 1;
        if (o.widen) lw += o.widen;
        c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw;
        c.lineCap = 'round'; c.lineJoin = 'round';
        var lt = App.LINETYPES[App.effLt(e)], dash = [];
        if (lt && !o.noDash) {
            var k = App.settings.ltscale * v.scale;
            dash = lt.map(function (x) { return Math.max(x * k, x < 0.1 ? 0.01 : 0); });
            if (lt[0] * k < 2) dash = [];
        }
        c.setLineDash(o.dash || dash);
        if (in3() && (e.type === 'joint' || e.type === 'elec' || e.type === 'image' || (e.type === 'hatch' && e.pattern !== 'SOLID'))) { c.beginPath(); App.pathPrims(c, E.prims(e)); c.stroke(); return; } // marks around them; they are drawn by drawSheet
        if (e.type === 'joint') { if (App.physics) App.physics.drawJoint(c, e, o); return; }
        if (e.type === 'elec') { if (App.elec) App.elec.draw(c, e, col, o); return; }
        if (e.type === 'image') { App.images.draw(c, e, col, o); return; }
        if (e.type === 'point' && e.particle && App.particleSim) { App.particleSim.drawEmitter(c, e, col, o); return; }
        if (e.type === 'point') {
            var p = App.w2s(e.p);
            c.beginPath(); c.arc(p.x, p.y, 2, 0, TAU); c.fill();
            c.beginPath(); c.moveTo(p.x - 5, p.y); c.lineTo(p.x + 5, p.y); c.moveTo(p.x, p.y - 5); c.lineTo(p.x, p.y + 5);
            c.lineWidth = 1; c.stroke();
            return;
        }
        if (e.type === 'text') { drawText(c, e.p, e.rot || 0, e.h, e.text, col, 'left', 'alphabetic'); if (o.widen) { c.beginPath(); App.pathPrims(c, E.prims(e)); c.globalAlpha *= 0.6; c.stroke(); } return; }
        if (e.type === 'hatch') { drawHatch(c, e, col, lw); return; }
        if (e.type === 'dim') {
            var g = E.dimGeom(e);
            c.setLineDash(o.dash || []);
            c.beginPath();
            g.segs.forEach(function (s) { var a = App.w2s(s[0]), b = App.w2s(s[1]); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); });
            c.stroke();
            g.arrows.forEach(function (ar) {
                var h = e.h * v.scale, tip = App.w2s(ar.p), back = App.w2s(G.sub(ar.p, G.mul(ar.d, e.h))), n = { x: -(back.y - tip.y), y: back.x - tip.x };
                var nl = Math.hypot(n.x, n.y) || 1; n.x /= nl; n.y /= nl;
                c.beginPath(); c.moveTo(tip.x, tip.y);
                c.lineTo(back.x + n.x * h * 0.17, back.y + n.y * h * 0.17); c.lineTo(back.x - n.x * h * 0.17, back.y - n.y * h * 0.17);
                c.closePath(); c.fill();
            });
            if (g.text) drawText(c, g.text.p, g.text.rot, g.text.h, g.text.str, col, 'center', 'middle');
            return;
        }
        c.beginPath();
        App.pathPrims(c, E.prims(e));
        if (e.type === 'pline' && e.closed) c.closePath();
        c.stroke();
    };
    var FONT_K = 1 / 0.72;
    function drawText(c, p, rot, h, str, col, align, base) {
        var v = App.doc.view, px = h * FONT_K * v.scale, s = App.w2s(p);
        if (px < 2) {
            if (align === 'left') { var e2 = App.w2s(G.polar(p, rot, E.textWidth(str, h))); c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(e2.x, e2.y); c.lineWidth = 1; c.stroke(); }
            return;
        }
        c.save();
        if (in3()) { var ax = App.w2s(G.polar(p, rot, h)), ay = App.w2s(G.polar(p, rot + Math.PI / 2, h)), z = h * v.scale; c.transform((ax.x - s.x) / z, (ax.y - s.y) / z, (s.x - ay.x) / z, (s.y - ay.y) / z, s.x, s.y); }
        else { c.translate(s.x, s.y); c.rotate(-rot); }
        c.font = px + 'px "Segoe UI", Roboto, Arial, sans-serif';
        c.textAlign = align; c.textBaseline = base; c.fillStyle = col;
        c.fillText(str, 0, 0);
        c.restore();
    }
    function drawHatch(c, e, col, lw) {
        var v = App.doc.view;
        c.save();
        c.beginPath();
        e.loops.forEach(function (lp) {
            lp.forEach(function (q, i) { var s = App.w2s(q); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); });
            c.closePath();
        });
        if (e.pattern === 'SOLID') { c.fill('evenodd'); c.restore(); return; }
        c.clip('evenodd');
        var sp = hatchSpacing(e) * v.scale;
        if (sp < 3) { c.globalAlpha *= 0.35; c.fill('evenodd'); c.restore(); return; }
        var b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
        e.loops.forEach(function (lp) { lp.forEach(function (q) { var s = App.w2s(q); b.x1 = Math.min(b.x1, s.x); b.y1 = Math.min(b.y1, s.y); b.x2 = Math.max(b.x2, s.x); b.y2 = Math.max(b.y2, s.y); }); });
        b.x1 = Math.max(b.x1, -10); b.y1 = Math.max(b.y1, -10); b.x2 = Math.min(b.x2, App.cw + 10); b.y2 = Math.min(b.y2, App.ch + 10);
        var cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2, R = Math.hypot(b.x2 - b.x1, b.y2 - b.y1) / 2 + sp;
        var org = App.w2s({ x: 0, y: 0 });
        var family = function (deg) {
            var a = -G.rad(deg + (e.angle || 0)), d = { x: Math.cos(a), y: Math.sin(a) }, n = { x: -d.y, y: d.x };
            var off = (cx - org.x) * n.x + (cy - org.y) * n.y, k0 = Math.floor((off - R) / sp), k1 = Math.ceil((off + R) / sp);
            if (k1 - k0 > 4000) return;
            c.beginPath();
            for (var k = k0; k <= k1; k++) {
                var t = k * sp - off, px = cx + n.x * t, py = cy + n.y * t;
                c.moveTo(px - d.x * R, py - d.y * R); c.lineTo(px + d.x * R, py + d.y * R);
            }
            c.lineWidth = Math.max(1, lw * 0.6); c.setLineDash([]); c.stroke();
        };
        if (e.pattern === 'ANSI31') family(45);
        else if (e.pattern === 'GRID') { family(0); family(90); }
        else if (e.pattern === 'CROSS') { family(45); family(135); }
        else if (e.pattern === 'BRICK') { family(0); }
        else if (e.pattern === 'DOTS') {
            var x0 = Math.floor((b.x1 - org.x) / sp), x1 = Math.ceil((b.x2 - org.x) / sp), y0 = Math.floor((b.y1 - org.y) / sp), y1 = Math.ceil((b.y2 - org.y) / sp);
            if ((x1 - x0) * (y1 - y0) < 40000) for (var i = x0; i <= x1; i++) for (var j = y0; j <= y1; j++) c.fillRect(org.x + i * sp - 0.75, org.y + j * sp - 0.75, 1.5, 1.5);
        }
        c.restore();
    }

    function drawGrid(c) {
        var s = App.settings, v = App.doc.view;
        var g = s.gridSpacing, major = Math.max(1, s.gridMajor | 0);
        var px = g * v.scale;
        while (px < 7) { g *= Math.max(2, major); px = g * v.scale; }
        var tl = App.s2w(0, 0), br = App.s2w(App.cw, App.ch);
        var x0 = Math.floor(tl.x / g), x1 = Math.ceil(br.x / g), y0 = Math.floor(br.y / g), y1 = Math.ceil(tl.y / g);
        if ((x1 - x0) > 1200 || (y1 - y0) > 1200) return;
        var lines = function (isMajor, plain) { // plain: major lines drawn like the minor ones
            c.beginPath();
            for (var i = x0; i <= x1; i++) {
                if (((i % major) === 0) !== isMajor) continue;
                var sx = Math.round(App.w2s({ x: i * g, y: 0 }).x) + 0.5; c.moveTo(sx, 0); c.lineTo(sx, App.ch);
            }
            for (var j = y0; j <= y1; j++) {
                if (((j % major) === 0) !== isMajor) continue;
                var sy = Math.round(App.w2s({ x: 0, y: j * g }).y) + 0.5; c.moveTo(0, sy); c.lineTo(App.cw, sy);
            }
            c.strokeStyle = isMajor && !plain ? App.css['--grid-major'] : App.css['--grid-minor'];
            c.lineWidth = 1; c.stroke();
        };
        c.setLineDash([]);
        if (s.gridMinorOn) lines(false);
        if (s.gridMajorOn) lines(true); else if (s.gridMinorOn && major > 1) lines(true, true);
        if (s.lenSnap && s.presetDots && s.lenSnapStep * v.scale >= 14) { // where points land with the preset that is on
            var L = s.lenSnapStep;
            c.fillStyle = App.css['--accent']; c.globalAlpha = 0.8;
            for (var a = Math.ceil(tl.x / L); a * L <= br.x; a++) for (var b = Math.ceil(br.y / L); b * L <= tl.y; b++) { var q = App.w2s({ x: a * L, y: b * L }); c.fillRect(q.x - 1.5, q.y - 1.5, 3, 3); }
            c.globalAlpha = 1;
        }
        var o = App.w2s({ x: 0, y: 0 });
        c.globalAlpha = 0.55;
        c.beginPath(); c.moveTo(0, Math.round(o.y) + 0.5); c.lineTo(App.cw, Math.round(o.y) + 0.5); c.strokeStyle = App.css['--axis-x']; c.stroke();
        c.beginPath(); c.moveTo(Math.round(o.x) + 0.5, 0); c.lineTo(Math.round(o.x) + 0.5, App.ch); c.strokeStyle = App.css['--axis-y']; c.stroke();
        c.globalAlpha = 1;
    }

    function drawUcs(c) {
        var x = 28, y = App.ch - 28, L = 34;
        c.setLineDash([]); c.lineWidth = 2;
        c.strokeStyle = App.css['--axis-x']; c.fillStyle = App.css['--axis-x'];
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + L, y); c.stroke();
        c.beginPath(); c.moveTo(x + L + 6, y); c.lineTo(x + L - 2, y - 4); c.lineTo(x + L - 2, y + 4); c.fill();
        c.strokeStyle = App.css['--axis-y']; c.fillStyle = App.css['--axis-y'];
        c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - L); c.stroke();
        c.beginPath(); c.moveTo(x, y - L - 6); c.lineTo(x - 4, y - L + 2); c.lineTo(x + 4, y - L + 2); c.fill();
        c.font = '11px "Segoe UI", Roboto, sans-serif'; c.textBaseline = 'middle';
        c.fillStyle = App.css['--axis-x']; c.fillText('X', x + L + 9, y);
        c.fillStyle = App.css['--axis-y']; c.textAlign = 'center'; c.fillText('Y', x, y - L - 13); c.textAlign = 'left';
        c.fillStyle = App.css['--text']; c.globalAlpha = 0.8; c.fillRect(x - 3, y - 3, 6, 6); c.globalAlpha = 1;
    }

    function drawSnapMarker(c, hit) {
        var s = App.w2s(hit.p), r = 7;
        c.save(); c.setLineDash([]); c.lineWidth = 2; c.strokeStyle = '#2ee66b';
        c.beginPath();
        switch (hit.k) {
            case 'end': c.rect(s.x - r, s.y - r, 2 * r, 2 * r); break;
            case 'mid': c.moveTo(s.x, s.y - r); c.lineTo(s.x + r, s.y + r * 0.8); c.lineTo(s.x - r, s.y + r * 0.8); c.closePath(); break;
            case 'cen': c.arc(s.x, s.y, r, 0, TAU); break;
            case 'quad': c.moveTo(s.x, s.y - r); c.lineTo(s.x + r, s.y); c.lineTo(s.x, s.y + r); c.lineTo(s.x - r, s.y); c.closePath(); break;
            case 'int': c.moveTo(s.x - r, s.y - r); c.lineTo(s.x + r, s.y + r); c.moveTo(s.x + r, s.y - r); c.lineTo(s.x - r, s.y + r); break;
            case 'node': c.arc(s.x, s.y, r, 0, TAU); c.moveTo(s.x - r * 0.7, s.y - r * 0.7); c.lineTo(s.x + r * 0.7, s.y + r * 0.7); c.moveTo(s.x + r * 0.7, s.y - r * 0.7); c.lineTo(s.x - r * 0.7, s.y + r * 0.7); break;
            case 'nea': c.moveTo(s.x - r, s.y - r); c.lineTo(s.x + r, s.y - r); c.lineTo(s.x - r, s.y + r); c.lineTo(s.x + r, s.y + r); c.closePath(); break;
            case 'gcen': for (var i = 0; i < 5; i++) c[i ? 'lineTo' : 'moveTo'](s.x + r * 1.15 * Math.sin(i * TAU / 5), s.y - r * 1.15 * Math.cos(i * TAU / 5)); c.closePath(); c.moveTo(s.x + 1.5, s.y); c.arc(s.x, s.y, 1.5, 0, TAU); break;
            case 'ext': c.moveTo(s.x - r * 0.7, s.y - r * 0.7); c.lineTo(s.x + r * 0.7, s.y + r * 0.7); c.moveTo(s.x + r * 0.7, s.y - r * 0.7); c.lineTo(s.x - r * 0.7, s.y + r * 0.7); break;
            case 'ins': c.rect(s.x - r, s.y - r, r * 1.3, r * 1.3); c.rect(s.x - r * 0.3, s.y - r * 0.3, r * 1.3, r * 1.3); break;
            case 'per': c.moveTo(s.x - r, s.y - r); c.lineTo(s.x - r, s.y + r); c.lineTo(s.x + r, s.y + r); c.moveTo(s.x - r, s.y); c.lineTo(s.x, s.y); c.lineTo(s.x, s.y + r); break;
            case 'tan': c.arc(s.x, s.y + 1.5, r * 0.8, 0, TAU); c.moveTo(s.x - r, s.y - r * 0.8 + 1.5); c.lineTo(s.x + r, s.y - r * 0.8 + 1.5); break;
            case 'app': c.rect(s.x - r, s.y - r, 2 * r, 2 * r); c.moveTo(s.x - r, s.y - r); c.lineTo(s.x + r, s.y + r); c.moveTo(s.x + r, s.y - r); c.lineTo(s.x - r, s.y + r); break;
            case 'par': c.moveTo(s.x - r, s.y + r * 0.6); c.lineTo(s.x + r * 0.5, s.y - r); c.moveTo(s.x - r * 0.5, s.y + r); c.lineTo(s.x + r, s.y - r * 0.6); break;
            case 'eq': c.moveTo(s.x - r, s.y - 3); c.lineTo(s.x + r, s.y - 3); c.moveTo(s.x - r, s.y + 3); c.lineTo(s.x + r, s.y + 3); break;
            case 'grid': case 'axis': c.arc(s.x, s.y, 3, 0, TAU); break;
            case 'onaxis': c.moveTo(s.x - r, s.y); c.lineTo(s.x + r, s.y); c.moveTo(s.x, s.y - r); c.lineTo(s.x, s.y + r); break;
        }
        c.stroke();
        var mode = App.OSNAPS.filter(function (o) { return o[0] === hit.k; })[0], base = App.req && App.req.opts.base, from = hit.k === 'par' || hit.k === 'eq' ? base : hit.k === 'ext' && hit.lines.length === 1 ? hit.lines[0].from : null;
        if (mode) tooltip(c, s.x + 12, s.y + 14, [mode[1] + (from ? ': ' + E.len(G.dist(from, hit.p)) : '')], '#2ee66b');
        else if (hit.k === 'onaxis') tooltip(c, s.x + 12, s.y + 14, [hit.p.x || hit.p.y ? 'On the ' + (hit.p.y ? 'Y' : 'X') + ' axis' : 'Origin'], '#2ee66b');
        c.restore();
    }
    // Equal Length: the line it matches in green, the same tick on both, and a dashed line between their ends when they are level
    function drawEqual(c) {
        var h = App.snapHit, base = App.req && App.req.opts.base;
        if (!h || h.k !== 'eq' || !base) return;
        var o = h.of, near = 1e-6 * (1 + G.dist(o.a, o.b)), far = [o.a, o.b].filter(function (q) { return (Math.abs(q.x - h.p.x) < near) !== (Math.abs(q.y - h.p.y) < near); })[0];
        c.save(); c.strokeStyle = '#2ee66b'; c.lineWidth = 2; c.setLineDash([]); c.beginPath();
        var a = App.w2s(o.a), b = App.w2s(o.b); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
        [[a, b], [App.w2s(base), App.w2s(h.p)]].forEach(function (l) {
            var m = G.mid(l[0], l[1]), d = G.norm(G.sub(l[1], l[0]));
            [-3, 3].forEach(function (k) { var x = m.x + d.x * k, y = m.y + d.y * k; c.moveTo(x - d.y * 7, y + d.x * 7); c.lineTo(x + d.y * 7, y - d.x * 7); });
        });
        c.stroke();
        if (far) { var f = App.w2s(far), p = App.w2s(h.p); c.lineWidth = 1; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(f.x, f.y); c.lineTo(p.x, p.y); c.stroke(); }
        c.restore();
    }
    // a dashed line across the screen, in the axis color, while a line is held along X or Y
    function drawAxisGuide(c) {
        var h = App.snapHit, base = App.req && App.req.opts.base;
        if (!h || !h.axis || !base) return;
        var s = App.w2s(base), x = Math.round(s.x) + 0.5, y = Math.round(s.y) + 0.5;
        c.save(); c.lineWidth = 1; c.globalAlpha = 0.9; c.setLineDash([6, 5]); c.strokeStyle = App.css[h.axis === 'x' ? '--axis-x' : '--axis-y'];
        c.beginPath(); if (h.axis === 'x') { c.moveTo(0, y); c.lineTo(App.cw, y); } else { c.moveTo(x, 0); c.lineTo(x, App.ch); }
        c.stroke(); c.restore();
    }
    // what Extension and Parallel hold on to: a small cross on each end, a parallel sign on the line, and the dashed line being followed
    function drawTracks(c) {
        if (!App.req || !tracks.length || !App.settings.osnap) return;
        c.save(); c.strokeStyle = '#2ee66b'; c.lineWidth = 1.5; c.setLineDash([]);
        tracks.forEach(function (t) {
            if (!App.settings.osnapModes[t.k]) return;
            var s = App.w2s(t.at); c.beginPath();
            if (t.k === 'ext') { c.moveTo(s.x - 5, s.y); c.lineTo(s.x + 5, s.y); c.moveTo(s.x, s.y - 5); c.lineTo(s.x, s.y + 5); }
            else { c.moveTo(s.x - 6, s.y + 3); c.lineTo(s.x + 2, s.y - 6); c.moveTo(s.x - 2, s.y + 6); c.lineTo(s.x + 6, s.y - 3); }
            c.stroke();
        });
        if (App.snapHit && App.snapHit.lines) {
            c.lineWidth = 1; c.setLineDash([3, 4]);
            App.snapHit.lines.forEach(function (l) {
                var p = l.prim, h = App.snapHit.p, list = [];
                if (p.t === 'seg') list.push(G.segPrim(l.from, h));
                else { var o = { x: p.cx, y: p.cy }, a = G.ang(o, h); list.push(G.dist(l.from, G.primStart(p)) < G.dist(l.from, G.primEnd(p)) ? G.arcPrim(p.cx, p.cy, p.r, p.a1, a) : G.arcPrim(p.cx, p.cy, p.r, a, p.a2)); }
                c.beginPath(); App.pathPrims(c, list); c.stroke();
            });
        }
        c.restore();
    }
    function tooltip(c, x, y, lines, col) {
        c.font = '12px "Segoe UI", Roboto, sans-serif';
        var w = 0; lines.forEach(function (l) { w = Math.max(w, c.measureText(l).width); });
        var h = lines.length * 16 + 6;
        if (x + w + 14 > App.cw) x = App.cw - w - 16;
        if (y + h > App.ch) y = App.ch - h - 4;
        c.setLineDash([]);
        c.fillStyle = 'rgba(20,22,26,0.92)'; c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 1;
        c.beginPath(); if (c.roundRect) c.roundRect(x, y, w + 14, h, 4); else c.rect(x, y, w + 14, h); c.fill(); c.stroke();
        c.fillStyle = col || '#e8e8e8'; c.textBaseline = 'top'; c.textAlign = 'left';
        lines.forEach(function (l, i) { c.fillText(l, x + 7, y + 4 + i * 16); });
    }

    // the objects of the drawing and what the simulations draw. ents: only these (3D view)
    App.drawSheet = function (c, ents, sim, held) {
        var PH = App.physics; held = held || {};
        if (sim && PH && PH.active) PH.drawGround(c);
        if (App.fuel) App.fuel.under(c); if (App.exo) App.exo.under(c); if (App.nuc) App.nuc.under(c); // radiation map, steam pipes
        if (App.mag) App.mag.under(c); // field map and field lines
        (App.images ? App.images.first(ents) : ents).forEach(function (e) {
            var L = App.layer(e.layer);
            if (L.on === false || held[e.id] || (App.unseen && App.mouse.inside && App.unseen[e.id])) return; // held ones are drawn in green below
            c.globalAlpha = L.locked ? 0.45 : 1;
            App.drawEntity(c, sim && PH && PH.active ? PH.shown(e) : e);
        });
        c.globalAlpha = 1;
        if (App.particleSim) App.particleSim.draw(c);
        if (PH) PH.drawJointOutlines(c, sim && PH.active);
    };
    App.draw = function () {
        if (!ctx || !App.doc) return;
        var c = ctx, d = App.doc;
        var px = App.px || dpr;
        c.setTransform(px, 0, 0, px, 0, 0);
        c.globalAlpha = 1;
        var three = App.three && App.three.on;
        if (three) { c.clearRect(0, 0, App.cw, App.ch); App.three.sync(); App.three.render(); }
        else {
            c.fillStyle = App.css['--canvas'] || '#1b1f26';
            c.fillRect(0, 0, App.cw, App.ch);
            if (App.settings.grid) drawGrid(c);
        }
        var selIds = {}, held = {}; // held: what the tool that is running works on
        d.sel.forEach(function (id) { selIds[id] = true; });
        if (App.cmd && App.cmd.held) App.cmd.held.forEach(function (id) { selIds[id] = held[id] = true; });
        if (App.req && App.req.kind === 'select') App.req.picked.forEach(function (e) { selIds[e.id] = held[e.id] = true; });
        var toolCol = App.lightCanvas ? '#12a150' : '#2ee66b', selCol = function (e) { return held[e.id] ? toolCol : App.css['--select']; };
        var PH = App.physics, sim = PH && PH.active;
        if (!three) App.drawSheet(c, d.ents, sim, held);
        // rollover highlight
        if (App.hover && !selIds[App.hover.id] && App.visible(App.hover)) {
            c.globalAlpha = 0.35; App.drawEntity(c, App.hover, { color: App.css['--select'], widen: 3, noDash: true }); c.globalAlpha = 1;
            // Trim: the part that a click removes, in red
            if (App.req && App.req.opts.cut) {
                var gone = null;
                try { gone = App.req.opts.cut(App.hover, App.mouse.w); } catch (err) { gone = null; }
                if (gone) App.drawEntity(c, gone, { color: '#ff3b30', widen: 2, noDash: true });
            }
        }
        // selection
        var sel = d.ents.filter(function (e) { return selIds[e.id] && !(App.unseen && App.mouse.inside && App.unseen[e.id]); });
        sel.forEach(function (e) {
            // a tool is working on it: the line itself just turns green, no thicker
            if (held[e.id]) { if (App.layer(e.layer).on !== false) { c.globalAlpha = 1; App.drawEntity(c, sim ? PH.shown(e) : e, { color: toolCol }); } return; }
            c.globalAlpha = 0.35; App.drawEntity(c, e, { color: selCol(e), widen: 4, noDash: true });
            c.globalAlpha = 1; App.drawEntity(c, e, { color: selCol(e), dash: [6, 4] });
        });
        // dashed box around each fully selected group (like AutoCAD's group bounding box)
        if (d.groups && d.groups.length && sel.length) {
            d.groups.forEach(function (g) {
                var mem = d.ents.filter(function (e) { return e.group === g.id; });
                if (!mem.length || !mem.every(function (e) { return selIds[e.id]; })) return;
                var b = App.extents(mem); if (!b) return;
                var p1 = App.w2s({ x: b.x1, y: b.y2 }), p2 = App.w2s({ x: b.x2, y: b.y1 });
                c.save(); c.setLineDash([4, 4]); c.strokeStyle = selCol(mem[0]); c.globalAlpha = 0.8; c.lineWidth = 1;
                c.strokeRect(Math.round(p1.x) - 6.5, Math.round(p1.y) - 6.5, p2.x - p1.x + 13, p2.y - p1.y + 13);
                c.font = '11px "Segoe UI", Roboto, sans-serif'; c.fillStyle = selCol(mem[0]); c.textBaseline = 'bottom';
                c.fillText(g.name, Math.round(p1.x) - 6, Math.round(p1.y) - 9);
                c.restore();
            });
        }
        // grips (noun-verb selection only)
        if ((!App.req || App.req.kind === 'gripdest') && !sim) {
            var gs = App.settings.gripSize * (App.mouse.touch ? 1.4 : 1);
            if (App.arrays && App.arrays.drawGrips(c, gs)) { /* an array shows its own grips */ } else App.selected().forEach(function (e) {
                if (!App.pickable(e)) return;
                E.grips(e).forEach(function (g) {
                    var s = App.w2s(g.p), hot = App.hotGrip && App.hotGrip.e === e && App.hotGrip.g.k === g.k && App.hotGrip.g.i === g.i;
                    c.setLineDash([]);
                    c.fillStyle = hot ? '#ff3b30' : '#2f7fff';
                    c.fillRect(s.x - gs / 2, s.y - gs / 2, gs, gs);
                    c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1; c.strokeRect(s.x - gs / 2 + 0.5, s.y - gs / 2 + 0.5, gs - 1, gs - 1);
                });
            });
        }
        // command preview
        var r = App.req;
        if (r && r.opts && (r.kind === 'point' || r.kind === 'number' || r.kind === 'gripdest') && App.mouse.inside) {
            var cur = App.snapHit ? App.snapHit.p : App.mouse.w;
            if (r.opts.base && r.opts.rubber !== false) {
                var b = App.w2s(r.opts.base), q = App.w2s(cur);
                c.setLineDash([4, 4]); c.strokeStyle = App.css['--crosshair']; c.globalAlpha = 0.6; c.lineWidth = 1;
                c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(q.x, q.y); c.stroke(); c.globalAlpha = 1;
            }
            if (r.opts.preview) {
                var pv = [];
                try { pv = r.opts.preview(cur) || []; } catch (err) { pv = []; }
                pv.forEach(function (e) {
                    if (!e) return;
                    if (!e.layer) e.layer = d.cur.layer;
                    if (!e.color) e.color = d.cur.color;
                    c.globalAlpha = e.ghost ? 0.5 : 0.95;
                    App.drawEntity(c, e, e.ghost ? { dash: [5, 4] } : {});
                });
                c.globalAlpha = 1;
            }
        }
        // selection window
        if (App.win) {
            var a = App.win.a, z = App.win.b, crossing = z.x < a.x;
            c.setLineDash(crossing ? [6, 4] : []);
            c.fillStyle = crossing ? 'rgba(46,230,107,0.10)' : 'rgba(47,127,255,0.12)';
            c.strokeStyle = crossing ? '#2ee66b' : '#2f7fff'; c.lineWidth = 1;
            c.fillRect(Math.min(a.x, z.x), Math.min(a.y, z.y), Math.abs(z.x - a.x), Math.abs(z.y - a.y));
            c.strokeRect(Math.min(a.x, z.x) + 0.5, Math.min(a.y, z.y) + 0.5, Math.abs(z.x - a.x), Math.abs(z.y - a.y));
        }
        if (three) { App.three.overlay(c); if (!App.req || App.req.kind === 'p3') return; }
        if (App.mouse.inside && !three) { drawAxisGuide(c); drawTracks(c); drawEqual(c); }
        if (App.snapHit && App.mouse.inside) drawSnapMarker(c, App.snapHit);
        if (!three) drawUcs(c);
        // crosshair
        if (App.mouse.inside && App.settings.crosshair && !App.panMode && (!App.mouse.touch || (r && r.kind !== 'select'))) {
            var m = App.snapHit ? App.w2s(App.snapHit.p) : { x: App.mouse.sx, y: App.mouse.sy };
            var x = Math.round(m.x) + 0.5, y = Math.round(m.y) + 0.5, pb = 5;
            c.setLineDash([]); c.strokeStyle = App.css['--crosshair']; c.lineWidth = 1; c.globalAlpha = 0.85;
            c.beginPath();
            var arm = (r && (r.kind === 'point' || r.kind === 'number' || r.kind === 'gripdest')) ? 60 : 30;
            c.moveTo(x - arm, y); c.lineTo(x - pb, y); c.moveTo(x + pb, y); c.lineTo(x + arm, y);
            c.moveTo(x, y - arm); c.lineTo(x, y - pb); c.moveTo(x, y + pb); c.lineTo(x, y + arm);
            if (!r || r.kind === 'select' || r.kind === 'entity') c.rect(x - pb, y - pb, 2 * pb, 2 * pb);
            c.stroke(); c.globalAlpha = 1;
            // dynamic input
            if (r && (r.kind === 'point' || r.kind === 'number' || r.kind === 'gripdest')) {
                var wpt = App.snapHit ? App.snapHit.p : App.mouse.w, lines = [];
                if (r.opts.sides) { // a rectangle: its width and height, which are what length snapping rounds (not the diagonal)
                    lines.push('Width: ' + E.len(Math.abs(wpt.x - r.opts.base.x)), 'Height: ' + E.len(Math.abs(wpt.y - r.opts.base.y)));
                } else if (r.opts.base) {
                    var dd = G.dist(r.opts.base, wpt), an = G.deg(G.normA(G.ang(r.opts.base, wpt)));
                    lines.push((r.opts.angleMode ? 'Angle: ' + E.fmt(an) + '\u00b0' : 'Length: ' + E.len(dd) + '   ' + E.fmt(an) + '\u00b0'));
                } else lines.push(E.len(wpt.x) + ', ' + E.len(wpt.y));
                if (!App.snapHit || App.snapHit.k === 'grid' || App.snapHit.k === 'axis') tooltip(c, x + 14, y + 14, lines);
            }
        }
    };

    // ---------- snapping ----------
    // Extension and Parallel work on what the pointer rested on: tracks holds those ends (ext) and lines (par) until a point is picked
    var tracks = [], resting = null, restTimer = 0, REST = 180;
    function dropTracks() { tracks = []; resting = null; clearTimeout(restTimer); }
    var isPath = function (e) { return e.type === 'line' || e.type === 'arc' || e.type === 'pline'; };
    var pointer = function (r) { return r && (r.kind === 'point' || r.kind === 'number' || r.kind === 'gripdest'); };
    function aperture() { return (App.mouse.touch ? 24 : App.settings.aperture) / App.doc.view.scale; }
    function nearEnts(raw, ap, r) {
        return App.doc.ents.filter(function (e) {
            if (e.human || !App.visible(e) || (r.opts.exclude && r.opts.exclude.indexOf(e) >= 0)) return false;
            var b = E.bbox(e);
            return raw.x >= b.x1 - ap && raw.x <= b.x2 + ap && raw.y >= b.y1 - ap && raw.y <= b.y2 + ap;
        });
    }
    // the axis the line being drawn is held along: 'x', 'y' or null
    function heldAxis(raw, r) {
        var base = r.opts.base, m = App.axisMode();
        if (!base || m === 'free' || r.opts.ortho === false) return null;
        var dx = Math.abs(raw.x - base.x), dy = Math.abs(raw.y - base.y), along = Math.max(dx, dy), off = Math.min(dx, dy), ax = dx > dy ? 'x' : 'y';
        if (m === 'lock') return ax;
        // near: a few pixels off the axis, and pointing along it (so short lines can still go any way)
        return !r.opts.plain && off * App.doc.view.scale <= (App.mouse.touch ? 16 : 10) && off <= along * 0.2 && along > 0 ? ax : null;
    }
    function restOn(raw) { // called on every move: starts the wait on a new end or line
        var s = App.settings, M = s.osnapModes, r = App.req;
        if (!pointer(r) || !s.osnap || r.opts.osnap === false || !(M.ext || M.par)) return;
        var ap = aperture(), found = [], de = ap, dl = ap, end = null, line = null;
        nearEnts(raw, ap, r).filter(isPath).forEach(function (e) {
            E.prims(e).forEach(function (p) {
                if (M.ext) [G.primStart(p), G.primEnd(p)].forEach(function (q) { var d = G.dist(raw, q); if (d < de) { de = d; end = { k: 'ext', at: q, e: e }; } });
                if (M.par && p.t === 'seg' && r.opts.base && !r.opts.sides) { var d = G.distPrim(raw, p); if (d < dl) { dl = d; line = { k: 'par', at: G.nearestOnPrim(raw, p), dir: G.norm(G.sub(p.b, p.a)), key: [p.a.x, p.a.y, p.b.x, p.b.y].join() }; } }
            });
        });
        if (end) { end.key = end.at.x + ',' + end.at.y; found.push(end); }
        if (line) found.push(line);
        var key = found.map(function (f) { return f.k + f.key; }).join('|');
        if (resting && resting.key === key) return;
        clearTimeout(restTimer); resting = { key: key };
        if (!found.length) return;
        restTimer = setTimeout(function () {
            if (App.req !== r) return;
            found.forEach(function (f) {
                tracks = tracks.filter(function (t) { return !(t.k === f.k && t.key === f.key); }); // the newest is last
                tracks.push(f);
            });
            ['ext', 'par'].forEach(function (k) { var l = tracks.filter(function (t) { return t.k === k; }); if (l.length > 3) tracks.splice(tracks.indexOf(l[0]), 1); });
            App.redraw();
        }, REST);
    }
    // Equal Length: the line from the last point through q, made as long as another line on the screen when it nearly is
    function equalLength(q, r, axis) {
        var base = r.opts.base, len = G.dist(base, q), view = App.doc.view.scale, pull = (App.mouse.touch ? 14 : 9) / view, best = null;
        if (len < pull * 1.5) return null;
        var c1 = App.s2w(0, App.ch), c2 = App.s2w(App.cw, 0), dir = G.mul(G.sub(q, base), 1 / len), segs = [];
        App.doc.ents.forEach(function (e) {
            if (e.human || (e.type !== 'line' && e.type !== 'pline') || !App.visible(e)) return;
            var b = E.bbox(e);
            if (b.x2 < c1.x || b.x1 > c2.x || b.y2 < c1.y || b.y1 > c2.y) return;
            E.prims(e).forEach(function (p) { if (p.t === 'seg') segs.push(p); });
        });
        var own = r.opts.equal; // the pieces of the polyline being drawn
        for (var i = 1; i < own.length; i++) segs.push(G.segPrim(own[i - 1], own[i]));
        segs.forEach(function (p) {
            if (Math.max(p.a.x, p.b.x) < c1.x || Math.min(p.a.x, p.b.x) > c2.x || Math.max(p.a.y, p.b.y) < c1.y || Math.min(p.a.y, p.b.y) > c2.y) return;
            var L = G.dist(p.a, p.b), off = Math.abs(L - len);
            if (off > pull || L * view < 4) return;
            var side = Math.abs(G.cross(G.sub(p.b, p.a), dir)) > 1e-3 * L ? 1 : 0, d = G.distPrim(q, p); // of equal ones: a parallel one, then the nearest
            if (!best || off < best.off - 1e-6 * L || (off < best.off + 1e-6 * L && (side < best.side || (side === best.side && d < best.d)))) best = { L: L, off: off, side: side, d: d, of: p };
        });
        return best && { p: { x: base.x + dir.x * best.L, y: base.y + dir.y * best.L }, k: 'eq', of: best.of, axis: axis };
    }
    // the lines and arcs to follow now, as far as the pointer: { from, prim, k }
    function trackLines(raw, ap, r) {
        var out = [], M = App.settings.osnapModes, base = r.opts.base;
        tracks.forEach(function (t) {
            if (!M[t.k]) return;
            if (t.k === 'par') {
                if (!base || r.opts.sides) return;
                var L = G.dist(base, raw) + ap * 4;
                out.push({ k: 'par', from: base, prim: G.segPrim(G.add(base, G.mul(t.dir, -L)), G.add(base, G.mul(t.dir, L))) });
                return;
            }
            E.prims(t.e).forEach(function (p) {
                [[G.primStart(p), -1], [G.primEnd(p), 1]].forEach(function (q) {
                    if (G.dist(q[0], t.at) > 1e-9 * (1 + G.len(t.at))) return;
                    if (p.t === 'seg') out.push({ k: 'ext', from: q[0], prim: G.segPrim(q[0], G.add(q[0], G.mul(G.norm(G.sub(p.b, p.a)), q[1] * (G.dist(q[0], raw) + ap * 4)))) });
                    else if (!p.full) out.push({ k: 'ext', from: q[0], prim: G.arcPrim(p.cx, p.cy, p.r, p.a2, p.a1) });
                });
            });
        });
        return out.filter(function (l) { return G.distPrim(raw, l.prim) < ap && G.dist(l.from, raw) > ap; });
    }
    App.snap = function (raw) {
        var s = App.settings, r = App.req, v = App.doc.view;
        if (!pointer(r)) return null;
        var ap = aperture(), best = null, bd = ap;
        if (s.osnap && r.opts.osnap !== false) {
            var near = nearEnts(raw, ap, r), from = r.opts.base;
            var M = s.osnapModes, pri = { end: 0, int: 0, cen: 0.15, gcen: 0.15, quad: 0.1, mid: 0.05, node: 0, ins: 0, per: 0.1, tan: 0.1, app: 0.1 };
            var offer = function (p, k) {
                if (!M[k]) return;
                var d = G.dist(raw, p) * (1 + (pri[k] || 0));
                if (d < bd) { bd = d; best = { p: { x: p.x, y: p.y }, k: k }; }
            };
            near.forEach(function (e) {
                E.snaps(e).forEach(function (h) { offer(h.p, h.k); });
                if (M.gcen && (e.type === 'pline' || e.type === 'spline') && e.closed) { var g = G.centroid(E.loop(e)); if (g) offer(g, 'gcen'); }
                if (!from || !(M.per || M.tan) || e.type === 'text' || e.type === 'joint' || e.type === 'hatch' || e.type === 'elec') return;
                var pr = E.prims(e), away = function (q) { return G.dist(q, from) > 1e-6 * (1 + G.len(from)); }; // not the point it starts from
                if (M.per) (e.type === 'ellipse' ? G.ellipsePerp(from, e) : e.type === 'spline' ? G.curvePerp(from, pr) : [].concat.apply([], pr.map(function (p) { return G.perpPoints(from, p); }))).filter(away).forEach(function (q) { offer(q, 'per'); });
                if (M.tan) (e.type === 'ellipse' ? G.ellipseTan(from, e) : e.type === 'spline' ? G.curveTan(from, pr) : [].concat.apply([], pr.map(function (p) { return G.tanPoints(from, p); }))).filter(away).forEach(function (q) { offer(q, 'tan'); });
            });
            // only the pieces under the pointer can cross there
            var under = near.map(function (e) { return e.type === 'elec' && e.kind !== 'wire' ? [] : E.prims(e).map(function (p, n) { return { p: p, n: n }; }).filter(function (x) { return G.distPrim(raw, x.p) < ap; }); });
            if (M.int && near.length < 60) {
                for (var i = 0; i < near.length; i++) for (var j = i; j < near.length; j++) {
                    under[i].forEach(function (x) { under[j].forEach(function (y) {
                        if (i === j && y.n < x.n + 2) return;
                        G.intersect(x.p, y.p).forEach(function (p) { offer(p, 'int'); });
                    }); });
                }
            }
            var held = App.axisMode() === 'near' ? heldAxis(raw, r) : null;
            if (!best && (tracks.length || held)) {
                var tl = trackLines(raw, ap, r), hit = function (p, k, lines, d) { if (d < bd) { bd = d; best = { p: p, k: k, lines: lines }; } };
                if (held && M.int) { // the axis works like one of them, where it crosses something
                    var al = r.opts.base, reach = G.dist(al, raw) + ap * 4, u1 = held === 'x' ? { x: reach, y: 0 } : { x: 0, y: reach };
                    tl.push({ k: 'axis', from: al, prim: G.segPrim(G.sub(al, u1), G.add(al, u1)) });
                }
                tl.forEach(function (l, n) { // two of them crossing, or one crossing an object
                    tl.slice(n + 1).forEach(function (m) { G.intersect(l.prim, m.prim).forEach(function (p) { hit(p, 'int', [l, m], G.dist(raw, p)); }); });
                    under.forEach(function (u) { u.forEach(function (x) { G.intersect(l.prim, x.p).forEach(function (p) { if (G.dist(p, l.from) > ap / 10) hit(p, 'int', [l], G.dist(raw, p)); }); }); });
                });
                if (best && held && best.lines.some(function (l) { return l.k === 'axis'; })) { best.axis = held; best.lines = best.lines.filter(function (l) { return l.k !== 'axis'; }); }
                if (!best) tl.forEach(function (l) {
                    if (l.k === 'axis') return; // below, with length and grid snapping
                    var q = G.nearestOnPrim(raw, l.prim), d = G.dist(raw, q);
                    if (l.k === 'par' && s.lenSnap && !r.opts.plain) { // length snapping still picks the length
                        var len = G.dist(l.from, q), to = Math.round(len / s.lenSnapStep) * s.lenSnapStep;
                        if (len && to) q = G.lerp(l.from, q, to / len);
                    }
                    hit(q, l.k, [l], d);
                });
            }
            if (!best && M.app) { // lines and arcs made longer, if they pass under the pointer
                var longer = [];
                App.doc.ents.forEach(function (e) {
                    if (longer.length > 60 || !isPath(e) || !App.visible(e) || (r.opts.exclude && r.opts.exclude.indexOf(e) >= 0)) return;
                    E.prims(e).forEach(function (p) {
                        var full = p.t === 'arc' ? G.arcPrim(p.cx, p.cy, p.r, 0, TAU, true) : null, d;
                        if (full) d = G.distPrim(raw, full);
                        else { var l = G.dist(p.a, p.b); if (l < 1e-9) return; d = Math.abs(G.cross(G.sub(p.b, p.a), G.sub(raw, p.a))) / l; var u = G.mul(G.sub(p.b, p.a), 1 / l), f = G.add(p.a, G.mul(u, G.dot(G.sub(raw, p.a), u))); full = G.segPrim(G.add(f, G.mul(u, -4 * ap)), G.add(f, G.mul(u, 4 * ap))); }
                        if (d < ap) longer.push(full);
                    });
                });
                longer.forEach(function (x, n) { longer.slice(n + 1).forEach(function (y) { G.intersect(x, y).forEach(function (p) { offer(p, 'app'); }); }); });
            }
            if (!best && M.nea) {
                near.forEach(function (e) {
                    E.prims(e).forEach(function (p) {
                        var q = G.nearestOnPrim(raw, p), d = G.dist(raw, q) * 1.6;
                        if (d < bd) { bd = d; best = { p: q, k: 'nea' }; }
                    });
                });
            }
        }
        var equal = s.osnap && r.opts.osnap !== false && r.opts.equal && r.opts.base && s.osnapModes.eq;
        if (best && best.k === 'par' && equal) { // along the parallel line, as long as the other one
            var pq = equalLength(G.nearestOnPrim(raw, best.lines[0].prim), r, null);
            if (pq) { pq.lines = best.lines; return pq; }
        }
        if (best) return best;
        var p = { x: raw.x, y: raw.y }, base = r.opts.base;
        var axis = heldAxis(raw, r);
        if (axis === 'x') p.y = base.y; else if (axis === 'y') p.x = base.x;
        // a snap preset (length snapping) that is on is the grid that points land on, instead of the Snap spacing
        var preset = s.lenSnap && !r.opts.plain && !r.opts.angleMode, L = s.lenSnapStep;
        // Equal Length along an axis. A slanted line keeps to the preset's grid when one is on
        if (equal && (axis || !preset)) { var eq = equalLength(p, r, axis); if (eq) return eq; }
        var g = preset ? L : s.snapSpacing, gy = preset ? L : s.snapEqual ? g : s.snapY, onX = function () { return s.snap || preset ? Math.round(p.x / g) * g : p.x; }, onY = function () { return s.snap || preset ? Math.round(p.y / gy) * gy : p.y; };
        // the drawing's own X and Y axis (the red and green lines): a point close to one lands on it
        // (not while a preset sets the next point: its grid has the axes on it already)
        if (s.axisLines && !(preset && base) && r.opts.osnap !== false && !r.opts.plain && !r.opts.angleMode) {
            var toX = axis !== 'x' && Math.abs(raw.y) < ap && !(base && base.y === 0 && !axis), toY = axis !== 'y' && Math.abs(raw.x) < ap && !(base && base.x === 0 && !axis);
            if (toX || toY) return { p: { x: toY ? 0 : axis === 'y' ? p.x : onX(), y: toX ? 0 : axis === 'x' ? p.y : onY() }, k: 'onaxis', axis: axis };
        }
        if (preset && base) {
            if (r.kind === 'number') { // a radius or distance: the length itself is a multiple, in any direction
                var dx = p.x - base.x, dy = p.y - base.y, far = Math.hypot(dx, dy), k = far ? Math.round(far / L) * L / far : 0;
                p.x = base.x + dx * k; p.y = base.y + dy * k;
            } else {
                // the grid, or a multiple of the preset from the first point, whichever is closer. They are the same places when
                // the first point is on the grid; from any other point (like the end of an old line) exact lengths stay possible
                var land = function (v, b) { var a = Math.round(v / L) * L, c = b + Math.round((v - b) / L) * L; return Math.abs(v - a) <= Math.abs(v - c) + 1e-9 ? a : c; };
                if (axis !== 'y') p.x = land(p.x, base.x);
                if (axis !== 'x') p.y = land(p.y, base.y);
                if (equal && !axis && (p.x === base.x) !== (p.y === base.y)) { // straight because of the grid
                    var es = equalLength(p.x === base.x ? { x: base.x, y: raw.y } : { x: raw.x, y: base.y }, r, null); if (es) return es;
                }
            }
            return { p: p, k: axis ? 'axis' : 'grid', axis: axis };
        }
        if (preset) { p.x = onX(); p.y = onY(); return { p: p, k: 'grid' }; }
        if (s.snap) {
            if (axis) {
                if (axis === 'x') p.x = base.x + Math.round((p.x - base.x) / g) * g; else p.y = base.y + Math.round((p.y - base.y) / gy) * gy;
            } else { p.x = onX(); p.y = onY(); }
            return { p: p, k: axis ? 'axis' : 'grid', axis: axis };
        }
        if (axis) return { p: p, k: 'axis', axis: axis };
        return null;
    };
    App.cursorPoint = function () { return App.snapHit ? { x: App.snapHit.p.x, y: App.snapHit.p.y } : { x: App.mouse.w.x, y: App.mouse.w.y }; };

    // ---------- hit testing ----------
    App.pickAt = function (sx, sy, filter) {
        var w = App.s2w(sx, sy), tol = (App.mouse.touch ? 16 : 7) / App.doc.view.scale, best = null, bd = tol, under = null;
        var ents = App.doc.ents;
        for (var i = ents.length - 1; i >= 0; i--) {
            var e = ents[i];
            if (!App.pickable(e) || (filter && !filter(e))) continue;
            var b = E.bbox(e);
            if (w.x < b.x1 - tol || w.x > b.x2 + tol || w.y < b.y1 - tol || w.y > b.y2 + tol) continue;
            var d = E.hitDist(e, w);
            if (e.type === 'image') { if (d < tol && !under) under = e; continue; } // a picture only when nothing drawn on it is under the finger
            if (d < bd) { bd = d; best = e; }
        }
        return best || under;
    };
    App.gripAt = function (sx, sy) {
        var gs = App.settings.gripSize * (App.mouse.touch ? 2.6 : 1.2), sel = App.selected(), ag = App.arrays && App.arrays.gripAt(sx, sy, gs);
        if (ag !== null && ag !== undefined) return ag || null;
        for (var i = 0; i < sel.length; i++) {
            if (!App.pickable(sel[i])) continue;
            var gr = E.grips(sel[i]);
            for (var j = 0; j < gr.length; j++) {
                var s = App.w2s(gr[j].p);
                if (Math.abs(s.x - sx) <= gs && Math.abs(s.y - sy) <= gs) return { e: sel[i], g: gr[j] };
            }
        }
        return null;
    };
    App.windowSelect = function (a, b, filter) {
        var w1 = App.s2w(a.x, a.y), w2 = App.s2w(b.x, b.y);
        var rect = { x1: Math.min(w1.x, w2.x), y1: Math.min(w1.y, w2.y), x2: Math.max(w1.x, w2.x), y2: Math.max(w1.y, w2.y) };
        var crossing = b.x < a.x;
        return App.doc.ents.filter(function (e) {
            if (!App.pickable(e) || (filter && !filter(e))) return false;
            return crossing ? E.crosses(e, rect) : E.inWindow(e, rect);
        });
    };

    // ---------- prompts ----------
    function ask(kind, msg, opts) {
        if (App.req) App.req.reject(App.CANCEL);
        return new Promise(function (resolve, reject) {
            dropTracks();
            App.req = { kind: kind, msg: msg, opts: opts || {}, resolve: resolve, reject: reject, picked: [] };
            App.snapHit = App.mouse.inside ? App.snap(App.mouse.w) : null;
            // what is under the pointer now: the last command step may have changed or removed it
            App.hover = App.mouse.inside && !App.mouse.touch && (kind === 'select' || kind === 'entity') ? App.pickAt(App.mouse.sx, App.mouse.sy, App.req.opts.filter) : null;
            App.emit('prompt', App.req);
            App.redraw();
        });
    }
    App.finishReq = function (val) {
        var r = App.req;
        if (!r) return;
        App.req = null; App.snapHit = null;
        App.emit('prompt', null);
        App.redraw();
        r.resolve(val);
    };
    App.ask = ask;
    App.getPoint = function (msg, opts) { return ask('point', msg, opts); };
    App.getNumber = function (msg, opts) { return ask('number', msg, opts); };
    App.getString = function (msg, opts) { return ask('string', msg, opts); };
    App.getKeyword = function (msg, kws, def) { return ask('keyword', msg, { keywords: kws, def: def }); };
    App.getEntity = function (msg, opts) { return ask('entity', msg, opts); };
    App.getSelection = function (msg, opts) {
        opts = opts || {};
        var pre = App.selected().filter(App.pickable).filter(opts.filter || function () { return true; });
        if (pre.length && !opts.fresh) {
            App.clearSel();
            App.log(pre.length + ' found'); App.hold(pre);
            return Promise.resolve(pre);
        }
        App.clearSel();
        return ask('select', msg || 'Select objects', opts).then(function (list) { App.hold(list); return list && list.length ? list : null; });
    };
    App.cancel = function () {
        App.win = null; App.hotGrip = null;
        if (App.req) {
            var r = App.req; App.req = null; App.snapHit = null;
            App.emit('prompt', null);
            r.reject(App.CANCEL);
        } else if (!App.cmd) App.clearSel();
        if (App.panMode) { App.panMode = false; App.emit('pan'); }
        App.redraw();
    };

    // parse typed coordinates: "x,y", "@dx,dy", "@d<a", "d<a", or a single distance along the cursor direction
    App.parsePoint = function (t, base) {
        t = t.replace(/(\d)\s+(?=\d+\/)/g, '$1-').replace(/\s+/g, ''); // 3 1/2 is 3-1/2
        var rel = t[0] === '@', L = App.units.parse, m, x, y;
        if (rel) t = t.slice(1);
        var origin = rel ? (base || App.lastPoint || { x: 0, y: 0 }) : { x: 0, y: 0 };
        if ((m = /^([^<,]+)<(-?[\d.]+)$/.exec(t))) { x = L(m[1]); return isFinite(x) && isFinite(+m[2]) ? G.polar(origin, G.rad(+m[2]), x) : null; }
        if ((m = /^([^<,]+),([^<,]+)$/.exec(t))) { x = L(m[1]); y = L(m[2]); return isFinite(x) && isFinite(y) ? { x: origin.x + x, y: origin.y + y } : null; }
        if (!rel && base && isFinite(x = L(t))) {
            var dir = G.sub(App.settings.lenSnap && App.snapHit && App.snapHit.k === 'grid' ? App.mouse.w : App.cursorPoint(), base); // a typed length goes where the pointer is, not to the preset's nearest grid point
            if (G.len(dir) < 1e-12) dir = { x: 1, y: 0 };
            if (App.settings.ortho) dir = Math.abs(dir.x) >= Math.abs(dir.y) ? { x: Math.sign(dir.x) || 1, y: 0 } : { x: 0, y: Math.sign(dir.y) };
            return G.add(base, G.mul(G.norm(dir), x));
        }
        return null;
    };
    function matchKeyword(t, kws) {
        if (!kws || !t) return null;
        var u = t.toUpperCase();
        for (var i = 0; i < kws.length; i++) {
            var k = kws[i], K = k.toUpperCase();
            if (K === u || (u.length <= K.length && K.indexOf(u) === 0)) return k;
        }
        return null;
    }
    // text typed in the command line (Enter)
    App.submit = function (text) {
        var t = (text || '').trim(), r = App.req;
        if (!r) {
            if (!t) { if (App.lastCmd) App.run(App.lastCmd); return; }
            var name = App.resolveCmd(t);
            if (name) App.run(name);
            else App.log('Unknown command "' + t.toUpperCase() + '". Press F1 or open Help for the command list.', 'warn');
            return;
        }
        App.echo(t);
        var kw = matchKeyword(t, r.opts.keywords);
        if (kw && r.kind !== 'string') { App.finishReq({ kw: kw }); return; }
        if (t && r.opts.typed) { var tv = r.opts.typed(t); if (tv != null) { App.finishReq({ typed: tv }); return; } }
        switch (r.kind) {
            case 'point':
            case 'gripdest':
                if (!t) { App.finishReq(null); return; }
                var p = App.parsePoint(t, r.opts.base);
                if (p) { App.lastPoint = p; App.finishReq(p); } else App.log('Enter a point like 10,20  @5,0  @25<45 or a distance', 'warn');
                return;
            case 'number':
                if (!t) { App.finishReq(r.opts.def != null ? r.opts.def : null); return; }
                var plain = r.opts.plain || r.opts.angleMode; // a count, factor or angle; everything else is a length
                var n = plain ? (/^-?[\d.]+(e-?\d+)?$/i.test(t) ? parseFloat(t) : NaN) : App.units.parse(t);
                if (isFinite(n)) App.finishReq(n);
                else App.log(plain ? 'Enter a number' : App.units.imperial() ? 'Enter a length like 6, 1/2, 3-1/2 or 2\'6' : 'Enter a length like 25, 2.5cm or 1m', 'warn');
                return;
            case 'string': App.finishReq(t || (r.opts.def != null ? r.opts.def : '')); return;
            case 'keyword':
                if (!t) { App.finishReq(r.opts.def != null ? { kw: r.opts.def } : null); return; }
                App.log('Pick one of: ' + r.opts.keywords.join(', '), 'warn');
                return;
            case 'select':
                if (!t) { App.finishReq(r.picked.slice()); return; }
                if (/^all$/i.test(t)) { r.picked = App.doc.ents.filter(App.pickable); App.finishReq(r.picked.slice()); return; }
                App.log('Pick objects, or press Enter to finish', 'warn');
                return;
            case 'entity':
                if (!t) { App.finishReq(null); return; }
                App.log('Tap an object', 'warn');
                return;
        }
    };

    // a tap / click at screen position (after any drag)
    function pick(sx, sy, ev) {
        var r = App.req, raw = App.s2w(sx, sy);
        App.mouse.w = raw;
        App.snapHit = App.snap(raw);
        if (!r) {
            var gh = App.gripAt(sx, sy);
            if (gh) { App.gripEdit(gh); return; }
            var e = App.pickAt(sx, sy);
            if (e) {
                var d = App.doc, i = d.sel.indexOf(e.id), set = App.expandGroups([e]);
                var remove = (ev && ev.shiftKey && i >= 0) || (i >= 0 && App.mouse.touch);
                set.forEach(function (x) {
                    var k = d.sel.indexOf(x.id);
                    if (remove) { if (k >= 0) d.sel.splice(k, 1); } else if (k < 0) d.sel.push(x.id);
                });
                App.emit('sel'); App.redraw();
            } else App.clearSel();
            return;
        }
        // a preset can bring a tap back to the first point: that would draw something without a size
        if (App.settings.lenSnap && App.snapHit && (App.snapHit.k === 'grid' || App.snapHit.k === 'axis') && r.opts.base && (r.kind === 'point' || r.kind === 'number') && !r.opts.plain && !r.opts.angleMode) {
            var o = r.opts.base, near = App.snapHit.p, flatX = Math.abs(near.x - o.x) < 1e-9, flatY = Math.abs(near.y - o.y) < 1e-9;
            if (r.opts.sides ? flatX || flatY : flatX && flatY) { App.toast('Too close for this snap preset. Tap farther away, or pick a smaller one', 'warn'); return; }
        }
        switch (r.kind) {
            case 'point':
            case 'gripdest':
                var p = App.cursorPoint(); App.lastPoint = p; App.lastClick = { p: p, hit: App.snapHit, w: raw }; App.finishReq(p); return;
            case 'number':
                var q = App.cursorPoint();
                if (r.opts.base) {
                    if (r.opts.angleMode) App.finishReq(G.deg(G.ang(r.opts.base, q)) - (r.opts.angleFrom || 0));
                    else App.finishReq(G.dist(r.opts.base, q));
                } else if (r.opts.tapDef && r.opts.def != null) App.finishReq(r.opts.def); // a tap takes the value that is shown
                else App.log('Type a value in the command line', 'warn');
                return;
            case 'entity':
                var en = App.pickAt(sx, sy, r.opts.filter);
                if (en) App.finishReq({ e: en, p: raw }); else App.log('Nothing found there', 'warn');
                return;
            case 'select':
                var s = App.pickAt(sx, sy, r.opts.filter);
                if (s) {
                    var k = r.picked.indexOf(s), grp = App.expandGroups([s]).filter(function (x) { return !r.opts.filter || r.opts.filter(x); });
                    if (k >= 0 && (ev && ev.shiftKey || App.mouse.touch)) grp.forEach(function (x) { var j = r.picked.indexOf(x); if (j >= 0) r.picked.splice(j, 1); });
                    else grp.forEach(function (x) { if (r.picked.indexOf(x) < 0) r.picked.push(x); });
                    App.emit('prompt', r);
                    if (r.opts.single) { App.finishReq(r.picked.slice()); return; }
                }
                App.redraw();
                return;
        }
    }
    App.pickScreen = pick;

    // ---------- input ----------
    function bindInput(cv) {
        var pts = {}, downInfo = null, gesture = null, rect = null, samples = [];
        // recent pan positions, to keep a released pan gliding when smoothing is on
        var track = function (x, y) { var t = performance.now(); samples.push({ t: t, x: x, y: y }); while (samples.length && t - samples[0].t > 100) samples.shift(); };
        var release = function () {
            var n = samples.length;
            if (n >= 2 && performance.now() - samples[n - 1].t < 60) {
                var a = samples[0], b = samples[n - 1], dt = (b.t - a.t) / 1000;
                if (dt > 0.008) App.fling((b.x - a.x) / dt, (b.y - a.y) / dt);
            }
            samples = [];
        };
        // position inside the canvas in canvas pixels, whatever the UI Scale is
        var at = function (e) {
            if (!rect || e.type === 'pointerdown' || e.type === 'wheel') rect = cv.getBoundingClientRect();
            var k = App.uiZoom || 1;
            return { x: (e.clientX - rect.left) / k, y: (e.clientY - rect.top) / k };
        };
        var count = function () { return Object.keys(pts).length; };
        // right click: Enter while a command asks for something, else the menu for what is under the mouse
        var menuAt = 0;
        var rightClick = function (e, q) {
            if (App.physics && App.physics.active) return;
            if (App.req || App.cmd) { menuAt = Date.now(); App.submit(''); return; } // (menuAt: the same click must not open the menu too)
            menuAt = Date.now();
            var hit = App.pickAt(q.x, q.y);
            if (hit && App.doc.sel.indexOf(hit.id) < 0) App.setSel(App.expandGroups([hit]));
            App.ui.contextMenu(e.clientX, e.clientY, App.s2w(q.x, q.y));
        };
        cv.addEventListener('contextmenu', function (e) {
            e.preventDefault();
            // some devices send only this event for the right button
            if (e.pointerType === 'mouse' && !downInfo && !App.req && !App.cmd && Date.now() - menuAt > 600) rightClick(e, at(e));
        });
        cv.addEventListener('pointerdown', function (e) {
            var q = at(e);
            samples = [];
            if (App.settings.smoothView && count() === 0) App.stopFling && App.stopFling();
            try { cv.setPointerCapture(e.pointerId); } catch (x) { /* the pointer is already gone */ }
            App.mouse.touch = e.pointerType !== 'mouse';
            pts[e.pointerId] = { x: q.x, y: q.y };
            if (document.activeElement && document.activeElement.blur && document.activeElement.tagName === 'INPUT' && !App.mouse.touch) {
                // keep the command line focused on desktop so typing still goes there
            }
            if (count() === 2) {
                if (App.physics && App.physics.dragging()) App.physics.pointerUp();
                var a = Object.values(pts);
                gesture = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), m: { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 } };
                samples = [];
                downInfo = null; App.win = null; App.redraw();
                return;
            }
            if (count() > 2) return;
            if (e.button === 2) { downInfo = { right: true, x: q.x, y: q.y }; return; }
            if (e.button === 1) e.preventDefault(); // wheel button: pan only, no browser autoscroll / paste
            var pan = e.button === 1 || App.panMode || App.spaceDown;
            if (App.physics && App.physics.active) {
                // running: drag objects with a finger or the mouse; drag empty space to pan
                if (e.button === 0 && App.physics.pointerDown(App.s2w(q.x, q.y))) { downInfo = { sim: true }; return; }
                pan = true;
            }
            downInfo = { x: q.x, y: q.y, t: Date.now(), moved: false, pan: pan, mid: e.button === 1, last: { x: q.x, y: q.y } };
            App.mouse.inside = true;
            if (!App.req && !App.cmd && !pan && e.button === 0) {
                var gh = App.gripAt(q.x, q.y);
                if (gh) { downInfo.grip = true; App.gripEdit(gh); } // drag the grip, or tap it then tap the new spot
            }
            move(q.x, q.y);
        });
        cv.addEventListener('pointermove', function (e) {
            var q = at(e);
            if (pts[e.pointerId]) pts[e.pointerId] = { x: q.x, y: q.y };
            if (gesture && count() >= 2) {
                var a = Object.values(pts), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), m = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
                App.panBy(m.x - gesture.m.x, m.y - gesture.m.y);
                if (gesture.d > 10 && d > 10) App.zoomAt(m.x, m.y, d / gesture.d);
                track(m.x, m.y);
                gesture.d = d; gesture.m = m;
                return;
            }
            if (e.pointerType === 'mouse') App.mouse.touch = false;
            App.mouse.inside = true;
            if (downInfo && downInfo.sim) { App.physics.pointerMove(App.s2w(q.x, q.y)); return; }
            if (downInfo && !downInfo.right) {
                var dx = q.x - downInfo.x, dy = q.y - downInfo.y;
                if (!downInfo.moved && Math.hypot(dx, dy) > (App.mouse.touch ? 10 : 4)) downInfo.moved = true;
                if (downInfo.moved && downInfo.pan) {
                    App.panBy(q.x - downInfo.last.x, q.y - downInfo.last.y);
                    track(q.x, q.y);
                    downInfo.last = { x: q.x, y: q.y };
                    return;
                }
                if (downInfo.moved && windowMode() && !downInfo.grip) {
                    if (!App.win) App.win = { a: { x: downInfo.x, y: downInfo.y }, b: { x: q.x, y: q.y } };
                    if (App.win) App.win.b = { x: q.x, y: q.y };
                }
            }
            move(q.x, q.y);
        });
        var up = function (e) {
            var q = at(e);
            var had = !!pts[e.pointerId];
            delete pts[e.pointerId];
            if (gesture) { if (count() < 2) { gesture = null; downInfo = null; release(); } return; }
            if (!had || !downInfo) return;
            var di = downInfo; downInfo = null;
            if (di.sim) { App.physics.pointerUp(); return; }
            if (App.physics && App.physics.active) { if (di.pan && di.moved) release(); return; }
            if (e.type === 'pointercancel') { App.win = null; App.redraw(); return; }
            if (di.right) { rightClick(e, q); return; }
            if (di.pan && di.moved) { release(); return; }
            // wheel button: it only pans; a click without moving never picks a point or an object
            if (di.mid) { if (di.moved) release(); App.redraw(); return; }
            if (di.grip && !di.moved) { App.emit('griptap', { x: e.clientX, y: e.clientY }); return; }
            if (App.win) {
                var w = App.win; App.win = null;
                var list = App.expandGroups(App.windowSelect(w.a, w.b, App.req && App.req.opts.filter));
                if (App.req && App.req.opts.filter) list = list.filter(App.req.opts.filter);
                if (App.req && App.req.kind === 'select') {
                    list.forEach(function (x) { if (App.req.picked.indexOf(x) < 0) App.req.picked.push(x); });
                    App.emit('prompt', App.req);
                    if (App.req.opts.single && App.req.picked.length) App.finishReq(App.req.picked.slice());
                } else if (!App.req) {
                    var d = App.doc;
                    list.forEach(function (x) { if (d.sel.indexOf(x.id) < 0) d.sel.push(x.id); });
                    App.emit('sel');
                }
                App.redraw();
                return;
            }
            pick(q.x, q.y, e);
            if (App.mouse.touch && !App.req) { App.mouse.inside = false; App.snapHit = null; App.redraw(); }
        };
        cv.addEventListener('pointerup', up);
        cv.addEventListener('pointercancel', up);
        cv.addEventListener('pointerleave', function (e) {
            if (e.pointerType === 'mouse' && !downInfo) { App.mouse.inside = false; App.hover = null; App.snapHit = null; App.redraw(); }
        });
        cv.addEventListener('wheel', function (e) {
            var q = at(e);
            e.preventDefault();
            var f = Math.pow(1.0018, -e.deltaY * (e.deltaMode === 1 ? 30 : 1));
            App.zoomAt(q.x, q.y, f);
            move(q.x, q.y);
        }, { passive: false });
        cv.addEventListener('dblclick', function (e) { if (e.button === 1) App.zoomExtents(); });
        cv.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });
        cv.addEventListener('auxclick', function (e) { if (e.button === 1) { e.preventDefault(); if (e.detail === 2) App.zoomExtents(); } });
    }
    function windowMode() { return !App.req || App.req.kind === 'select'; }
    function move(sx, sy) {
        App.mouse.sx = sx; App.mouse.sy = sy;
        App.mouse.w = App.s2w(sx, sy);
        restOn(App.mouse.w);
        App.snapHit = App.snap(App.mouse.w);
        var r = App.req;
        App.hover = (!App.mouse.touch && (!r || r.kind === 'select' || r.kind === 'entity')) ? App.pickAt(sx, sy, r && r.opts.filter) : null;
        App.emit('cursor', App.cursorPoint());
        App.redraw();
    }
    App.moveCursor = move;

    // ---------- grip edit ----------
    App.gripEdit = function (gh) {
        App.hotGrip = gh;
        App.redraw();
        App.run(gh.array ? 'ARRAYGRIP' : 'GRIP', gh);
    };

    // ---------- commands ----------
    App.define = function (name, aliases, fn, opts) {
        App.commands[name] = Object.assign({ name: name, fn: fn }, opts || {});
        (aliases || []).forEach(function (a) { App.aliases[a.toUpperCase()] = name; });
        App.aliases[name] = name;
    };
    App.resolveCmd = function (t) {
        var u = t.toUpperCase().replace(/^[_.'-]+/, '');
        return App.aliases[u] || (App.commands[u] ? u : null);
    };
    App.run = function (name, arg) {
        var c = App.commands[name];
        if (!c) return;
        if (c.instant) { App.echo(name, true); c.fn(arg); return; }
        if (App.tab !== 'doc') { App.tab = 'doc'; App.emit('doc'); }
        if (App.cmd) {
            if (c.transparent) { c.fn(arg); return; }
            App.cancel();
        }
        var token = {};
        App.cmd = { name: name, token: token };
        if (name !== 'GRIP') App.lastCmd = name;
        App.echo(c.label || name, true);
        App.emit('command', App.cmd);
        Promise.resolve().then(function () { return c.fn(arg); }).catch(function (err) {
            if (err !== App.CANCEL) { console.error(err); App.log('Error: ' + (err && err.message || err), 'warn'); }
            else App.log('*Cancel*');
        }).then(function () {
            if (App.cmd && App.cmd.token === token) {
                App.cmd = null; App.hotGrip = null; App.win = null;
                if (App.req) { var r = App.req; App.req = null; r.reject(App.CANCEL); }
                App.emit('command', null); App.emit('prompt', null);
                App.redraw();
            }
        });
    };

    // ---------- command line log ----------
    App.logLines = [];
    App.log = function (msg, kind) {
        App.logLines.push({ msg: msg, kind: kind || '' });
        if (App.logLines.length > 200) App.logLines.shift();
        App.emit('log');
    };
    App.echo = function (t, isCmd) {
        if (isCmd) App.log('Command: ' + t, 'cmd');
        else if (App.req) App.log(App.req.msg + ': ' + (t || '<Enter>'), 'echo');
    };
})();
