const test = require('node:test');
const assert = require('node:assert/strict');
const { sample, summarize, modelPrompt } = require('./observation');

test('重复共现引用的是晚饭当天与次日夜醒记录', () => {
  const data = summarize(sample('repeat'));
  assert.equal(data.kind, 'repeat');
  assert.equal(data.coverage, 7);
  assert.equal(data.available, 7);
  assert.equal(data.baseline, 20);
  assert.equal(data.prior, 0);
  assert.deepEqual(data.matches.map(({ dinner, wake }) => [dinner, wake]), [
    ['2026-11-23', '2026-11-24'],
    ['2026-11-25', '2026-11-26'],
    ['2026-11-27', '2026-11-28']
  ]);
});

test('单次共现不算重复模式', () => {
  const data = summarize(sample('isolated'));
  assert.equal(data.kind, 'no-pattern');
  assert.equal(data.matches.length, 1);
});

test('缺填不计入配对，也不跨越缺填日期配对', () => {
  const entries = sample('missing');
  const data = summarize(entries);
  assert.equal(data.kind, 'insufficient');
  assert.equal(data.coverage, 3);
  assert.equal(data.available, 2);
  assert.equal(data.missing.length, 4);
  assert.equal(data.matches.length, 1);
  assert.match(modelPrompt(entries), /"kind": "insufficient"/);
});

test('单题跳过保留提交状态，但从对应配对的分母扣除', () => {
  const entries = sample('repeat');
  entries['2026-11-26'].wake = null;
  const data = summarize(entries);
  assert.equal(data.coverage, 7);
  assert.equal(data.available, 6);
  assert.equal(data.matches.length, 2);
  assert.equal(data.kind, 'no-pattern');
});

test('模型材料保留四周历史、上下文，并区分缺填与单题跳过', () => {
  const entries = sample('repeat');
  delete entries['2026-11-02'];
  entries['2026-11-03'].water = null;
  const prompt = modelPrompt(entries);
  const payload = JSON.parse(prompt.split('\n\nInput data:\n')[1]);
  assert.equal(payload.history.length, 28);
  assert.deepEqual(payload.history[0], { date: '2026-11-02', status: '未填写' });
  assert.equal(payload.history[1].answers.water, null);
  assert.match(payload.history.find(entry => entry.date === '2026-11-25').note, /晚饭时间/);
  assert.equal(payload.pairStats.matchedDates.length, 3);
});
