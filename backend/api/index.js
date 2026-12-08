// Vercel function: all requests are rewritten here (see vercel.json); the compiled Nest app lives in dist/.
module.exports = require('../dist/serverless').default;
