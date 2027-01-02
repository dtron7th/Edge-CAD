# Xuan CAD

Xuan CAD for Android tablets: 2D CAD with AutoCAD style tools, made by Sozin - X.
Download: https://sozin-x.com/xuan-cad.html

## How it is made
- `www/` is the app itself: Devin Desktop style layout (dark) with an AutoCAD style ribbon.
- `android/` is the Android shell (Capacitor). App id: `com.sozinx.edgecad`.
- Every push is built by GitHub Actions (`.github/workflows/edge-cad-apk.yml`; the copy in `github-workflow/` is there because the file has to be moved into `.github/workflows/` once, which `Set GitHub Secrets.bat` does):
  - **EdgeCAD-apk**: an APK to install straight away for testing.
  - **EdgeCAD-play**: the .aab for Google Play. With the `PLAY_SERVICE_ACCOUNT_JSON` secret it is sent to Google Play by itself.
  - A **GitHub release** "Xuan CAD 1.0.N" with the APK (when the keystore secrets are set).

## Updates (every new feature)
Every start, Xuan CAD checks for a new version and shows the update window (Later / Update now), like Open Earth, Barn IDE and the Snippet Tool:
- Installed from **Google Play**: Google Play downloads and installs the new version inside the app.
- Installed any other way (an APK from GitHub): it reads this repo's latest release and downloads its APK.
- The window shows the new build's notes, and after updating, the first start shows **What's new**.
- Settings › Updates › Check for updates (or Help › Check for updates) checks by hand.

To publish a new feature: change files in `www/`, then commit and push with GitHub Desktop.
**The commit message becomes the "What's new" text**, so describe the new feature in it
(for example: "New: Hatch by tapping inside an area").

## One-time setup
1. In GitHub Desktop, open Edge-CAD and push (Publish repository if it is not on GitHub yet; keep it public so tablets can download updates).
2. Double-click `Set GitHub Secrets.bat`. It moves the build file into place and sets these secrets from `Edge CAD signing key.txt`:
   - `EDGE_CAD_KEYSTORE` and `EDGE_CAD_KEYSTORE_PASSWORD`: the signing key (keep the key file private and backed up, never in this repo).
   - `PLAY_SERVICE_ACCOUNT_JSON` (optional): Google Play upload access.
   - Variable `EDGE_CAD_PLAY_TRACK`: `alpha` (default), `internal`, `beta` or `production`.
3. Commit and push the new `.github/workflows` file to start the first build.

## Xuan AI (Claude)
Xuan AI is the chat beside the drawing and in the Chemistry window. It draws and edits, builds physics joints and particle graphs, runs the simulations, searches the web, estimates costs and does the maths.
- `www/js/ai.js` is the chat, `www/js/ai-tools.js` is what Claude can do in the drawing, `www/js/ai-config.js` says where the server is.
- `www/js/splash.js` is the start window: updates, the Pro key, then the drawing. On a tablet it floats over the home screen (`StartWindowPlugin.java`, and the theme `AppTheme.StartWindow`).
- `Update Xuan AI Server.bat` sends the newest code in `server/` to Firebase. Run it after a change there.
- `server/` is the Firebase server. It keeps the Claude API key, checks Pro keys (made for each account with Xuan CAD Pro, shown on `xuan-cad.html`), and enforces the hourly and weekly usage.
- Pictures: up to 4 in a message, from the + button, pasted or dropped on the chat (`addPicture` in `ai.js`). Android does not give copied pictures to a web page, so `ClipImagePlugin.java` reads them from the clipboard.
- `server/functions/prompt.js` holds Claude's instructions, and `tools.js` describes the tools to it. A new tool needs both `tools.js` and `ai-tools.js`.
- `server/functions/earth.js` is the same for Open Earth: that app uses this server too, with its own instructions and tools. 
- `server/functions/products.js` lists what is sold: Xuan CAD Pro and Open Earth Pro, each with its own price, Pro key and usage. `Update Xuan AI Server.bat` makes a price in Stripe when it is not there yet.
- **The Claude API key must never be put in this repo or in the app.** Anyone could take it out of the APK and spend your money.

