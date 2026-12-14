// Maps demo products to photos stored in frontend/public/products: our own DV tee shots ('own'),
// the rest Unsplash (free for commercial use). `prev` lists slugs a product had under an earlier name.
// `video: true` means frontend/public/products/<slug>.mp4 exists and plays when the card is hovered.
export const PRODUCT_PHOTOS: { old: string; prev?: string[]; name: string; photo: string; video?: boolean; color: string; description: string; fabric?: string; fit?: string }[] = [
  { old: 'midnight-drop-oversized-tee', name: 'DV Essential Tee — Black', photo: 'own', video: true, color: '#111111', description: 'Everyday crew-neck tee in jet black with an embroidered DV chest logo. Soft, breathable cotton in a regular fit.', fabric: '100% Cotton', fit: 'Regular' },
  { old: 'sandstorm-oversized-tee', prev: ['original-graphic-oversized-tee'], name: 'DV Essential Tee — Maroon', photo: 'own', color: '#7a1c2e', description: 'Everyday crew-neck tee in deep maroon with an embroidered DV chest logo. Soft, breathable cotton in a regular fit.', fabric: '100% Cotton', fit: 'Regular' },
  { old: 'olive-grid-oversized-tee', prev: ['peace-skeleton-oversized-tee'], name: 'DV Essential Tee — Olive', photo: 'own', video: true, color: '#5f7a3a', description: 'Everyday crew-neck tee in olive green with an embroidered DV chest logo. Soft, breathable cotton in a regular fit.', fabric: '100% Cotton', fit: 'Regular' },
  { old: 'cloud-white-oversized-tee', name: 'DV Essential Tee — Navy', photo: 'own', video: true, color: '#1f3a6e', description: 'Everyday crew-neck tee in navy blue with an embroidered DV chest logo. Soft, breathable cotton in a regular fit.', fabric: '100% Cotton', fit: 'Regular' },
  { old: 'maroon-core-hoodie', name: 'Rust Core Hoodie', photo: '1578768079052-aa76e52ff62e', color: '#9a4b2f', description: '320 GSM fleece-lined hoodie with kangaroo pocket and drawstring hood.' },
  { old: 'stone-grey-hoodie', name: 'Stone Grey Hoodie', photo: '1556821840-3a63f95609a7', color: '#9ca3af', description: 'Brushed interior, double-layered hood, relaxed fit.' },
  { old: 'classic-blue-slim-jeans', name: 'Classic Blue Slim Jeans', photo: '1475178626620-a4d074967452', color: '#8fb3d9', description: 'Light-wash stretch denim in a slim fit, five-pocket styling.', fabric: 'Stretch Denim', fit: 'Slim' },
  { old: 'patchwork-distressed-jeans', name: 'Patchwork Distressed Jeans', photo: '1541099649105-f69ad21f3246', color: '#3b4a63', description: 'Mid-wash denim with ripped knee and embroidered patches. Relaxed through the leg.', fabric: 'Stretch Denim', fit: 'Relaxed' },
  { old: 'rust-bomber-jacket', name: 'Rust Bomber Jacket', photo: '1591047139829-d91aecb6caea', color: '#b8643f', description: 'Lightweight bomber with ribbed collar, cuffs and hem, full zip and sleeve pocket.', fabric: 'Nylon', fit: 'Regular' },
  { old: 'black-leather-biker-jacket', name: 'Black Leather Biker Jacket', photo: '1551028719-00167b16eac5', color: '#111111', description: 'Vegan-leather biker jacket with asymmetric zip, notch lapels and zip pockets.', fabric: 'Vegan Leather', fit: 'Regular' },
];
export const slugOf = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
