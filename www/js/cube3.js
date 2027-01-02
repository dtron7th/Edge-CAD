/* Xuan CAD view cube: the cube at the top right of the 3D view, like in Inventor. It turns with the model.
   Click a side, an edge or a corner to look from there, or drag it to turn the view. The house goes to the Iso view.
   The list under it switches between perspective and parallel. */
(function (A, K) {
    'use strict';
    var T = A.three, V = K.V, UI = A.ui, SIZE = 100, S = 26.5, BAND = 0.54, box = null, lens = null, cv = null, c = null, hot = null, drag = null, drawn = '';
    // each side: its name, the way it looks out, and the right and up of its letters
    var SIDES = [['FRONT', [0, -1, 0], [1, 0, 0], [0, 0, 1]], ['BACK', [0, 1, 0], [-1, 0, 0], [0, 0, 1]], ['RIGHT', [1, 0, 0], [0, 1, 0], [0, 0, 1]], ['LEFT', [-1, 0, 0], [0, -1, 0], [0, 0, 1]], ['TOP', [0, 0, 1], [1, 0, 0], [0, 1, 0]], ['BOTTOM', [0, 0, -1], [1, 0, 0], [0, -1, 0]]];
    var mix = function (a, b, k) { return 'rgb(' + [0, 1, 2].map(function (i) { return Math.round(255 * (a[i] + (b[i] - a[i]) * k)); }).join() + ')'; };

    function shown() { // the sides that can be seen, with the way their right and up go on the screen
        var a = T.axesOf(), flat = function (d) { return [V.dot(d, a.r), -V.dot(d, a.u)]; };
        return SIDES.map(function (s) { return { s: s, z: -V.dot(s[1], a.f), o: flat(s[1]), u: flat(s[2]), v: flat(s[3]) }; }).filter(function (q) { return q.z > 0.02; });
    }
    function at(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * SIZE / r.width, y: (e.clientY - r.top) * SIZE / r.height }; }
    function hit(p) { // the part of the cube there, as a direction: [0, 0, 1] is the top, [1, -1, 0] the edge of right and front
        var x = (p.x - SIZE / 2) / S, y = (p.y - SIZE / 2) / S, got = null, part = function (k) { return k > BAND ? 1 : k < -BAND ? -1 : 0; };
        shown().forEach(function (q) {
            var d = q.u[0] * q.v[1] - q.u[1] * q.v[0], i = x - q.o[0], j = y - q.o[1], a, b; if (Math.abs(d) < 0.02) return;
            a = (i * q.v[1] - j * q.v[0]) / d; b = (j * q.u[0] - i * q.u[1]) / d; if (Math.abs(a) > 1 || Math.abs(b) > 1) return;
            got = V.add(q.s[1], V.add(V.mul(q.s[2], part(a)), V.mul(q.s[3], part(b))));
        }); return got;
    }
    function go(n) { // look at the model from that direction
        var l = V.norm(n), top = !n[0] && !n[1], to = { yaw: top ? 0 : Math.atan2(n[0], -n[1]), pitch: Math.asin(Math.max(-1, Math.min(1, l[2]))) }, b = T.any() && T.boundsOf();
        if (b) T.fit(b, to); else T.extents(false, to);
    }

    T.cube = function () { // drawn with every picture of the 3D view, when something about it changed
        if (!c || box.hidden) return; var m = T.cam(), px = A.px || 1, key = [m.yaw, m.pitch, !!m.flat, hot, px, A.css['--canvas'], A.css['--accent'], A.css['--text']].join('|'); if (key === drawn) return; drawn = key; lens.firstChild.textContent = m.flat ? 'Parallel' : 'Perspective';
        var w = Math.round(SIZE * px), ink = T.rgb(A.css['--text']), bg = T.rgb(A.css['--canvas']), acc = A.css['--accent']; if (cv.width !== w) cv.width = cv.height = w;
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, w); c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle';
        shown().forEach(function (q) {
            var n = q.s[1], k = px * S; c.setTransform(q.u[0] * k, q.u[1] * k, -q.v[0] * k, -q.v[1] * k, px * SIZE / 2 + q.o[0] * k, px * SIZE / 2 + q.o[1] * k); // 1 is half a side, y down
            c.beginPath(); c.rect(-1, -1, 2, 2); c.fillStyle = A.lightCanvas ? mix([1, 1, 1], ink, 0.05 + (1 - n[2]) * 0.06 + (n[0] ? 0.06 : 0)) : mix(bg, ink, 0.3 + n[2] * 0.08 - (n[0] ? 0.07 : 0)); c.fill();
            if (hot && V.dot(hot, n) > 0) {
                var i = V.dot(hot, q.s[2]), j = -V.dot(hot, q.s[3]), a = function (z) { return z < 0 ? -1 : z > 0 ? BAND : -BAND; }, l = function (z) { return z ? 1 - BAND : 2 * BAND; };
                c.globalAlpha = 0.75; c.fillStyle = acc; c.fillRect(a(i), a(j), l(i), l(j)); c.globalAlpha = 1;
            }
            c.fillStyle = A.css['--text']; c.save(); c.scale(0.01, 0.01); c.font = '600 ' + (q.s[0] === 'BOTTOM' ? 38 : 46) + 'px "Segoe UI", Roboto, sans-serif'; c.fillText(q.s[0], 0, 3); c.restore();
            c.beginPath(); c.rect(-1, -1, 2, 2); c.setTransform(px, 0, 0, px, 0, 0); c.lineWidth = 1.2; c.strokeStyle = mix(bg, ink, A.lightCanvas ? 0.45 : 0.65); c.stroke();
        });
    };
    function point(n) { if (String(n) === String(hot)) return; hot = n; cv.style.cursor = n ? 'pointer' : 'grab'; T.cube(); }
    function look() { box.hidden = !T.on; if (!T.on) { drag = null; hot = null; } T.cube(); }

    function init() {
        var h = UI.h, home = h('button', { class: 'V3_Home', title: 'Home view', 'aria-label': 'Home view', html: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7M6.500 9v11h11V9"/></svg>' });
        lens = h('button', { class: 'V3_Lens', title: 'Perspective or parallel', 'aria-haspopup': 'menu', html: '<span></span><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' });
        lens.addEventListener('click', function () { // a tool that is being used goes on
            if (lens.classList.contains('Open')) { UI.closePopups(); return; } var flat = !!T.cam().flat; UI.menu(lens, [{ label: 'Perspective', icon: 'd3persp', checked: !flat, fn: function () { T.setFlat(false); } }, { label: 'Parallel', icon: 'd3paral', checked: flat, fn: function () { T.setFlat(true); } }], { right: true });
        });
        cv = h('canvas', { role: 'img', 'aria-label': 'View cube: click a side, edge or corner to look from there, drag to turn the view' }); box = h('div', { class: 'V3_Cube', hidden: true }, [cv, home, lens]); c = cv.getContext('2d');
        home.addEventListener('click', function () { A.run('3DVIEWISO'); });
        cv.addEventListener('pointerdown', function (e) { if (e.button || drag) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); var p = at(e); drag = { id: e.pointerId, x: p.x, y: p.y, n: hit(p), far: e.pointerType === 'mouse' ? 3 : 7 }; point(drag.n); });
        cv.addEventListener('pointermove', function (e) {
            var p = at(e); if (!drag) { if (e.pointerType !== 'touch') point(hit(p)); return; } if (e.pointerId !== drag.id) return;
            if (!drag.on) { if (Math.hypot(p.x - drag.x, p.y - drag.y) < drag.far) return; drag.on = true; T.stop(); T.remember(); drag.p = T.under(A.cw / 2, A.ch / 2); point(null); cv.style.cursor = 'grabbing'; }
            T.orbit((p.x - drag.x) * 2.6, (p.y - drag.y) * 2.6, drag.p); drag.x = p.x; drag.y = p.y;
        });
        var end = function (e) { if (!drag || e.pointerId !== drag.id) return; var d = drag; drag = null; if (e.type === 'pointerup' && !d.on && d.n) go(d.n); hot = 0; point(e.pointerType === 'mouse' && !d.on ? hit(at(e)) : null); };
        cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('pointerleave', function () { if (!drag) point(null); }); box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        document.getElementById('viewport').appendChild(box); A.on('three', look); A.on('settings', function () { T.cube(); }); look();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window.EdgeCAD, window.M3);
