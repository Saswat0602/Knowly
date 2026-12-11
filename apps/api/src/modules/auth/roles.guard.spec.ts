import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@knowly/shared';
import { RolesGuard } from './roles.guard';
import { ROLES_KEY } from './roles.decorator';
import { KnowledgeBaseController } from '../knowledge-base/knowledge-base.controller';
import { DocumentController } from '../document/document.controller';
import { ApiKeyController } from './api-key.controller';

function makeContext(role?: string): ExecutionContext {
  return {
    getHandler: () => (() => undefined) as unknown as (...args: unknown[]) => unknown,
    getClass: () => class Dummy {} as unknown as new () => unknown,
    switchToHttp: () => ({
      getRequest: () => ({
        workspace: role !== undefined ? { organizationId: 'org-1', role, isAuthenticated: true } : undefined,
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard & @Roles RBAC', () => {
  it('allows access when no @Roles metadata is present', () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    assert.equal(guard.canActivate(makeContext(UserRole.VIEWER)), true);
  });

  it('rejects VIEWER and missing role with ForbiddenException on OWNER/ADMIN routes', () => {
    const reflector = {
      getAllAndOverride: () => [UserRole.OWNER, UserRole.ADMIN],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    assert.throws(
      () => guard.canActivate(makeContext(UserRole.VIEWER)),
      (err: unknown) => err instanceof ForbiddenException,
    );
    assert.throws(
      () => guard.canActivate(makeContext(UserRole.MEMBER)),
      (err: unknown) => err instanceof ForbiddenException,
    );
    assert.throws(
      () => guard.canActivate(makeContext(undefined)),
      (err: unknown) => err instanceof ForbiddenException,
    );
    assert.equal(guard.canActivate(makeContext(UserRole.ADMIN)), true);
    assert.equal(guard.canActivate(makeContext(UserRole.OWNER)), true);
  });

  it('enforces @Roles metadata on destructive KB, API key, and Document mutations', () => {
    const reflector = new Reflector();

    const kbDeleteRoles = reflector.get<UserRole[]>(
      ROLES_KEY,
      KnowledgeBaseController.prototype.delete,
    );
    assert.deepEqual(kbDeleteRoles, [UserRole.OWNER, UserRole.ADMIN]);

    const keyCreateRoles = reflector.get<UserRole[]>(
      ROLES_KEY,
      ApiKeyController.prototype.create,
    );
    const keyRevokeRoles = reflector.get<UserRole[]>(
      ROLES_KEY,
      ApiKeyController.prototype.revoke,
    );
    assert.deepEqual(keyCreateRoles, [UserRole.OWNER, UserRole.ADMIN]);
    assert.deepEqual(keyRevokeRoles, [UserRole.OWNER, UserRole.ADMIN]);

    const docUploadRoles = reflector.get<UserRole[]>(
      ROLES_KEY,
      DocumentController.prototype.upload,
    );
    const docDeleteRoles = reflector.get<UserRole[]>(
      ROLES_KEY,
      DocumentController.prototype.delete,
    );
    assert.deepEqual(docUploadRoles, [UserRole.OWNER, UserRole.ADMIN, UserRole.MEMBER]);
    assert.deepEqual(docDeleteRoles, [UserRole.OWNER, UserRole.ADMIN, UserRole.MEMBER]);
  });
});

