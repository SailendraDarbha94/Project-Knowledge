import { Module } from '@nestjs/common';
import { AccountsService } from './accounts.service.js';
import { AuthGuard } from './auth.guard.js';
import { FirebaseTokenVerifier } from './firebase-token-verifier.js';
import { MeController } from './me.controller.js';
import { TokenVerifier } from './token-verifier.js';

/** Sign-in and the account record. Exports the guard for every feature that needs a signed-in person. */
@Module({
  controllers: [MeController],
  providers: [
    AccountsService,
    AuthGuard,
    { provide: TokenVerifier, useClass: FirebaseTokenVerifier },
  ],
  exports: [AccountsService, AuthGuard, TokenVerifier],
})
export class AccountsModule {}
