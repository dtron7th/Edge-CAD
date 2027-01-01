// Xuan AI spending limits, in US dollars of Claude usage. Change a number, then run "Set Up Xuan AI.bat" again to send it to the server.
// (The Claude API key is NOT here. It is kept in Google Secret Manager and must never be put in this repo.)
module.exports = {
    // The AI is for Xuan CAD Pro and Open Earth Pro subscribers ($30 a month each, counted separately).
    // WEEKLY_USD is the most one subscription can cost you: $4 a week is about $17 a month.
    // Xuan CAD Pro Max ($60 a month) has twice these limits, so it can cost up to about $35 a month. A usage pack ($20) can cost up to $15.
    // Their prices and sizes are in products.js.
    // Each person: how much in a 5-hour session, and in a week. These are the two bars in the Usage window.
    HOURLY_USD: 0.75,
    WEEKLY_USD: 4,
    // Everyone together, per day (UTC): an emergency brake. When it is reached, Xuan AI pauses for every subscriber until the next day,
    // so raise it as Pro grows (allow about $1 a day for each subscriber).
    DAILY_TOTAL_USD: 50
};
