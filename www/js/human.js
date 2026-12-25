/* Human reference: a standing person, 175 cm tall, in every new drawing to show the size of things.
   One solid shape on its own layer, so it can be moved, resized, hidden or deleted. Simulations leave it alone. */
(function (A, E) {
    'use strict';
    var H = A.human = { HEIGHT: 1750, LAYER: 'Human reference', X: 550 };
    // outline seen from the side, facing right, feet at 0: x and y in mm
    var OUTLINE = ('20 1750 40 1749 59 1745 76 1739 89 1729 101 1717 112 1704 114 1692 115 1681 116 1670 115 1662 113 1654 113 1646 121 1633 131 1618 137 1606 133 1600 ' +
        '125 1596 119 1592 119 1586 122 1579 123 1573 121 1569 118 1564 116 1560 118 1553 121 1544 121 1536 117 1528 111 1521 104 1516 92 1514 78 1513 66 1510 ' +
        '58 1502 53 1491 50 1480 50 1469 52 1457 56 1446 67 1429 82 1410 94 1390 104 1365 114 1338 120 1310 123 1281 123 1250 122 1220 120 1187 116 1153 114 ' +
        '1120 113 1090 113 1060 114 1030 116 997 118 964 120 930 122 894 123 857 124 820 125 776 126 728 126 680 125 631 124 582 122 540 121 513 119 487 118 ' +
        '460 115 418 113 369 110 320 108 272 107 223 106 180 106 148 107 116 108 84 115 78 122 73 130 68 142 61 156 54 170 48 186 42 203 37 216 32 223 27 229 ' +
        '20 232 14 231 9 228 5 224 0 -30 0 -31 17 -32 33 -34 45 -37 47 -41 47 -44 45 -46 33 -48 17 -50 0 -134 0 -137 10 -139 20 -140 30 -138 46 -134 65 -130 84 ' +
        '-136 94 -132 144 -127 193 -124 240 -122 280 -121 320 -120 360 -118 400 -117 440 -116 480 -116 525 -117 573 -118 620 -120 668 -123 716 -126 760 -129 ' +
        '794 -133 828 -136 860 -137 887 -136 913 -134 940 -130 970 -124 1000 -120 1030 -119 1057 -119 1083 -120 1110 -124 1142 -129 1177 -134 1210 -138 1240 ' +
        '-141 1271 -142 1300 -141 1328 -137 1355 -130 1380 -119 1402 -104 1422 -90 1440 -79 1453 -68 1467 -60 1480 -58 1493 -59 1507 -62 1520 -68 1536 -77 1553 ' +
        '-84 1570 -89 1589 -93 1610 -94 1630 -93 1652 -91 1674 -84 1694 -72 1712 -57 1728 -40 1740 -21 1747 0 1750').split(' ').map(Number);

    H.make = function (x, y) {
        var pts = [];
        for (var i = 0; i < OUTLINE.length; i += 2) pts.push({ x: OUTLINE[i] + x, y: OUTLINE[i + 1] + y });
        return { type: 'hatch', human: true, loops: [pts], pattern: 'SOLID', scale: 1, angle: 0, layer: H.LAYER, color: 'bylayer', lw: 'bylayer', lt: 'bylayer' };
    };
    H.height = function (e) { var b = E.bbox(e); return b.y2 - b.y1; };
    // put the person in a drawing that was just made
    H.addTo = function (d) {
        d.layers.push({ name: H.LAYER, color: '#9a9a9a', lw: 'default', lt: 'Continuous', on: true, locked: false });
        var e = H.make(H.X, 0); e.id = d.nextId++; d.ents.push(e);
    };
    // what a new drawing shows: the person and room to draw next to them
    H.VIEW = { x1: -1200, y1: -900, x2: 4200, y2: 3100 };
    // nothing drawn yet, apart from the person
    H.blank = function (d) { return !d.ents.some(function (e) { return !e.human; }); };

    // Text, dimensions and hatch lines start at sizes made for small parts (2.5 mm). Next to a person those cannot be
    // read, so until the user picks a size: the same as the last one in this drawing, or one that reads well on screen.
    var KINDS = { textH: ['text', 'h', 6, 13], dimH: ['dim', 'h', 6, 13], hatchScale: ['hatch', 'scale', 1.4, 4] }; // type, value, too small and wanted (px on screen)
    H.size = function (key) {
        var s = A.settings, v = s[key], k = KINDS[key], px = A.doc.view.scale;
        if (v !== A.defaults[key]) return v;
        var last = A.doc.ents.filter(function (e) { return e.type === k[0] && !e.human && e.pattern !== 'SOLID'; }).pop();
        if (last) return last[k[1]];
        if (v * px >= k[2]) return v;
        var u = key !== 'hatchScale' && s.system === 'imperial' ? 25.4 : 1, w = k[3] / px / u, t = Math.pow(10, Math.floor(Math.log10(w)));
        return [8, 6, 5, 4, 3, 2, 1].filter(function (n) { return n * t <= w * 1.0001; })[0] * t * u;
    };
})(window.EdgeCAD, window.E);
