import test from 'node:test';
import assert from 'node:assert/strict';
import { requireRoles } from '../src/auth.js';

function runRoleCheck(role, allowedRoles) {
  let nextCalled = false;
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const request = role ? { user: { role } } : {};
  requireRoles(...allowedRoles)(request, response, () => { nextCalled = true; });
  return { nextCalled, response };
}

test('role guard permits an explicitly allowed role', () => {
  const result = runRoleCheck('owner_admin', ['owner_admin']);
  assert.equal(result.nextCalled, true);
  assert.equal(result.response.statusCode, 200);
});

test('role guard blocks a staff user from owner-only data', () => {
  const result = runRoleCheck('staff', ['owner_admin']);
  assert.equal(result.nextCalled, false);
  assert.equal(result.response.statusCode, 403);
});

test('role guard blocks unauthenticated requests', () => {
  const result = runRoleCheck(undefined, ['owner_admin', 'staff']);
  assert.equal(result.nextCalled, false);
  assert.equal(result.response.statusCode, 403);
});