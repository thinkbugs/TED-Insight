import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findSentenceIndex, findUnitIndex, unitAt, wordAt, nearestWordIndex, formatTime,
  parseTime, cps, cpsLevel, searchSentences, stepSentence, talkDuration, normalize,
  talksInCategory, talksInTopic, relatedTalks, fallbackRelated, filterTalks, tokenize, headword,
} from '../web/engine.js';

const S = [
  { id: 0, startMs: 0, endMs: 1000, en: 'Hello world.', zh: '你好世界。', units: [{ startMs: 0, endMs: 500, zh: '你好' }, { startMs: 500, endMs: 1000, zh: '世界。' }], words: [{ w: 'Hello', s: 0, e: 500 }, { w: 'world', s: 500, e: 1000 }] },
  { id: 1, startMs: 2000, endMs: 3000, en: 'Second one.', zh: '第二句。', units: [], words: [] },
];

test('findSentenceIndex 二分查找', () => {
  assert.equal(findSentenceIndex(S, 0), 0);
  assert.equal(findSentenceIndex(S, 900), 0);
  assert.equal(findSentenceIndex(S, 2500), 1);
  assert.equal(findSentenceIndex(S, 0), 0);
  assert.equal(findSentenceIndex([], 5), -1);
});

test('findUnitIndex / unitAt 卡拉OK分块', () => {
  assert.equal(findUnitIndex(S[0], 200), 0);
  assert.equal(findUnitIndex(S[0], 800), 1);
  assert.equal(unitAt(S[0], 800).zh, '世界。');
  assert.equal(findUnitIndex(S[1], 2500), -1);
});

test('wordAt / nearestWordIndex', () => {
  assert.equal(wordAt(S[0], 600), 1);
  assert.equal(wordAt(S[0], 5000), -1);
  assert.equal(nearestWordIndex(S[0], 100), 0);
});

test('formatTime / parseTime', () => {
  assert.equal(formatTime(65000), '01:05');
  assert.equal(formatTime(3723000, true), '1:02:03.000');
  assert.equal(parseTime('1:05'), 65000);
  assert.equal(parseTime('bogus'), 0);
});

test('cps 与分级', () => {
  assert.ok(Math.abs(cps('你好吗', 3000) - 1) < 1e-6);
  assert.equal(cpsLevel(2), 0);
  assert.equal(cpsLevel(8), 1);
  assert.equal(cpsLevel(12), 2);
});

test('searchSentences 中英混合检索', () => {
  assert.equal(searchSentences(S, '你好').length, 1);
  assert.equal(searchSentences(S, 'hello').length, 1);
  assert.equal(searchSentences(S, 'hello', { lang: 'zh' }).length, 0);
  assert.equal(searchSentences(S, '').length, 0);
});

test('stepSentence 边界', () => {
  assert.equal(stepSentence(S, 0, 1), 1);
  assert.equal(stepSentence(S, 1, 1), 1);
  assert.equal(stepSentence(S, 0, -1), 0);
});

test('talkDuration 优先 durationMs', () => {
  assert.equal(talkDuration({ durationMs: 1234, sentences: S }), 1234);
  assert.equal(talkDuration({ sentences: S }), 3000);
});

test('tokenize / headword', () => {
  assert.deepEqual(tokenize(S[0]), ['Hello', 'world']);
  assert.equal(headword('"Hello,"'), 'hello');
});

test('normalize 分类名 → topic slug', () => {
  assert.equal(normalize('Personal growth'), 'personal+growth');
  assert.equal(normalize('Sports & Fitness'), 'sports+and+fitness');
});

test('分类 → talk 并集', () => {
  const cat = { name: 'Relationships', subs: [{ slug: 'love' }, { slug: 'trust' }] };
  const tt = { love: ['a', 'b'], trust: ['b', 'c'], other: ['z'] };
  const talks = [{ slug: 'a' }, { slug: 'b' }, { slug: 'c' }, { slug: 'z' }];
  assert.deepEqual(talksInCategory(cat, tt, talks).map(t => t.slug), ['a', 'b', 'c']);
  assert.deepEqual(talksInTopic('trust', tt, talks).map(t => t.slug), ['b', 'c']);
  assert.deepEqual(talksInCategory({ subs: [{ slug: 'nope' }] }, tt, talks), []);
});

test('relatedTalks 按共同主题排序', () => {
  const talks = [
    { slug: 'main', topics: ['love', 'trust'], speaker: 'X' },
    { slug: 'two', topics: ['love', 'trust'], speaker: 'Y' },
    { slug: 'one', topics: ['love'], speaker: 'Z' },
    { slug: 'none', topics: ['ai'], speaker: 'W' },
  ];
  const r = relatedTalks(talks[0], talks);
  assert.deepEqual(r.map(t => t.slug), ['two', 'one']);
});

test('relatedTalks 无 topic 返回空（交给 fallback）', () => {
  const talks = [{ slug: 'a' }, { slug: 'b', topics: ['love'] }];
  assert.deepEqual(relatedTalks(talks[0], talks), []);
});

test('fallbackRelated 同讲者优先', () => {
  const talks = [{ slug: 'a', speaker: 'X' }, { slug: 'b', speaker: 'Y' }, { slug: 'c', speaker: 'X' }];
  assert.equal(fallbackRelated(talks[0], talks, { limit: 1 })[0].slug, 'c');
});

test('filterTalks 关键词 + 主题', () => {
  const talks = [
    { slug: 'a', title: 'How to love', speaker: 'Ann', topics: ['love'] },
    { slug: 'b', title: 'AI future', speaker: 'Bob', topics: ['ai'] },
  ];
  assert.equal(filterTalks(talks, { query: 'love' }).length, 1);
  assert.equal(filterTalks(talks, { topic: 'ai' }).length, 1);
  assert.equal(filterTalks(talks, { query: 'bob' }).length, 1);
});
