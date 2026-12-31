/* Xuan CAD image references (Home tab): a picture under the drawing to trace or to compare with.
   The object is { type: 'image', p: lower left corner, w, h, rot, flip, opacity, img: key, name }. The picture itself is kept once in X.data
   by its key, so undo, copies and the autosave stay small. It is written into the .ecad file (images: { key: data URL }), and kept on the
   device in IndexedDB for the drawings that are open. */
(function (A, E, G) {
    'use strict';
    var X = A.images = { data: {}, LAYER: 'Image reference' }, pics = {}, light = false, MAX = 380000; // characters: what live collaboration takes for one object
    var OK = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/, is = X.is = function (e) { return !!e && e.type === 'image'; };

    // ---------- the pictures ----------
    var keyOf = function (s) { var a = 2166136261, b = 5381; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) + c | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36); };
    X.put = function (key, url) { if (typeof key !== 'string' || !/^[a-z0-9]{1,60}$/.test(key) || typeof url !== 'string' || !OK.test(url)) return false; if (X.data[key]) return true; X.data[key] = url; delete pics[key]; store('put', key, url); A.redraw(); return true; };
    X.pic = function (key) { // the decoded picture, or null while it loads or when it is missing
        var p = pics[key]; if (!p) { if (!X.data[key]) return null; p = pics[key] = { im: new Image(), ok: false }; p.im.onload = function () { p.ok = true; A.redraw(); }; p.im.src = X.data[key]; } return p.ok ? p.im : null;
    };
    X.used = function (d) { var o = {}; d.ents.forEach(function (e) { if (is(e) && X.data[e.img]) o[e.img] = X.data[e.img]; }); return o; };

    // ---------- kept on the device ----------
    var db = null; function open() { return db || (db = new Promise(function (ok, no) { var q = indexedDB.open('edgecad.images', 1); q.onupgradeneeded = function () { q.result.createObjectStore('p'); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; })); }
    function store(what, key, url) { try { open().then(function (d) { d.transaction('p', 'readwrite').objectStore('p')[what](what === 'put' ? url : key, what === 'put' ? key : undefined); }).catch(function () { /* blocked: kept until the app closes */ }); } catch (e) { /* no storage here */ } }
    X.ready = new Promise(function (done) {
        var start = function () { try { open().then(function (d) {
            var q = d.transaction('p').objectStore('p').openCursor(), need = {}; A.docs.forEach(function (x) { x.ents.forEach(function (e) { if (is(e)) need[e.img] = 1; }); });
            q.onsuccess = function () { var c = q.result; if (!c) { A.redraw(); done(); return; } if (need[c.key]) { if (!X.data[c.key]) X.data[c.key] = c.value; } else if (!X.data[c.key]) store('delete', c.key); c.continue(); }; q.onerror = function () { done(); };
        }).catch(done); } catch (e) { done(); } };
        window.addEventListener('load', function () { setTimeout(start, 0); });
    });
    var ser = A.serialize; A.serialize = function (d) { var o = ser(d), m = light ? {} : X.used(d || A.doc); if (Object.keys(m).length) o.images = m; return o; };
    var load = A.loadInto; A.loadInto = function (d, data) {
        if (data && data.images) Object.keys(data.images).forEach(function (k) { X.put(k, data.images[k]); }); load(d, data);
        d.ents = d.ents.filter(function (e) { return !is(e) || (e.p && isFinite(e.p.x) && isFinite(e.p.y) && e.w > 0 && e.h > 0); });
    };
    var save = A.saveSession; A.saveSession = function () { light = true; try { save(); } finally { light = false; } };

    // ---------- shape ----------
    X.corners = function (e) { // lower left, lower right, upper right, upper left
        var c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), f = e.flip ? -1 : 1; return [[0, 0], [e.w, 0], [e.w, e.h * f], [0, e.h * f]].map(function (q) { return { x: e.p.x + q[0] * c - q[1] * s, y: e.p.y + q[0] * s + q[1] * c }; });
    };
    X.scaleBy = function (e, k, at) { E.transform(e, G.mat.scale(at, k)); };
    X.draw = function (c, e, col, o) {
        var im = X.pic(e.img), mark = !!o.color, q;
        if (!o.widen && !o.dash && !o.noDash) { // the marks for hover and selection only draw the edge
            var z = A.doc.view.scale, s = A.w2s(e.p); c.save(); c.translate(s.x, s.y); c.rotate(-(e.rot || 0)); if (e.flip) c.scale(1, -1);
            c.globalAlpha *= e.opacity == null ? 1 : Math.max(0, Math.min(1, e.opacity));
            if (im) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, -e.h * z, e.w * z, e.h * z); }
            else { mark = true; col = col || '#9a9a9a'; }
            c.restore();
        }
        if (!mark) return;
        q = X.corners(e).map(A.w2s); c.beginPath(); q.forEach(function (p, i) { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); c.closePath(); c.stroke();
        if (!im && !o.color) { c.beginPath(); c.moveTo(q[0].x, q[0].y); c.lineTo(q[2].x, q[2].y); c.moveTo(q[1].x, q[1].y); c.lineTo(q[3].x, q[3].y); c.stroke(); }
    };
    X.first = function (ents) { return ents.some(is) ? ents.filter(is).concat(ents.filter(function (e) { return !is(e); })) : ents; }; // pictures lie under everything

    // ---------- Import Image ----------
    X.shrink = function (im) { // as a data URL that fits MAX
        var side = 2000, big = Math.max(im.naturalWidth || im.width, im.naturalHeight || im.height) || 1000, w = im.naturalWidth || im.width || 1000, t = im.naturalHeight || im.height || 1000, url = '';
        for (var i = 0; i < 12; i++) {
            var k = Math.min(1, side / big), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(t * k)); var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
            for (var q = 0.88; q > 0.6; q -= 0.12) { url = c.toDataURL('image/webp', q); if (!/^data:image\/webp/.test(url)) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); url = c.toDataURL('image/jpeg', q); } if (url.length <= MAX) return url; }
            side = Math.min(side, big) * 0.8;
        }
        return url;
    };
    function layer(d) { var l = d.layers.filter(function (x) { return x.name === X.LAYER; })[0]; if (!l) d.layers.push(l = { name: X.LAYER, color: '#9a9a9a', lw: 'default', lt: 'Continuous', on: true, locked: false }); l.on = true; l.locked = false; return l; }
    X.add = function (im, name) { // in the middle of the view, on the picture layer
        var url = X.shrink(im), key = keyOf(url); if (!X.put(key, url)) return null;
        var v = A.viewTarget ? A.viewTarget() : A.doc.view, w = im.naturalWidth || im.width || 1000, t = im.naturalHeight || im.height || 1000, k = Math.min(A.cw * 0.6 / w, A.ch * 0.6 / t) / v.scale, d = A.doc;
        A.snapshot(); layer(d);
        var e = { type: 'image', img: key, name: String(name || 'Picture').slice(0, 120), p: { x: v.cx - w * k / 2, y: v.cy - t * k / 2 }, w: w * k, h: t * k, rot: 0, opacity: 1, layer: X.LAYER, color: 'bylayer', lw: 'bylayer', lt: 'bylayer' };
        A.add(e); A.setSel([e]); A.emit('layers'); return e;
    };
    X.file = function (f) {
        return new Promise(function (done) {
            var url = URL.createObjectURL(f), im = new Image();
            im.onload = function () { var e = X.add(im, f.name); URL.revokeObjectURL(url); if (e) A.toast('Picture added. Tap Human Scale to give it its real size'); else A.toast('That picture could not be used', 'warn'); done(e); };
            im.onerror = function () { URL.revokeObjectURL(url); A.toast('That picture could not be opened. Try a JPG or PNG', 'warn'); done(null); };
            im.src = url;
        });
    };
    A.define('IMAGEREF', ['IMAGE', 'IMAGEATTACH'], function () {
        if (A.tab !== 'doc') { A.tab = 'doc'; A.emit('doc'); }
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
        inp.onchange = function () { var f = inp.files && inp.files[0]; inp.remove(); if (f) X.file(f); };
        document.body.appendChild(inp); inp.click();
    }, { instant: true, label: 'Import Image' });

    // ---------- Human Scale ----------
    // Two taps on something in the picture whose real size is known, and that size. A person is the first guess, the same height as the human reference
    var lastTall = 0;
    A.define('IMAGESCALE', ['HUMANSCALE'], async function () {
        var WHOLE = 'Whole picture', all = A.doc.ents.filter(function (e) { return is(e) && A.pickable(e); }), e = A.selected().filter(is)[0];
        if (!e && !all.length) { A.toast('Import a picture first', 'warn'); return; }
        if (!e && all.length === 1) e = all[0];
        if (!e) { var s = await A.getEntity('Select the picture', { filter: is }); if (!s) return; e = s.e; }
        A.setSel([e]);
        var raw = function (p) { return A.lastClick && A.lastClick.p === p ? A.lastClick.w : p; }, a, b, real, from; // where the finger was, not the nearest snap point
        a = await A.getPoint('Tap the bottom of a person or thing in it', { osnap: false, keywords: [WHOLE] }); if (!a) return;
        if (a.kw) { var q = X.corners(e); a = G.mid(q[0], q[1]); b = G.mid(q[3], q[2]); }
        else {
            a = { x: raw(a).x, y: raw(a).y };
            b = await A.getPoint('Now tap the top', { osnap: false, base: a, plain: true, rubber: false, preview: function () { return [{ type: 'line', a: a, b: { x: A.mouse.w.x, y: A.mouse.w.y }, color: '#2ee66b', layer: '0' }]; } }); if (!b) return; b = { x: raw(b).x, y: raw(b).y };
        }
        from = G.dist(a, b); if (!(from * A.doc.view.scale > 3)) { A.toast('Those two points are too close together', 'warn'); return; }
        real = await A.getNumber('How tall is that in real life', { def: lastTall || A.human.HEIGHT, tapDef: true }); if (!(real > 0)) return; lastTall = real;
        if (A.doc.ents.indexOf(e) < 0) return;
        A.snapshot(); X.scaleBy(e, real / from, a); A.changed(); A.setSel([e]);
        var bx = E.bbox(e), v = A.viewTarget ? A.viewTarget() : A.doc.view, sw = (bx.x2 - bx.x1) * v.scale / A.cw, sh = (bx.y2 - bx.y1) * v.scale / A.ch, big = Math.max(sw, sh);
        if (big > 1.2 || big < 0.15 || bx.x2 < v.cx - A.cw / 2 / v.scale || bx.x1 > v.cx + A.cw / 2 / v.scale) { var m = Math.max(bx.x2 - bx.x1, bx.y2 - bx.y1) * 0.2; A.zoomTo({ x1: bx.x1 - m, y1: bx.y1 - m, x2: bx.x2 + m, y2: bx.y2 + m }); }
        A.toast('The picture is at human scale: ' + E.len(real) + ' tall where you tapped');
    }, { label: 'Human Scale' });

    // ---------- Properties ----------
    X.rows = function (e, r) { // r: { row, num, h }
        var h = r.h, pct = function () { return Math.round((e.opacity == null ? 1 : e.opacity) * 100); }, first = true, sl = h('input', { type: 'range', min: 0, max: 100, step: 1, value: pct(), 'aria-label': 'Opacity' }), out = h('output', { text: pct() + '%' });
        sl.addEventListener('input', function () { if (first) { A.snapshot(); first = false; } e.opacity = sl.value / 100; out.textContent = sl.value + '%'; A.redraw(); });
        sl.addEventListener('change', function () { first = true; A.changed(); });
        var size = function (k) { return function (v) { if (v > 0) X.scaleBy(e, v / e[k], { x: e.p.x, y: e.p.y }); }; };
        return [r.row('Opacity', h('div', { class: 'Img_Opacity' }, [sl, out])), r.row('Width', r.num(e, function () { return e.w; }, size('w'))), r.row('Height', r.num(e, function () { return e.h; }, size('h'))),
            r.row('Rotation', r.num(e, function () { return G.deg(G.normA(e.rot || 0)); }, function (v) { var q = X.corners(e), c = G.mid(q[0], q[2]); E.transform(e, G.mat.rotate(c, G.rad(v) - (e.rot || 0))); }, true)),
            r.row('Position X', r.num(e, function () { return e.p.x; }, function (v) { e.p.x = v; })), r.row('Position Y', r.num(e, function () { return e.p.y; }, function (v) { e.p.y = v; })), r.row('Picture', r.ro(e.name || ''))];
    };
})(window.EdgeCAD, window.E, window.G);
