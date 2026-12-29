/* Xuan CAD pictures for the Market.
   - Example photos of each kind of part and material come from Wikimedia Commons (free licenses). Every file in FILES was looked at
     before it was added: do the same for new ones, search results are often of something else. The address, the photographer and the
     license are asked for once and kept on this device; the photographer and license must stay visible (tap a picture).
   - Product photos come from the shop's own page of an online offer (its og:image, the picture a link preview shows). A web page may not
     read other sites, so this only works in the Android app, through CapacitorHttp. Shops that refuse simply have no picture. */
(function (A) {
    'use strict';
    var P = A.pictures = {}, STORE = 'xuancad.photos', KEEP = 60 * 864e5;
    var FILES = P.FILES = {
        // parts
        battery: 'Batteries.jpg', solar: 'Rooftop solar photovoltaic installation.jpg', piezo: '2007-07-24 Piezoelectric buzzer.jpg', bulb: 'Gluehlampe 01 KMJ.png', led: 'RBG-LED.jpg',
        motor: 'VEM motor Wernigerode.png', resistor: 'Electronic-Axial-Lead-Resistors-Array.png', switch: 'Opened light switch.JPG', fuse: 'Tektronixoscilloscope442backfuse-ccbysawikipedia.jpg',
        capacitor: 'Electrolytic capacitors-P1090328.JPG', inductor: 'Electronic component inductors.jpg', spark: 'Spark plug 2.jpg', bench: 'Netzgeraet.jpg', teg: 'Thermoelectric Seebeck power module.jpg',
        speaker: 'Electrodynamic-loudspeaker.png', heater: 'Heizstab-heatingelement-espressomachine.jpg', transformer: 'Philips N4422 without background.png', rectifier: 'Brueckengleichrichter IMGP5380.jpg',
        regulator: 'Voltage Regulator.png', converter: 'XL4015-based CC-CV buck converter modules 01.jpg', diode: 'Diode-closeup.jpg', pot: 'Electronic-Component-Potentiometer.jpg', breaker: 'Jtecul.jpg',
        relay: 'Delta Electronics DPS-350FB A - board 1 - OEG SDT-SS-112M - case removed-3045.jpg', transistor: 'Transbauformen.jpg', ground: 'HomeEarthRodAustralia1.jpg', generator: 'Engine Generator Cart.jpg',
        fuelgen: 'Honda EU2000i Inverter Generator.jpg', discmagnet: 'Big neodymium magnet.jpg', electromagnet: 'Electromagnet-with-9V-battery.jpg', compass: '2016 Busola.JPG',
        reactor: 'Reactor Vessel and Vessel Head Arrive at V.C. Summer - June 20, 2013 (14492254368).jpg', turbine: 'Dampfturbine Laeufer01.jpg', rtg: 'Cutdrawing of an GPHS-RTG.png', geiger: 'Geiger counter.jpg',
        badge: 'Filmdosimeter.jpg', ring: 'Aust.-Synchrotron-Interior-Panorama,-14.06.2007.jpg', mobo: '2023 P\u0142yta g\u0142\u00f3wna ASRock A320M-DVS.jpg', cpu: 'Intel i9-14900KF CPU.jpg',
        gpu: 'Palit GeForce RTX 5090 Gamerock 20250530 HOF4166 RAW-Export.png', ram: '168 pin and 184 pin DIMM.jpg', m2: 'NVMe SSd.jpg', hdd: 'ST3320620AS.jpg', psu: 'PSU-Open1.jpg',
        outlet: 'NEMA 5-15 Outlet 120V-15A.jpg', cooler: 'AMD heatsink and fan.jpg', casefan: '80mm fan.jpg', pccase: 'Gabinete99.jpg', monitor: 'Computer monitor.jpg', keyboard: 'Mechanical keyboard example.jpg',
        mouse: '3-Tasten-Maus Microsoft.jpg', wire: 'Lautsprecherkabel Makro nah.jpg',
        // joints
        'joint:hinge': 'Butt Hinge annotated.jpg', 'joint:motor': 'VEM motor Wernigerode.png', 'joint:spring': 'Compression springs 20101109.jpg', 'joint:rope': 'Cordage en chanvre.jpg', 'joint:fixate': 'Bolt-with-nut.jpg', 'joint:glue': 'Wood glue.jpg',
        // materials
        'mat:pine': 'Wood from victoria mountain ash.jpg', 'mat:treated': 'Treated timber.jpg', 'mat:plywood': 'Spruce plywood.JPG', 'mat:mdf': 'MDF Sample.jpg',
        'mat:steel': 'Industrial steel plates stacked near Thurcroft - geograph.org.uk - 3226350.jpg', 'mat:copper': 'Cu-Scheibe.JPG', 'mat:iron': 'Cast-Iron-Pan.jpg', 'mat:titanium': 'Titan-crystal bar.JPG',
        'mat:lead': 'Lead electrolytic and 1cm3 cube.jpg', 'mat:concrete': 'Bloczek betonowy.jpg', 'mat:brick': 'Brick.jpg', 'mat:drywall': 'Drywall and tools.jpg', 'mat:pla': '3D Printing Materials (16863368275).jpg',
        'mat:rubber': 'RSS rubber sheets 01.jpg', 'mat:foam': 'Extruded polystyrene XPS thermal insulation and screed pumping on pitched concrete roof.jpg'
    };
    P.fileOf = function (i) { return FILES[i.mat ? 'mat:' + i.mat : i.joint ? 'joint:' + i.joint : i.wire ? (/copper/i.test(i.name) ? 'wire' : '') : i.kind] || ''; };

    // ================= example photos: where they are, who took them =================
    var info = null, asking = null, triedAt = 0;
    try { var s = JSON.parse(localStorage.getItem(STORE) || 'null'); if (s && Date.now() - s.at < KEEP && Object.values(FILES).every(function (f) { return f in s.files; })) info = s.files; } catch (e) { info = null; }
    var plain = function (html) { var d = new DOMParser().parseFromString(String(html || ''), 'text/html'); return (d.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90); };
    var wiki = function (u) { return /^https:\/\/([a-z]+\.)?wikimedia\.org\//.test(u || '') ? u : ''; };
    P.load = function () { // resolves when the list is there, or could not be reached (it is asked again later)
        if (info) return Promise.resolve(true); if (asking) return asking; if (Date.now() - triedAt < 30000) return Promise.resolve(false);
        triedAt = Date.now(); var names = Object.values(FILES).filter(function (f, i, a) { return a.indexOf(f) === i; }), got = {}, jobs = [];
        for (var i = 0; i < names.length; i += 40) jobs.push(names.slice(i, i + 40));
        asking = Promise.all(jobs.map(async function (part) {
            var r = await fetch('https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&prop=imageinfo&iiprop=url%7Cextmetadata&iiextmetadatafilter=Artist%7CLicenseShortName&iiurlwidth=250&titles=' + encodeURIComponent(part.map(function (f) { return 'File:' + f; }).join('|')));
            if (!r.ok) throw new Error(r.status); var j = await r.json();
            j.query.pages.forEach(function (p) {
                var v = p.imageinfo && p.imageinfo[0], f = p.title.replace(/^File:/, ''), m = v && v.extmetadata || {}; if (!v || !wiki(v.thumburl)) { got[f] = null; return; }
                got[f] = { small: v.thumburl, big: wiki((v.responsiveUrls || {})[2]) || v.thumburl, page: wiki(v.descriptionurl), by: plain(m.Artist && m.Artist.value), license: plain(m.LicenseShortName && m.LicenseShortName.value) };
            });
        })).then(function () {
            names.forEach(function (f) { if (!(f in got)) got[f] = null; }); info = got; try { localStorage.setItem(STORE, JSON.stringify({ at: Date.now(), files: got })); } catch (e) { /* full: asked again next time */ }
            return true;
        }, function () { return false; }).then(function (ok) { asking = null; return ok; });
        return asking;
    };
    P.example = function (i) { var f = P.fileOf(i); return f && info && info[f] || null; };

    // ================= product photos: the picture a shop's page gives for link previews =================
    var Cap = window.Capacitor, native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform()), http = function () { return native && Cap.Plugins && Cap.Plugins.CapacitorHttp || null; };
    var web = function (u, base) { // only ordinary public https addresses
        try { var x = new URL(u, base); return x.protocol === 'https:' && !x.port && !x.username && /\.[a-z]{2,}$/i.test(x.hostname) && !/\.(local|internal|lan|home|arpa)$/i.test(x.hostname) ? x.href : ''; } catch (e) { return ''; }
    };
    P.fromPage = function (html, page) {
        html = String(html || '').slice(0, 3e6); var tags = html.match(/<meta\b[^>]*>/gi) || [], val = function (t, n) { var m = new RegExp('\\b' + n + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(t); return m ? m[1] || m[2] || '' : ''; }, found = {};
        tags.forEach(function (t) { var k = (val(t, 'property') || val(t, 'name') || val(t, 'itemprop')).toLowerCase(); if (!found[k]) found[k] = val(t, 'content'); });
        var u = found['og:image:secure_url'] || found['og:image'] || found['og:image:url'] || found['twitter:image'] || found['twitter:image:src'] || '';
        u = u.trim() && web(plainUrl(u), page); return u && u.length < 1500 && !/logo|placeholder|sprite|no[-_]?image|\.svg(\?|$)/i.test(u) ? u : '';
    };
    var plainUrl = function (u) { return u.replace(/&amp;/g, '&').replace(/^http:/, 'https:').trim(); };
    P.canRead = function () { return !!http(); };
    P.product = async function (page) {
        var H = http(), u = web(page); if (!H || !u) return '';
        try { var r = await H.get({ url: u, responseType: 'text', connectTimeout: 8000, readTimeout: 10000, headers: { Accept: 'text/html' } }); return r.status >= 200 && r.status < 300 && typeof r.data === 'string' ? P.fromPage(r.data, u) : ''; } catch (e) { return ''; }
    };

    // ================= showing them: a few at a time, only what is on the screen =================
    // Wikimedia turns away anyone who asks for many pictures at once, so they wait in line and a refused one is asked for again later.
    var ready = {}, dead = {}, line = [], open = 0, pause = 0, tries = {}, see = null;
    function next() {
        var wait = pause - Date.now(); if (wait > 0) { if (line.length) setTimeout(next, wait + 50); return; }
        while (open < 3 && line.length) one(line.shift());
    }
    function one(job) {
        if (!job.el.isConnected) { next(); return; } if (ready[job.url]) { put(job); next(); return; } if (dead[job.url]) { next(); return; }
        open++; var m = new Image(); m.referrerPolicy = 'no-referrer';
        m.onload = function () { open--; if (m.naturalWidth > 40 && m.naturalHeight > 40) { ready[job.url] = 1; put(job); } else fail(job, true); next(); };
        m.onerror = function () { open--; fail(job); next(); }; m.src = job.url;
    }
    function fail(job, bad) {
        var n = tries[job.url] = (tries[job.url] || 0) + 1, shop = !wiki(job.url);
        if (bad || shop || n > 3) { dead[job.url] = 1; if (job.bad) job.bad(); return; }
        pause = Date.now() + 8000 * n; line.push(job); setTimeout(next, 8000 * n + 50);
    }
    function put(job) { var i = document.createElement('img'); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.src = job.url; job.el.innerHTML = ''; job.el.appendChild(i); job.el.classList.add('Photo'); }
    P.show = function (el, url, bad) { // puts the picture in el once it has loaded; until then el keeps its drawing
        var job = { el: el, url: url, bad: bad }; if (!url || dead[url]) { if (bad) bad(); return; } if (ready[url]) { put(job); return; }
        if (!window.IntersectionObserver) { line.push(job); setTimeout(next, 0); return; }
        if (!see) see = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { see.unobserve(e.target); if (e.target._job) line.push(e.target._job); } }); next(); }, { rootMargin: '120px' });
        el._job = job; see.observe(el);
    };
})(window.EdgeCAD);
