// @vitest-environment node
import { afterEach, describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';

const call = (path: string, password?: string) =>
  middleware(new NextRequest(`http://localhost${path}`, {
    headers: password === undefined
      ? {}
      : { authorization: `Basic ${Buffer.from(`any:${password}`).toString('base64')}` },
  }));

describe('password gate', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('refuses everything but health when APP_PASSWORD is not set', async () => {
    vi.stubEnv('APP_PASSWORD', '');
    expect((await call('/api/chat', '')).status).toBe(503);
    expect((await call('/api/health')).status).toBe(200);
  });

  it('asks for the password on API routes and /admin', async () => {
    vi.stubEnv('APP_PASSWORD', 'senha: ção');
    for (const path of ['/api/chat', '/api/stream', '/api/validate/abc', '/admin']) {
      expect((await call(path)).status).toBe(401);
      expect((await call(path, 'wrong')).status).toBe(401);
      expect((await call(path, 'senha: ção')).status).toBe(200);
    }
  });
});
