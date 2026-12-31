/**
 * Error callbacks (bt-servant-worker#468): the worker's `error` field is
 * user-facing, localized text (worker #481: never raw upstream text; a spend
 * or billing stop gets `error_service_unavailable`). Send it to the user, and
 * fall back to the fixed English text only when it is missing or unusable.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleEngineCallback } from '../../src/services/message-handler';
import type { Env } from '../../src/config/types';
import type { EngineCallback } from '../../src/types/engine';

const mockEnv: Env = {
  META_VERIFY_TOKEN: 'test-verify-token',
  META_WHATSAPP_TOKEN: 'test-whatsapp-token',
  META_PHONE_NUMBER_ID: '123456789',
  META_APP_SECRET: 'test-app-secret',
  ENGINE_API_KEY: 'test-engine-key',
  ENGINE_BASE_URL: 'http://localhost:8787',
  ENGINE_ORG: 'test-org',
  ENVIRONMENT: 'test',
  CHUNK_SIZE: '1500',
  MESSAGE_AGE_CUTOFF_SECONDS: '3600',
  PROGRESS_THROTTLE_SECONDS: '3.0',
  FACEBOOK_USER_AGENT: 'facebookexternalua',
  GATEWAY_PUBLIC_URL: 'https://gateway.example.com',
};

const FALLBACK = 'Sorry, I encountered an error processing your message. Please try again.';
const metaOk = () => ({ ok: true, json: async () => ({ messages: [{ id: 'wamid.ok' }] }) });

function errorCallback(error: string | undefined): EngineCallback {
  return {
    type: 'error',
    user_id: '1234567890',
    message_key: 'key-1',
    timestamp: new Date().toISOString(),
    ...(error === undefined ? {} : { error }),
  };
}

function sentTexts(fetchMock: ReturnType<typeof vi.fn>): unknown[] {
  return fetchMock.mock.calls.map((call) => {
    const body = JSON.parse(call[1]?.body as string) as { text?: { body?: unknown } };
    return body.text?.body;
  });
}

describe('error callback text (worker#468)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(metaOk());
    globalThis.fetch = fetchMock;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("sends the worker's localized text", async () => {
    const pt = 'O serviço está temporariamente indisponível. Tente novamente mais tarde.';
    await handleEngineCallback(errorCallback(pt), mockEnv);
    expect(sentTexts(fetchMock)).toEqual([pt]);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['whitespace only', '   \n '],
    ['implausibly long', 'x'.repeat(1001)],
  ])('falls back to the English text when the error is %s', async (_label, error) => {
    await handleEngineCallback(errorCallback(error), mockEnv);
    expect(sentTexts(fetchMock)).toEqual([FALLBACK]);
  });
});
