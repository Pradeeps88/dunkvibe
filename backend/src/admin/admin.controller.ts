import { Controller, Get, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { Roles } from '../common/roles';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminController {
  constructor(private prisma: PrismaService) {}

  @Get('stats') async stats() {
    const [revenue, orders, customers, products, lowStock, byStatus] = await Promise.all([
      this.prisma.order.aggregate({ _sum: { total: true }, where: { status: { not: 'CANCELLED' } } }),
      this.prisma.order.count(),
      this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
      this.prisma.product.count({ where: { isActive: true } }),
      this.prisma.variant.count({ where: { stock: { lte: 5 } } }),
      this.prisma.order.groupBy({ by: ['status'], _count: true }),
    ]);
    return {
      revenue: revenue._sum.total ?? 0, orders, customers, products, lowStock,
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    };
  }

  @Get('audit') audit() {
    return this.prisma.auditLog.findMany({
      include: { user: { select: { name: true, role: true } } }, orderBy: { createdAt: 'desc' }, take: 100,
    });
  }
}
