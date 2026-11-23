import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { HealthService } from './health.service';
import { HealthCheckResponse } from '@knowly/shared';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Check API and system dependency health' })
  @ApiResponse({ status: 200, description: 'Health check status' })
  async getHealth(): Promise<HealthCheckResponse> {
    return this.healthService.check();
  }
}

