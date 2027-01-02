import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'public', 'daniel-polyglot', 'data', 'curriculum', 'en');
const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8'));
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const levelData = Object.fromEntries(LEVELS.map((lv) => [lv, JSON.parse(readFileSync(join(DIR, manifest.levels[lv].file), 'utf8'))]));
const topics = LEVELS.flatMap((lv) => levelData[lv].topics);
const curriculumMap = JSON.parse(readFileSync(join(DIR, 'curriculum-map.json'), 'utf8'));

test('manifest schema and acceptance counts', () => {
  assert.equal(manifest.lang, 'en');
  assert.equal(manifest.totalTopics, 156);
  assert.deepEqual(Object.keys(manifest.levels), LEVELS);
  for (const lv of LEVELS) {
    assert.equal(manifest.levels[lv].file, `${lv.toLowerCase()}.json`);
    assert.equal(manifest.levels[lv].topics, levelData[lv].topics.length);
  }
  assert.ok(manifest.counts.lexical >= 10000, `lexical ${manifest.counts.lexical}`);
  assert.equal(manifest.counts.coreSentences, 1968);
  assert.equal(manifest.counts.dialogues, 312);
  assert.equal(manifest.counts.readings, 312);
  assert.equal(manifest.counts.listening, 312);
  assert.equal(manifest.counts.roleplays, 312);
  assert.ok(manifest.counts.grammarUnique >= 300, `grammar ${manifest.counts.grammarUnique}`);
  assert.equal(manifest.counts.exercises, 13340);
  assert.equal(manifest.counts.videos, 312);
  assert.equal(curriculumMap.topics.length, 156);
});

test('topic distribution A1-C2 and required sections per topic', () => {
  assert.deepEqual(LEVELS.map((lv) => levelData[lv].topics.length), [20, 22, 26, 28, 30, 30]);
  for (const t of topics) {
    assert.ok(t.id && t.level && t.order && t.titleVi && t.titleEn, t.id);
    assert.ok(Array.isArray(t.outcomes) && t.outcomes.length >= 3, t.id);
    assert.ok(t.vocab.length >= 60, `${t.id} vocab ${t.vocab.length}`);
    assert.ok(t.coreSentences.length >= 12, `${t.id} core ${t.coreSentences.length}`);
    assert.equal(t.grammar.length, 2, t.id);
    assert.equal(t.dialogues.length, 2, t.id);
    assert.equal(t.reading.passages.length, 2, t.id);
    assert.equal(t.listening.tasks.length, 2, t.id);
    assert.equal(t.listening.videoIds.length, 2, t.id);
    assert.equal(t.roleplay.scenarios.length, 2, t.id);
    assert.ok(t.shadowing.length >= 5, t.id);
    assert.ok(t.writing.promptVi && t.writing.promptEn, t.id);
    assert.ok(t.exercises.length >= 85, `${t.id} exercises ${t.exercises.length}`);
    assert.equal(t.srs.length, 24, t.id);
  }
});

test('no duplicate lexical headwords, core sentences or exercises', () => {
  const heads = topics.flatMap((t) => t.vocab.map((v) => v.head.toLowerCase()));
  assert.equal(new Set(heads).size, heads.length);
  const core = topics.flatMap((t) => t.coreSentences.map((c) => c.en.toLowerCase()));
  assert.equal(new Set(core).size, core.length);
  const ex = topics.flatMap((t) => t.exercises.map((e) => `${e.prompt}||${e.answer}`.toLowerCase()));
  assert.equal(new Set(ex).size, ex.length);
  const videos = topics.flatMap((t) => t.listening.videoIds);
  assert.equal(new Set(videos).size, 312);
});

test('core sentences are quad-parallel and vocab/grammar fields are present', () => {
  for (const t of topics) {
    for (const c of t.coreSentences) {
      assert.ok(c.en && c.zh && c.pinyin && c.de && c.vi, `${t.id} core quad: ${c.en}`);
    }
    for (const v of t.vocab) {
      assert.ok(v.head && v.vi && v.pos && v.level && v.source, `${t.id} vocab ${v.head}`);
    }
    for (const g of t.grammar) {
      assert.ok(g.title && g.level && g.form && g.examples.length >= 1, `${t.id} grammar ${g.title}`);
      assert.ok(g.reverseGrammar && g.transformation && g.freeTask, `${t.id} grammar tasks ${g.title}`);
    }
    for (const d of t.dialogues) {
      assert.ok(d.turns.length >= 6, `${t.id} dialogue turns`);
      assert.ok(d.turns.every((turn) => turn.en && turn.vi), `${t.id} dialogue quad`);
      assert.ok(d.questions.length >= 1, `${t.id} dialogue questions`);
    }
    for (const e of t.exercises) {
      assert.ok(e.skill && e.type && e.prompt && e.answer, `${t.id} exercise ${e.id}`);
      if (e.choices) assert.ok(e.choices.includes(e.answer), `${t.id} choice answer ${e.id}`);
    }
  }
});

test('all four skills appear in exercises and grammar coverage is unique', () => {
  const skills = new Set(topics.flatMap((t) => t.exercises.map((e) => e.skill)));
  assert.deepEqual([...skills].sort(), ['listening', 'reading', 'speaking', 'writing']);
  const grammarIds = new Set(topics.flatMap((t) => t.grammar.map((g) => g.id)));
  assert.ok(grammarIds.size >= 300, `grammar used ${grammarIds.size}`);
});
