import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AddressGuard } from './address.guard.js';
import { Limits } from './limits.js';

/** How often things may be done. Global, so that any feature can count what it lets people do. */
@Global()
@Module({
  providers: [Limits, { provide: APP_GUARD, useClass: AddressGuard }],
  exports: [Limits],
})
export class LimitsModule {}
