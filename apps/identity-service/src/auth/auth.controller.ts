import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { AuthVerifyResponse, TokenResponse } from '@demo/contracts';
import { BearerTokenGuard } from '@demo/platform';

import { AuthService } from './auth.service';
import { LoginRequestDto, RefreshRequestDto } from './dto/auth.dto';

/**
 * Token issuing, rotation and verification.
 *
 * These routes are on the internal network: the browser cannot reach them,
 * and the aggregator is the only caller. The controller turns HTTP into a call
 * and back again, and holds no rules of its own.
 */
@Controller('internal/v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Exchanges email and password for an access token and a refresh token. */
  @Post('token')
  @HttpCode(HttpStatus.OK)
  async issueToken(@Body() body: LoginRequestDto): Promise<TokenResponse> {
    return this.auth.signIn(body.email, body.password);
  }

  /** Exchanges a refresh token for a new pair. The old token is revoked. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() body: RefreshRequestDto): Promise<TokenResponse> {
    return this.auth.refresh(body.refreshToken);
  }

  /** Revokes a refresh token. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() body: RefreshRequestDto): Promise<void> {
    await this.auth.signOut(body.refreshToken);
  }

  /**
   * Verifies the customer's own Bearer token and returns the identity behind
   * it. The token is checked locally with the shared secret.
   */
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(BearerTokenGuard)
  async verify(@Req() request: Request): Promise<AuthVerifyResponse> {
    const header = request.headers.authorization;
    const token = header.slice('bearer '.length).trim();
    return this.auth.verify(token);
  }
}
