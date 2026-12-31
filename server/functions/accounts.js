// Sozin-X accounts: people log in on sozin-x.com with the Sozin-X Login app, and Xuan CAD Pro belongs to that account.
// The website sends its login token here; the collaboration server says whose it is. It shares its accounts and logins with the
// Sozin-X account server, whose live copy leaves out the account's id. This address is public (www/js/collab-config.js).
const SERVER = 'https://br-damp-credit-bnuwviek-xuancollab.compute.c-10.us-east-2.aws.neon.tech';
const isSozin = (token) => /^[0-9a-f]{64}$/.test(token); // sign-ins made by Firebase look different

// this person as { uid, name }, or null when the login has ended
async function sozinAccount(fetch, token) {
    const r = await fetch(SERVER + '/me', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000) });
    if (r.status === 401) return null;
    if (!r.ok) throw new Error('collaboration server ' + r.status);
    const a = (await r.json()).account;
    if (!a || !/^[0-9a-f-]{36}$/.test(a.id)) throw new Error('collaboration server sent no account');
    return { uid: 'sozin-' + a.id, name: String(a.name || ''), email: '', email_verified: true, sozin: true };
}
module.exports = { SERVER, isSozin, sozinAccount };
