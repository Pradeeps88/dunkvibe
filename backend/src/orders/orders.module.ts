import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { AuditService } from '../common/audit.service';
import { RazorpayService } from './razorpay.service';
import { RecoveryModule } from '../recovery/recovery.module';
@Module({ imports: [RecoveryModule], controllers: [OrdersController], providers: [AuditService, RazorpayService] })
export class OrdersModule {}
