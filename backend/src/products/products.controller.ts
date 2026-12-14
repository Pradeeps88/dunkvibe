import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { scoreProduct } from './search';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuthUser, CurrentUser, Roles } from '../common/roles';
import { AuditService } from '../common/audit.service';
import { CreateProductDto, StockDto, UpdateProductDto } from './dto';

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const include = { category: true, variants: { orderBy: { id: 'asc' as const } } };

@Controller()
export class ProductsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  // ---------- public ----------
  @Get('categories') categories() {
    return this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { products: { where: { isActive: true } } } },
        products: { where: { isActive: true, imageUrl: { not: null } }, select: { imageUrl: true }, orderBy: { isFeatured: 'desc' }, take: 1 },
      },
    });
  }

  @Get('products')
  async list(
    @Query('category') category?: string, @Query('q') q?: string, @Query('featured') featured?: string,
    @Query('sort') sort?: string, @Query('page') page = '1', @Query('limit') limit = '24',
  ) {
    const take = Math.min(Number(limit) || 24, 100);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const where: any = { isActive: true, category: { isActive: true } };
    if (category) where.category = { slug: category, isActive: true };
    if (featured === 'true') where.isFeatured = true;
    const orderBy = sort === 'price_asc' ? { price: 'asc' as const } : sort === 'price_desc' ? { price: 'desc' as const } : { createdAt: 'desc' as const };

    // Text search: score every candidate in memory (synonyms, plurals, typos, all fields),
    // best matches first unless the shopper picked a price sort.
    const query = q?.trim().slice(0, 100);
    if (query) {
      const all = await this.prisma.product.findMany({ where, include, orderBy });
      const ranked = all.map((p) => ({ p, s: scoreProduct(p, query) })).filter((x) => x.s > 0);
      if (!sort) ranked.sort((a, b) => b.s - a.s);
      const items = ranked.slice(skip, skip + take).map((x) => x.p);
      return { items, total: ranked.length, page: Number(page), pages: Math.ceil(ranked.length / take) };
    }

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({ where, include, orderBy, skip, take }),
      this.prisma.product.count({ where }),
    ]);
    return { items, total, page: Number(page), pages: Math.ceil(total / take) };
  }

  @Get('products/:slug') async one(@Param('slug') slug: string) {
    const p = await this.prisma.product.findUnique({ where: { slug }, include });
    if (!p || !p.isActive) throw new NotFoundException('Product not found');
    return p;
  }

  // ---------- admin: inventory ----------
  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Get('manage/products') all() {
    return this.prisma.product.findMany({ include, orderBy: { createdAt: 'desc' } });
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Patch('manage/variants/:id/stock')
  async stock(@Param('id') id: string, @Body() dto: StockDto, @CurrentUser() me: AuthUser) {
    const v = await this.prisma.variant.update({ where: { id }, data: { stock: dto.stock } });
    await this.audit.log(me.id, `SET_STOCK_${dto.stock}`, 'Variant', id);
    return v;
  }

  // ---------- admin: catalog ----------
  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Post('manage/products')
  async create(@Body() dto: CreateProductDto, @CurrentUser() me: AuthUser) {
    const slug = `${slugify(dto.name)}-${Date.now().toString(36)}`;
    const { variants, ...data } = dto;
    const p = await this.prisma.product.create({
      data: { ...data, slug, variants: { create: variants.map((v) => ({ ...v, sku: `${slug}-${v.size}`.toUpperCase() })) } },
      include,
    });
    await this.audit.log(me.id, 'CREATE_PRODUCT', 'Product', p.id);
    return p;
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Patch('manage/products/:id')
  async update(@Param('id') id: string, @Body() dto: UpdateProductDto, @CurrentUser() me: AuthUser) {
    const p = await this.prisma.product.update({ where: { id }, data: dto, include });
    await this.audit.log(me.id, 'UPDATE_PRODUCT', 'Product', id);
    return p;
  }

  // Soft delete keeps order history intact.
  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Delete('manage/products/:id')
  async remove(@Param('id') id: string, @CurrentUser() me: AuthUser) {
    await this.prisma.product.update({ where: { id }, data: { isActive: false } });
    await this.audit.log(me.id, 'ARCHIVE_PRODUCT', 'Product', id);
    return { ok: true };
  }
}
