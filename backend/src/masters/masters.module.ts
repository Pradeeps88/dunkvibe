import { Module } from '@nestjs/common';
import { MastersController } from './masters.controller';
import { AuditService } from '../common/audit.service';
@Module({ controllers: [MastersController], providers: [AuditService] })
export class MastersModule {}
