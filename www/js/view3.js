/* Xuan CAD 3D view: the camera, the WebGL picture, and the 2D drawing standing in the 3D space.
   The 3D model of a drawing is doc.m3 (see three.js). The view itself is doc.cam3. Z is up, lengths are mm.
   While the 3D view is on, A.w2s and A.s2w go through the camera to the plane of the 2D drawing ("the sheet"), so every 2D tool,
   snap and grip of core.js works on the drawing as it stands in the 3D view.
   Simple 2D objects are drawn as lines and areas; text, electrical parts, pictures and simulations are drawn by their own
   2D code on a picture that is put on the sheet (sheetPicture). */
(function (A, E, G, K) {
    'use strict';
    var V = K.V, X = K.X, T = A.three = { on: false, style: 'shaded', ver: 0, proj: false, mode: null };
    var gl = null, glc = null, P = {}, TAU = Math.PI * 2;

    // ---------- the model of this drawing ----------
    T.blank = function () { return { mesh: K.mesh(), defs: {}, insts: [], notes: [], axes: null, flat: false, nid: 1 }; };
    T.model = function (d) { d = d || A.doc; return d.m3 || (d.m3 = T.blank()); };
    T.hasModel = function (d) { var m = (d || A.doc).m3; return !!m && (m.mesh.e.length > 0 || m.insts.length > 0 || m.notes.length > 0); };

    // ---------- camera: t = what it looks at, d = how far, yaw and pitch ----------
    T.FOV = 35;
    T.cam = function (d) { d = d || A.doc; return d.cam3 || (d.cam3 = { t: [1400, 0, 900], d: 7600, yaw: 0.55, pitch: 0.35, flat: false }); };
    T.axesOf = function (c) { // right, up, forward
        c = c || T.cam(); var cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), f = [-sy * cp, cy * cp, -sp], r = [cy, sy, 0]; return { r: r, u: V.cross(r, f), f: f };
    };
    T.eye = function (c) { c = c || T.cam(); return V.mad(c.t, T.axesOf(c).f, -c.d); };
    var focal = function () { return A.ch / 2 / Math.tan(T.FOV * Math.PI / 360); };
    var now = null; // the camera worked out for this frame
    T.look = function () { var c = T.cam(), a = T.axesOf(c); return (now = { r: a.r, u: a.u, f: a.f, e: V.mad(c.t, a.f, -c.d), F: focal(), d: c.d, flat: !!c.flat }); };
    T.project = function (p) { // screen place and depth. z <= 0: behind the camera
        var c = now || T.look(), q = V.sub(p, c.e), z = V.dot(q, c.f), k = c.F / (c.flat ? c.d : Math.max(z, 1e-6)); return { x: A.cw / 2 + V.dot(q, c.r) * k, y: A.ch / 2 - V.dot(q, c.u) * k, z: c.flat ? Math.max(z, 1e-6) : z };
    };
    T.ray = function (x, y) {
        var c = now || T.look(), a = (x - A.cw / 2) / c.F, b = (A.ch / 2 - y) / c.F; if (c.flat) return { o: V.mad(V.mad(V.mad(c.e, c.r, a * c.d), c.u, b * c.d), c.f, -c.d * 50), d: c.f }; return { o: c.e, d: V.norm(V.mad(V.mad(c.f, c.r, a), c.u, b)) };
    };
    T.pxAt = function (p) { var c = now || T.look(); return c.F / (c.flat ? c.d : Math.max(1e-6, V.dot(V.sub(p, c.e), c.f))); }; // pixels for 1 mm there
    T.onPlane = function (r, p, n) { var k = V.dot(r.d, n); if (Math.abs(k) < 1e-6) return null; var t = V.dot(V.sub(p, r.o), n) / k; return t > 0 ? V.mad(r.o, r.d, t) : null; };

    // ---------- the sheet: where the 2D drawing stands ----------
    T.sheet = function () { return T.model().flat ? { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] } : { o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0] }; };
    T.to3 = function (p) { return A.doc.m3 && A.doc.m3.flat ? [p.x, p.y, 0] : [p.x, 0, p.y]; };
    T.to2 = function (p) { return A.doc.m3 && A.doc.m3.flat ? { x: p[0], y: p[1] } : { x: p[0], y: p[2] }; };
    var w2s = A.w2s, s2w = A.s2w;
    A.w2s = function (p) { if (!T.proj) return w2s(p); var q = T.project(T.to3(p)); if (q.z <= (now ? now.d * 1e-4 : 0)) return { x: -1e5, y: -1e5 }; return { x: q.x, y: q.y }; };
    A.s2w = function (x, y) { if (!T.proj) return s2w(x, y); var s = T.sheet(), p = T.onPlane(T.ray(x, y), s.o, s.n); if (!p) { var r = T.ray(x, y); p = V.mad(r.o, r.d, 1e6); } return T.to2(p); };

    // ---------- on and off ----------
    var hold = function (d) { if (!d.view2) { d.view2 = d.view; d.view = { cx: 0, cy: 0, scale: 1, three: true }; } }, free = function (d) { if (d.view2) { d.view = d.view2; d.view2 = null; } };
    T.enter = function () {
        if (T.on) return true; if (!start()) { A.toast('This device cannot show 3D (WebGL is off)', 'warn'); return false; }
        if (A.stopViewMotion) A.stopViewMotion(true); if (A.cmd) A.cancel(); T.on = T.proj = true; if (A.tab !== 'doc') { A.tab = 'doc'; A.emit('doc'); } hold(A.doc);
        glc.hidden = false; document.body.classList.add('Three'); if (!A.doc.cam3) T.extents(true); T.ver++; A.emit('three'); A.redraw(); return true;
    };
    T.leave = function () {
        if (!T.on) return; if (A.cmd) A.cancel(); T.mode = null; T.on = T.proj = false; A.docs.forEach(free); glc.hidden = true; document.body.classList.remove('Three'); A.emit('three'); A.redraw();
    };
    A.on('doc', function () { if (T.on) { A.docs.forEach(function (d) { if (d === A.doc) hold(d); else free(d); }); if (!A.doc.cam3) T.extents(true); T.ver++; } });
    ['change', 'layers', 'settings', 'grains'].forEach(function (k) { A.on(k, function () { T.ver++; }); });

    // ---------- moving the camera ----------
    var back = [], fore = []; T.remember = function () { back.push(JSON.stringify(T.cam())); if (back.length > 40) back.shift(); fore = []; };
    T.previous = function () { if (!back.length) { A.toast('No earlier view'); return; } var c = JSON.parse(back.pop()); T.fly(c, true); };
    var fl = 0; T.fly = function (to, quiet) { // glides to another view
        if (!quiet) T.remember(); cancelAnimationFrame(fl); var c = T.cam(), a = Object.assign({}, c, { t: c.t.slice() }), t0 = performance.now(), dy = to.yaw == null ? 0 : ((to.yaw - a.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; if (to.flat != null) c.flat = to.flat;
        var step = function (t) { var k = Math.max(0, Math.min(1, (t - t0) / 260)); k = k * k * (3 - 2 * k); if (to.t) c.t = V.lerp(a.t, to.t, k); if (to.d) c.d = Math.exp(Math.log(a.d) + (Math.log(to.d) - Math.log(a.d)) * k); c.yaw = a.yaw + dy * k; if (to.pitch != null) c.pitch = a.pitch + (to.pitch - a.pitch) * k; now = null; A.redraw(); if (k < 1) fl = requestAnimationFrame(step); }; step(t0);
    };
    T.stop = function () { cancelAnimationFrame(fl); };
    T.orbit = function (dx, dy, pivot) {
        var c = T.cam(), a = T.axesOf(c), w = V.sub(c.t, pivot), k = [V.dot(w, a.r), V.dot(w, a.u), V.dot(w, a.f)]; c.yaw -= dx * 0.006; c.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, c.pitch + dy * 0.006)); var b = T.axesOf(c);
        c.t = V.add(pivot, V.add(V.add(V.mul(b.r, k[0]), V.mul(b.u, k[1])), V.mul(b.f, k[2]))); now = null; A.redraw();
    };
    T.pan = function (dx, dy, at) { var c = T.cam(), a = T.axesOf(c), k = 1 / T.pxAt(at || c.t); c.t = V.mad(V.mad(c.t, a.r, -dx * k), a.u, dy * k); now = null; A.redraw(); };
    T.zoom = function (sx, sy, f, at) { // f > 1: closer, toward what is under the pointer
        var c = T.cam(), p = at || T.under(sx, sy), a = T.axesOf(c), k = 1 / f; if (c.d * k < 0.5 || c.d * k > 1e9) return;
        if (c.flat) { c.t = V.lerp(p, c.t, k); c.t = V.mad(c.t, a.f, 0); c.d *= k; } else { var e = V.lerp(p, T.eye(c), k); c.d *= k; c.t = V.mad(e, a.f, c.d); } now = null; A.redraw();
    };
    T.turn = function (dx, dy) { var c = T.cam(), e = T.eye(c); c.yaw += dx * 0.004; c.pitch = Math.max(-1.5, Math.min(1.5, c.pitch + dy * 0.004)); c.t = V.mad(e, T.axesOf(c).f, c.d); now = null; A.redraw(); }; // around the eye
    T.under = function (sx, sy) { // the place in space under the pointer, for orbit and zoom
        var h = T.pick(sx, sy), r = T.ray(sx, sy), c = T.cam(), p; if (h) return h.p; var q = A.doc.ents.length && T.on ? A.pickAt(sx, sy) : null, s = T.sheet(); if (q && (p = T.onPlane(r, s.o, s.n))) return p;
        p = T.onPlane(r, [0, 0, 0], [0, 0, 1]); if (p && V.dist(p, T.eye(c)) < c.d * 4) return p; var f = T.axesOf(c).f; return T.onPlane(r, c.t, f) || c.t;
    };
    T.bounds = function (only) { // of everything that shows: [low, high]
        var lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300], put = function (p) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } };
        if (!only) { var b = A.extents(); if (b) { put(T.to3({ x: b.x1, y: b.y1 })); put(T.to3({ x: b.x2, y: b.y2 })); } }
        T.baked().forEach(function (q) { if (q.b.P.length && (typeof only !== 'function' || only(q))) { put(q.b.lo); put(q.b.hi); } }); return hi[0] >= lo[0] ? [lo, hi] : null;
    };
    T.fit = function (b, at, fast) { // at: { yaw, pitch }, else the way it looks now
        if (!b) b = [[-200, -200, 0], [2000, 1000, 1800]]; var c = T.cam(), o = Object.assign({}, c, at || {}), a = T.axesOf(o), m = V.lerp(b[0], b[1], 0.5), F = focal(), d = 1;
        for (var i = 0; i < 8; i++) { var p = [b[i & 1][0], b[i >> 1 & 1][1], b[i >> 2 & 1][2]], q = V.sub(p, m), z = o.flat ? 0 : -V.dot(q, a.f); d = Math.max(d, Math.abs(V.dot(q, a.r)) * F / (A.cw * 0.43) + z, Math.abs(V.dot(q, a.u)) * F / (A.ch * 0.38) + z); }
        var to = { t: m, d: d, yaw: o.yaw, pitch: o.pitch }; if (o.flat != null) to.flat = o.flat; if (fast) { Object.assign(c, to); now = null; } else T.fly(to);
    };
    T.extents = function (fast, at) { T.fit(A.human.blank(A.doc) && !T.hasModel() ? [[-500, -1500, 0], [3600, 1200, 1900]] : T.bounds(), at, fast); }; // an empty drawing: the person and room to build next to them
    // the 2D ways to move the view move the camera
    var zt = A.zoomTo, ze = A.zoomExtents, za = A.zoomAt, pb = A.panBy, fg = A.fling;
    A.zoomTo = function (b) { if (!T.on || (b.three)) return zt(b); T.fit([T.to3({ x: b.x1, y: b.y1 }), T.to3({ x: b.x2, y: b.y2 })].reduce(function (r, p) { return [r[0].map(function (v, i) { return Math.min(v, p[i]); }), r[1].map(function (v, i) { return Math.max(v, p[i]); })]; }, [[1e300, 1e300, 1e300], [-1e300, -1e300, -1e300]])); };
    A.zoomExtents = function () { if (T.on) T.extents(); else ze(); }; A.zoomAt = function (x, y, f) { if (T.on) { T.stop(); T.zoom(x, y, f); } else za(x, y, f); }; A.panBy = function (x, y) { if (T.on) { T.stop(); T.pan(x, y); } else pb(x, y); }; A.fling = function (x, y) { if (!T.on) fg(x, y); };

    // ---------- what is in the model, worked out once for each shape ----------
    var made = new WeakMap(), stamp = 0;
    var bake = function (mesh, x) { var k = x ? x.join() : '', o = made.get(mesh); if (!o) made.set(mesh, o = {}); if (!o[k]) { if (Object.keys(o).length > 60) { o = {}; made.set(mesh, o); } o[k] = { b: K.bake(mesh, x), id: ++stamp }; } return o[k]; };
    T.bake = bake; T.frozen = null;
    T.baked = function (live) { // [{ b, inst, mesh, x }]. live: what shows now, also while a tool is pulling; else what it started from
        if (T.frozen && !live) return T.frozen; var m = T.model(), out = []; if (m.mesh.e.length || m.mesh.f.length) out.push(Object.assign({ inst: null, mesh: m.mesh, x: null }, bake(m.mesh, null)));
        m.insts.forEach(function (i) { var d = m.defs[i.def]; if (d && !i.hide) out.push(Object.assign({ inst: i, mesh: d.mesh, x: i.m }, bake(d.mesh, i.m))); }); return out;
    };
    T.cut = function () { var s = A.doc.m3 && A.doc.m3.notes.filter(function (n) { return n.t === 'sec' && n.on; })[0]; return s ? { n: s.n, d: V.dot(s.n, s.p) } : null; };
    // the nearest face under a screen place
    T.pick = function (sx, sy, ok) {
        var r = T.ray(sx, sy), best = null, bt = Infinity, o = r.o, d = r.d, cut = T.cut();
        T.baked().forEach(function (q) {
            if (ok && !ok(q)) return; var b = q.b, t0 = 0, t1 = bt; for (var i = 0; i < 3; i++) { var s = EPS2, a = (b.lo[i] - s - o[i]) / d[i], z = (b.hi[i] + s - o[i]) / d[i]; if (d[i] === 0) { if (o[i] < b.lo[i] - s || o[i] > b.hi[i] + s) return; continue; } if (a > z) { var w = a; a = z; z = w; } t0 = Math.max(t0, a); t1 = Math.min(t1, z); } if (t0 > t1) return;
            var v = b.tri, ox = o[0], oy = o[1], oz = o[2], dx = d[0], dy = d[1], dz = d[2];
            for (var k = 0, n = v.length; k < n; k += 9) {
                var ax = v[k], ay = v[k + 1], az = v[k + 2], e1x = v[k + 3] - ax, e1y = v[k + 4] - ay, e1z = v[k + 5] - az, e2x = v[k + 6] - ax, e2y = v[k + 7] - ay, e2z = v[k + 8] - az, px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det < 1e-12 && det > -1e-12) continue;
                var id = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * px + ty * py + tz * pz) * id; if (u < -1e-9 || u > 1 + 1e-9) continue; var qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w2 = (dx * qx + dy * qy + dz * qz) * id; if (w2 < -1e-9 || u + w2 > 1 + 1e-9) continue;
                var t = (e2x * qx + e2y * qy + e2z * qz) * id; if (t > 1e-6 && t < bt) { if (cut && V.dot(cut.n, V.mad(o, d, t)) > cut.d + 1e-6) continue; bt = t; best = { q: q, k: b.tf[k / 9] }; }
            }
        });
        if (!best) return null; var p = V.mad(o, d, bt), n = best.q.b.fn[best.k], face = best.q.mesh.f[best.k]; return { t: bt, p: p, n: V.dot(n, d) > 0 ? V.mul(n, -1) : n, fn: n, face: face, inst: best.q.inst, q: best.q, z: T.project(p).z };
    };
    var EPS2 = 0.01;
    // is a place in front of what the pointer hits
    T.seen = function (p, h, px) { if (!h) return true; var z = T.project(p).z; return z <= h.z + (px || 14) * 3 / T.pxAt(h.p) + h.z * 1e-4; };
    T.clipped = function (p) { var c = T.cut(); return !!c && V.dot(c.n, p) > c.d + 1e-3; };
    T.pickEdge = function (sx, sy, tol, h, ok) { // the nearest edge near a screen place
        var best = null, bd = tol; if (h === undefined) h = T.pick(sx, sy);
        T.baked().forEach(function (q) {
            if (ok && !ok(q)) return; var s = q.b.seg; for (var k = 0; k < s.length; k += 6) {
                var c = T.near2([s[k], s[k + 1], s[k + 2]], [s[k + 3], s[k + 4], s[k + 5]], sx, sy); if (!c || c.d >= bd || T.clipped(c.p) || !T.seen(c.p, h, tol)) continue; bd = c.d; best = { edge: q.mesh.e[q.b.se[k / 6]], inst: q.inst, q: q, p: c.p, d: c.d, a: [s[k], s[k + 1], s[k + 2]], b: [s[k + 3], s[k + 4], s[k + 5]] };
            }
        }); return best;
    };
    T.near2 = function (a, b, sx, sy) { // the place on a 3D line nearest to a screen place: { p, d (pixels), s }
        var c = now || T.look(), nz = c.d * 1e-3, za = V.dot(V.sub(a, c.e), c.f), zb = V.dot(V.sub(b, c.e), c.f); if (!c.flat) { if (za < nz && zb < nz) return null; if (za < nz) a = V.lerp(a, b, (nz - za) / (zb - za)); else if (zb < nz) b = V.lerp(b, a, (nz - zb) / (za - zb)); }
        var p = T.project(a), q = T.project(b), dx = q.x - p.x, dy = q.y - p.y, l = dx * dx + dy * dy, t = l < 1e-9 ? 0 : Math.max(0, Math.min(1, ((sx - p.x) * dx + (sy - p.y) * dy) / l)), d = Math.hypot(p.x + dx * t - sx, p.y + dy * t - sy), s = c.flat ? t : t * p.z / (q.z + (p.z - q.z) * t); return { p: V.lerp(a, b, s), d: d, s: s };
    };

    // ---------- WebGL ----------
    var MESH_V = 'attribute vec3 p;attribute vec3 n;attribute vec4 c;uniform mat4 m;varying vec3 N;varying vec4 C;varying vec3 W;void main(){gl_Position=m*vec4(p,1.0);N=n;C=c;W=p;}';
    var MESH_F = 'precision highp float;varying vec3 N;varying vec4 C;varying vec3 W;uniform vec3 eye;uniform vec3 L;uniform vec4 clip;uniform vec3 backc;uniform float alpha;uniform float plain;uniform vec3 view;uniform float flatv;void main(){if(dot(clip.xyz,W)>clip.w)discard;vec3 v=flatv>0.5?-view:normalize(eye-W);vec3 n=normalize(N);bool b=!gl_FrontFacing;if(dot(n,v)<0.0)n=-n;float l=0.46+0.40*max(dot(n,L),0.0)+0.20*max(dot(n,v),0.0);vec3 c=b&&C.a>1.5?backc:C.rgb;if(plain>0.5)l=1.0;gl_FragColor=vec4(c*min(l,1.06),min(C.a>1.5?C.a-2.0:C.a,1.0)*alpha);}';
    var LINE_V = 'attribute vec3 a;attribute vec3 b;attribute vec3 s;attribute vec4 c;uniform mat4 m;uniform vec2 scr;uniform float near;uniform float bias;varying vec4 C;varying vec3 W;void main(){vec4 A=m*vec4(a,1.0);vec4 B=m*vec4(b,1.0);vec3 wa=a;vec3 wb=b;if(A.w<near&&B.w>near){float t=(near-A.w)/(B.w-A.w);A=mix(A,B,t);wa=mix(a,b,t);}else if(B.w<near&&A.w>near){float t=(near-B.w)/(A.w-B.w);B=mix(B,A,t);wb=mix(b,a,t);}vec2 d=(B.xy/B.w-A.xy/A.w)*scr;float l=length(d);d=l>0.0001?d/l:vec2(1.0,0.0);vec4 P=s.x<0.5?A:B;W=s.x<0.5?wa:wb;P.xy+=(vec2(-d.y,d.x)*s.y+d*(s.x*2.0-1.0)*0.35)*s.z/scr*P.w;P.z-=bias*P.w;if(A.w<near&&B.w<near)P=vec4(2.0,2.0,2.0,1.0);gl_Position=P;C=c;}';
    var LINE_F = 'precision highp float;varying vec4 C;varying vec3 W;uniform vec4 clip;uniform vec4 tint;void main(){if(dot(clip.xyz,W)>clip.w)discard;gl_FragColor=tint.a>0.0?tint:C;}';
    var PIC_V = 'attribute vec3 p;attribute vec2 t;uniform mat4 m;uniform float bias;varying vec2 U;varying vec3 W;void main(){gl_Position=m*vec4(p,1.0);gl_Position.z-=bias*gl_Position.w;U=t;W=p;}';
    var PIC_F = 'precision highp float;varying vec2 U;varying vec3 W;uniform sampler2D s;uniform vec4 clip;void main(){if(dot(clip.xyz,W)>clip.w)discard;vec4 c=texture2D(s,U);if(c.a<0.01)discard;gl_FragColor=c;}';
    function prog(v, f, at, un) { var p = gl.createProgram(); [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (x) { var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }); at.forEach(function (a, i) { gl.bindAttribLocation(p, i, a); }); gl.linkProgram(p); var o = { p: p, n: at.length }; un.forEach(function (u) { o[u] = gl.getUniformLocation(p, u); }); return o; }
    function setup() {
        P = { mesh: prog(MESH_V, MESH_F, ['p', 'n', 'c'], ['m', 'eye', 'L', 'clip', 'backc', 'alpha', 'plain', 'view', 'flatv']), line: prog(LINE_V, LINE_F, ['a', 'b', 's', 'c'], ['m', 'scr', 'near', 'bias', 'clip', 'tint']), pic: prog(PIC_V, PIC_F, ['p', 't'], ['m', 'bias', 's', 'clip']) };
        bufs = {}; pic.tex = null; pic.key = '';
    }
    function start() {
        if (gl) return true; var v = document.getElementById('viewport'); glc = document.createElement('canvas'); glc.id = 'gl3'; glc.hidden = true; v.insertBefore(glc, v.firstChild); gl = glc.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) { glc.remove(); return false; }
        glc.addEventListener('webglcontextlost', function (e) { e.preventDefault(); }); glc.addEventListener('webglcontextrestored', function () { setup(); A.redraw(); }); setup(); return true;
    }
    T.canvas = function () { return glc; };
    var bufs = {};
    function fill(name, key, build) { // a buffer that is made again only when its key changes
        var b = bufs[name]; if (b && b.key === key) return b; if (!b) b = bufs[name] = { g: gl.createBuffer() }; var d = build(); b.key = key; b.n = d.n; b.extra = d.extra; gl.bindBuffer(gl.ARRAY_BUFFER, b.g); gl.bufferData(gl.ARRAY_BUFFER, d.a, gl.DYNAMIC_DRAW); return b;
    }
    var point = function (sizes) { var st = sizes.reduce(function (a, b) { return a + b; }, 0) * 4, o = 0; sizes.forEach(function (s, i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, st, o); o += s * 4; }); for (var i = sizes.length; i < 4; i++) gl.disableVertexAttribArray(i); };
    // line list: x1 y1 z1 x2 y2 z2 width r g b a
    var ROW = 13; function lineData(l) { var n = l.length / 11, a = new Float32Array(n * 6 * ROW), k = 0, q = [[0, 1], [0, -1], [1, 1], [1, 1], [0, -1], [1, -1]]; for (var i = 0; i < l.length; i += 11) for (var j = 0; j < 6; j++) { for (var z = 0; z < 6; z++) a[k++] = l[i + z]; a[k++] = q[j][0]; a[k++] = q[j][1]; a[k++] = l[i + 6]; for (z = 7; z < 11; z++) a[k++] = l[i + z]; } return { a: a, n: n * 6 }; }
    var rgb = T.rgb = function (h) { var m = /^#?([0-9a-f]{6})([0-9a-f]{2})?/i.exec(h || ''), n = m ? parseInt(m[1], 16) : 0x888888; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, m && m[2] ? parseInt(m[2], 16) / 255 : 1]; };
    T.FRONT = '#d3d9e2'; T.BACK = '#7d90b0';
    var css = function (c) { if (/^#/.test(c)) return rgb(c); var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return [0.5, 0.5, 0.5, 1]; var p = m[1].split(/[ ,/]+/).map(Number); return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] == null ? 1 : p[3]]; };

    function matrix(c, near, far) { // column major
        var r = c.r, u = c.u, f = c.f, e = c.e, sx = c.F * 2 / A.cw, sy = c.F * 2 / A.ch, tr = [-V.dot(r, e), -V.dot(u, e), -V.dot(f, e)]; // eye space: x right, y up, z forward
        if (c.flat) { var a = 2 / (far - near), b = -(far + near) / (far - near); sx /= c.d; sy /= c.d; return new Float32Array([r[0] * sx, u[0] * sy, f[0] * a, 0, r[1] * sx, u[1] * sy, f[1] * a, 0, r[2] * sx, u[2] * sy, f[2] * a, 0, tr[0] * sx, tr[1] * sy, tr[2] * a + b, 1]); }
        var A1 = (far + near) / (far - near), B1 = -2 * far * near / (far - near); return new Float32Array([r[0] * sx, u[0] * sy, f[0] * A1, f[0], r[1] * sx, u[1] * sy, f[1] * A1, f[1], r[2] * sx, u[2] * sy, f[2] * A1, f[2], tr[0] * sx, tr[1] * sy, tr[2] * A1 + B1, tr[2]]);
    }

    // ---------- the 2D drawing ----------
    var SIMPLE = { line: 1, circle: 1, arc: 1, pline: 1, ellipse: 1, spline: 1 }, simple = function (e) { return SIMPLE[e.type] || (e.type === 'hatch' && e.pattern === 'SOLID'); };
    T.busy2 = function () { return !!(A.physics && A.physics.active) || !!(A.particleSim && (A.particleSim.active || A.particleSim.running)); };
    T.outline = function (e, out) { // pieces of a 2D object: [{ a, b, c }], c the same for pieces of one curve
        out = out || []; var n = 0; if (e.type === 'ellipse' || e.type === 'spline') { E.prims(e).forEach(function (p) { out.push({ a: [p.a.x, p.a.y], b: [p.b.x, p.b.y], c: e.id + '.' }); }); return out; }
        E.prims(e).forEach(function (p) { n++; if (p.t === 'seg') { out.push({ a: [p.a.x, p.a.y], b: [p.b.x, p.b.y] }); return; } var sw = p.full ? TAU : G.sweep(p.a1, p.a2), k = Math.max(2, Math.ceil(sw / TAU * (A.doc.ents.length > 900 ? 48 : K.round(p.r)) - 1e-9)), q = null; for (var i = 0; i <= k; i++) { var w = p.a1 + sw * (i === k && p.full ? 0 : i) / k, z = [p.cx + p.r * Math.cos(w), p.cy + p.r * Math.sin(w)]; if (q) out.push({ a: q, b: z, c: e.id + '.' + n }); q = z; } }); return out;
    };
    function sheetLines() {
        var l = [], t = [], skip = T.held2 || {};
        A.doc.ents.forEach(function (e) {
            if (!simple(e) || !A.visible(e) || skip[e.id]) return; var c = rgb(A.drawColor(A.effColor(e))), w = A.settings.lwt ? Math.max(1.3, A.effLw(e) * 4) : 1.3;
            if (e.type === 'hatch') { var ls = e.loops.map(function (lp) { return lp.map(function (p) { return [p.x, p.y]; }); }), all = [].concat.apply([], ls), n = T.sheet().n; try { K.triangles(ls).forEach(function (i) { var p = T.to3({ x: all[i][0], y: all[i][1] }); t.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], 1); }); } catch (x) { /* an outline without a size */ } return; }
            var lt = A.LINETYPES[A.effLt(e)], k = A.settings.ltscale, sum = lt ? lt.reduce(function (a, b) { return a + b; }, 0) * k : 0, at = 0;
            T.outline(e).forEach(function (s) {
                var L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), put = function (u, v) { var p = T.to3({ x: s.a[0] + (s.b[0] - s.a[0]) * u, y: s.a[1] + (s.b[1] - s.a[1]) * u }), q = T.to3({ x: s.a[0] + (s.b[0] - s.a[0]) * v, y: s.a[1] + (s.b[1] - s.a[1]) * v }); l.push(p[0], p[1], p[2], q[0], q[1], q[2], w, c[0], c[1], c[2], 1); };
                if (!lt || L / sum > 150 || !(sum > 0)) { put(0, 1); return; } var x = 0; while (x < L - 1e-9) { var m = at % sum, i = 0; while (i < lt.length - 1 && m >= lt[i] * k - 1e-9) { m -= lt[i] * k; i++; } var g = Math.max(1e-6, Math.min(L - x, lt[i] * k - m)); if (i % 2 === 0) put(x / L, (x + g) / L); x += g; at += g; }
            });
        }); return { l: l, t: t };
    }
    // text, parts, pictures and whatever a simulation draws
    var pic = { c: null, tex: null, key: '', at: 0, b: null, s: 0 }, later = 0;
    function sheetPicture(c) {
        var sim = T.busy2(), ents = A.doc.ents.filter(function (e) { return A.visible(e) && (sim || !simple(e)) && !(T.held2 && T.held2[e.id]); }); if (!ents.length && !sim) { pic.b = null; return null; }
        var b = { x1: 1e300, y1: 1e300, x2: -1e300, y2: -1e300 }; ents.forEach(function (e) { var q = E.bbox(e); if (!isFinite(q.x1)) return; b.x1 = Math.min(b.x1, q.x1); b.y1 = Math.min(b.y1, q.y1); b.x2 = Math.max(b.x2, q.x2); b.y2 = Math.max(b.y2, q.y2); });
        if (b.x2 < b.x1) return null; var w = b.x2 - b.x1, h = b.y2 - b.y1, pad = Math.max(w, h) * (sim ? 0.3 : 0.03) + 24 / T.pxAt(T.to3({ x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 })); b.x1 -= pad; b.y1 -= pad; b.x2 += pad; b.y2 += pad;
        var s = T.sheet(), see = { x1: 1e300, y1: 1e300, x2: -1e300, y2: -1e300 }, open = false, big = 0; // the part of the sheet on the screen
        for (var i = 0; i < 16; i++) { var u = i % 4 / 4, e2 = i >> 2, sx = e2 === 0 ? u : e2 === 1 ? 1 : e2 === 2 ? 1 - u : 0, sy = e2 === 0 ? 0 : e2 === 1 ? u : e2 === 2 ? 1 : 1 - u, p = T.onPlane(T.ray(sx * A.cw, sy * A.ch), s.o, s.n); if (!p) { open = true; break; } var z = T.to2(p); see.x1 = Math.min(see.x1, z.x); see.x2 = Math.max(see.x2, z.x); see.y1 = Math.min(see.y1, z.y); see.y2 = Math.max(see.y2, z.y); }
        if (!open) { b.x1 = Math.max(b.x1, see.x1); b.x2 = Math.min(b.x2, see.x2); b.y1 = Math.max(b.y1, see.y1); b.y2 = Math.min(b.y2, see.y2); if (b.x1 >= b.x2 || b.y1 >= b.y2) return null; }
        [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].forEach(function (k) { var q = T.to3({ x: b.x1 + (b.x2 - b.x1) * k[0], y: b.y1 + (b.y2 - b.y1) * k[1] }); if (V.dot(V.sub(q, c.e), c.f) > c.d * 0.02) big = Math.max(big, T.pxAt(q)); });
        var max = sim ? 1536 : 2048, px = Math.min(max / (b.x2 - b.x1), max / (b.y2 - b.y1), Math.max(big, 1e-9) * (A.px || 1) * 1.1), t = performance.now(), key = T.ver + '|' + A.doc.uid, fits = pic.b && pic.key === key && pic.b.x1 <= b.x1 + pad * 0.02 && pic.b.y1 <= b.y1 + pad * 0.02 && pic.b.x2 >= b.x2 - pad * 0.02 && pic.b.y2 >= b.y2 - pad * 0.02 && px / pic.s < 1.25;
        if (fits && !sim) return pic; if (!sim && pic.b && pic.key === key && t - pic.at < 140) { clearTimeout(later); later = setTimeout(A.redraw, 150); return pic; }
        var cw = Math.max(2, Math.ceil((b.x2 - b.x1) * px)), ch = Math.max(2, Math.ceil((b.y2 - b.y1) * px)), cv = pic.c || (pic.c = document.createElement('canvas')); cv.width = cw; cv.height = ch; var x = cv.getContext('2d'), ui = Math.max(1, A.px || 1);
        var keep = [A.cw, A.ch, A.doc.view]; T.proj = false; A.cw = cw / ui; A.ch = ch / ui; A.doc.view = { cx: (b.x1 + b.x2) / 2, cy: (b.y1 + b.y2) / 2, scale: px / ui }; x.setTransform(ui, 0, 0, ui, 0, 0);
        try { A.drawSheet(x, ents, sim); } catch (err) { console.error(err); } A.cw = keep[0]; A.ch = keep[1]; A.doc.view = keep[2]; T.proj = true;
        if (!pic.tex) pic.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, pic.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (q) { gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]); });
        pic.key = key; pic.b = b; pic.s = px; pic.at = t; return pic;
    }

    // ---------- one picture of everything ----------
    var selKey = 0; T.marked = function () { selKey++; A.redraw(); };
    T.render = function () {
        if (!gl || gl.isContextLost()) return; var c = T.look(), W = Math.round(A.cw * A.px), H = Math.round(A.ch * A.px), cut = T.cut(), st = T.style; if (glc.width !== W || glc.height !== H) { glc.width = W; glc.height = H; } glc.style.width = A.cw + 'px'; glc.style.height = A.ch + 'px';
        var q = T.baked(true), bb = T.bounds(), far = c.d * 12, zs = [c.d]; if (bb) for (var i = 0; i < 8; i++) zs.push(V.dot(V.sub([bb[i & 1][0], bb[i >> 1 & 1][1], bb[i >> 2 & 1][2]], c.e), c.f)); far = Math.max(far, Math.max.apply(null, zs) * 1.3); var low = Math.min.apply(null, zs), near = c.flat ? Math.min(low, 0) - c.d * 4 : Math.max(far / 40000, Math.min(c.d * 0.04, low > 0 ? low * 0.5 : 1e300)); if (c.flat) far = Math.max.apply(null, zs) + c.d * 4;
        var m = matrix(c, near, far), clip = cut ? [cut.n[0], cut.n[1], cut.n[2], cut.d + 1e-3] : [0, 0, 0, 1], bg = css(A.css['--canvas']); var scr = [A.cw, A.ch], bias = c.flat ? 4e-4 : Math.min(0.0012, 0.00006 + near / c.d * 0.01);
        gl.viewport(0, 0, W, H); gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        var lines = function (b, bi, tint, noclip) { if (!b.n) return; var p = P.line; gl.useProgram(p.p); gl.bindBuffer(gl.ARRAY_BUFFER, b.g); point([3, 3, 3, 4]); gl.uniformMatrix4fv(p.m, false, m); gl.uniform2f(p.scr, scr[0], scr[1]); gl.uniform1f(p.near, c.flat ? -1e30 : near); gl.uniform1f(p.bias, bi); gl.uniform4fv(p.clip, noclip ? [0, 0, 0, 1] : clip); gl.uniform4fv(p.tint, tint || [0, 0, 0, 0]); gl.drawArrays(gl.TRIANGLES, 0, b.n); };
        var faces = function (b, from, n, al, plain) { if (!n) return; var p = P.mesh; gl.useProgram(p.p); gl.bindBuffer(gl.ARRAY_BUFFER, b.g); point([3, 3, 4]); gl.uniformMatrix4fv(p.m, false, m); gl.uniform3fv(p.eye, c.e); gl.uniform3fv(p.view, c.f); gl.uniform1f(p.flatv, c.flat ? 1 : 0); gl.uniform3fv(p.L, V.norm(V.add(V.add(V.mul(c.r, -0.45), V.mul(c.u, 0.55)), V.add(V.mul(c.f, -0.5), [0, 0, 0.5])))); gl.uniform4fv(p.clip, clip); gl.uniform3fv(p.backc, rgb(T.BACK).slice(0, 3)); gl.uniform1f(p.alpha, al); gl.uniform1f(p.plain, plain ? 1 : 0); gl.drawArrays(gl.TRIANGLES, from, n); };
        // the ground
        gl.depthMask(false); lines(fill('ground', Math.random(), function () { return lineData(ground(c)); }), 0, null, true); gl.depthMask(true);
        // the 2D drawing
        var sk = T.ver + '|' + A.doc.uid + '|' + A.lightCanvas + '|' + (T.model().flat ? 1 : 0) + '|' + Object.keys(T.held2 || {}).join(), sim = T.busy2(), two = T.hide2 ? null : sheetPicture(c), sl = null;
        if (!T.hide2 && !sim) { sl = fill('sheet', sk, function () { var s = sheetLines(), d = lineData(s.l); d.extra = s.t; return d; }); var sf = fill('sheetf', sk, function () { return { a: new Float32Array(sl.extra), n: sl.extra.length / 10 }; }); }
        gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
        // the model: solid faces first, see-through ones last
        var key = q.map(function (x) { return x.id + (x.inst && x.inst.c || ''); }).join() + '|' + (A.lightCanvas ? 1 : 0) + '|' + (T.ctx || ''), fb = fill('faces', key, function () {
            var n = 0; q.forEach(function (x) { n += x.b.tf.length; }); var a = new Float32Array(n * 30), k = 0, hind = [], put = function (x, i, col) { var t = x.b.tri, w = x.b.nor; for (var j = 0; j < 3; j++) { var o = i * 9 + j * 3; a[k++] = t[o]; a[k++] = t[o + 1]; a[k++] = t[o + 2]; a[k++] = w[o]; a[k++] = w[o + 1]; a[k++] = w[o + 2]; a[k++] = col[0]; a[k++] = col[1]; a[k++] = col[2]; a[k++] = col[3]; } };
            q.forEach(function (x) { var own = x.inst && x.inst.c; for (var i = 0; i < x.b.tf.length; i++) { var h = x.mesh.f[x.b.tf[i]].m || own, col = rgb(h || T.FRONT); if (!h) col[3] = 3; if (col[3] < 1) hind.push([x, i, col]); else put(x, i, col); } }); var solid = k / 10; hind.forEach(function (z) { put(z[0], z[1], z[2]); }); return { a: a, n: n * 3, extra: solid };
        });
        // a mirrored drawing order would swap front and back
        gl.frontFace(gl.CCW); var wire = st === 'wire', xr = st === 'xray'; if (!wire && !xr) faces(fb, 0, fb.extra, 1, st === 'plain');
        if (!T.hide2 && !sim && sf.n) { gl.disable(gl.POLYGON_OFFSET_FILL); faces(sf, 0, sf.n, 1, true); gl.enable(gl.POLYGON_OFFSET_FILL); }
        var eb = fill('edges', key, function () {
            var l = [], dk = A.lightCanvas ? [0.1, 0.11, 0.13, 1] : [0.05, 0.065, 0.09, 1], lt = A.lightCanvas ? [0.15, 0.16, 0.19, 1] : [0.86, 0.89, 0.93, 1]; q.forEach(function (x) { var use = new Set(); x.mesh.f.forEach(function (f) { K.loops(f).forEach(function (lp) { lp.forEach(function (a, i) { var b = lp[(i + 1) % lp.length]; use.add(a < b ? a + '_' + b : b + '_' + a); }); }); }); var s = x.b.seg; for (var i = 0; i < s.length; i += 6) { var e = x.mesh.e[x.b.se[i / 6]], on = use.has(e.a < e.b ? e.a + '_' + e.b : e.b + '_' + e.a), z = on ? dk : lt; l.push(s[i], s[i + 1], s[i + 2], s[i + 3], s[i + 4], s[i + 5], on ? 1.5 : 1.9, z[0], z[1], z[2], on ? 1 : 0.999); } }); return lineData(l);
        });
        if (st !== 'noedge') lines(eb, bias, wire || xr ? (A.lightCanvas ? [0.1, 0.11, 0.13, 1] : [0.82, 0.86, 0.92, 1]) : null);
        if (sl) lines(sl, bias * 1.3);
        if (two) { var tb = fill('pic', JSON.stringify(two.b) + T.model().flat, function () { var b = two.b, cr = [[b.x1, b.y1, 0, 0], [b.x2, b.y1, 1, 0], [b.x2, b.y2, 1, 1], [b.x1, b.y1, 0, 0], [b.x2, b.y2, 1, 1], [b.x1, b.y2, 0, 1]], a = []; cr.forEach(function (z) { var p = T.to3({ x: z[0], y: z[1] }); a.push(p[0], p[1], p[2], z[2], z[3]); }); return { a: new Float32Array(a), n: 6 }; }); gl.useProgram(P.pic.p); gl.bindBuffer(gl.ARRAY_BUFFER, tb.g); point([3, 2]); gl.uniformMatrix4fv(P.pic.m, false, m); gl.uniform1f(P.pic.bias, bias * 1.2); gl.uniform4fv(P.pic.clip, clip); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, two.tex); gl.uniform1i(P.pic.s, 0); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
        if (!wire) { gl.depthMask(false); if (xr) faces(fb, 0, fb.extra, 0.38); faces(fb, fb.extra, fb.n - fb.extra, 1); gl.depthMask(true); }
        // what is chosen or under the pointer
        var mk = T.marks ? T.marks(q) : null; if (mk) { gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(false); if (mk.t.length) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -1); faces(fill('markf', Math.random(), function () { return { a: new Float32Array(mk.t), n: mk.t.length / 10 }; }), 0, mk.t.length / 10, 1, true); } lines(fill('markl', Math.random(), function () { return lineData(mk.l); }), bias * 2); gl.depthMask(true); }
        gl.disable(gl.POLYGON_OFFSET_FILL);
    };
    function ground(c) { // grid lines that fade out, and the red, green and blue axis
        var l = [], s = A.settings, cam = T.cam(), t = [cam.t[0], cam.t[1], 0], r = T.onPlane({ o: c.e, d: c.f }, [0, 0, 0], [0, 0, 1]); if (r && V.dist(r, c.e) < cam.d * 5) t = r; var px = c.F / (c.flat ? c.d : Math.max(1e-6, V.dist(t, c.e)));
        if (s.grid) {
            var g = s.gridSpacing, mj = Math.max(2, s.gridMajor | 0); while (g * px < 14) g *= mj; var N = 40, x0 = Math.round(t[0] / g), y0 = Math.round(t[1] / g), a = css(A.css['--grid-minor']), b = css(A.css['--grid-major']), R = N * g;
            for (var i = -N; i <= N; i++) for (var w = 0; w < 2; w++) { var k = (w ? y0 : x0) + i, col = k % mj === 0 ? b : a, h = R * Math.sqrt(Math.max(0, 1 - i * i / N / N)); if (!h || k === 0 && !T.model().axes) continue; for (var j = -4; j < 4; j++) { var f = Math.max(0, 1 - Math.hypot(i / N, (j + 0.5) / 4 * h / R)), p = (w ? x0 : y0) * g + h * j / 4, q = p + h / 4; l.push(w ? p : k * g, w ? k * g : p, 0, w ? q : k * g, w ? k * g : q, 0, 1, col[0], col[1], col[2], Math.min(1, f * 1.7) * 0.9); } }
        }
        var ax = T.axes(), L = Math.max(c.d * 8, V.len(V.sub(c.t || t, ax.o)) * 3); [['x', [0.88, 0.28, 0.28]], ['y', [0.25, 0.75, 0.38]], ['z', [0.3, 0.52, 1]]].forEach(function (q) { var d = ax[q[0]], e = V.mad(ax.o, d, L), z = q[1]; l.push(ax.o[0], ax.o[1], ax.o[2], e[0], e[1], e[2], 1.6, z[0], z[1], z[2], 0.95); var n = 60, sp = c.d * 0.02; for (var i2 = 0; i2 < n; i2++) { var a1 = V.mad(ax.o, d, -(i2 + 0.15) * sp), a2 = V.mad(ax.o, d, -(i2 + 0.6) * sp); l.push(a1[0], a1[1], a1[2], a2[0], a2[1], a2[2], 1.2, z[0], z[1], z[2], 0.6 * (1 - i2 / n)); } }); return l;
    }
    T.axes = function () { var a = T.model().axes; return a ? { o: a.o, x: a.x, y: a.y, z: V.cross(a.x, a.y) } : { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }; };
    T.gizmo = function (c) { // small axes at the lower left
        var a = T.axesOf(), x = 46, y = A.ch - 50, L = 30, ax = T.axes(); c.save(); c.setLineDash([]); c.lineWidth = 2; c.font = '11px "Segoe UI", Roboto, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        [['X', ax.x, '#e24a4a'], ['Y', ax.y, '#43bf63'], ['Z', ax.z, '#4d86ff']].map(function (q) { return { q: q, z: V.dot(q[1], a.f) }; }).sort(function (p, q) { return q.z - p.z; }).forEach(function (w) { var q = w.q, dx = V.dot(q[1], a.r) * L, dy = -V.dot(q[1], a.u) * L; c.strokeStyle = c.fillStyle = q[2]; c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx, y + dy); c.stroke(); var n = Math.hypot(dx, dy); if (n > 6) c.fillText(q[0], x + dx * (1 + 10 / n), y + dy * (1 + 10 / n)); }); c.restore();
    };
    T.image = function () { // the 3D view as a picture
        T.render(); var c = document.createElement('canvas'); c.width = glc.width; c.height = glc.height; var x = c.getContext('2d'); x.drawImage(glc, 0, 0); return { c: c, x: x };
    };
})(window.EdgeCAD, window.E, window.G, window.M3);
