import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';

import { UserProfile } from '@demo/contracts';
import { BearerTokenGuard } from '@demo/platform';

import { UsersService } from './users.service';

/**
 * Customer profiles. These routes are on the internal network: the browser
 * cannot reach them, and the aggregator is the only caller.
 */
@Controller('internal/v1/users')
@UseGuards(BearerTokenGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get(':id')
  async findById(@Param('id', new ParseUUIDPipe()) id: string): Promise<UserProfile> {
    return this.users.findById(id);
  }
}
