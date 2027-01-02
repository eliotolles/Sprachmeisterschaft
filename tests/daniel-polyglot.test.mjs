import test from 'node:test';
import assert from 'node:assert/strict';
import { DANIEL_POLYGLOT_STATE_KEYS, danielPolyglotConfig, danielPolyglotRedirect, handleDanielPolyglotApi } from '../src/core/elio/daniel-polyglot.js';
import { CORE_KEYS } from '../src/core/elio/gateway.js';

test('Daniel PolyGlot config is thin and exposes no secrets', () => {
  const cfg = danielPolyglotConfig({ ELIO_CORE_ENABLED: 'true', SECRET: 'nope' });
  assert.equal(cfg.app, 'Daniel PolyGlot');
  assert.equal(cfg.coreEnabled, true);
  assert.equal(JSON.stringify(cfg).includes('nope'), false);
  assert.deepEqual(cfg.stateKeys, DANIEL_POLYGLOT_STATE_KEYS);
});

test('health endpoint and redirect work without DB', async () => {
  const res = handleDanielPolyglotApi(new Request('https://example.test/api/daniel-polyglot/health'), {});
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
  const redir = danielPolyglotRedirect(new Request('https://example.test/daniel-polyglot?lang=de'));
  assert.equal(redir.status, 308);
  assert.equal(redir.headers.get('location'), 'https://example.test/daniel-polyglot/?lang=de');
});

test('state keys are allowlisted for CAS sync', () => {
  for (const key of DANIEL_POLYGLOT_STATE_KEYS) assert.equal(CORE_KEYS.has(key), true, key);
});
