// What is sold, one entry for each app. Every app has its own price, Pro key and usage limits; they only share this server and the daily brake.
// The names of Xuan CAD's collections are from before Open Earth Pro: changing them would lose its subscribers.
module.exports = {
    cad: { id: 'cad', name: 'Xuan CAD Pro', app: 'Xuan CAD', ai: 'Xuan AI', price: 'xuan_cad_pro_monthly', cents: 3000, page: '/xuan-cad.html', prefix: 'XUAN',
        plans: 'edgePlans', keys: 'edgeKeys', accounts: 'edgeAccounts', usage: 'edgeUsage', packs: 'edgePacks',
        // more usage. max: a bigger monthly plan, `times` the limits in limits.js. pack: bought once, `usd` of Claude usage that is only used
        // when a limit is reached. What the customer pays (cents) has to stay above what it can cost you (usd, and Stripe's fee).
        // Changing cents later also needs a new lookup key (price), because a price in Stripe never changes.
        max: { name: 'Xuan CAD Pro Max', price: 'xuan_cad_max_monthly', cents: 6000, times: 2 },
        pack: { name: 'Xuan AI usage pack', price: 'xuan_ai_usage_pack', cents: 2000, usd: 15 } },
    earth: { id: 'earth', name: 'Open Earth Pro', app: 'Open Earth', ai: 'The AI', price: 'open_earth_pro_monthly', cents: 3000, page: '/open-earth.html', prefix: 'EARTH',
        plans: 'earthPlans', keys: 'earthKeys', accounts: 'earthAccounts', usage: 'earthUsage' }
};
