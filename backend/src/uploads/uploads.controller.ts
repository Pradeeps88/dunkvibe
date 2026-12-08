import { BadRequestException, Body, Controller, Get, Patch, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn, IsString } from 'class-validator';
import { memoryStorage } from 'multer';
import { writeFile } from 'fs/promises';
import { createHash } from 'crypto';
import { extname, join } from 'path';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuthUser, CurrentUser, Roles } from '../common/roles';
import { AuditService } from '../common/audit.service';

export const UPLOAD_DIR = process.env.VERCEL ? '/tmp/uploads' : join(process.cwd(), 'uploads');
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
export const SITE_KEYS = ['hero', 'story', 'lookbook'] as const;
const DEFAULTS: Record<string, string> = { hero: '/editorial/hero.jpg', story: '/editorial/story.jpg', lookbook: '/editorial/flatlay.jpg' };

class SiteDto {
  @IsIn(SITE_KEYS as unknown as string[]) key!: string;
  @IsString() value!: string;
}

@Controller()
export class UploadsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Post('manage/uploads')
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => cb(ALLOWED.includes(file.mimetype) ? null : new BadRequestException('Only JPG, PNG, WEBP or AVIF images are allowed'), ALLOWED.includes(file.mimetype)),
  }))
  async upload(@UploadedFile() file: Express.Multer.File, @CurrentUser() me: AuthUser) {
    if (!file) throw new BadRequestException('No file uploaded');
    const url = process.env.CLOUDINARY_URL ? await this.toCloudinary(file) : await this.toDisk(file);
    await this.audit.log(me.id, 'UPLOAD_IMAGE', 'File', url);
    return { url };
  }

  // Local development: save under ./uploads and serve at /uploads/...
  private async toDisk(file: Express.Multer.File) {
    const name = `${Date.now()}-${randomBytes(6).toString('hex')}${extname(file.originalname).toLowerCase() || '.jpg'}`;
    await writeFile(join(UPLOAD_DIR, name), file.buffer);
    return `/uploads/${name}`;
  }

  // Production: Cloudinary (CLOUDINARY_URL=cloudinary://API_KEY:API_SECRET@CLOUD_NAME). Files survive server restarts.
  private async toCloudinary(file: Express.Multer.File) {
    const m = /^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/.exec(process.env.CLOUDINARY_URL ?? '');
    if (!m) throw new BadRequestException('CLOUDINARY_URL is invalid');
    const [, key, secret, cloud] = m;
    const timestamp = Math.floor(Date.now() / 1000), folder = 'dunkvibe';
    const signature = createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${secret}`).digest('hex');
    const body = new FormData();
    body.append('file', `data:${file.mimetype};base64,${file.buffer.toString('base64')}`);
    body.append('api_key', key); body.append('timestamp', String(timestamp)); body.append('folder', folder); body.append('signature', signature);
    const r = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body });
    const d: any = await r.json();
    if (!r.ok) throw new BadRequestException(`Image upload failed: ${d?.error?.message ?? r.status}`);
    return d.secure_url as string;
  }

  @Get('site') async site() {
    const rows = await this.prisma.siteSetting.findMany();
    return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  }

  @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
  @Patch('manage/site')
  async setSite(@Body() dto: SiteDto, @CurrentUser() me: AuthUser) {
    await this.prisma.siteSetting.upsert({ where: { key: dto.key }, update: { value: dto.value }, create: dto });
    await this.audit.log(me.id, `SITE_${dto.key.toUpperCase()}`, 'SiteSetting', dto.key);
    return this.site();
  }
}
