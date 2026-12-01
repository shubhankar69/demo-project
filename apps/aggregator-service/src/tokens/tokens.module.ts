import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AccessTokenVerifier, BearerTokenGuard } from '@demo/platform';

import { ConfigService } from '../config/config.service';

/**
 * Wires the shared access-token handling to this service's own configuration.
 *
 * The aggregator verifies the customer's token locally — the signature and
 * the expiry — so it can read the role out of the claims without asking the
 * identity service who the caller is. The behaviour lives in
 * `@demo/platform`; only the secret is this service's.
 */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get('jwtSecret'),
        signOptions: { algorithm: 'HS256' },
      }),
    }),
  ],
  providers: [AccessTokenVerifier, BearerTokenGuard],
  exports: [AccessTokenVerifier, BearerTokenGuard],
})
export class TokensModule {}
