import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  UseGuards,
  UnauthorizedException,
  BadRequestException,
  HttpCode,
  HttpStatus,
  Optional,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { registerSchema, loginSchema } from '@knowly/shared';
import { AuthService } from './auth.service';
import { WorkspaceAuthGuard, Workspace, WorkspaceContext } from './auth.guard';
import { AuditService } from '../audit/audit.service';

class RegisterDto {
  @ApiProperty({ example: 'Saswat Mohanty' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ example: 'saswat@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'securepass123' })
  @IsString()
  @MinLength(6)
  password!: string;

  @ApiPropertyOptional({ example: 'Acme Engineering' })
  @IsOptional()
  @IsString()
  organizationName?: string;
}

class LoginDto {
  @ApiProperty({ example: 'saswat@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'securepass123' })
  @IsString()
  @MinLength(1)
  password!: string;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  @Post('register')
  @ApiOperation({ summary: 'Register a new user and isolated organization workspace' })
  async register(@Body() body: RegisterDto, @Req() req: Request) {
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.errors[0]?.message || 'Invalid registration data');
    }
    const session = await this.authService.register(parsed.data);
    this.auditService?.record({
      organizationId: session.organization.id,
      userId: session.user.id,
      actorType: 'user',
      action: 'auth.register',
      resourceType: 'user',
      resourceId: session.user.id,
      requestId: typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : undefined,
    });
    return session;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with email and password' })
  async login(@Body() body: LoginDto, @Req() req: Request) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.errors[0]?.message || 'Invalid login data');
    }
    const session = await this.authService.login(parsed.data);
    this.auditService?.record({
      organizationId: session.organization.id,
      userId: session.user.id,
      actorType: 'user',
      action: 'auth.login',
      resourceType: 'user',
      resourceId: session.user.id,
      requestId: typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : undefined,
    });
    return session;
  }

  @Get('me')
  @UseGuards(WorkspaceAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user and workspace profile' })
  async me(@Workspace() workspace: WorkspaceContext) {
    if (!workspace.isAuthenticated || !workspace.userId) {
      throw new UnauthorizedException('Valid Bearer token required');
    }
    return this.authService.getProfile(workspace.userId);
  }
}

