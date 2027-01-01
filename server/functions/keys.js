// Pro keys: what people type into the app instead of an email and password. One key per account, shown on sozin-x.com while
// the account has Pro. Each app has keys of its own: XUAN-... for Xuan CAD, EARTH-... for Open Earth. A key only opens the AI: it cannot see payments, change the plan or delete the account.
const crypto = require('crypto');
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U: easy to read and to type

function make(prefix = 'XUAN') { const b = crypto.randomBytes(25); let s = ''; for (const x of b) s += LETTERS[x & 31]; return prefix + '-' + s.match(/.{5}/g).join('-'); }
function tidy(text, prefix = 'XUAN') { // accepts small letters, spaces, missing dashes, and O/0 or I/L/1 mixed up
    let s = String(text || '').slice(0, 200).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (s.startsWith(prefix) && s.length > 25) s = s.slice(prefix.length);
    s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
    return s.length === 25 && [...s].every((c) => LETTERS.includes(c)) ? prefix + '-' + s.match(/.{5}/g).join('-') : '';
}
const hash = (key) => crypto.createHash('sha256').update(key).digest('hex');

function createKeys({ db, product = { prefix: 'XUAN', accounts: 'edgeAccounts', keys: 'edgeKeys' } }) {
    const mine = (uid) => db.collection(product.accounts).doc(uid), look = (key) => db.collection(product.keys).doc(hash(key));
    async function get(user, fresh) { // this person's key; fresh: a new one, and the old one stops working
        const next = make(product.prefix); let old = '';
        const key = await db.runTransaction(async (tx) => {
            const a = (await tx.get(mine(user.uid))).data(); old = (a && a.key) || '';
            if (old && !fresh) return old;
            tx.set(mine(user.uid), { key: next }); tx.set(look(next), { uid: user.uid, email: user.email });
            return next;
        });
        if (old && old !== key) await look(old).delete();
        return key;
    }
    async function find(text) { // whose key is this?
        const key = tidy(text, product.prefix); if (!key) return null;
        const k = (await look(key).get()).data(); if (!k) return null;
        const a = (await mine(k.uid).get()).data();
        return a && a.key === key ? { uid: k.uid, email: k.email, email_verified: true } : null;
    }
    async function drop(uid) { const a = (await mine(uid).get()).data(); if (a && a.key) await look(a.key).delete(); await mine(uid).delete(); }
    return { get, find, drop };
}
module.exports = { createKeys, make, tidy };
