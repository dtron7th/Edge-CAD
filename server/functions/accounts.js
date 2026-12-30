// Sozin-X accounts: people log in on sozin-x.com with the Sozin-X Login app, and Xuan CAD Pro belongs to that account.
// The website sends its login token here; the Sozin-X account server says whose it is. This address is public (sozin-x-login-config.js on the website).
const SERVER = 'https://br-damp-credit-bnuwviek-accounts.compute.c-10.us-east-2.aws.neon.tech';
const isSozin = (token) => /^[0-9a-f]{64}$/.test(token); // sign-ins made by Firebase look different

// this person as { uid, name }, or null when the login has ended
async function sozinAccount(fetch, token) {
    const r = await fetch(SERVER + '/account', { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000) });
    if (r.status === 401) return null;
    if (!r.ok) throw new Error('account server ' + r.status);
    const a = (await r.json()).account;
    if (!a || !/^[0-9a-f-]{36}$/.test(a.id)) throw new Error('account server sent no account');
    return { uid: 'sozin-' + a.id, name: String(a.name || ''), email: '', email_verified: true, sozin: true };
}
module.exports = { SERVER, isSozin, sozinAccount };
