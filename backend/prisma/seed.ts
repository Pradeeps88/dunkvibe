import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PRODUCT_PHOTOS, slugOf } from './images';

const prisma = new PrismaClient();
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

// The store's four sections, in menu order. T-shirt names are the original demo names;
// apply-images.ts renames them to the DV Essential tees.
const catalog: Record<string, [string, number, number, string, string][]> = {
  'T-Shirts': [
    ['Midnight Drop Oversized Tee', 799, 1499, '#111827', '240 GSM heavyweight cotton with a relaxed drop-shoulder fit.'],
    ['Sandstorm Oversized Tee', 799, 1499, '#c2a878', 'Washed sand tone, boxy silhouette, ribbed crew neck.'],
    ['Olive Grid Oversized Tee', 849, 1599, '#556b2f', 'Utility olive with a subtle back grid print.'],
    ['Cloud White Oversized Tee', 749, 1399, '#f3f4f6', 'Clean everyday white, pre-shrunk premium cotton.'],
  ],
  'Jeans': [
    ['Straight Fit Dark Jeans', 1599, 2799, '#1f2a44', 'Dark indigo denim in a classic straight fit, five-pocket styling.'],
    ['Baggy Cargo Jeans', 1799, 3199, '#8aa9c8', 'Light-wash denim in a loose baggy fit with a wide leg and cargo pockets.'],
    ['Baggy Light Blue Jeans', 1799, 3199, '#a3b9d6', 'Light-blue wash denim in a loose baggy fit, wide from hip to hem, with five-pocket styling.'],
    ['Bootcut Blue Jeans', 1699, 2999, '#4a6a94', 'Medium-blue stretch denim, fitted through the thigh with a bootcut flare.'],
  ],
  'Hoodies': [
    ['Maroon Core Hoodie', 1499, 2799, '#7f1d1d', '320 GSM fleece-lined hoodie with kangaroo pocket.'],
    ['Stone Grey Hoodie', 1499, 2799, '#9ca3af', 'Brushed interior, double-layered hood.'],
    ['Cream Zip Hoodie', 1599, 2899, '#e8dfd0', 'Soft cream fleece zip-up hoodie with kangaroo pockets and drawstring hood.'],
  ],
  'Jackets': [
    ['Rust Bomber Jacket', 2299, 3999, '#b8643f', 'Lightweight bomber with ribbed collar, cuffs and hem, full zip and sleeve pocket.'],
    ['Black Leather Hooded Jacket', 3299, 5999, '#151515', 'Hip-length leather jacket with a faux-fur trimmed hood and flap pockets.'],
    ['Black Leather Biker Jacket', 2999, 5499, '#111111', 'Vegan-leather biker jacket with asymmetric zip, notch lapels and zip pockets.'],
  ],
};
// Products taken off the store (illustrated mockups replaced by realistic photos). Hidden, not deleted, so past orders
// keep their products. Runs on every seed: to bring one back, remove it from this list rather than re-enabling it in admin.
const RETIRED = ['classic-blue-slim-jeans', 'patchwork-distressed-jeans', 'baggy-cargo-jeans', 'bootcut-blue-jeans'];
// Whole sections taken off the store, hidden with all their products. Also re-applied on every seed.
const RETIRED_SECTIONS = ['hoodies', 'jackets'];
const ORDER = Object.keys(catalog).map((n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-'));

/** One-time move from the old sections (Oversized T-Shirts, Joggers, Hoodies, Shirts) to the four above.
 *  Joggers and Shirts are hidden, not deleted, so past orders keep their products. */
async function migrateSections() {
  if (await prisma.category.findUnique({ where: { slug: 'jeans' } })) return; // already done
  const tees = await prisma.category.findUnique({ where: { slug: 'oversized-t-shirts' } });
  if (tees && !(await prisma.category.findUnique({ where: { slug: 't-shirts' } })))
    await prisma.category.update({ where: { id: tees.id }, data: { name: 'T-Shirts', slug: 't-shirts' } });
  for (const slug of ['joggers', 'shirts']) {
    const c = await prisma.category.findUnique({ where: { slug } });
    if (!c) continue;
    await prisma.category.update({ where: { id: c.id }, data: { isActive: false } });
    await prisma.product.updateMany({ where: { categoryId: c.id }, data: { isActive: false } });
  }
}

async function main() {
  const hash = (p: string) => bcrypt.hash(p, 10);
  const users = [
    { email: 'admin@dunkvibe.com', name: 'Store Admin', role: 'ADMIN', password: 'Admin@123' },
    { email: 'user@dunkvibe.com', name: 'Demo Customer', role: 'CUSTOMER', password: 'User@123' },
  ];
  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { ...u, password: await hash(u.password) },
    });
  }

  await migrateSections();
  for (const [catName, items] of Object.entries(catalog)) {
    const slug = catName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const sortOrder = ORDER.indexOf(slug) + 1;
    const cat = await prisma.category.upsert({ where: { slug }, update: { sortOrder }, create: { name: catName, slug, sortOrder } });
    for (const [i, [name, price, mrp, color, description]] of items.entries()) {
      const pslug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      // apply-images.ts renames some demo products; look for every slug this one may have had
      // so a renamed product is not created again on the next start.
      const photo = PRODUCT_PHOTOS.find((x) => x.old === pslug);
      const slugs = photo ? [pslug, ...(photo.prev ?? []), slugOf(photo.name)] : [pslug];
      const exists = await prisma.product.findFirst({ where: { slug: { in: slugs } } });
      if (exists) continue;
      await prisma.product.create({
        data: {
          name, slug: pslug, price, mrp, color, description,
          isFeatured: i === 0, categoryId: cat.id,
          variants: { create: SIZES.map((size) => ({ size, stock: 25, sku: `${pslug}-${size}`.toUpperCase() })) },
        },
      });
    }
  }
  await prisma.product.updateMany({ where: { slug: { in: RETIRED }, isActive: true }, data: { isActive: false, isFeatured: false } });
  await prisma.product.updateMany({ where: { category: { slug: { in: RETIRED_SECTIONS } }, isActive: true }, data: { isActive: false, isFeatured: false } });
  await prisma.category.updateMany({ where: { slug: { in: RETIRED_SECTIONS } }, data: { isActive: false } });
  console.log('Seed complete');
}

main().finally(() => prisma.$disconnect());
