import { Module } from '@nestjs/common';
import { RecoveryController } from './recovery.controller';
import { RecoveryService } from './recovery.service';
import { AgentStreamGateway } from './agentstream.gateway';

@Module({
  controllers: [RecoveryController],
  providers: [RecoveryService, AgentStreamGateway],
  exports: [RecoveryService, AgentStreamGateway],
})
export class RecoveryModule {}
