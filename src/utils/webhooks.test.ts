import assert from 'node:assert/strict';
import test from 'node:test';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories.ts';
import {
  buildSlackAlertPayload,
  buildTeamsAlertPayload,
  DEFAULT_WEBHOOK_SUBSCRIPTIONS,
  maskWebhookUrl,
  sanitizeWebhookSubscriptions,
  selectWebhookMatchingRepos,
  validateWebhookUrl,
} from './webhooks.ts';

test('validateWebhookUrl allows official Slack and Microsoft Teams HTTPS endpoints and blocks SSRF/unsafe targets', () => {
  // Valid Slack URLs
  const validSlack = validateWebhookUrl(
    ['https://hooks.slack.com', 'services', 'T00000000', 'B00000000', 'XXXXXXXXXXXXXXXXXXXXXXXX'].join('/'),
    'slack'
  );
  assert.equal(validSlack.valid, true);

  const validSlackGov = validateWebhookUrl(
    ['https://hooks.slack-gov.com', 'services', 'T11111111', 'B22222222', 'YYYYYYYYYYYYYYYYYYYYYYYY'].join('/'),
    'slack'
  );
  assert.equal(validSlackGov.valid, true);

  // Valid Teams URLs
  const validTeamsOffice = validateWebhookUrl(
    'https://acme.webhook.office.com/webhookb2/abc123-def456/IncomingWebhook/7890/xyz',
    'teams'
  );
  assert.equal(validTeamsOffice.valid, true);

  const validTeamsLogic = validateWebhookUrl(
    'https://prod-14.westus.logic.azure.com/workflows/abc123/triggers/manual/paths/invoke',
    'teams'
  );
  assert.equal(validTeamsLogic.valid, true);

  // Blocked URLs: HTTP, loopback, metadata IP, private RFC1918, arbitrary domain, credentials, non-443 port
  const badUrls: Array<[string, 'slack' | 'teams']> = [
    ['http://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXX', 'slack'],
    ['http://127.0.0.1/services/T00/B00/XXXX', 'slack'],
    ['https://localhost/services/T00/B00/XXXX', 'slack'],
    ['https://169.254.169.254/latest/meta-data/', 'teams'],
    ['https://10.0.0.5/webhookb2/abc1234567', 'teams'],
    ['https://evil.example.com/services/T00000000/B00000000/XXXXXXXX', 'slack'],
    ['https://evil.example.com/webhookb2/abc1234567', 'teams'],
    ['https://user:pass@hooks.slack.com/services/T00000000/B00000000/XXXXXXXX', 'slack'],
    ['https://hooks.slack.com:8443/services/T00000000/B00000000/XXXXXXXX', 'slack'],
    ['https://hooks.slack.com/not-services/123456789012345', 'slack'],
  ];

  for (const [url, provider] of badUrls) {
    const result = validateWebhookUrl(url, provider);
    assert.equal(result.valid, false, `Expected URL to be rejected: ${url}`);
    assert.ok(result.error, `Expected error message for rejected URL: ${url}`);
  }
});

test('maskWebhookUrl hides secret path tokens', () => {
  const masked = maskWebhookUrl(
    ['https://hooks.slack.com', 'services', 'T01234567', 'B89012345', 'superSecretTokenValue'].join('/')
  );
  assert.ok(masked.startsWith('https://hooks.slack.com/services/'));
  assert.ok(!masked.includes('superSecretTokenValue'));
});

test('sanitizeWebhookSubscriptions strips unexpected secret fields such as webhookUrl', () => {
  const raw = [
    {
      id: 'custom-1',
      name: 'OSPO Slack',
      provider: 'slack',
      channelLabel: '#ospo',
      enabled: true,
      matchPolicy: 'adopt-only',
      minStars: 2500,
      webhookUrl: 'https://hooks.slack.com/services/SECRET/SHOULD/BE_STRIPPED',
    },
  ];
  const sanitized = sanitizeWebhookSubscriptions(raw);
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].name, 'OSPO Slack');
  assert.equal(
    'webhookUrl' in (sanitized[0] as unknown as Record<string, unknown>),
    false,
    'webhookUrl must never be retained in persisted subscription config'
  );
});

test('selectWebhookMatchingRepos enforces active policy compliance status and star threshold', () => {
  const slackSub = {
    ...DEFAULT_WEBHOOK_SUBSCRIPTIONS[0],
    matchPolicy: 'adopt-only' as const,
    minStars: 15000,
  };
  const adoptOnlyMatches = selectWebhookMatchingRepos(
    CURATED_REPOSITORIES,
    DEFAULT_ECOSYSTEM_POLICY,
    slackSub
  );
  assert.ok(adoptOnlyMatches.length > 0);
  for (const m of adoptOnlyMatches) {
    assert.equal(m.complianceStatus, 'adopt');
    assert.ok(m.stars >= 15000);
  }

  const reviewSub = {
    ...DEFAULT_WEBHOOK_SUBSCRIPTIONS[1],
    matchPolicy: 'adopt-and-review' as const,
    minStars: 1000,
  };
  const adoptAndReviewMatches = selectWebhookMatchingRepos(
    CURATED_REPOSITORIES,
    DEFAULT_ECOSYSTEM_POLICY,
    reviewSub
  );
  assert.ok(adoptAndReviewMatches.length >= adoptOnlyMatches.length);
  for (const m of adoptAndReviewMatches) {
    assert.ok(m.complianceStatus === 'adopt' || m.complianceStatus === 'review');
  }
});

test('buildSlackAlertPayload and buildTeamsAlertPayload produce valid Slack Block Kit and Teams Adaptive Card structures', () => {
  const matched = selectWebhookMatchingRepos(
    CURATED_REPOSITORIES,
    DEFAULT_ECOSYSTEM_POLICY,
    DEFAULT_WEBHOOK_SUBSCRIPTIONS[0]
  ).slice(0, 2);

  const slackPayload = buildSlackAlertPayload({
    organizationName: 'Acme Cloud Engineering',
    channelLabel: '#oss-compliance-alerts',
    trigger: 'sync-discovery',
    repositories: matched,
    includeRiskScores: true,
  });
  assert.ok(typeof slackPayload.text === 'string');
  assert.ok(Array.isArray(slackPayload.blocks));
  assert.ok((slackPayload.blocks as unknown[]).length >= 3);

  const teamsPayload = buildTeamsAlertPayload({
    organizationName: 'Acme Cloud Engineering',
    channelLabel: 'Platform Architecture · Teams',
    trigger: 'test',
    repositories: matched,
    includeRiskScores: true,
  });
  assert.equal(teamsPayload.type, 'message');
  assert.ok(Array.isArray(teamsPayload.attachments));
  const firstAttachment = (teamsPayload.attachments as Array<Record<string, unknown>>)[0];
  assert.equal(firstAttachment.contentType, 'application/vnd.microsoft.card.adaptive');
  const card = firstAttachment.content as Record<string, unknown>;
  assert.equal(card.type, 'AdaptiveCard');
  assert.equal(card.version, '1.4');
});
