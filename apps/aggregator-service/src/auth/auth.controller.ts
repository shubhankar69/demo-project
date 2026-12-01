import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { TokenResponse } from '@demo/contracts';

import { Aggregate, serviceOk } from '../common/aggregate';
import { EnvelopeInterceptor } from '../common/envelope.interceptor';
import { RateLimit, RateLimitGuard } from '../common/rate-limit.guard';
import { IdentityClient } from '../identity/identity.client';

import { LoginRequestDto, RefreshRequestDto } from './dto/auth.dto';

/**
 * Signing in, refreshing and signing out.
 *
 * The aggregator does not authenticate anyone itself. It forwards the
 * credentials to the identity service and returns what identity produced.
 * These are the only routes that do not need an existing token.
 */
@Controller('api/v1/auth')
@UseInterceptors(EnvelopeInterceptor)
export class AuthController {
  constructor(private readonly identity: IdentityClient) {}

  /** Exchanges email and password for an access token and a refresh token. */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit('auth')
  async login(@Body() body: LoginRequestDto): Promise<Aggregate<TokenResponse>> {
    const tokens = await this.identity.issueToken(body.email, body.password);

    return new Aggregate(tokens, false, { identity: serviceOk() });
  }

  /** Exchanges a refresh token for a new pair. The old token is revoked. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit('auth')
  async refresh(@Body() body: RefreshRequestDto): Promise<Aggregate<TokenResponse>> {
    const tokens = await this.identity.refresh(body.refreshToken);

    return new Aggregate(tokens, false, { identity: serviceOk() });
  }

  /** Revokes a refresh token. The access token stays valid until it expires. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(RateLimitGuard)
  @RateLimit('auth')
  async logout(@Body() body: RefreshRequestDto): Promise<void> {
    await this.identity.logout(body.refreshToken);
  }
}
