// Maps demo products to photos stored in frontend/public/products: our own DV tee shots ('own'),
// the rest Unsplash (free for commercial use). `prev` lists slugs a product had under an earlier name.
// `video: true` means frontend/public/products/<slug>.mp4 exists and plays when the card is hovered.
export const PRODUCT_PHOTOS: { old: string; prev?: string[]; name: string; photo: string; video?: boolean; color: string; description: string }[] = [
  { old: 'midnight-drop-oversized-tee', name: 'DV Essential Tee — Black', photo: 'own', video: true, color: '#111111', description: 'Everyday crew-neck tee in jet black with an embroidered DV chest logo. Soft, breathable cotton in a regular fit.' },
  { old: 'sandstorm-oversized-tee', prev: ['original-graphic-oversized-tee'], name: 'DV Essential Tee — Maroon', photo: 'own', color: '#7a1c2e', description: 'Everyday crew-neck tee in deep maroon with an embroidered DV chest logo. Soft, breathable cotton in a regular fit.' },
  { old: 'olive-grid-oversized-tee', prev: ['peace-skeleton-oversized-tee'], name: 'DV Essential Tee — Olive', photo: 'own', video: true, color: '#5f7a3a', description: 'Everyday crew-neck tee in olive green with an embroidered DV chest logo. Soft, breathable cotton in a regular fit.' },
  { old: 'cloud-white-oversized-tee', name: 'DV Essential Tee — Navy', photo: 'own', video: true, color: '#1f3a6e', description: 'Everyday crew-neck tee in navy blue with an embroidered DV chest logo. Soft, breathable cotton in a regular fit.' },
  { old: 'charcoal-flex-joggers', name: 'Olive Cargo Joggers', photo: '1552902865-b72c031ac5ea', color: '#556b2f', description: 'Utility cargo joggers with 4-way stretch, side pockets and elastic cuffs.' },
  { old: 'navy-street-joggers', name: 'Navy Street Joggers', photo: '1624378439575-d8705ad7ae80', color: '#1e293b', description: 'Tapered fit, soft brushed fabric, all-day comfort.' },
  { old: 'maroon-core-hoodie', name: 'Rust Core Hoodie', photo: '1578768079052-aa76e52ff62e', color: '#9a4b2f', description: '320 GSM fleece-lined hoodie with kangaroo pocket and drawstring hood.' },
  { old: 'stone-grey-hoodie', name: 'Stone Grey Hoodie', photo: '1556821840-3a63f95609a7', color: '#9ca3af', description: 'Brushed interior, double-layered hood, relaxed fit.' },
  { old: 'linen-blend-resort-shirt', name: 'Denim Print Casual Shirt', photo: '1596755094514-f87e34085b2c', color: '#4a6a8a', description: 'Soft chambray-look shirt with an all-over micro print.' },
  { old: 'black-oxford-shirt', name: 'Classic Oxford Shirt', photo: '1602810318383-e386cc2a3ccf', color: '#334155', description: 'Crisp oxford weave in a regular fit. Available in rich solid tones.' },
];
export const slugOf = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
