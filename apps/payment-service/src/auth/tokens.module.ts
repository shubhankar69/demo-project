import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AccessTokenVerifier, BearerTokenGuard } from '@demo/platform';

import { ConfigService } from '../config/config.service';

/**
 * Wires the shared token verification to this service's own configuration.
 *
 * The payment service never issues a token — it only verifies the one the
 * aggregator forwards — so it needs the verifier and the secret, and nothing
 * else.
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
