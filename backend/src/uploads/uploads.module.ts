import { Module } from '@nestjs/common';
import { UploadsController } from './uploads.controller';
import { AuditService } from '../common/audit.service';
@Module({ controllers: [UploadsController], providers: [AuditService] })
export class UploadsModule {}
