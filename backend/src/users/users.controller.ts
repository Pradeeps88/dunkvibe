import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { AuthUser, CurrentUser, Roles } from '../common/roles';
import { AuditService } from '../common/audit.service';

class CreateUserDto {
  @IsString() @MinLength(2) name!: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(8) password!: string;
  @IsIn(['CUSTOMER', 'ADMIN']) role!: string;
}
class UpdateUserDto {
  @IsOptional() @IsIn(['CUSTOMER', 'ADMIN']) role?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

const select = { id: true, name: true, email: true, role: true, isActive: true, createdAt: true };

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class UsersController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get() list(@Query('role') role?: string) {
    return this.prisma.user.findMany({ where: role ? { role } : {}, select, orderBy: { createdAt: 'desc' } });
  }

  @Post() async create(@Body() dto: CreateUserDto, @CurrentUser() me: AuthUser) {
    const user = await this.prisma.user.create({
      data: { ...dto, email: dto.email.toLowerCase(), password: await bcrypt.hash(dto.password, 12) }, select,
    });
    await this.audit.log(me.id, `CREATE_${dto.role}`, 'User', user.id);
    return user;
  }

  @Patch(':id') async update(@Param('id') id: string, @Body() dto: UpdateUserDto, @CurrentUser() me: AuthUser) {
    const user = await this.prisma.user.update({ where: { id }, data: dto, select });
    await this.audit.log(me.id, 'UPDATE_USER', 'User', id);
    return user;
  }
}
