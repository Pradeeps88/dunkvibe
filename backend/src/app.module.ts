import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProductsModule } from './products/products.module';
import { CartModule } from './cart/cart.module';
import { OrdersModule } from './orders/orders.module';
import { AdminModule } from './admin/admin.module';
import { UploadsModule } from './uploads/uploads.module';
import { MastersModule } from './masters/masters.module';
<<<<<<< HEAD
import { RecoveryModule } from './recovery/recovery.module';
=======
import { MeModule } from './me/me.module';
>>>>>>> origin/main

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
<<<<<<< HEAD
    PrismaModule, AuthModule, UsersModule, ProductsModule, CartModule, OrdersModule, AdminModule, UploadsModule, MastersModule, RecoveryModule,
=======
    PrismaModule, AuthModule, UsersModule, ProductsModule, CartModule, OrdersModule, AdminModule, UploadsModule, MastersModule, MeModule,
>>>>>>> origin/main
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
