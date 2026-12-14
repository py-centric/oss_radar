import { describe, expect, it } from 'vitest';
import { apiBaseUrl, apiUrl } from './apiBridge';

describe('apiBridge (BFF base URL)', () => {
  it('defaults to the loopback base URL when VITE_API_BASE_URL is unset', () => {
    expect(apiBaseUrl()).toBe('http://127.0.0.1:3000');
  });

  it('joins a root-relative API path onto the base URL', () => {
    expect(apiUrl('/api/github/search?q=foo')).toBe(
      'http://127.0.0.1:3000/api/github/search?q=foo',
    );
  });

  it('accepts a path without a leading slash', () => {
    expect(apiUrl('api/webhooks/status')).toBe(
      'http://127.0.0.1:3000/api/webhooks/status',
    );
  });
});
