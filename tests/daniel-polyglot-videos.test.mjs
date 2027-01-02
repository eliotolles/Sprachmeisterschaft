import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('public/daniel-polyglot/data/videos');
const manifestPath = path.join(root, 'manifest.json');

test('Daniel PolyGlot video library is split, graded and deduplicated', () => {
  assert.equal(fs.existsSync(manifestPath), true, 'video manifest exists');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const ids = new Set();
  let total = 0;
  const expected = {
    en: { A1: 40, A2: 44, B1: 52, B2: 56, C1: 60, C2: 60 },
    de: { A1: 32, A2: 36, B1: 40, B2: 44, C1: 44, C2: 36 },
    zh: { HSK1: 10, HSK2: 10, HSK3: 14, HSK4: 20, HSK5: 24, HSK6: 28, HSK7: 28, HSK8: 28, HSK9: 32 },
  };
  for (const [lang, levels] of Object.entries(expected)) {
    for (const [level, target] of Object.entries(levels)) {
      const meta = manifest.levels?.[lang]?.[level];
      assert.ok(meta?.file, `${lang} ${level} file`);
      const data = JSON.parse(fs.readFileSync(path.join(root, meta.file), 'utf8'));
      const videos = data.videos || [];
      assert.equal(videos.length, meta.count, `${lang} ${level} count matches manifest`);
      assert.ok(videos.length >= target, `${lang} ${level} has ${videos.length}/${target}`);
      total += videos.length;
      for (const v of videos) {
        assert.match(v.id, /^[A-Za-z0-9_-]{11}$/);
        assert.equal(ids.has(v.id), false, `duplicate ${v.id}`);
        ids.add(v.id);
        assert.equal(v.lang, lang);
        assert.equal(v.level, level);
        assert.ok(v.title && v.channel && v.topic && v.levelReason, `${v.id} metadata`);
        assert.match(String(v.embedStatus || ''), /verified|embeddable/i, `${v.id} embed verified`);
        assert.deepEqual(manifest.index[v.id], [lang, level], `${v.id} index`);
      }
    }
  }
  assert.equal(manifest.total, total);
  assert.ok(total >= 738, `total ${total}`);
});
