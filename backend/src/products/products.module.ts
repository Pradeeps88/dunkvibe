import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [ProductsController], providers: [AuditService] })
export class ProductsModule {}
