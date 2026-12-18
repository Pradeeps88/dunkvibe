// iOS 14 and earlier (and other pre-2021 browsers) ignore `aspect-ratio`, so image boxes sized only by it
// (absolute-positioned photos inside) collapse to nothing. Where it is unsupported, the classic padding-top
// spacer gives the box the same shape. Newer browsers skip the @supports block entirely.
const plugin = () => ({
  postcssPlugin: 'aspect-fallback',
  Declaration: {
    'aspect-ratio'(decl, { AtRule, Rule }) {
      const rule = decl.parent;
      if (!rule || rule.type !== 'rule' || rule.__aspectDone) return;
      const m = /^\s*([\d.]+)\s*(?:\/\s*([\d.]+))?\s*$/.exec(decl.value);
      if (!m) return;
      const w = +m[1], h = m[2] ? +m[2] : 1;
      if (!w || !h) return;
      rule.__aspectDone = true;
      const sels = rule.selectors;
      const at = new AtRule({ name: 'supports', params: 'not (aspect-ratio: 1 / 1)' });
      at.append(new Rule({ selector: sels.map((s) => `${s}::before`).join(','), nodes: [] }).append({ prop: 'content', value: "''" }, { prop: 'float', value: 'left' }, { prop: 'padding-top', value: `${+((h / w) * 100).toFixed(4)}%` }));
      at.append(new Rule({ selector: sels.map((s) => `${s}::after`).join(','), nodes: [] }).append({ prop: 'content', value: "''" }, { prop: 'display', value: 'block' }, { prop: 'clear', value: 'both' }));
      rule.after(at);
    },
  },
});
plugin.postcss = true;
module.exports = plugin;
