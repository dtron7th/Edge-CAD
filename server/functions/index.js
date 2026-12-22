// Edge AI server (Firebase Functions). The Claude API key lives in Secret Manager and never leaves this server.
//   POST /chat    one request to Claude, streamed back (signed-in people only)
//   GET  /usage   the two usage limits
//   POST /report  a person flags an answer
//   POST /delete  a person deletes their account
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { createHandler } = require('./core');

initializeApp();
const KEY = defineSecret('ANTHROPIC_API_KEY');

exports.edgeai = onRequest(
    { region: 'us-central1', secrets: [KEY], timeoutSeconds: 540, memory: '512MiB', concurrency: 20, maxInstances: 5, invoker: 'public' },
    (req, res) => createHandler({
        db: getFirestore(),
        auth: getAuth(),
        fetch: globalThis.fetch,
        apiKey: () => KEY.value().trim(),
        env: require('./limits'),
        log: console
    })(req, res)
);
