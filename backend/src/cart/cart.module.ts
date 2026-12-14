import { Module } from '@nestjs/common';
import { CartController } from './cart.controller';
import { RecoveryModule } from '../recovery/recovery.module';

@Module({ imports: [RecoveryModule], controllers: [CartController] })
export class CartModule {}
