// Xuan CAD units: a drawing is always stored in millimetres. This file turns lengths into what is shown
// (metric or imperial; decimal, scientific, engineering, architectural or fractional) and typed lengths back into millimetres.
(function () {
    'use strict';
    var A = window.EdgeCAD, U = A.units = {};
    U.MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8, yd: 914.4 };
    U.NAMES = { mm: 'Millimeters', cm: 'Centimeters', m: 'Meters', in: 'Inches', ft: 'Feet', yd: 'Yards' };
    U.LIST = { metric: ['mm', 'cm', 'm'], imperial: ['in', 'ft', 'yd'] };
    U.TYPES = { decimal: 'Decimal', scientific: 'Scientific', engineering: 'Engineering', architectural: 'Architectural', fractional: 'Fractional' };
    // the grid and snap each system starts with; what you set is kept for each system
    U.START = {
        metric: { lenUnit: 'mm', gridSpacing: 10, gridMajor: 5, gridUnit: 'mm', snapSpacing: 5, snapY: 5, snapUnit: 'mm', lenSnapStep: 1 },
        imperial: { lenUnit: 'in', gridSpacing: 25.4, gridMajor: 12, gridUnit: 'ft', snapSpacing: 12.7, snapY: 12.7, snapUnit: 'in', lenSnapStep: 25.4 / 16 }
    };
    var S = function () { return A.settings; };
    U.imperial = function () { return S().system === 'imperial'; };
    U.feet = function () { return S().lenType === 'architectural' || S().lenType === 'engineering'; }; // shown as 1'-6"
    U.fractions = function () { return S().lenType === 'architectural' || S().lenType === 'fractional'; };
    U.unit = function () { return U.feet() ? 'in' : S().lenUnit; };
    U.label = function () { return U.feet() ? 'ft-in' : U.unit(); };

    function fraction(n, den) { // n counts 1/den: 7 of 1/4 is 1 3/4
        var whole = Math.floor(n / den), r = n - whole * den;
        while (r && r % 2 === 0) { r /= 2; den /= 2; }
        return !r ? String(whole) : (whole ? whole + ' ' : '') + r + '/' + den;
    }
    // a length in millimetres, as text. more: at least this many decimals (Properties shows more than dimensions do)
    U.format = function (mm, more) {
        if (!isFinite(mm)) return String(mm);
        var s = S(), v = Math.abs(mm) / U.MM[U.unit()], p = Math.max(s.precision, more || 0), den = more ? Math.max(s.fracDen, 64) : s.fracDen, out, zero;
        if (v < 1e-10) v = 0;
        if (s.lenType === 'scientific') { out = v.toExponential(p).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2'); zero = v === 0; }
        else if (s.lenType === 'fractional') { var n = Math.round(v * den); zero = !n; out = fraction(n, den); }
        else if (s.lenType === 'architectural') {
            var k = Math.round(v * den), ft = Math.floor(k / (12 * den)); zero = !k;
            out = (ft ? ft + "'-" : '') + fraction(k - ft * 12 * den, den) + '"';
        } else if (s.lenType === 'engineering') {
            var q = Math.pow(10, p), t = Math.round(v * q), f = Math.floor(t / (12 * q)); zero = !t;
            out = (f ? f + "'-" : '') + ((t - f * 12 * q) / q).toFixed(p) + '"';
        } else { out = v.toFixed(p); zero = !+out; }
        return (mm < 0 && !zero ? '-' : '') + out;
    };
    U.formatArea = function (mm2) {
        var u = U.feet() ? 'ft' : U.unit(), v = mm2 / (U.MM[u] * U.MM[u]), p = Math.max(S().precision, 2);
        return (S().lenType === 'scientific' ? v.toExponential(p).toUpperCase() : v.toFixed(p)) + ' ' + (S().system === 'imperial' ? 'sq ' + u : u + '\u00b2');
    };
    // typed text to millimetres; NaN if it is not a length. unit: what a plain number means (the shown unit if left out)
    var NUM = '(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?', MIX = '(?:(?:(' + NUM + ')[\\s-]+)?(\\d+)/(\\d+)|(' + NUM + '))';
    var FEET = new RegExp('^(?:(' + NUM + ")\\s*(?:'|feet|foot|ft))[\\s-]*(?:" + MIX + '\\s*(?:"|inches|inch|in)?)?$');
    var PLAIN = new RegExp('^' + MIX + '\\s*("|inches|inch|in|yards|yard|yd|mm|cm|m)?$');
    var mixed = function (m, i) { return m[i + 3] != null ? +m[i + 3] : m[i + 1] != null ? (+m[i] || 0) + m[i + 1] / m[i + 2] : 0; };
    U.parse = function (text, unit) {
        var t = String(text).trim().toLowerCase().replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201c\u201d\u2033]|''/g, '"').replace(/\u2212/g, '-'), sign = 1, m, v;
        if (/^[+-]/.test(t)) { if (t[0] === '-') sign = -1; t = t.slice(1).trim(); }
        if ((m = FEET.exec(t))) v = +m[1] * U.MM.ft + mixed(m, 2) * U.MM.in;
        else if ((m = PLAIN.exec(t))) v = mixed(m, 1) * U.MM[!m[5] ? unit || U.unit() : /^("|i)/.test(m[5]) ? 'in' : m[5][0] === 'y' ? 'yd' : m[5]];
        else return NaN;
        return isFinite(v) ? sign * v : NaN;
    };
    // a number in one unit for an input box: 0.5 in is 1/2 while fractions are on
    U.inUnit = function (mm, unit) {
        var v = mm / U.MM[unit], n = v * 64;
        if (unit === 'in' && U.fractions() && Math.abs(n - Math.round(n)) < 1e-6) return fraction(Math.round(n), 64);
        return String(+v.toFixed(6));
    };
    // a length for an input box, in the chosen units and style, without useless zeros
    U.short = function (mm) {
        var t = U.format(mm, 6);
        return U.fractions() ? t : t.replace(/(\.\d*?)0+(?=$|E|")/, '$1').replace(/\.(?=$|E|")/, '');
    };
    // the same for a small box: 1/8in, 4ft, 5mm (feet with inches stay as 1'-6")
    U.tag = function (mm) {
        var t = U.short(mm);
        if (!U.feet()) return t + U.unit();
        return t.slice(-4) === "'-0\"" ? t.slice(0, -4) + 'ft' : t.indexOf("'") < 0 ? t.replace('"', 'in') : t;
    };
    U.setSystem = function (name) {
        var s = S(); if (s.system === name) return;
        var keep = {}; Object.keys(U.START.metric).forEach(function (k) { keep[k] = s[k]; });
        s.unitSets = Object.assign({}, s.unitSets); s.unitSets[s.system] = keep;
        s.system = name; Object.assign(s, U.START[name], s.unitSets[name] || {});
        if (name === 'metric' && U.feet()) s.lenType = 'decimal';
    };
    U.setType = function (type) { if (type === 'architectural' || type === 'engineering') U.setSystem('imperial'); S().lenType = type; };
})();
