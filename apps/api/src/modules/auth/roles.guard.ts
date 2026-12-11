import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@knowly/shared';
import { ROLES_KEY } from './roles.decorator';
import type { WorkspaceContext } from './auth.guard';

/**
 * Enforces workspace role permissions attached via @Roles(...roles).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<{ workspace?: WorkspaceContext }>();
    const role = req.workspace?.role as UserRole | undefined;
    if (!role || !requiredRoles.includes(role)) {
      throw new ForbiddenException(
        `Role "${role ?? 'NONE'}" lacks permission; required: ${requiredRoles.join(', ')}`,
      );
    }

    return true;
  }
}

