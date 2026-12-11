import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Request } from 'express';
import { DEFAULT_WORKSPACE_ORG_ID, UserRole } from '@knowly/shared';
import { AuthService } from './auth.service';
import { ApiKeyService } from './api-key.service';

export interface WorkspaceContext {
  organizationId: string;
  userId?: string;
  apiKeyId?: string;
  scopes?: string[];
  email?: string;
  role?: string;
  isAuthenticated: boolean;
}

interface AuthenticatedRequest extends Request {
  workspace?: WorkspaceContext;
}

/**
 * Resolves the caller's workspace/organization context from either a Bearer JWT
 * or a scoped Workspace API Key (`kn_live_...`).
 * Falls back to the default demo workspace when unauthenticated unless REQUIRE_AUTH=true.
 */
@Injectable()
export class WorkspaceAuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly apiKeyService: ApiKeyService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();

      if (token.startsWith('kn_live_')) {
        const apiKeyCtx = await this.apiKeyService.validateRawKey(token);
        if (!apiKeyCtx) {
          throw new UnauthorizedException('Invalid, expired, or revoked API key');
        }
        req.workspace = {
          organizationId: apiKeyCtx.organizationId,
          apiKeyId: apiKeyCtx.apiKeyId,
          scopes: apiKeyCtx.scopes,
          role: UserRole.MEMBER,
          isAuthenticated: true,
        };
        return true;
      }

      const payload = this.authService.verifyToken(token);
      req.workspace = {
        organizationId: payload.organizationId,
        userId: payload.sub,
        email: payload.email,
        role: payload.role,
        isAuthenticated: true,
      };
      return true;
    }

    if (process.env.REQUIRE_AUTH === 'true') {
      throw new UnauthorizedException('Authentication required');
    }

    req.workspace = {
      organizationId: DEFAULT_WORKSPACE_ORG_ID,
      role: UserRole.OWNER,
      isAuthenticated: false,
    };
    return true;
  }
}

export const Workspace = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): WorkspaceContext => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return (
      req.workspace ?? {
        organizationId: DEFAULT_WORKSPACE_ORG_ID,
        isAuthenticated: false,
      }
    );
  },
);
