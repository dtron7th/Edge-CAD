// What is sold, one entry for each app. Every app has its own price, Pro key and usage limits; they only share this server and the daily brake.
// The names of Xuan CAD's collections are from before Open Earth Pro: changing them would lose its subscribers.
module.exports = {
    cad: { id: 'cad', name: 'Xuan CAD Pro', app: 'Xuan CAD', ai: 'Xuan AI', price: 'xuan_cad_pro_monthly', cents: 3000, page: '/xuan-cad.html', prefix: 'XUAN',
        plans: 'edgePlans', keys: 'edgeKeys', accounts: 'edgeAccounts', usage: 'edgeUsage' },
    earth: { id: 'earth', name: 'Open Earth Pro', app: 'Open Earth', ai: 'The AI', price: 'open_earth_pro_monthly', cents: 3000, page: '/open-earth.html', prefix: 'EARTH',
        plans: 'earthPlans', keys: 'earthKeys', accounts: 'earthAccounts', usage: 'earthUsage' }
};
