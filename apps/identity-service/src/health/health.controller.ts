import { Controller, Get } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Reports whether the service is ready to take work. The database check
   * matters: the service cannot serve a single request without it.
   */
  @Get()
  async check(): Promise<{
    status: 'ok' | 'degraded';
    service: string;
    database: 'up' | 'down';
    uptimeSeconds: number;
  }> {
    let database: 'up' | 'down' = 'up';

    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }

    return {
      status: database === 'up' ? 'ok' : 'degraded',
      service: 'identity-service',
      database,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}
