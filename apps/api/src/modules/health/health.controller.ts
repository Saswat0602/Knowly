import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CircuitBreakerSnapshot } from '@knowly/ai-core';
import { HealthCheckResponse, UserRole } from '@knowly/shared';
import { WorkspaceAuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { HealthService } from './health.service';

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

  @Get('circuit-breakers')
  @UseGuards(WorkspaceAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Inspect registered LLM/upstream circuit breaker states' })
  @ApiResponse({ status: 200, description: 'Current circuit breaker snapshots' })
  getCircuitBreakers(): { breakers: CircuitBreakerSnapshot[] } {
    return this.healthService.getCircuitBreakers();
  }

  @Post('circuit-breakers/reset')
  @UseGuards(WorkspaceAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reset one or all circuit breakers (Admin/Owner only)' })
  @ApiResponse({ status: 200, description: 'Updated circuit breaker snapshots' })
  resetCircuitBreakers(
    @Body() body?: { name?: string },
  ): { reset: boolean; breakers: CircuitBreakerSnapshot[] } {
    return this.healthService.resetCircuitBreakers(body?.name);
  }
}

