import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import {
  ACCESS_TOKEN_TTL_SECONDS,
  AccessTokenIssuer,
  AccessTokenVerifier,
  BearerTokenGuard,
} from '@demo/platform';

import { ConfigService } from '../config/config.service';

/**
 * Wires the shared access-token handling to this service's own configuration.
 *
 * The behaviour lives in `@demo/platform`; only the secret and the lifetime
 * are this service's.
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
  providers: [
    {
      provide: ACCESS_TOKEN_TTL_SECONDS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => config.get('jwtTtlSeconds'),
    },
    AccessTokenIssuer,
    AccessTokenVerifier,
    BearerTokenGuard,
  ],
  exports: [AccessTokenIssuer, AccessTokenVerifier, BearerTokenGuard],
})
export class TokensModule {}
