import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = p => fs.readFileSync(p, 'utf8');

test('Daniel PolyGlot service worker upgrades phones to the new shell', () => {
  const sw = read('public/daniel-polyglot/sw.js');
  const app = read('public/daniel-polyglot/js/app.js');
  const index = read('public/daniel-polyglot/index.html');
  const worker = read('worker.js');
  const wrangler = JSON.parse(read('wrangler.json'));

  assert.match(sw, /daniel-polyglot-shell-v3-\$\{VERSION\}/);
  assert.match(sw, /VERSION = '20270103-ui2'/);
  assert.match(sw, /Network-first/);
  assert.doesNotMatch(sw, /ignoreSearch/);
  assert.match(sw, /cache: 'reload'/);
  assert.match(sw, /skipWaiting\(\)/);
  assert.match(sw, /clients\.claim\(\)/);
  assert.match(sw, /client\.navigate\(client\.url\)/);
  assert.match(app, /updateViaCache: 'none'/);
  assert.match(app, /reg\.update\(\)/);
  assert.match(app, /controllerchange/);
  assert.match(index, /css\/app\.css\?v=20270103-ui2/);
  assert.match(index, /js\/app\.js\?v=20270103-ui2/);
  assert.match(sw, /'js\/views\/home\.js'/);
  assert.ok(wrangler.assets.run_worker_first.includes('/daniel-polyglot/*'));
  assert.match(worker, /isDanielPolyGlot/);
  assert.match(worker, /no-cache, must-revalidate/);
  assert.match(worker, /no-store/);
});

test('Daniel PolyGlot routes keep picker, dashboards and Nghe', () => {
  const app = read('public/daniel-polyglot/js/app.js');
  const index = read('public/daniel-polyglot/index.html');
  assert.match(app, /#\/choose/);
  assert.match(app, /#\/dashboard\//);
  assert.match(app, /a === 'video'/);
  assert.match(index, />Nghe</);
  assert.doesNotMatch(index, />Video</);
});
