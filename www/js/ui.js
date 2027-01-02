// Xuan CAD user interface: Devin-style shell (title bar, activity bar, side panels, tabs, status bar)
// with an AutoCAD-style ribbon, properties palette, command line, settings and custom styles.
(function () {
    'use strict';
    var A = window.EdgeCAD, I = window.ICONS, UI = A.ui = {};
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
    var h = function (tag, attrs, kids) {
        var el = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) {
            var v = attrs[k];
            if (k === 'class') el.className = v;
            else if (k === 'html') el.innerHTML = v;
            else if (k === 'text') el.textContent = v;
            else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
            else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
        });
        (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
        return el;
    };
    var icon = function (n) { var s = document.createElement('span'); s.style.display = 'contents'; s.innerHTML = I[n] || ''; return s.firstChild || s; };
    UI.h = h;

    // ================= styles =================
    UI.VARS = [
        ['--bg', 'Editor background'], ['--bar', 'Title & status bars'], ['--panel', 'Panels'], ['--panel2', 'Hover & inputs'],
        ['--border', 'Borders'], ['--text', 'Text'], ['--text-dim', 'Dim text'], ['--accent', 'Accent'], ['--accent-text', 'Accent text'],
        ['--ribbon', 'Ribbon'], ['--ribbon-hover', 'Ribbon hover'], ['--canvas', 'Drawing area'], ['--grid-minor', 'Grid lines'],
        ['--grid-major', 'Grid major lines'], ['--crosshair', 'Crosshair'], ['--select', 'Selection'], ['--icon', 'Icons'],
        ['--icon-accent', 'Icon accent'], ['--axis-x', 'X axis'], ['--axis-y', 'Y axis']
    ];
    UI.PRESETS = {
        'devin-dark': { name: 'Devin Dark', v: { '--bg': '#181818', '--bar': '#181818', '--panel': '#1c1c1c', '--panel2': '#262626', '--border': '#2b2b2b', '--text': '#e6e6e6', '--text-dim': '#8b8b8b', '--accent': '#3b82f6', '--accent-text': '#ffffff', '--ribbon': '#1f1f1f', '--ribbon-hover': '#2d2d2d', '--canvas': '#1b1f26', '--grid-minor': '#232831', '--grid-major': '#2e3540', '--crosshair': '#e6e6e6', '--select': '#3b82f6', '--icon': '#d4d4d4', '--icon-accent': '#4aa3ff', '--axis-x': '#e5484d', '--axis-y': '#30a46c' } },
        'autocad-dark': { name: 'AutoCAD Dark', v: { '--bg': '#222933', '--bar': '#2b3340', '--panel': '#2f3744', '--panel2': '#3b4453', '--border': '#454f60', '--text': '#eef1f5', '--text-dim': '#a8b0bd', '--accent': '#0696d7', '--accent-text': '#ffffff', '--ribbon': '#3b4453', '--ribbon-hover': '#4a5468', '--canvas': '#212830', '--grid-minor': '#29313b', '--grid-major': '#343e4b', '--crosshair': '#ffffff', '--select': '#0696d7', '--icon': '#e8ecf2', '--icon-accent': '#39b5f6', '--axis-x': '#e5484d', '--axis-y': '#30a46c' } },
        'midnight': { name: 'Midnight', v: { '--bg': '#000000', '--bar': '#050505', '--panel': '#0b0b0b', '--panel2': '#171717', '--border': '#1f1f1f', '--text': '#f2f2f2', '--text-dim': '#7a7a7a', '--accent': '#8b5cf6', '--accent-text': '#ffffff', '--ribbon': '#0b0b0b', '--ribbon-hover': '#1c1c1c', '--canvas': '#000000', '--grid-minor': '#101010', '--grid-major': '#1b1b1b', '--crosshair': '#ffffff', '--select': '#a78bfa', '--icon': '#d9d9d9', '--icon-accent': '#a78bfa', '--axis-x': '#ff5a5f', '--axis-y': '#3ddc84' } },
        'blueprint': { name: 'Blueprint', v: { '--bg': '#0d2a4f', '--bar': '#0a2242', '--panel': '#0f2f58', '--panel2': '#163d6e', '--border': '#21497c', '--text': '#e8f1ff', '--text-dim': '#93afd6', '--accent': '#38bdf8', '--accent-text': '#04213f', '--ribbon': '#0f2f58', '--ribbon-hover': '#1b4680', '--canvas': '#0b3a73', '--grid-minor': '#114784', '--grid-major': '#1a5aa3', '--crosshair': '#ffffff', '--select': '#7dd3fc', '--icon': '#e0ecff', '--icon-accent': '#7dd3fc', '--axis-x': '#fca5a5', '--axis-y': '#86efac' } },
        'light': { name: 'Light', v: { '--bg': '#f5f5f5', '--bar': '#ebebeb', '--panel': '#f8f8f8', '--panel2': '#e4e4e4', '--border': '#d4d4d4', '--text': '#1f1f1f', '--text-dim': '#6b6b6b', '--accent': '#2563eb', '--accent-text': '#ffffff', '--ribbon': '#fafafa', '--ribbon-hover': '#e2e2e2', '--canvas': '#ffffff', '--grid-minor': '#eef0f3', '--grid-major': '#dce1e8', '--crosshair': '#111111', '--select': '#2563eb', '--icon': '#333333', '--icon-accent': '#1d6fe0', '--axis-x': '#d62828', '--axis-y': '#2a9d4b' } }
    };
    UI.styleVars = function (name) {
        var s = A.settings;
        if (UI.PRESETS[name]) return UI.PRESETS[name].v;
        if (s.customStyles[name]) return Object.assign({}, UI.PRESETS['devin-dark'].v, s.customStyles[name]);
        return UI.PRESETS['devin-dark'].v;
    };
    UI.applyStyle = function (name) {
        var v = UI.styleVars(name), root = document.documentElement.style;
        Object.keys(v).forEach(function (k) { root.setProperty(k, v[k]); });
        var meta = $('meta[name=theme-color]'); if (meta) meta.setAttribute('content', v['--bar']);
        A.readCss();
    };

    // ================= UI scale (like Barn IDE's UI Scale) =================
    // The whole interface is zoomed: menus, ribbon, panels, dialogs. 'auto' picks a size from the screen.
    UI.zoom = 1;
    UI.autoScale = function () {
        var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
        if (!coarse) return 100;
        // tablets: aim for a layout about 1180px wide so buttons are a comfortable size to tap
        var z = Math.round(innerWidth / 1180 * 20) * 5;
        return Math.max(100, Math.min(160, z));
    };
    UI.scalePercent = function () {
        var v = A.settings.uiScale;
        return v === 'auto' || !+v ? UI.autoScale() : Math.max(50, Math.min(200, Math.round(+v)));
    };
    UI.applyScale = function () {
        var z = UI.scalePercent() / 100, root = document.documentElement.style;
        root.zoom = z === 1 ? '' : String(z);
        root.setProperty('--z', String(z));
        UI.closePopups && UI.closePopups();
        requestAnimationFrame(function () {
            UI.zoom = A.measureZoom ? A.measureZoom() : z;
            UI.narrowCheck();
            if (A.resize) A.resize();
        });
    };
    // narrow screens (after scaling): the side panel and properties slide over the drawing instead of squeezing it
    UI.narrowCheck = function () {
        var narrow = innerWidth / (UI.zoom || 1) < 1150;
        var was = document.body.classList.contains('Narrow');
        document.body.classList.toggle('Narrow', narrow);
        return narrow && !was;
    };
    UI.setScale = function (v) {
        A.settings.uiScale = v; A.saveSettings(); UI.applyScale();
        A.toast('UI scale ' + UI.scalePercent() + '%' + (v === 'auto' ? ' (auto)' : ''));
        if (A.tab === 'settings') setTimeout(buildSettings, 50);
    };
    A.define('UISCALEUP', [], function () { UI.setScale(Math.min(200, UI.scalePercent() + 10)); }, { instant: true, label: 'Increase UI Scale' });
    A.define('UISCALEDOWN', [], function () { UI.setScale(Math.max(50, UI.scalePercent() - 10)); }, { instant: true, label: 'Decrease UI Scale' });
    A.define('UISCALERESET', ['UISCALE'], function () { UI.setScale('auto'); }, { instant: true, label: 'Reset UI Scale' });

    // ================= popups =================
    var layer = function () { return $('#popups'); };
    UI.closePopups = function () { layer().innerHTML = ''; $$('.Open').forEach(function (e) { e.classList.remove('Open'); }); };
    UI.place = place;
    function place(el, anchor, opts) {
        opts = opts || {};
        layer().appendChild(el);
        // screen positions are zoomed by the UI Scale; work in screen pixels, then divide for CSS
        var k = UI.zoom || 1;
        var r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor, w = el.offsetWidth * k, hh = el.offsetHeight * k;
        var x = opts.right ? r.right - w : r.left, y = r.bottom + 4;
        if (x + w > innerWidth - 6) x = innerWidth - w - 6;
        if (y + hh > innerHeight - 6) y = Math.max(6, r.top - hh - 4);
        el.style.left = Math.max(6, x) / k + 'px'; el.style.top = y / k + 'px';
    }
    document.addEventListener('pointerdown', function (e) {
        if (!e.target.closest('.Menu, .Color_Picker, .Modal_Back, [data-menu], .V3_Lens, .R_Split_Arrow, .R_Combo, .Prop_Btn, .Var_Row button, .Swatch_Btn, .Search_Results, #cmdSearch')) UI.closePopups();
        if (!e.target.closest('#cmdSearch')) $('#searchResults').classList.remove('Open');
    }, true);
    UI.menu = function (anchor, items, opts) {
        UI.closePopups();
        if (anchor.classList) anchor.classList.add('Open');
        var m = h('div', { class: 'Menu' });
        items.forEach(function (it) {
            if (it === '-') { m.appendChild(h('div', { class: 'Menu_Sep' })); return; }
            var row = h('button', { class: 'Menu_Row' + (it.checked ? ' Checked' : '') + (it.disabled ? ' Disabled' : '') }, [
                it.icon ? icon(it.icon) : h('span', { style: 'width:16px' }), h('span', { text: it.label }), it.key ? h('span', { class: 'Shortcut', text: it.key }) : null
            ]);
            row.addEventListener('click', function () { UI.closePopups(); if (it.cmd) A.run(it.cmd); else if (it.fn) it.fn(); });
            m.appendChild(row);
        });
        place(m, anchor, opts);
        return m;
    };

    // right click in the drawing. x, y: on the screen, p: the same place in the drawing
    UI.contextMenu = function (x, y, p) {
        var sel = A.selected().filter(A.pickable), one = A.selectedGroup();
        var m = UI.menu({ left: x, right: x, top: y + 4, bottom: y - 4 }, [
            { label: 'Cut', icon: 'clipcut', cmd: 'CUTCLIP', key: 'Ctrl+X', disabled: !sel.length },
            { label: 'Copy', icon: 'clipcopy', cmd: 'COPYCLIP', key: 'Ctrl+C', disabled: !sel.length },
            { label: 'Paste', icon: 'clippaste', fn: function () { A.run('PASTECLIP', p); }, key: 'Ctrl+V', disabled: !A.clipboard }, '-',
            { label: 'Group', icon: 'group', cmd: 'GROUP', disabled: sel.length < 2 || !!one },
            { label: 'Ungroup', icon: 'ungroup', cmd: 'UNGROUP', disabled: !sel.some(function (e) { return e.group; }) }, '-',
            { label: 'Convert to physics model', icon: 'toparts', cmd: 'PHYSCONVERT', key: sel.length && !one ? 'Group first' : '', disabled: !one }
        ].concat(one && one.array ? ['-', { label: 'Edit source', icon: 'arrayedit', cmd: 'ARRAYSOURCE' }, { label: 'Replace item', icon: 'arrayreplace', cmd: 'ARRAYREPLACE' }, { label: 'Reset array', icon: 'arrayreset', cmd: 'ARRAYRESET' }] : []));
        m.classList.add('Context'); // Esc closes it and keeps the selection
        m.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        return m;
    };

    UI.promptDialog = function (title, value, okText) {
        return new Promise(function (resolve) {
            var inp = h('input', { type: 'text', value: value || '', spellcheck: 'false' });
            var done = function (v) { back.remove(); resolve(v); };
            var back = h('div', { class: 'Modal_Back' }, [h('div', { class: 'Modal' }, [
                h('h3', { text: title }), inp,
                h('div', { class: 'Modal_Buttons' }, [
                    h('button', { class: 'Button', text: 'Cancel', onclick: function () { done(null); } }),
                    h('button', { class: 'Button Primary', text: okText || 'OK', onclick: function () { done(inp.value.trim() || null); } })
                ])
            ])]);
            inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') done(inp.value.trim() || null); if (e.key === 'Escape') done(null); });
            layer().appendChild(back);
            setTimeout(function () { inp.focus(); inp.select(); }, 30);
        });
    };
    UI.choiceDialog = function (title, text, buttons) {
        return new Promise(function (resolve) {
            var back = h('div', { class: 'Modal_Back' }, [h('div', { class: 'Modal' }, [
                h('h3', { text: title }), text ? h('p', { text: text }) : null,
                h('div', { class: 'Modal_Buttons' }, buttons.map(function (b, i) {
                    return h('button', { class: 'Button' + (b.primary ? ' Primary' : ''), text: b.label, onclick: function () { back.remove(); resolve(b.value); } });
                }))
            ])]);
            layer().appendChild(back);
        });
    };

    var toastTimer = 0;
    A.toast = function (msg, kind) {
        var t = $('#toast');
        t.textContent = msg; t.className = 'Toast Show ' + (kind || '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { t.className = 'Toast'; }, 3200);
    };

    // ================= color picker =================
    var PALETTE = (function () {
        var out = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ffffff', '#808080', '#c0c0c0', '#000000', '#ff8000', '#8000ff'];
        [1, 0.7, 0.45].forEach(function (v) {
            for (var i = 0; i < 12; i++) out.push(hsv2hex(i * 30, v === 1 ? 0.75 : 1, v));
        });
        for (var g = 0; g < 12; g++) { var c = Math.round(g * 255 / 11); out.push(rgb2hex(c, c, c)); }
        return out;
    })();
    function hsv2hex(hh, s, v) {
        var f = function (n) { var k = (n + hh / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
        return rgb2hex(f(5) * 255, f(3) * 255, f(1) * 255);
    }
    function rgb2hex(r, g, b) { return '#' + [r, g, b].map(function (x) { return ('0' + Math.max(0, Math.min(255, Math.round(x))).toString(16)).slice(-2); }).join(''); }
    function hex2hsv(hex) {
        var n = parseInt((hex || '#ffffff').slice(1, 7), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
        var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, hh = 0;
        if (d) { if (mx === r) hh = ((g - b) / d) % 6; else if (mx === g) hh = (b - r) / d + 2; else hh = (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360; }
        return [hh, mx ? d / mx : 0, mx];
    }
    UI.ACI_NAMES = { '#ff0000': 'Red', '#ffff00': 'Yellow', '#00ff00': 'Green', '#00ffff': 'Cyan', '#0000ff': 'Blue', '#ff00ff': 'Magenta', '#ffffff': 'White', '#808080': 'Gray', '#c0c0c0': 'Light gray', '#000000': 'Black' };
    UI.colorName = function (c) { if (!c || c === 'bylayer') return 'ByLayer'; return UI.ACI_NAMES[c.toLowerCase()] || c.toUpperCase(); };
    UI.colorPicker = function (anchor, value, opts, cb) {
        UI.closePopups();
        opts = opts || {};
        var cur = value && value !== 'bylayer' ? value : '#ffffff', hsv = hex2hsv(cur);
        var prev = h('div', { class: 'CP_Preview' }), hex = h('input', { class: 'CP_Hex', type: 'text', value: cur });
        var mkRange = function (lbl, max, val) { return h('input', { type: 'range', min: 0, max: max, step: max === 360 ? 1 : 0.01, value: val }); };
        var rh = mkRange('H', 360, hsv[0]), rs = mkRange('S', 1, hsv[1]), rv = mkRange('V', 1, hsv[2]);
        var set = function (c, fromSliders) {
            cur = c; prev.style.background = c; hex.value = c;
            if (!fromSliders) { var q = hex2hsv(c); rh.value = q[0]; rs.value = q[1]; rv.value = q[2]; }
            grid.querySelectorAll('button').forEach(function (b) { b.classList.toggle('Sel', b.dataset.c === c); });
        };
        var grid = h('div', { class: 'CP_Grid' }, PALETTE.map(function (c) {
            return h('button', { 'data-c': c, style: 'background:' + c, title: UI.colorName(c), onclick: function () { set(c); if (opts.instant !== false) { cb(c); } } });
        }));
        var slide = function () { set(hsv2hex(+rh.value, +rs.value, +rv.value), true); };
        [rh, rs, rv].forEach(function (r) { r.addEventListener('input', slide); r.addEventListener('change', function () { cb(cur); }); });
        hex.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter' && /^#[0-9a-f]{6}$/i.test(hex.value)) { set(hex.value.toLowerCase()); cb(cur); } });
        var top = h('div', { class: 'CP_Top' }, [
            opts.byLayer ? h('button', { class: 'Button', html: '<span class="Swatch ByLayer"></span> ByLayer', onclick: function () { cb('bylayer'); UI.closePopups(); } }) : null,
            h('button', { class: 'Button Primary', text: 'Done', onclick: function () { cb(cur); UI.closePopups(); } })
        ]);
        var el = h('div', { class: 'Color_Picker' }, [grid,
            h('div', { class: 'CP_Row' }, [h('label', { text: 'Hue' }), rh]),
            h('div', { class: 'CP_Row' }, [h('label', { text: 'Sat' }), rs]),
            h('div', { class: 'CP_Row' }, [h('label', { text: 'Bri' }), rv]),
            h('div', { class: 'CP_Row' }, [prev, hex]), top]);
        set(cur);
        place(el, anchor, opts);
    };

    // ================= menu bar =================
    var MENUS = {
        File: [
            { label: 'New drawing', icon: 'newfile', cmd: 'NEW', key: 'Ctrl+N' }, { label: 'Open from tablet...', icon: 'open', cmd: 'OPEN', key: 'Ctrl+O' }, '-',
            { label: 'Save', icon: 'save', cmd: 'SAVE', key: 'Ctrl+S' }, { label: 'Save As...', icon: 'save', cmd: 'SAVEAS', key: 'Ctrl+Shift+S' }, '-',
            { label: 'Export DXF (AutoCAD)', icon: 'export', cmd: 'EXPORTDXF' }, { label: 'Export PNG image', icon: 'export', cmd: 'EXPORTPNG' }, { label: 'PDF and Print...', icon: 'pdf', cmd: 'EXPORTPDF' },
            { label: 'Share drawing...', icon: 'share', cmd: 'SHARE' }, '-', { label: 'Close drawing', icon: 'close', cmd: 'CLOSE', key: 'Ctrl+W' }
        ],
        Edit: [
            { label: 'Undo', icon: 'undo', cmd: 'UNDO', key: 'Ctrl+Z' }, { label: 'Redo', icon: 'redo', cmd: 'REDO', key: 'Ctrl+Y' }, '-',
            { label: 'Cut', icon: 'clipcut', cmd: 'CUTCLIP', key: 'Ctrl+X' }, { label: 'Copy', icon: 'clipcopy', cmd: 'COPYCLIP', key: 'Ctrl+C' }, { label: 'Paste', icon: 'clippaste', cmd: 'PASTECLIP', key: 'Ctrl+V' }, '-',
            { label: 'Select All', icon: 'selall', cmd: 'SELECTALL', key: 'Ctrl+A' }, { label: 'Erase', icon: 'erase', cmd: 'ERASE', key: 'Del' }
        ],
        View: [
            { label: 'Zoom Extents', icon: 'zoomext', cmd: 'ZOOMEXTENTS' }, { label: 'Zoom Window', icon: 'zoomwin', cmd: 'ZOOMWINDOW' },
            { label: 'Zoom In', icon: 'zoomin', cmd: 'ZOOMIN' }, { label: 'Zoom Out', icon: 'zoomout', cmd: 'ZOOMOUT' }, { label: 'Pan', icon: 'pan', cmd: 'PAN' }, '-',
            { label: 'Grid', icon: 'grid', cmd: 'GRID', key: 'F7', check: 'grid' }, { label: 'Snap', icon: 'snap', cmd: 'SNAP', key: 'F9', check: 'snap' }, { label: 'Snap Settings\u2026', icon: 'magnet', cmd: 'DSETTINGS' }, { label: 'Drawing Units\u2026', icon: 'units', cmd: 'UNITS' },
            { label: 'Ortho', icon: 'ortho', cmd: 'ORTHO', key: 'F8', check: 'ortho' }, { label: 'Snap near X and Y', icon: 'axnear', cmd: 'AXISNEAR', key: 'F10', checkFn: function () { return A.axisMode() === 'near'; } }, { label: 'Object Snap', icon: 'osnap', cmd: 'OSNAP', key: 'F3', check: 'osnap' },
            { label: 'Lineweight display', icon: 'lwt', cmd: 'LWDISPLAY', check: 'lwt' },
            { label: 'Smooth zoom & pan', icon: 'pan', fn: function () { A.settings.smoothView = !A.settings.smoothView; A.saveSettings(); A.stopViewMotion(true); A.toast('Smooth zoom & pan ' + (A.settings.smoothView ? 'on' : 'off')); }, check: 'smoothView' }, '-',
            { label: 'Ribbon', icon: 'bottombar', fn: function () { UI.toggle('ribbon'); }, check: 'ribbon' },
            { label: 'Side panel', icon: 'sidebar', fn: function () { UI.toggleSide(); }, checkFn: function () { return !!A.settings.side; } },
            { label: 'Properties', icon: 'rightbar', fn: function () { UI.toggle('right'); }, check: 'right' },
            { label: 'Command line', icon: 'keyboard', fn: function () { UI.toggle('cmdline'); }, check: 'cmdline' },
            { label: 'Full screen', icon: 'fullscreen', key: 'F11', fn: function () { UI.fullScreen(); }, checkFn: function () { return !!UI.full; } }, '-',
            { label: 'Increase UI Scale', icon: 'zoomin', cmd: 'UISCALEUP', key: 'Ctrl+=' }, { label: 'Decrease UI Scale', icon: 'zoomout', cmd: 'UISCALEDOWN', key: 'Ctrl+-' },
            { label: 'Reset UI Scale (auto)', icon: 'zoomext', cmd: 'UISCALERESET', key: 'Ctrl+0' }
        ],
        Draw: [
            ['LINE', 'Line', 'line'], ['PLINE', 'Polyline', 'pline'], ['CIRCLE', 'Circle', 'circle'], ['ARC', 'Arc', 'arc'], ['RECTANG', 'Rectangle', 'rect'],
            ['POLYGON', 'Polygon', 'polygon'], ['ELLIPSE', 'Ellipse', 'ellipse'], ['SPLINE', 'Spline (curve)', 'spline'], ['POINT', 'Point', 'point'], '-',
            ['HATCH', 'Hatch', 'hatch'], ['TEXT', 'Text', 'text'], ['DIMLINEAR', 'Linear dimension', 'dim'], ['DIMALIGNED', 'Aligned dimension', 'dimaligned'], ['DIMRADIUS', 'Radius dimension', 'dimradius'], '-',
            ['HUMAN', 'Human reference…', 'human'], ['IMAGEREF', 'Import image…', 'imageref'], ['IMAGESCALE', 'Image to human scale', 'imagescale']
        ],
        Modify: [
            ['MOVE', 'Move', 'move'], ['COPY', 'Copy', 'copy'], ['ROTATE', 'Rotate', 'rotate'], ['MIRROR', 'Mirror', 'mirror'], ['SCALE', 'Scale', 'scale'], ['STRETCH', 'Stretch', 'stretch'], '-',
            ['TRIM', 'Trim', 'trim'], ['EXTEND', 'Extend', 'extend'], ['OFFSET', 'Offset', 'offset'], ['FILLET', 'Fillet', 'fillet'], ['CHAMFER', 'Chamfer', 'chamfer'], '-',
            ['ARRAYRECT', 'Rectangular Array', 'arrayrect'], ['ARRAYPATH', 'Path Array', 'arraypath'], ['ARRAYPOLAR', 'Polar Array', 'arraypolar'], ['ARRAYEDIT', 'Edit Array', 'arrayedit'], '-',
            ['JOIN', 'Join', 'join'], ['BREAKATPOINT', 'Break at Point', 'break'], ['EXPLODE', 'Explode', 'explode'], ['ERASE', 'Erase', 'erase'], ['MATCHPROP', 'Match Properties', 'matchprop'], '-',
            ['GROUP', 'Group', 'group'], ['UNGROUP', 'Ungroup', 'ungroup'], ['GROUPEDIT', 'Group Edit', 'groupedit'], ['GROUPSEL', 'Group Selection On/Off', 'groupsel']
        ],
        Layers: [
            { label: 'Layer Properties', icon: 'layerprops', cmd: 'LAYER' }, { label: 'New layer', icon: 'plus', fn: function () { UI.newLayer(); } }, '-',
            { label: 'Make Object\'s Layer Current', icon: 'layermatch', cmd: 'LAYMCUR' }, { label: 'Change to Current Layer', icon: 'layers', cmd: 'LAYMCH' },
            { label: 'Layer Off', icon: 'layeroff', cmd: 'LAYOFF' }, { label: 'Turn All Layers On', icon: 'layeron', cmd: 'LAYON' }
        ],
        '3D': [],
        Physics: [
            ['JOINTHINGE', 'Hinge', 'jhinge'], ['JOINTMOTOR', 'Motor', 'jmotor'], ['JOINTSPRING', 'Spring', 'jspring'], ['JOINTSLIDER', 'Slider', 'jslider'],
            ['JOINTROPE', 'Rope', 'jrope'], ['JOINTFIXATE', 'Fixate', 'jfixate'], ['JOINTGLUE', 'Glue', 'jglue'], '-',
            ['PHYSCONVERT', 'Convert to physics model\u2026', 'toparts'], '-',
            ['ELECPARTS', 'Electrical parts\u2026', 'elparts'], ['BATTERIES', 'Batteries\u2026', 'elbat'], ['ELECWIRE', 'Wire', 'elwire'], ['ELECSETS', 'Ready-made electrical models\u2026', 'elsets'], '-',
            ['COMPPARTS', 'Computer parts\u2026', 'cpparts'], ['COMPSETS', 'Ready-made computers\u2026', 'cpsets'], '-',
            ['MAGPARTS', 'Magnetic parts\u2026', 'mgparts'], ['MAGSETS', 'Ready-made magnetic models\u2026', 'mgsets'], ['MAGLINES', 'Magnetic field lines', 'mglines'], '-',
            ['NUCPARTS', 'Nuclear parts\u2026', 'ncparts'], ['NUCSETS', 'Ready-made nuclear models\u2026', 'ncsets'], ['NUCMAP', 'Radiation map', 'ncmap'], '-',
            ['EXOPARTS', 'Exotic matter\u2026', 'exparts'], ['EXOSETS', 'Ready-made exotic models\u2026', 'exsets'], ['EXOMAP', 'Energy map', 'exmap'], '-',
            ['FUELPARTS', 'Fuels\u2026', 'fuparts'], ['FUELVOLUME', 'Volume: pour fuel', 'fuvol'], ['FUELMATCH', 'Match', 'fumatch'], ['FUELSETS', 'Ready-made fires\u2026', 'fusets'], '-',
            ['PLAY', 'Play', 'play'], ['PAUSE', 'Pause', 'pause'], ['STOP', 'Stop', 'stop'], '-',
            ['PHYSDYNAMIC', 'Make Dynamic', 'pdynamic'], ['PHYSSTATIC', 'Make Static', 'pstatic'], ['PHYSNONE', 'No Physics', 'pnone'], '-',
            ['CHEMISTRY', 'Chemistry (molecule builder)…', 'chem'], ['PARTSIM', 'Start particle simulation', 'psim'], ['PARTSTOP', 'Stop particle simulation', 'stop']
        ],
        Help: [
            { label: 'All commands', icon: 'search', fn: function () { UI.setSide('commands'); } },
            { label: 'Touch & keyboard tips', icon: 'keyboard', fn: function () { UI.tips(); } },
            { label: 'Xuan AI usage', icon: 'usage', fn: function () { A.usage.open(); } },
            { label: 'Check for updates', icon: 'history', fn: function () { var U = window.EdgeUpdater; if (!U) return; if (!U.reopen()) { U.check(true).then(function (found) { if (!found) A.toast(U.note() || 'Xuan CAD is up to date'); }); } } },
            { label: 'About Xuan CAD', icon: 'cube', fn: function () { UI.about(); } }
        ]
    };
    UI.menu3 = function () { return []; };
    function menuItems(name) {
        return (name === '3D' ? UI.menu3() : MENUS[name]).map(function (it) {
            if (it === '-') return it;
            if (Array.isArray(it)) return { cmd: it[0], label: it[1], icon: it[2] };
            var o = Object.assign({}, it);
            if (it.check) o.checked = !!A.settings[it.check];
            if (it.checkFn) o.checked = it.checkFn();
            return o;
        });
    }
    function buildMenuBar() {
        var bar = $('#menuBar');
        Object.keys(MENUS).forEach(function (name) {
            var b = h('button', { class: 'Menu_Item', 'data-menu': name, text: name });
            b.addEventListener('click', function () {
                if (b.classList.contains('Open')) { UI.closePopups(); return; }
                UI.menu(b, menuItems(name));
            });
            b.addEventListener('pointerenter', function () { if ($('.Menu_Item.Open') && !b.classList.contains('Open')) UI.menu(b, menuItems(name)); });
            bar.appendChild(b);
        });
    }

    // ================= ribbon =================
    var RIBBON = [
        { tab: '2D', panels: [
            { title: 'Draw', items: [
                { large: 'LINE', label: 'Line', icon: 'line' },
                { large: 'PLINE', label: 'Polyline', icon: 'pline' },
                { split: 'CIRCLE', label: 'Circle', icon: 'circle', menu: [['CIRCLE', 'Center, Radius', 'circle'], ['CIRCLECD', 'Center, Diameter', 'circled'], ['CIRCLE2P', '2-Point', 'circle2p'], ['CIRCLE3P', '3-Point', 'circle3p']] },
                { split: 'ARC', label: 'Arc', icon: 'arc', menu: [['ARC', '3-Point', 'arc'], ['ARCSCE', 'Start, Center, End', 'arcsce'], ['ARCCSE', 'Center, Start, End', 'arcsce']] },
                { col: [['RECTANG', 'Rectangle', 'rect'], ['POLYGON', 'Polygon', 'polygon'], ['ELLIPSE', 'Ellipse', 'ellipse']] },
                { col: [['SPLINE', 'Spline', 'spline'], ['HATCH', 'Hatch', 'hatch'], ['POINT', 'Point', 'point']] }
            ] },
            { title: 'Modify', items: [
                { col: [['MOVE', 'Move', 'move'], ['COPY', 'Copy', 'copy'], ['STRETCH', 'Stretch', 'stretch']] },
                { col: [['ROTATE', 'Rotate', 'rotate'], ['MIRROR', 'Mirror', 'mirror'], ['SCALE', 'Scale', 'scale']] },
                { col: [['TRIM', 'Trim', 'trim'], ['FILLET', 'Fillet', 'fillet'], ['ARRAYRECT', 'Array', 'arrayrect', [['ARRAYRECT', 'Rectangular Array', 'arrayrect'], ['ARRAYPATH', 'Path Array', 'arraypath'], ['ARRAYPOLAR', 'Polar Array', 'arraypolar'], ['ARRAYEDIT', 'Edit Array', 'arrayedit']]]] },
                { col: [['ERASE', 'Erase', 'erase'], ['EXPLODE', 'Explode', 'explode'], ['OFFSET', 'Offset', 'offset']], iconOnly: true },
                { col: [['EXTEND', 'Extend', 'extend'], ['CHAMFER', 'Chamfer', 'chamfer'], ['ARRAYPOLAR', 'Polar Array', 'arraypolar']], iconOnly: true },
                { col: [['JOIN', 'Join', 'join'], ['BREAKATPOINT', 'Break at Point', 'break'], ['MATCHPROP', 'Match Properties', 'matchprop']], iconOnly: true }
            ] },
            { title: 'People', items: [
                { custom: humanButton }
            ] },
            { title: 'Annotation', items: [
                { large: 'TEXT', label: 'Text', icon: 'text' },
                { split: 'DIMLINEAR', label: 'Dimension', icon: 'dim', menu: [['DIMLINEAR', 'Linear', 'dim'], ['DIMALIGNED', 'Aligned', 'dimaligned'], ['DIMRADIUS', 'Radius', 'dimradius'], ['DIMDIAMETER', 'Diameter', 'dimradius']] }
            ] },
            { title: 'Layers', items: [
                { large: 'LAYER', label: 'Layer Properties', icon: 'layerprops' },
                { custom: function () { return h('div', { class: 'R_Col' }, [layerCombo(), h('div', { style: 'display:flex;gap:1px' }, [['LAYMCUR', 'Make Object\'s Layer Current', 'layermatch'], ['LAYMCH', 'Change to Current Layer', 'layers'], ['LAYOFF', 'Layer Off', 'layeroff'], ['LAYON', 'Turn All Layers On', 'layeron']].map(function (x) { return smallBtn(x, true); }))]); } }
            ] },
            { title: 'Properties', items: [
                { large: 'MATCHPROP', label: 'Match Properties', icon: 'matchprop' },
                { custom: function () { return h('div', { class: 'R_Col' }, [colorCombo(), lwCombo(), ltCombo()]); } }
            ] },
            { title: 'Groups', items: [
                { large: 'GROUP', label: 'Group', icon: 'group' },
                { col: [['UNGROUP', 'Ungroup', 'ungroup'], ['GROUPEDIT', 'Group Edit', 'groupedit'], ['GROUPSEL', 'Group Selection On/Off', 'groupsel']] }
            ] },
            { title: 'Utilities', items: [
                { split: 'DIST', label: 'Measure', icon: 'dist', menu: [['DIST', 'Distance', 'dist'], ['AREA', 'Area', 'area'], ['ID', 'ID Point', 'id']] },
                { col: [['SELECTALL', 'Select All', 'selall'], ['UNDO', 'Undo', 'undo'], ['REDO', 'Redo', 'redo']] }
            ] },
            { title: 'Clipboard', items: [
                { large: 'PASTECLIP', label: 'Paste', icon: 'clippaste' },
                { col: [['CUTCLIP', 'Cut', 'clipcut'], ['COPYCLIP', 'Copy', 'clipcopy']] }
            ] },
            { title: 'Image Reference', items: [
                { large: 'IMAGEREF', label: 'Import Image', icon: 'imageref' }, { large: 'IMAGESCALE', label: 'Human Scale', icon: 'imagescale' }
            ] }
        ] },
        { tab: 'Annotate', panels: [
            { title: 'Text', items: [
                { large: 'TEXT', label: 'Single Line', icon: 'text' },
                { custom: function () { return h('div', { class: 'R_Col' }, [numField('Height', 'textH'), numField('Precision', 'precision', 0, 8, 1)]); } }
            ] },
            { title: 'Dimensions', items: [
                { large: 'DIMLINEAR', label: 'Linear', icon: 'dim' }, { large: 'DIMALIGNED', label: 'Aligned', icon: 'dimaligned' },
                { large: 'DIMRADIUS', label: 'Radius', icon: 'dimradius' }, { large: 'DIMDIAMETER', label: 'Diameter', icon: 'dimradius' },
                { custom: function () { return h('div', { class: 'R_Col' }, [numField('Text size', 'dimH')]); } }
            ] },
            { title: 'Hatch', items: [
                { large: 'HATCH', label: 'Hatch', icon: 'hatch' },
                { custom: function () { return h('div', { class: 'R_Col' }, [selField('Pattern', 'hatchPattern', ['ANSI31', 'SOLID', 'GRID', 'CROSS', 'DOTS', 'BRICK']), numField('Scale', 'hatchScale')]); } }
            ] }
        ] },
        { tab: 'View', panels: [
            { title: 'Navigate', items: [
                { large: 'ZOOMEXTENTS', label: 'Extents', icon: 'zoomext' }, { large: 'ZOOMWINDOW', label: 'Window', icon: 'zoomwin' },
                { col: [['ZOOMIN', 'Zoom In', 'zoomin'], ['ZOOMOUT', 'Zoom Out', 'zoomout'], ['PAN', 'Pan', 'pan']] }
            ] },
            { title: 'Drawing Aids', items: [
                { toggle: 'grid', cmd: 'GRID', label: 'Grid', icon: 'grid' }, { toggle: 'snap', cmd: 'SNAP', label: 'Snap', icon: 'snap' }, { large: 'DSETTINGS', label: 'Snap Settings', icon: 'magnet' }, { large: 'UNITS', label: 'Drawing Units', icon: 'units' },
                { toggle: 'ortho', cmd: 'ORTHO', label: 'Ortho', icon: 'ortho' }, { toggle: 'osnap', cmd: 'OSNAP', label: 'Object Snap', icon: 'osnap' },
                { toggle: 'lwt', cmd: 'LWDISPLAY', label: 'Lineweight', icon: 'lwt' },
                { custom: function () { return h('div', { class: 'R_Col' }, [numField('Grid', 'gridSpacing'), numField('Snap', 'snapSpacing'), numField('LT scale', 'ltscale')]); } }
            ] },
            { title: 'Interface', items: [
                { col: [['@side', 'Side Panel', 'sidebar'], ['@right', 'Properties', 'rightbar'], ['@cmdline', 'Command Line', 'keyboard']] },
                { large: 'SETTINGS', label: 'Styles & Settings', icon: 'settings' }
            ] }
        ] },
        { tab: 'Physics', panels: [
            { title: 'Transform', items: [
                { large: 'MOVE', label: 'Transform', icon: 'move' }, { large: 'ROTATE', label: 'Rotate', icon: 'rotate' }, { large: 'PHLAYERS', label: '2D Layers', icon: 'phlayers' }, { large: 'DRAG', label: 'Drag', icon: 'phdrag' } // Transform and Rotate are the same tools as Move and Rotate on the Home tab
            ] },
            { title: 'Joints', items: [
                { large: 'JOINTHINGE', label: 'Hinge', icon: 'jhinge' }, { large: 'JOINTMOTOR', label: 'Motor', icon: 'jmotor' },
                { large: 'JOINTSPRING', label: 'Spring', icon: 'jspring' }, { large: 'JOINTSLIDER', label: 'Slider', icon: 'jslider' },
                { large: 'JOINTROPE', label: 'Rope', icon: 'jrope' }, { large: 'JOINTFIXATE', label: 'Fixate', icon: 'jfixate' },
                { large: 'JOINTGLUE', label: 'Glue', icon: 'jglue' }
            ] },
            { title: 'Electricity', items: [
                { custom: function () { return A.elec.button('elecparts', 'Electrical parts', 'elparts', function () { A.run('ELECPARTS'); }); } },
                { custom: function () { return A.elec.wireButton(); } },
                { custom: function () { return A.elec.button('elecsets', 'Ready-made', 'elsets', function () { A.run('ELECSETS'); }); } },
                { custom: function () { return A.elec.button('batteries', 'Batteries', 'elbat', function () { A.run('BATTERIES'); }); } },
                { col: [['ELECREAD', 'Readings', 'elread'], ['ELECHEAT', 'Heat view', 'elheat']] }
            ] },
            { title: 'Computing', items: [
                { custom: function () { return A.elec.button('compparts', 'Computer parts', 'cpparts', function () { A.run('COMPPARTS'); }); } },
                { custom: function () { return A.elec.button('compsets', 'Ready-made', 'cpsets', function () { A.run('COMPSETS'); }); } },
                { col: [['COMPJOB', 'Workload', 'cpjob'], ['COMPFLOW', 'Data flow', 'cpflow']] }
            ] },
            { title: 'Magnetism', items: [
                { custom: function () { return A.elec.button('magparts', 'Magnetic parts', 'mgparts', function () { A.run('MAGPARTS'); }); } },
                { custom: function () { return A.elec.button('magsets', 'Ready-made', 'mgsets', function () { A.run('MAGSETS'); }); } },
                { col: [['MAGLINES', 'Field lines', 'mglines'], ['MAGMAP', 'Field map', 'mgmap'], ['MAGFORCE', 'Force arrows', 'mgforce']] }
            ] },
            { title: 'Nuclear', items: [
                { custom: function () { return A.elec.button('nucparts', 'Nuclear parts', 'ncparts', function () { A.run('NUCPARTS'); }); } },
                { custom: function () { return A.elec.button('nucsets', 'Ready-made', 'ncsets', function () { A.run('NUCSETS'); }); } },
                { col: [['NUCRAYS', 'Radiation paths', 'ncrays'], ['NUCMAP', 'Radiation map', 'ncmap'], ['NUCCLOCK', 'Clock speed', 'ncclock']] }
            ] },
            { title: 'Exotic, Hypermatter & Antimatter', items: [
                { custom: function () { return A.elec.button('exoparts', 'Exotic matter', 'exparts', function () { A.run('EXOPARTS'); }); } },
                { custom: function () { return A.elec.button('exosets', 'Ready-made', 'exsets', function () { A.run('EXOSETS'); }); } },
                { col: [['EXOPATHS', 'Particle paths', 'expaths'], ['EXOMAP', 'Energy map', 'exmap'], ['EXOCLOCK', 'Slow motion', 'exclock']] }
            ] },
            { title: 'Fuels', items: [
                { custom: function () { return A.elec.button('fuelparts', 'Fuels', 'fuparts', function () { A.run('FUELPARTS'); }); } },
                { large: 'FUELVOLUME', label: 'Volume', icon: 'fuvol' },
                { large: 'FUELMATCH', label: 'Match', icon: 'fumatch' },
                { custom: function () { return A.elec.button('fuelsets', 'Ready-made', 'fusets', function () { A.run('FUELSETS'); }); } },
                { col: [['FUELHEAT', 'Heat map', 'fuheat'], ['FUELREAD', 'Fuel labels', 'elread'], ['FUELCLOCK', 'Burn speed', 'ncclock']] }
            ] },
            { title: 'Simulation', items: [
                { large: 'PLAY', label: 'Play', icon: 'play' }, { large: 'PAUSE', label: 'Pause', icon: 'pause' }, { large: 'STOP', label: 'Stop', icon: 'stop' }
            ] },
            { title: 'Bodies', items: [
                { col: [['PHYSDYNAMIC', 'Dynamic', 'pdynamic'], ['PHYSSTATIC', 'Static', 'pstatic'], ['PHYSNONE', 'No Physics', 'pnone']] }
            ] },
            { title: 'Particles', items: [
                { large: 'CHEMISTRY', label: 'Chemistry', icon: 'chem' },
                { large: 'PARTSIM', label: 'Start particle simulation', icon: 'psim' },
                { col: [['PARTSTOP', 'Stop particles', 'stop'], ['PLACEPARTICLE', 'Place particle', 'point']] }
            ] }
        ] },
        { tab: 'Output', panels: [
            { title: 'Drawing', items: [
                { large: 'NEW', label: 'New', icon: 'newfile' }, { large: 'OPEN', label: 'Open', icon: 'open' },
                { large: 'SAVE', label: 'Save', icon: 'save' }, { large: 'SAVEAS', label: 'Save As', icon: 'save' }
            ] },
            { title: 'Export', items: [
                { large: 'EXPORTDXF', label: 'DXF for AutoCAD', icon: 'export' }, { large: 'EXPORTPNG', label: 'PNG Image', icon: 'export' },
                { large: 'SHARE', label: 'Share', icon: 'share' }
            ] },
            { title: 'Print', items: [{ large: 'EXPORTPDF', label: 'PDF and Print', icon: 'pdf' }] }
        ] }
    ];
    // ---------- human references: a button that opens the figures, all drawn at the same scale ----------
    function humanButton() {
        var b = h('button', { class: 'R_Large', 'data-menu': 'human', title: 'Human Reference  (HUMAN)' }, [icon('human'), h('span', { text: 'Human Reference' })]);
        b.addEventListener('click', function () { if (b.classList.contains('Open')) UI.closePopups(); else A.run('HUMAN'); });
        return b;
    }
    UI.humanPicker = function () {
        var b = $('.R_Large[data-menu=human]'), seen = b && b.offsetParent, x = innerWidth / 2;
        UI.closePopups();
        if (seen) b.classList.add('Open');
        place(h('div', { class: 'Menu Human_Menu' }, [h('h3', { text: 'Human reference' }), h('div', { class: 'Human_Grid' }, A.human.FIGURES.map(function (f) {
            var xs = f.pts.filter(function (v, i) { return i % 2 === 0; }), x1 = Math.min.apply(null, xs), w = Math.max.apply(null, xs) - x1;
            var pts = f.pts.map(function (v, i) { return i % 2 ? 1750 - v : v; }).join(' ');
            var pic = h('span', { class: 'Human_Pic', html: '<svg viewBox="' + x1 + ' 0 ' + w + ' 1750" style="width:' + w * 96 / 1750 + 'px" aria-hidden="true"><polygon points="' + pts + '"/></svg>' });
            return h('button', { class: 'Human_Card', onclick: function () { UI.closePopups(); A.run('HUMANPLACE', f.key); } }, [pic, h('span', { text: f.name })]);
        })), h('p', { text: 'Pick a person, then tap where they stand.' })]), seen ? b : { left: x - 160, right: x + 160, top: 120, bottom: 120, getBoundingClientRect: null });
    };
    A.define('HUMAN', ['PERSON', 'PEOPLE'], function () { if (A.tab !== 'doc') { A.tab = 'doc'; A.emit('doc'); } UI.humanPicker(); }, { instant: true, label: 'Human Reference' });

    var ribbonTab = '2D', ribbonShown = '2D';
    UI.addRibbonTab = function (t, at) { if (at == null) RIBBON.push(t); else RIBBON.splice(at, 0, t); };
    UI.ribbonTab = function () { return ribbonTab; };
    UI.buildRibbon = function (name) { if (name) ribbonTab = name; buildRibbon(); };
    UI.showRibbonTab = function (name) { // opens a tab, and the ribbon if it is hidden
        ribbonTab = name;
        if (UI.full === 'hide') UI.full = 'ribbon'; else if (!UI.full && !A.settings.ribbon) { A.settings.ribbon = true; A.saveSettings(); }
        if (A.tab === 'settings') { A.tab = 'doc'; showCenter(); }
        layout(); buildRibbon();
        var on = $('.Ribbon_Tab.Active'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    function smallBtn(x, iconOnly) {
        var cmd = x[0], b = h('button', { class: 'R_Small' + (iconOnly ? ' Icon_Only' : ''), title: x[1] + (A.commands[cmd] ? '  (' + cmd + ')' : '') }, [icon(x[2]), iconOnly ? null : h('span', { text: x[1] })]);
        if (x[3]) { b.dataset.menu = cmd; b.appendChild(icon('chevdown')); b.classList.add('R_Drop'); }
        b.addEventListener('click', function () {
            if (x[3]) { if (b.classList.contains('Open')) UI.closePopups(); else UI.menu(b, x[3].map(function (m) { return { cmd: m[0], label: m[1], icon: m[2] }; })); return; }
            if (cmd[0] === '@') { var k = cmd.slice(1); if (k === 'side') UI.toggleSide(); else UI.toggle(k); return; }
            A.run(cmd);
        });
        b.dataset.cmd = cmd;
        return b;
    }
    var LENGTHS = { textH: 1, dimH: 1, gridSpacing: 1, snapSpacing: 1 }; // settings that are lengths
    function lenInput(key) {
        var show = function () { return E.len(A.settings[key], 4).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''); }, inp = h('input', { type: 'text', value: show(), inputmode: A.units.imperial() ? 'text' : 'decimal' });
        inp.dataset.length = key;
        inp.addEventListener('lengths', function () { inp.value = show(); }); // changed somewhere else
        inp.addEventListener('change', function () { var v = A.units.parse(inp.value); if (v > 0) { A.settings[key] = v; A.saveSettings(); A.redraw(); } inp.value = show(); });
        inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); });
        return inp;
    }
    function numField(label, key, min, max, step) {
        if (LENGTHS[key]) return h('label', { class: 'R_Field' }, [h('span', { text: label }), lenInput(key)]);
        var inp = h('input', { type: 'number', value: A.settings[key], step: step || 'any', min: min != null ? min : 0, max: max != null ? max : null, inputmode: 'decimal' });
        inp.addEventListener('change', function () { var v = parseFloat(inp.value); if (isFinite(v) && v > (key === 'precision' ? -1 : 0)) { A.settings[key] = key === 'precision' ? Math.round(v) : v; A.saveSettings(); A.redraw(); } else inp.value = A.settings[key]; });
        inp.addEventListener('keydown', function (e) { e.stopPropagation(); });
        return h('label', { class: 'R_Field' }, [h('span', { text: label }), inp]);
    }
    function selField(label, key, opts) {
        var s = h('select', {}, opts.map(function (o) { return h('option', { value: o, text: o, selected: A.settings[key] === o }); }));
        s.addEventListener('change', function () { A.settings[key] = s.value; A.saveSettings(); });
        return h('label', { class: 'R_Field' }, [h('span', { text: label }), s]);
    }
    function applyToSelectionOrCurrent(key, value) {
        var sel = A.cmd ? [] : A.selected();
        if (sel.length) { A.snapshot(); sel.forEach(function (e) { e[key] = value; }); A.changed(); A.emit('sel'); }
        else { A.doc.cur[key] = value; A.emit('layers'); }
    }
    function layerCombo() {
        var b = h('button', { class: 'R_Combo', 'data-combo': 'layer', title: 'Current layer (with objects selected: move them to a layer)' });
        b.addEventListener('click', function () { UI.layerMenu(b); });
        return b;
    }
    UI.layerMenu = function (anchor) {
        UI.closePopups(); anchor.classList.add('Open');
        var m = h('div', { class: 'Menu', style: 'min-width:260px' });
        A.doc.layers.forEach(function (L) {
            var on = h('button', { class: 'Icon_Button Small', title: L.on === false ? 'Turn on' : 'Turn off' }, [icon(L.on === false ? 'eyeoff' : 'eye')]);
            on.addEventListener('click', function (e) { e.stopPropagation(); if (L.name === A.doc.cur.layer && L.on !== false) { A.toast('The current layer cannot be turned off', 'warn'); return; } A.snapshot(); L.on = L.on === false; A.changed(); A.emit('layers'); UI.layerMenu(anchor); });
            var lk = h('button', { class: 'Icon_Button Small', title: L.locked ? 'Unlock' : 'Lock' }, [icon(L.locked ? 'lock' : 'unlock')]);
            lk.addEventListener('click', function (e) { e.stopPropagation(); A.snapshot(); L.locked = !L.locked; A.changed(); A.emit('layers'); UI.layerMenu(anchor); });
            var row = h('div', { class: 'Menu_Row' + (L.name === A.doc.cur.layer ? ' Checked' : ''), style: 'cursor:pointer' }, [on, lk, h('span', { class: 'Swatch', style: 'background:' + L.color }), h('span', { text: L.name, style: 'flex:1' })]);
            row.addEventListener('click', function () { UI.closePopups(); applyToSelectionOrCurrent('layer', L.name); A.log(A.selected().length ? 'Moved to layer ' + L.name : 'Current layer: ' + L.name); });
            m.appendChild(row);
        });
        m.appendChild(h('div', { class: 'Menu_Sep' }));
        var add = h('button', { class: 'Menu_Row' }, [icon('plus'), h('span', { text: 'New layer...' })]);
        add.addEventListener('click', function () { UI.closePopups(); UI.newLayer(); });
        m.appendChild(add);
        place(m, anchor);
    };
    function colorCombo() {
        var b = h('button', { class: 'R_Combo', 'data-combo': 'color', title: 'Color (with objects selected: change their color)' });
        b.addEventListener('click', function () {
            var sel = A.selected(), v = sel.length ? sel[0].color : A.doc.cur.color;
            b.classList.add('Open');
            UI.colorPicker(b, v, { byLayer: true, instant: false }, function (c) { applyToSelectionOrCurrent('color', c); });
        });
        return b;
    }
    function lwLabel(v) { return v === 'bylayer' ? 'ByLayer' : v === 'default' ? 'Default' : (+v).toFixed(2) + ' mm'; }
    function lwCombo() {
        var b = h('button', { class: 'R_Combo', 'data-combo': 'lw', title: 'Lineweight' });
        b.addEventListener('click', function () {
            UI.menu(b, ['bylayer'].concat(A.LINEWEIGHTS).map(function (v) {
                return { label: lwLabel(v), checked: (A.selected()[0] || A.doc.cur).lw == v, fn: function () { applyToSelectionOrCurrent('lw', v); } };
            }));
        });
        return b;
    }
    function ltCombo() {
        var b = h('button', { class: 'R_Combo', 'data-combo': 'lt', title: 'Linetype' });
        b.addEventListener('click', function () {
            UI.menu(b, ['bylayer'].concat(Object.keys(A.LINETYPES)).map(function (v) {
                return { label: v === 'bylayer' ? 'ByLayer' : v, checked: (A.selected()[0] || A.doc.cur).lt === v, fn: function () { applyToSelectionOrCurrent('lt', v); } };
            }));
        });
        return b;
    }
    function refreshCombos() {
        var d = A.doc, sel = A.cmd ? [] : A.selected(), src = sel.length ? sel[0] : d.cur;
        var same = function (k) { return sel.every(function (e) { return e[k] === src[k]; }); };
        $$('[data-combo=layer]').forEach(function (b) {
            var name = sel.length ? (same('layer') ? src.layer : '*varies*') : d.cur.layer, L = A.layer(name);
            b.innerHTML = '';
            b.append(icon(L.on === false ? 'eyeoff' : 'eye'), icon(L.locked ? 'lock' : 'unlock'), h('span', { class: 'Swatch', style: 'background:' + L.color }), h('span', { class: 'Combo_Text', text: name }), icon('chevdown'));
        });
        $$('[data-combo=color]').forEach(function (b) {
            var c = same('color') ? src.color : null;
            b.innerHTML = '';
            b.append(h('span', { class: 'Swatch' + (c === 'bylayer' ? ' ByLayer' : ''), style: c && c !== 'bylayer' ? 'background:' + c : '' }), h('span', { class: 'Combo_Text', text: c ? UI.colorName(c) : '*varies*' }), icon('chevdown'));
        });
        $$('[data-combo=lw]').forEach(function (b) { b.innerHTML = ''; b.append(icon('lwt'), h('span', { class: 'Combo_Text', text: same('lw') ? lwLabel(src.lw) : '*varies*' }), icon('chevdown')); });
        $$('[data-combo=lt]').forEach(function (b) { b.innerHTML = ''; b.append(h('span', { style: 'width:18px;border-top:2px dashed var(--icon);display:inline-block' }), h('span', { class: 'Combo_Text', text: same('lt') ? (src.lt === 'bylayer' ? 'ByLayer' : src.lt) : '*varies*' }), icon('chevdown')); });
        $$('.R_Large[data-toggle]').forEach(function (b) { b.classList.toggle('On', !!A.settings[b.dataset.toggle]); });
        $$('.R_Small[data-cmd=PAN]').forEach(function (b) { b.classList.toggle('On', A.panMode); });
        if (A.phLayers) A.phLayers.lit();
        $$('[data-cmd=GROUPSEL]').forEach(function (b) { b.classList.toggle('On', !!A.settings.groupSel); });
    }
    function buildRibbon() {
        var tabs = $('#ribbonTabs'), panels = $('#ribbonPanels');
        tabs.innerHTML = '';
        if (!RIBBON.some(function (t) { return t.tab === ribbonTab && (!t.when || t.when()); })) ribbonTab = A.three && A.three.on ? '3D' : '2D';
        RIBBON.forEach(function (t) {
            if (t.when && !t.when()) return; // a tab that only shows for what is selected
            var b = h('button', { class: 'Ribbon_Tab' + (t.when ? ' Context_Tab' : '') + (t.tab === ribbonTab ? ' Active' : ''), text: t.tab });
            b.addEventListener('click', function () {
                if (UI.full) { ribbonTab = t.tab; buildRibbon(); panels.scrollLeft = 0; return; }
                if (ribbonTab === t.tab && A.settings.ribbon) { UI.toggle('ribbon'); return; }
                ribbonTab = t.tab;
                if (!A.settings.ribbon) UI.toggle('ribbon');
                buildRibbon();
            });
            tabs.appendChild(b);
        });
        panels.innerHTML = '';
        var tab = RIBBON.filter(function (t) { return t.tab === ribbonTab; })[0];
        (typeof tab.panels === 'function' ? tab.panels() : tab.panels).forEach(function (p) {
            var body = h('div', { class: 'R_Panel_Body' });
            p.items.forEach(function (it) {
                if (it.large) {
                    var lb = h('button', { class: 'R_Large', 'data-cmd': it.large, title: it.label + '  (' + it.large + ')' }, [icon(it.icon), h('span', { text: it.label })]);
                    lb.addEventListener('click', function () { A.run(it.large); });
                    body.appendChild(lb);
                } else if (it.toggle) {
                    var tb = h('button', { class: 'R_Large', 'data-toggle': it.toggle, title: it.label }, [icon(it.icon), h('span', { text: it.label })]);
                    tb.addEventListener('click', function () { A.run(it.cmd); });
                    body.appendChild(tb);
                } else if (it.split) {
                    var main = h('button', { class: 'R_Large', 'data-cmd': it.split, title: it.label }, [icon(it.icon), h('span', { text: it.label })]);
                    var arrow = h('button', { class: 'R_Split_Arrow', title: it.label + ' options' }, [icon('chevdown')]);
                    main.addEventListener('click', function () { A.run(it.split); });
                    arrow.addEventListener('click', function () { UI.menu(arrow, it.menu.map(function (x) { return { cmd: x[0], label: x[1], icon: x[2] }; })); });
                    body.appendChild(h('div', { class: 'R_Split' }, [main, arrow]));
                } else if (it.col) {
                    body.appendChild(h('div', { class: 'R_Col' }, it.col.map(function (x) { return smallBtn(x, it.iconOnly); })));
                } else if (it.custom) body.appendChild(it.custom());
            });
            panels.appendChild(h('div', { class: 'R_Panel' }, [body, h('div', { class: 'R_Panel_Title' }, [h('span', { text: p.title })])]));
        });
        refreshCombos();
        A.emit('sim');
        if (ribbonShown !== ribbonTab) { ribbonShown = ribbonTab; A.emit('ribbon', ribbonTab); }
    }

    // ================= tabs =================
    function buildTabs() {
        var t = $('#tabs');
        t.innerHTML = '';
        A.docs.forEach(function (d) {
            var close = h('span', { class: 'Tab_Close', title: 'Close' }, [icon('close')]);
            var tab = h('div', { class: 'Editor_Tab' + (d === A.doc && A.tab === 'doc' ? ' Active' : '') + (d.dirty ? ' Dirty' : ''), title: d.name }, [icon('cube'), h('span', { class: 'Tab_Name', text: d.name }), close]);
            tab.querySelector('.ic').style.cssText = 'width:13px;height:13px;fill:var(--icon-accent)';
            tab.addEventListener('click', function (e) { if (e.target.closest('.Tab_Close')) return; A.setDoc(d); showCenter(); });
            close.addEventListener('click', function () { UI.closeDoc(d); });
            t.appendChild(tab);
        });
        if (UI.settingsOpen) {
            var sc = h('span', { class: 'Tab_Close', title: 'Close' }, [icon('close')]);
            var st = h('div', { class: 'Editor_Tab' + (A.tab === 'settings' ? ' Active' : '') }, [icon('settings'), h('span', { class: 'Tab_Name', text: 'Settings' }), sc]);
            st.addEventListener('click', function (e) { if (e.target.closest('.Tab_Close')) return; A.tab = 'settings'; showCenter(); });
            sc.addEventListener('click', function () { UI.settingsOpen = false; A.tab = 'doc'; showCenter(); });
            t.appendChild(st);
        }
        var add = h('button', { class: 'Tab_Add', title: 'New drawing' }, [icon('plus')]);
        add.addEventListener('click', function () { A.run('NEW'); });
        t.appendChild(add);
    }
    UI.closeDoc = async function (d) {
        if (d.dirty && d.ents.length) {
            var r = await UI.choiceDialog('Save changes to ' + d.name + '?', 'Your changes will be lost if you don\'t save them.', [
                { label: 'Cancel', value: 'cancel' }, { label: 'Don\'t save', value: 'discard' }, { label: 'Save', value: 'save', primary: true }]);
            if (r === 'cancel') return;
            if (r === 'save') { A.setDoc(d); if (!(await A.files.save(false))) return; }
        }
        A.closeDoc(d);
    };
    function showCenter() {
        var s = A.tab === 'settings';
        $('#settingsPage').hidden = !s;
        $('#viewport').hidden = s;
        if (s && UI.full) UI.leaveFull();
        if (s && snapOpen) UI.snapSettings(false);
        if (s && unitsOpen) UI.drawingUnits(false);
        $('#ribbon').hidden = noRibbon();
        if (s) buildSettings();
        buildTabs();
        if (!s) setTimeout(A.resize, 0);
    }
    UI.showCenter = showCenter;

    // ================= side panels =================
    UI.setSide = function (name) {
        if (UI.full) { UI.sideWindow(name); return; } // full screen: the panel opens as a window
        A.settings.side = name; A.saveSettings();
        layout();
        renderSide();
    };
    UI.toggleSide = function () { UI.setSide((UI.full ? sideOpen : A.settings.side) ? null : (UI.lastSide || 'explorer')); };
    function renderSide() {
        var name = A.settings.side, body = $('#sideBody'), act = $('#sideActions');
        $$('.Activity_Button[data-side]').forEach(function (b) { b.classList.toggle('On', b.dataset.side === name && (!UI.full || sideOpen)); });
        if (!name) return;
        UI.lastSide = name;
        body.innerHTML = ''; act.innerHTML = '';
        var actBtn = function (ic, title, fn) { var b = h('button', { class: 'Icon_Button Small', title: title }, [icon(ic)]); b.addEventListener('click', fn); act.appendChild(b); };
        if (name === 'particles') { $('#sideTitle').textContent = 'PARTICLES'; if (A.particleSim) A.particleSim.renderSide(body, actBtn); hydrateIcons(body); return; }
        if (name === 'cost') { $('#sideTitle').textContent = 'ESTIMATED COST'; if (A.cost) A.cost.renderSide(body); return; }
        if (name === 'explorer') {
            $('#sideTitle').textContent = 'EXPLORER';
            actBtn('newfile', 'New drawing', function () { A.run('NEW'); });
            actBtn('open', 'Open from tablet', function () { A.run('OPEN'); });
            actBtn('save', 'Save', function () { A.run('SAVE'); });
            body.appendChild(h('div', { class: 'Section_Title' }, [icon('chevdown'), h('span', { text: 'Open drawings' })]));
            A.docs.forEach(function (d) {
                var row = h('div', { class: 'Tree_Row' + (d === A.doc ? ' Active' : '') }, [icon('cube'), h('span', { class: 'Name', text: d.name + (d.dirty ? ' \u25cf' : '') }), h('span', { class: 'Meta', text: d.ents.length + ' obj' })]);
                row.querySelector('.ic').style.cssText = 'width:14px;height:14px;fill:var(--icon-accent)';
                row.addEventListener('click', function () { A.setDoc(d); showCenter(); });
                body.appendChild(row);
            });
            body.appendChild(h('div', { class: 'Section_Title' }, [icon('chevdown'), h('span', { text: 'Saved drawings' })]));
            var list = h('div', {}, [h('div', { class: 'Empty_Note', text: 'Loading...' })]);
            body.appendChild(list);
            body.appendChild(h('div', { class: 'Empty_Note', text: 'Saved to ' + A.files.where() + '. Use Open to bring in .ecad or .dxf files from Drive, Downloads or the Files app.' }));
            A.files.list().then(function (files) {
                list.innerHTML = '';
                if (!files.length) { list.appendChild(h('div', { class: 'Empty_Note', text: 'No saved drawings yet. Press Save (Ctrl+S) to keep one here.' })); return; }
                files.forEach(function (f) {
                    var del = h('button', { class: 'Icon_Button Small', title: 'Delete' }, [icon('trash')]);
                    var row = h('div', { class: 'Tree_Row' }, [icon('files'), h('span', { class: 'Name', text: f.name }), h('span', { class: 'Meta', text: f.mtime ? new Date(f.mtime).toLocaleDateString() : '' }), h('span', { class: 'Row_Actions' }, [del])]);
                    row.addEventListener('click', function (e) { if (e.target.closest('.Row_Actions')) return; A.files.openSaved(f.name).then(showCenter); });
                    del.addEventListener('click', async function () {
                        var ok = await UI.choiceDialog('Delete ' + f.name + '?', 'This removes the saved file. It cannot be undone.', [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }]);
                        if (ok) { await A.files.remove(f.name); renderSide(); }
                    });
                    list.appendChild(row);
                });
            });
        } else if (name === 'layers') {
            $('#sideTitle').textContent = 'LAYER PROPERTIES';
            actBtn('plus', 'New layer', function () { UI.newLayer(); });
            actBtn('layeron', 'Turn all layers on', function () { A.run('LAYON'); });
            renderLayers(body);
        } else if (name === 'commands') {
            $('#sideTitle').textContent = 'COMMANDS';
            var groups = { Draw: MENUS.Draw, Modify: MENUS.Modify };
            Object.keys(groups).forEach(function (g) {
                body.appendChild(h('div', { class: 'Section_Title', text: g }));
                groups[g].forEach(function (it) {
                    if (it === '-') return;
                    var al = Object.keys(A.aliases).filter(function (k) { return A.aliases[k] === it[0] && k !== it[0]; }).slice(0, 2).join(', ');
                    var row = h('div', { class: 'Tree_Row' }, [icon(it[2]), h('span', { class: 'Name', text: it[1] }), h('span', { class: 'Meta', text: it[0] + (al ? ' \u00b7 ' + al : '') })]);
                    row.addEventListener('click', function () { A.run(it[0]); });
                    body.appendChild(row);
                });
            });
            body.appendChild(h('div', { class: 'Empty_Note', text: 'Type any command name or alias (like L, C, TR, O, F) in the command line and press Enter. Enter on an empty line repeats the last command.' }));
        }
    }
    UI.renderSide = renderSide;

    // ================= Xuan AI (bottom of the right panel) =================
    function renderAI() {
        var body = $('#aiBody');
        if (!body || body.dataset.done) return;
        body.dataset.done = '1';
        body.appendChild(h('div', { class: 'AI_Box' }, [icon('ai'), h('h3', { text: 'Advanced AI is coming to Xuan CAD' }),
            h('p', { text: 'This is where the Xuan AI agent will work beside your drawing.' }),
            h('ul', {}, ['Describe a part and let AI draw it', 'Clean up and dimension sketches', 'Physics and particle systems for your drawings', 'Ask questions about any drawing'].map(function (t) { return h('li', { text: t }); }))]));
        body.appendChild(h('div', { class: 'AI_Input' }, [h('span', { text: 'Ask Xuan AI to draw something...' }), h('span', { text: 'Coming soon', style: 'align-self:flex-end;font-size:11px' })]));
    }
    function applyAI() {
        var r = $('#right'), s = A.settings;
        r.classList.toggle('AI_Collapsed', !!s.aiCollapsed);
        $('#aiCollapse').title = s.aiCollapsed ? 'Expand' : 'Collapse';
        if (s.aiH) r.style.setProperty('--ai-h', s.aiH + 'px'); else r.style.removeProperty('--ai-h');
    }
    UI.showAI = function () {
        A.settings.aiCollapsed = false; A.saveSettings();
        if (UI.full) { aiOpen = !aiOpen; layout(); return; }
        A.settings.right = true; layout();
        var b = $('#aiPanel'); b.classList.remove('Flash'); void b.offsetWidth; b.classList.add('Flash');
    };
    function bindSplit() {
        var sp = $('#rightSplit'), r = $('#right'), drag = null;
        sp.addEventListener('pointerdown', function (e) {
            if (A.settings.aiCollapsed) return;
            e.preventDefault(); sp.setPointerCapture(e.pointerId); sp.classList.add('Drag');
            drag = { y: e.clientY, h: $('#aiPanel').offsetHeight };
        });
        sp.addEventListener('pointermove', function (e) {
            if (!drag) return;
            var k = UI.zoom || 1, total = r.clientHeight;
            var hgt = Math.max(36, Math.min(total - 120, drag.h - (e.clientY - drag.y) / k));
            A.settings.aiH = Math.round(hgt); r.style.setProperty('--ai-h', A.settings.aiH + 'px');
        });
        var end = function () { if (!drag) return; drag = null; sp.classList.remove('Drag'); A.saveSettings(); };
        sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
        sp.addEventListener('dblclick', function () { A.settings.aiH = 0; A.saveSettings(); applyAI(); });
        var toggle = function (e) { if (e) e.stopPropagation(); if (UI.full) { if (e) { aiOpen = false; layout(); } return; } A.settings.aiCollapsed = !A.settings.aiCollapsed; A.saveSettings(); applyAI(); };
        $('#aiCollapse').addEventListener('click', toggle);
        $('#aiHeader').addEventListener('click', function (e) { if (!e.target.closest('button')) toggle(); });
    }
    UI.newLayer = async function () {
        var n = 1, d = A.doc;
        while (d.layers.some(function (l) { return l.name === 'Layer' + n; })) n++;
        var name = await UI.promptDialog('New layer name', 'Layer' + n, 'Create');
        if (!name) return;
        if (d.layers.some(function (l) { return l.name.toLowerCase() === name.toLowerCase(); })) { A.toast('A layer named ' + name + ' already exists', 'warn'); return; }
        var colors = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'];
        A.snapshot();
        d.layers.push({ name: name, color: colors[(d.layers.length - 1) % colors.length], lw: 'default', lt: 'Continuous', on: true, locked: false });
        d.cur.layer = name;
        A.changed(); A.emit('layers');
        if (A.settings.side !== 'layers') UI.setSide('layers');
    };
    var openLayerDetail = null;
    function renderLayers(body) {
        var d = A.doc;
        body.appendChild(h('div', { class: 'Empty_Note', text: 'Tap a layer to make it current. The current layer is used for new objects.' }));
        d.layers.forEach(function (L) {
            var isCur = L.name === d.cur.layer;
            var nameEl = h('span', { class: 'Name', text: L.name });
            var eye = h('button', { class: L.on === false ? 'Off' : '', title: L.on === false ? 'Turn on' : 'Turn off' }, [icon(L.on === false ? 'eyeoff' : 'eye')]);
            var lock = h('button', { class: L.locked ? '' : 'Off', title: L.locked ? 'Unlock' : 'Lock' }, [icon(L.locked ? 'lock' : 'unlock')]);
            var sw = h('button', { class: 'Swatch_Btn', title: 'Color' }, [h('span', { class: 'Swatch', style: 'background:' + L.color })]);
            var row = h('div', { class: 'Layer_Row' + (isCur ? ' Current' : '') }, [h('span', { class: 'Cur' }, [isCur ? icon('check') : null]), nameEl, eye, lock, sw]);
            row.addEventListener('click', function (e) {
                if (e.target.closest('button')) return;
                if (d.cur.layer !== L.name) { d.cur.layer = L.name; A.emit('layers'); }
                openLayerDetail = openLayerDetail === L.name ? null : L.name;
                renderSide();
            });
            eye.addEventListener('click', function () {
                if (isCur && L.on !== false) { A.toast('The current layer cannot be turned off', 'warn'); return; }
                A.snapshot(); L.on = L.on === false; A.changed(); A.emit('layers');
            });
            lock.addEventListener('click', function () { A.snapshot(); L.locked = !L.locked; A.changed(); A.emit('layers'); });
            sw.addEventListener('click', function () { UI.colorPicker(sw, L.color, { instant: true }, function (c) { if (c === 'bylayer') return; A.snapshot(); L.color = c; A.changed(); A.emit('layers'); }); });
            body.appendChild(row);
            if (openLayerDetail === L.name) {
                var lw = h('select', {}, A.LINEWEIGHTS.map(function (v) { return h('option', { value: v, text: lwLabel(v), selected: String(L.lw) === String(v) }); }));
                lw.addEventListener('change', function () { A.snapshot(); L.lw = lw.value === 'default' ? 'default' : +lw.value; A.changed(); A.emit('layers'); });
                var lt = h('select', {}, Object.keys(A.LINETYPES).map(function (v) { return h('option', { value: v, text: v, selected: L.lt === v }); }));
                lt.addEventListener('change', function () { A.snapshot(); L.lt = lt.value; A.changed(); A.emit('layers'); });
                var ren = h('button', { class: 'Button', text: 'Rename' });
                ren.addEventListener('click', async function () {
                    if (L.name === '0') { A.toast('Layer 0 cannot be renamed', 'warn'); return; }
                    var nn = await UI.promptDialog('Rename layer', L.name, 'Rename');
                    if (!nn || nn === L.name) return;
                    if (d.layers.some(function (l) { return l.name.toLowerCase() === nn.toLowerCase(); })) { A.toast('That name is taken', 'warn'); return; }
                    A.snapshot();
                    d.ents.forEach(function (e) { if (e.layer === L.name) e.layer = nn; });
                    if (d.cur.layer === L.name) d.cur.layer = nn;
                    openLayerDetail = nn; L.name = nn; A.changed(); A.emit('layers');
                });
                var del = h('button', { class: 'Button Danger', text: 'Delete' });
                del.addEventListener('click', async function () {
                    if (L.name === '0') { A.toast('Layer 0 cannot be deleted', 'warn'); return; }
                    if (L.name === d.cur.layer) { A.toast('Make another layer current first', 'warn'); return; }
                    var n = d.ents.filter(function (e) { return e.layer === L.name; }).length;
                    if (n) {
                        var ok = await UI.choiceDialog('Delete layer ' + L.name + '?', n + ' objects on it will be deleted too (Undo brings them back).', [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }]);
                        if (!ok) return;
                    }
                    A.snapshot();
                    d.ents = d.ents.filter(function (e) { return e.layer !== L.name; });
                    d.layers.splice(d.layers.indexOf(L), 1);
                    A.changed(); A.emit('layers');
                });
                body.appendChild(h('div', { class: 'Layer_Detail' }, [h('label', {}, ['Lineweight', lw]), h('label', {}, ['Linetype', lt]), ren, del]));
            }
        });
        var nb = h('div', { class: 'Panel_Buttons' }, [h('button', { class: 'Button', onclick: function () { UI.newLayer(); } }, [icon('plus'), 'New layer'])]);
        body.appendChild(nb);
    }

    // ================= properties palette =================
    var propFilter = 'all';
    // the pinned particle thermometer sits at the top of the Properties panel
    function renderProps() {
        renderPropsInner();
        if (A.particleSim && A.particleSim.thermoDocked && A.particleSim.thermoDocked() && propsShown()) A.particleSim.thermoRows($('#propsBody'));
    }
    UI.renderProps = function () { renderProps(); };
    function renderPropsInner() {
        var body = $('#propsBody');
        if (!propsShown()) return;
        body.innerHTML = '';
        var d = A.doc, all = A.cmd ? [] : A.selected();
        var types = {};
        all.forEach(function (e) { types[e.type] = (types[e.type] || 0) + 1; });
        if (propFilter !== 'all' && !types[propFilter]) propFilter = 'all';
        var sel = propFilter === 'all' ? all : all.filter(function (e) { return e.type === propFilter; });
        var sg = all.length ? A.selectedGroup() : null;
        var head = h('select', {}, [h('option', { value: 'all', text: sg ? (sg.array ? 'Array: ' : 'Group: ') + sg.name + ' (' + all.length + ')' : all.length ? (all.length === 1 ? (all[0].particle ? 'Particle emitter' : all[0].human ? 'Human reference' : all[0].type === 'elec' ? A.elec.name(all[0]) : E.typeName[all[0].type]) : 'All (' + all.length + ')') : 'No selection' })].concat(
            Object.keys(types).length > 1 ? Object.keys(types).map(function (t) { return h('option', { value: t, text: E.typeName[t] + ' (' + types[t] + ')', selected: propFilter === t }); }) : []));
        head.addEventListener('change', function () { propFilter = head.value; renderProps(); });
        body.appendChild(h('div', { class: 'Prop_Head' }, [head]));
        var group = function (title, rows) {
            body.appendChild(h('div', { class: 'Prop_Group' + (title ? '' : ' Plain') }, [title ? h('div', { class: 'Prop_Group_Title', text: title }) : null].concat(rows)));
        };
        var target = sel.length ? sel : null;
        var getv = function (k) { var src = target ? target : [d.cur]; var v = src[0][k]; return src.every(function (e) { return e[k] === v; }) ? v : null; };
        var setv = function (k, v) {
            if (target) { A.snapshot(); target.forEach(function (e) { e[k] = v; }); A.changed(); } else { d.cur[k] = v; }
            A.emit('layers'); renderProps();
        };
        var row = function (label, ctl) { return h('div', { class: 'Prop_Row' }, [h('label', { text: label, title: label }), ctl]); };
        var colBtn = h('button', { class: 'Prop_Btn' }, [h('span', { class: 'Swatch' + (getv('color') === 'bylayer' ? ' ByLayer' : ''), style: getv('color') && getv('color') !== 'bylayer' ? 'background:' + getv('color') : '' }), h('span', { text: getv('color') ? UI.colorName(getv('color')) : '*varies*' })]);
        colBtn.addEventListener('click', function () { UI.colorPicker(colBtn, getv('color'), { byLayer: true, instant: false, right: true }, function (c) { setv('color', c); }); });
        var laySel = h('select', {}, (getv('layer') == null ? [h('option', { text: '*varies*', value: '' })] : []).concat(d.layers.map(function (L) { return h('option', { value: L.name, text: L.name, selected: L.name === getv('layer') }); })));
        laySel.addEventListener('change', function () { if (laySel.value) setv('layer', laySel.value); });
        var ltSel = h('select', {}, (getv('lt') == null ? [h('option', { text: '*varies*', value: '' })] : []).concat(['bylayer'].concat(Object.keys(A.LINETYPES)).map(function (v) { return h('option', { value: v, text: v === 'bylayer' ? 'ByLayer' : v, selected: v === getv('lt') }); })));
        ltSel.addEventListener('change', function () { if (ltSel.value) setv('lt', ltSel.value); });
        var lwSel = h('select', {}, (getv('lw') == null ? [h('option', { text: '*varies*', value: '' })] : []).concat(['bylayer'].concat(A.LINEWEIGHTS).map(function (v) { return h('option', { value: v, text: lwLabel(v), selected: String(v) === String(getv('lw')) }); })));
        lwSel.addEventListener('change', function () { if (!lwSel.value) return; var v = lwSel.value; setv('lw', v === 'bylayer' || v === 'default' ? v : +v); });
        if (A.three && A.three.on && A.three.props(body, { row: row, num: num, ro: ro, h: h, group: group })) return;
        group(target ? 'General' : 'General (new objects)', [row('Color', colBtn), row('Layer', laySel), row('Linetype', ltSel), row('Lineweight', lwSel)]);
        var PH = A.physics, helpers = { row: row, num: function (e, get, set) { return num(e, get, set, true); }, len: num, ro: ro, group: group, sel: function (opts, val, fn) {
            var se = h('select', {}, opts.map(function (o) { return h('option', { value: o[0], text: o[1], selected: String(val) === o[0] }); }));
            se.addEventListener('change', function () { fn(se.value); renderProps(); });
            return se;
        } };
        var selGroup = target && propFilter === 'all' ? A.selectedGroup() : null;
        if (selGroup) { if (A.arrays) A.arrays.rows(selGroup, helpers); if (PH) PH.groupRows(selGroup, helpers); }
        else if (target && target.length === 1) {
            if (target[0].type === 'joint') { if (PH) PH.jointRows(target[0], helpers); }
            else if (target[0].type === 'elec') { A.elec.rows(target[0], helpers); if (PH && PH.canBeBody(target[0])) PH.bodyRows(target[0], helpers); if (PH) PH.jointList(PH.attachedJoints(target), helpers, target); }
            else { geometryRows(target[0], group, row); if (A.particleSim && A.particleSim.isEmitter(target[0])) A.particleSim.emitterRows(target[0], helpers); if (PH) { PH.bodyRows(target[0], helpers); if (A.mag) A.mag.shapeRows(target[0], helpers); if (A.nuc) A.nuc.shapeRows(target[0], helpers); if (A.fuel) A.fuel.shapeRows(target[0], helpers); if (A.cost) A.cost.shapeRows(target, helpers); PH.jointList(PH.attachedJoints(target), helpers, target); } }
        }
        else if (target && PH) { PH.multiRows(target, helpers); if (A.cost) A.cost.shapeRows(target, helpers); }
        if (!target && PH) PH.worldRows(helpers);
        if (!target && A.elec) A.elec.worldRows(helpers);
        if (!target && A.comp) A.comp.worldRows(helpers);
        if (!target && A.mag) A.mag.worldRows(helpers);
        if (!target && A.nuc) A.nuc.worldRows(helpers);
        if (!target && A.exo) A.exo.worldRows(helpers);
        if (!target && A.fuel) A.fuel.worldRows(helpers);
        if (!target && A.particleSim) A.particleSim.worldRows(helpers);
        if (!target) {
            var v = d.view;
            group('View', [
                row('Center X', ro(E.len(v.cx))), row('Center Y', ro(E.len(v.cy))), row('Zoom', ro((v.scale * 100 / 4).toFixed(0) + '%')),
                row('Objects', ro(String(d.ents.length))), row('Layers', ro(String(d.layers.length)))
            ]);
        }
    }
    function ro(v) { return h('input', { type: 'text', value: v, readonly: true }); }
    function num(e, get, set, plain) { // a length in the chosen units; plain: an angle or a factor
        var show = function () { return plain ? E.fmt(get(), Math.max(A.settings.precision, 4)) : E.len(get(), 4); };
        var inp = h('input', { type: 'text', inputmode: !plain && A.units.imperial() ? 'text' : 'decimal', value: show() });
        inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') inp.blur(); });
        inp.addEventListener('change', function () {
            var v = plain ? parseFloat(inp.value) : A.units.parse(inp.value);
            if (!isFinite(v)) { inp.value = show(); return; }
            A.snapshot(); set(v); A.changed(); renderProps();
        });
        return inp;
    }
    function geometryRows(e, group, row) {
        var g = [], deg = function (a) { return G.deg(G.normA(a)); };
        var xy = function (lbl, p) { g.push(row(lbl + ' X', num(e, function () { return p.x; }, function (v) { p.x = v; })), row(lbl + ' Y', num(e, function () { return p.y; }, function (v) { p.y = v; }))); };
        switch (e.type) {
            case 'line':
                xy('Start', e.a); xy('End', e.b);
                g.push(row('Length', num(e, function () { return G.dist(e.a, e.b); }, function (v) { var a = G.ang(e.a, e.b); e.b = G.polar(e.a, a, v); })));
                g.push(row('Angle', num(e, function () { return deg(G.ang(e.a, e.b)); }, function (v) { var l = G.dist(e.a, e.b); e.b = G.polar(e.a, G.rad(v), l); }, true)));
                break;
            case 'circle':
                xy('Center', e.c);
                g.push(row('Radius', num(e, function () { return e.r; }, function (v) { if (v > 0) e.r = v; })));
                g.push(row('Diameter', num(e, function () { return e.r * 2; }, function (v) { if (v > 0) e.r = v / 2; })));
                g.push(row('Circumference', ro(E.len(G.TAU * e.r))), row('Area', ro(E.sq(Math.PI * e.r * e.r))));
                break;
            case 'arc':
                xy('Center', e.c);
                g.push(row('Radius', num(e, function () { return e.r; }, function (v) { if (v > 0) e.r = v; })));
                g.push(row('Start angle', num(e, function () { return deg(e.a1); }, function (v) { e.a1 = G.rad(v); }, true)));
                g.push(row('End angle', num(e, function () { return deg(e.a2); }, function (v) { e.a2 = G.rad(v); }, true)));
                g.push(row('Arc length', ro(E.len(E.length(e)))));
                break;
            case 'pline':
                var cl = h('select', {}, [h('option', { value: '1', text: 'Yes', selected: e.closed }), h('option', { value: '0', text: 'No', selected: !e.closed })]);
                cl.addEventListener('change', function () { A.snapshot(); e.closed = cl.value === '1'; A.changed(); renderProps(); });
                g.push(row('Vertices', ro(String(e.pts.length))), row('Closed', cl), row('Length', ro(E.len(E.length(e)))));
                var ar = E.area(e); if (ar) g.push(row('Area', ro(E.sq(ar.area))));
                break;
            case 'ellipse':
                xy('Center', e.c);
                g.push(row('Major radius', num(e, function () { return e.rx; }, function (v) { if (v > 0) e.rx = v; })));
                g.push(row('Minor radius', num(e, function () { return e.ry; }, function (v) { if (v > 0) e.ry = v; })));
                g.push(row('Rotation', num(e, function () { return deg(e.rot); }, function (v) { e.rot = G.rad(v); }, true)));
                break;
            case 'spline':
                var sc = h('select', {}, [h('option', { value: '1', text: 'Yes', selected: e.closed }), h('option', { value: '0', text: 'No', selected: !e.closed })]);
                sc.addEventListener('change', function () { A.snapshot(); e.closed = sc.value === '1'; A.changed(); renderProps(); });
                g.push(row('Fit points', ro(String(e.pts.length))), row('Closed', sc), row('Length', ro(E.len(E.length(e)))));
                break;
            case 'point': xy('Position', e.p); break;
            case 'image': g = A.images.rows(e, { row: row, num: num, ro: ro, h: h }); break;
            case 'text':
                var tx = h('input', { type: 'text', value: e.text });
                tx.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') tx.blur(); });
                tx.addEventListener('change', function () { A.snapshot(); e.text = tx.value; A.changed(); });
                g.push(row('Contents', tx));
                g.push(row('Height', num(e, function () { return e.h; }, function (v) { if (v > 0) e.h = v; })));
                g.push(row('Rotation', num(e, function () { return deg(e.rot || 0); }, function (v) { e.rot = G.rad(v); }, true)));
                xy('Position', e.p);
                break;
            case 'dim':
                var gm = E.dimGeom(e), ov = h('input', { type: 'text', value: e.textOverride || '', placeholder: gm.text ? gm.text.str : '' });
                ov.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') ov.blur(); });
                ov.addEventListener('change', function () { A.snapshot(); e.textOverride = ov.value || undefined; A.changed(); });
                g.push(row('Measurement', ro(gm.text ? gm.text.str : '')), row('Text override', ov));
                g.push(row('Text height', num(e, function () { return e.h; }, function (v) { if (v > 0) e.h = v; })));
                break;
            case 'hatch':
                if (e.human) { // resized from the feet, so the person stays on the ground
                    g.push(row('Figure', ro(A.human.figure(e.figure).name)));
                    g.push(row('Height', num(e, function () { return A.human.height(e); }, function (v) {
                        var b = E.bbox(e), k = v / (b.y2 - b.y1); if (!(v > 0)) return;
                        e.loops[0].forEach(function (p) { p.x = (b.x1 + b.x2) / 2 + (p.x - (b.x1 + b.x2) / 2) * k; p.y = b.y1 + (p.y - b.y1) * k; });
                    })));
                    break;
                }
                var ps = h('select', {}, ['ANSI31', 'SOLID', 'GRID', 'CROSS', 'DOTS', 'BRICK'].map(function (p) { return h('option', { value: p, text: p, selected: e.pattern === p }); }));
                ps.addEventListener('change', function () { A.snapshot(); e.pattern = ps.value; A.changed(); });
                g.push(row('Pattern', ps));
                g.push(row('Scale', num(e, function () { return e.scale; }, function (v) { if (v > 0) e.scale = v; }, true)));
                g.push(row('Angle', num(e, function () { return e.angle || 0; }, function (v) { e.angle = v; }, true)));
                var ha = E.area(e); if (ha) g.push(row('Area', ro(E.sq(ha.area))));
                break;
        }
        if (g.length) group('Geometry', g);
    }

    // ================= command line =================
    function renderLog() {
        var lines = A.logLines.slice(-3), el = $('#cmdHistory');
        el.innerHTML = '';
        lines.forEach(function (l) { el.appendChild(h('div', { class: l.kind, text: l.msg })); });
        var last = A.logLines[A.logLines.length - 1];
        if (last && last.kind !== 'cmd' && last.kind !== 'echo' && !A.cmd) {
            clearTimeout(renderLog.t);
            renderLog.t = setTimeout(function () { if (!A.cmd) $('#cmdHistory').innerHTML = ''; }, 6000);
        }
    }
    function renderPrompt() {
        var r = A.req, p = $('#cmdPrompt'), chips = $('#cmdChips'), inp = $('#cmdInput');
        p.innerHTML = ''; chips.innerHTML = '';
        $('#statusCmd').textContent = A.cmd ? (A.commands[A.cmd.name].label || A.cmd.name) : '';
        if (!r) { inp.placeholder = 'Type a command'; refreshCombos(); return; }
        var msg = r.msg;
        var kws = r.opts.keywords || [];
        p.appendChild(document.createTextNode(msg));
        if (r.kind === 'number' && r.opts.def != null) p.appendChild(document.createTextNode(' <' + (r.opts.plain || r.opts.angleMode ? E.fmt(r.opts.def, 4).replace(/\.?0+$/, '') : A.settings.lenType === 'decimal' ? E.len(r.opts.def, 4).replace(/\.?0+$/, '') : E.len(r.opts.def)) + '>'));
        if (r.kind === 'keyword' && r.opts.def) p.appendChild(document.createTextNode(' <' + r.opts.def + '>'));
        p.appendChild(document.createTextNode(': '));
        inp.placeholder = r.kind === 'string' ? 'Type text, then Enter' : (r.kind === 'point' || r.kind === 'gripdest') ? 'tap, or type x,y  @dx,dy  @d<angle' : '';
        var chip = function (label, cls, fn, ic) { var c = h('button', { class: 'Chip ' + (cls || '') }, [ic ? icon(ic) : null, label]); c.addEventListener('click', fn); chips.appendChild(c); };
        kws.forEach(function (k) {
            chip(k, k === r.opts.on ? 'On' : '', function () { A.submit(k); }); if (r.opts.on && kws.length) chips.lastChild.setAttribute('aria-pressed', String(k === r.opts.on));
        });
        if (r.kind === 'select') chip(r.picked.length ? 'Done (' + r.picked.length + ')' : 'Done', 'Primary', function () { A.submit(''); }, 'check');
        else if (r.kind === 'string') chip('Done', 'Primary', function () { A.submit($('#cmdInput').value); $('#cmdInput').value = ''; }, 'check');
        else if (r.kind !== 'keyword') chip('Enter', 'Primary', function () { A.submit(''); }, 'enter');
        chip('Cancel', '', function () { A.cancel(); }, 'close');
        if (r.kind === 'string' || r.opts.keyboard) setTimeout(function () { inp.focus(); }, 30);
        refreshCombos();
    }
    function bindCommandLine() {
        var inp = $('#cmdInput');
        var hist = [], hi = -1;
        inp.addEventListener('keydown', function (e) {
            e.stopPropagation();
            var isText = A.req && A.req.kind === 'string';
            if (e.key === 'Enter' || (e.key === ' ' && !isText)) {
                e.preventDefault();
                var v = inp.value;
                if (v.trim()) { hist.push(v); hi = hist.length; }
                inp.value = '';
                A.submit(v);
            } else if (e.key === 'Escape') { inp.value = ''; A.cancel(); inp.blur(); }
            else if (e.key === 'ArrowUp') { if (hist.length) { hi = Math.max(0, hi - 1); inp.value = hist[hi]; e.preventDefault(); } }
            else if (e.key === 'ArrowDown') { if (hist.length) { hi = Math.min(hist.length, hi + 1); inp.value = hist[hi] || ''; e.preventDefault(); } }
            else if (e.key === 'F7' || e.key === 'F8' || e.key === 'F9' || e.key === 'F10' || e.key === 'F3') { globalKeys(e); }
        });
        $('#cmdPrompt').addEventListener('click', function () { inp.focus(); });
    }

    // ================= status bar & nav bar =================
    function buildStatus() {
        var s = $('#statusToggles');
        s.innerHTML = '';
        var ub = h('button', { class: 'Status_Toggle' + (unitsOpen ? ' Window_Open' : ''), id: 'unitsButton', title: 'Drawing units: imperial or metric, and how lengths are written', 'aria-haspopup': 'dialog' }, [icon('units'), h('span', { text: 'UNITS' })]);
        ub.addEventListener('click', function () { UI.drawingUnits(); });
        s.appendChild(ub);
        [['grid', 'GRID', 'grid', 'F7'], ['snap', 'SNAP', 'snap', 'F9'], ['axis'], ['osnap', 'OSNAP', 'osnap', 'F3'], ['lwt', 'LWDISPLAY', 'lwt', '']].forEach(function (t) {
            if (t[0] === 'axis') { s.appendChild(axisButton()); return; }
            var b = h('button', { class: 'Status_Toggle' + (A.settings[t[0]] ? ' On' : ''), title: t[1] + (t[3] ? ' (' + t[3] + ')' : '') }, [icon(t[2]), h('span', { text: t[0] === 'lwt' ? 'LWT' : t[1] })]);
            if (t[0] === 'snap') { b.id = 'snapButton'; b.title = 'Snap settings (F9 turns snap on and off)'; b.setAttribute('aria-haspopup', 'dialog'); b.classList.toggle('Window_Open', snapOpen); b.classList.toggle('On', A.settings.snap || A.settings.lenSnap); b.addEventListener('click', function () { UI.snapSettings(); }); }
            else b.addEventListener('click', function () { A.run(t[1]); });
            s.appendChild(b);
            if (t[0] !== 'osnap') return;
            var om = h('button', { class: 'Status_Toggle Osnap_Arrow', 'data-menu': 'osnap', title: 'Object snap modes', 'aria-label': 'Object snap modes', 'aria-haspopup': 'menu' }, [icon('chevdown')]);
            om.addEventListener('click', function () { if ($('.Osnap_Menu')) UI.closePopups(); else osnapMenu(om); });
            b.addEventListener('contextmenu', function (e) { e.preventDefault(); osnapMenu(om); });
            s.appendChild(om);
        });
        s.appendChild(h('span', { class: 'Status_Sep' }));
        var lay = h('button', { class: 'Status_Toggle', title: 'Current layer' }, [icon('layers'), h('span', { text: A.doc ? A.doc.cur.layer : '0' })]);
        lay.addEventListener('click', function () { UI.layerMenu(lay); });
        s.appendChild(lay);
        s.appendChild(h('span', { class: 'Status_Item', text: 'Xuan CAD ' + A.version }));
    }
    // ---------- axis snapping: the button shows how lines are drawn now ----------
    var AXIS = [
        ['free', 'FREE', 'axfree', 'Free', 'Lines go any way you draw them'],
        ['near', 'AXIS', 'axnear', 'Snap when near X or Y', 'Straightens a line that is close to the X or Y direction (F10)'],
        ['lock', 'ORTHO', 'ortho', 'Always along X or Y', 'Every line goes straight along X or Y (Ortho, F8)']
    ];
    function axisButton() {
        var m = A.axisMode(), a = AXIS.filter(function (x) { return x[0] === m; })[0];
        var b = h('button', { class: 'Status_Toggle' + (m === 'free' && !A.settings.axisLines ? '' : ' On'), id: 'axisButton', 'data-menu': 'axis', title: 'Axis snapping: ' + a[3], 'aria-haspopup': 'menu' }, [icon(a[2]), h('span', { text: a[1] }), icon('chevdown')]);
        b.addEventListener('click', function () { if ($('.Axis_Menu')) UI.closePopups(); else axisMenu(b); });
        return b;
    }
    function axisMenu(anchor) {
        UI.closePopups(); anchor.classList.add('Open');
        var row = function (on, ic, name, note, role, fn) {
            return h('button', { class: 'Menu_Row Axis_Row' + (on ? ' On' : ''), role: role, 'aria-checked': String(on), onclick: function () { UI.closePopups(); fn(); } }, [icon('check'), icon(ic), h('span', {}, [h('b', { text: name }), h('small', { text: note })])]);
        };
        var m = h('div', { class: 'Menu Osnap_Menu Axis_Menu', role: 'menu' }, AXIS.map(function (x) {
            return row(A.axisMode() === x[0], x[2], x[3], x[4], 'menuitemradio', function () { A.setAxisMode(x[0]); });
        }));
        m.appendChild(h('div', { class: 'Menu_Sep' }));
        m.appendChild(row(!!A.settings.axisLines, 'axlines', 'Stick to the axis lines', 'Points close to the red X or green Y line land on it', 'menuitemcheckbox', function () { A.settings.axisLines = !A.settings.axisLines; A.saveSettings(); A.redraw(); }));
        m.style.maxHeight = (innerHeight - 50) / (UI.zoom || 1) + 'px';
        place(m, anchor, { right: true });
    }
    function setOsnap(k, on) {
        A.settings.osnapModes[k] = on;
        if (on && !A.settings.osnap) { A.settings.osnap = true; $$('.Osnap_Arrow').forEach(function (x) { x.previousSibling.classList.add('On'); }); } // picking one turns object snap on
        A.saveSettings(); A.redraw();
    }
    function osnapMenu(anchor) { // stays open, to turn several on or off
        UI.closePopups(); anchor.classList.add('Open');
        var m = h('div', { class: 'Menu Osnap_Menu', role: 'menu' });
        m.style.maxHeight = (innerHeight - 50) / (UI.zoom || 1) + 'px';
        A.OSNAPS.forEach(function (o) {
            var row = h('button', { class: 'Menu_Row', role: 'menuitemcheckbox', title: o[2] }, [icon('check'), icon('os' + o[0]), h('span', { text: o[1] })]);
            var show = function () { var on = !!A.settings.osnapModes[o[0]]; row.classList.toggle('On', on); row.setAttribute('aria-checked', String(on)); };
            row.addEventListener('click', function () { setOsnap(o[0], !A.settings.osnapModes[o[0]]); show(); });
            show(); m.appendChild(row);
        });
        m.appendChild(h('div', { class: 'Menu_Sep' }));
        m.appendChild(h('button', { class: 'Menu_Row', role: 'menuitem', onclick: function () { UI.closePopups(); UI.openSettings(); var x = $('#osnapSettings'); if (x) x.scrollIntoView({ block: 'start' }); } }, [h('span', { class: 'Osnap_Gap' }), icon('settings'), h('span', { text: 'Object Snap Settings\u2026' })]));
        place(m, anchor, { right: true });
    }
    function buildNav() {
        var n = $('#navBar');
        [['zoomext', 'ZOOMEXTENTS', 'Zoom extents'], ['zoomin', 'ZOOMIN', 'Zoom in'], ['zoomout', 'ZOOMOUT', 'Zoom out'], ['zoomwin', 'ZOOMWINDOW', 'Zoom window'], ['pan', 'PAN', 'Pan (one finger)'], ['undo', 'UNDO', 'Undo'], ['redo', 'REDO', 'Redo']].forEach(function (x) {
            var b = h('button', { title: x[2], 'data-cmd': x[1] }, [icon(x[0])]);
            b.addEventListener('click', function () { A.run(x[1]); });
            n.appendChild(b);
        });
    }

    // ================= settings page =================
    UI.settingsOpen = false;
    UI.openSettings = function () { UI.settingsOpen = true; if (A.req) A.cancel(); A.tab = 'settings'; showCenter(); };
    function sw(key, onChange) {
        var b = h('button', { class: 'Switch' + (A.settings[key] ? ' On' : ''), role: 'switch', 'aria-checked': String(!!A.settings[key]) });
        b.addEventListener('click', function () { A.settings[key] = !A.settings[key]; b.classList.toggle('On', A.settings[key]); A.saveSettings(); if (onChange) onChange(); A.redraw(); });
        return b;
    }
    function numIn(key, min, step) {
        if (LENGTHS[key]) return lenInput(key);
        var i = h('input', { type: 'number', value: A.settings[key], min: min, step: step || 'any', inputmode: 'decimal' });
        i.addEventListener('keydown', function (e) { e.stopPropagation(); });
        i.addEventListener('change', function () { var v = parseFloat(i.value); if (isFinite(v) && v >= min) { A.settings[key] = step === 1 ? Math.round(v) : v; A.saveSettings(); A.redraw(); } else i.value = A.settings[key]; });
        return i;
    }
    function setRow(title, sub, ctl) { return h('div', { class: 'Set_Row' }, [h('div', { class: 'Set_Label' }, [h('b', { text: title }), sub ? h('span', { text: sub }) : null]), ctl]); }
    var editVars = null, editName = '';
    function buildSettings() {
        var pg = $('#settingsPage'), s = A.settings;
        pg.innerHTML = '';
        var inner = h('div', { class: 'Settings_Inner' });
        inner.appendChild(h('h1', { text: 'Settings' }));
        inner.appendChild(h('p', { text: 'Drawing aids, styles and defaults for Xuan CAD. Changes save automatically on this tablet.' }));

        var aids = h('div', { class: 'Set_Card' }, [
            setRow('Human reference', 'New drawings start with a person, 175 cm tall, to show the size of things. Off: they start empty and zoomed in for small parts.', sw('human')),
            setRow('Grid', 'Show the 2D grid in the drawing area (F7)', sw('grid')),
            setRow('Grid spacing', 'Distance between grid lines', numIn('gridSpacing', 0.0001)),
            setRow('Major line every', 'Draw a darker line every N grid lines', numIn('gridMajor', 1, 1)),
            setRow('Snap to grid', 'Cursor jumps to the snap spacing (F9)', sw('snap')),
            setRow('Snap spacing', '', numIn('snapSpacing', 0.0001)),
            setRow('Snap preset dots', 'Show blue dots where points land while a snap preset (like 1ft or 8ft) is on. Off: it still snaps, without the dots.', sw('presetDots')),
            setRow('Units', 'Metric or imperial, and how lengths are written', h('button', { class: 'Button', text: 'Drawing Units', onclick: function () { UI.drawingUnits(true); } })),
            setRow('Snap when near X or Y', 'Straightens a line that is close to the X or Y direction. Ortho goes first when both are on (F10)', sw('axisNear')),
            setRow('Ortho', 'Every line goes straight along X or Y (F8)', sw('ortho')),
            setRow('Stick to the axis lines', 'Points close to the red X or green Y axis line land on it', sw('axisLines')),
            setRow('Object snap', 'Snap to endpoints, midpoints, centers... (F3)', sw('osnap')),
            setRow('Lineweight display', 'Show line widths on screen', sw('lwt')),
            setRow('Move before pasting', 'A pasted object follows the mouse until you left click to put it down. Esc cancels. Off: it lands right away under the mouse.', sw('pasteMove')),
            setRow('Cursor position', 'Show where the cursor is (X, Y) in the bar at the bottom', sw('showCoords')),
            setRow('Crosshair cursor', 'Show the AutoCAD style crosshair', sw('crosshair')),
            setRow('Smooth zoom & pan', 'Zooming and panning glide to a stop with a smooth damped motion, and a pan you let go keeps gliding. Off: the view moves instantly.', sw('smoothView', function () { A.stopViewMotion(true); }))
        ]);
        inner.appendChild(h('div', { class: 'Set_Section' }, [h('h2', { text: 'Drawing aids' }), aids]));
        var og = h('div', { class: 'Osnap_Grid' }, A.OSNAPS.map(function (o) {
            var cb = h('input', { type: 'checkbox', checked: s.osnapModes[o[0]] });
            cb.addEventListener('change', function () { setOsnap(o[0], cb.checked); });
            return h('label', { class: 'Check' }, [cb, icon('os' + o[0]), h('span', {}, [h('b', { text: o[1] }), h('small', { text: o[2] })])]);
        }));
        var every = function (on) { A.OSNAPS.forEach(function (o) { setOsnap(o[0], on); }); $$('input', og).forEach(function (x) { x.checked = on; }); };
        inner.appendChild(h('div', { class: 'Set_Section', id: 'osnapSettings' }, [h('h2', { text: 'Object snap modes' }), h('div', { class: 'Set_Card' }, [og, h('div', { class: 'Osnap_All' }, [
            h('button', { class: 'Button', text: 'Select all', onclick: function () { every(true); } }), h('button', { class: 'Button', text: 'Clear all', onclick: function () { every(false); } })])])]));

        // styles
        var grid = h('div', { class: 'Style_Grid' });
        var all = Object.keys(UI.PRESETS).map(function (k) { return { id: k, name: UI.PRESETS[k].name, custom: false }; })
            .concat(Object.keys(s.customStyles).map(function (k) { return { id: k, name: k, custom: true }; }));
        all.forEach(function (st) {
            var v = UI.styleVars(st.id);
            var thumb = h('div', { class: 'Style_Thumb' }, [
                h('i', { style: 'grid-column:1/3;background:' + v['--bar'] + ';border-bottom:1px solid ' + v['--border'] }),
                h('i', { style: 'grid-row:2/4;background:' + v['--bar'] + ';border-right:1px solid ' + v['--border'] }),
                h('i', { style: 'background:' + v['--ribbon'] + ';border-bottom:1px solid ' + v['--border'] + ';position:relative', html: '<b style="position:absolute;left:6px;top:5px;width:22px;height:7px;border-radius:2px;background:' + v['--accent'] + '"></b>' }),
                h('i', { style: 'background:' + v['--canvas'] + ';background-image:linear-gradient(' + v['--grid-major'] + ' 1px,transparent 1px),linear-gradient(90deg,' + v['--grid-major'] + ' 1px,transparent 1px);background-size:12px 12px' })
            ]);
            var del = st.custom ? h('button', { class: 'Icon_Button Small', title: 'Delete style' }, [icon('trash')]) : null;
            var card = h('button', { class: 'Style_Card' + (s.style === st.id ? ' Active' : '') }, [thumb, h('div', { class: 'Style_Name' }, [h('span', { text: st.name }), st.custom ? h('em', { text: 'custom', style: 'font-size:10px;color:var(--text-dim)' }) : null, del])]);
            card.addEventListener('click', function (e) {
                if (e.target.closest('.Icon_Button')) return;
                s.style = st.id; A.saveSettings(); UI.applyStyle(st.id); editVars = null; buildSettings();
            });
            if (del) del.addEventListener('click', async function () {
                var ok = await UI.choiceDialog('Delete style "' + st.name + '"?', '', [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }]);
                if (!ok) return;
                delete s.customStyles[st.id];
                if (s.style === st.id) { s.style = 'devin-dark'; UI.applyStyle(s.style); }
                A.saveSettings(); buildSettings();
            });
            grid.appendChild(card);
        });
        inner.appendChild(h('div', { class: 'Set_Section' }, [h('h2', { text: 'Styles' }), h('div', { class: 'Set_Card' }, [grid])]));

        // custom style editor
        if (!editVars) { editVars = Object.assign({}, UI.styleVars(s.style)); editName = s.customStyles[s.style] ? s.style : ''; }
        var vg = h('div', { class: 'Var_Grid' }, UI.VARS.map(function (pair) {
            var b = h('button', { style: 'background:' + editVars[pair[0]] + ';color:' + (A.luminance(editVars[pair[0]]) > 0.55 ? '#000' : '#fff'), text: editVars[pair[0]] });
            b.addEventListener('click', function () {
                UI.colorPicker(b, editVars[pair[0]], { instant: true }, function (c) {
                    if (c === 'bylayer') return;
                    editVars[pair[0]] = c;
                    b.style.background = c; b.textContent = c; b.style.color = A.luminance(c) > 0.55 ? '#000' : '#fff';
                    var root = document.documentElement.style; root.setProperty(pair[0], c); A.readCss();
                });
            });
            return h('div', { class: 'Var_Row' }, [h('span', { text: pair[1] }), b]);
        }));
        var nameIn = h('input', { type: 'text', value: editName, placeholder: 'My style' });
        nameIn.addEventListener('keydown', function (e) { e.stopPropagation(); });
        var save = h('button', { class: 'Button Primary', text: 'Save custom style' });
        save.addEventListener('click', function () {
            var n = nameIn.value.trim();
            if (!n) { A.toast('Give your style a name first', 'warn'); nameIn.focus(); return; }
            if (UI.PRESETS[n]) n += ' (custom)';
            s.customStyles[n] = Object.assign({}, editVars);
            s.style = n; A.saveSettings(); UI.applyStyle(n); editName = n; buildSettings();
            A.toast('Saved style "' + n + '"');
        });
        var reset = h('button', { class: 'Button', text: 'Reset to current style' });
        reset.addEventListener('click', function () { editVars = null; UI.applyStyle(s.style); buildSettings(); });
        inner.appendChild(h('div', { class: 'Set_Section' }, [h('h2', { text: 'Custom style (UI color changer)' }), h('div', { class: 'Set_Card' }, [
            h('div', { class: 'Empty_Note', text: 'Tap a color to change it. The whole app updates live. Name it and save it to keep it as your own style.' }), vg,
            setRow('Style name', 'Saved styles appear above with the presets', nameIn),
            h('div', { class: 'Panel_Buttons', style: 'justify-content:flex-end;padding:10px 16px' }, [reset, save])
        ])]));

        inner.appendChild(h('div', { class: 'Set_Section' }, [h('h2', { text: 'Annotation & defaults' }), h('div', { class: 'Set_Card' }, [
            setRow('Text height', 'Default height for new text', numIn('textH', 0.0001)),
            setRow('Dimension text size', 'Text and arrow size for new dimensions', numIn('dimH', 0.0001)),
            setRow('Decimal places', 'Precision for lengths, coordinates and dimensions', numIn('precision', 0, 1)),
            setRow('Linetype scale', 'Scale of dashes for Dashed, Center, Hidden...', numIn('ltscale', 0.0001)),
            setRow('Grip size', 'Size of the blue grips on selected objects', numIn('gripSize', 4, 1))
        ])]));
        var pct = UI.scalePercent(), isAuto = s.uiScale === 'auto';
        var scaleIn = h('input', { type: 'number', min: 50, max: 200, step: 5, value: pct, inputmode: 'numeric', style: 'width:76px' });
        scaleIn.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') scaleIn.blur(); });
        scaleIn.addEventListener('change', function () { var v = parseInt(scaleIn.value, 10); if (v >= 50 && v <= 200) UI.setScale(v); else scaleIn.value = UI.scalePercent(); });
        var scaleRange = h('input', { type: 'range', min: 50, max: 200, step: 5, value: pct, style: 'width:160px;accent-color:var(--accent)' });
        scaleRange.addEventListener('input', function () { scaleIn.value = scaleRange.value; });
        scaleRange.addEventListener('change', function () { UI.setScale(+scaleRange.value); });
        var stepBtn = function (txt, d) { var b = h('button', { class: 'Button', text: txt, style: 'width:34px;padding:0' }); b.addEventListener('click', function () { UI.setScale(Math.max(50, Math.min(200, UI.scalePercent() + d))); }); return b; };
        var autoBtn = h('button', { class: 'Button' + (isAuto ? ' Primary' : ''), text: 'Auto' });
        autoBtn.addEventListener('click', function () { UI.setScale('auto'); });
        var scaleCtl = h('div', { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end' }, [stepBtn('\u2212', -10), scaleRange, stepBtn('+', 10), scaleIn, h('span', { text: '%' }), autoBtn]);
        inner.appendChild(h('div', { class: 'Set_Section' }, [h('h2', { text: 'Interface' }), h('div', { class: 'Set_Card' }, [
            setRow('UI Scale', 'Scales the whole Xuan CAD interface in percent: menus, ribbon, panels and dialogs. 100 is normal size; try 80 to fit more on screen or 125 for bigger buttons. Auto picks a size for this screen' + (isAuto ? ' (now ' + pct + '%).' : '.') + ' Ctrl + / Ctrl \u2212 / Ctrl 0 also work.', scaleCtl),
            setRow('Ribbon', 'AutoCAD style tool ribbon', sw('ribbon', layout)),
            setRow('Command line', 'Floating command line at the bottom of the drawing', sw('cmdline', layout)),
            setRow('Properties panel', 'Right-hand properties palette', sw('right', layout))
        ])]));
        var U = window.EdgeUpdater;
        var chk = h('button', { class: 'Button Primary', text: 'Check for updates' });
        var updNote = h('span', { 'data-note': 'update', text: U ? U.note() : '' });
        chk.addEventListener('click', function () { if (U && !U.reopen()) U.check(true); });
        var updSub = h('span', {}, ['Version ', h('span', { 'data-version': '', text: U ? U.versionText() : A.version }), h('br'), updNote]);
        inner.appendChild(h('div', { class: 'Set_Section' }, [h('h2', { text: 'Updates' }), h('div', { class: 'Set_Card' }, [
            h('div', { class: 'Set_Row' }, [h('div', { class: 'Set_Label' }, [h('b', { text: 'Xuan CAD updates' }), updSub]), chk]),
            h('div', { class: 'Empty_Note', text: 'Xuan CAD checks for new features every time it starts and asks before updating. New versions come through Google Play (or from GitHub for copies installed from an APK).' })
        ])]));
        var about = h('div', { class: 'Set_Card' }, [setRow('Xuan CAD ' + A.version, 'A Sozin-X app \u00b7 sozin-x.com \u00b7 Files: ' + A.files.where(), h('span', { 'data-icon': 'cube', html: I.cube, style: 'width:26px' }))]);
        inner.appendChild(h('div', { class: 'Set_Section' }, [h('h2', { text: 'About' }), about]));
        pg.appendChild(inner);
    }

    // ================= layout toggles =================
    UI.full = null; // full screen: null, 'hide' (only the drawing) or 'ribbon' (with a slim ribbon: tabs and small icons). Not kept for the next start
    function noRibbon() { return A.tab === 'settings' || (UI.full ? UI.full === 'hide' : !A.settings.ribbon); }
    // full screen has no side panels, so Properties, the side panel and Xuan AI open as windows: the same panels, moved into them.
    // Windows and the bar of panel buttons can be dragged anywhere, and stick to an edge or corner when they come near one.
    var propsOpen = false, sideOpen = false, aiOpen = false;
    function propsShown() { return UI.full ? propsOpen : A.settings.right; }
    var SNAP = 28, floats = {};
    function floating(key, opts) { // key: where its place is kept in the settings
        var el = $(opts.el), handle = $(opts.handle), drag = null;
        var F = floats[key] = {};
        // the room there is. A bar can also sit in the slim ribbon's row of tabs, between the last tab and the buttons on the right
        var room = function () {
            var area = el.parentNode, tools = $('#fullTools'), rib = UI.full === 'ribbon' ? $('#ribbon').offsetHeight : UI.full ? 0 : $('#viewport').offsetTop, r = { w: area.clientWidth, h: area.clientHeight, top: rib };
            r.tools = UI.full ? r.w - tools.offsetLeft : 0; r.toolsH = rib || !UI.full ? 0 : tools.offsetTop + tools.offsetHeight + 6;
            if (opts.bar && rib) {
                var last = $('#ribbonTabs').lastElementChild, k = UI.zoom || 1;
                r.rowX = (last.getBoundingClientRect().right - area.getBoundingClientRect().left) / k + 10; r.rowEnd = r.w - r.tools - 10; r.rowH = $('#ribbonTabs').offsetHeight;
            }
            return r;
        };
        F.place = function () {
            var at = A.settings[key] || opts.start, r = room(), dx = at.dx, dy = at.dy;
            if (opts.bar) el.classList.toggle('Vertical', !!dx && !dy);
            var w = el.offsetWidth, hh = el.offsetHeight, row = opts.bar && dy === 'top' && r.rowX != null && r.rowEnd - r.rowX >= w;
            var x = dx === 'left' ? 0 : dx === 'right' ? r.w - w : dx === 'mid' ? (r.w - w) / 2 : at.x || 0;
            x = Math.max(0, Math.min(r.w - w, x));
            if (row) x = Math.max(r.rowX, Math.min(r.rowEnd - w, x));
            var top = row ? Math.max(0, (r.rowH - hh) / 2) : x + w > r.w - r.tools - 4 ? Math.max(r.top, r.toolsH) : r.top; // never under the buttons at the top right
            var y = dy === 'top' ? top : dy === 'bottom' ? r.h - hh : Math.max(top, Math.min(r.h - (opts.bar ? hh : Math.min(hh, 160)), at.y || 0));
            el.classList.toggle('In_Row', !!row);
            ['left', 'right'].forEach(function (d) { el.classList.toggle('Dock_' + d, dx === d && !row); });
            ['top', 'bottom'].forEach(function (d) { el.classList.toggle('Dock_' + d, dy === d && !row); });
            el.style.left = x + 'px';
            // a window that sticks to the bottom grows upward when its content changes
            el.style.top = dy === 'bottom' ? 'auto' : y + 'px'; el.style.bottom = dy === 'bottom' ? '0' : 'auto';
            if (!opts.bar) el.style.maxHeight = Math.max(120, Math.min(opts.tall ? r.h : 600, dy === 'bottom' ? r.h - top : r.h - y)) + 'px';
        };
        handle.addEventListener('pointerdown', function (e) {
            if ((!UI.full && !opts.always) || e.target.closest(opts.bar ? '.Activity_Button' : 'button') || (e.button && e.pointerType === 'mouse')) return;
            e.preventDefault(); handle.setPointerCapture(e.pointerId); handle.classList.add('Drag');
            var k = UI.zoom || 1, b = el.getBoundingClientRect(), a = el.parentNode.getBoundingClientRect();
            drag = { x: e.clientX, y: e.clientY, left: (b.left - a.left) / k, top: (b.top - a.top) / k, h: el.offsetHeight, moved: false };
        });
        handle.addEventListener('pointermove', function (e) {
            if (!drag) return;
            var k = UI.zoom || 1, r = room(), mx = (e.clientX - drag.x) / k, my = (e.clientY - drag.y) / k;
            if (!drag.moved && Math.hypot(mx, my) < 4) return;
            drag.moved = true;
            var box = el.parentNode.getBoundingClientRect(), w = el.offsetWidth, hh = opts.bar ? el.offsetHeight : drag.h, x = drag.left + mx, y = drag.top + my, px = (e.clientX - box.left) / k, py = (e.clientY - box.top) / k;
            var at = { x: Math.round(x), y: Math.round(y) };
            // a bar that is standing up is narrower than when it lies down, so let the finger decide too
            if (x < SNAP || (opts.bar && px < SNAP)) at.dx = 'left'; else if (x + w > r.w - SNAP || (opts.bar && px > r.w - SNAP)) at.dx = 'right';
            if (y < r.top + SNAP) at.dy = 'top'; else if (Math.abs(y + hh - r.h) < SNAP || py > r.h - SNAP * 2) at.dy = 'bottom'; // lower than that, a tall window gets shorter instead
            A.settings[key] = at; F.place();
        });
        var end = function () { if (!drag) return; drag = null; handle.classList.remove('Drag'); A.saveSettings(); };
        handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
        return F;
    }
    function placeFloats() {
        if (snapOpen) floats.snapAt.place();
        if (unitsOpen) floats.unitsAt.place();
        if (!UI.full) return;
        if (!$('#fullBar').hidden) floats.barAt.place();
        if (propsOpen) floats.propsAt.place();
        if (sideOpen) floats.sideAt.place();
        if (aiOpen) floats.aiAt.place();
    }
    function showWindows() {
        var full = !!UI.full, move = function (x, home) { if (x.parentNode !== home) home.appendChild(x); };
        if (!full) propsOpen = sideOpen = aiOpen = false;
        move($('#propsBody'), propsOpen ? $('#propsWindow') : $('.Right_Top'));
        [$('#sideHeader'), $('#sideBody')].forEach(function (x) { move(x, sideOpen ? $('#sideWindow') : $('#side')); });
        move($('#aiPanel'), aiOpen ? $('#aiWindow') : $('#right'));
        $('#propsWindow').hidden = !propsOpen; $('#sideWindow').hidden = !sideOpen; $('#aiWindow').hidden = !aiOpen;
        $('#fullBar').hidden = !full || !A.settings.fullBar;
        [['#fullProps', propsOpen], ['#fullBarBtn', A.settings.fullBar]].forEach(function (x) { $(x[0]).classList.toggle('On', x[1]); $(x[0]).setAttribute('aria-expanded', String(!!x[1])); });
        $$('#fullBar [data-act=show-ai]').forEach(function (b) { b.classList.toggle('On', aiOpen); });
        placeFloats();
    }
    UI.propsWindow = function (on) { propsOpen = !!UI.full && (on == null ? !propsOpen : on); showWindows(); renderProps(); placeFloats(); return propsOpen; };
    UI.sideWindow = function (name) { sideOpen = !!UI.full && !!name; if (name) A.settings.side = name; A.saveSettings(); showWindows(); renderSide(); placeFloats(); };
    // Android's back button: closes the last window, true when there was one
    UI.closeWindow = function () { if (aiOpen) aiOpen = false; else if (sideOpen) sideOpen = false; else if (propsOpen) propsOpen = false; else return false; layout(); return true; };
    function bindWindows() {
        floating('propsAt', { el: '#propsWindow', handle: '#propsHandle', start: { dx: 'right', dy: 'top' } });
        floating('sideAt', { el: '#sideWindow', handle: '#sideHeader', start: { dx: 'left', dy: 'top' } });
        floating('aiAt', { el: '#aiWindow', handle: '#aiHeader', start: { dx: 'right', dy: 'bottom' }, tall: true });
        floating('barAt', { el: '#fullBar', handle: '#fullBar', start: { dx: 'mid', dy: 'top' }, bar: true });
        floating('snapAt', { el: '#snapWindow', handle: '#snapHandle', start: { dx: 'right', dy: 'bottom' }, always: true, tall: true });
        floating('unitsAt', { el: '#unitsWindow', handle: '#unitsHandle', start: { dx: 'right', dy: 'bottom' }, always: true, tall: true });
        $('#unitsClose').addEventListener('click', function () { UI.drawingUnits(false); });
        $('#snapClose').addEventListener('click', function () { UI.snapSettings(false); });
        $('#fullProps').addEventListener('click', function () { UI.propsWindow(); });
        $('#fullBarBtn').addEventListener('click', function () { A.settings.fullBar = !A.settings.fullBar; A.saveSettings(); showWindows(); });
        $('#propsClose').addEventListener('click', function () { UI.propsWindow(false); });
        $('#sideClose').addEventListener('click', function () { UI.sideWindow(null); });
        window.addEventListener('resize', function () { setTimeout(placeFloats, 300); }); // after the UI Scale has settled
    }

    // ================= Drawing Units and Snap Settings windows =================
    var snapOpen = false, snapSync = [], unitsOpen = false, unitsSync = [];
    UI.snapSettings = function (on) {
        snapOpen = on == null ? !snapOpen : on;
        if (snapOpen && unitsOpen) UI.drawingUnits(false);
        if (snapOpen && A.tab === 'settings') { UI.settingsOpen = false; A.tab = 'doc'; showCenter(); }
        var w = $('#snapWindow'); w.hidden = !snapOpen;
        if (snapOpen) { if (!snapSync.length) buildSnap(); syncSnap(); floats.snapAt.place(); }
        buildStatus();
    };
    UI.snapSettingsOpen = function () { return snapOpen; };
    UI.drawingUnits = function (on) {
        unitsOpen = on == null ? !unitsOpen : on;
        if (unitsOpen && snapOpen) UI.snapSettings(false);
        if (unitsOpen && A.tab === 'settings') { UI.settingsOpen = false; A.tab = 'doc'; showCenter(); }
        $('#unitsWindow').hidden = !unitsOpen;
        if (unitsOpen) { if (!unitsSync.length) buildUnits(); syncSnap(); floats.unitsAt.place(); }
        buildStatus();
    };
    UI.drawingUnitsOpen = function () { return unitsOpen; };
    function syncSnap() { (snapOpen ? snapSync : unitsOpen ? unitsSync : []).forEach(function (f) { f(); }); }
    function unitsChanged() { A.saveSettings(); buildRibbon(); renderProps(); renderPrompt(); A.redraw(); }
    // what both windows are made of. sync: gets a function for each control that shows the current setting
    function settingsKit(body, sync) {
        var s = A.settings, un = A.units;
        var keep = function (e) { e.stopPropagation(); if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); };
        body.addEventListener('keydown', keep);
        var row = function (label, ctl, cls) { return h('div', { class: 'Snap_Row' + (cls ? ' ' + cls : '') }, [h('label', { text: label }), h('div', { class: 'Snap_Ctl' }, [].concat(ctl))]); };
        var part = function (title, rows) { body.appendChild(h('div', { class: 'Snap_Part' }, [h('h4', { text: title })].concat(rows))); };
        var pick = function (label, list, get, set) { // list(): [[value, words], ...]
            var el = h('select', { 'aria-label': label }), was = '';
            el.addEventListener('change', function () { set(el.value); unitsChanged(); });
            sync.push(function () {
                var l = list(), k = JSON.stringify(l);
                if (k !== was) { was = k; el.innerHTML = ''; l.forEach(function (o) { el.appendChild(h('option', { value: String(o[0]), text: o[1] })); }); }
                el.value = String(get()); el.disabled = l.length < 2;
            });
            return el;
        };
        var flip = function (key, label) {
            var b = h('button', { class: 'Switch', role: 'switch', 'aria-label': label });
            b.addEventListener('click', function () { s[key] = !s[key]; if (key === 'snapEqual') s.snapY = s.snapSpacing; A.saveSettings(); A.redraw(); });
            sync.push(function () { b.classList.toggle('On', !!s[key]); b.setAttribute('aria-checked', String(!!s[key])); });
            return b;
        };
        // a length: the number, and the unit it counts in. Choosing another unit keeps the number: 1 in becomes 1 ft
        var length = function (label, unitKey, get, set, off) {
            var i = h('input', { type: 'text', 'aria-label': label });
            i.addEventListener('focus', function () { i.select(); });
            i.addEventListener('change', function () { var v = un.parse(i.value, s[unitKey]); if (v > 0) set(v); A.saveSettings(); A.redraw(); });
            sync.push(function () { i.value = un.inUnit(get(), s[unitKey]); i.inputMode = un.imperial() ? 'text' : 'decimal'; i.disabled = !!(off && off()); });
            return i;
        };
        var unitOf = function (label, unitKey, keys) {
            return pick(label, function () { return un.LIST[s.system].map(function (u) { return [u, un.NAMES[u].toLowerCase()]; }); }, function () { return s[unitKey]; }, function (u) {
                var k = un.MM[u] / un.MM[s[unitKey]]; keys.forEach(function (x) { s[x] *= k; }); s[unitKey] = u;
            });
        };

        // units
        var seg = h('div', { class: 'Snap_Seg', role: 'group', 'aria-label': 'Units' }, [['imperial', 'Imperial'], ['metric', 'Metric']].map(function (o) {
            var b = h('button', { text: o[1] });
            b.addEventListener('click', function () { un.setSystem(o[0]); unitsChanged(); });
            sync.push(function () { b.classList.toggle('On', s.system === o[0]); b.setAttribute('aria-pressed', String(s.system === o[0])); });
            return b;
        }));
        var type = pick('Type', function () { return Object.keys(un.TYPES).map(function (k) { return [k, un.TYPES[k]]; }); }, function () { return s.lenType; }, un.setType);
        var shown = pick('Show lengths in', function () { return un.feet() ? [['x', 'Feet and inches']] : un.LIST[s.system].map(function (u) { return [u, un.NAMES[u]]; }); }, function () { return un.feet() ? 'x' : s.lenUnit; }, function (u) { s.lenUnit = u; });
        var precision = pick('Precision', function () {
                if (un.fractions()) return [1, 2, 4, 8, 16, 32, 64].map(function (d) { return [d, d === 1 ? 'Whole' : '1/' + d]; });
                return [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (d) { return [d, (0).toFixed(d) + (s.lenType === 'scientific' ? 'E+01' : '')]; });
            }, function () { return un.fractions() ? s.fracDen : s.precision; }, function (v) { if (un.fractions()) s.fracDen = +v; else s.precision = +v; });
        var sample = h('b', { class: 'Snap_Sample' });
        sync.push(function () { sample.textContent = E.len(un.imperial() ? 18.75 * 25.4 : 1234.5) + (un.feet() ? '' : ' ' + un.unit()); });
        return { row: row, part: part, pick: pick, flip: flip, length: length, unitOf: unitOf, seg: seg, type: type, shown: shown, precision: precision, sample: sample };
    }
    // ---------- snap presets: saved in Snap Settings, one tap in the corner of the drawing ----------
    var PRESETS_MAX = 10;
    function presetOn(x) { var s = A.settings; return s.lenSnap && s.system === x.system && Math.abs(s.lenSnapStep - x.mm) < 1e-9; }
    function usePreset(x) { // tapping the one in use turns length snapping off
        var s = A.settings, on = !presetOn(x), other = s.system !== x.system;
        if (on && other) { A.units.setSystem(x.system); s.lenType = x.type; s.lenUnit = x.unit; } // a 5mm preset brings Metric back, 1/8in Imperial
        if (on) s.lenSnapStep = x.mm;
        s.lenSnap = on;
        if (on && other) unitsChanged(); else { A.saveSettings(); A.redraw(); }
    }
    function presetBox(x) {
        var on = presetOn(x), b = h('button', { class: 'Snap_Preset' + (on ? ' On' : ''), text: x.tag, title: on ? 'Stop snapping to ' + x.tag : 'Snap to a grid of ' + x.tag, 'aria-pressed': String(on) });
        b.addEventListener('click', function () { usePreset(x); });
        return b;
    }
    function showPresets() {
        var bar = $('#snapPresets'), list = A.settings.lenPresets, x = bar.scrollLeft;
        bar.innerHTML = ''; bar.hidden = !list.length;
        list.forEach(function (p) { bar.appendChild(presetBox(p)); });
        bar.scrollLeft = x;
    }
    function placePresets() { // right of the command bar, which gets shorter for them; on their own when it is hidden
        (A.settings.cmdline ? $('#cmdBar') : $('#viewport')).appendChild($('#snapPresets'));
    }

    // like SketchUp's: the units, and how lengths are written
    function buildUnits() {
        var s = A.settings, un = A.units, K = settingsKit($('#unitsBody'), unitsSync);
        K.part('System', [K.seg]);
        var list = h('div', { class: 'Units_Types', role: 'radiogroup', 'aria-label': 'Format' });
        ['architectural', 'decimal', 'engineering', 'fractional', 'scientific'].forEach(function (t) {
            var eg = h('span'), b = h('button', { role: 'radio' }, [h('i'), h('b', { text: un.TYPES[t] }), eg]);
            b.addEventListener('click', function () { un.setType(t); unitsChanged(); });
            unitsSync.push(function () {
                var on = s.lenType === t, was = s.lenType, feet = t === 'architectural' || t === 'engineering';
                s.lenType = t; eg.textContent = E.len(un.imperial() || feet ? 18.75 * 25.4 : 1234.5) + (feet ? '' : ' ' + un.unit()); s.lenType = was; // an example of each
                b.classList.toggle('On', on); b.setAttribute('aria-checked', String(on));
            });
            list.appendChild(b);
        });
        K.part('Format', [list, K.row('Show lengths in', K.shown), K.row('Precision', K.precision)]);
    }
    // the length that drawing snaps to, and its presets: the last part of Snap Settings
    function buildLengthSnap(K) {
        var s = A.settings, un = A.units;
        var on = K.flip('lenSnap', 'Length snapping'), i = h('input', { type: 'text', 'aria-label': 'Snap to the nearest', autocomplete: 'off', spellcheck: 'false' }), note = h('p', { class: 'Units_Note', role: 'status' }), bad = false, refused = false, told = '';
        i.addEventListener('focus', function () { i.select(); });
        i.addEventListener('change', function () { // typed in the chosen units and format; other units work with their name, like 2cm
            var v = un.parse(i.value);
            bad = refused = !(v >= 0.001);
            if (!bad) { s.lenSnapStep = v; s.lenSnap = true; }
            A.saveSettings(); A.redraw();
        });
        snapSync.push(function () {
            var L = s.lenSnapStep, u = un.feet() ? '' : ' ' + un.unit();
            i.value = un.short(L); i.inputMode = un.imperial() ? 'text' : 'decimal';
            note.classList.toggle('Bad', bad);
            note.textContent = bad ? 'That is not a length. Try ' + (un.feet() ? '1/2", 6" or 1\'' : un.imperial() ? '1/2, 0.25 or 1ft' : '5, 2.5 or 1cm') + '.'
                : s.lenSnap ? 'Points land on the grid at ' + [1, 2, 3].map(function (n) { return un.short(L * n); }).join(', ') + '\u2026' + u + (s.presetDots ? ', shown as blue dots.' : '.') : 'Off: points are free. Type a value to turn it on.';
            bad = false;
            if (told) { note.textContent = told; told = ''; }
        });
        var save = h('button', { class: 'Button Primary', text: 'Save preset' }), saved = h('div', { class: 'Units_Presets' });
        save.addEventListener('click', function () {
            if (refused) { refused = false; return; } // what was typed is not a length: the message says so, and nothing is saved
            var L = s.lenSnapStep, tag = un.tag(L), list = s.lenPresets;
            if (list.some(function (x) { return x.system === s.system && Math.abs(x.mm - L) < 1e-9; })) told = tag + ' is already saved.';
            else if (list.length >= PRESETS_MAX) told = 'You can keep ' + PRESETS_MAX + ' presets. Remove one first.';
            else {
                s.lenPresets = list.concat({ mm: L, tag: tag, system: s.system, type: s.lenType, unit: s.lenUnit }); s.lenSnap = true;
                told = tag + ' saved. Tap its box next to the command bar.';
            }
            A.saveSettings(); A.redraw(); note.scrollIntoView({ block: 'nearest' });
        });
        i.addEventListener('input', function () { refused = false; });
        snapSync.push(function () {
            saved.innerHTML = '';
            s.lenPresets.forEach(function (x) {
                var del = h('button', { class: 'Units_Remove', title: 'Remove ' + x.tag, 'aria-label': 'Remove ' + x.tag }, [icon('close')]);
                del.addEventListener('click', function () { s.lenPresets = s.lenPresets.filter(function (y) { return y !== x; }); A.saveSettings(); });
                saved.appendChild(h('div', {}, [presetBox(x), del]));
            });
        });
        K.part('Snap to the nearest', [K.row('Length snapping', on), K.row('Snap to the nearest', [i, unitTag()]), save, note, saved]);
        function unitTag() { var t = h('span', { class: 'Units_Tag' }); snapSync.push(function () { t.textContent = un.label(); }); return t; }
    }
    function buildSnap() {
        var s = A.settings, un = A.units, K = settingsKit($('#snapBody'), snapSync), row = K.row, part = K.part, flip = K.flip, length = K.length, unitOf = K.unitOf;
        part('Units', [row('System', K.seg), row('Type', K.type), row('Show lengths in', K.shown), row('Precision', K.precision), row('Example', K.sample)]);

        // grid lines
        var count = h('input', { type: 'number', min: 1, max: 100, step: 1, inputmode: 'numeric', 'aria-label': 'Minor squares in a major square' });
        count.addEventListener('change', function () { // the major square keeps its size and is divided again
            var n = Math.round(+count.value), major = s.gridSpacing * s.gridMajor;
            if (n >= 1 && n <= 100) { s.gridMajor = n; s.gridSpacing = major / n; }
            A.saveSettings(); A.redraw();
        });
        snapSync.push(function () { count.value = s.gridMajor; });
        var view = h('canvas', { class: 'Snap_View', 'aria-hidden': 'true' });
        part('Grid lines', [view, row('Show grid (F7)', flip('grid', 'Show grid')),
            row('Major square', length('Major square', 'gridUnit', function () { return s.gridSpacing * s.gridMajor; }, function (v) { s.gridSpacing = v / s.gridMajor; })),
            row('Minor squares in it', count),
            row('Minor square', length('Minor square', 'gridUnit', function () { return s.gridSpacing; }, function (v) { s.gridSpacing = v; })),
            row('Grid unit', unitOf('Grid unit', 'gridUnit', ['gridSpacing'])),
            row('Major lines', flip('gridMajorOn', 'Major lines')), row('Minor lines', flip('gridMinorOn', 'Minor lines'))]);

        // snap
        var chips = h('div', { class: 'Snap_Chips' }), chipsFor = '';
        var chip = function (label, mm, unit) {
            var b = h('button', { class: 'Button', text: label });
            b.addEventListener('click', function () { s.snapSpacing = s.snapY = mm == null ? s.gridSpacing : mm; s.snapUnit = unit || s.gridUnit; s.snapEqual = true; s.snap = true; A.saveSettings(); A.redraw(); });
            b.dataset.mm = mm == null ? '' : mm; chips.appendChild(b);
        };
        snapSync.push(function () {
            if (chipsFor !== s.system) {
                chipsFor = s.system; chips.innerHTML = '';
                (un.imperial() ? [['1/16 in', 25.4 / 16, 'in'], ['1/8 in', 3.175, 'in'], ['1/4 in', 6.35, 'in'], ['1/2 in', 12.7, 'in'], ['1 in', 25.4, 'in'], ['1 ft', 304.8, 'ft'], ['1 yd', 914.4, 'yd']]
                    : [['1 mm', 1, 'mm'], ['5 mm', 5, 'mm'], ['1 cm', 10, 'cm'], ['5 cm', 50, 'cm'], ['10 cm', 100, 'cm'], ['50 cm', 500, 'cm'], ['1 m', 1000, 'm']]).forEach(function (x) { chip(x[0], x[1], x[2]); });
                chip('Same as grid', null, '');
            }
            Array.prototype.forEach.call(chips.children, function (b) { b.classList.toggle('Primary', !!b.dataset.mm && s.snap && s.snapEqual && Math.abs(b.dataset.mm - s.snapSpacing) < 1e-9); });
        });
        part('Snap', [row('Snap on (F9)', flip('snap', 'Snap on')), row('Snap to the nearest', chips, 'Tall'),
            row('Snap spacing X', length('Snap spacing X', 'snapUnit', function () { return s.snapSpacing; }, function (v) { s.snapSpacing = v; if (s.snapEqual) s.snapY = v; })),
            row('Snap spacing Y', length('Snap spacing Y', 'snapUnit', function () { return s.snapEqual ? s.snapSpacing : s.snapY; }, function (v) { s.snapY = v; }, function () { return s.snapEqual; })),
            row('Snap unit', unitOf('Snap unit', 'snapUnit', ['snapSpacing', 'snapY'])),
            row('Equal X and Y', flip('snapEqual', 'Equal X and Y spacing'))]);
        buildLengthSnap(K);
        snapSync.push(function () { drawSnapView(view); });
    }
    function drawSnapView(cv) { // a little over two major squares, with the snap points as dots
        var s = A.settings, w = cv.clientWidth, hh = cv.clientHeight, r = 2; if (!w) return;
        cv.width = w * r; cv.height = hh * r;
        var c = cv.getContext('2d'), major = s.gridSpacing * s.gridMajor, k = w / (major * 2.4), ox = w * 0.1, oy = hh * 0.86;
        c.scale(r, r);
        var line = function (step, color) {
            if (step * k < 2) return;
            c.beginPath(); c.strokeStyle = color; c.lineWidth = 1;
            for (var i = Math.ceil(-ox / k / step); ox + i * step * k <= w; i++) { var x = Math.round(ox + i * step * k) + 0.5; c.moveTo(x, 0); c.lineTo(x, hh); }
            for (var j = Math.ceil((oy - hh) / k / step); oy - j * step * k >= 0; j++) { var y = Math.round(oy - j * step * k) + 0.5; c.moveTo(0, y); c.lineTo(w, y); }
            c.stroke();
        };
        c.globalAlpha = 0.12; if (s.grid && s.gridMinorOn) line(s.gridSpacing, A.css['--text']);
        c.globalAlpha = 0.4; if (s.grid && s.gridMajorOn) line(major, A.css['--text']); else if (s.grid && s.gridMinorOn) { c.globalAlpha = 0.12; line(major, A.css['--text']); }
        c.globalAlpha = 1;
        var gx = s.snapSpacing * k, gy = (s.snapEqual ? s.snapSpacing : s.snapY) * k;
        if (s.snap && gx >= 9 && gy >= 9) {
            c.fillStyle = '#2ee66b';
            for (var a = Math.ceil(-ox / gx); ox + a * gx <= w; a++) for (var b = Math.ceil((oy - hh) / gy); oy - b * gy >= 0; b++) c.fillRect(ox + a * gx - 1, oy - b * gy - 1, 2.5, 2.5);
        }
    }
    UI.leaveFull = function () { UI.full = null; layout(); };
    UI.fullScreen = function () {
        if (UI.full) { UI.leaveFull(); return; }
        if ($('.Full_Ask')) return;
        var back, pick = function (mode) { back.remove(); if (mode) { UI.closePopups(); if (A.tab === 'settings') { A.tab = 'doc'; showCenter(); } UI.full = mode; layout(); } };
        var card = function (mode, ic, name, text) { return h('button', { class: 'Full_Card', onclick: function () { pick(mode); } }, [icon(ic), h('b', { text: name }), h('span', { text: text })]); };
        back = h('div', { class: 'Modal_Back Full_Ask' }, [h('div', { class: 'Modal', role: 'dialog', 'aria-label': 'Full screen' }, [
            h('h3', { text: 'Full screen' }), h('p', { text: 'What should happen to the toolbar?' }),
            h('div', { class: 'Full_Cards' }, [card('hide', 'fullscreen', 'Hide the toolbar', 'Only the drawing'), card('ribbon', 'slimribbon', 'Slim ribbon', 'Tabs with small icons')]),
            h('div', { class: 'Modal_Buttons' }, [h('button', { class: 'Button', text: 'Cancel', onclick: function () { pick(null); } })])
        ])]);
        back.addEventListener('pointerdown', function (e) { if (e.target === back) pick(null); });
        back.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') pick(null); });
        layer().appendChild(back);
        back.querySelector('.Full_Card').focus();
    };
    UI.toggle = function (key) {
        if (UI.full && (key === 'ribbon' || key === 'right')) { A.settings[key] = true; UI.full = null; A.saveSettings(); layout(); return; } // asking for a panel brings the panels back
        A.settings[key] = !A.settings[key]; A.saveSettings(); layout(); };
    function layout() {
        var s = A.settings;
        $('#side').hidden = !s.side;
        $('#right').hidden = !s.right;
        $('#ribbon').hidden = noRibbon();
        document.body.classList.toggle('Full', !!UI.full);
        document.body.classList.toggle('Full_Ribbon', UI.full === 'ribbon');
        $('#fullTools').hidden = !UI.full;
        showWindows();
        $('#cmdline').hidden = !s.cmdline;
        placePresets();
        $$('[data-act=toggle-ribbon]').forEach(function (b) { b.classList.toggle('On', s.ribbon); });
        $$('[data-act=toggle-right]').forEach(function (b) { b.classList.toggle('On', s.right); });
        $$('[data-act=toggle-side]').forEach(function (b) { b.classList.toggle('On', !!s.side); });
        renderSide(); renderProps(); applyAI(); placeFloats();
        setTimeout(A.resize, 0);
    }
    UI.layout = layout;

    // ================= command search (Ctrl+P) =================
    function searchList() {
        var out = [];
        Object.keys(MENUS).forEach(function (m) { MENUS[m].forEach(function (it) {
            if (it === '-') return;
            if (Array.isArray(it)) out.push({ cmd: it[0], label: it[1], icon: it[2], group: m });
            else out.push({ cmd: it.cmd, fn: it.fn, label: it.label, icon: it.icon, group: m });
        }); });
        out.push({ fn: UI.openSettings, label: 'Settings & styles', icon: 'settings', group: 'App' });
        return out;
    }
    function bindSearch() {
        var inp = $('#cmdSearchInput'), res = $('#searchResults'), active = 0, items = [];
        var render = function () {
            var q = inp.value.trim().toLowerCase();
            items = searchList().filter(function (x) {
                if (!q) return true;
                var als = Object.keys(A.aliases).filter(function (k) { return A.aliases[k] === x.cmd; }).join(' ').toLowerCase();
                return x.label.toLowerCase().indexOf(q) >= 0 || (x.cmd || '').toLowerCase().indexOf(q) >= 0 || (' ' + als + ' ').indexOf(' ' + q) >= 0;
            }).slice(0, 14);
            res.innerHTML = '';
            items.forEach(function (x, i) {
                var r = h('div', { class: 'Search_Row' + (i === active ? ' Active' : '') }, [icon(x.icon || 'search'), h('b', { text: x.label }), h('span', { class: 'Dim', text: x.cmd || x.group })]);
                r.addEventListener('pointerdown', function (e) { e.preventDefault(); go(x); });
                res.appendChild(r);
            });
            res.classList.toggle('Open', items.length > 0);
        };
        var go = function (x) { inp.value = ''; inp.blur(); res.classList.remove('Open'); if (x.cmd) A.run(x.cmd); else if (x.fn) x.fn(); };
        inp.addEventListener('focus', function () { active = 0; render(); });
        inp.addEventListener('input', function () { active = 0; render(); });
        inp.addEventListener('blur', function () { setTimeout(function () { res.classList.remove('Open'); }, 150); });
        inp.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (e.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); render(); e.preventDefault(); }
            else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); render(); e.preventDefault(); }
            else if (e.key === 'Enter') { if (items[active]) go(items[active]); }
            else if (e.key === 'Escape') { inp.value = ''; inp.blur(); }
        });
        UI.focusSearch = function () { inp.focus(); };
    }

    // ================= keyboard =================
    function globalKeys(e) {
        var k = e.key, ctrl = e.ctrlKey || e.metaKey;
        if (k === 'F7') { e.preventDefault(); A.run('GRID'); return true; }
        if (k === 'F8') { e.preventDefault(); A.run('ORTHO'); return true; }
        if (k === 'F10') { e.preventDefault(); A.run('AXISNEAR'); return true; }
        if (k === 'F9') { e.preventDefault(); A.run('SNAP'); return true; }
        if (k === 'F3') { e.preventDefault(); A.run('OSNAP'); return true; }
        if (k === 'F11') { e.preventDefault(); UI.fullScreen(); return true; }
        if (k === 'F1') { e.preventDefault(); UI.setSide('commands'); return true; }
        return false;
    }
    document.addEventListener('keydown', function (e) {
        if (document.body.classList.contains('Chem_Open')) return; // the Chemistry window has its own keys
        if (e.target.closest && e.target.closest('input, textarea, select, .Modal')) return;
        if (globalKeys(e)) return;
        var k = e.key, ctrl = e.ctrlKey || e.metaKey;
        if (ctrl) {
            if (k === '=' || k === '+') { e.preventDefault(); A.run('UISCALEUP'); return; }
            if (k === '-') { e.preventDefault(); A.run('UISCALEDOWN'); return; }
            if (k === '0') { e.preventDefault(); A.run('UISCALERESET'); return; }
            var map = { z: 'UNDO', y: 'REDO', s: e.shiftKey ? 'SAVEAS' : 'SAVE', o: 'OPEN', n: 'NEW', a: 'SELECTALL', x: 'CUTCLIP', c: 'COPYCLIP', v: 'PASTECLIP', w: 'CLOSE', p: '@search' };
            var c = map[k.toLowerCase()];
            if (c) { e.preventDefault(); if (c === '@search') UI.focusSearch(); else A.run(c); }
            return;
        }
        if (k === 'Escape') { if (!A.cmd && document.querySelector('#popups .Context')) { UI.closePopups(); return; } A.cancel(); UI.closePopups(); return; }
        if (k === 'Delete' || k === 'Backspace') { if (!A.cmd && (A.doc.sel.length || (A.three && A.three.any()))) { e.preventDefault(); A.run('ERASE'); } return; }
        if (k === 'Enter' || k === ' ') { e.preventDefault(); if (k === ' ') A.spaceDown = true; A.submit(''); return; }
        if (k.length === 1 && !e.altKey && A.settings.cmdline) {
            // like AutoCAD: typing anywhere goes to the command line
            var inp = $('#cmdInput');
            inp.focus();
        }
    });
    document.addEventListener('keyup', function (e) { if (e.key === ' ') A.spaceDown = false; });

    UI.tips = function () {
        UI.choiceDialog('Touch & keyboard tips', 'One finger: tap to pick points and select. Drag on empty space for a selection window (left to right = window, right to left = crossing). Two fingers: pinch to zoom, drag to pan. Tap a blue grip to stretch it. Type commands (L, C, TR...) and coordinates (10,20  @5,0  @25<45) in the command line. Enter repeats the last command; Esc cancels. Mouse: right click an object for Cut, Copy, Paste, Group and Ungroup; during a command, right click is Enter. F3 osnap, F7 grid, F8 ortho, F9 snap.', [{ label: 'Got it', value: true, primary: true }]);
    };
    UI.about = function () {
        UI.choiceDialog('Xuan CAD ' + A.version, 'CAD built for engineering, from Sozin-X (sozin-x.com). 2D drafting with AutoCAD style tools, layers and DXF exchange. Advanced AI features are on the way.', [{ label: 'Close', value: true, primary: true }]);
    };

    // ================= app commands =================
    A.define('NEW', ['QNEW'], function () { A.newDoc(); showCenter(); A.log('New drawing ' + A.doc.name); }, { instant: true });
    A.define('OPEN', [], function () { A.files.openDevice(); }, { instant: true });
    A.define('SAVE', ['QSAVE'], function () { A.files.save(false).then(function () { buildTabs(); renderSide(); }); }, { instant: true });
    A.define('SAVEAS', [], function () { A.files.save(true).then(function () { buildTabs(); renderSide(); }); }, { instant: true });
    A.define('EXPORTDXF', ['DXFOUT'], function () { A.files.exportDXF(); }, { instant: true, label: 'Export DXF' });
    A.define('EXPORTPNG', ['PNGOUT'], function () { A.files.exportPNG(); }, { instant: true, label: 'Export PNG' });
    A.define('SHARE', [], function () { A.files.share(); }, { instant: true });
    A.define('CLOSE', [], function () { UI.closeDoc(A.doc); }, { instant: true });
    A.define('SETTINGS', ['OPTIONS', 'OP', 'STYLES'], function () { UI.openSettings(); }, { instant: true });
    A.define('LAYER', ['LA'], function () { UI.setSide('layers'); }, { instant: true, label: 'Layer Properties' });
    A.define('HELP', ['?'], function () { UI.setSide('commands'); }, { instant: true });

    // ================= wiring =================
    function hydrateIcons(root) { $$('[data-icon]', root).forEach(function (el) { if (!el.firstChild || el.dataset.icon !== el.dataset.done) { el.innerHTML = I[el.dataset.icon] || ''; el.dataset.done = el.dataset.icon; } }); }
    function init() {
        hydrateIcons(document);
        UI.applyScale();
        if (A.settings.side === 'ai') A.settings.side = null;
        window.addEventListener('resize', function () { clearTimeout(init.rt); init.rt = setTimeout(function () { if (A.settings.uiScale === 'auto') UI.applyScale(); else { UI.narrowCheck(); } }, 150); });
        if (innerWidth / (UI.scalePercent() / 100) < 1150) {
            // on a small screen the panels are drawers: start with the drawing area clear
            A.settings.side = null; A.settings.right = false;
        }
        if (!localStorage.getItem('edgecad.settings')) {
            // first launch: on a tablet-sized screen start with the side panel closed so the drawing area is big
            A.settings.side = innerWidth >= 1400 ? 'explorer' : null;
            A.saveSettings();
        }
        UI.applyStyle(A.settings.style);
        buildMenuBar(); buildNav(); bindCommandLine(); bindSearch(); renderAI(); bindSplit();
        $$('[data-side]').forEach(function (b) { b.addEventListener('click', function () { UI.setSide(A.settings.side === b.dataset.side && (!UI.full || sideOpen) ? null : b.dataset.side); }); });
        $$('[data-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                var a = b.dataset.act;
                if (a === 'toggle-side') UI.toggleSide();
                else if (a === 'toggle-right') UI.toggle('right');
                else if (a === 'toggle-ribbon') UI.toggle('ribbon');
                else if (a === 'fullscreen') UI.fullScreen();
                else if (a === 'settings') UI.openSettings();
                else if (a === 'show-ai') UI.showAI();
            });
        });
        $('#fullExit').addEventListener('click', UI.leaveFull); bindWindows();
        A.attach($('#cv'));
        if (!A.restoreSession()) A.newDoc();
        A.on('doc', function () { buildTabs(); renderSide(); renderProps(); refreshCombos(); buildStatus(); });
        A.on('change', function () { buildTabs(); if (A.settings.side === 'explorer' || A.settings.side === 'layers' || A.settings.side === 'particles') renderSide(); renderProps(); refreshCombos(); });
        A.on('sel', function () { renderProps(); refreshCombos(); });
        A.on('sim', function () { renderProps(); });
        A.on('layers', function () { if (A.settings.side === 'layers') renderSide(); renderProps(); refreshCombos(); buildStatus(); });
        A.on('files', function () { if (A.settings.side === 'explorer') renderSide(); });
        showPresets();
        A.on('settings', function () { showPresets(); buildStatus(); refreshCombos(); syncSnap(); $$('input[data-length]').forEach(function (i) { if (i !== document.activeElement) i.dispatchEvent(new Event('lengths')); }); });
        A.on('log', renderLog);
        A.on('prompt', renderPrompt);
        A.on('command', function () { renderProps(); renderPrompt(); if (!A.cmd) renderLog(); });
        A.on('pan', function () { $('#viewport').classList.toggle('Pan', A.panMode); refreshCombos(); $$('.Nav_Bar [data-cmd=PAN]').forEach(function (b) { b.classList.toggle('On', A.panMode); }); });
        var coords = $('#coords'), showCoords = function () { coords.hidden = A.settings.showCoords === false; };
        A.on('settings', showCoords); showCoords();
        A.on('cursor', function (p) { coords.textContent = E.len(p.x, 4) + ', ' + E.len(p.y, 4) + (A.units.feet() ? '' : ' ' + A.units.unit()); });
        A.on('view', function () { if (!A.selected().length && propsShown()) { clearTimeout(init.vt); init.vt = setTimeout(renderProps, 200); } });
        buildRibbon(); buildTabs(); buildStatus(); layout(); showCenter(); renderPrompt();
        A.log('Welcome to Xuan CAD. Pick a tool from the ribbon or type a command (L, C, REC, TR...).');
        window.addEventListener('beforeunload', A.saveSession);
        document.addEventListener('visibilitychange', function () { if (document.hidden) A.saveSession(); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
