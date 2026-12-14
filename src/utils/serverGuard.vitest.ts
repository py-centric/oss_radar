import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  adminGuard,
  adminAuthKind,
  adminBearerToken,
  clientIp,
  isLoopbackIp,
  isMutatingAdminPath,
  rateLimitCheck,
  type AdminAuditEntry,
  adminAuditLog,
} from '../../server.ts';

interface MockReq {
  method: string;
  path: string;
  header: (name: string) => string | undefined;
  socket: { remoteAddress: string | undefined };
  [key: string]: unknown;
}

function mockReq(overrides: Partial<MockReq> = {}): MockReq {
  return {
    method: 'POST',
    path: '/api/webhooks/dispatch',
    header: (name: string) => overrides.header?.(name) ?? undefined,
    socket: { remoteAddress: undefined },
    ...overrides,
  } as MockReq;
}

interface MockRes {
  status: (code: number) => MockRes;
  json: (body: unknown) => MockRes;
  sent: { status?: number; json?: unknown };
}

function mockRes(): MockRes {
  const sent: { status?: number; json?: unknown } = {};
  return {
    status(code: number) {
      sent.status = code;
      return this as MockRes;
    },
    json(body: unknown) {
      sent.json = body;
      return this as MockRes;
    },
    get sent() {
      return sent;
    },
  } as unknown as MockRes;
}

beforeEach(() => {
  adminAuditLog.splice(0, adminAuditLog.length);
  // Isolate the fixed-window rate limiter per test by using distinct IPs.
  vi.spyOn(Date, 'now');
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.OSS_RADAR_ADMIN_TOKEN;
  delete process.env.API_BEARER_TOKEN;
});

