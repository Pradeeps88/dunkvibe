import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const DATA: Record<string, [string, string?][]> = {
  SIZE: [['XS'], ['S'], ['M'], ['L'], ['XL'], ['XXL'], ['3XL']],
  COLOR: [['Black', '#111111'], ['Midnight', '#111827'], ['White', '#f3f4f6'], ['Cream', '#e8dcc4'], ['Stone Grey', '#9ca3af'], ['Olive', '#556b2f'], ['Navy', '#1e293b'], ['Rust', '#9a4b2f'], ['Denim Blue', '#4a6a8a'], ['Slate', '#334155'], ['Maroon', '#7a1c2e'], ['Light Wash', '#8fb3d9']],
  FABRIC: [['100% Cotton'], ['Cotton Blend'], ['French Terry'], ['Fleece'], ['Linen Blend'], ['Oxford Cotton'], ['Poly-Spandex'], ['Stretch Denim'], ['Nylon'], ['Vegan Leather']],
  FIT: [['Oversized'], ['Relaxed'], ['Regular'], ['Slim'], ['Tapered']],
};
(async () => {
  for (const [type, items] of Object.entries(DATA)) {
    for (const [i, [name, value]] of items.entries()) {
      await prisma.masterItem.upsert({ where: { type_name: { type, name } }, update: {}, create: { type, name, value, sortOrder: i + 1 } });
    }
  }
  // Give demo products fabric/fit so the storefront shows them.
  const map: [string, string, string][] = [['t-shirts', '100% Cotton', 'Regular'], ['jeans', 'Stretch Denim', 'Slim'], ['hoodies', 'Fleece', 'Relaxed'], ['jackets', 'Nylon', 'Regular']];
  for (const [slug, fabric, fit] of map) await prisma.product.updateMany({ where: { category: { slug }, fabric: null }, data: { fabric, fit } });
  const cats = await prisma.category.findMany({ orderBy: { name: 'asc' } });
  for (const [i, c] of cats.entries()) if (c.sortOrder === 0) await prisma.category.update({ where: { id: c.id }, data: { sortOrder: i + 1 } });
  console.log('Masters seeded');
  await prisma.$disconnect();
})();
