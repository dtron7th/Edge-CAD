/* Xuan CAD costs, part 1: the starting prices. US dollars, before tax, delivery and labor.
   They are typical US retail prices from late December 2026, so there is an answer without the internet. Entries with `url` were looked
   up there on that day; the rest are typical figures. An online search (cost.js) replaces them with prices it finds.
   Never add a part number (pn) that has not been checked: leave it out, and the part keeps its Xuan CAD ID. */
(function (A) {
    'use strict';
    var D = A.costData = { date: 'Dec 29, 2026' };
    // ---------- materials: usd [typical, low, high] for one `per` (kg or m3), kg3: kg in a m3, t: a usual depth and w: a usual width in mm ----------
    var LUM = 'https://latestcost.com/home-depot-2x4x8-price-history-cost-trends/';
    D.MATERIALS = {
        pine: { name: 'Wood: pine or fir lumber', per: 'm3', usd: [545, 360, 730], kg3: 500, t: 89, w: 38, find: 'construction softwood lumber such as 2x4x8 studs (use actual size 38 x 89 x 2438 mm)', url: LUM },
        treated: { name: 'Wood: pressure-treated', per: 'm3', usd: [900, 600, 1330], kg3: 560, t: 89, w: 38, find: 'pressure-treated pine lumber such as 2x4x8 (use actual size 38 x 89 x 2438 mm)', url: LUM },
        oak: { name: 'Wood: oak', per: 'm3', usd: [3400, 2100, 5000], kg3: 700, t: 19, w: 89, find: 'red oak hardwood boards' },
        plywood: { name: 'Plywood', per: 'm3', usd: [850, 400, 1500], kg3: 600, t: 18, w: 18, find: '3/4 inch 4x8 plywood sheets' },
        mdf: { name: 'MDF', per: 'm3', usd: [750, 550, 1000], kg3: 750, t: 18, w: 18, find: '3/4 inch 4x8 MDF sheets' },
        steel: { name: 'Steel (A36)', per: 'kg', usd: [3.3, 1.8, 6], kg3: 7850, t: 6, w: 6, find: 'A36 mild steel plate and bar in small quantities' },
        stainless: { name: 'Stainless steel (304)', per: 'kg', usd: [7, 5.5, 10], kg3: 8000, t: 6, w: 6, find: '304 stainless steel plate and bar in small quantities' },
        aluminum: { name: 'Aluminum (6061)', per: 'kg', usd: [8, 6.5, 9.4], kg3: 2700, t: 6, w: 6, find: '6061 aluminum plate and bar in small quantities' },
        copper: { name: 'Copper', per: 'kg', usd: [22, 14, 30], kg3: 8960, t: 3, w: 3, find: 'C110 copper sheet and bar in small quantities' },
        brass: { name: 'Brass', per: 'kg', usd: [11, 7.7, 14.3], kg3: 8500, t: 6, w: 6, find: 'C360 brass bar and sheet in small quantities', url: 'https://latestcost.com/brass-cost-per-pound-price-u-s-buyers/' },
        iron: { name: 'Cast iron', per: 'kg', usd: [4, 2.5, 7], kg3: 7200, t: 10, w: 10, find: 'gray cast iron bar stock' },
        titanium: { name: 'Titanium (grade 5)', per: 'kg', usd: [60, 40, 110], kg3: 4430, t: 6, w: 6, find: 'Ti-6Al-4V titanium plate and bar in small quantities' },
        lead: { name: 'Lead', per: 'kg', usd: [5, 2.5, 8], kg3: 11340, t: 6, w: 6, find: 'lead sheet and bricks' },
        concrete: { name: 'Concrete', per: 'm3', usd: [196, 144, 255], kg3: 2400, t: 100, w: 100, find: 'ready-mix concrete delivered', url: 'https://latestcost.com/concrete-cost-per-yard-u-s/' },
        brick: { name: 'Brick wall', per: 'm3', usd: [500, 350, 800], kg3: 1900, t: 1000, w: 90, find: 'common clay bricks with mortar, materials only' },
        drywall: { name: 'Drywall', per: 'm3', usd: [400, 320, 550], kg3: 700, t: 1000, w: 12.7, find: '1/2 inch 4x8 drywall sheets' },
        glass: { name: 'Glass', per: 'm3', usd: [18000, 10000, 30000], kg3: 2500, t: 6, w: 6, find: '1/4 inch float glass cut to size' },
        acrylic: { name: 'Acrylic', per: 'm3', usd: [15500, 9000, 25000], kg3: 1190, t: 6, w: 6, find: '1/4 inch clear acrylic sheet' },
        pla: { name: 'Plastic: 3D printed (PLA)', per: 'kg', usd: [20, 14, 28], kg3: 1240, t: 5, w: 2, find: 'PLA 3D printer filament, 1 kg spool' },
        hdpe: { name: 'Plastic: HDPE', per: 'kg', usd: [8, 5, 14], kg3: 960, t: 10, w: 10, find: 'HDPE plastic sheet' },
        rubber: { name: 'Rubber', per: 'kg', usd: [12, 7, 20], kg3: 1250, t: 6, w: 6, find: 'neoprene rubber sheet' },
        foam: { name: 'Foam insulation', per: 'm3', usd: [300, 220, 420], kg3: 30, t: 1000, w: 50, find: '2 inch XPS foam board 4x8' },
        carbon: { name: 'Carbon fiber', per: 'kg', usd: [250, 120, 450], kg3: 1600, t: 3, w: 3, find: 'carbon fiber plate' },
        asphalt: { name: 'Asphalt', per: 'kg', usd: [0.14, 0.09, 0.22], kg3: 2350, t: 75, w: 75, find: 'hot mix asphalt' },
        gravel: { name: 'Gravel', per: 'm3', usd: [55, 35, 85], kg3: 1600, t: 100, w: 100, find: 'crushed stone gravel delivered in bulk' },
        soil: { name: 'Topsoil', per: 'm3', usd: [45, 25, 75], kg3: 1400, t: 100, w: 100, find: 'screened topsoil in bulk' }
    };
    // ---------- parts: usd [typical, low, high] for the part with its starting settings ----------
    // spec: what to shop for with these settings. x: how the price grows when the settings change. rough: a wide engineering guess.
    // none: it can't be bought, and why
    var P = Math.pow, R = function (v) { return +(+v).toPrecision(3); }, stock = function (mat, vol) { return function (p, of) { return of(p.material && D.MATERIALS[p.material] ? p.material : mat, vol(p)); }; };
    var MM3 = 1e-9;
    D.PARTS = {
        generator: { usd: [750, 500, 1400], spec: function (p) { return R(p.engine / 1000) + ' kW engine generator'; }, x: function (p) { return P(p.engine / 5000, 0.8); } },
        battery: { usd: [160, 110, 240], spec: function (p) { return R(p.volts) + ' V ' + R(p.ah) + ' Ah lead-acid battery'; }, x: function (p) { return P(p.volts * p.ah / 720, 0.9); } },
        solar: { usd: [150, 95, 260], spec: function (p) { return R((p.area > 0 ? p.area : 1.7) * p.eff * 1000) + ' W solar panel'; }, x: function (p) { return (p.area > 0 ? p.area : 1.7) * p.eff / 0.34; } },
        piezo: { usd: [1.5, 0.3, 5], spec: 'piezo ceramic disc, 35 to 50 mm' },
        bulb: { usd: [5, 2, 12], spec: function (p) { return R(p.volts) + ' V ' + R(p.watts) + ' W light bulb'; }, x: function (p) { return p.volts > 60 ? 0.6 : 1; } },
        led: { usd: [0.25, 0.08, 0.8], spec: '5 mm through-hole LED' },
        motor: { usd: [45, 20, 120], spec: function (p) { return R(p.watts) + ' W brushed DC motor'; }, x: function (p) { return P(p.watts / 150, 0.6); } },
        resistor: { usd: [0.4, 0.1, 1.2], spec: function (p) { return R(p.ohms) + ' ohm ' + R(p.watts) + ' W resistor'; }, x: function (p) { return Math.max(0.3, P(p.watts / 5, 0.7)); } },
        'switch': { usd: [4, 1.5, 12], spec: 'single pole knife or toggle switch' },
        fuse: { usd: [0.8, 0.3, 2.5], spec: function (p) { return R(p.amps) + ' A cartridge fuse'; } },
        capacitor: { usd: [0.9, 0.3, 2.5], spec: function (p) { return R(p.farads * 1e6) + ' \u00b5F ' + R(p.vmax) + ' V electrolytic capacitor'; }, x: function (p) { return Math.max(0.3, P(p.farads / 0.001 * p.vmax / 50, 0.6)); } },
        inductor: { usd: [6, 2, 15], spec: function (p) { return R(p.henrys * 1000) + ' mH power inductor'; } },
        spark: { usd: [8, 3, 25], spec: 'adjustable spark gap' },
        bench: { usd: [90, 50, 250], spec: 'adjustable bench power supply, 30 V 5 A' },
        fuelgen: { usd: [700, 450, 1300], spec: function (p) { return R(p.most / 1000) + ' kW portable generator'; }, x: function (p) { return P(p.most / 5000, 0.8); } },
        teg: { usd: [9, 4, 25], spec: '40 mm thermoelectric generator module' },
        speaker: { usd: [14, 6, 35], spec: function (p) { return R(p.ohms) + ' ohm ' + R(p.watts) + ' W speaker driver'; } },
        heater: { usd: [25, 12, 60], spec: function (p) { return R(p.watts) + ' W heating element'; } },
        transformer: { usd: [45, 25, 90], spec: function (p) { return R(p.va) + ' VA transformer'; }, x: function (p) { return P(p.va / 100, 0.7); } },
        rectifier: { usd: [4, 1.5, 8], spec: function (p) { return R(p.amps) + ' A bridge rectifier'; } },
        regulator: { usd: [0.56, 0.46, 0.71], maker: 'STMicroelectronics', pn: 'L7805CV', when: function (p) { return +p.volts === 5; }, seller: 'DigiKey', spec: function (p) { return R(p.volts) + ' V linear voltage regulator, TO-220'; }, url: 'https://www.digikey.com/en/products/detail/stmicroelectronics/L7805CV/585964' },
        converter: { usd: [12, 5, 30], spec: function (p) { return R(p.volts) + ' V ' + R(p.watts) + ' W DC-DC converter'; }, x: function (p) { return P(p.watts / 100, 0.7); } },
        inverter: { usd: [40, 25, 80], spec: function (p) { return R(p.watts) + ' W 12 V power inverter'; }, x: function (p) { return P(p.watts / 300, 0.8); } },
        diode: { usd: [0.15, 0.05, 0.4], spec: function (p) { return R(p.amps) + ' A diode'; } },
        pot: { usd: [3, 1, 10], spec: function (p) { return R(p.ohms) + ' ohm potentiometer'; } },
        breaker: { usd: [7.51, 6, 12], maker: 'Square D', pn: 'HOM120CP', when: function (p) { return +p.amps === 20; }, seller: 'Home Depot', spec: function (p) { return R(p.amps) + ' A single-pole circuit breaker'; }, url: 'https://www.homedepot.com/p/Square-D-Homeline-20-Amp-Single-Pole-Circuit-Breaker-HOM120CP-HOM120CP/100045009' },
        relay: { usd: [3, 1.5, 9], spec: '12 V relay, 10 A contacts' },
        transistor: { usd: [1.3, 0.6, 3], spec: 'N-channel power MOSFET, TO-220' },
        ground: { usd: [20, 12, 35], spec: 'ground rod, 5/8 inch by 8 ft, with clamp' },
        barmagnet: { usd: [70, 45, 110], spec: 'neodymium N52 bar magnet, about 100 x 28 x 25 mm', x: function (p) { return (p.depth || 25) / 25; } },
        discmagnet: { usd: [22, 12, 40], spec: 'neodymium N52 disc magnet, about 40 x 14 mm' },
        electromagnet: { usd: [45, 20, 120], spec: function (p) { return R(p.watts) + ' W holding electromagnet'; } },
        pickup: { usd: [35, 15, 80], spec: function (p) { return R(p.turns) + '-turn pickup coil'; } },
        through: { usd: [1, 0.5, 3], spec: 'short length of heavy copper wire' },
        ironblock: { stock: stock('iron', function (p) { return 50 * 50 * p.depth * MM3; }), spec: 'iron block, 50 x 50 mm' },
        ironball: { stock: stock('iron', function () { return Math.PI / 6 * 27000 * MM3; }), spec: 'iron ball, 30 mm' },
        metalplate: { stock: stock('copper', function (p) { return 200 * 24 * p.depth * MM3; }), spec: 'metal plate, 200 x 24 mm' },
        compass: { usd: [10, 4, 25], spec: 'magnetic compass, 60 mm' },
        fieldmeter: { usd: [60, 25, 200], spec: 'gaussmeter (magnetic field meter)' },
        zone: { none: 'A magnetic field, not a part' }, charge: { none: 'A moving charge, not a part' },
        reactor: { usd: [6e7, 2e7, 2e8], rough: true, spec: function (p) { return R(p.watts / 1e6) + ' MW research reactor'; }, x: function (p) { return P(p.watts / 3e6, 0.6); } },
        fusion: { usd: [2.5e10, 2e10, 6.5e10], rough: true, spec: 'tokamak the size of ITER' },
        turbine: { usd: [9e5, 5e5, 1.8e6], rough: true, spec: function (p) { return R(p.watts / 1e6) + ' MW steam turbine generator'; }, x: function (p) { return P(p.watts / 1e6, 0.7); } },
        rtg: { usd: [1.1e8, 8e7, 1.5e8], rough: true, spec: 'radioisotope generator for a space probe' },
        gammasource: { usd: [120, 80, 250], spec: 'sealed cobalt-60 check source (small, license-exempt)' },
        betasource: { usd: [120, 80, 250], spec: 'sealed strontium-90 check source (small, license-exempt)' },
        alphasource: { usd: [120, 80, 250], spec: 'sealed alpha check source (small, license-exempt)' },
        medsource: { usd: [200, 100, 500], rough: true, spec: 'technetium-99m dose, sold to hospitals only' },
        shieldwall: { stock: stock('lead', function () { return 0.1 * 0.5 * 0.5; }), spec: 'shield wall, 100 x 500 mm, counted 500 mm deep' },
        shieldblock: { stock: stock('concrete', function () { return 0.008; }), spec: 'shield block, 200 x 200 mm, counted 200 mm deep' },
        geiger: { usd: [65, 53, 79], maker: 'GQ Electronics', pn: 'GMC-300S', seller: 'Newegg, eBay', spec: 'handheld Geiger counter', url: 'https://shopsavvy.com/products/gq-gmc-300s-geiger-counter' },
        badge: { usd: [30, 15, 60], spec: 'radiation dose badge with one reading' },
        mobo: { usd: [160, 125, 230], spec: 'AM5 B650 ATX motherboard, DDR5' },
        cpu: { usd: [300, 274, 359], maker: 'AMD', pn: '100-100001404WOF', when: function (p) { return +p.cores === 8; }, seller: 'Newegg, Staples', spec: function (p) { return R(p.cores) + '-core desktop processor' + (+p.cores === 8 ? ' (Ryzen 7 9700X class)' : ''); }, x: function (p) { return P(p.cores / 8, 1.1); }, url: 'https://www.newegg.com/p/19-113-843' },
        gpu: { usd: [750, 683, 819], maker: 'NVIDIA', spec: function (p) { return R(p.vram) + ' GB graphics card, ' + Math.round(p.cores) + ' cores' + (+p.cores === 5888 ? ' (GeForce RTX 4070 class)' : ''); }, x: function (p) { return P(p.cores / 5888, 1.2); }, url: 'https://gpupoet.com/gpu/learn/price/december-2026/nvidia-geforce-rtx-4070' },
        ram: { usd: [279, 230, 385], spec: function (p) { return R(p.gb) + ' GB DDR5-' + R(p.mts) + ' memory module'; }, x: function (p) { return p.gb / 16; }, url: 'https://makemecharts.com/technology/ram-price-increase-2026/' },
        m2: { usd: [185, 157, 216], spec: function (p) { return R(p.gb / 1000) + ' TB M.2 NVMe SSD'; }, x: function (p) { return P(p.gb / 1000, 0.85); }, url: 'https://lowpi.com/us/blog/ssd-prices-december-2026' },
        ssd: { usd: [130, 95, 170], spec: function (p) { return R(p.gb / 1000) + ' TB 2.5 inch SATA SSD'; }, x: function (p) { return P(p.gb / 1000, 0.85); } },
        hdd: { usd: [160, 160, 286], maker: 'Seagate', pn: 'ST4000DM004', when: function (p) { return +p.gb === 4000; }, seller: 'Newegg', spec: function (p) { return R(p.gb / 1000) + ' TB 3.5 inch hard drive'; }, x: function (p) { return P(p.gb / 4000, 0.7); }, url: 'https://www.maxmybuild.com/storage/hard-drives/seagate-barracuda/4tb' },
        psu: { usd: [98, 90, 115], maker: 'Corsair', pn: 'CP-9020295-NA', when: function (p) { return +p.watts === 750; }, seller: 'Corsair, Newegg', spec: function (p) { return R(p.watts) + ' W ATX power supply'; }, x: function (p) { return P(p.watts / 750, 0.7); }, url: 'https://www.corsair.com/us/en/p/psu/cp-9020295-na/rme-series-rm750e-fully-modular-low-noise-atx-power-supply-cp-9020295-na' },
        outlet: { usd: [3, 1, 8], spec: function (p) { return R(p.amps) + ' A duplex wall outlet with plate'; } },
        cooler: { usd: [35, 20, 60], spec: '120 mm tower CPU cooler' },
        casefan: { usd: [10, 6, 20], spec: '120 mm case fan' },
        pccase: { usd: [85, 55, 150], spec: 'ATX mid tower computer case' },
        monitor: { usd: [200, 150, 320], spec: function (p) { return '27 inch ' + p.px + ' ' + R(p.hz) + ' Hz monitor'; }, x: function (p) { return /^3840/.test(p.px) ? 1.6 : /^1920/.test(p.px) ? 0.6 : 1; } },
        keyboard: { usd: [35, 15, 90], spec: 'full-size keyboard' }, mouse: { usd: [20, 10, 50], spec: 'computer mouse' },
        rack: { usd: [121200, 61200, 241200], rough: true, spec: function (p) { return '42U rack with ' + R(p.servers) + ' servers'; }, x: function (p) { return (1200 + 6000 * p.servers) / 121200; } },
        penning: { usd: [1.5e6, 5e5, 5e6], rough: true, spec: 'Penning trap with a 5 T magnet and cryostat' },
        ioffe: { usd: [3e6, 1e6, 8e6], rough: true, spec: 'superconducting magnetic trap for antihydrogen' },
        loose: { stock: function (p) { return p.grams * 62.5e12; }, rough: true, spec: 'antimatter, at NASA\u2019s 1999 estimate of $62.5 trillion a gram', url: 'https://ntrs.nasa.gov/citations/19990080056' },
        exoengine: { none: 'A concept: nobody has built one' }, hypercore: { none: 'Made one particle at a time in accelerators, never sold' }, qgp: { none: 'A national laboratory experiment, never sold' },
        starmatter: { none: 'Exists only inside dead stars' }, negmass: { none: 'Never seen: theory only' }, posmass: { none: 'A mass for the simulation, not a part' },
        ring: { usd: [2e7, 1e7, 6e7], rough: true, spec: 'small electron storage ring' },
        casimir: { usd: [5e4, 2e4, 1.5e5], rough: true, spec: 'laboratory setup for the Casimir force' }
    };
    D.JOINTS = { hinge: { name: 'Hinge', usd: [4, 2, 10], spec: 'steel hinge or pivot pin' }, motor: { name: 'Joint motor', usd: [40, 15, 120], spec: 'small gear motor' }, spring: { name: 'Spring', usd: [4, 1, 12], spec: 'steel coil spring' }, slider: { name: 'Linear slide', usd: [15, 6, 45], spec: 'linear rail or drawer slide' }, rope: { name: 'Rope', usd: [3, 1, 8], spec: 'short length of rope or steel cable' }, fixate: { name: 'Fastener', usd: [1, 0.2, 3], spec: 'bolts or screws for one joint' }, glue: { name: 'Glue joint', usd: [1, 0.3, 3], spec: 'glue for one joint' } };
    // wire: dollars for one meter, from its area in mm2
    D.wire = function (p) { var a = Math.max(0.1, +p.area || 2.5), c = p.material !== 'aluminum' && p.material !== 'aluminium'; return c ? 0.3 + 0.45 * a : 0.2 + 0.13 * a; };
})(window.EdgeCAD);
