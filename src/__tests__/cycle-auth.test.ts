import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const session = { id: 's1', cycleInterval: 5000, pipelineState: { niche: 'n', hypotheses: [], solutions: [], requirements: [], agentRationale: [] } };

vi.mock('@/lib/db/client', () => ({
  getPrisma: () => ({
    $queryRaw: async () => [{ pg_try_advisory_lock: true }],
    continuousSession: { findUnique: async () => session, update: async () => session },
    sessionEvent: { create: async () => ({}) }
  })
}));

import { POST } from '@/app/api/research/cycle/route';
import { middleware } from '@/middleware';

describe('research cycle behind the password gate', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('passes its credentials on to the orchestrator', async () => {
    vi.stubEnv('APP_PASSWORD', 'test-password');
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    // The internal call goes through the real middleware
    vi.stubGlobal('fetch', async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
      const res = await middleware(new NextRequest(url, init));
      return res.status === 200 ? Response.json({ thought: 't', action: 'WAIT', parameters: {} }) : res;
    });

    const res = await POST(new NextRequest('http://localhost/api/research/cycle', {
      method: 'POST',
      headers: { authorization: `Basic ${btoa('x:test-password')}` },
      body: JSON.stringify({ sessionId: 's1' })
    }));

    expect(res.status).toBe(200);
  });
});
