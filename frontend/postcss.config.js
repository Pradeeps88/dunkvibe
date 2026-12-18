// See postcss-inset-fallback.js and postcss-aspect-fallback.js: keep overlays, the mobile menu and image boxes working on older iPhones.
module.exports = { plugins: { tailwindcss: {}, autoprefixer: {}, './postcss-inset-fallback.js': {}, './postcss-aspect-fallback.js': {} } };
