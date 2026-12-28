// Public address of the shop, used for canonical links, the sitemap and link previews.
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.dunkvibes.com').replace(/\/$/, '');
// Server-side reads of the catalogue (sitemap, product previews). Same API as the browser uses.
export const SERVER_API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4100/api').replace(/\/$/, '');
