import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../api/index.js';
import { signToken } from '../server/middleware/auth.js';
import { env } from '../server/config/env.js';
import {
  loginSchema,
  registerSchema,
  changePasswordSchema,
  resetPasswordSchema,
} from '../server/controllers/authController.js';
import { updateSettingsSchema, restoreBackupSchema } from '../server/controllers/settingsController.js';
import { updateSalesMetaSchema, cancelReasonSchema } from '../server/controllers/salesController.js';

async function withServer(fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('Security headers (CSP, X-Frame-Options, Referrer-Policy, X-Content-Type-Options) are present', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-security-policy'), 'CSP header must be set');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  });
});

test('CSRF protection blocks cookie-authenticated POST without X-CSRF-Token', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/companies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'sse_token=dummy.jwt.token; sse_csrf=abcdef123456',
      },
      body: JSON.stringify({ companyName: 'Test Co' }),
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.match(body.message, /CSRF/i);
  });
});

test('CSRF protection blocks mismatched X-CSRF-Token header', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/companies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'sse_token=dummy.jwt.token; sse_csrf=abcdef123456',
        'X-CSRF-Token': 'wrong-token-value',
      },
      body: JSON.stringify({ companyName: 'Test Co' }),
    });
    assert.equal(res.status, 403);
  });
});

test('JWT signing embeds tokenVersion (tv) and rejects tampered/expired tokens', () => {
  const token = signToken({ _id: '507f1f77bcf86cd799439011', role: 'admin', username: 'admin', tokenVersion: 3 });
  const decoded = jwt.verify(token, env.JWT_SECRET);
  assert.equal(decoded.tv, 3);
  assert.equal(decoded.role, 'admin');

  assert.throws(() => jwt.verify(token, 'wrong-secret'), /invalid signature/i);

  const expired = jwt.sign({ sub: '123', tv: 0 }, env.JWT_SECRET, { expiresIn: '-1s' });
  assert.throws(() => jwt.verify(expired, env.JWT_SECRET), /expired/i);
});

test('Password complexity & max length enforced across auth schemas', () => {
  assert.equal(registerSchema.safeParse({
    name: 'Test User',
    username: 'testuser',
    email: 'test@example.com',
    password: 'weakpassword',
  }).success, false);

  assert.equal(registerSchema.safeParse({
    name: 'Test User',
    username: 'testuser',
    email: 'test@example.com',
    password: 'Strong@123Password',
  }).success, true);

  assert.equal(changePasswordSchema.safeParse({
    currentPassword: 'old',
    newPassword: 'short',
  }).success, false);

  assert.equal(resetPasswordSchema.safeParse({
    token: 'short',
    password: 'Strong@123Password',
  }).success, false);

  assert.equal(loginSchema.safeParse({
    identifier: 'admin',
    password: 'x'.repeat(200),
  }).success, false);
});

test('Strict Zod schemas reject invalid settings, restore replace mode, and oversized fields', () => {
  assert.equal(restoreBackupSchema.safeParse({
    collections: { companies: [] },
    mode: 'replace',
  }).success, false);

  assert.equal(restoreBackupSchema.safeParse({
    collections: { companies: [] },
    mode: 'merge',
  }).success, true);

  assert.equal(updateSettingsSchema.safeParse({
    defaultGstRate: 150,
  }).success, false);

  assert.equal(updateSalesMetaSchema.safeParse({
    vehicleNumber: 'G',
  }).success, false);

  assert.equal(cancelReasonSchema.safeParse({
    reason: 'Cancelled due to wrong vehicle entry',
  }).success, true);
});
