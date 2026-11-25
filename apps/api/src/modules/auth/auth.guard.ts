import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Request } from 'express';
import { DEFAULT_WORKSPACE_ORG_ID } from '@knowly/shared';
import { AuthService } from './auth.service';

export interface WorkspaceContext {
  organizationId: string;
  userId?: string;
  email?: string;
  role?: string;
  isAuthenticated: boolean;
}

interface AuthenticatedRequest extends Request {
  workspace?: WorkspaceContext;
}

/**
 * Resolves the caller's workspace/organization context from Bearer JWT.
 * Falls back to the default demo workspace when unauthenticated unless REQUIRE_AUTH=true.
 */
@Injectable()
export class WorkspaceAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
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

