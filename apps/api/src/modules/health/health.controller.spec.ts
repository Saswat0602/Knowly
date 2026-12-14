import test from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { globalCircuitBreakerRegistry } from '@knowly/ai-core';
import { UserRole } from '@knowly/shared';
import { ROLES_KEY } from '../auth/roles.decorator';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

test('HealthController reports and resets global circuit breakers', async () => {
  const breaker = globalCircuitBreakerRegistry.getOrCreate('health-spec:model-x', {
    failureThreshold: 1,
    resetTimeoutMs: 60_000,
  });
  await assert.rejects(() =>
    breaker.execute(async () => {
      throw new Error('upstream unavailable');
    }),
  );

  const mockPrisma = { isHealthy: async () => true };
  const controller = new HealthController(new HealthService(mockPrisma as never));

  const snapshotBefore = controller.getCircuitBreakers();
  const target = snapshotBefore.breakers.find((b) => b.name === 'health-spec:model-x');
  assert.ok(target);
  assert.equal(target.state, 'OPEN');

  const resetResult = controller.resetCircuitBreakers({ name: 'health-spec:model-x' });
  assert.equal(resetResult.reset, true);
  const after = resetResult.breakers.find((b) => b.name === 'health-spec:model-x');
  assert.equal(after?.state, 'CLOSED');
});

test('HealthController restricts circuit breaker endpoints to OWNER and ADMIN roles', () => {
  const inspectRoles = Reflect.getMetadata(
    ROLES_KEY,
    HealthController.prototype.getCircuitBreakers,
  ) as UserRole[] | undefined;
  const resetRoles = Reflect.getMetadata(
    ROLES_KEY,
    HealthController.prototype.resetCircuitBreakers,
  ) as UserRole[] | undefined;

  assert.deepEqual(inspectRoles, [UserRole.OWNER, UserRole.ADMIN]);
  assert.deepEqual(resetRoles, [UserRole.OWNER, UserRole.ADMIN]);
});

