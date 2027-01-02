import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/daniel-polyglot/data/curriculum/de');
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const load = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8'));
const manifest = load('manifest.json');
const map = load('curriculum-map.json');
const topics = LEVELS.flatMap((l) => load(`${l.toLowerCase()}.json`).topics);
const norm = (s) => String(s || '').toLowerCase().replace(/^(der|die|das|den|dem|des)\s+/, '').trim();

test('116 topics A1-C2 in difficulty order with outcomes and video links', () => {
  assert.equal(topics.length, 116);
  assert.deepEqual(LEVELS.map((l) => topics.filter((t) => t.level === l).length), [16, 18, 20, 22, 22, 18]);
  assert.deepEqual(topics.map((t) => t.order), Array.from({ length: 116 }, (_, i) => i + 1));
  assert.equal(new Set(topics.map((t) => t.id)).size, 116);
  for (const t of topics) {
    assert.ok(t.titleVi && t.titleDe && t.outcomes.length >= 3, t.id);
    assert.equal(t.videos.length, 2, `${t.id} videos`);
    assert.equal(t.listening.length, 2, `${t.id} listening`);
  }
  assert.equal(map.levels.flatMap((l) => l.topics).length, 116);
});

test('topic schema fields present, no empty sections that claim content', () => {
  for (const t of topics) {
    for (const f of ['vocab','coreSentences','grammar','dialogues','reading','listening','roleplay','shadowing','writing','exercises','srs'])
      assert.ok(f in t, `${t.id} missing ${f}`);
    assert.equal(t.grammar.length, 3, t.id);
    assert.equal(t.roleplay.length, 3, t.id);
    assert.equal(t.writing.length, 2, t.id);
    assert.equal(t.exercises.length, 40, `${t.id} exercises`);
    assert.ok(t.vocab.length >= 40, `${t.id} vocab ${t.vocab.length}`);
    assert.ok(t.srs.deckSize === t.vocab.length && t.srs.reviewIntervalsDays.length >= 5, t.id);
    for (const v of t.vocab) {
      assert.ok(v.term && v.vi, `${t.id} vocab term/vi`);
      assert.ok('article' in v && 'plural' in v && 'en' in v && 'zh' in v && 'pinyin' in v && 'colloc' in v && 'example' in v, t.id);
      assert.ok(Array.isArray(v.sources) && v.sources.length >= 1, t.id);
    }
    for (const s of t.coreSentences) assert.ok(s.de && 'en' in s && 'zh' in s && 'pinyin' in s && 'vi' in s && s.source, t.id);
  }
});

test('no duplicate vocab terms or core sentences across the dataset', () => {
  const terms = topics.flatMap((t) => t.vocab.map((v) => norm(v.term)));
  assert.equal(new Set(terms).size, terms.length, 'duplicate vocab');
  const cores = topics.flatMap((t) => t.coreSentences.map((s) => norm(s.de)));
  assert.equal(new Set(cores).size, cores.length, 'duplicate core sentences');
});

test('manifest counts match emitted data (done vs target vs missing)', () => {
  const T = manifest.totals;
  assert.equal(T.topics, 116);
  assert.equal(T.lexicalUnique, new Set(topics.flatMap((t) => t.vocab.map((v) => norm(v.term)))).size);
  assert.equal(T.coreSentences, topics.reduce((a, t) => a + t.coreSentences.length, 0));
  assert.equal(T.dialogues, topics.reduce((a, t) => a + t.dialogues.length, 0));
  assert.equal(T.readings, topics.reduce((a, t) => a + t.reading.length, 0));
  assert.equal(T.exercises, 4640);
  assert.equal(T.grammarNodesAuthored, 348);
  assert.ok(T.lexicalUnique >= T.lexicalTarget, 'lexical target');
  assert.ok(T.coreSentences >= T.coreTarget, 'core target');
  // honest gaps are reported, not hidden
  assert.ok(T.dialogues < T.dialoguesTarget && T.readings < T.readingsTarget);
  assert.ok(T.professionalUnique < T.professionalTarget);
  for (const l of LEVELS) assert.equal(manifest.perLevel[l].topics, topics.filter((t) => t.level === l).length);
});

test('B1 grammar: Konjunktiv II block before Passiv block', () => {
  const b1 = topics.filter((t) => t.level === 'B1').flatMap((t) => t.grammar.map((g) => g.title));
  const k2 = b1.findIndex((x) => x.startsWith('Konjunktiv II'));
  const passiv = b1.findIndex((x) => x.startsWith('Passiv'));
  assert.ok(k2 >= 0 && passiv > k2, `Konjunktiv II at ${k2}, Passiv at ${passiv}`);
  const lastK2 = b1.map((x, i) => [x, i]).filter(([x]) => x.startsWith('Konjunktiv II')).at(-1)[1];
  assert.ok(lastK2 < passiv, 'Konjunktiv II and Passiv blocks must not interleave');
});

test('nouns carry article/plural when source knows them; parallel fields counted', () => {
  const vocab = topics.flatMap((t) => t.vocab);
  const withArticle = vocab.filter((v) => v.article);
  assert.ok(withArticle.length > 3000, `article coverage ${withArticle.length}`);
  assert.ok(vocab.filter((v) => v.article && v.plural).length > 200, 'article+plural coverage');
  assert.ok(vocab.filter((v) => v.en && v.zh && v.pinyin && v.vi).length > 6000, 'parallel coverage');
  assert.ok(topics.flatMap((t) => t.coreSentences).filter((s) => s.en && s.zh && s.pinyin && s.vi).length >= 60);
});
