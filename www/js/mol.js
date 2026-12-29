/* Xuan CAD — molecule rules, with no drawing in it: bonding, hydrogens, formulas, tidy layouts and the ready-made molecules.
   A molecule is { atoms: [{ id, el, x, y, q (charge), rad (unpaired electrons) }], bonds: [{ a, b, o (1, 2 or 3) }] }.
   Lengths are in bond lengths here; the window scales them. Hydrogens that fill open bonds are worked out, not stored. */
window.MOL = (function () {
    var D = window.CHEMDATA, M = {};
    // bonds an atom normally makes. Only these get hydrogens by themselves.
    var VAL = { B: [3], C: [4], N: [3], O: [2], F: [1], Si: [4], P: [3, 5], S: [2, 4, 6], Cl: [1, 3, 5, 7], Ge: [4], As: [3, 5], Se: [2, 4, 6], Br: [1, 3, 5], Te: [2, 4, 6], I: [1, 3, 5, 7] };
    // usual oxidation states of metals, most common first: only used to work out a shape from a formula
    var OX = { Li: [1], Na: [1], K: [1], Rb: [1], Cs: [1], Ag: [1], Be: [2], Mg: [2], Ca: [2], Sr: [2], Ba: [2], Zn: [2], Cd: [2], Al: [3], Ga: [3], Sc: [3], Cu: [2, 1], Hg: [2, 1], Ni: [2], Co: [2, 3], Fe: [3, 2], Cr: [3, 6, 2], Mn: [2, 4, 7], Pb: [2, 4], Sn: [4, 2], Ti: [4], Zr: [4], V: [5], W: [6], Mo: [6], Au: [3, 1], Pt: [2, 4] };
    var cat = function (el) { return (D.BY[el] || {}).cat; };
    M.isMetal = function (el) { return /^(am|ae|tm|pt|la|ac|un)$/.test(cat(el)); };
    M.ionic = function (a, b) { var s = function (x) { return /^(am|ae)$/.test(cat(x)); }, n = function (x) { return /^(nm|ha)$/.test(cat(x)) && x !== 'H'; }; return (s(a) && n(b)) || (s(b) && n(a)); };
    M.valences = function (at) {
        var q = at.q || 0, v = VAL[at.el];
        if (at.el === 'H') return [q ? 0 : 1];
        if (!v) return [cat(at.el) === 'ng' && !/^(Kr|Xe|Rn)$/.test(at.el) ? 0 : 8]; // metals and heavy noble gases: anything up to 8
        var c = cat(at.el), up = /^(B)$/.test(at.el) ? -q : /^(C|Si|Ge)$/.test(at.el) ? -Math.abs(q) : q;
        return v.map(function (x) { return x + up; }).filter(function (x) { return x >= 0; });
    };
    M.maxBonds = function (at) { return Math.max.apply(null, [0].concat(M.valences(at))) - (at.rad || 0); };
    M.byId = function (m) { var o = {}; m.atoms.forEach(function (a) { o[a.id] = a; }); return o; };
    M.neighbors = function (m) { var o = {}; m.atoms.forEach(function (a) { o[a.id] = []; }); m.bonds.forEach(function (b) { if (o[b.a] && o[b.b]) { o[b.a].push({ id: b.b, o: b.o, b: b }); o[b.b].push({ id: b.a, o: b.o, b: b }); } }); return o; };
    var sum = function (l) { return l.reduce(function (t, n) { return t + n.o; }, 0); };
    M.used = function (at, nb) { return sum(nb[at.id] || []); };
    // hydrogens needed to fill the open bonds of an atom
    M.open = function (at, nb) {
        if (!VAL[at.el]) return 0;
        var u = M.used(at, nb) + (at.rad || 0), v = M.valences(at).filter(function (x) { return x >= u; })[0];
        return v == null ? 0 : v - u;
    };
    M.parts = function (m) { // separate molecules: lists of atom ids
        var nb = M.neighbors(m), seen = {}, out = [];
        m.atoms.forEach(function (a) {
            if (seen[a.id]) return;
            var q = [a.id], l = []; seen[a.id] = 1;
            while (q.length) { var i = q.pop(); l.push(i); nb[i].forEach(function (n) { if (!seen[n.id]) { seen[n.id] = 1; q.push(n.id); } }); }
            out.push(l);
        });
        return out;
    };
    M.sub = function (m, ids) { var s = {}; ids.forEach(function (i) { s[i] = 1; }); return { atoms: m.atoms.filter(function (a) { return s[a.id]; }), bonds: m.bonds.filter(function (b) { return s[b.a] && s[b.b]; }) }; };
    M.rings = function (m, nb) { // the smallest ring through each bond
        nb = nb || M.neighbors(m); var out = [], seen = {};
        m.bonds.forEach(function (b) {
            var from = {}, q = [b.a], hit = false; from[b.a] = -1;
            while (q.length && !hit) { var i = q.shift(); nb[i].forEach(function (n) { if (hit || from[n.id] !== undefined || (i === b.a && n.id === b.b)) return; from[n.id] = i; if (n.id === b.b) hit = true; q.push(n.id); }); }
            if (!hit) return;
            var r = [], k = b.b; while (k !== -1) { r.push(k); k = from[k]; }
            var key = r.slice().sort(function (x, y) { return x - y; }).join();
            if (!seen[key]) { seen[key] = 1; out.push(r); }
        });
        return out.sort(function (a, b) { return a.length - b.length; });
    };

    // ---------- formula, mass, name ----------
    var SUBS = '₀₁₂₃₄₅₆₇₈₉', SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
    M.toSub = function (f) { return String(f).replace(/\d/g, function (d) { return SUBS[+d]; }); };
    M.counts = function (m, autoH) { var nb = M.neighbors(m), c = {}; m.atoms.forEach(function (a) { c[a.el] = (c[a.el] || 0) + 1; var h = autoH ? M.open(a, nb) : 0; if (h) c.H = (c.H || 0) + h; }); return c; };
    M.hill = function (c) { // carbon, hydrogen, then the alphabet; without carbon: metals first, then the alphabet with oxygen last
        var k = Object.keys(c).sort();
        if (c.C) k = ['C'].concat(c.H ? ['H'] : [], k.filter(function (e) { return e !== 'C' && e !== 'H'; }));
        else { var rank = function (e) { return M.isMetal(e) ? 0 : e === 'H' ? 1 : e === 'O' ? 3 : 2; }; k.sort(function (a, b) { return rank(a) - rank(b) || (a < b ? -1 : 1); }); }
        return k.map(function (e) { return e + (c[e] > 1 ? c[e] : ''); }).join('');
    };
    M.mass = function (c) { var t = 0; Object.keys(c).forEach(function (e) { t += (parseFloat(String(D.BY[e].mass).replace(/[[\]]/g, '')) || 0) * c[e]; }); return t; };
    // the same text for the same connections, however the molecule is drawn
    M.key = function (m, autoH) {
        var nb = M.neighbors(m), at = M.byId(m), h = {}, keep = [];
        m.atoms.forEach(function (a) { h[a.id] = autoH ? M.open(a, nb) : 0; });
        m.atoms.forEach(function (a) { var n = nb[a.id]; if (a.el === 'H' && !a.q && n.length === 1 && n[0].o === 1 && at[n[0].id].el !== 'H') h[n[0].id]++; else keep.push(a); });
        var lab = {}, ok = {}; keep.forEach(function (a) { ok[a.id] = 1; lab[a.id] = a.el + (a.q || 0) + 'r' + (a.rad || 0) + 'h' + h[a.id]; });
        for (var r = 0; r < Math.min(keep.length, 12); r++) {
            var nx = {}; keep.forEach(function (a) { nx[a.id] = lab[a.id] + '(' + nb[a.id].filter(function (n) { return ok[n.id]; }).map(function (n) { return n.o + lab[n.id]; }).sort().join() + ')'; });
            var small = {}, all = Object.keys(nx).map(function (i) { return nx[i]; }).sort(), hash = function (s) { var x = 5381, y = 52711; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); x = (x * 33 ^ c) >>> 0; y = (y * 31 + c) >>> 0; } return x.toString(36) + y.toString(36); };
            all.forEach(function (s) { small[s] = hash(s); });
            keep.forEach(function (a) { lab[a.id] = small[nx[a.id]]; });
        }
        return keep.map(function (a) { return lab[a.id]; }).sort().join('.');
    };

    // ---------- SMILES (just what the library needs) ----------
    M.smiles = function (s) {
        var m = { atoms: [], bonds: [] }, stack = [], prev = null, o = 1, ring = {}, i = 0;
        var add = function (el, q, rad) { var a = { id: m.atoms.length + 1, el: el, x: 0, y: 0 }; if (q) a.q = q; if (rad) a.rad = rad; m.atoms.push(a); if (prev) m.bonds.push({ a: prev, b: a.id, o: o }); prev = a.id; o = 1; };
        while (i < s.length) {
            var c = s[i], x;
            if (c === '(') { stack.push(prev); i++; } else if (c === ')') { prev = stack.pop(); i++; }
            else if (c === '=') { o = 2; i++; } else if (c === '#') { o = 3; i++; } else if (c === '-') { i++; }
            else if (c === '.') { prev = null; i++; }
            else if (/\d/.test(c)) { if (ring[c]) { m.bonds.push({ a: ring[c].id, b: prev, o: Math.max(o, ring[c].o) }); delete ring[c]; } else ring[c] = { id: prev, o: o }; o = 1; i++; }
            else if (c === '[') { x = /^\[([A-Z][a-z]?)([+-]\d?)?(\.)?\]/.exec(s.slice(i)); add(x[1], x[2] ? (x[2][0] === '-' ? -1 : 1) * (+x[2][1] || 1) : 0, x[3] ? 1 : 0); i += x[0].length; }
            else { x = /^(Cl|Br|Si|[A-Z])/.exec(s.slice(i)); add(x[1]); i += x[1].length; }
        }
        return m;
    };

    // ---------- where hydrogens go around an atom ----------
    var RAD = Math.PI / 180, norm = function (a) { a = a % 360; return a < 0 ? a + 360 : a; }, HL = 0.82;
    M.HL = HL;
    var at2 = function (p, a, l) { return { x: p.x + Math.cos(a * RAD) * l, y: p.y + Math.sin(a * RAD) * l }; };
    var near = function (p, list) { var d = 1e9; list.forEach(function (q) { d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y)); }); return d; };
    // p: the atom, angs: angles (degrees, y down) of its bonds, n: how many to place, taken: points to stay away from
    M.dirs = function (p, angs, n, taken, len) {
        var out = [], a = angs.map(norm), l = len || HL;
        var square = a.every(function (x) { var r = x % 90; return r < 8 || r > 82; }) && a.length + n <= 4;
        if (square) {
            var used = {}; a.forEach(function (x) { used[Math.round(x / 90) % 4 * 90] = 1; });
            var pref = a.map(function (x) { return (Math.round(x / 90) * 90 + 180) % 360; }).concat([0, 180, 270, 90]).filter(function (x, i, all) { return !used[x] && all.indexOf(x) === i; });
            var bad = function (x) { return near(at2(p, x, l), taken) < 0.5 ? 1 : 0; };
            return pref.map(function (x, i) { return { x: x, s: bad(x) * 10 + i * 0.1 }; }).sort(function (u, v) { return u.s - v.s; }).slice(0, n).map(function (u) { return u.x; });
        }
        a.sort(function (x, y) { return x - y; });
        var gaps = a.map(function (x, i) { return { s: x, g: i + 1 < a.length ? a[i + 1] - x : a[0] + 360 - x, n: 0 }; });
        for (var k = 0; k < n; k++) { gaps.sort(function (u, v) { return v.g / (v.n + 1) - u.g / (u.n + 1); }); gaps[0].n++; }
        gaps.forEach(function (u) { for (var j = 1; j <= u.n; j++) out.push(norm(u.s + u.g * j / (u.n + 1))); });
        return out;
    };
    // every hydrogen that is filled in, with its place: [{ p: parent id, x, y }]
    M.hydrogens = function (m, scale) {
        var nb = M.neighbors(m), at = M.byId(m), out = [], s = scale || 1, pts = m.atoms.map(function (a) { return { x: a.x / s, y: a.y / s }; });
        m.atoms.forEach(function (a, i) {
            var n = M.open(a, nb); if (!n) return;
            var p = pts[i], angs = nb[a.id].map(function (q) { return Math.atan2(at[q.id].y - a.y, at[q.id].x - a.x) / RAD; });
            M.dirs(p, angs, n, pts.filter(function (q) { return q !== p; })).forEach(function (d) { var h = at2(p, d, HL); pts.push(h); out.push({ p: a.id, x: h.x * s, y: h.y * s }); });
        });
        return out;
    };

    // ---------- tidy layout: straight chains with square corners, rings as regular polygons ----------
    M.layout = function (m, autoH) {
        for (var n = 1; n < 4; n++) {
            lay(m, autoH, n);
            var p = m.atoms.concat(autoH === false ? [] : M.hydrogens(m)), ok = true;
            for (var i = 0; ok && i < p.length; i++) for (var j = 0; j < i; j++) if (Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y) < 0.55) { ok = false; break; }
            if (ok) return m;
        }
        return lay(m, autoH, 1);
    };
    var lay = function (m, autoH, minL) { // one molecule, bond length 1; sets x and y
        var nb = M.neighbors(m), at = M.byId(m), rings = M.rings(m, nb).filter(function (r) { return r.length <= 12; }), of = {}, done = {}, taken = [];
        rings.forEach(function (r) { r.forEach(function (i) { (of[i] = of[i] || []).push(r); }); });
        var hOf = function (i) { return autoH === false ? 0 : M.open(at[i], nb); };
        var depth = function (i, from, seen) { seen = Object.assign({}, seen); seen[i] = 1; var d = 0; nb[i].forEach(function (n) { if (n.id !== from && !seen[n.id]) d = Math.max(d, 1 + depth(n.id, i, seen)); }); return d + (at[i].el === 'H' ? 0 : 0.5); };
        if (m.atoms.length > 24) { var full = depth; depth = function (i, from) { var seen = {}, q = [[i, 0]], far = 0; seen[i] = seen[from] = 1; while (q.length) { var c = q.shift(); far = c[1]; nb[c[0]].forEach(function (n) { if (!seen[n.id]) { seen[n.id] = 1; q.push([n.id, c[1] + 1]); } }); } return far; }; void full; }
        var put = function (i, p) { at[i].x = p.x; at[i].y = p.y; done[i] = 1; taken.push(p); };
        var cand = function (inA, n) { return n <= 1 ? [0] : n <= 3 ? [0, -90, 90] : n === 4 ? [30, -30, -100, 100] : [0, -60, 60, -120, 120, -30, 30, -90, 90]; };
        var room = function (p, a, need) { // enough free places around p for what it still has to hold?
            if (near(p, taken) < 0.72) return false; if (!need) return true;
            var free = 0; [0, -90, 90].forEach(function (d) { if (near(at2(p, a + d, 1), taken) >= 0.72) free++; }); return free >= Math.min(3, need);
        };
        var queue = [];
        var hang = function (i, list, angs) { // place the neighbours of i along the given angles
            list.forEach(function (n, k) {
                var a = angs[k], need = nb[n.id].length - 1 + hOf(n.id), l = k && need && !of[n.id] && !of[i] ? minL : 1, p = at2(at[i], a, l);
                if (!of[n.id]) while (l < 6 && !room(p, a, need)) { l++; p = at2(at[i], a, l); }
                else if (near(p, taken) < 0.72) p = at2(at[i], a, l = 2);
                for (var j = 1; j < l; j++) taken.push(at2(at[i], a, j));
                put(n.id, p); queue.push([n.id, a]);
            });
            var h = hOf(i); if (h) M.dirs(at[i], nb[i].filter(function (n) { return done[n.id]; }).map(function (n) { return Math.atan2(at[n.id].y - at[i].y, at[n.id].x - at[i].x) / RAD; }), h, taken).forEach(function (d) { taken.push(at2(at[i], d, 1)); });
        };
        // longest branch first (it goes straight on); a =O at the end goes on the side
        var byDepth = function (i, list) { var d = {}; list.forEach(function (n) { d[n.id] = depth(n.id, i, {}) - (n.o > 1 && nb[n.id].length === 1 ? 0.25 : 0); }); return list.sort(function (a, b) { return d[b.id] - d[a.id]; }); };
        var polygon = function (r, c, start, k0, turn) { var R = 0.5 / Math.sin(Math.PI / r.length); r.forEach(function (id, j) { if (!done[id]) put(id, at2(c, start + turn * (j - k0) * 360 / r.length, R)); }); r.c = c; };
        var ringSystem = function (i, a) { // i is placed; the ring opens in the direction a
            var todo = rings.filter(function (r) { return !r.c; }), first = todo.filter(function (r) { return r.indexOf(i) >= 0; })[0], own = [i];
            if (!first) return;
            var R = 0.5 / Math.sin(Math.PI / first.length);
            polygon(first, at2(at[i], a, R), a + 180, first.indexOf(i), 1); own = own.concat(first);
            for (var more = true; more;) {
                more = false;
                rings.forEach(function (r) {
                    if (r.c) return;
                    var on = r.filter(function (id) { return done[id] && own.indexOf(id) >= 0; }), n = r.length, k = -1; if (!on.length) return;
                    for (var j = 0; j < n; j++) if (done[r[j]] && done[r[(j + 1) % n]]) k = j;
                    var RR = 0.5 / Math.sin(Math.PI / n), c, prev = rings.filter(function (q) { return q.c && q.indexOf(on[0]) >= 0; })[0];
                    if (k >= 0) { // shares a side: build on the other side of it
                        var p = at[r[k]], q = at[r[(k + 1) % n]], mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, ox = mx - prev.c.x, oy = my - prev.c.y, ol = Math.hypot(ox, oy) || 1, ap = RR * Math.cos(Math.PI / n);
                        c = { x: mx + ox / ol * ap, y: my + oy / ol * ap };
                        var ang = Math.atan2(p.y - c.y, p.x - c.x) / RAD, a2 = Math.atan2(q.y - c.y, q.x - c.x) / RAD;
                        polygon(r, c, ang, k, norm(a2 - ang) < 180 ? 1 : -1);
                    } else { var o = at[on[0]], dir = Math.atan2(o.y - prev.c.y, o.x - prev.c.x) / RAD; polygon(r, at2(o, dir, RR), dir + 180, r.indexOf(on[0]), 1); }
                    own = own.concat(r); more = true;
                });
            }
            own.filter(function (x, j) { return own.indexOf(x) === j; }).forEach(function (id) {
                var list = byDepth(id, nb[id].filter(function (n) { return !done[n.id]; })), tot = list.length + hOf(id);
                var angs = M.dirs({ x: at[id].x, y: at[id].y }, nb[id].filter(function (n) { return done[n.id]; }).map(function (n) { return Math.atan2(at[n.id].y - at[id].y, at[n.id].x - at[id].x) / RAD; }), Math.max(tot, 1), [], 1);
                hang(id, list, angs);
            });
        };
        // start: a ring atom that holds something, or the end of the longest chain
        var ids = m.atoms.map(function (a) { return a.id; }), root;
        if (rings.length) {
            var out = ids.filter(function (i) { return of[i] && nb[i].some(function (n) { return !of[n.id]; }); });
            var len = function (i) { return Math.max.apply(null, nb[i].filter(function (n) { return !of[n.id]; }).map(function (n) { return depth(n.id, i, {}); })); };
            root = out.length ? out.sort(function (a, b) { return len(b) - len(a); })[0] : ids.filter(function (i) { return of[i]; })[0];
            put(root, { x: 0, y: 0 }); ringSystem(root, out.length ? 180 : 90);
        } else {
            var heavy = ids.filter(function (i) { return at[i].el !== 'H'; }), ends = heavy.filter(function (i) { return nb[i].filter(function (n) { return at[n.id].el !== 'H'; }).length <= 1; });
            root = (ends.length ? ends : heavy.length ? heavy : ids).map(function (i, k) { return { i: i, d: depth(i, -1, {}), k: k, c: at[i].el === 'C' ? 1 : 0 }; }).sort(function (a, b) { return b.d - a.d || b.c - a.c || a.k - b.k; })[0].i;
            put(root, { x: 0, y: 0 });
            var l0 = byDepth(root, nb[root].slice());
            hang(root, l0, l0.length <= 4 ? [0, 180, 270, 90] : l0.map(function (n, k) { return k * 360 / l0.length; }));
        }
        while (queue.length) {
            var q = queue.shift(), i = q[0], a = q[1];
            if (of[i] && of[i].some(function (r) { return !r.c; })) { ringSystem(i, a); continue; }
            var list = byDepth(i, nb[i].filter(function (n) { return !done[n.id]; })), tot = list.length + hOf(i), cs = cand(a, tot);
            hang(i, list, cs.map(function (c) { return a + c; }));
        }
        return m;
    };

    // ---------- a shape from a formula ----------
    // Atoms come from the formula; the result follows the usual bonding rules. It is one possible shape: many formulas have several.
    M.fromCounts = function (counts) {
        var c = Object.assign({}, counts), H = c.H || 0, m = { atoms: [], bonds: [] }, val = {}, id = 0;
        delete c.H;
        var els = Object.keys(c), total = els.reduce(function (t, e) { return t + c[e]; }, 0);
        if (total + H > 200) throw new Error('That is too big: use 200 atoms or fewer');
        var bondsOf = function (e) { return VAL[e] || OX[e] || null; };
        els.forEach(function (e) { if (!bondsOf(e)) throw new Error(cat(e) === 'ng' ? D.BY[e].name + ' doesn’t normally bond' : 'I don’t know how ' + D.BY[e].name + ' bonds in that formula. Place its atoms yourself'); });
        if (!els.length) { if (H === 2) return M.smiles('[H][H]'); if (H === 1) return M.smiles('[H]'); throw new Error('Hydrogen only makes H₂ by itself'); }
        var one = els.filter(function (e) { return bondsOf(e)[0] === 1 && bondsOf(e).length === (VAL[e] ? bondsOf(e).length : 1); }), many = els.filter(function (e) { return one.indexOf(e) < 0; });
        if (!many.length) { // only atoms that make one bond: the least greedy one is in the middle (ClF3, IF7, NaCl)
            var mid = one.slice().sort(function (a, b) { return c[a] - c[b] || (/^(F)$/.test(a) ? 1 : 0) - (/^(F)$/.test(b) ? 1 : 0) || D.BY[b].z - D.BY[a].z; })[0];
            if (total === 1 || total + H === 2 || c[mid] === 1) { many = [mid]; one = one.filter(function (e) { return e !== mid; }); }
            if (total === 2 && one.length === 0) { many = []; one = [mid]; }
        }
        if (!c.C && c.O > 1 && many.length === 1 && many[0] === 'O') { // chloric acid and its relatives: the halogen is the middle
            var hal = one.filter(function (e) { return /^(Cl|Br|I)$/.test(e) && c[e] === 1; })[0]; if (hal) { many.push(hal); one = one.filter(function (e) { return e !== hal; }); }
        }
        // choose how many bonds each element makes, trying the usual numbers first
        var picks = [], singles = H + one.reduce(function (t, e) { return t + c[e]; }, 0), k = many.reduce(function (t, e) { return t + c[e]; }, 0);
        if (!k) { if (singles === 2) { one.forEach(function (e) { for (var i = 0; i < c[e]; i++) m.atoms.push({ id: ++id, el: e, x: 0, y: 0 }); }); if (id === 2) m.bonds.push({ a: 1, b: 2, o: 1 }); return m; } throw new Error('Those atoms can’t all bond together'); }
        var tryAll = function (i, sofar) {
            if (i === many.length) { var free = many.reduce(function (t, e) { return t + sofar[e] * c[e]; }, 0) - 2 * (k - 1) - singles; if (free >= 0) { var s = free % 2 * 100 + many.reduce(function (t, e) { return t + bondsOf(e).indexOf(sofar[e]) * 10; }, 0) + free + 50 * Math.max(0, (c.O || 0) - (k > (c.O || 0) ? many.reduce(function (t, e) { return e === 'O' ? t : t + sofar[e] * c[e]; }, 0) - 2 * (k - (c.O || 0) - 1) : 99)); picks.push({ s: s, v: Object.assign({}, sofar), free: free }); } return; }
            bondsOf(many[i]).forEach(function (v) { sofar[many[i]] = v; tryAll(i + 1, sofar); });
        };
        tryAll(0, {});
        if (!picks.length) throw new Error('Those atoms have more partners than bonds. Check the formula, or place the atoms yourself');
        picks.sort(function (a, b) { return a.s - b.s; });
        var none = null;
        for (var t = 0; t < Math.min(picks.length, 40); t++) try { return shape(picks[t], c, H, one, many.slice()); } catch (e) { none = none || e; }
        throw none;
    };
    var shape = function (pick, c, H, one, many) {
        var m = { atoms: [], bonds: [] }, id = 0;
        // skeleton: carbons in a chain; without carbon the atom that makes most bonds is the middle; oxygen bridges metals
        var left = {}, deg = {}, order = [], add = function (el, v) { m.atoms.push({ id: ++id, el: el, x: 0, y: 0 }); left[id] = v; deg[id] = 0; return id; };
        var at = function (i) { return m.atoms[i - 1]; }, join = function (a, b) { m.bonds.push({ a: a, b: b, o: 1 }); left[a]--; left[b]--; deg[a]++; deg[b]++; };
        var rank = function (e) { return e === 'C' ? 0 : M.isMetal(e) ? 3 : e === 'O' ? 9 : 1 - pick.v[e] / 10; };
        many.sort(function (a, b) { return rank(a) - rank(b); });
        var pool = []; many.forEach(function (e) { for (var i = 0; i < c[e]; i++) pool.push(e); });
        var ox = pool.filter(function (e) { return e === 'O'; }).length; pool = pool.filter(function (e) { return e !== 'O'; });
        var best = function (el) { // the best placed atom to hold a new one
            var s = null; m.atoms.forEach(function (a) {
                if (left[a.id] < 1) return;
                var w = (a.el === el && el !== 'C' ? -30 : 0) + (M.isMetal(a.el) && M.isMetal(el) ? -60 : 0) + (a.el === 'O' && el === 'O' ? -40 : 0) + (M.isMetal(el) && a.el === 'O' ? 40 : 0) + (el === 'C' && a.el === 'C' ? 20 + a.id * 0.01 : 0) + (el === 'O' && a.el === 'C' ? 10 - deg[a.id] : 0) - (el === 'O' && M.isMetal(a.el) ? 6 : 0) - (el !== 'C' ? deg[a.id] * 2 : 0) + left[a.id] * 0.5 + (el !== 'C' && el !== 'O' ? a.id * 0.01 : 0);
                if (!s || w > s.w) s = { w: w, id: a.id };
            }); return s && s.id;
        };
        var place = function (el) { var h = m.atoms.length ? best(el) : 0; if (m.atoms.length && !h) return false; var n = add(el, pick.v[el]); if (h) join(h, n); return true; };
        pool.forEach(function (el) {
            if (ox && m.atoms.length && el !== 'C') { var h = best(el), o = h && at(h); if (o && o.el !== 'O' && (M.isMetal(o.el) || o.el === el || M.isMetal(el))) { place('O'); ox--; } }
            if (!place(el)) throw new Error('I can’t work out a shape for that formula. Place the atoms yourself');
        });
        while (ox-- > 0) if (!place('O')) throw new Error('I can’t work out a shape for that formula. Place the atoms yourself');
        // atoms that make one bond, then double and triple bonds, then rings; what is left over is hydrogen
        var extra = pick.free, pairs = Math.floor(extra / 2);
        var likes = function (a, b) { var s = [at(a).el, at(b).el].sort().join(''); return s === 'CO' ? 9 : s === 'OS' || s === 'OP' ? 8 : s === 'CN' ? 6 : s === 'CC' ? 5 : s === 'OO' ? 0 : 3; };
        while (pairs > 0) {
            var bb = null; m.bonds.forEach(function (b) { if (left[b.a] < 1 || left[b.b] < 1 || b.o > 2) return; var w = likes(b.a, b.b) - (M.ionic(at(b.a).el, at(b.b).el) ? 9 : 0) - (b.o > 1 ? 2 : 0) - (likes(b.a, b.b) === 9 && m.bonds.some(function (x) { return x !== b && x.o > 1 && (x.a === b.a || x.b === b.a || x.a === b.b || x.b === b.b); }) ? 7 : 0); if (!bb || w > bb.w) bb = { w: w, b: b }; });
            if (bb) { bb.b.o++; left[bb.b.a]--; left[bb.b.b]--; pairs--; continue; }
            var rg = null; m.atoms.forEach(function (p) { m.atoms.forEach(function (q) { if (p.id >= q.id || left[p.id] < 1 || left[q.id] < 1 || (p.el === 'O' && q.el === 'O') || m.bonds.some(function (b) { return (b.a === p.id && b.b === q.id) || (b.a === q.id && b.b === p.id); })) return; var w = Math.abs(p.id - q.id); if (!rg || Math.abs(w - 5) < rg.w) rg = { w: Math.abs(w - 5), a: p.id, b: q.id }; }); });
            if (!rg) throw new Error('I can’t work out a shape for that formula. Place the atoms yourself');
            join(rg.a, rg.b); pairs--;
        }
        one.forEach(function (e) {
            for (var i = 0; i < c[e]; i++) {
                var s = null; m.atoms.forEach(function (a) { if (left[a.id] < 1) return; var w = (M.isMetal(e) ? (a.el === 'O' ? 9 : 0) : (a.el === 'C' || M.isMetal(a.el) ? 9 : a.el === 'O' ? 0 : 5)) + left[a.id] * 0.1; if (!s || w > s.w) s = { w: w, id: a.id }; });
                if (!s) throw new Error('Those atoms can’t all bond together'); var n = add(e, 1); join(s.id, n);
            }
        });
        if (extra % 2) { var r = m.atoms.filter(function (a) { return left[a.id] > 0; }).sort(function (a, b) { return (a.el === 'C' ? 0 : 1) - (b.el === 'C' ? 0 : 1); })[0]; r.rad = 1; left[r.id]--; }
        if (m.atoms.some(function (a) { return M.isMetal(a.el); }) && !c.C && (extra % 2 || m.bonds.some(function (b) { return at(b.a).el === at(b.b).el; }))) throw new Error('That one is a crystal, not a single molecule. Place the atoms yourself');
        // hydrogens fill the rest by themselves, except on atoms that don't get them (metals)
        var made = 0, nb = M.neighbors(m); m.atoms.forEach(function (a) { if (!VAL[a.el]) for (; left[a.id] > 0; left[a.id]--) { var hh = add('H', 1); left[hh] = 0; m.bonds.push({ a: a.id, b: hh, o: 1 }); made++; } });
        nb = M.neighbors(m); m.atoms.forEach(function (a) { made += M.open(a, nb); });
        if (made !== H) throw new Error('I can’t work out a shape for that formula. Place the atoms yourself');
        return m;
    };

    // ---------- ready-made molecules ----------
    // name | formula | SMILES | other names | state (g, l, s), density kg/m³, heat capacity J/(kg·K), autoignition K   (near 20 °C, 1 atm)
    var LIB = [['Everyday', 'Water|H2O|O|', 'Ammonia|NH3|N|', 'Methane|CH4|C|natural gas', 'Carbon dioxide|CO2|O=C=O|', 'Ethanol|C2H6O|CCO|alcohol,C2H5OH,CH3CH2OH', 'Glucose|C6H12O6|O=CC(O)C(O)C(O)C(O)CO|sugar', 'Hydrogen peroxide|H2O2|OO|peroxide', 'Acetic acid|C2H4O2|CC(=O)O|vinegar,CH3COOH|l,1049,2050,700', 'Sodium chloride|NaCl|[Na]Cl|salt,table salt', 'Acetone|C3H6O|CC(=O)C|(CH3)2CO,CH3COCH3|l,784,2150,738', 'Urea|CH4N2O|NC(=O)N|CO(NH2)2|s,1320,1550', 'Glycerol|C3H8O3|OCC(O)CO|glycerin|l,1261,2430,643'],
        ['Gases', 'Hydrogen|H2|[H][H]|', 'Oxygen|O2|O=O|', 'Nitrogen|N2|N#N|', 'Chlorine|Cl2|ClCl|', 'Fluorine|F2|FF||g,1.58,824', 'Ozone|O3|O=[O+][O-]||g,2.0,820', 'Carbon monoxide|CO|[C-]#[O+]||g,1.165,1040,882', 'Nitric oxide|NO|[N.]=O|nitrogen monoxide|g,1.25,995', 'Nitrogen dioxide|NO2|O=[N+.][O-]||g,1.9,805', 'Nitrous oxide|N2O|N#[N+][O-]|laughing gas|g,1.84,880', 'Sulfur dioxide|SO2|O=S=O||g,2.66,640', 'Hydrogen sulfide|H2S|S||g,1.42,1000,533'],
        ['Hydrocarbons', 'Ethane|C2H6|CC||g,1.26,1750,745', 'Propane|C3H8|CCC||g,1.88,1670,743', 'Butane|C4H10|CCCC||g,2.5,1700,638', 'Isobutane|C4H10|CC(C)C|methylpropane|g,2.5,1670,733', 'Octane|C8H18|CCCCCCCC|gasoline', 'Ethylene|C2H4|C=C|ethene|g,1.18,1530,763', 'Propylene|C3H6|CC=C|propene|g,1.78,1520,728', 'Acetylene|C2H2|C#C|ethyne|g,1.1,1690,578', 'Benzene|C6H6|C1=CC=CC=C1||l,876,1740,771', 'Toluene|C7H8|CC1=CC=CC=C1||l,867,1700,753', 'Naphthalene|C10H8|C1=CC=C2C=CC=CC2=C1|mothballs|s,1140,1290,799', 'Cyclopropane|C3H6|C1CC1||g,1.76,1330,768', 'Cyclohexane|C6H12|C1CCCCC1||l,779,1840,518'],
        ['Alcohols and more', 'Methanol|CH4O|CO|CH3OH|l,792,2530,737', 'Propanol|C3H8O|CCCO|1-propanol|l,803,2390,644', 'Isopropyl alcohol|C3H8O|CC(O)C|rubbing alcohol,isopropanol|l,785,2680,672', 'Ethylene glycol|C2H6O2|OCCO|antifreeze|l,1113,2400,671', 'Dimethyl ether|C2H6O|COC|CH3OCH3|g,1.92,1430,623', 'Formaldehyde|CH2O|C=O|HCHO|g,1.25,1180,697', 'Formic acid|CH2O2|OC=O|HCOOH|l,1220,2150,793', 'Phenol|C6H6O|OC1=CC=CC=C1|C6H5OH|s,1070,1350,988', 'Ribose|C5H10O5|O=CC(O)C(O)C(O)CO||s,1590,1240', 'Fructose|C6H12O6|OCC(=O)C(O)C(O)C(O)CO|fruit sugar|s,1590,1240', 'Aspirin|C9H8O4|CC(=O)OC1=CC=CC=C1C(=O)O|acetylsalicylic acid|s,1400,1250', 'Caffeine|C8H10N4O2|CN1C=NC2=C1C(=O)N(C)C(=O)N2C||s,1230,1250'],
        ['Amino acids', 'Glycine|C2H5NO2|NCC(=O)O||s,1607,1320', 'Alanine|C3H7NO2|CC(N)C(=O)O||s,1420,1370', 'Serine|C3H7NO3|OCC(N)C(=O)O||s,1600,1290', 'Cysteine|C3H7NO2S|SCC(N)C(=O)O||s,1500,1340'],
        ['Acids, bases and salts', 'Hydrogen chloride|HCl|Cl|hydrochloric acid', 'Hydrogen fluoride|HF|F||g,0.92,1450', 'Sulfuric acid|H2SO4|O=S(=O)(O)O|', 'Nitric acid|HNO3|O=[N+]([O-])O|', 'Phosphoric acid|H3PO4|O=P(O)(O)O||l,1880,1480', 'Carbonic acid|H2CO3|O=C(O)O||l,1000,4180', 'Sodium hydroxide|NaOH|[Na]O|lye', 'Calcium hydroxide|Ca(OH)2|O[Ca]O|lime|s,2211,1180', 'Sodium bicarbonate|NaHCO3|[Na]OC(=O)O|baking soda|s,2200,1043', 'Potassium chloride|KCl|[K]Cl||s,1984,690', 'Calcium carbonate|CaCO3|O=C1O[Ca]O1|chalk,limestone', 'Magnesium oxide|MgO|[Mg]=O||s,3580,920', 'Silicon dioxide|SiO2|O=[Si]=O|sand,silica,quartz', 'Iron oxide|Fe2O3|O=[Fe]O[Fe]=O|rust'],
        ['Ions', 'Ammonium|NH4+|[N+]|', 'Hydronium|H3O+|[O+]|', 'Hydroxide|OH-|[O-]|', 'Nitrate|NO3-|O=[N+]([O-])[O-]|', 'Carbonate|CO3^2-|O=C([O-])[O-]|', 'Bicarbonate|HCO3-|O=C([O-])O|', 'Sulfate|SO4^2-|O=S(=O)([O-])[O-]|', 'Phosphate|PO4^3-|O=P([O-])([O-])[O-]|', 'Acetate|C2H3O2-|CC(=O)[O-]|CH3COO']];
    var flat = null;
    M.pretty = function (f) { var x = /^(.*?)(?:\^(\d))?([+-])?$/.exec(f); return M.toSub(x[1]) + (x[3] ? (x[2] ? SUPS[+x[2]] : '') + (x[3] === '+' ? '⁺' : '⁻') : ''); };
    M.library = function () {
        if (flat) return flat;
        flat = []; LIB.forEach(function (g) { g.slice(1).forEach(function (row) {
            var p = row.split('|'), m = M.smiles(p[2]), z = p[4] ? p[4].split(',') : null, l = M.layout(m, true);
            flat.push({ group: g[0], name: p[0], formula: p[1], pretty: M.pretty(p[1]), q: m.atoms.reduce(function (t, a) { return t + (a.q || 0); }, 0), also: p[3] ? p[3].split(',') : [], mol: l, key: M.key(m, true), hill: M.hill(M.counts(m, true)),
                phys: z ? { ph: { g: 3, l: 2, s: 1 }[z[0]], rho: +z[1], cp: +z[2], ign: +z[3] || 0 } : null });
        }); });
        return flat;
    };
    M.groups = LIB.map(function (g) { return g[0]; });
    // what a drawn molecule is: { name, pretty, counts, mass, q, lib }
    M.identify = function (m, autoH) {
        var c = M.counts(m, autoH), q = m.atoms.reduce(function (t, a) { return t + (a.q || 0); }, 0), k = M.key(m, autoH), hill = M.hill(c), lib = M.library().filter(function (x) { return x.key === k && x.hill === hill; })[0] || null;
        var n = Math.abs(q), sup = q ? (n > 1 ? SUPS[n] || n : '') + (q > 0 ? '⁺' : '⁻') : '';
        return { name: lib ? lib.name : m.atoms.length === 1 && Object.keys(c).length === 1 ? D.BY[m.atoms[0].el].name + (q ? ' ion' : '') : '', pretty: lib ? lib.pretty : M.toSub(hill) + sup, counts: c, mass: M.mass(c), q: q, lib: lib };
    };
    var plain = function (s) { return String(s).replace(/[₀-₉]/g, function (d) { return SUBS.indexOf(d); }).trim(); };
    M.findName = function (t) { t = plain(t).toLowerCase(); return M.library().filter(function (x) { return x.name.toLowerCase() === t || x.also.some(function (a) { return !/\d|^[A-Z]{2}/.test(a) && a.toLowerCase() === t; }); })[0] || null; };
    M.findFormula = function (f, counts, q) { f = plain(f); var h = M.hill(counts), all = M.library().filter(function (x) { return x.hill === h && x.q === (q || 0); }), exact = all.filter(function (x) { return x.also.indexOf(f) >= 0; }); return exact.length ? exact.slice(0, 1) : all; };
    // state and density for a molecule that is not in the library: an estimate from its size
    M.guess = function (counts) {
        var w = M.mass(counts), n = Object.keys(counts).reduce(function (t, e) { return t + counts[e]; }, 0), metal = Object.keys(counts).some(M.isMetal);
        var ph = metal ? 1 : w < 50 ? 3 : w < 160 ? 2 : 1;
        return { ph: ph, rho: metal ? 2500 : ph === 3 ? w / 24.05 : ph === 2 ? 950 : 1300, cp: Math.max(500, Math.min(2500, 3 * 8.314 * n / (w / 1000) * 0.4)), ign: 0 };
    };
    return M;
})();
