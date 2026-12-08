// Maps demo products to real photos (Unsplash License, free for commercial use), stored in frontend/public/products.
export const PRODUCT_PHOTOS: { old: string; name: string; photo: string; color: string; description: string }[] = [
  { old: 'midnight-drop-oversized-tee', name: 'Midnight Drop Oversized Tee', photo: '1583743814966-8936f5b7be1a', color: '#111827', description: '240 GSM heavyweight cotton with a relaxed drop-shoulder fit and minimal chest print.' },
  { old: 'sandstorm-oversized-tee', name: 'Original Graphic Oversized Tee', photo: '1576566588028-4147f3842f27', color: '#e8dcc4', description: 'Washed cream tone with a bold front graphic. Boxy silhouette, ribbed crew neck.' },
  { old: 'olive-grid-oversized-tee', name: 'Peace Skeleton Oversized Tee', photo: '1503341504253-dff4815485f1', color: '#111111', description: 'Black oversized tee with a statement skeleton-hand print. Street-ready.' },
  { old: 'cloud-white-oversized-tee', name: 'Cloud White Oversized Tee', photo: '1521572163474-6864f9cf17ab', color: '#f3f4f6', description: 'Clean everyday white, pre-shrunk premium cotton.' },
  { old: 'charcoal-flex-joggers', name: 'Olive Cargo Joggers', photo: '1552902865-b72c031ac5ea', color: '#556b2f', description: 'Utility cargo joggers with 4-way stretch, side pockets and elastic cuffs.' },
  { old: 'navy-street-joggers', name: 'Navy Street Joggers', photo: '1624378439575-d8705ad7ae80', color: '#1e293b', description: 'Tapered fit, soft brushed fabric, all-day comfort.' },
  { old: 'maroon-core-hoodie', name: 'Rust Core Hoodie', photo: '1578768079052-aa76e52ff62e', color: '#9a4b2f', description: '320 GSM fleece-lined hoodie with kangaroo pocket and drawstring hood.' },
  { old: 'stone-grey-hoodie', name: 'Stone Grey Hoodie', photo: '1556821840-3a63f95609a7', color: '#9ca3af', description: 'Brushed interior, double-layered hood, relaxed fit.' },
  { old: 'linen-blend-resort-shirt', name: 'Denim Print Casual Shirt', photo: '1596755094514-f87e34085b2c', color: '#4a6a8a', description: 'Soft chambray-look shirt with an all-over micro print.' },
  { old: 'black-oxford-shirt', name: 'Classic Oxford Shirt', photo: '1602810318383-e386cc2a3ccf', color: '#334155', description: 'Crisp oxford weave in a regular fit. Available in rich solid tones.' },
];
export const slugOf = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
