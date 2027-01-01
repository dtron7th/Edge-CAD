// What Xuan AI can do. The client tools run inside Xuan CAD on the tablet (www/js/ai-tools.js); the server tools run at Anthropic.
const num = { type: 'number' }, str = { type: 'string' }, bool = { type: 'boolean' };
const pt = { type: 'array', items: num, description: '[x, y] in drawing units' };
const refs = { type: 'array', items: { type: ['integer', 'string'] }, description: 'object ids, or refs given earlier in this same call' };

const OPS = ['line', 'polyline', 'rectangle', 'circle', 'arc', 'ellipse', 'spline', 'polygon', 'point', 'text', 'dimension', 'hatch',
    'move', 'copy', 'polar_array', 'rotate', 'scale', 'mirror', 'offset', 'fillet', 'chamfer', 'join', 'explode', 'edit', 'delete',
    'group', 'ungroup', 'layer', 'current_layer', 'body', 'joint', 'world'];

const CLIENT = [
    {
        name: 'get_drawing',
        description: 'Read the open drawing: its objects with ids and exact geometry, layers, groups, physics world and the particles it holds. Call this before changing or answering questions about something already drawn. Angles are in degrees. Large drawings come in pages: pass next_offset back as offset.',
        input_schema: { type: 'object', properties: {
            ids: { type: 'array', items: { type: 'integer' }, description: 'only these objects' },
            selected_only: bool, layer: { ...str, description: 'only objects on this layer' }, offset: { type: 'integer' }
        } }
    },
    {
        name: 'view_drawing',
        description: 'See a picture of the drawing. Use it to check your own work after drawing something with more than a few objects, to understand a sketch, or to look at a running simulation. Without area it shows everything.',
        input_schema: { type: 'object', properties: { area: { type: 'array', items: num, description: '[x1, y1, x2, y2] to zoom into' } } }
    },
    {
        name: 'edit_drawing',
        description: `Draw and change objects. All operations in one call are a single undo step, run in order, and either all apply or none do; an error names the operation to fix. Put a whole part in one call. Angles are in degrees, counter-clockwise from +x; y is up.
Any drawing operation can take ref (a name to use later in the same call), layer, color ("#rrggbb" or "bylayer"), lineweight (mm), linetype (Continuous, Dashed, Hidden, Center, Phantom, DashDot, Dot, Border).
line: points (2 = one line, more = a chain of separate lines; closed joins the end to the start)
polyline: points as [x, y] or [x, y, bulge] (bulge = tan(arc angle / 4), positive curves counter-clockwise to the next point), closed
rectangle: at (lower-left), width, height, radius (rounded corners, optional), rotation
circle: center, radius | arc: center, radius, start_angle, end_angle (counter-clockwise) | ellipse: center, rx, ry, rotation
spline: points, closed | polygon: center, radius (to the corners), sides, rotation | point: at
text: at (lower-left), text, height, rotation
dimension: kind linear or aligned with p1, p2 and at (where the dimension line goes), text to override the number; kind radius or diameter with ids [circle or arc] and at
hatch: ids of closed shapes, pattern (ANSI31, SOLID, GRID, CROSS, DOTS, BRICK), scale
move: ids, by [dx, dy] | copy: ids, by, count (each copy one more step) | polar_array: ids, center, count (total including the original), angle (total, default 360)
rotate: ids, center, angle | scale: ids, center, factor | mirror: ids, p1, p2, keep (keep the original, default true)
offset: ids [one object], distance, side [x, y] | fillet: ids [two lines], radius | chamfer: ids [two lines], distance
join: ids of touching lines and arcs into a polyline | explode: ids | delete: ids
edit: ids plus any of layer, color, lineweight, linetype, points, center, radius, rx, ry, start_angle, end_angle, at, text, height, rotation
group: ids, name | ungroup: ids
layer: name, color, lineweight, linetype, on, locked (creates it, or changes it if it exists) | current_layer: name
body: ids, body (dynamic, static, none, auto), density, friction, bounce. Closed shapes are solid and fall; lines are fixed unless a joint holds them.
joint: kind (hinge, motor, spring, slider, rope, fixate, glue), at, to (second point: needed for spring, slider and rope), a and b (id or ref of what it joins; leave b out for the background), params. Motor params: speed (rpm), torque (N·m), reverse. Spring: stiffness (Hz), damping (0 to 1), length. Slider: limit, lower, upper, motor, speed, force. Rope: length. Any: collide.
world: gravity (m/s²), ground, units_per_meter, speed`,
        input_schema: { type: 'object', required: ['operations'], properties: { operations: { type: 'array', items: { type: 'object', required: ['op'], properties: {
            op: { type: 'string', enum: OPS }, ref: str, ids: refs,
            points: { type: 'array', items: { type: 'array', items: num } }, closed: bool,
            at: pt, to: pt, p1: pt, p2: pt, center: pt, by: pt, side: pt,
            radius: num, rx: num, ry: num, width: num, height: num, rotation: num, angle: num, start_angle: num, end_angle: num,
            sides: { type: 'integer' }, count: { type: 'integer' }, factor: num, distance: num, scale: num,
            text: str, kind: str, pattern: str, keep: bool, name: str,
            layer: str, color: str, lineweight: num, linetype: str, on: bool, locked: bool,
            body: { type: 'string', enum: ['dynamic', 'static', 'none', 'auto'] }, density: num, friction: num, bounce: num,
            a: { type: ['integer', 'string'] }, b: { type: ['integer', 'string'] }, params: { type: 'object' },
            gravity: num, ground: bool, units_per_meter: num, speed: num
        } } } } }
    },
    {
        name: 'build_particles',
        description: 'Build a particle node graph in the Chemistry window, export its particle systems to the drawing, and place emitters. See "Particles and chemistry" in your instructions for the nodes. Every graph must end in a system node with a unique name. Wire a material into an emitter, the emitter through any forces and looks, then into the system. Then place the named system in the drawing.',
        input_schema: { type: 'object', properties: {
            sheet: { type: 'string', enum: ['new', 'add', 'replace'], description: 'put the nodes on a new sheet (default), add them to the open sheet, or replace the open sheet' },
            sheet_name: str,
            nodes: { type: 'array', items: { type: 'object', required: ['ref', 'type'], properties: { ref: str, type: str, values: { type: 'object', description: 'field values by field id' } } } },
            links: { type: 'array', items: { type: 'object', required: ['from', 'to'], properties: {
                from: { ...str, description: 'ref.outputPin, e.g. "em.out"' }, to: { ...str, description: 'ref.inputPin, e.g. "sys.in", or "ref.f:field" to drive a number' } } } },
            place: { type: 'array', items: { type: 'object', required: ['system', 'at'], properties: {
                system: { ...str, description: 'name of a system in this graph or already in the drawing' }, at: pt,
                amount: { ...num, description: 'leave it out with fill to fill the whole shape. The simulation is one thin slice, so real amounts are small: usually millilitres' }, unit: { type: 'string', enum: ['mL', 'L', 'm3', 'mm3', 'count'] },
                fill: { type: ['integer', 'array'], description: 'id of a closed shape, or a list of [x, y] corners, that the particles fill from the bottom up. Without it they pour from the point.' },
                temp_c: { ...num, description: 'starting temperature in °C' }, keep_emitting: { ...bool, description: 'never runs out, like a burner or a tap' }
            } } }
        } }
    },
    {
        name: 'get_particles',
        description: 'Read the Chemistry window: the node graphs on every sheet, and the particle systems and emitters in the drawing.',
        input_schema: { type: 'object', properties: {} }
    },
    {
        name: 'run_simulation',
        description: 'Run the physics, the particles or both on the real drawing and read what happened: how far bodies moved and turned, temperatures, pressures, what each particle became. Use it to test a mechanism or a reaction instead of guessing. The person sees it run.',
        input_schema: { type: 'object', required: ['mode'], properties: {
            mode: { type: 'string', enum: ['physics', 'particles', 'both', 'stop'] },
            seconds: { ...num, description: 'how long to run before reading, 1 to 15 (default 4)' },
            heat_speed: { type: 'integer', enum: [1, 10, 60, 600], description: 'speeds up heating only; boiling water over a flame takes many minutes at 1' },
            track: { type: 'array', items: { type: 'integer' }, description: 'object ids to report (default: every moving body)' },
            probes: { type: 'array', items: pt, description: 'points where to read material, temperature and pressure' },
            keep_running: { ...bool, description: 'leave it running for the person to watch (default false)' }
        } }
    }
];

const serverTools = (model) => [
    { type: 'web_search_20260318', name: 'web_search', max_uses: model.searches },
    { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: model.searches, max_content_tokens: 20000 },
    { type: 'code_execution_20260521', name: 'code_execution' }
];
// an older copy of the app may not know every tool yet: it only gets the ones it says it has
const clientTools = (caps, list = CLIENT) => list.filter((t) => caps.includes(t.name));

module.exports = { CLIENT, OPS, clientTools, serverTools };