Set it up once, or again after changing anything in `server/`: double-click `Set Up Xuan AI.bat`, then commit and push so the app gets the new `ai-config.js`.
**Xuan CAD Pro** ($30 a month) unlocks Xuan AI. It is sold on sozin-x.com/xuan-cad.html through Stripe (`server/functions/billing.js`), and the server checks it on every message.
- The setup asks for a Stripe key. A test key (`sk_test_`) only sells on your own computer, with pretend cards. Run the setup again with the live key to open Pro to everyone.
- To give someone Pro for free (a tester, or Google Play's reviewers), make a 100% off promotion code in Stripe. They enter it at checkout.
- The app must not link to the website's checkout unless you join Google Play's program for outside payments. It only says that Pro is on the website.

Spending limits are in `server/functions/limits.js`. Set a monthly limit in the Claude Console too.
Test the server with `npm test` in `server/functions`.

## Chemistry (molecule builder)
The Chemistry window builds molecules as structural formulas. "Export to drawing" puts them in the Particles panel.
Double-clicking a particle there opens its molecule again (`show` in `chem.js`): the exported one (`mol` in the particle), or for other particles one found by its name or formula.
- `www/js/mol.js` is the chemistry, with no drawing in it: how many bonds atoms make, the hydrogens that fill them, shapes from formulas, tidy layouts and the ready-made molecules (`LIB`: name, formula, SMILES, other names, and real state, density and heat capacity).
- `www/js/chem.js` is the window: building by touch or mouse, the library, the periodic table and the math window.
- Molecules are saved in the drawing (`doc.chem.mol`). Node graphs from older versions stay in the file (`doc.chem.sheets`) but are not shown.
- Xuan AI still describes particles as a node graph; `applyGraph` in `chem.js` hands it straight to the particle engine.

## Electricity (Physics tab)
Built from the document "Electricity Physics Engine Specification". It runs with Play, together with the other physics.
- `www/js/elec-solver.js` is the circuit solver (Modified Nodal Analysis, Backward Euler, SI units), with no drawing in it.
- `www/js/elec-models.js` holds the parts: how each looks, its real size and its settings. A new part goes there and in the solver.
- **Every part and ready-made model is placed at its real size (1 unit = 1 mm), true next to a Human Reference.** The view zooms to it; the model is never resized. `real` in a model corrects a drawing that is bigger or smaller than the real thing.
- Parts with three or four terminals (transformer, regulator, relay...) list their `pins` in the model and are built from legs in `S.LEGS` in the solver.
- Household batteries are the list `CELLS` in elec-models.js: real size, alkaline numbers and NiMH numbers. The Type setting switches between the two. `cell` in a model makes the solver treat it as a battery.
- `www/js/elec.js` is wires and connections, the link to turning objects, the readings and the ready-made models.

## Arrays (2D tab, Array)
- `www/js/arrays.js`: rectangular, path and polar arrays like AutoCAD. An array is a group with `group.array` (its numbers). Every copy is made of ordinary objects, so physics, wiring, cost and DXF need nothing special.
- Each object in it has `e.ar`: `k` which copy, `s` which source object, `p` where the layout put it, `m` how the whole array was moved since (kept up to date by `E.transform`). To change an array, change its numbers and call `rebuild`: objects stay the same objects and only move, so joints and settings on them are kept.

## Convert to physics model (right-click menu)
- `www/js/convert.js` turns a group of drawn objects into a part of the Physics tab. The part keeps the drawing in `e.look`, and `e.fx`, `e.fy` stretch the preset (its terminals and outline) to the box of the drawing. Use `L.map(e)` for places on a part, never `e.s` alone, so converted parts work too.
- A new section of parts is added to `X.SECTIONS` there.

## Stop and Retry in the chat
- `run` in `www/js/ai.js` answers a turn. When the connection is lost it tries once more by itself, then shows Retry, which goes on from the last finished step (`turn.resume`). After Stop or a finished answer, Retry asks again from the start and first takes back what that answer drew.

## Chat pictures and messages
- `www/js/viewer.js` (`A.viewer`) shows a picture or a message from the Xuan AI chat full screen and copies it. In the Android app `ClipImagePlugin.write` puts the picture on the clipboard.

## PDF and Print (Output tab)
- `www/js/pdf.js` records the drawing once with `A.drawEntity` and makes both the preview and the PDF from that recording, so they always match. The PDF is lines and text, not a picture. A new canvas call used by a part's drawing code has to be added to the recorder there.
- `findPlans` splits the drawing into separate drawings (shapes that touch, nearly touch or share a group), so one can be tapped on the paper or unticked in the list.
- Text, labels and moved or turned drawings are kept in `doc.sheet` (see the top of `www/js/pdf-notes.js`) and never change the model. Undo in this window is its own. `www/fonts` holds the built-in fonts, which are put into the PDF.
- Paper sizes are in `X.PAPERS`, the five snap places in `X.SNAPS`. Drawings are in millimetres, so scales on paper are true.
- `PrintPdfPlugin.java` hands the PDF to Android's print window, which lists the printers. In a browser the browser's print window opens.

## Estimated cost and Market (left bar)
- `www/js/cost-data.js` holds the starting prices (typical US retail, with the date) for materials, parts, wires and joints. Never add a part number there that was not checked.
- `www/js/cost.js` counts the drawing, shows the Cost panel and the Market window, and searches online prices through Xuan AI (`A.ai.lookup`, Pro key). Only links and prices the search returned are kept, for two weeks, on the device.
- A shape's material is `e.mat = { id, as: 'solid' | 'frame', t: depth, w: line width }`, set in Properties or in the Cost panel. `{ id: 'skip' }` means not part of the build (outlines, scale bars). The Cost panel groups shapes without a material by color, with a first guess from the color. Shapes without one are never in the total. `X.scan` (Scan model for price) sends the parts of the selection to Xuan AI, which picks a material and a depth for each, then looks up every price; the panel then counts only that selection. A new physics part needs a line in `D.PARTS`.

- `www/js/pictures.js`: example photos from Wikimedia Commons (free licenses, credit shown when a picture is tapped; look at a file before adding it) and the shops' own product photos for online offers (Android app only).

## Computing (Physics tab)
Computer parts at real size. It runs with Play and draws its power from the electric circuits.
- `www/js/comp-solver.js` is the physics (chip power C·V²·f, heat, clocks, memory, storage, fans, power supply) and the workloads, with no drawing in it. The power supply and the 12 V loads are legs in `S.LEGS` of the circuit solver.
- `www/js/comp.js` holds the parts, their slots on the motherboard (`SLOTS`), how a computer runs, the data cables, the screen and the ready-made computers.
- A part on a motherboard is plugged into it. Drives, screens and fans find the nearest motherboard for their data. `compJob` in the physics world is the workload.

## Magnetism (Physics tab)
Built from the document "Magnetism Physics Engine Specification". It runs with Play and works together with Electricity.
- `www/js/mag-solver.js` is the physics (magnets, iron, coils, saturation), with no drawing in it.
- `www/js/mag.js` holds the magnetic parts, the forces and induction each step, the field lines and map, and the ready-made models.
- `magScale` in the physics world says how many times real size the magnets are drawn. New ones are at 1; older drawings can hold bigger ones, and still behave like real magnets.

## Nuclear (Physics tab)
Built from the document "Nuclear Physics Engine Specification". It runs with Play and feeds the electric circuits.
- `www/js/nuc-solver.js` is the physics (decay, dose and shielding, reactor kinetics and heat, fusion), with no drawing in it.
- `www/js/nuc.js` holds the parts, the radiation paths and map, the detectors and the ready-made models.
- It is a teaching model, not a tool for designing real reactors or real shielding.

## Exotic, Hypermatter & Antimatter (Physics tab)
Built from the document "Exotic, Hypermatter & Antimatter Physics Specification". It runs with Play and works together with Electricity, Magnetism and Nuclear.
- `www/js/exo-solver.js` is the physics (annihilation, Penning traps and magnetic bottles, vacuum lifetime, hyperons and hypernuclei, quark-gluon plasma, star matter, synchrotron light, Casimir force, negative mass), with no drawing in it. The traps, the ring and the engine are legs in `S.LEGS` of the circuit solver.
- `www/js/exo.js` holds the parts, how they run, the particle paths, the energy map and the ready-made models. `X.sources` hands what annihilates to the radiation paths, map and detectors in `nuc.js`.
- `tier` in a model says whether it is real or theoretical, and shows as Status in Properties. Stable strange matter and negative mass are theory.
- Hypermatter plays in slow motion (`exoTime` in the physics world: real seconds for each second of Play). Trap storage and fuel follow the nuclear clock.

## How steam streams (`steamFlow` in `particles.js`)
- A closed space has one pressure (it evens out at the speed of sound). What boiling, a moving piston and heating add or take away in some cells has to travel through the space: `F = -grad(phi)`, `div F = surplus`, solved on the cells with conjugate gradients and exact 4 by 4 blocks. Mass is kept, and steam goes faster where a pipe is narrow.
- The stream carries vapour and heat (from high to low phi, so any speed is stable). Steam cells in a closed space don't float on their own. Streaming steam cools on its pipe walls in real time, whatever the Heat setting.
- Steam is drawn as a glow (`drawMist`), not as cells: its color is its pressure (`prCol`: blue about 1 atm, white 4, gold 10, red 25 and up), its strength is its share of the gas, and light streaks follow the stream. Loose puffs are soft blobs that spread and fade (`drawFree`). Heat map shows cells again. `PS.steamAt(point)` gives the speed in m/s. Steam that is open to the air still rises as puffs.

## Engines with steam on both sides, and linkages that can't turn
- `findValves` in `particles.js` also finds a cylinder with a steam port near each end (`sidePort`) under a steam chest. The two ends take turns: one gets steam while the other lets it out. The slide valve, rods, rocker and wheel don't block or feel the gas (`ghost`), only the piston does. A piston drawn with glued lines counts as solid (`solid`).
- `www/js/linkage.js`: `check` finds a rocker on a loose pivot disc and a crank pin the rocker can't follow (four-bar rule), and offers to mend both when Play is pressed (one undo step). `guided` pistons, led by a slider and crank with a free stroke, skip contacts with the cylinder. A steam chest that is closed or open to the air gives a message.

## 3D tab (SketchUp tools)
The model is in the same file as the 2D drawing (`doc.m3`), with the same undo. The 2D drawing stands in the 3D view.
- `www/js/mesh3.js` is the modelling engine, with no drawing in it: edges that close a flat loop get a face, Push/Pull adds or cuts, sweeping (`K.follow`), Offset, and `K.areas`, which finds the closed areas in 2D lines. After a change `replan` works out a plane again from its edges.
- `www/js/view3.js` is the camera and the WebGL picture. While it is on, `A.w2s` and `A.s2w` go through the camera to the plane of the 2D drawing, so the 2D tools work there. Text, parts and simulations are drawn by their own 2D code on a picture (`sheetPicture`).
- `www/js/three.js`: the model, choosing, snapping (`infer`), asking for places (`T.pt`) and the pointer. `TWIN` and `SAME` say which 2D tools run a 3D version.
- The 2D and 3D tabs switch the view (`tab3.js`). `www/js/cube3.js` is the view cube at the top right: click a side, edge or corner, or drag it. The list under it picks Perspective or Parallel (`T.setFlat`).
- `www/js/solid3.js` makes solids and surfaces, also with no drawing in it: union, subtract and intersect (`K.bool`), `K.fillet` (also chamfers), loft, revolve, network, blend, patch, extend and offset. `www/js/solidtools3.js` holds their tools. They work on groups without opening them. Fill Face (`K.fill`) works like F in Blender: F then Enter with edges chosen, or click edges and press Enter. The face uses the corners that are there, so the shape closes. Sweep is also what SketchUp calls Follow Me (`FOLLOWME` starts it). Lines and outlines that a new surface was made from are used up, the path of a sweep and 2D shapes stay.
- `www/js/tools3.js` holds the tools, `www/js/tab3.js` the tab, icons, right-click menu and Properties.
- Round shapes are curves of up to 120 straight pieces (`K.round`) that act as one: no corners to see or snap to, and `K.cylinder` and `K.setRadius` change their diameter.
- Drawing works like Inventor: `T.boxes` shows the sizes next to the shape. A tool gives `fields` (the boxes) and `adjust` (how a typed size moves the pointer's place).
- Meshes are never changed in place: use `T.edit`. Groups and components are `defs` with `insts`.
- DXF, PDF, Cost and physics only use the 2D drawing.

## Name tags
`www/js/tips.js`. Resting the mouse or a pen on a button shows its name (the button's `title`) and the shortest letters that start it. Fingers get none.

## Image references (2D tab)
`www/js/images.js`. Import Image puts a picture under the drawing, on the layer "Image reference". Human Scale takes two taps on something in it and its real height, and scales the picture to match. Opacity is in Properties.
- The object is `{ type: 'image', p, w, h, rot, flip, opacity, img, name }`. The picture is kept once in `A.images.data` by its key, made small enough for live collaboration (380,000 characters). Undo and the autosave hold only the key; the `.ecad` file has the pictures in `images`, and IndexedDB keeps those of the open drawings.
- In a collab session a picture is the item `g:img-<key>`. `pdf.js` prints pictures. DXF export leaves them out.

## 2D Layers and Drag (Physics tab)
`www/js/phlayers.js`. Parts on the same 2D layer collide, parts on different layers pass over each other. The ground stops every layer, joints work across layers.
- A shape's layer is `e.phys.layer` (none = 1, 0 = touches every layer); every shape of a group has the same one. `doc.phLayers` lists the layers. Both are saved and undone with the drawing. The physics engine gets them as collision filters (`X.filter`).
- While the window is open, the objects on the chosen layer have a dotted border in its color (`P.outline`).
- A selected joint stands for the moving parts it holds. Water, steam and fire still meet the walls of every layer.
- Drag starts Play, or turns pulling on and off while it plays. The pull goes by the weight of all the joined parts, so a thin rod can turn a heavy wheel.

## Fuels (Physics tab)
The fuels come from the list "Fuel Database for CAD App". It runs with Play.
- `www/js/fuel-solver.js` is the fuel list and the physics of fire (burn rate, flame height, heat, warming up), with no drawing in it. `est` marks numbers the list leaves out, which are typical values. Liquid propane, liquid butane and liquid hydrogen are separate entries.
- `www/js/fuel.js` holds the Volume panel, the Match, the flames, the heat map, the fuel generator and the ready-made fires.
- Volume pours like Powder Game: press and hold, and grains come out there, fall and fill what is drawn (open containers too). They move in the particle simulation (`particles.js`, species `fu_...`); what lies still is kept in `doc.grains`, so it is saved and undone with the drawing.
- Any closed shape can hold fuel: `e.fuel = { kind, V (m3), depth (mm), lit }`. Burned fuel comes back when the simulation stops.
- Heat in the particle simulation uses the true cell size (`hM`, a drawing unit is 1 mm); motion uses `mPer`, which follows Units per meter. Fires need air: `airPockets` finds pockets of gas with no way out, and a fire there stops when the oxygen (`ox`, 1 = fresh air) is used up. Any opening counts as enough air; its size and the draft are not worked out.
- Steam engines: a piston on a slider that turns a pinned wheel through a rod gets a steam valve by itself (`findValves`, `runValves` in `particles.js`; `params.valve` of the slider turns it off). Steam comes in for 40% of the stroke out, expands, and leaves on the way back. The valve goes by where the piston is, and starts on steam or on pressure (1.5 atm) in a drawing with water. With no pressure left it closes and lets air into the cylinder until the boiler has pressure again. When the cylinder is too short for a full turn, `PS.onEngine` opens a dialog and `makeRoom` in `fuel.js` moves the piston, rod and wheel away from its end (one undo step). The push on a body is limited by the weight it moves, because parts in a drawing are light.
- Volume (or picking a fuel) while something plays adds fuel to it without a restart (`jet.feed`); that fuel is gone after Stop.
- Match also starts the physics when the drawing has joints, so steam has something to push. Stop ends the physics and the particle simulation together.
- `fuelTime` in the physics world is how many seconds of burning go by in each second of Play.

## Collaboration (several people in one drawing, chats, voice calls)
The Collaboration tab uses the accounts of sozin-x.com and the same Neon database.
- `www/js/collab.js` is the shared drawing, invites and the tab; `chat.js` is messages and voice calls; `account.js` is logging in.
- `collab-server/` is the server. It runs on Neon Functions (function `xuancollab`) next to the account server in Sozin-X-Login.
- **Set it up, or update it after a change in `collab-server/src`:** double-click `Set Up Collaboration.bat`. Without a computer: the GitHub Actions tab, "Set Up Collaboration", Run workflow (needs the repo secret `NEON_API_KEY`). After a change, first run `npm install` and `npm run build` in `collab-server`.
- Login: the app opens `sozin-x.com/xuan-cad-login.html` (in the DaryleCoin repo). If someone is logged in there, that page sends a one-time code back to the app; otherwise the app opens Sozin-X Login.
- Two people changing the same object: the newest change wins. Undo only takes back your own changes.
- Voice goes straight between the tablets, so some phone networks and offices block it. A TURN server would fix that.

## Google Play listing files
`store/` has the 512px icon, the 1024x500 feature graphic and four 2560x1600 tablet screenshots.

## Try it on a computer
Open `www/index.html` with Live Server (or `npm run serve`).
