// Xuan AI server (Firebase Functions). The Claude API key lives in Secret Manager and never leaves this server.
//   POST /chat    one request to Claude, streamed back (signed-in people only)
//   GET  /usage   the two usage limits
//   POST /report  a person flags an answer
//   POST /delete  a person deletes their account (this also cancels their subscription)
//   POST /subscribe, /portal, /sync   Xuan CAD Pro, used by sozin-x.com/xuan-cad.html
//   POST /stripe  Stripe tells us a subscription changed
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { createHandler } = require('./core');

initializeApp();
const KEY = defineSecret('ANTHROPIC_API_KEY'), STRIPE = defineSecret('STRIPE_SECRET_KEY'), HOOK = defineSecret('STRIPE_WEBHOOK_SECRET');

exports.xuanai = onRequest(
    { region: 'us-central1', secrets: [KEY, STRIPE, HOOK], timeoutSeconds: 540, memory: '512MiB', concurrency: 20, maxInstances: 5, invoker: 'public' },
    (req, res) => createHandler({
        db: getFirestore(),
        auth: getAuth(),
        fetch: globalThis.fetch,
        apiKey: () => KEY.value().trim(),
        stripeKey: () => STRIPE.value().trim(),
        hookSecret: () => HOOK.value().trim(),
        env: require('./limits'),
        log: console
    })(req, res)
);
