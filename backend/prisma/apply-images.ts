import { PrismaClient } from '@prisma/client';
import { PRODUCT_PHOTOS, slugOf } from './images';
const prisma = new PrismaClient();
(async () => {
  for (const p of PRODUCT_PHOTOS) {
    const slug = slugOf(p.name);
    const found = await prisma.product.findFirst({ where: { slug: { in: [p.old, ...(p.prev ?? []), slug] } } });
    if (!found) continue;
    await prisma.product.update({ where: { id: found.id }, data: { name: p.name, slug, color: p.color, description: p.description, imageUrl: `/products/${slug}.jpg`, ...(p.fabric && { fabric: p.fabric }), ...(p.fit && { fit: p.fit }) } });
    console.log('updated', slug);
  }
  await prisma.$disconnect();
})();
