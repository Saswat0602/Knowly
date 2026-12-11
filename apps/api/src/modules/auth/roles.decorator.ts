import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@knowly/shared';

export const ROLES_KEY = 'knowly_roles';

/**
 * Restricts route execution to callers holding one of the listed workspace roles.
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

