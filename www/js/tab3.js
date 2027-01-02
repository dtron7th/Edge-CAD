/* Xuan CAD 3D: the 3D tab of the ribbon with its icons, the 3D menu, the right-click menu, Properties and the 2D and 3D tabs, which switch the view. */
(function (A, E, K) {
    'use strict';
    var T = A.three, V = K.V, X = K.X, UI = A.ui, I = window.ICONS;

    // ================= icons, drawn like the 2D ones (icons.js) =================
    var s = function (b) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + b + '</svg>'; }, dot = function (x, y) { return '<rect class="g" x="' + (x - 1.6) + '" y="' + (y - 1.6) + '" width="3.2" height="3.2"/>'; };
    var cube = function (c) { return '<path' + (c || '') + ' d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>'; }, back = '<path class="a" d="M12 3v9M4 16.500l8-4.500 8 4.500"';
    Object.assign(I, {
        d3select: s('<path d="M6 3l12 10-5.500.800L15.500 20l-2.700 1.200-3-6.200L6 18.500z"/>'),
        d3comp: s('<path d="M3 8V4a1 1 0 0 1 1-1h4M16 3h4a1 1 0 0 1 1 1v4M21 16v4a1 1 0 0 1-1 1h-4M8 21H4a1 1 0 0 1-1-1v-4"/><path class="a" d="M12 6.500l5 2.800v5.600l-5 2.800-5-2.800V9.300zM7 9.300l5 2.800 5-2.800M12 12.100v5.600"/>'),
        d3paint: s('<path d="M4.500 12L12 4.500l7 7-6.500 6.500a2 2 0 0 1-2.800 0l-5.200-5.200z"/><path d="M12 4.500L9.500 2"/><path class="a" d="M6 12h12.500"/><path class="y" d="M20 15c1.200 1.800 1.800 2.800 1.800 3.700a1.800 1.800 0 0 1-3.600 0c0-.9.600-1.900 1.800-3.700z"/>'),
        d3rect: s('<path d="M3 16l7-9h11l-7 9z"/>' + dot(3, 16) + dot(21, 7)),
        d3rectc: s('<rect x="3.500" y="6" width="17" height="12"/><path class="a" d="M12 12l8.500 6"/>' + dot(12, 12)),
        d3rect3: s('<path d="M3 13L14 4l7 7-11 9z"/>' + dot(3, 13) + dot(14, 4) + dot(21, 11)),
        d3slot: s('<path d="M7.500 7h9a5 5 0 0 1 0 10h-9a5 5 0 0 1 0-10z"/><path class="a" d="M7.500 12h9"/>' + dot(7.500, 12) + dot(16.500, 12)),
        d3tan: s('<path d="M3 20V12"/><path class="a" d="M3 12C3 6 8 4 12 4s8 3 8 8"/>' + dot(3, 12) + dot(20, 12)),
        d3circle: s('<ellipse cx="12" cy="12" rx="9" ry="5.500"/><line class="a" x1="12" y1="12" x2="21" y2="12"/>' + dot(12, 12)),
        d3poly: s('<path d="M7 6.500h10l4.500 5.500L17 17.500H7L2.500 12z"/>' + dot(12, 12)),
        d3free: s('<path d="M3 16c2-7 6-10 8-7s-4 7-1 8 4-9 7-9 2 5 4 4"/>' + dot(3, 16)),
        d3push: s('<path d="M4 14l8-3.500 8 3.500-8 3.500zM4 14v3.500l8 3.500 8-3.500V14"/><path class="a" d="M12 13.500V3M8.500 6L12 2.500 15.500 6"/>'),
        d3rotate: s('<ellipse cx="12" cy="14" rx="8.500" ry="5"/><path class="a" d="M12 14V3.500M17.300 15l3.200-1 .5 3.200"/>' + dot(12, 14)),
        d3scale: s('<path d="M4 20v-9h9v9z"/><path class="a" d="M4 11V4h16v16h-7" stroke-dasharray="3 2"/><path class="a" d="M13 11l5-5M14.500 6H18v3.500"/>'),
        d3follow: s('<path d="M4.500 16C5 10 9 7 18 7"/><path class="a" d="M2 16.500h5V21.500H2zM15.500 3.500L19.500 7l-4 3.500"/><path d="M7 17c.5-4 3-6 8-6.500"/>'),
        d3offset: s('<path d="M4 20c0-9 7-15 16-15"/><path class="a" d="M10.500 20c0-5 4-9 9.500-9"/><path class="r" d="M8.500 9.500l4 4M12.700 10.500v3.200H9.500"/>'),
        d3fillet: s('<path d="M4 21V12M12 4h9M4 21h17V4"/><path class="a" d="M4 12a8 8 0 0 1 8-8"/><path d="M4 9V4h5" stroke-dasharray="2 2"/>'),
        d3chamfer: s('<path d="M4 21V12M12 4h9M4 21h17V4"/><path class="a" d="M4 12l8-8"/><path d="M4 9V4h5" stroke-dasharray="2 2"/>'),
        d3union: s('<path class="f" style="opacity:.45" d="M4 4h11v5h5v11H9v-5H4z"/><path class="a" d="M4 4h11v5h5v11H9v-5H4z"/>'),
        d3sub: s('<path class="f" style="opacity:.45" d="M4 4h11v5H9v6H4z"/><path class="a" d="M4 4h11v5H9v6H4z"/><path d="M15 9h5v11H9v-5" stroke-dasharray="2 2"/>'),
        d3inter: s('<path d="M9 15H4V4h11v5M15 9h5v11H9v-5" stroke-dasharray="2 2"/><path class="f" style="opacity:.6" d="M9 9h6v6H9z"/><path class="a" d="M9 9h6v6H9z"/>'),
        d3sext: s('<path d="M3 19c4-5 7 2 11-1 3-2 4-3 7-2"/><path class="a" d="M3 19V9c4-5 7 2 11-1 3-2 4-3 7-2v10M14 18V8"/>'),
        d3rev: s('<path d="M12 2.500v19" stroke-dasharray="3 2"/><path class="a" d="M7.500 5c0 5-4.500 5-4.500 13M16.500 5c0 5 4.500 5 4.500 13"/><ellipse cx="12" cy="5" rx="4.500" ry="1.500"/><path d="M3 18c0 4 18 4 18 0"/>'),
        d3loft: s('<ellipse cx="12" cy="5" rx="4" ry="1.800"/><path d="M3 18l9-3 9 3-9 3z"/><path class="a" d="M8 5c0 6-3 8-5 13M16 5c0 6 3 8 5 13M12 7v14"/>'),
        d3net: s('<path d="M3 17c5-9 13-9 18-2M5.500 9.500c4-6 10-6 14-1"/><path class="a" d="M3 17c0-4 1-6 2.500-7.500M12 10.500c0-3 .5-4 .5-5.300M21 15c0-3-.5-5-1.500-6.500"/><path d="M4 13c5-7 11-7 16.500-1.500"/>'),
        d3blend: s('<path d="M3 6.500L9 3h12l-6 3.500zM3 21l6-3.500h12L15 21z"/><path class="a" d="M8 5c0 6 1.500 5 1.500 7S8 15 8 19M16 5c0 6-1.500 5-1.500 7s1.500 3 1.500 7"/>'),
        d3planar: s('<path class="f" style="opacity:.4" d="M3 17l6-10h12l-6 10z"/><path d="M3 17l6-10h12l-6 10z"/><ellipse class="a" cx="12" cy="12" rx="3" ry="2"/>'),
        d3patch: s('<path d="M3 18c0-9 5-14 9-14s9 5 9 14c-5 3-13 3-18 0z"/><path class="f" style="opacity:.5" d="M7 13l6-7 4.500 6z"/><path class="a" d="M7 13l6-7 4.500 6z"/>'),
        d3fillf: s('<path class="f" style="opacity:.5" d="M4 18L7 6l12-1 2 11z"/><path class="a" d="M4 18L7 6l12-1 2 11z"/>' + dot(4, 18) + dot(7, 6) + dot(19, 5) + dot(21, 16)),
        d3extend: s('<path d="M3 16V8c3-4 5 2 8-1v8c-3 3-5-3-8 1z"/><path class="a" d="M11 7c2-2 3-2 4-1v8c-1-1-2-1-4 1" stroke-dasharray="2 2"/><path class="a" d="M16 10h5.500M19 7.500l2.500 2.500-2.500 2.500"/>'),
        d3soff: s('<path d="M3 20c0-7 5-12 13-12"/><path class="a" d="M8 20c0-5 4-8.500 9-8.500M3 15.500C4 8 9 3.500 17 3.500"/><path class="y" d="M18 3.500v8M16.300 9.800l1.700 1.700 1.700-1.700M16.300 5.200L18 3.500l1.700 1.700"/>'),
        d3tape: s('<circle cx="9" cy="10.500" r="6.500"/><circle class="a" cx="9" cy="10.500" r="2"/><path d="M9 17h12.500v-3.500"/><path class="a" d="M14 17v-2M17.500 17v-2"/>'),
        d3prot: s('<path d="M3 17a9 9 0 0 1 18 0z"/><path class="a" d="M12 17l5-6.500"/><path d="M6 12.500l1.300.9M12 8v1.800M18 12.500l-1.300.9"/>'),
        d3axes: s('<path class="a" d="M10 14V3M7.500 5.500L10 3l2.500 2.500"/><path class="r" d="M10 14l10 4M18.300 15l1.700 3-3.300 1"/><path style="stroke:#43bf63" d="M10 14l-7 5M3.500 15.800L3 19l3.300-.2"/>'),
        d3label: s('<path d="M9 4h12v8H9z"/><path class="a" d="M12 8h6"/><path d="M9 11L3.500 19.500"/><circle class="f" cx="3.500" cy="19.500" r="1.700"/>'),
        d3text: s('<path d="M3 19L8 6h3l5 13h-3.200l-1-3H7.200l-1 3z"/><path class="a" d="M11 6l3.500-2L20 17l-4 2M8 6l3.500-2h3"/><path d="M8.200 13h2.600"/>'),
        d3orbit: s('<circle cx="12" cy="12" r="2.800"/><path class="a" d="M4 9.500C5.500 7.300 8.500 6 12 6c5 0 9 2.600 9 6s-4 6-9 6c-3.800 0-7-1.400-8.400-3.700M7 13.300l-3.700.500L3 17.500"/>'),
        d3zoom: s('<circle cx="10" cy="10" r="6.500"/><path d="M15 15l6 6"/><path class="a" d="M10 6.500v7M8 8.300l2-2 2 2M8 11.700l2 2 2-2"/>'),
        d3prev: s('<circle cx="14" cy="10.500" r="6"/><path d="M18.300 15l3.200 3.500"/><path class="a" d="M17 10.500h-6M13 8.300l-2.200 2.200 2.200 2.200M5.500 7L2.500 10.500l3 3.500"/>'),
        d3camera: s('<circle class="f" cx="9" cy="5" r="2.300"/><path d="M9 8.500v7M9 15.500L6.500 21M9 15.500l2.500 5.500M5.500 11h7"/><path class="r" d="M15.500 17.500l5 3.500M20.500 17.500l-5 3.500"/>'),
        d3walk: s('<path class="f" d="M7 4c1.700 0 2.600 2 2.400 4.200-.2 1.700-.9 2.800-2.200 2.900C5.700 11.200 4.800 10 4.700 8 4.600 5.800 5.500 4 7 4zM5.300 12.500l3.600-.3c.2 1.700-.5 2.900-1.700 3-1.200.1-1.900-1-1.900-2.700z"/><path d="M16.500 8c1.600.1 2.400 2 2.200 4-.2 2-1.200 3.100-2.600 3-1.300-.1-2-1.300-2.100-3C13.900 9.800 15 7.900 16.500 8zM14.500 16.400l3.600.3c0 1.700-.8 2.800-2 2.700-1.200-.1-1.800-1.300-1.600-3z"/>'),
        d3look: s('<path d="M2.500 12s3.500-6 9.500-6 9.500 6 9.500 6-3.500 6-9.500 6-9.500-6-9.500-6z"/><circle class="a" cx="12" cy="12" r="2.800"/>'),
        d3section: s('<path d="M7 9.500V6l5-2.500L17 6v3.500M7 14v3.500l5 3 5-3V14"/><path class="a" d="M2.500 12L12 7.500l9.500 4.500-9.500 4.500z"/>'),
        d3cut: s('<path d="M5 8l7-4 7 4" stroke-dasharray="2.500 2"/><path class="f" style="opacity:.6" d="M5 12l7 3.500 7-3.500v5L12 21l-7-4z"/><path class="r" d="M3 11.500l9 4.500 9-4.500"/>'),
        d3make: s('<path d="M2.500 15.500H9v6H2.500z"/><path class="y" d="M5.500 12.500V8.500H9M7.300 6.700L9.100 8.500l-1.800 1.800"/><path class="a" d="M17 4l4.500 2.500v6L17 15l-4.500-2.500v-6zM12.500 6.500L17 9l4.500-2.500M17 9v6"/>'),
        d3lay: s('<path d="M4 3.500h9v9H4z"/><path class="a" d="M7 20.500l4-5h10l-4 5z"/><path class="y" d="M15.500 5c2.300.6 3.500 2.300 3.500 5M17 8.300l2 2 2-2"/>'),
        d3hide2: s('<path d="M4 5h13v12H4z"/><path class="a" d="M7 14l3.500-6 3.500 6z"/><path class="r" d="M20 3.500L4 20.500"/>'),
        d3views: s('<path class="f" style="opacity:.55" d="M12 3l8 4.500-8 4.500-8-4.500z"/>' + cube()),
        d3persp: s('<path d="M4 5l11 3v8L4 19z"/><path class="a" d="M15 8l5 1.500v5L15 16M4 5h9l7 4.500M4 19h9l7-4.500"/>'),
        d3paral: s('<path d="M4 9h10v11H4z"/><path class="a" d="M4 9l6-5h10v11l-6 5M14 9l6-5"/>'),
        d3shade: s('<path class="f" style="opacity:.55" d="M4 7.500l8 4.500v9l-8-4.500z"/><path class="f" style="opacity:.25" d="M20 7.500L12 12v9l8-4.500z"/>' + cube()),
        d3hidden: s(cube()), d3xray: s(cube() + back + ' stroke-dasharray="2 2"/>'), d3wire: s(cube(' class="a"') + back + '/>'),
        d3noedge: s('<path class="f" style="opacity:.9" d="M12 3l8 4.500-8 4.500-8-4.500z"/><path class="f" style="opacity:.5" d="M4 7.500l8 4.500v9l-8-4.500z"/><path class="f" style="opacity:.7" d="M20 7.500L12 12v9l8-4.500z"/>'),
        d3flip: s('<path d="M4 15l7-4 9 2-7 4z"/><path class="a" d="M12 9V3M10 5l2-2 2 2M12 19v2.500M10 19.800l2 2 2-2"/>'),
        d3soft: s('<path d="M4 18V9a5 5 0 0 1 5-5h9"/><path class="a" d="M4 9V4h5" stroke-dasharray="2 2"/><path d="M9 20v-8a3 3 0 0 1 3-3h8"/>'),
        v2d: s('<path d="M4 4v16h16"/><path class="a" d="M7 17l5-8 4 4 4-7"/>')
    });

    // ================= the tab, between 2D and Annotate =================
    var VIEWS = [['ISO', 'Iso'], ['TOP', 'Top'], ['FRONT', 'Front'], ['RIGHT', 'Right'], ['BACK', 'Back'], ['LEFT', 'Left'], ['BOTTOM', 'Bottom']].map(function (v) { return ['3DVIEW' + v[0], v[1], 'd3views']; }).concat([['3DPERSPECTIVE', 'Perspective on/off', 'd3persp']]), STYLE = T.STYLES.map(function (q) { return ['3DSTYLE' + q[0].toUpperCase(), q[1], q[2]]; });
    var TAB = { tab: '3D', panels: [
        { title: 'Select', items: [{ large: '3DSELECT', label: 'Select', icon: 'd3select' }, { col: [['3DCOMPONENT', 'Make Component', 'd3comp'], ['3DPAINT', 'Paint Bucket', 'd3paint'], ['3DERASE', 'Eraser', 'erase']] }] },
        { title: 'Draw', items: [{ large: '3DLINE', label: 'Line', icon: 'line' }, { split: '3DRECT', label: 'Rectangle', icon: 'd3rect', menu: [['3DRECT', 'Two Point', 'd3rect'], ['3DRECTCENTER', 'Center', 'd3rectc'], ['3DRECT3P', '3-Point', 'd3rect3'], ['3DSLOT', 'Slot', 'd3slot']] },
            { split: '3DCIRCLE', label: 'Circle', icon: 'circle', menu: [['3DCIRCLE', 'Center, Diameter', 'circle'], ['3DCIRCLE3P', '3-Point', 'circle3p'], ['3DELLIPSE', 'Ellipse', 'ellipse']] }, { split: '3DARC', label: 'Arc', icon: 'arc', menu: [['3DARC', '3-Point', 'arc'], ['3DARCCENTER', 'Center Point', 'arcsce'], ['3DARCTANGENT', 'Tangent', 'd3tan']] },
            { col: [['3DPOLYGON', 'Polygon', 'polygon'], ['3DSPLINE', 'Spline', 'spline'], ['3DFREEHAND', 'Freehand', 'd3free']] }] },
        { title: 'Edit', items: [{ large: '3DMOVE', label: 'Move', icon: 'move' }, { col: [['3DROTATE', 'Rotate', 'd3rotate'], ['3DSCALE', 'Scale', 'd3scale'], ['3DOFFSET', 'Offset', 'd3offset']] }, { col: [['3DGROUP', 'Make Group', 'group'], ['3DEXPLODE', 'Explode', 'explode']] }] },
        { title: 'Solid', items: [{ large: '3DPUSH', label: 'Push/Pull', icon: 'd3push' }, { large: '3DFILLET', label: 'Fillet', icon: 'd3fillet' }, { large: '3DCHAMFER', label: 'Chamfer', icon: 'd3chamfer' }, { col: [['3DUNION', 'Union', 'd3union'], ['3DSUBTRACT', 'Subtract', 'd3sub'], ['3DINTERSECT', 'Intersect', 'd3inter']] }] },
        { title: 'Surface', items: [{ col: [['3DSURFEXTRUDE', 'Extrude', 'd3sext'], ['3DREVOLVE', 'Revolve', 'd3rev'], ['3DSWEEP', 'Sweep', 'd3follow']] }, { col: [['3DLOFT', 'Loft', 'd3loft'], ['3DNETWORK', 'Network', 'd3net'], ['3DBLEND', 'Blend', 'd3blend']] }, { col: [['3DPLANAR', 'Planar', 'd3planar'], ['3DPATCH', 'Patch', 'd3patch'], ['3DEXTEND', 'Extend', 'd3extend']] }, { col: [['3DFILL', 'Fill Face', 'd3fillf']] }, { large: '3DSURFOFFSET', label: 'Offset Surface', icon: 'd3soff' }] },
        { title: '2D to 3D', items: [{ large: '3DMAKE', label: 'Make 3D', icon: 'd3make' }, { col: [['3DLAY', 'Lay Flat / Upright', 'd3lay'], ['3DHIDE2D', 'Hide 2D Drawing', 'd3hide2'], ['2D', 'Back to 2D', 'v2d']] }] },
        { title: 'Construction', items: [{ large: '3DTAPE', label: 'Tape Measure', icon: 'd3tape' }, { col: [['3DDIM', 'Dimension', 'dim'], ['3DPROTRACTOR', 'Protractor', 'd3prot'], ['3DTEXT', 'Text', 'd3label']] }, { col: [['3DAXES', 'Axes', 'd3axes'], ['3DLETTERS', '3D Text', 'd3text'], ['HUMAN', 'Human Reference', 'human']] }] },
        { title: 'Camera', items: [{ large: '3DORBIT', label: 'Orbit', icon: 'd3orbit' }, { large: '3DPAN', label: 'Pan', icon: 'pan' }, { col: [['3DZOOM', 'Zoom', 'd3zoom'], ['3DZOOMWINDOW', 'Zoom Window', 'zoomwin'], ['3DEXTENTS', 'Zoom Extents', 'zoomext']] }, { col: [['3DPREVIOUS', 'Previous', 'd3prev'], ['@views3', 'Views', 'd3views', VIEWS], ['@style3', 'Style', 'd3shade', STYLE]] }] },
        { title: 'Walkthrough', items: [{ col: [['3DCAMERA', 'Position Camera', 'd3camera'], ['3DWALK', 'Walk', 'd3walk'], ['3DLOOK', 'Look Around', 'd3look']] }] },
        { title: 'Section', items: [{ large: '3DSECTION', label: 'Section Plane', icon: 'd3section' }, { large: '3DCUT', label: 'Cut On/Off', icon: 'd3cut' }] }
    ] };
    UI.addRibbonTab(TAB, 1);
    // the 2D and 3D tabs are the switch: opening one shows that view, and a view opened another way brings its tab
    A.on('ribbon', function (t) { if (t === '3D' || t === '2D') setTimeout(function () { var now = UI.ribbonTab(); if (now === '3D' && !T.on) T.enter(); else if (now === '2D' && T.on) T.leave(); }, 0); });
    var was = false; A.on('three', function () { if (T.on === was) return; was = T.on; if (UI.ribbonTab() === (was ? '2D' : '3D')) UI.buildRibbon(was ? '3D' : '2D'); });
    var iconOf = { '3DHIDE': 'eyeoff', '3DUNHIDE': 'eye', '3DPERSPECTIVE': 'd3persp' }; TAB.panels.forEach(function (p) { p.items.forEach(function (i) { if (i.large) iconOf[i.large] = i.icon; (i.col || i.menu || []).forEach(function (c) { iconOf[c[0]] = c[2]; }); }); });
    UI.menu3 = function () { return ['3DPUSH', '3DMOVE', '3DROTATE', '3DSCALE', '3DOFFSET', '-', '3DFILLET', '3DCHAMFER', '3DUNION', '3DSUBTRACT', '3DINTERSECT', '-', '3DLINE', '3DRECT', '3DCIRCLE', '3DELLIPSE', '3DARC', '3DSLOT', '3DPOLYGON', '3DSPLINE', '3DFREEHAND', '3DLETTERS', '-', '3DMAKE', '3DLAY', '-', '3DGROUP', '3DCOMPONENT', '3DEXPLODE', '3DHIDE', '3DUNHIDE', '-', '3DTAPE', '3DSECTION', '3DPERSPECTIVE', T.on ? '2D' : '3D'].map(function (k) { return k === '-' ? k : { cmd: k, label: A.commands[k].label, icon: iconOf[k] || 'd3views' }; }); };

    // which buttons are on, and how the pointer looks
    var sw = null; function look() {
        var v = document.getElementById('viewport'), on = {}; if (!v || !sw) return; var idle = T.on && !T.mode && !T.tool && !A.cmd; ['orbit', 'pan', 'zoom', 'look', 'walk', 'stand', 'win'].forEach(function (k) { v.classList.toggle('V3_' + k, T.on && T.mode === k); }); v.classList.toggle('V3_tool', T.on && !T.mode && !!T.tool); v.classList.toggle('V3_sel', idle);
        if (T.on) { if (T.mode) on[T.MODES[T.mode]] = 1; else if (T.tool) on[T.tool] = 1; else if (idle) on['3DSELECT'] = 1; if (T.hide2) on['3DHIDE2D'] = 1; if (T.model().flat) on['3DLAY'] = 1; if (T.cut()) on['3DCUT'] = 1; }
        TAB.panels[1].items.forEach(function (i) { if (i.menu && i.menu.some(function (m) { return on[m[0]]; })) on[i.split] = 1; });
        document.querySelectorAll('#ribbonPanels [data-cmd^="3D"]').forEach(function (b) { b.classList.toggle('On', !!on[b.dataset.cmd]); }); sw.hidden = !T.on || !T.ctx; var md = document.querySelector('.Status_Model'); if (md) md.textContent = T.on ? '3D' : 'MODEL';
    }
    ['three', 'command', 'sim', 'doc', 'change'].forEach(function (k) { A.on(k, look); });

    // ================= right-click menu =================
    T.menu = function (x, y) {
        var q = T.sel, g = q.i.size, raw = q.e.size + q.f.size, M = T.model(), it = [], sec = M.notes.filter(function (n) { return n.t === 'sec' && q.n.has(n.id); })[0], first = g ? T.inst(Array.from(q.i)[0]) : null, add = function () { it.push.apply(it, arguments); };
        if (g === 1) add({ label: 'Edit inside', icon: 'd3comp', fn: function () { T.openGroup(first.id); } }); if (g) add({ label: 'Explode', icon: 'explode', cmd: '3DEXPLODE' }); if (g === 1 && M.defs[first.def].comp) add({ label: 'Make unique', icon: 'copy', cmd: '3DUNIQUE' });
        if ((g || raw) && !T.ctx) add({ label: 'Make group', icon: 'group', cmd: '3DGROUP' }, { label: 'Make component\u2026', icon: 'd3comp', cmd: '3DCOMPONENT' }); if (q.f.size) add({ label: 'Reverse faces', icon: 'd3flip', cmd: '3DFLIP' }); if (q.e.size) add({ label: 'Fill face', icon: 'd3fillf', cmd: '3DFILL', key: 'F' }); if (q.e.size) add({ label: 'Soften edges', icon: 'd3soft', cmd: '3DSOFTEN' });
        if (sec) add({ label: sec.on ? 'Turn the cut off' : 'Cut here', icon: 'd3cut', fn: function () { T.setCut(sec.on ? null : sec.id); } }, { label: 'Cut the other side', icon: 'd3flip', fn: function () { A.snapshot(); M.notes = M.notes.map(function (n) { return n.id === sec.id ? Object.assign({}, n, { n: V.mul(n.n, -1) }) : n; }); T.done(); } });
        if (T.any()) { if (it.length) add('-'); add({ label: 'Copy', icon: 'clipcopy', cmd: 'COPYCLIP', key: 'Ctrl+C' }, { label: 'Hide', icon: 'eyeoff', cmd: '3DHIDE' }, { label: 'Erase', icon: 'erase', cmd: 'ERASE', key: 'Del' }, { label: 'Zoom to it', icon: 'zoomwin', fn: function () { var b = T.boundsOf(); if (b) T.fit(b); } }, '-'); }
        if (T.ctx) add({ label: 'Close group', icon: 'check', fn: T.closeGroup }); add({ label: 'Paste', icon: 'clippaste', cmd: 'PASTECLIP', key: 'Ctrl+V', disabled: !T.clip && !A.clipboard }, { label: 'Select all', icon: 'selall', cmd: 'SELECTALL', key: 'Ctrl+A' }, { label: 'Unhide all', icon: 'eye', cmd: '3DUNHIDE' }, { label: 'Zoom extents', icon: 'zoomext', cmd: '3DEXTENTS' });
        var m = UI.menu({ left: x, right: x, top: y + 4, bottom: y - 4 }, it); m.classList.add('Context'); m.addEventListener('contextmenu', function (e) { e.preventDefault(); }); return m;
    };

    // ================= Properties =================
    function volume(v) { var ft = A.units.feet(), u = ft ? 'ft' : A.units.unit(), k = { mm: 1, cm: 10, m: 1000, km: 1e6, 'in': 25.4, ft: 304.8 }[u]; if (!k) { u = A.units.imperial() ? 'in' : 'mm'; k = u === 'in' ? 25.4 : 1; } var x = v / (k * k * k); return (x >= 1000 ? Math.round(x).toLocaleString('en-US') : x.toPrecision(4).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')) + ' ' + u + '\u00b3'; }
    T.props = function (body, r) { // true when it has shown everything
        var q = T.sel, M = T.model(), m = T.mesh(), row = r.row, ro = r.ro, h = r.h, len = T.len; if (!T.any()) { if (!A.doc.sel.length && !A.cmd) r.group('3D model', [row('Groups', ro(String(M.insts.length))), row('Loose faces', ro(String(M.mesh.f.length))), row('Loose edges', ro(String(M.mesh.e.length)))]); return false; }
        var head = body.querySelector('.Prop_Head'), fs = m.f.filter(function (f) { return q.f.has(f.i); }), es = m.e.filter(function (e) { return q.e.has(e.i); }), is = M.insts.filter(function (i) { return q.i.has(i.id); }), ns = M.notes.filter(function (n) { return q.n.has(n.id); }), what = [], g = [], rows, c = T.open(), one = is.length === 1 ? M.defs[is[0].def] : null, n2 = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }; if (head) head.hidden = true;
        if (is.length) what.push(one ? (one.comp ? 'Component' : 'Group') : is.length + ' groups'); if (fs.length) { var left = new Set(fs.map(function (f) { return f.i; })), nf = 0; while (left.size) { nf++; K.surface(m, left.values().next().value).forEach(function (i) { left.delete(i); }); } what.push(n2(nf, 'face')); } if (es.length) { var cv = {}, ne = es.filter(function (e) { if (!e.c) return true; if (cv[e.c]) return false; cv[e.c] = 1; return true; }); what.push(ne.length === 1 && ne[0].c ? 'Curve' : n2(ne.length, 'edge')); } if (ns.length) what.push(ns.length === 1 ? { dim: 'Dimension', text: 'Text', line: 'Guide line', point: 'Guide point', sec: 'Section plane' }[ns[0].t] : n2(ns.length, 'note')); if (A.doc.sel.length) what.push(n2(A.doc.sel.length, '2D object')); rows = [row('Selected', ro(what.join(', ')))];
        var words = function (value, put) { var i = h('input', { type: 'text', value: value }); i.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') i.blur(); }); i.addEventListener('change', function () { if (i.value.trim()) { A.snapshot(); put(i.value.trim()); T.done(); } }); return i; };
        if (one) { rows.push(row('Name', words(one.name, function (v) { M.defs = Object.assign({}, M.defs); M.defs[is[0].def] = Object.assign({}, one, { name: v }); }))); if (one.comp) rows.push(row('Copies', ro(String(M.insts.filter(function (i) { return i.def === is[0].def; }).length)))); }
        if (fs.length || is.length) { var col = fs.length ? fs[0].m : is[0].c, b = h('button', { class: 'Prop_Btn' }, [h('span', { class: 'Swatch', style: 'background:' + (col || T.FRONT) }), h('span', { text: T.matName(col) })]); b.addEventListener('click', function () { UI.colorPicker(b, (col || '#ffffff').slice(0, 7), { byLayer: true, instant: false, right: true }, function (v) { A.snapshot(); T.setColor(v === 'bylayer' ? '' : v); T.done(); }); }); rows.push(row('Material', b)); } r.group('3D object', rows);
        var bb = T.boundsOf(), line = es.length === 1 && !fs.length && !is.length; if (es.length && !fs.length && !is.length) g.push(row(line ? 'Length' : 'Total length', ro(len(es.reduce(function (a, e) { return a + V.dist(T.toW(m.v[e.a]), T.toW(m.v[e.b])); }, 0))))); if (fs.length) { var wm = c ? { v: m.v.map(T.toW) } : m; g.push(row('Area', ro(E.sq(fs.reduce(function (a, f) { return a + K.area(wm, f); }, 0))))); }
        var ce = es.length && !is.length && es.every(function (e) { return e.c && e.c === es[0].c; }) ? es[0] : null, cy = !is.length && ((ce && !fs.length) || (fs.length > 8 && !es.length)) ? K.cylinder(m, ce, fs[0]) : null, k0 = cy && c ? V.len(T.dirL([1, 0, 0])) : 1; // a circle, or the side of a cylinder or round hole
        if (cy) { var fit = function (r) { var n = K.copy(m); if (r > 0 && K.setRadius(n, cy, r * k0)) T.setMesh(n); else A.toast('That size does not fit', 'warn'); }; g.length = 0; g.push(row('Diameter', r.num(null, function () { return 2 * cy.r / k0; }, function (v) { fit(v / 2); })), row('Radius', r.num(null, function () { return cy.r / k0; }, fit)), row('Circumference', ro(len(2 * Math.PI * cy.r / k0)))); if (fs.length) g.push(row('Area', ro(E.sq(2 * Math.PI * cy.r / k0 * fs.reduce(function (a, f) { var P = f.o.map(function (i) { return V.dot(T.toW(m.v[i]), V.norm(V.sub(T.toW(V.add(cy.c, cy.n)), T.toW(cy.c)))); }); return a + (Math.max.apply(null, P) - Math.min.apply(null, P)) / fs.length; }, 0))))); }
        if (bb && !line && !cy) { var z = V.sub(bb[1], bb[0]); ['Width (red)', 'Depth (green)', 'Height (blue)'].forEach(function (n, k) { if (z[k] >= 0.01) g.push(row(n, r.num(null, function () { return z[k]; }, function (v) { if (!(v > 0)) return; var f = [1, 1, 1]; f[k] = v / z[k]; T.applyTo(function () { return X.scale(bb[0], f); }); }))); }); }
        if (bb) ['X', 'Y', 'Z'].forEach(function (n, k) { g.push(row('Position ' + n, r.num(null, function () { return bb[0][k]; }, function (v) { var d = [0, 0, 0]; d[k] = v - bb[0][k]; T.applyTo(function () { return X.move(d); }); }))); });
        var vol = 0, ok = is.length > 0 || fs.length > 3; is.forEach(function (i) { var w = M.defs[i.def].mesh; if (K.solid(w)) vol += Math.abs(K.volumeOf(w, w.f) * X.det(i.m)); else ok = false; }); if (fs.length) { if (K.solid(m, fs)) vol += Math.abs(K.volumeOf(m, fs) * (c ? X.det(c.m) : 1)); else ok = false; } if (ok && vol > 0) g.push(row('Volume', ro(volume(vol)))); else if (is.length) g.push(row('Volume', ro('Not a closed solid'))); if (g.length) r.group('Size', g);
        if (ns.length === 1 && ns[0].t === 'text') r.group('Text', [row('Contents', words(ns[0].s, function (v) { M.notes = M.notes.map(function (n) { return n.id === ns[0].id ? Object.assign({}, n, { s: v }) : n; }); }))]); return true;
    };

    // ================= Close group, at the top left of the 3D view =================
    function init() {
        var g = UI.h('button', { class: 'V3_Group', text: 'Close group', title: 'Stop editing this group', hidden: true });
        g.addEventListener('click', T.closeGroup); sw = g; document.getElementById('viewport').appendChild(g); look();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window.EdgeCAD, window.E, window.M3);
