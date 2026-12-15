/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAuditClient,
  generateAuditWithRetry,
  SOVEREIGN_AI_GATEWAY_DEFAULT_URL,
  SOVEREIGN_AUDIT_DEFAULT_MODEL,
} from './server.ts';
import { DEFAULT_ECOSYSTEM_POLICY } from './src/data/repositories.ts';

const AUDIT_PAYLOAD = {
  overallRiskLevel: 'moderate',
  hardeningScore: 72,
  executiveSummary: 'Policy aligns with a balanced commercial risk tolerance.',
  licenseFindings: [
    {
      category: 'permissive',
      status: 'aligned',
      assessment: 'Permissive licenses are pre-approved for commercial use.',
    },
  ],
  recommendations: [
    {
      id: 'rec-1',
      title: 'Tighten staleness window',
      priority: 'medium',
      rationale: 'Reduces exposure to unmaintained dependencies.',
      impactSummary: 'Moves stale repositories into review.',
      patch: { maxDaysSinceCommit: 90 },
    },
  ],
};

const ECOSYSTEM_SUMMARY = { total: 10, adopt: 6, review: 3, restricted: 1 };

function runAudit(client: { baseUrl: string; model: string }) {
  return generateAuditWithRetry(
    client,
    DEFAULT_ECOSYSTEM_POLICY,
    'balanced',
    'Commercial SaaS',
    ECOSYSTEM_SUMMARY
  );
}

function withEnv(overrides: Record<string, string | undefined>, fn: () => void) {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    const value = overrides[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(saved)) {
      const value = saved[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

function withFetchStub(
  stub: (url: string, init?: RequestInit) => Promise<Response>,
  fn: () => Promise<void>
) {
  const original = globalThis.fetch;
  globalThis.fetch = stub as typeof fetch;
  return fn().finally(() => {
    globalThis.fetch = original;
  });
}

function chatCompletionResponse(content: string, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('createAuditClient defaults to the loopback Sovereign AI Gateway and qwen3-4b-instruct', () => {
  withEnv(
    { SOVEREIGN_AI_GATEWAY_URL: undefined, SOVEREIGN_AUDIT_MODEL: undefined },
    () => {
      const client = createAuditClient();
      assert.ok(client);
      assert.equal(client.baseUrl, SOVEREIGN_AI_GATEWAY_DEFAULT_URL);
      assert.equal(client.baseUrl, 'http://127.0.0.1:8173');
      assert.equal(client.model, SOVEREIGN_AUDIT_DEFAULT_MODEL);
      assert.equal(client.model, 'qwen3-4b-instruct');
    }
  );
});

test('createAuditClient honors env overrides and normalizes trailing slashes', () => {
  withEnv(
    {
      SOVEREIGN_AI_GATEWAY_URL: 'http://10.20.30.40:9000/gateway/',
      SOVEREIGN_AUDIT_MODEL: 'qwen3-32b',
    },
    () => {
      const client = createAuditClient();
      assert.ok(client);
      assert.equal(client.baseUrl, 'http://10.20.30.40:9000/gateway');
      assert.equal(client.model, 'qwen3-32b');
    }
  );
});

test('createAuditClient rejects malformed or non-HTTP gateway URLs', () => {
  withEnv({ SOVEREIGN_AI_GATEWAY_URL: 'not a valid url' }, () => {
    assert.equal(createAuditClient(), null);
  });
  withEnv({ SOVEREIGN_AI_GATEWAY_URL: 'ftp://127.0.0.1:8173' }, () => {
    assert.equal(createAuditClient(), null);
  });
});

test('generateAuditWithRetry posts an OpenAI-compatible request and parses the audit JSON', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  await withFetchStub(async (url, init) => {
    calls.push({ url, init });
    return chatCompletionResponse(JSON.stringify(AUDIT_PAYLOAD));
  }, async () => {
    const client = createAuditClient();
    assert.ok(client);
    const parsed = await runAudit(client);
    assert.deepEqual(parsed, AUDIT_PAYLOAD);
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://127.0.0.1:8173/v1/chat/completions');
  assert.equal(calls[0].init?.method, 'POST');
  const body = JSON.parse(String(calls[0].init?.body)) as {
    model: string;
    messages: Array<{ role: string; content: string }>;
    response_format: {
      type: string;
      json_schema: { name: string; strict: boolean; schema: { required: string[] } };
    };
  };
  assert.equal(body.model, 'qwen3-4b-instruct');
  assert.equal(body.messages.length, 2);
  assert.equal(body.messages[0].role, 'system');
  assert.equal(body.messages[1].role, 'user');
  assert.ok(body.messages[1].content.includes(DEFAULT_ECOSYSTEM_POLICY.organizationName));
  assert.equal(body.response_format.type, 'json_schema');
  assert.equal(body.response_format.json_schema.strict, true);
  assert.deepEqual(body.response_format.json_schema.schema.required, [
    'overallRiskLevel',
    'hardeningScore',
    'executiveSummary',
    'licenseFindings',
    'recommendations',
  ]);
});

test('generateAuditWithRetry retries once on HTTP 503 and then succeeds', async () => {
  let attempts = 0;
  await withFetchStub(async () => {
    attempts += 1;
    if (attempts === 1) {
      return new Response('unavailable', { status: 503 });
    }
    return chatCompletionResponse(JSON.stringify(AUDIT_PAYLOAD));
  }, async () => {
    const client = createAuditClient();
    assert.ok(client);
    const parsed = await runAudit(client);
    assert.deepEqual(parsed, AUDIT_PAYLOAD);
  });
  assert.equal(attempts, 2);
});

test('generateAuditWithRetry surfaces HTTP status without retrying on 429', async () => {
  let attempts = 0;
  await withFetchStub(async () => {
    attempts += 1;
    return new Response('rate limited', { status: 429 });
  }, async () => {
    const client = createAuditClient();
    assert.ok(client);
    await assert.rejects(runAudit(client), (err: unknown) => {
      assert.equal((err as { status?: number }).status, 429);
      assert.match((err as Error).message, /Sovereign AI Gateway/);
      return true;
    });
  });
  assert.equal(attempts, 1);
});

test('generateAuditWithRetry rejects empty gateway content with a Sovereign AI Gateway error', async () => {
  let attempts = 0;
  await withFetchStub(async () => {
    attempts += 1;
    return chatCompletionResponse('   ');
  }, async () => {
    const client = createAuditClient();
    assert.ok(client);
    await assert.rejects(runAudit(client), /Empty response received from the Sovereign AI Gateway/);
  });
  assert.equal(attempts, 1);
});

test('generateAuditWithRetry reports unreachable gateways with a SOVEREIGN_AI_GATEWAY_URL hint', async () => {
  await withFetchStub(async () => {
    throw new TypeError('fetch failed');
  }, async () => {
    const client = createAuditClient();
    assert.ok(client);
    await assert.rejects(runAudit(client), /Unable to reach the Sovereign AI Gateway.*SOVEREIGN_AI_GATEWAY_URL/s);
  });
});
