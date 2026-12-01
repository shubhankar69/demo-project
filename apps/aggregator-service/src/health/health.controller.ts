import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  /**
   * Reports whether the aggregator is ready to take work.
   *
   * The aggregator holds no database, so there is nothing of its own to
   * check. The internal services are reported separately, because they are
   * the ones that can be down.
   */
  @Get()
  async check(): Promise<{
    status: 'ok';
    service: string;
    uptimeSeconds: number;
  }> {
    return {
      status: 'ok',
      service: 'aggregator-service',
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}
