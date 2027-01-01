// Xuan CAD physics: SketchyPhysics / Algodoo style 2D simulation on top of the drawing.
// Closed shapes (circles, rectangles, closed polylines, ellipses...) become solid bodies that fall and collide.
// Open shapes (lines, arcs, open polylines) are fixed scenery like ramps and walls.
// Joints are placed on objects with the Physics tab tools; their settings appear in the Properties panel.
// Play runs the simulation on a copy: Stop puts everything back exactly where it was drawn.
// Engine: Planck.js (Box2D for JavaScript, MIT license) in vendor/planck.min.js.
(function () {
    'use strict';
    var A = window.EdgeCAD, pl = window.planck, TAU = G.TAU;
    var P = A.physics = { active: false, paused: false, time: 0, runs: 0 /* counts every new set of bodies */ };

    // ---------- joint types ----------
    P.TYPES = {
        hinge: { label: 'Hinge', icon: 'jhinge', color: '#FF9900', two: false, tip: 'Tap where the pin goes. Two overlapping objects turn around it; one object is pinned to the background.' },
        motor: { label: 'Motor', icon: 'jmotor', color: '#4CAF50', two: false, tip: 'Tap where the motor goes. Like a hinge, but it spins the object.' },
        spring: { label: 'Spring', icon: 'jspring', color: '#9C27B0', two: true, tip: 'Tap the first end, then the second end (on objects or the background).' },
        slider: { label: 'Slider', icon: 'jslider', color: '#2196F3', two: true, tip: 'Tap the object, then a second point to set the direction it slides in.' },
        rope: { label: 'Rope', icon: 'jrope', color: '#834700', two: true, tip: 'Tap the first end, then the second end. The rope can go slack but never stretch.' },
        fixate: { label: 'Fixate', icon: 'jfixate', color: '#9E9E9E', two: false, tip: 'Tap an object to nail it to the background so it cannot move.' },
        glue: { label: 'Glue', icon: 'jglue', color: '#00BCD4', two: false, tip: 'Tap where two objects overlap to glue them together into one.' }
    };
    P.defaults = {
        hinge: { collide: false },
        motor: { speed: 60, torque: 500, reverse: false, collide: false },
        spring: { stiffness: 3, damping: 0.3, length: 0, collide: true },
        slider: { valve: true, limit: false, lower: -50, upper: 50, motor: false, speed: 50, force: 500, collide: false },
        rope: { length: 0, collide: true },
        fixate: {},
        glue: { collide: false }
    };
    P.worldDefaults = { gravity: 9.81, ground: true, upm: 100, speed: 1 };
    P.bodyDefaults = { body: 'auto', density: 1, friction: 0.5, bounce: 0.2 };

    P.world = function (d) {
        d = d || A.doc;
        if (!d.world) d.world = Object.assign({}, P.worldDefaults);
        return d.world;
    };
    // keep world settings in saved drawings
    var ser = A.serialize;
    A.serialize = function (d) { var o = ser(d); o.world = (d || A.doc).world; return o; };
    var load = A.loadInto;
    A.loadInto = function (d, data) { load(d, data); if (data && data.world) d.world = Object.assign({}, P.worldDefaults, data.world); };

    // ---------- which entities are bodies ----------
    var isClosed = function (e) { return e.type === 'circle' || e.type === 'ellipse' || !!(E.loop(e) && e.type !== 'hatch'); };
    var isOpen = function (e) { return e.type === 'line' || e.type === 'arc' || (e.type === 'pline' && !e.closed) || (e.type === 'spline' && !e.closed); };
    P.canBeBody = function (e) { return isClosed(e) || isOpen(e); };
    // lines are fixed ramps and walls, unless a joint holds them: then they are moving parts (rods, cranks, arms)
    var jointHeld = function (e) {
        var ids = { }; ids[e.id] = 1;
        if (e.group) A.groupMembers(e.group).forEach(function (m) { ids[m.id] = 1; });
        // a line moves when it is a joint's Object, or either end of a hinge / motor / spring / rope.
        // The "Joined to" end of a slider or glue is a track or anchor: a line there stays put (a cylinder wall).
        return A.doc.ents.some(function (j) { return j.type === 'joint' && j.kind !== 'fixate' && (ids[j.a] || (ids[j.b] && j.kind !== 'slider' && j.kind !== 'glue')); });
    };
    P.autoKind = function (e) { return isClosed(e) ? (!jointHeld(e) && A.particleSim && A.particleSim.holdsParticles(e) ? 'static' : 'dynamic') : isOpen(e) ? (jointHeld(e) ? 'dynamic' : 'static') : 'none'; };
    P.kind = function (e) {
        if (e.group && A.group(e.group)) return P.canBeBody(e) && A.visible(e) ? P.groupKind(A.group(e.group)) : 'none';
        if (!P.canBeBody(e) || !A.visible(e)) return 'none';
        var b = e.phys && e.phys.body;
        return !b || b === 'auto' ? P.autoKind(e) : b;
    };
    P.props = function (e) { return Object.assign({}, P.bodyDefaults, e.phys || {}); };
    // a group is one solid body made of all its shapes
    P.groupAuto = function (g) { var mem = A.groupMembers(g.id); return mem.some(isClosed) || (mem.length && jointHeld(mem[0])) ? 'dynamic' : 'static'; };
    P.groupKind = function (g) { var b = g.phys && g.phys.body; return !b || b === 'auto' ? P.groupAuto(g) : b; };
    P.groupProps = function (g) { return Object.assign({}, P.bodyDefaults, g.phys || {}); };

    // objects under a point, top first (for placing joints)
    P.bodiesAt = function (pt) {
        var tol = 10 / A.doc.view.scale, out = [];
        for (var i = A.doc.ents.length - 1; i >= 0; i--) {
            var e = A.doc.ents[i], k = P.kind(e);
            if (k === 'none' || !A.pickable(e)) continue;
            var inside = false;
            if (e.type === 'circle') inside = G.dist(e.c, pt) <= e.r + tol;
            else if (isClosed(e)) { var lp = E.loop(e); inside = (lp && G.pointInPoly(pt, lp)) || E.hitDist(e, pt) <= tol; }
            else inside = E.hitDist(e, pt) <= tol;
            if (inside && !(e.group && out.some(function (o) { return o.group === e.group; }))) out.push(e);
        }
        return out;
    };

    // ---------- geometry helpers ----------
    function simplify(pts, minD) {
        var out = [];
        pts.forEach(function (p) { if (!out.length || G.dist(out[out.length - 1], p) >= minD) out.push({ x: p.x, y: p.y }); });
        if (out.length > 2 && G.dist(out[0], out[out.length - 1]) < minD) out.pop();
        // drop nearly straight points
        var changed = true;
        while (changed && out.length > 3) {
            changed = false;
            for (var i = 0; i < out.length; i++) {
                var a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
                if (Math.abs(G.cross(G.sub(b, a), G.sub(c, b))) < 1e-9 * Math.max(1, G.dist(a, c))) { out.splice(i, 1); changed = true; break; }
            }
        }
        return out;
    }
    function triangulate(pts) { // ear clipping; pts counter-clockwise
        var idx = pts.map(function (_, i) { return i; }), tris = [], guard = 0;
        var inTri = function (p, a, b, c) {
            var d1 = G.cross(G.sub(b, a), G.sub(p, a)), d2 = G.cross(G.sub(c, b), G.sub(p, b)), d3 = G.cross(G.sub(a, c), G.sub(p, c));
            return d1 >= -1e-12 && d2 >= -1e-12 && d3 >= -1e-12;
        };
        while (idx.length > 3 && guard++ < 20000) {
            var found = false;
            for (var i = 0; i < idx.length; i++) {
                var ia = idx[(i - 1 + idx.length) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
                var a = pts[ia], b = pts[ib], c = pts[ic];
                if (G.cross(G.sub(b, a), G.sub(c, b)) <= 1e-12) continue;
                var ok = true;
                for (var k = 0; k < idx.length && ok; k++) {
                    var j = idx[k];
                    if (j === ia || j === ib || j === ic) continue;
                    if (inTri(pts[j], a, b, c)) ok = false;
                }
                if (!ok) continue;
                tris.push([a, b, c]); idx.splice(i, 1); found = true; break;
            }
            if (!found) break;
        }
        if (idx.length === 3) tris.push([pts[idx[0]], pts[idx[1]], pts[idx[2]]]);
        return tris;
    }
    function centroid(pts) {
        var a = 0, cx = 0, cy = 0;
        for (var i = 0; i < pts.length; i++) {
            var p = pts[i], q = pts[(i + 1) % pts.length], f = p.x * q.y - q.x * p.y;
            a += f; cx += (p.x + q.x) * f; cy += (p.y + q.y) * f;
        }
        if (Math.abs(a) < 1e-12) { var s = pts.reduce(function (m, p) { return { x: m.x + p.x, y: m.y + p.y }; }, { x: 0, y: 0 }); return { x: s.x / pts.length, y: s.y / pts.length }; }
        return { x: cx / (3 * a), y: cy / (3 * a) };
    }

    // ---------- build the world ----------
    var world = null, ground = null, bodies = {}, joints = {}, followers = {}, drag = null, raf = 0, acc = 0, last = 0;
    var V = function (x, y) { return pl.Vec2(x, y); };

    function build() {
        var d = A.doc, W = P.world(d), upm = W.upm || 100, m = function (p) { return V(p.x / upm, p.y / upm); };
        world = new pl.World({ gravity: V(0, -(+W.gravity || 0)) }); P.runs++;
        ground = world.createBody();
        // a part on a slider is guided by the slider: it ignores contacts that push it sideways off its line
        // (a snug piston would otherwise be squeezed by both cylinder walls and drift / tilt), but still stops at ends and floors
        var sliderAxis = new Map();
        world.on('pre-solve', function (contact) {
            if (!sliderAxis.size) return;
            var g1 = contact.getFixtureA().getBody(), g2 = contact.getFixtureB().getBody(); if ((g1._guided && !g2.isDynamic()) || (g2._guided && !g1.isDynamic())) { contact.setEnabled(false); return; } // a piston led by its slider and crank (linkage.js)
            var ba = contact.getFixtureA().getBody(), bb = contact.getFixtureB().getBody(), ax = sliderAxis.get(ba) || sliderAxis.get(bb);
            if (!ax) return;
            var wm = contact.getWorldManifold(null); if (!wm || !wm.normal) return;
            if (Math.abs(wm.normal.x * ax.x + wm.normal.y * ax.y) < 0.5) contact.setEnabled(false);
        });
        bodies = {}; joints = {}; followers = {};
        var minD = 0.012, minY = Infinity, count = 0;
        // units: each grouped set of shapes is one body; every other shape is its own body
        var units = [], byGroup = {};
        d.ents.forEach(function (e) {
            if (e.type === 'joint') return;
            var g = e.group && A.group(e.group);
            if (g) {
                var key = A.arrays ? A.arrays.bodyKey(e, g) : g.id; // each copy in an array is a body of its own
                if (!byGroup[key]) { byGroup[key] = { kind: P.groupKind(g), props: P.groupProps(g), ents: [], group: g }; units.push(byGroup[key]); }
                byGroup[key].ents.push(e);
                return;
            }
            var k = P.kind(e);
            if (k !== 'none') units.push({ kind: k, props: P.props(e), ents: [e] });
        });
        units.forEach(function (u) {
            if (u.kind === 'none') return;
            var pr = u.props, fix = { density: Math.max(1e-9, +pr.density || 1), friction: +pr.friction, restitution: +pr.bounce };
            if (A.phLayers) A.phLayers.filter(u.ents, fix); // 2D layers: what it can touch
            var circles = [], tris = [], chains = [], solid = u.ents.filter(function (e) { return A.visible(e) && P.canBeBody(e); });
            if (!solid.length) return;
            solid.forEach(function (e) {
                var b = E.bbox(e); if (e.kind !== 'charge' || e.type !== 'elec') minY = Math.min(minY, b.y1); // a flying charge needs no floor
                if (e.type === 'circle') { circles.push({ x: e.c.x / upm, y: e.c.y / upm, r: e.r / upm }); return; }
                if (isClosed(e)) {
                    var lp = E.loop(e).map(function (p) { return { x: p.x / upm, y: p.y / upm }; });
                    if (G.polyArea(lp) < 0) lp.reverse();
                    lp = simplify(lp, minD);
                    if (lp.length >= 3) triangulate(lp).forEach(function (t) { if (Math.abs(G.polyArea(t)) >= 2e-6) tris.push(t); });
                    return;
                }
                E.prims(e).forEach(function (prim) {
                    var sm = G.samplePrim(prim, [], 0.02).map(function (q) { return { x: q.x / upm, y: q.y / upm }; }), o = [];
                    sm.forEach(function (q) { if (!o.length || G.dist(o[o.length - 1], q) >= minD) o.push(q); });
                    if (o.length < 2) return;
                    if (u.kind !== 'dynamic') { chains.push(o); return; }
                    // a moving line is a thin solid bar (chains have no mass, so they could not turn)
                    var ht = Math.max(1.5, (+e.lw > 0 ? +e.lw * 2 : 0)) / upm;
                    for (var i = 1; i < o.length; i++) {
                        var a = o[i - 1], q = o[i], L = G.dist(a, q);
                        if (L < 1e-6) continue;
                        var ang = Math.atan2(q.y - a.y, q.x - a.x), hx = L / 2 + ht;
                        tris.push({ bar: true, c: { x: (a.x + q.x) / 2, y: (a.y + q.y) / 2 }, hx: hx, hy: ht, ang: ang });
                    }
                });
            });
            // body origin: center of mass of the solid parts (or the middle of the outline for thin shapes)
            var ax = 0, ay = 0, aa = 0;
            circles.forEach(function (c) { var a = Math.PI * c.r * c.r; ax += c.x * a; ay += c.y * a; aa += a; });
            tris.forEach(function (t) { var a = t.bar ? 4 * t.hx * t.hy : Math.abs(G.polyArea(t)), c = t.bar ? t.c : centroid(t); ax += c.x * a; ay += c.y * a; aa += a; });
            var o;
            if (aa > 0) o = { x: ax / aa, y: ay / aa };
            else if (u.kind === 'static') o = { x: 0, y: 0 };
            else { var bb = A.extents(solid); o = { x: (bb.x1 + bb.x2) / 2 / upm, y: (bb.y1 + bb.y2) / 2 / upm }; }
            try {
                var body = world.createBody({ type: u.kind, position: V(o.x, o.y), angularDamping: 0.05 }), made = 0;
                circles.forEach(function (c) { body.createFixture(new pl.Circle(V(c.x - o.x, c.y - o.y), c.r), fix); made++; });
                tris.forEach(function (t) { if (t.bar) { try { body.createFixture(new pl.Box(t.hx, t.hy, V(t.c.x - o.x, t.c.y - o.y), t.ang), fix); made++; } catch (err) { /* tiny */ } return; } try { body.createFixture(new pl.Polygon(t.map(function (q) { return V(q.x - o.x, q.y - o.y); })), fix); made++; } catch (err) { /* sliver */ } });
                chains.forEach(function (ch) { try { body.createFixture(new pl.Chain(ch.map(function (q) { return V(q.x - o.x, q.y - o.y); }), false), fix); made++; } catch (err) { /* too short */ } });
                if (!made) { world.destroyBody(body); return; }
                var p0 = { x: o.x * upm, y: o.y * upm };
                // every member (text, dimensions and hatches too) moves with the body
                u.ents.forEach(function (e) { bodies[e.id] = { body: body, p0: p0, e: e }; });
                count++;
            } catch (err) { console.warn('physics body skipped', err); }
        });
        // hatches ride along with the shape they fill
        d.ents.forEach(function (h) {
            if (h.type !== 'hatch' || bodies[h.id]) return;
            var hb = E.bbox(h);
            Object.keys(bodies).forEach(function (id) {
                if (bodies[id].e.type === 'hatch') return;
                var bb = E.bbox(bodies[id].e), tol = Math.max(hb.x2 - hb.x1, hb.y2 - hb.y1) * 0.02 + 1e-6;
                if (Math.abs(bb.x1 - hb.x1) < tol && Math.abs(bb.y1 - hb.y1) < tol && Math.abs(bb.x2 - hb.x2) < tol && Math.abs(bb.y2 - hb.y2) < tol) followers[h.id] = +id;
            });
        });
        // parts that spin on a pin to the background (cranks, wheels, arms) sweep a circle:
        // put the ground below that circle so a turning crank never scrapes it
        d.ents.forEach(function (j) {
            if (j.type !== 'joint' || (j.kind !== 'hinge' && j.kind !== 'motor')) return;
            var ba = j.a != null && bodies[j.a], bb = j.b != null && bodies[j.b];
            if (!!ba === !!bb) return;
            var body = (ba || bb).body;
            if (body.getType() !== 'dynamic') return;
            var r = 0;
            Object.keys(bodies).forEach(function (id) {
                if (bodies[id].body !== body) return;
                var b = E.bbox(bodies[id].e);
                [[b.x1, b.y1], [b.x2, b.y1], [b.x1, b.y2], [b.x2, b.y2]].forEach(function (q) { r = Math.max(r, Math.hypot(q[0] - j.p.x, q[1] - j.p.y)); });
            });
            minY = Math.min(minY, j.p.y - r);
        });
        P.groundY = null;
        if (W.ground && isFinite(minY)) {
            P.groundY = minY;
            ground.createFixture(new pl.Edge(V(-1e4, minY / upm), V(1e4, minY / upm)), { friction: 0.6 });
        }
        // joints
        d.ents.forEach(function (j) {
            if (j.type !== 'joint') return;
            var o = Object.assign({}, P.defaults[j.kind] || {}, j.params || {});
            var bA = j.a != null && bodies[j.a] ? bodies[j.a].body : ground;
            var bB = j.b != null && bodies[j.b] ? bodies[j.b].body : ground;
            if (j.kind === 'fixate') { bB = ground; }
            if (bA === bB) return;
            if (bA === ground) { var t = bA; bA = bB; bB = t; } // the object is A, the other side (often the background) is B
            var pA = m(j.p), pB = j.p2 ? m(j.p2) : pA, jt = null;
            try {
                switch (j.kind) {
                    case 'hinge':
                        jt = new pl.RevoluteJoint({ collideConnected: !!o.collide }, bB, bA, pA); break;
                    case 'motor':
                        jt = new pl.RevoluteJoint({ collideConnected: !!o.collide, enableMotor: true, motorSpeed: (+o.speed || 0) * TAU / 60 * (o.reverse ? -1 : 1), maxMotorTorque: Math.max(0, +o.torque || 0) }, bB, bA, pA); break;
                    case 'fixate': case 'glue':
                        jt = new pl.WeldJoint({ collideConnected: !!o.collide }, bB, bA, pA); break;
                    case 'spring':
                        var bs = j.a != null && bodies[j.a] ? bodies[j.a].body : ground, be = j.b != null && bodies[j.b] ? bodies[j.b].body : ground;
                        jt = new pl.DistanceJoint({ collideConnected: !!o.collide, frequencyHz: Math.max(0.05, +o.stiffness || 3), dampingRatio: Math.max(0, +o.damping), length: +o.length > 0 ? o.length / upm : G.dist(j.p, j.p2) / upm }, bs, be, pA, pB); break;
                    case 'rope':
                        var rs = j.a != null && bodies[j.a] ? bodies[j.a].body : ground, re = j.b != null && bodies[j.b] ? bodies[j.b].body : ground;
                        jt = new pl.RopeJoint({ bodyA: rs, bodyB: re, localAnchorA: rs.getLocalPoint(pA), localAnchorB: re.getLocalPoint(pB), maxLength: +o.length > 0 ? o.length / upm : G.dist(j.p, j.p2) / upm, collideConnected: !!o.collide }); break;
                    case 'slider':
                        var ax = G.norm(G.sub(j.p2, j.p));
                        jt = new pl.PrismaticJoint({ collideConnected: !!o.collide, enableLimit: !!o.limit, lowerTranslation: (+o.lower || 0) / upm, upperTranslation: (+o.upper || 0) / upm, enableMotor: !!o.motor, motorSpeed: (+o.speed || 0) / upm, maxMotorForce: Math.max(0, +o.force || 0) }, bB, bA, pA, V(ax.x, ax.y));
                        if (bA.isDynamic()) sliderAxis.set(bA, { x: ax.x, y: ax.y }); if (bB.isDynamic()) sliderAxis.set(bB, { x: ax.x, y: ax.y }); break;
                }
                if (jt) { world.createJoint(jt); joints[j.id] = { joint: jt, j: j }; }
            } catch (err) { console.warn('joint skipped', j.kind, err); }
        });
        return count;
    }

    // ---------- run ----------
    function frame(now) {
        raf = 0;
        if (!P.active) return;
        var dt = Math.min(0.1, (now - last) / 1000); last = now;
        if (!P.paused && world) {
            acc += dt * (+P.world().speed || 1);
            var steps = 0, h = 1 / 60;
            while (acc >= h && steps < 8) { P.beforeStep.forEach(function (f) { try { f(h); } catch (err) { console.warn(err); } }); if (P.pushed && P.pushed()) for (var s4 = 0; s4 < 4; s4++) { if (s4) P.push(); world.step(h / 4, 20, 8); } else world.step(h, 8, 3); /* gas pushes hard: small steps, or the pins would tear apart */ acc -= h; P.time += h; steps++; }
            if (steps === 8) acc = 0;
        }
        A.draw();
        updateBar();
        raf = requestAnimationFrame(frame);
    }
    P.play = function () {
        if (!pl) { A.toast('The physics engine did not load', 'warn'); return; }
        if (P.active && P.paused) { P.paused = false; last = performance.now(); emit(); return; }
        if (P.active) return;
        if (A.req || A.cmd) A.cancel();
        A.clearSel();
        var n = build();
        if (!n && !(A.elec && A.elec.any())) { A.toast('Draw some shapes first: closed shapes fall, lines are fixed ramps and walls', 'warn'); world = null; return; }
        P.active = true; P.paused = false; P.time = 0; // first: electricity and magnetism ask for the running bodies
        if (A.elec) A.elec.start();
        if (A.mag) A.mag.start();
        if (A.nuc) A.nuc.start();
        if (A.comp) A.comp.start();
        if (A.exo) A.exo.start();
        if (A.fuel) A.fuel.start();
        acc = 0; last = performance.now();
        emit();
        raf = requestAnimationFrame(frame);
    };
    P.pause = function () { if (!P.active) return; P.paused = !P.paused; last = performance.now(); emit(); };
    P.stop = function () {
        if (!P.active) return;
        P.active = false; P.paused = false; drag = null;
        if (raf) cancelAnimationFrame(raf); raf = 0;
        world = null; bodies = {}; joints = {}; followers = {};
        if (A.elec) A.elec.stop();
        if (A.mag) A.mag.stop();
        if (A.nuc) A.nuc.stop();
        if (A.comp) A.comp.stop();
        if (A.exo) A.exo.stop();
        if (A.fuel) A.fuel.stop();
        emit(); A.redraw();
    };
    function emit() { A.emit('sim'); A.redraw(); }

    // ---------- what to draw while running ----------
    function bodyMatrix(info) {
        var W = P.world(), upm = W.upm || 100, b = info.body, a = b.getAngle(), pos = b.getPosition();
        var co = Math.cos(a), s = Math.sin(a), p0 = info.p0;
        // rotate about p0, then move p0 to the body's position
        return [co, s, -s, co, pos.x * upm - (co * p0.x - s * p0.y), pos.y * upm - (s * p0.x + co * p0.y)];
    }
    // other simulations (particles) push bodies: they add forces here before every step
    P.beforeStep = [];
    P.bodyOf = function (e) { var info = P.active && bodies[e.id]; return info ? info.body : null; };
    P.planck = function () { return pl; };
    P.shown = function (e) {
        if (!P.active) return e;
        var info = bodies[e.id];
        if (info) return info.body.isStatic() ? e : E.transform(E.clone(e), bodyMatrix(info));
        if (followers[e.id] != null && bodies[followers[e.id]]) return E.transform(E.clone(e), bodyMatrix(bodies[followers[e.id]]));
        var jt = joints[e.id];
        if (jt) {
            var upm = P.world().upm || 100, c = E.clone(e), a = jt.joint.getAnchorA(), b = jt.joint.getAnchorB();
            if (e.kind === 'spring' || e.kind === 'rope') { c.p = { x: a.x * upm, y: a.y * upm }; c.p2 = { x: b.x * upm, y: b.y * upm }; }
            else if (e.kind === 'slider') { var pa = { x: b.x * upm, y: b.y * upm }; c.p2 = G.add(pa, G.sub(e.p2, e.p)); c.p = pa; }
            else c.p = { x: b.x * upm, y: b.y * upm };
            return c;
        }
        return e;
    };
    // ---------- dashed outlines around every object a joint holds ----------
    // The outline follows the object's own shape, a few pixels outside it, in the joint's color.
    // An object held by more than one joint gets one ring per joint, spaced outward.
    function offsetClosed(pts, d) { // screen points, outward offset d px
        var n = pts.length, a = 0, out = [];
        for (var i = 0; i < n; i++) { var p = pts[i], q = pts[(i + 1) % n]; a += p.x * q.y - q.x * p.y; }
        var sg = a > 0 ? 1 : -1;
        for (i = 0; i < n; i++) {
            var pr = pts[(i - 1 + n) % n], cu = pts[i], nx = pts[(i + 1) % n];
            var e1 = G.norm(G.sub(cu, pr)), e2 = G.norm(G.sub(nx, cu));
            var n1 = { x: e1.y * sg, y: -e1.x * sg }, n2 = { x: e2.y * sg, y: -e2.x * sg };
            var m = G.norm(G.add(n1, n2)), k = Math.max(0.35, G.dot(m, n1));
            if (!isFinite(m.x)) m = n1;
            out.push(G.add(cu, G.mul(m, d / k)));
        }
        return out;
    }
    function capsule(c, pts, d) { // open polyline: outline on both sides with round ends
        var n = pts.length, left = [], right = [];
        for (var i = 0; i < n; i++) {
            var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], t = G.norm(G.sub(b, a));
            if (!isFinite(t.x)) t = { x: 1, y: 0 };
            var nn = { x: -t.y, y: t.x };
            left.push(G.add(pts[i], G.mul(nn, d))); right.push(G.sub(pts[i], G.mul(nn, d)));
        }
        var tEnd = G.norm(G.sub(pts[n - 1], pts[n - 2])), tStart = G.norm(G.sub(pts[1], pts[0]));
        c.moveTo(left[0].x, left[0].y);
        left.forEach(function (p) { c.lineTo(p.x, p.y); });
        var ae = Math.atan2(left[n - 1].y - pts[n - 1].y, left[n - 1].x - pts[n - 1].x);
        c.arc(pts[n - 1].x, pts[n - 1].y, d, ae, ae + Math.PI, G.cross(tEnd, { x: Math.cos(ae), y: Math.sin(ae) }) > 0);
        for (i = n - 1; i >= 0; i--) c.lineTo(right[i].x, right[i].y);
        var as = Math.atan2(right[0].y - pts[0].y, right[0].x - pts[0].x);
        c.arc(pts[0].x, pts[0].y, d, as, as + Math.PI, G.cross(tStart, { x: Math.cos(as), y: Math.sin(as) }) < 0);
        c.closePath();
    }
    function outlineShape(c, e, d) {
        var v = A.doc.view;
        c.beginPath();
        if (e.type === 'circle') { var s0 = A.w2s(e.c); c.arc(s0.x, s0.y, e.r * v.scale + d, 0, TAU); return true; }
        var lp = E.loop(e);
        if (lp && e.type !== 'hatch') {
            var sp = [], last = null;
            lp.forEach(function (p) { var q = A.w2s(p); if (!last || Math.hypot(q.x - last.x, q.y - last.y) > 1.2) { sp.push(q); last = q; } });
            if (sp.length < 3) return false;
            var o = offsetClosed(sp, d);
            c.moveTo(o[0].x, o[0].y); o.forEach(function (q) { c.lineTo(q.x, q.y); }); c.closePath();
            return true;
        }
        if (!P.canBeBody(e)) return false;
        var pts = [], prev = null;
        E.prims(e).forEach(function (pr) { G.samplePrim(pr, [], 0.05).forEach(function (p) { var q = A.w2s(p); if (!prev || Math.hypot(q.x - prev.x, q.y - prev.y) > 1.2) { pts.push(q); prev = q; } }); });
        if (pts.length < 2) return false;
        capsule(c, pts, d);
        return true;
    }
    P.outline = outlineShape; // a path around a shape, some pixels outside it
    P.drawJointOutlines = function (c, sim) {
        var d = A.doc, rings = {};
        d.ents.forEach(function (j) {
            if (j.type !== 'joint') return;
            var col = (P.TYPES[j.kind] || P.TYPES.hinge).color;
            [j.a, j.b].forEach(function (id) {
                if (id == null) return;
                var e = A.byId(id);
                if (!e || !A.visible(e)) return;
                // a joint on a grouped shape holds the whole group
                var targets = e.group && A.group(e.group) ? A.groupMembers(e.group).filter(function (m) { return A.visible(m) && m.type !== 'joint' && (!A.arrays || A.arrays.bodyKey(m, A.group(e.group)) === A.arrays.bodyKey(e, A.group(e.group))); }) : [e];
                var key = e.group ? (A.arrays && A.group(e.group) ? A.arrays.bodyKey(e, A.group(e.group)) : e.group) : ('e' + e.id);
                rings[key] = rings[key] || { targets: targets, cols: [] };
                if (rings[key].cols.indexOf(col) < 0) rings[key].cols.push(col);
            });
        });
        P.rings = rings; // phlayers.js draws its border outside these
        c.save();
        c.lineWidth = 1.6; c.setLineDash([6, 4]); c.lineCap = 'butt'; c.lineJoin = 'round';
        Object.keys(rings).forEach(function (k) {
            var r = rings[k];
            r.cols.forEach(function (col, i) {
                c.strokeStyle = col;
                r.targets.forEach(function (e) {
                    var shown = sim ? P.shown(e) : e;
                    if (outlineShape(c, shown, 7 + i * 5)) c.stroke();
                });
            });
        });
        c.restore();
    };

    P.drawGround = function (c) {
        if (!P.active || P.groundY == null) return;
        var y = A.w2s({ x: 0, y: P.groundY }).y;
        if (y > A.ch + 2) return;
        c.save(); c.setLineDash([]);
        c.fillStyle = 'rgba(110, 160, 90, 0.18)'; c.fillRect(0, y, A.cw, A.ch - y);
        c.strokeStyle = 'rgba(140, 200, 110, 0.9)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(0, y); c.lineTo(A.cw, y); c.stroke();
        c.restore();
    };

    // ---------- drawing joints ----------
    P.drawJoint = function (c, e, o) {
        o = o || {};
        var T = P.TYPES[e.kind] || P.TYPES.hinge, col = o.color || T.color, s = A.w2s(e.p);
        c.save(); c.setLineDash([]); c.lineCap = 'round'; c.lineJoin = 'round';
        c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2 + (o.widen ? 2 : 0);
        var dark = 'rgba(15,17,20,0.85)';
        var dot = function (p, r) { c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fill(); };
        switch (e.kind) {
            case 'hinge':
                c.beginPath(); c.arc(s.x, s.y, 9, 0, TAU); c.fillStyle = dark; c.fill(); c.stroke();
                c.fillStyle = col; dot(s, 3);
                break;
            case 'motor':
                c.beginPath(); c.arc(s.x, s.y, 9, 0, TAU); c.fillStyle = dark; c.fill(); c.stroke();
                c.fillStyle = col; dot(s, 3);
                var rev = e.params && e.params.reverse, a0 = -0.4, a1 = -0.4 - 4.4;
                c.beginPath(); c.arc(s.x, s.y, 14, a0, a1, !rev ? true : false); c.stroke();
                var ae = rev ? a0 : a1, tip = { x: s.x + Math.cos(ae) * 14, y: s.y + Math.sin(ae) * 14 }, dir = rev ? 1 : -1;
                var tg = { x: -Math.sin(ae) * dir, y: Math.cos(ae) * dir };
                c.beginPath(); c.moveTo(tip.x + tg.x * 5, tip.y + tg.y * 5);
                c.lineTo(tip.x - tg.x * 2 + Math.cos(ae) * 4, tip.y - tg.y * 2 + Math.sin(ae) * 4);
                c.lineTo(tip.x - tg.x * 2 - Math.cos(ae) * 4, tip.y - tg.y * 2 - Math.sin(ae) * 4); c.closePath(); c.fill();
                break;
            case 'fixate':
                c.beginPath(); c.arc(s.x, s.y, 8, 0, TAU); c.fillStyle = dark; c.fill(); c.stroke();
                c.beginPath(); c.moveTo(s.x - 5, s.y - 5); c.lineTo(s.x + 5, s.y + 5); c.moveTo(s.x + 5, s.y - 5); c.lineTo(s.x - 5, s.y + 5); c.stroke();
                break;
            case 'glue':
                c.fillStyle = dark; c.fillRect(s.x - 7, s.y - 7, 14, 14); c.strokeRect(s.x - 7, s.y - 7, 14, 14);
                c.beginPath(); c.moveTo(s.x - 4, s.y + 1); c.lineTo(s.x - 1, s.y + 4); c.lineTo(s.x + 5, s.y - 3); c.stroke();
                break;
            case 'spring':
                var t = A.w2s(e.p2), L = Math.hypot(t.x - s.x, t.y - s.y);
                if (L > 1) {
                    var ux = (t.x - s.x) / L, uy = (t.y - s.y) / L, nx = -uy, ny = ux, n = 10, lead = Math.min(8, L * 0.15);
                    c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x + ux * lead, s.y + uy * lead);
                    for (var i = 1; i < n; i++) {
                        var f = lead + (L - 2 * lead) * i / n, side = i % 2 ? 6 : -6;
                        c.lineTo(s.x + ux * f + nx * side, s.y + uy * f + ny * side);
                    }
                    c.lineTo(t.x - ux * lead, t.y - uy * lead); c.lineTo(t.x, t.y); c.stroke();
                }
                dot(s, 4); dot(t, 4);
                break;
            case 'rope':
                var r = A.w2s(e.p2);
                c.lineWidth = 2.5; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(r.x, r.y); c.stroke();
                dot(s, 4); dot(r, 4);
                break;
            case 'slider':
                var q = A.w2s(e.p2), dl = Math.hypot(q.x - s.x, q.y - s.y) || 1, dx = (q.x - s.x) / dl, dy = (q.y - s.y) / dl, len = 34;
                c.setLineDash([5, 4]); c.beginPath(); c.moveTo(s.x - dx * len, s.y - dy * len); c.lineTo(s.x + dx * len, s.y + dy * len); c.stroke(); c.setLineDash([]);
                [1, -1].forEach(function (sg) {
                    var ex = s.x + dx * len * sg, ey = s.y + dy * len * sg;
                    c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex - dx * 7 * sg - dy * 5, ey - dy * 7 * sg + dx * 5); c.lineTo(ex - dx * 7 * sg + dy * 5, ey - dy * 7 * sg - dx * 5); c.closePath(); c.fill();
                });
                c.beginPath(); c.arc(s.x, s.y, 7, 0, TAU); c.fillStyle = dark; c.fill(); c.stroke();
                break;
        }
        c.restore();
    };

    // ---------- touch: drag objects while the simulation runs ----------
    P.pointerDown = function (w) {
        if (!P.active || P.paused || !world || (A.phLayers && !A.phLayers.drag)) return false;
        var upm = P.world().upm || 100, pt = V(w.x / upm, w.y / upm), hit = null;
        var d = 0.004;
        world.queryAABB({ lowerBound: V(pt.x - d, pt.y - d), upperBound: V(pt.x + d, pt.y + d) }, function (f) {
            var b = f.getBody();
            if (b.isDynamic() && f.testPoint(pt)) { hit = b; return false; }
            return true;
        });
        if (!hit) { // thin parts (rods, arms) are hard to touch: take the nearest one under the finger
            var near = (A.mouse.touch ? 22 : 10) / A.doc.view.scale;
            A.doc.ents.forEach(function (e) { var i = bodies[e.id]; if (!i || !i.body.isDynamic() || !A.visible(e) || !P.canBeBody(e)) return; var r = E.hitDist(P.shown(e), w); if (r < near) { near = r; hit = i.body; } });
        }
        if (!hit) return false;
        // a light rod on a heavy wheel must be able to turn the wheel, so the pull goes by everything it is joined to
        var own = hit.getMass() || 1e-6, whole = linked(hit), up = Math.max(1, +P.world().gravity || 1);
        drag = world.createJoint(new pl.MouseJoint({ maxForce: Math.max(600 * own, 60 * whole) * up, frequencyHz: Math.min(20, 6 * Math.sqrt(whole / own)), dampingRatio: 0.8 }, ground, hit, pt));
        hit.setAwake(true);
        return true;
    };
    P.pointerMove = function (w) {
        if (!drag) return;
        var upm = P.world().upm || 100;
        drag.setTarget(V(w.x / upm, w.y / upm));
    };
    P.pointerUp = function () { if (drag && world) world.destroyJoint(drag); drag = null; };
    P.dragging = function () { return !!drag; };
    P.dragLine = function () { if (!drag) return null; var u = P.world().upm || 100, a = drag.getAnchorB(), b = drag.getTarget(); return { a: { x: a.x * u, y: a.y * u }, b: { x: b.x * u, y: b.y * u } }; };
    function linked(b) { // the weight of all the moving parts that hang together with this one
        var seen = [b], m = 0; for (var i = 0; i < seen.length && i < 60; i++) { m += seen[i].getMass(); for (var j = seen[i].getJointList(); j; j = j.next) if (j.other && j.other.isDynamic() && seen.indexOf(j.other) < 0) seen.push(j.other); } return m || 1e-6;
    }

    // ---------- simulation bar over the drawing ----------
    var bar = null;
    function makeBar() {
        var h = A.ui.h, I = window.ICONS;
        var btn = function (ic, title, fn, cls) { var b = h('button', { class: 'Sim_Btn ' + (cls || ''), title: title, html: I[ic] }); b.addEventListener('click', fn); return b; };
        bar = h('div', { class: 'Sim_Bar', hidden: true }, [
            h('span', { class: 'Sim_Dot' }), h('span', { class: 'Sim_Time', text: '0.0 s' }),
            btn('play', 'Play', P.play, 'Sim_Play'), btn('pause', 'Pause', P.pause, 'Sim_Pause'), btn('stop', 'Stop and put everything back', P.stop, 'Sim_Stop')
        ]);
        document.querySelector('#viewport').appendChild(bar);
    }
    function updateBar() {
        if (!bar) return;
        bar.hidden = !P.active;
        bar.classList.toggle('Paused', P.paused);
        bar.querySelector('.Sim_Time').textContent = (P.paused ? 'Paused  ' : '') + P.time.toFixed(1) + ' s';
    }
    A.on('sim', function () {
        updateBar();
        document.querySelectorAll('[data-cmd=PLAY]').forEach(function (b) { b.classList.toggle('On', P.active && !P.paused); });
        document.querySelectorAll('[data-cmd=PAUSE]').forEach(function (b) { b.classList.toggle('On', P.active && P.paused); });
        document.body.classList.toggle('Simulating', P.active);
        var st = document.querySelector('#statusCmd');
        if (st) st.textContent = P.active ? (P.paused ? 'SIMULATION PAUSED' : 'SIMULATING') : '';
    });

    // ---------- commands ----------
    // while the simulation runs, only these work (everything else waits for Stop)
    var SIM_OK = { '3D': 1, '2D': 1, '3DORBIT': 1, '3DPAN': 1, '3DZOOM': 1, '3DZOOMWINDOW': 1, '3DEXTENTS': 1, '3DPREVIOUS': 1, '3DSELECT': 1, '3DHIDE2D': 1, '3DVIEWISO': 1, '3DVIEWTOP': 1, '3DVIEWFRONT': 1, '3DVIEWRIGHT': 1, '3DVIEWBACK': 1, '3DVIEWLEFT': 1, DRAG: 1, PHLAYERS: 1, FUELMATCH: 1, FUELPARTS: 1, FUELPICK: 1, FUELHEAT: 1, FUELREAD: 1, FUELCLOCK: 1, FUELVOLUME: 1, EXOPATHS: 1, EXOMAP: 1, EXOCLOCK: 1, NUCRAYS: 1, NUCMAP: 1, NUCCLOCK: 1, MAGLINES: 1, MAGMAP: 1, MAGFORCE: 1, ELECREAD: 1, ELECHEAT: 1, PLAY: 1, PAUSE: 1, STOP: 1, ZOOMEXTENTS: 1, ZOOMIN: 1, ZOOMOUT: 1, ZOOMWINDOW: 1, ZOOM: 1, PAN: 1, GRID: 1, SNAP: 1, DSETTINGS: 1, UNITS: 1, ORTHO: 1, AXISNEAR: 1, AXISFREE: 1, OSNAP: 1, LWDISPLAY: 1, SETTINGS: 1, HELP: 1, USAGE: 1, LAYER: 1, UISCALEUP: 1, UISCALEDOWN: 1, UISCALERESET: 1, SAVE: 1, SAVEAS: 1, EXPORTPNG: 1, EXPORTDXF: 1, SHARE: 1, NEW: 0 };
    var run = A.run;
    A.run = function (name, arg) {
        if (P.active && !SIM_OK[name]) { A.toast('Stop the simulation to edit the drawing', 'warn'); return; }
        return run(name, arg);
    };
    A.define('PLAY', ['SIMPLAY'], function () { P.play(); }, { instant: true, label: 'Play simulation' });
    A.define('PAUSE', ['SIMPAUSE'], function () { P.pause(); }, { instant: true, label: 'Pause simulation' });
    A.define('STOP', ['SIMSTOP'], function () { P.stop(); if (A.particleSim && A.particleSim.active) A.particleSim.stop(); /* water and fire too, not just the moving parts */ }, { instant: true, label: 'Stop simulation' });

    function describe(id) {
        if (id == null) return 'background';
        var e = A.byId(id);
        if (e && e.group && A.group(e.group)) return 'group "' + A.group(e.group).name + '"';
        return e ? E.typeName[e.type] : 'background';
    }
    P.describe = describe;
    function addJoint(kind, p, p2, a, b) {
        var j = { type: 'joint', kind: kind, p: { x: p.x, y: p.y }, a: a ? a.id : null, b: b ? b.id : null, params: Object.assign({}, P.defaults[kind]) };
        if (p2) j.p2 = { x: p2.x, y: p2.y };
        A.snapshot();
        var made = A.add(j);
        A.log(P.TYPES[kind].label + ' added: ' + describe(made.a) + (P.TYPES[kind].two || kind === 'hinge' || kind === 'motor' || kind === 'glue' ? ' \u2194 ' + describe(made.b) : ''));
        return made;
    }
    function jointCommand(kind) {
        return async function () {
            var T = P.TYPES[kind], lastJ = null;
            A.log(T.tip);
            for (;;) {
                var p = await A.getPoint(T.label + ': ' + (T.two ? (kind === 'slider' ? 'tap the object to slide' : 'tap the first end') : 'tap the object') + ' (Enter to finish)');
                if (!p) break;
                var under = P.bodiesAt(p);
                if (kind === 'fixate' || kind === 'hinge' || kind === 'motor' || kind === 'glue') {
                    var objs = under.filter(function (e) { return P.kind(e) === 'dynamic'; }).concat(under.filter(function (e) { return P.kind(e) !== 'dynamic'; }));
                    if (!objs.length) { A.toast('Tap on a shape to put the ' + T.label.toLowerCase() + ' on it', 'warn'); continue; }
                    if (kind === 'glue' && objs.length < 2) { A.toast('Glue needs two overlapping shapes. To fix one shape in place use Fixate', 'warn'); continue; }
                    var second = kind === 'fixate' ? null : objs[1] || null; // join the two shapes under the tap (a line counts too)
                    lastJ = addJoint(kind, p, null, objs[0], second);
                    continue;
                }
                var first = under[0] || null; A.hold(first ? [first] : null);
                var p2 = await A.getPoint(T.label + ': ' + (kind === 'slider' ? 'tap a point in the direction it slides' : 'tap the second end'), {
                    base: p, preview: function (q) { var g = { type: 'joint', kind: kind, p: p, p2: q, params: P.defaults[kind] }; return [g]; }
                });
                A.hold(null);
                if (!p2 || G.dist(p, p2) < 1e-9) break;
                if (kind === 'slider') {
                    if (!first) { A.toast('Tap on a shape for the slider', 'warn'); continue; }
                    lastJ = addJoint(kind, p, p2, first, under[1] && under[1] !== first ? under[1] : null);
                    continue;
                }
                var other = P.bodiesAt(p2)[0] || null;
                if (!first && !other) { A.toast('At least one end has to be on a shape', 'warn'); continue; }
                if (first && first === other) { A.toast('Put the two ends on different shapes (or one on the background)', 'warn'); continue; }
                lastJ = addJoint(kind, p, p2, first, other);
            }
            if (lastJ) A.setSel([lastJ]); // its settings show in the Properties panel
        };
    }
    Object.keys(P.TYPES).forEach(function (k) {
        A.define('JOINT' + k.toUpperCase(), [], jointCommand(k), { label: P.TYPES[k].label + ' joint' });
    });
    var setBody = function (kind) {
        return async function () {
            var sel = await A.getSelection('Select shapes', { filter: P.canBeBody });
            if (!sel) return;
            A.snapshot();
            sel.forEach(function (e) { e.phys = Object.assign({}, P.props(e), { body: kind }); });
            A.changed();
            A.log(sel.length + ' shape' + (sel.length > 1 ? 's' : '') + ': ' + ({ dynamic: 'dynamic (falls and collides)', static: 'static (fixed in place)', none: 'no physics' })[kind]);
        };
    };
    A.define('PHYSDYNAMIC', [], setBody('dynamic'), { label: 'Make Dynamic' });
    A.define('PHYSSTATIC', [], setBody('static'), { label: 'Make Static' });
    A.define('PHYSNONE', [], setBody('none'), { label: 'No Physics' });

    // ---------- joints on groups (Properties panel: Apply to group, or the eyedropper) ----------
    P.groupJointKind = 'hinge';
    P.groupCenter = function (g) {
        var b = A.extents(A.groupMembers(g.id));
        return b ? { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 } : { x: 0, y: 0 };
    };
    P.jointsOf = function (g) {
        var ids = {};
        A.groupMembers(g.id).forEach(function (e) { ids[e.id] = 1; });
        return A.doc.ents.filter(function (j) { return j.type === 'joint' && (ids[j.a] || ids[j.b]); });
    };
    A.define('JOINTGROUP', [], async function (arg) {
        arg = arg || {};
        var kind = arg.kind || P.groupJointKind, T = P.TYPES[kind], g = arg.gid ? A.group(arg.gid) : null, p;
        if (arg.pick || !g) {
            // eyedropper: tap the group in the drawing; the joint goes where you tap
            var s = await A.getEntity('Eyedropper: tap a group to add a ' + T.label.toLowerCase(), { filter: function (e) { return !!e.group && e.type !== 'joint'; } });
            if (!s) return;
            g = A.group(s.e.group); p = s.p;
        } else p = P.groupCenter(g);
        var mem = A.groupMembers(g.id), anchor = mem.filter(P.canBeBody)[0] || mem[0];
        var others = function (pt) { return P.bodiesAt(pt).filter(function (e) { return e.group !== g.id; }); };
        var made = null, p2, o;
        if (kind === 'fixate') made = addJoint(kind, p, null, anchor, null);
        else if (kind === 'hinge' || kind === 'motor') { o = others(p)[0]; made = addJoint(kind, p, null, anchor, o || null); }
        else if (kind === 'glue') {
            o = others(p)[0];
            if (!o) { A.toast('Glue needs another shape overlapping the group where you tap. To pin the group in place use Fixate', 'warn'); return; }
            made = addJoint(kind, p, null, anchor, o);
        } else {
            p2 = await A.getPoint(T.label + ': ' + (kind === 'slider' ? 'tap a point in the direction the group slides' : 'tap the other end (a shape or the background)'), {
                base: p, preview: function (q) { return [{ type: 'joint', kind: kind, p: p, p2: q, params: P.defaults[kind] }]; }
            });
            if (!p2 || G.dist(p, p2) < 1e-9) return;
            o = kind === 'slider' ? null : others(p2)[0] || null;
            made = addJoint(kind, p, p2, anchor, o);
        }
        if (made) A.setSel(A.groupMembers(g.id)); // back to the group: its joints and their settings show in Properties
    }, { label: 'Joint on group' });

    P.groupRows = function (g, r) {
        var h = A.ui.h, I = window.ICONS, mem = A.groupMembers(g.id);
        var nm = h('input', { type: 'text', value: g.name });
        nm.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') nm.blur(); });
        nm.addEventListener('change', function () { if (nm.value.trim()) { A.snapshot(); g.name = nm.value.trim(); A.changed(); } });
        r.group('Group', [r.row('Name', nm), r.row('Objects', r.ro(String(mem.length)))]);
        // the group's body
        var pr = P.groupProps(g), body = [];
        var setp = function (k, v) { A.snapshot(); g.phys = Object.assign({}, P.groupProps(g)); g.phys[k] = v; A.changed(); };
        var nv = function (label, k, min) { return r.row(label, r.num(g, function () { return +P.groupProps(g)[k]; }, function (v) { if (v >= min) { g.phys = Object.assign({}, P.groupProps(g)); g.phys[k] = v; } })); };
        body.push(r.row('Body', r.sel([['auto', P.groupAuto(g) === 'dynamic' ? 'Auto (dynamic)' : 'Auto (static)'], ['dynamic', 'Dynamic (falls)'], ['static', 'Static (fixed)'], ['none', 'No physics']], pr.body, function (v) { setp('body', v); })));
        if (P.groupKind(g) !== 'none') body.push(nv('Density', 'density', 0.001), nv('Friction', 'friction', 0), nv('Bounciness', 'bounce', 0));
        if (A.phLayers && mem.length && P.groupKind(g) !== 'none') body.push(A.phLayers.row(mem.filter(function (e) { return e.type !== 'joint'; }), r));
        if (g.array) body.push(r.row('When it runs', r.sel([['each', 'Each copy moves by itself'], ['one', 'One solid piece']], g.array.body === 'one' ? 'one' : 'each', function (v) { A.snapshot(); g.array.body = v; A.changed(); })));
        else body.push(h('div', { class: 'Empty_Note', text: 'All the shapes in this group move together as one solid body.' }));
        r.group('Group physics', body);
        // add a joint to the group
        var kindSel = r.sel(Object.keys(P.TYPES).map(function (k) { return [k, P.TYPES[k].label]; }), P.groupJointKind, function (v) { P.groupJointKind = v; });
        var apply = h('button', { class: 'Button Primary', html: (I[P.TYPES[P.groupJointKind].icon] || '') + '<span>Apply to group</span>', title: 'Put the joint at the middle of the group' });
        apply.addEventListener('click', function () { A.run('JOINTGROUP', { kind: P.groupJointKind, gid: g.id }); });
        var drop = h('button', { class: 'Button Eyedropper', html: I.eyedropper, title: 'Eyedropper: tap a group in the drawing to give it this joint' });
        drop.addEventListener('click', function () { A.run('JOINTGROUP', { kind: P.groupJointKind, pick: true }); });
        r.group('Add joint to group', [
            r.row('Joint', kindSel),
            h('div', { class: 'Joint_Apply' }, [apply, drop]),
            h('div', { class: 'Empty_Note', text: P.TYPES[P.groupJointKind].label + ': Apply puts it at the middle of the group. Or tap the eyedropper, then tap any group in the drawing to put it right where you tap.' })
        ]);
        // joints already on the group, each with its settings
        P.jointList(P.jointsOf(g), r, A.groupMembers(g.id));
    };

    // the joints that hold any of these shapes (a group counts as a whole)
    P.attachedJoints = function (ents) {
        var ids = {};
        ents.forEach(function (e) {
            if (e.type === 'joint') return;
            ids[e.id] = 1;
            if (e.group) A.groupMembers(e.group).forEach(function (m) { ids[m.id] = 1; });
        });
        return A.doc.ents.filter(function (j) { return j.type === 'joint' && (ids[j.a] || ids[j.b]); });
    };
    // each joint's settings, with Select / Remove buttons; keep = the selection to go back to
    P.jointList = function (joints, r, keep) {
        var h = A.ui.h;
        joints.forEach(function (j) {
            P.jointRows(j, r);
            var del = h('button', { class: 'Button Danger', text: 'Remove ' + P.TYPES[j.kind].label.toLowerCase() });
            del.addEventListener('click', function () { A.snapshot(); A.remove(j); A.setSel(keep.filter(function (e) { return e !== j && A.doc.ents.indexOf(e) >= 0; })); });
            var pick = h('button', { class: 'Button', text: 'Select joint' });
            pick.addEventListener('click', function () { A.setSel([j]); });
            r.group('', [h('div', { class: 'Joint_Apply' }, [pick, del])]);
        });
    };
    // several things selected: one Physics section for all the shapes, then every joint on them
    P.multiRows = function (sel, r) {
        var shapes = sel.filter(function (e) { return e.type !== 'joint' && P.canBeBody(e); });
        if (shapes.length) {
            var same = function (f) { var v = f(shapes[0]); return shapes.every(function (e) { return f(e) === v; }) ? v : null; };
            var all = function (k, v) { shapes.forEach(function (e) { e.phys = Object.assign({}, P.props(e)); e.phys[k] = v; }); };
            var body = same(function (e) { return P.props(e).body; }), g = [];
            var opts = [['auto', 'Auto'], ['dynamic', 'Dynamic (falls)'], ['static', 'Static (fixed)'], ['none', 'No physics']];
            if (body == null) opts.unshift(['', '*varies*']);
            g.push(r.row('Body', r.sel(opts, body == null ? '' : body, function (v) { if (!v) return; A.snapshot(); all('body', v); A.changed(); })));
            [['Density', 'density', 0.000001], ['Friction', 'friction', 0], ['Bounciness', 'bounce', 0]].forEach(function (f) {
                var v = same(function (e) { return +P.props(e)[f[1]]; });
                var inp = r.num(shapes[0], function () { return v == null ? +P.props(shapes[0])[f[1]] : v; }, function (x) { if (x >= f[2]) all(f[1], x); });
                if (v == null) { inp.value = ''; inp.placeholder = '*varies*'; }
                g.push(r.row(f[0], inp));
            });
            if (A.phLayers) g.push(A.phLayers.row(shapes, r));
            r.group('Physics (' + shapes.length + ' shape' + (shapes.length > 1 ? 's' : '') + ')', g);
        }
        var js = sel.filter(function (e) { return e.type === 'joint'; });
        P.attachedJoints(sel).forEach(function (j) { if (js.indexOf(j) < 0) js.push(j); });
        P.jointList(js, r, sel);
    };

    // eyedropper on a joint's end: tap a group (or a single shape) to attach that end to it
    A.define('JOINTATTACH', [], async function (arg) {
        var j = arg && A.byId(arg.jid);
        if (!j) return;
        var side = arg.side === 'b' ? 'b' : 'a', other = j[side === 'a' ? 'b' : 'a'];
        A.setSel([j]);
        var s = await A.getEntity('Eyedropper: tap a group or shape for the ' + P.TYPES[j.kind].label.toLowerCase() + ' (Enter for the background)', {
            filter: function (x) { return x.type !== 'joint' && (P.canBeBody(x) || !!x.group); }
        });
        var target = s ? s.e : null;
        if (target && target.group) {
            // a group is one body: attach to one of its shapes
            var mem = A.groupMembers(target.group).filter(P.canBeBody);
            if (mem.length) target = mem[0];
        }
        var same = function (x, y) { var X = A.byId(x), Y = A.byId(y); return X && Y && (X === Y || (X.group && X.group === Y.group)); };
        if (target && other != null && same(target.id, other)) { A.toast('Both ends of the joint would be on the same group or shape', 'warn'); A.setSel([j]); return; }
        A.snapshot();
        j[side] = target ? target.id : null;
        A.changed();
        A.log(P.TYPES[j.kind].label + ' ' + (side === 'a' ? 'object' : 'other end') + ': ' + describe(j[side]));
        A.setSel([j]);
    }, { label: 'Attach joint' });

    // ---------- properties panel rows ----------
    // r = { row, num, ro, group, sel, check, refresh } from the properties panel
    P.jointRows = function (e, r) {
        var T = P.TYPES[e.kind], o = e.params || (e.params = Object.assign({}, P.defaults[e.kind]));
        var g = [];
        var set = function (k, v) { A.snapshot(); o[k] = v; A.changed(); };
        var len = function (label, k) { return r.row(label, r.len(e, function () { return +o[k] || 0; }, function (v) { o[k] = v; })); };
        var n = function (label, k, unit, min) { return r.row(label + (unit ? ' (' + unit + ')' : ''), r.num(e, function () { return +o[k] || 0; }, function (v) { if (min == null || v >= min) o[k] = v; })); };
        g.push(r.row('Type', r.ro(T.label)));
        // each end: what it holds, an eyedropper to pick a group or shape in the drawing, and a clear button
        var pickRow = function (label, side) {
            var h = A.ui.h, I = window.ICONS, id = e[side];
            var drop = h('button', { class: 'Button Eyedropper Small_Drop', html: I.eyedropper, title: 'Eyedropper: tap a group or shape in the drawing to attach this end' });
            drop.addEventListener('click', function () { A.run('JOINTATTACH', { jid: e.id, side: side }); });
            var ent = id != null ? A.byId(id) : null, grp = ent && ent.group ? A.group(ent.group) : null;
            var label2 = grp ? grp.name : ent ? E.typeName[ent.type] : 'Background';
            var kids = [h('input', { type: 'text', value: label2, readonly: true, title: describe(id) }), drop];
            if (id != null) {
                var clr = h('button', { class: 'Button Small_Drop', html: I.close, title: 'Attach this end to the background' });
                clr.addEventListener('click', function () { A.snapshot(); e[side] = null; A.changed(); A.setSel([e]); });
                kids.push(clr);
            }
            return r.row(label, h('div', { class: 'Pick_Row' }, kids));
        };
        g.push(pickRow(T.two ? 'From' : 'Object', 'a'));
        if (e.kind !== 'fixate') g.push(pickRow(T.two ? 'To' : 'Joined to', 'b'));
        switch (e.kind) {
            case 'motor':
                g.push(n('Speed', 'speed', 'rpm', 0), n('Max torque', 'torque', 'N\u00b7m', 0));
                g.push(r.row('Direction', r.sel([['0', 'Counter-clockwise'], ['1', 'Clockwise']], o.reverse ? '1' : '0', function (v) { set('reverse', v === '1'); })));
                break;
            case 'spring':
                g.push(n('Stiffness', 'stiffness', 'Hz', 0.05), n('Damping', 'damping', '0\u20131', 0));
                g.push(r.row('Rest length', r.len(e, function () { return +o.length > 0 ? o.length : G.dist(e.p, e.p2); }, function (v) { if (v > 0) o.length = v; })));
                break;
            case 'rope':
                g.push(r.row('Length', r.len(e, function () { return +o.length > 0 ? o.length : G.dist(e.p, e.p2); }, function (v) { if (v > 0) o.length = v; })));
                break;
            case 'slider':
                g.push(r.row('Limits', r.sel([['0', 'Off'], ['1', 'On']], o.limit ? '1' : '0', function (v) { set('limit', v === '1'); })));
                g.push(r.row('Steam valve', r.sel([['1', 'Automatic'], ['0', 'Off']], o.valve === false ? '0' : '1', function (v) { set('valve', v === '1'); })));
                if (o.limit) g.push(len('Lower limit', 'lower'), len('Upper limit', 'upper'));
                g.push(r.row('Motor', r.sel([['0', 'Off'], ['1', 'On']], o.motor ? '1' : '0', function (v) { set('motor', v === '1'); })));
                if (o.motor) g.push(n('Speed', 'speed', 'units/s'), n('Max force', 'force', 'N', 0));
                break;
        }
        if (e.kind !== 'fixate') g.push(r.row('Collide', r.sel([['0', 'No'], ['1', 'Yes']], o.collide ? '1' : '0', function (v) { set('collide', v === '1'); })));
        r.group(T.label + ' joint', g);
    };
    P.bodyRows = function (e, r) {
        if (!P.canBeBody(e)) return;
        var pr = P.props(e), g = [];
        var setp = function (k, v) { A.snapshot(); e.phys = Object.assign({}, P.props(e)); e.phys[k] = v; A.changed(); };
        var auto = P.autoKind(e) === 'dynamic' ? 'Auto (dynamic)' : 'Auto (static)';
        g.push(r.row('Body', r.sel([['auto', auto], ['dynamic', 'Dynamic (falls)'], ['static', 'Static (fixed)'], ['none', 'No physics']], pr.body, function (v) { setp('body', v); })));
        if (P.kind(e) !== 'none') {
            g.push(r.row('Density', r.num(e, function () { return +P.props(e).density; }, function (v) { if (v > 0) { e.phys = Object.assign({}, P.props(e)); e.phys.density = v; } })));
            g.push(r.row('Friction', r.num(e, function () { return +P.props(e).friction; }, function (v) { if (v >= 0) { e.phys = Object.assign({}, P.props(e)); e.phys.friction = v; } })));
            g.push(r.row('Bounciness', r.num(e, function () { return +P.props(e).bounce; }, function (v) { if (v >= 0) { e.phys = Object.assign({}, P.props(e)); e.phys.bounce = v; } })));
            if (A.phLayers) g.push(A.phLayers.row([e], r));
        }
        r.group('Physics', g);
    };
    P.worldRows = function (r) {
        var W = P.world(), g = [];
        var nw = function (label, k, min) { return r.row(label, r.num(W, function () { return +W[k]; }, function (v) { if (v >= min) W[k] = v; })); };
        g.push(nw('Gravity (m/s\u00b2)', 'gravity', -1000), r.row('Ground', r.sel([['1', 'On'], ['0', 'Off']], W.ground ? '1' : '0', function (v) { W.ground = v === '1'; A.changed(); })));
        g.push(nw('Units per meter', 'upm', 0.001), nw('Sim speed', 'speed', 0.05));
        r.group('Physics world', g);
    };

    A.on('doc', function () { if (P.active) P.stop(); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', makeBar); else makeBar();
})();
