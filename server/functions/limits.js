// Edge AI spending limits, in US dollars of Claude usage. Change a number, then run "Set Up Edge AI.bat" again to send it to the server.
// (The Claude API key is NOT here. It is kept in Google Secret Manager and must never be put in this repo.)
module.exports = {
    // Each person: how much in a 5-hour session, and in a week. These are the two bars in the Usage window.
    HOURLY_USD: 0.75,
    WEEKLY_USD: 4,
    // Everyone together, per day (UTC). When it is reached, Edge AI pauses for everybody until the next day.
    DAILY_TOTAL_USD: 10
};
