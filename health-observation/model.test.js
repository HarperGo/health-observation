const test = require('node:test');
const assert = require('node:assert/strict');
const { modelPrompt, reviewPayload, sample } = require('./observation');
const { generateReview, validateReview } = require('./model');
const expected = require('./examples/expected-review.json');

test('local model request uses the published prompt and returns a cited JSON review', async () => {
  const entries = sample('repeat');
  const prompt = modelPrompt(entries);
  const response = await generateReview(prompt, reviewPayload(entries).history, 'sample-model', async (url, request) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(request.body);
    assert.equal(body.model, 'sample-model');
    assert.equal(body.messages[0].content, prompt);
    assert.ok(prompt.startsWith(require('./prompts/weekly-review')));
    assert.equal(body.format, 'json');
    assert.equal(body.stream, false);
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(expected) } }) };
  });
  assert.deepEqual(response, expected);
});

test('review rejects invented dates and altered diary answers', () => {
  const history = reviewPayload(sample('repeat')).history;
  for (const tamper of [{ date: '2026-12-01' }, { value: '没吃晚饭' }]) {
    const output = structuredClone(expected);
    Object.assign(output.observations[0].evidence[0], tamper);
    assert.throws(() => validateReview(output, history), /Evidence does not match/);
  }
});