describe('serverGuard helpers', () => {
  it('isLoopbackIp accepts loopback and rejects public addresses', () => {
    expect(isLoopbackIp('127.0.0.1')).toBe(true);
    expect(isLoopbackIp('127.0.0.5')).toBe(true);
    expect(isLoopbackIp('::1')).toBe(true);
    expect(isLoopbackIp('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackIp('localhost')).toBe(true);
    expect(isLoopbackIp('10.0.0.1')).toBe(false);
    expect(isLoopbackIp('192.168.1.1')).toBe(false);
    expect(isLoopbackIp(null)).toBe(false);
    expect(isLoopbackIp('')).toBe(false);
  });

  it('clientIp prefers x-forwarded-for then socket remoteAddress', () => {
    expect(clientIp(mockReq({ header: () => '  203.0.113.7, 10.0.0.1' }) as any)).toBe(
      '203.0.113.7',
    );
    expect(
      clientIp(
        mockReq({ header: () => undefined, socket: { remoteAddress: '127.0.0.1' } }) as any,
      ),
    ).toBe('127.0.0.1');
    expect(clientIp(mockReq({}) as any)).toBe(null);
  });

  it('isMutatingAdminPath matches dispatch, policy-audit, and verify', () => {
    expect(isMutatingAdminPath('/api/webhooks/dispatch')).toBe(true);
    expect(isMutatingAdminPath('/api/webhooks/dispatch/')).toBe(true);
    expect(isMutatingAdminPath('/api/policy-audit')).toBe(true);
    expect(isMutatingAdminPath('/api/github/verify')).toBe(true);
    expect(isMutatingAdminPath('/api/github/search')).toBe(false);
    expect(isMutatingAdminPath('/api/security/advisories')).toBe(false);
    expect(isMutatingAdminPath('/metrics')).toBe(false);
  });

  it('adminBearerToken reads OSS_RADAR_ADMIN_TOKEN then API_BEARER_TOKEN', () => {
    expect(adminBearerToken()).toBe(null);
    process.env.OSS_RADAR_ADMIN_TOKEN = 'tok-1';
    expect(adminBearerToken()).toBe('tok-1');
    delete process.env.OSS_RADAR_ADMIN_TOKEN;
    process.env.API_BEARER_TOKEN = 'tok-2';
    expect(adminBearerToken()).toBe('tok-2');
  });
});

describe('rateLimitCheck fixed window', () => {
  it('allows requests under the limit and blocks beyond it', () => {
    const ip = '127.0.0.10';
    let result = rateLimitCheck(ip);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(59);
    for (let i = 0; i < 59; i += 1) {
      rateLimitCheck(ip);
    }
    result = rateLimitCheck(ip);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });
});

describe('adminAuthKind', () => {
  it('returns bearer when Authorization header matches the admin token', () => {
    process.env.OSS_RADAR_ADMIN_TOKEN = 'secret';
    const req = mockReq({ header: () => 'Bearer secret' });
    expect(adminAuthKind(req as never)).toBe('bearer');
  });

  it('returns loopback for a loopback client when no bearer token matches', () => {
    process.env.OSS_RADAR_ADMIN_TOKEN = 'secret';
    const req = mockReq({
      header: (name) => (name === 'authorization' ? 'Bearer wrong' : undefined),
      socket: { remoteAddress: '127.0.0.1' },
    });
    expect(adminAuthKind(req as never)).toBe('loopback');
  });

  it('returns none when neither bearer nor loopback applies', () => {
    process.env.OSS_RADAR_ADMIN_TOKEN = 'secret';
    const req = mockReq({ header: () => 'Bearer wrong', socket: { remoteAddress: '203.0.113.7' } });
    expect(adminAuthKind(req as never)).toBe('none');
  });
});

describe('adminGuard middleware', () => {
  it('passes GET requests through without auth', async () => {
    const req = mockReq({ method: 'GET', path: '/api/policy-audit' });
    const res = mockRes();
    const next = vi.fn();
    await adminGuard(req as never, res as never, next);
    expect(next).toHaveBeenCalled();
    expect(res.sent.status).toBeUndefined();
  });

  it('allows mutating admin POST when no admin token is configured', async () => {
    // No OSS_RADAR_ADMIN_TOKEN set => every client allowed.
    const req = mockReq({ method: 'POST', path: '/api/webhooks/dispatch' });
    const res = mockRes();
    const next = vi.fn();
    await adminGuard(req as never, res as never, next);
    expect(next).toHaveBeenCalled();
  });

  it('blocks mutating admin POST without bearer/loopback when admin token is set', async () => {
    process.env.OSS_RADAR_ADMIN_TOKEN = 'secret';
    const req = mockReq({
      method: 'POST',
      path: '/api/policy-audit',
      header: () => 'Bearer wrong',
      socket: { remoteAddress: '203.0.113.7' },
    });
    const res = mockRes();
    const next = vi.fn();
    await adminGuard(req as never, res as never, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.sent.status).toBe(401);
    expect(adminAuditLog.length).toBe(1);
    const entry = adminAuditLog[0] as AdminAuditEntry;
    expect(entry.allowed).toBe(false);
    expect(entry.auth).toBe('none');
  });

  it('allows mutating admin POST with a valid bearer token', async () => {
    process.env.OSS_RADAR_ADMIN_TOKEN = 'secret';
    const req = mockReq({
      method: 'POST',
      path: '/api/github/verify',
      header: () => 'Bearer secret',
    });
    const res = mockRes();
    const next = vi.fn();
    await adminGuard(req as never, res as never, next);
    expect(next).toHaveBeenCalled();
    const entry = adminAuditLog[0] as AdminAuditEntry;
    expect(entry.allowed).toBe(true);
    expect(entry.auth).toBe('bearer');
  });

  it('allows mutating admin POST from loopback without bearer token', async () => {
    process.env.OSS_RADAR_ADMIN_TOKEN = 'secret';
    const req = mockReq({
      method: 'POST',
      path: '/api/webhooks/dispatch',
      header: () => undefined,
      socket: { remoteAddress: '127.0.0.1' },
    });
    const res = mockRes();
    const next = vi.fn();
    await adminGuard(req as never, res as never, next);
    expect(next).toHaveBeenCalled();
    const entry = adminAuditLog[0] as AdminAuditEntry;
    expect(entry.allowed).toBe(true);
    expect(entry.auth).toBe('loopback');
  });

  it('rate-limits mutating admin POST beyond the window', async () => {
    process.env.OSS_RADAR_ADMIN_TOKEN = 'secret';
    const ip = '127.0.0.99';
    // Consume the rate-limit window for this loopback IP.
    for (let i = 0; i < 60; i += 1) {
      rateLimitCheck(ip);
    }
    const req = mockReq({
      method: 'POST',
      path: '/api/webhooks/dispatch',
      header: () => undefined,
      socket: { remoteAddress: ip },
    });
    const res = mockRes();
    const next = vi.fn();
    await adminGuard(req as never, res as never, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.sent.status).toBe(429);
  });
});
