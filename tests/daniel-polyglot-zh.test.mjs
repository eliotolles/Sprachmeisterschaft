// Daniel PolyGlot 中文 curriculum (phase 2): counts, duplicates, pinyin/field completeness.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'public', 'daniel-polyglot', 'data', 'curriculum', 'zh');
const read = (f) => JSON.parse(readFileSync(join(DIR, f), 'utf8'));
const manifest = read('manifest.json');
const map = read('curriculum-map.json');
const topics = [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((lv) => read(`hsk${lv}.json`).topics);
const TOPIC_COUNT = { 1: 10, 2: 10, 3: 14, 4: 20, 5: 24, 6: 28, 7: 28, 8: 28, 9: 32 };

test('194 topics in difficulty order, map matches level files', () => {
  assert.equal(topics.length, 194);
  assert.equal(map.topics.length, 194);
  for (const [lv, n] of Object.entries(TOPIC_COUNT)) {
    assert.equal(topics.filter((t) => t.level === Number(lv)).length, n, `HSK${lv} topics`);
  }
  const orders = topics.map((t) => t.globalOrder).sort((a, b) => a - b);
  assert.deepEqual(orders, Array.from({ length: 194 }, (_, i) => i + 1));
  assert.equal(new Set(topics.map((t) => t.id)).size, 194);
  for (const m of map.topics) {
    const t = topics.find((x) => x.id === m.id);
    assert.ok(t, m.id);
    assert.equal(m.counts.vocab, t.vocab.length);
    assert.deepEqual(m.videoIds, t.videoIds);
    assert.ok(m.videoIds.length >= 1, `${m.id} has a linked video`);
    assert.equal(m.readingId, t.reading[0].id);
  }
});

test('all 10,898 HSK entries assigned exactly once', () => {
  const ids = topics.flatMap((t) => t.vocab.map((v) => v.id));
  assert.equal(ids.length, 10898);
  assert.equal(new Set(ids).size, 10898, 'no duplicate vocab assignment');
  const src = ['hsk-1', 'hsk-2', 'hsk-3', 'hsk-4', 'hsk-5', 'hsk-6', 'hsk-7_9']
    .flatMap((f) => JSON.parse(readFileSync(join(ROOT, 'public', 'daniel-polyglot', 'data', 'hsk', `${f}.json`), 'utf8')));
  assert.equal(src.length, 10898);
  assert.deepEqual(new Set(ids), new Set(src.map((e) => e.id)));
});

test('acceptance counts: 1940 core / 388 dialogues / 582 grammar / 194 readings / 5820 exercises', () => {
  const sum = (fn) => topics.reduce((a, t) => a + fn(t), 0);
  assert.equal(sum((t) => t.coreSentences.length), 1940);
  assert.equal(sum((t) => t.dialogues.length), 388);
  assert.equal(sum((t) => t.grammar.length), 582);
  assert.equal(sum((t) => t.reading.length), 194);
  assert.equal(sum((t) => t.exercises.length), 5820);
  for (const t of topics) {
    assert.equal(t.coreSentences.length, 10, t.id);
    assert.equal(t.dialogues.length, 2, t.id);
    assert.equal(t.grammar.length, 3, t.id);
    assert.equal(t.exercises.length, 30, t.id);
    assert.ok(t.vocab.length >= 15, `${t.id} vocab floor`);
  }
  assert.equal(manifest.totals.topics, 194);
  assert.equal(manifest.totals.vocabEntries, 10898);
});

test('no duplicates: core sentence zh, exercise ids, dialogue ids', () => {
  const core = topics.flatMap((t) => t.coreSentences.map((s) => s.zh));
  assert.equal(new Set(core).size, core.length, 'core sentences unique');
  const ex = topics.flatMap((t) => t.exercises.map((e) => e.id));
  assert.equal(new Set(ex).size, ex.length);
  const dlg = topics.flatMap((t) => t.dialogues.map((d) => d.id));
  assert.equal(new Set(dlg).size, dlg.length);
});

test('every item has 汉字 + pinyin + ttsText + Vietnamese meaning', () => {
  for (const t of topics) {
    assert.ok(t.titleZh && t.pinyin && t.titleVi && t.ttsText, t.id);
    assert.equal(t.outcomes.length, 4, t.id);
    for (const v of t.vocab) {
      assert.ok(v.zh && v.pinyin && v.vi && v.en && v.de && v.pos && v.ttsText, `${t.id}/${v.id}`);
      assert.ok('measure' in v, `${v.id} measure field present (null allowed)`);
      assert.ok(v.colloc.zh && v.colloc.pinyin && v.colloc.vi, `${v.id} colloc`);
      assert.ok(v.example.zh.includes(v.zh) && v.example.pinyin && v.example.vi && v.example.en && v.example.de, `${v.id} example`);
    }
    for (const s of t.coreSentences) assert.ok(s.zh && s.pinyin && s.vi && s.en && s.de && s.ttsText, s.id);
    for (const g of t.grammar) assert.ok(g.titleVi && g.pattern.zh && g.pattern.pinyin && g.explainVi && g.example.zh && g.example.pinyin && g.commonErrorVi, g.id);
    for (const d of t.dialogues) {
      assert.ok(d.turns.length >= 8, d.id);
      for (const turn of d.turns) assert.ok(turn.zh && turn.pinyin && turn.vi && turn.en && turn.de && turn.ttsText, d.id);
    }
    for (const r of t.reading) assert.ok(r.zh && r.pinyin && r.viSummary && r.enSummary && r.deSummary && r.ttsText && r.questions.length >= 3, r.id);
    for (const e of t.exercises) {
      assert.ok(e.type && e.promptVi && e.answer && e.explainVi, e.id);
      if (e.options) assert.ok(e.options.includes(e.answer), `${e.id} answer in options`);
    }
    assert.ok(t.listening.videoIds.length >= 1 && t.roleplay.length === 2 && t.shadowing.length === 5 && t.writing.taskVi, t.id);
    assert.equal(t.srs.cards.length, t.vocab.length + t.coreSentences.length, t.id);
    for (const c of t.characters) {
      assert.ok(c.zh && 'pinyin' in c && 'radical' in c && 'strokes' in c && c.ttsText, `${t.id} character fields`);
    }
  }
});

test('known gaps are counted, not hidden', () => {
  assert.equal(manifest.totals.charactersWithRadical, 0);
  assert.equal(manifest.totals.charactersWithStrokes, 0);
  assert.ok(manifest.totals.charactersUnique > 3000);
  assert.ok(manifest.totals.vocabWithMeasure > 0 && manifest.totals.vocabWithMeasure < 10898);
  assert.ok(manifest.notes.some((n) => n.includes('radical')));
});
