import { Module } from '@nestjs/common';
import { AccountDeletionService } from './account-deletion.service.js';
import { AccountsService } from './accounts.service.js';
import { AuthGuard, SignInGuard } from './auth.guard.js';
import { BlocksController } from './blocks.controller.js';
import { BlocksService } from './blocks.service.js';
import { FirebaseSignInDirectory } from './firebase-sign-in-directory.js';
import { FirebaseTokenVerifier } from './firebase-token-verifier.js';
import { DeleteMeController, MeController } from './me.controller.js';
import { SignInDirectory } from './sign-in-directory.js';
import { TokenVerifier } from './token-verifier.js';

/** Sign-in and the account record. Exports the guard for every feature that needs a signed-in person. */
@Module({
  controllers: [MeController, DeleteMeController, BlocksController],
  providers: [
    AccountsService,
    AccountDeletionService,
    BlocksService,
    AuthGuard,
    SignInGuard,
    { provide: TokenVerifier, useClass: FirebaseTokenVerifier },
    { provide: SignInDirectory, useClass: FirebaseSignInDirectory },
  ],
  exports: [AccountsService, AuthGuard, TokenVerifier, SignInDirectory],
})
export class AccountsModule {}
