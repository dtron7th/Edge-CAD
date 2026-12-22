// Edge AI spending limits, in US dollars of Claude usage. Change a number, then run "Set Up Edge AI.bat" again to send it to the server.
// (The Claude API key is NOT here. It is kept in Google Secret Manager and must never be put in this repo.)
module.exports = {
    // Edge AI is for Edge CAD Pro subscribers ($30 a month). WEEKLY_USD is the most one of them can cost you: $4 a week is about $17 a month.
    // Each person: how much in a 5-hour session, and in a week. These are the two bars in the Usage window.
    HOURLY_USD: 0.75,
    WEEKLY_USD: 4,
    // Everyone together, per day (UTC): an emergency brake. When it is reached, Edge AI pauses for every subscriber until the next day,
    // so raise it as Pro grows (allow about $1 a day for each subscriber).
    DAILY_TOTAL_USD: 50
};
