import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MinLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuthUser, CurrentUser, Roles } from '../common/roles';
import { AuditService } from '../common/audit.service';

export const MASTER_TYPES = ['SIZE', 'COLOR', 'FABRIC', 'FIT'] as const;
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

class CreateMasterDto {
  @IsIn(MASTER_TYPES as unknown as string[]) type!: string;
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsString() value?: string;
  @IsOptional() @IsInt() sortOrder?: number;
}
class UpdateMasterDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsString() value?: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
class CategoryDto {
  @IsString() @MinLength(2) name!: string;
  @IsOptional() @IsInt() sortOrder?: number;
}
class UpdateCategoryDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
const HEX = /^#[0-9a-fA-F]{6}$/;

@Controller()
export class MastersController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  // Public: active items for storefront & forms
  @Get('masters') list(@Query('type') type?: string) {
    return this.prisma.masterItem.findMany({
      where: { isActive: true, ...(type ? { type: type.toUpperCase() } : {}) },
      orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  // ---------- admin: generic masters ----------
  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Get('manage/masters') all(@Query('type') type?: string) {
    return this.prisma.masterItem.findMany({
      where: type ? { type: type.toUpperCase() } : {}, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Post('manage/masters') async create(@Body() dto: CreateMasterDto, @CurrentUser() me: AuthUser) {
    if (dto.type === 'COLOR' && (!dto.value || !HEX.test(dto.value))) throw new BadRequestException('Colour needs a hex code like #1f2937');
    const exists = await this.prisma.masterItem.findUnique({ where: { type_name: { type: dto.type, name: dto.name.trim() } } });
    if (exists) throw new BadRequestException(`"${dto.name}" already exists`);
    const max = await this.prisma.masterItem.aggregate({ where: { type: dto.type }, _max: { sortOrder: true } });
    const item = await this.prisma.masterItem.create({ data: { ...dto, name: dto.name.trim(), sortOrder: dto.sortOrder ?? (max._max.sortOrder ?? 0) + 1 } });
    await this.audit.log(me.id, `CREATE_${dto.type}`, 'MasterItem', item.id);
    return item;
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Patch('manage/masters/:id') async update(@Param('id') id: string, @Body() dto: UpdateMasterDto, @CurrentUser() me: AuthUser) {
    const cur = await this.prisma.masterItem.findUniqueOrThrow({ where: { id } });
    if (cur.type === 'COLOR' && dto.value !== undefined && !HEX.test(dto.value)) throw new BadRequestException('Invalid hex colour');
    if (cur.type === 'SIZE' && dto.name && dto.name !== cur.name && (await this.prisma.variant.count({ where: { size: cur.name } })))
      throw new BadRequestException('This size is used by products — deactivate it instead of renaming');
    const item = await this.prisma.masterItem.update({ where: { id }, data: { ...dto, ...(dto.name ? { name: dto.name.trim() } : {}) } });
    await this.audit.log(me.id, `UPDATE_${cur.type}`, 'MasterItem', id);
    return item;
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Delete('manage/masters/:id') async remove(@Param('id') id: string, @CurrentUser() me: AuthUser) {
    const cur = await this.prisma.masterItem.findUniqueOrThrow({ where: { id } });
    const used = cur.type === 'SIZE' ? await this.prisma.variant.count({ where: { size: cur.name } })
      : cur.type === 'FABRIC' ? await this.prisma.product.count({ where: { fabric: cur.name } })
      : cur.type === 'FIT' ? await this.prisma.product.count({ where: { fit: cur.name } })
      : cur.type === 'COLOR' ? await this.prisma.product.count({ where: { color: cur.value ?? '' } }) : 0;
    if (used) throw new BadRequestException(`In use by ${used} product(s) — deactivate it instead`);
    await this.prisma.masterItem.delete({ where: { id } });
    await this.audit.log(me.id, `DELETE_${cur.type}`, 'MasterItem', id);
    return { ok: true };
  }

  // ---------- admin: categories ----------
  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Get('manage/categories') categories() {
    return this.prisma.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { products: true } } } });
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Post('manage/categories') async createCategory(@Body() dto: CategoryDto, @CurrentUser() me: AuthUser) {
    const slug = slugify(dto.name);
    if (await this.prisma.category.findFirst({ where: { OR: [{ slug }, { name: dto.name.trim() }] } })) throw new BadRequestException('Category already exists');
    const max = await this.prisma.category.aggregate({ _max: { sortOrder: true } });
    const c = await this.prisma.category.create({ data: { name: dto.name.trim(), slug, sortOrder: dto.sortOrder ?? (max._max.sortOrder ?? 0) + 1 } });
    await this.audit.log(me.id, 'CREATE_CATEGORY', 'Category', c.id);
    return c;
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Patch('manage/categories/:id') async updateCategory(@Param('id') id: string, @Body() dto: UpdateCategoryDto, @CurrentUser() me: AuthUser) {
    const c = await this.prisma.category.update({ where: { id }, data: { ...dto, ...(dto.name ? { name: dto.name.trim(), slug: slugify(dto.name) } : {}) } });
    await this.audit.log(me.id, 'UPDATE_CATEGORY', 'Category', id);
    return c;
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Delete('manage/categories/:id') async deleteCategory(@Param('id') id: string, @CurrentUser() me: AuthUser) {
    const n = await this.prisma.product.count({ where: { categoryId: id } });
    if (n) throw new BadRequestException(`Category has ${n} product(s) — move or archive them, or deactivate the category`);
    await this.prisma.category.delete({ where: { id } });
    await this.audit.log(me.id, 'DELETE_CATEGORY', 'Category', id);
    return { ok: true };
  }
}
