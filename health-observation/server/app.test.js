const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createApp } = require('./index');
const reference = require('../examples/expected-review.json');

async function start(app) {
  await new Promise((resolve, reject) => {
    app.once('error', reject);
    app.listen(0, '127.0.0.1', resolve);
  });
  return 'http://127.0.0.1:' + app.address().port;
}

function stop(app) {
  return new Promise(resolve => app.close(resolve));
}

function post(url, body) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

test('HTTP app saves answers and checked model reviews across restarts', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'health-observation-'));
  let app = createApp({
    directory,
    model: 'test-model',
    runModel: async (prompt, history, model) => {
      assert.equal(model, 'test-model');
      assert.match(prompt, /Input data:/);
      assert.equal(history.length, 28);
      return reference;
    }
  });
  t.after(async () => {
    await stop(app);
    await rm(directory, { recursive: true, force: true });
  });
  let url = await start(app);
  assert.match(await (await fetch(url)).text(), /生成 AI 回顾/);
  const path = '/api/journals/repeat';
  const date = '2026-11-29';

  const response = await post(url + path + '/reviews', { date });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).source, 'ollama');

  const localPath = '/api/journals/local';
  assert.equal((await post(url + localPath + '/answers', { date, answer: { dinner: 9 } })).status, 400);
  assert.equal((await post(url + localPath + '/answers', { date, answer: { dinner: 0, note: 'Test note' } })).status, 200);
  assert.equal((await fetch(url + '/private/journals.json')).status, 404);

  await stop(app);
  app = createApp({ directory, model: '' });
  url = await start(app);
  const entries = await (await fetch(url + localPath)).json();
  assert.equal(entries.entries[date].note, 'Test note');
  const saved = await (await fetch(url + path)).json();
  assert.deepEqual(saved.reviews[date].report, reference);

  const edited = await post(url + path + '/answers', { date: '2026-11-23', answer: { dinner: 0 } });
  assert.deepEqual((await edited.json()).reviews, {});
  assert.equal((await post(url + path + '/reviews', { date })).status, 503);
  await post(url + path + '/reset', {});
  assert.equal((await (await post(url + path + '/reviews', { date })).json()).source, 'reference');
});
