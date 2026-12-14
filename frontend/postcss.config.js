// See postcss-inset-fallback.js: keeps overlays and the mobile menu working on older iPhones.
module.exports = { plugins: { tailwindcss: {}, autoprefixer: {}, './postcss-inset-fallback.js': {} } };
