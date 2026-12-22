import { NextRequest, NextResponse } from 'next/server';

/**
 * Password gate and rate limiter — protects API routes and /admin.
 *
 * Every request needs APP_PASSWORD through HTTP Basic (any user name).
 * Without APP_PASSWORD set, everything but the health check is refused.
 *
 * Uses in-memory sliding window per IP. Resets on deploy/restart.
 *
 * Limits:
 *   - Expensive routes (validate, autocoder, business-plan, PRD): 10 req/min
 *   - All other API routes: 60 req/min
 */

const EXPENSIVE_ROUTES = [
  '/api/validate/normalize',
  '/api/validate/close-gaps',
  '/api/validate/generate-business-plan',
  '/api/validate/generate-prd',
  '/api/autocoder/start',
  '/api/validate',
];

const WINDOW_MS = 60_000; // 1 minute
const EXPENSIVE_LIMIT = 10;
const GENERAL_LIMIT = 60;

// In-memory store: IP -> { timestamps[] }
const store = new Map<string, number[]>();

function getClientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers.get('x-real-ip')
    || 'unknown';
}

function isRateLimited(ip: string, limit: number): boolean {
  const now = Date.now();
  const timestamps = store.get(ip) || [];

  // Remove entries outside the window
  const valid = timestamps.filter(t => now - t < WINDOW_MS);
  valid.push(now);
  store.set(ip, valid);

  // Cleanup old IPs every 1000 requests
  if (store.size > 1000) {
    store.forEach((vals, key) => {
      if (vals.every(t => now - t > WINDOW_MS)) store.delete(key);
    });
  }

  return valid.length > limit;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

/** Returns the refusal, or null when the request carries the right password. */
async function requirePassword(req: NextRequest): Promise<NextResponse | null> {
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    return NextResponse.json({ error: 'APP_PASSWORD is not set on the server' }, { status: 503 });
  }

  const [scheme, encoded] = (req.headers.get('authorization') || '').split(' ');
  let received = '';
  if (scheme.toLowerCase() === 'basic' && encoded) {
    try {
      const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      const credentials = new TextDecoder().decode(bytes);
      received = credentials.slice(credentials.indexOf(':') + 1);
    } catch {
      // Malformed header: treated as a wrong password
    }
  }

  // Compares digests so the time taken says nothing about the password
  if ((await sha256(received)) === (await sha256(expected))) return null;
  return NextResponse.json(
    { error: 'Password required' },
    { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Curatos", charset="UTF-8"' } }
  );
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Skip health check
  if (pathname === '/api/health') {
    return NextResponse.next();
  }

  const denied = await requirePassword(req);
  if (denied) return denied;

  // Only rate-limit API routes
  if (!pathname.startsWith('/api/')) {
    return NextResponse.next();
  }

  // Exempt GET requests on validate polling endpoint
  if (req.method === 'GET' && pathname.match(/^\/api\/validate\/[^/]+$/)) {
    return NextResponse.next();
  }

  const ip = getClientIp(req);
  const isExpensive = EXPENSIVE_ROUTES.some(route => pathname.startsWith(route));
  const limit = isExpensive ? EXPENSIVE_LIMIT : GENERAL_LIMIT;

  if (isRateLimited(ip, limit)) {
    console.log(`[RateLimit] ${ip} exceeded ${limit} req/min on ${pathname}`);
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': '60' } }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*', '/admin/:path*'],
};
