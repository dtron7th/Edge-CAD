// Xuan CAD files: save / open (.ecad), DXF import & export (AutoCAD R12), PNG export, sharing.
// On the tablet, drawings are saved to Documents/XuanCAD through the Capacitor Filesystem plugin.
(function () {
    'use strict';
    var A = window.EdgeCAD, F = A.files = {};
    var cap = window.Capacitor, plug = cap && cap.Plugins ? cap.Plugins : {};
    F.native = !!(cap && cap.isNativePlatform && cap.isNativePlatform() && plug.Filesystem);
    var FS = plug.Filesystem, FOLDER = 'XuanCAD', OLD = 'EdgeCAD'; // the app was called Edge CAD: drawings saved then still show up and open
    F.dir = 'DOCUMENTS';

    function webStore() { try { return JSON.parse(localStorage.getItem('edgecad.files') || '{}'); } catch (e) { return {}; } }
    function webSave(st) { localStorage.setItem('edgecad.files', JSON.stringify(st)); }

    F.where = function () { return F.native ? (F.dir === 'DOCUMENTS' ? 'Documents/XuanCAD on this tablet' : 'Xuan CAD app storage') : 'this browser'; };

    F.write = async function (name, text) {
        if (!F.native) {
            var st = webStore(); st[name] = { data: text, mtime: Date.now() }; webSave(st);
            return;
        }
        try {
            await FS.writeFile({ path: FOLDER + '/' + name, data: text, directory: F.dir, encoding: 'utf8', recursive: true });
        } catch (err) {
            if (F.dir !== 'DATA') { F.dir = 'DATA'; return F.write(name, text); }
            throw err;
        }
    };
    F.read = async function (name) {
        if (!F.native) { var st = webStore(); if (!st[name]) throw new Error('File not found'); return st[name].data; }
        var r;
        try { r = await FS.readFile({ path: FOLDER + '/' + name, directory: F.dir, encoding: 'utf8' }); }
        catch (e) { r = await FS.readFile({ path: OLD + '/' + name, directory: F.dir, encoding: 'utf8' }); }
        return r.data;
    };
    F.list = async function () {
        if (!F.native) {
            var st = webStore();
            return Object.keys(st).map(function (k) { return { name: k, mtime: st[k].mtime, size: st[k].data.length }; })
                .sort(function (a, b) { return b.mtime - a.mtime; });
        }
        var seen = {}, all = [];
        for (var i = 0; i < 2; i++) { // a drawing in both folders is shown once, as its newer copy in the new folder
            try {
                var r = await FS.readdir({ path: [FOLDER, OLD][i], directory: F.dir });
                (r.files || []).forEach(function (f) {
                    f = typeof f === 'string' ? { name: f } : { name: f.name, mtime: +f.mtime || 0, size: f.size };
                    if (/\.(ecad|dxf)$/i.test(f.name) && !seen[f.name]) { seen[f.name] = 1; all.push(f); }
                });
            } catch (e) { /* that folder is not there */ }
        }
        return all.sort(function (a, b) { return (b.mtime || 0) - (a.mtime || 0); });
    };
    F.remove = async function (name) {
        if (!F.native) { var st = webStore(); delete st[name]; webSave(st); return; }
        var gone = 0, last;
        for (var i = 0; i < 2; i++) { try { await FS.deleteFile({ path: [FOLDER, OLD][i] + '/' + name, directory: F.dir }); gone++; } catch (e) { last = e; } }
        if (!gone) throw last;
    };

    function safeName(n, ext) {
        n = (n || 'Drawing').trim().replace(/[\\/:*?"<>|]+/g, '-');
        if (!new RegExp('\\.' + ext + '$', 'i').test(n)) n = n.replace(/\.(ecad|dxf|png)$/i, '') + '.' + ext;
        return n;
    }

    F.save = async function (asNew) {
        var d = A.doc;
        if (A.req) A.cancel();
        var name = d.name;
        if (asNew || !d.saved || !/\.ecad$/i.test(name)) {
            name = await A.ui.promptDialog('Save drawing as', name.replace(/\.(ecad|dxf)$/i, ''), 'Save');
            if (!name) return false;
            name = safeName(name, 'ecad');
        }
        try {
            await F.write(name, JSON.stringify(A.serialize(d)));
            d.name = name; d.saved = true; d.dirty = false;
            A.emit('doc'); A.emit('files'); A.saveSession();
            A.toast('Saved ' + name + ' to ' + F.where());
            return true;
        } catch (err) {
            A.toast('Could not save: ' + (err.message || err), 'warn');
            return false;
        }
    };
    F.openSaved = async function (name) {
        var open = A.docs.filter(function (d) { return d.name === name && d.saved; })[0];
        if (open) { A.setDoc(open); return; }
        try {
            var text = await F.read(name);
            F.openText(name, text);
        } catch (err) { A.toast('Could not open ' + name + ': ' + (err.message || err), 'warn'); }
    };
    F.openText = function (name, text) {
        var data;
        if (/\.dxf$/i.test(name) || /^\s*0\s*\r?\n\s*SECTION/.test(text)) {
            data = F.parseDXF(text);
            name = name.replace(/\.dxf$/i, '') + '.ecad';
        } else {
            try { data = JSON.parse(text); } catch (e) { A.toast('That file is not a Xuan CAD drawing or a DXF file', 'warn'); return; }
        }
        var cur = A.doc;
        if (cur && A.human.blank(cur) && !cur.dirty && !cur.saved && A.docs.length === 1) A.docs.splice(A.docs.indexOf(cur), 1);
        var d = A.newDoc(name, data);
        if (data.toMM && data.toMM !== 1) d.ents.forEach(function (e) { E.transform(e, G.mat.scale({ x: 0, y: 0 }, data.toMM)); });
        d.saved = /\.ecad$/i.test(name) && !data.imported; d.dirty = !!data.imported;
        A.setDoc(d);
        A.zoomExtents();
        A.saveSession();
        A.toast('Opened ' + name + ' (' + d.ents.length + ' objects)');
    };
    // pick a file from the tablet (Files app, Drive, downloads...)
    F.openDevice = function () {
        var inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.ecad,.dxf,.json,application/json,application/dxf,image/vnd.dxf,text/plain,application/octet-stream';
        inp.style.display = 'none';
        inp.onchange = function () {
            var f = inp.files && inp.files[0];
            if (!f) return;
            var rd = new FileReader();
            rd.onload = function () { F.openText(f.name, String(rd.result)); };
            rd.readAsText(f);
            inp.remove();
        };
        document.body.appendChild(inp);
        inp.click();
    };

    // save a file the user can take anywhere (export): native -> Documents/XuanCAD + share sheet, web -> download
    F.exportFile = async function (name, data, mime, isBase64) {
        if (F.native) {
            try {
                var opts = { path: FOLDER + '/' + name, data: data, directory: F.dir, recursive: true };
                if (!isBase64) opts.encoding = 'utf8';
                var w = await FS.writeFile(opts);
                A.emit('files');
                A.toast('Exported ' + name + ' to ' + F.where());
                return w.uri;
            } catch (err) { A.toast('Export failed: ' + (err.message || err), 'warn'); return null; }
        }
        var blob = isBase64 ? b64Blob(data, mime) : new Blob([data], { type: mime });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        A.toast('Downloaded ' + name);
        return null;
    };
    function b64Blob(b64, mime) {
        var bin = atob(b64), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: mime });
    }
    F.share = async function () {
        var d = A.doc, name = safeName(d.name, 'ecad'), text = JSON.stringify(A.serialize(d));
        if (F.native && plug.Share) {
            try {
                var w = await FS.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
                await plug.Share.share({ title: name, text: 'Xuan CAD drawing', url: w.uri, dialogTitle: 'Share ' + name });
            } catch (err) { if (!/cancel/i.test(String(err && err.message))) A.toast('Share failed: ' + (err.message || err), 'warn'); }
            return;
        }
        if (navigator.share && window.File) {
            try { await navigator.share({ files: [new File([text], name, { type: 'application/json' })], title: name }); return; } catch (e) { /* fall back to download */ }
        }
        F.exportFile(name, text, 'application/json');
    };
    F.exportDXF = function () { return F.exportFile(safeName(A.doc.name, 'dxf'), F.toDXF(A.doc), 'application/dxf'); };
    F.exportPNG = function () {
        var cv = A.canvas, url;
        if (A.three && A.three.on) { var im = A.three.image(); im.x.drawImage(cv, 0, 0); url = im.c.toDataURL('image/png'); } else url = cv.toDataURL('image/png');
        return F.exportFile(safeName(A.doc.name, 'png'), url.split(',')[1], 'image/png', true);
    };

    // ---------- AutoCAD color index ----------
    var ACI = { 1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff', 7: '#ffffff', 8: '#808080', 9: '#c0c0c0' };
    F.aciToHex = function (i) {
        i = Math.abs(+i || 7);
        if (ACI[i]) return ACI[i];
        if (i >= 250) { var g = Math.round(51 + (i - 250) * 40.8); return '#' + [g, g, g].map(h2).join(''); }
        if (i >= 10 && i <= 249) {
            var hue = Math.floor((i - 10) / 10) * 15, k = i % 10, lv = [1, 1, 0.65, 0.65, 0.5, 0.5, 0.3, 0.3, 0.15, 0.15][k], pastel = k % 2 === 1;
            return hsvHex(hue, pastel ? 0.5 : 1, lv);
        }
        return '#ffffff';
    };
    F.hexToAci = function (hex) {
        hex = (hex || '').toLowerCase();
        for (var k in ACI) if (ACI[k] === hex) return +k;
        var best = 7, bd = Infinity, c = rgb(hex);
        for (var i = 1; i < 256; i++) {
            var q = rgb(F.aciToHex(i)), d = Math.pow(q[0] - c[0], 2) + Math.pow(q[1] - c[1], 2) + Math.pow(q[2] - c[2], 2);
            if (d < bd) { bd = d; best = i; }
        }
        return best;
    };
    function h2(n) { return ('0' + Math.max(0, Math.min(255, Math.round(n))).toString(16)).slice(-2); }
    function rgb(hex) { var n = parseInt((hex || '#ffffff').replace('#', '').slice(0, 6), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
    function hsvHex(h, s, v) {
        var f = function (n) { var k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
        return '#' + [f(5), f(3), f(1)].map(function (x) { return h2(x * 255); }).join('');
    }

    // ---------- DXF export (R12 ASCII, opens in AutoCAD and most CAD apps) ----------
    F.toDXF = function (d) {
        var out = [], w = function (code, val) { out.push(String(code), String(val)); };
        var num = function (v) { return (Math.abs(v) < 1e-12 ? 0 : v).toFixed(8).replace(/0+$/, '').replace(/\.$/, '.0'); };
        var ltName = function (n) { return (n || 'Continuous').toUpperCase(); };
        w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1009'); w(9, '$INSUNITS'); w(70, 4); w(0, 'ENDSEC');
        w(0, 'SECTION'); w(2, 'TABLES');
        w(0, 'TABLE'); w(2, 'LTYPE'); w(70, Object.keys(A.LINETYPES).length);
        Object.keys(A.LINETYPES).forEach(function (k) {
            var pat = A.LINETYPES[k] || [];
            w(0, 'LTYPE'); w(2, ltName(k)); w(70, 0); w(3, k); w(72, 65); w(73, pat.length);
            var total = pat.reduce(function (s, x) { return s + x; }, 0); w(40, num(total));
            pat.forEach(function (x, i) { w(49, num(i % 2 ? -x : x)); });
        });
        w(0, 'ENDTAB');
        w(0, 'TABLE'); w(2, 'LAYER'); w(70, d.layers.length);
        d.layers.forEach(function (l) { w(0, 'LAYER'); w(2, l.name); w(70, l.locked ? 4 : 0); w(62, (l.on === false ? -1 : 1) * F.hexToAci(l.color)); w(6, ltName(l.lt)); });
        w(0, 'ENDTAB'); w(0, 'ENDSEC');
        w(0, 'SECTION'); w(2, 'ENTITIES');
        var common = function (e) {
            w(8, e.layer || '0');
            if (e.color && e.color !== 'bylayer') w(62, F.hexToAci(e.color));
            if (e.lt && e.lt !== 'bylayer') w(6, ltName(e.lt));
        };
        var line = function (e, a, b) { w(0, 'LINE'); common(e); w(10, num(a.x)); w(20, num(a.y)); w(30, 0); w(11, num(b.x)); w(21, num(b.y)); w(31, 0); };
        var poly = function (e, pts, closed) {
            w(0, 'POLYLINE'); common(e); w(66, 1); w(10, 0); w(20, 0); w(30, 0); w(70, closed ? 1 : 0);
            pts.forEach(function (p) { w(0, 'VERTEX'); w(8, e.layer || '0'); w(10, num(p.x)); w(20, num(p.y)); w(30, 0); if (p.b) w(42, num(p.b)); });
            w(0, 'SEQEND'); w(8, e.layer || '0');
        };
        var text = function (e, p, h, rot, str) { w(0, 'TEXT'); common(e); w(10, num(p.x)); w(20, num(p.y)); w(30, 0); w(40, num(h)); w(1, str); if (rot) w(50, num(G.deg(rot))); };
        var emit = function (e) {
            switch (e.type) {
                case 'line': line(e, e.a, e.b); break;
                case 'circle': w(0, 'CIRCLE'); common(e); w(10, num(e.c.x)); w(20, num(e.c.y)); w(30, 0); w(40, num(e.r)); break;
                case 'arc': w(0, 'ARC'); common(e); w(10, num(e.c.x)); w(20, num(e.c.y)); w(30, 0); w(40, num(e.r)); w(50, num(G.deg(G.normA(e.a1)))); w(51, num(G.deg(G.normA(e.a2)))); break;
                case 'pline': poly(e, e.pts, e.closed); break;
                case 'ellipse': var ep = G.ellipsePoints(e, 72); ep.pop(); poly(e, ep, true); break;
                case 'spline': var sp = G.splinePoints(e.pts, e.closed, 12); if (e.closed) sp.pop(); poly(e, sp, e.closed); break;
                case 'point': w(0, 'POINT'); common(e); w(10, num(e.p.x)); w(20, num(e.p.y)); w(30, 0); break;
                case 'text': text(e, e.p, e.h, e.rot, e.text); break;
                case 'dim': (E.explode(e) || []).forEach(function (x) { x.layer = e.layer; x.color = e.color; emit(x); }); break;
                case 'hatch': e.loops.forEach(function (lp) { poly(e, lp, true); }); break;
                case 'elec':
                    if (e.pts) { poly(e, e.pts, false); break; }
                    if (e.look) { A.elec.lookEnts(e).forEach(emit); break; }
                    E.prims(e).forEach(function (p) { if (p.t === 'seg') line(e, p.a, p.b); else { w(0, 'CIRCLE'); common(e); w(10, num(p.cx)); w(20, num(p.cy)); w(30, 0); w(40, num(p.r)); } }); break;
            }
        };
        d.ents.forEach(emit);
        w(0, 'ENDSEC'); w(0, 'EOF');
        return out.join('\r\n') + '\r\n';
    };

    // ---------- DXF import ----------
    F.parseDXF = function (text) {
        var lines = text.split(/\r?\n/), pairs = [];
        for (var i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i], 10), lines[i + 1].trim()]);
        var layers = {}, ents = [], section = null, k = 0;
        // drawings are kept in millimetres. A file that does not name its unit is read in millimetres, or in inches while Imperial is on
        var us = /\$INSUNITS\s+70\s+(\d+)/.exec(text), toMM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 10: 914.4 }[us ? us[1] : 0] || (A.units.imperial() ? 25.4 : 1);
        var take = function () {
            var obj = { type: pairs[k][1], codes: [] };
            k++;
            while (k < pairs.length && pairs[k][0] !== 0) { obj.codes.push(pairs[k]); k++; }
            return obj;
        };
        var get = function (o, c, d) { for (var i = 0; i < o.codes.length; i++) if (o.codes[i][0] === c) return o.codes[i][1]; return d; };
        var getN = function (o, c, d) { var v = get(o, c, null); return v == null ? d : parseFloat(v); };
        var base = function (o) {
            var c = get(o, 62, null), lt = get(o, 6, null);
            return {
                layer: get(o, 8, '0'), color: c == null || +c === 256 || +c === 0 ? 'bylayer' : F.aciToHex(+c),
                lw: 'bylayer', lt: lt && !/^BYLAYER$/i.test(lt) ? matchLt(lt) : 'bylayer'
            };
        };
        var matchLt = function (n) { var keys = Object.keys(A.LINETYPES); for (var i = 0; i < keys.length; i++) if (keys[i].toUpperCase() === n.toUpperCase()) return keys[i]; return 'Continuous'; };
        while (k < pairs.length) {
            var pr = pairs[k];
            if (pr[0] === 0 && pr[1] === 'SECTION') { k++; section = pairs[k] ? pairs[k][1] : null; k++; continue; }
            if (pr[0] === 0 && pr[1] === 'ENDSEC') { section = null; k++; continue; }
            if (pr[0] !== 0) { k++; continue; }
            var o = take();
            if (section === 'TABLES' && o.type === 'LAYER') {
                var nm = get(o, 2, '0'), col = getN(o, 62, 7);
                layers[nm] = { name: nm, color: F.aciToHex(Math.abs(col)), lw: 'default', lt: matchLt(get(o, 6, 'Continuous')), on: col >= 0, locked: (getN(o, 70, 0) & 4) === 4 };
                continue;
            }
            if (section !== 'ENTITIES') continue;
            var b = base(o), e = null;
            switch (o.type) {
                case 'LINE': e = { type: 'line', a: { x: getN(o, 10, 0), y: getN(o, 20, 0) }, b: { x: getN(o, 11, 0), y: getN(o, 21, 0) } }; break;
                case 'CIRCLE': e = { type: 'circle', c: { x: getN(o, 10, 0), y: getN(o, 20, 0) }, r: getN(o, 40, 1) }; break;
                case 'ARC': e = { type: 'arc', c: { x: getN(o, 10, 0), y: getN(o, 20, 0) }, r: getN(o, 40, 1), a1: G.rad(getN(o, 50, 0)), a2: G.rad(getN(o, 51, 360)) }; break;
                case 'POINT': e = { type: 'point', p: { x: getN(o, 10, 0), y: getN(o, 20, 0) } }; break;
                case 'TEXT': case 'MTEXT':
                    var str = (get(o, 1, '') || '').replace(/\\P/g, ' ').replace(/\{\\[^;]*;|\}/g, '');
                    e = { type: 'text', p: { x: getN(o, 10, 0), y: getN(o, 20, 0) }, h: getN(o, 40, 2.5), rot: G.rad(getN(o, 50, 0)), text: str };
                    break;
                case 'LWPOLYLINE':
                    var pts = [], cur = null;
                    o.codes.forEach(function (c) {
                        if (c[0] === 10) { cur = { x: parseFloat(c[1]), y: 0 }; pts.push(cur); }
                        else if (c[0] === 20 && cur) cur.y = parseFloat(c[1]);
                        else if (c[0] === 42 && cur) cur.b = parseFloat(c[1]);
                    });
                    if (pts.length >= 2) e = { type: 'pline', pts: pts, closed: (getN(o, 70, 0) & 1) === 1 };
                    break;
                case 'POLYLINE':
                    var vp = [], flags = getN(o, 70, 0);
                    while (k < pairs.length && pairs[k][0] === 0 && pairs[k][1] === 'VERTEX') {
                        var v = take(), vf = getN(v, 70, 0);
                        if (vf & 128 && !(vf & 64)) continue; // mesh face record
                        vp.push({ x: getN(v, 10, 0), y: getN(v, 20, 0), b: getN(v, 42, 0) || undefined });
                    }
                    if (k < pairs.length && pairs[k][1] === 'SEQEND') take();
                    if (vp.length >= 2) e = { type: 'pline', pts: vp, closed: (flags & 1) === 1 };
                    break;
                case 'ELLIPSE':
                    var mx = getN(o, 11, 1), my = getN(o, 21, 0), ratio = getN(o, 40, 1), ma = Math.hypot(mx, my);
                    e = { type: 'ellipse', c: { x: getN(o, 10, 0), y: getN(o, 20, 0) }, rx: ma, ry: ma * ratio, rot: Math.atan2(my, mx) };
                    break;
                case 'SPLINE':
                    var fit = [], ctl = [], last = null, lastF = null;
                    o.codes.forEach(function (c) {
                        if (c[0] === 11) { lastF = { x: parseFloat(c[1]), y: 0 }; fit.push(lastF); }
                        else if (c[0] === 21 && lastF) lastF.y = parseFloat(c[1]);
                        else if (c[0] === 10) { last = { x: parseFloat(c[1]), y: 0 }; ctl.push(last); }
                        else if (c[0] === 20 && last) last.y = parseFloat(c[1]);
                    });
                    var sp = fit.length >= 2 ? fit : ctl;
                    if (sp.length >= 2) e = { type: 'spline', pts: sp, closed: (getN(o, 70, 0) & 1) === 1 };
                    break;
            }
            if (e) { Object.assign(e, b); ents.push(e); if (!layers[e.layer]) layers[e.layer] = { name: e.layer, color: '#ffffff', lw: 'default', lt: 'Continuous', on: true, locked: false }; }
        }
        var ll = Object.keys(layers).map(function (n) { return layers[n]; });
        if (!layers['0']) ll.unshift({ name: '0', color: '#ffffff', lw: 'default', lt: 'Continuous', on: true, locked: false });
        return { entities: ents, layers: ll, imported: true, toMM: toMM };
    };
})();
