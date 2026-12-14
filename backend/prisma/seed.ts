import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PRODUCT_PHOTOS, slugOf } from './images';

const prisma = new PrismaClient();
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

const catalog: Record<string, [string, number, number, string, string][]> = {
  'Oversized T-Shirts': [
    ['Midnight Drop Oversized Tee', 799, 1499, '#111827', '240 GSM heavyweight cotton with a relaxed drop-shoulder fit.'],
    ['Sandstorm Oversized Tee', 799, 1499, '#c2a878', 'Washed sand tone, boxy silhouette, ribbed crew neck.'],
    ['Olive Grid Oversized Tee', 849, 1599, '#556b2f', 'Utility olive with a subtle back grid print.'],
    ['Cloud White Oversized Tee', 749, 1399, '#f3f4f6', 'Clean everyday white, pre-shrunk premium cotton.'],
  ],
  'Joggers': [
    ['Charcoal Flex Joggers', 1099, 1999, '#374151', '4-way stretch fabric with zip pockets.'],
    ['Navy Street Joggers', 1099, 1999, '#1e3a8a', 'Tapered fit, elastic cuffs, all-day comfort.'],
  ],
  'Hoodies': [
    ['Maroon Core Hoodie', 1499, 2799, '#7f1d1d', '320 GSM fleece-lined hoodie with kangaroo pocket.'],
    ['Stone Grey Hoodie', 1499, 2799, '#9ca3af', 'Brushed interior, double-layered hood.'],
  ],
  'Shirts': [
    ['Linen Blend Resort Shirt', 1299, 2299, '#d6c7a1', 'Breathable linen blend with Cuban collar.'],
    ['Black Oxford Shirt', 1199, 2199, '#0f172a', 'Crisp oxford weave, regular fit.'],
  ],
};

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

  for (const [catName, items] of Object.entries(catalog)) {
    const slug = catName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const cat = await prisma.category.upsert({ where: { slug }, update: {}, create: { name: catName, slug } });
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
  console.log('Seed complete');
}

main().finally(() => prisma.$disconnect());
