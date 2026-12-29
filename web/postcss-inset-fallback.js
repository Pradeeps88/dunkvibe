// Older iPhones (iOS 14.4 and earlier) ignore the CSS `inset` shorthand. Every
// browser on iOS uses Safari's engine, so a fixed/absolute overlay styled with
// `inset-0` collapses there, e.g. the mobile menu showing open and unclickable.
// This rewrites each `inset: …` into top/right/bottom/left, which all browsers support.
const plugin = () => ({
  postcssPlugin: 'inset-fallback',
  Declaration: {
    inset(decl) {
      const v = decl.value.trim().split(/\s+/);
      const [top, right = top, bottom = top, left = right] = v;
      Object.entries({ top, right, bottom, left }).forEach(([prop, value]) => decl.cloneBefore({ prop, value }));
      decl.remove();
    },
  },
});
plugin.postcss = true;
module.exports = plugin;
