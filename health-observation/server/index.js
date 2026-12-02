'use strict';

const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { dates, scenarios, questions, sample, reviewDates, reviewPayload, modelPrompt } = require('../observation');
const { generateReview, validateReview } = require('../model');
const reference = require('../examples/expected-review.json');
const { openStore } = require('./store');

const project = join(__dirname, '..');
const assets = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/case.html': 'case.html',
  '/app.js': 'app.js',
  '/style.css': 'style.css',
  '/observation.js': 'observation.js',
  '/prompts/weekly-review.js': 'prompts/weekly-review.js',
  '/mobile.png': 'mobile.png',
  '/report.png': 'report.png',
  '/timeline.png': 'timeline.png'
};
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', png: 'image/png' };

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
    throw new RequestError(415, 'Please send JSON.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 4096) chunks.push(chunk);
  }
  if (size > 4096) throw new RequestError(413, 'The request is too large.');
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new RequestError(400, 'Invalid JSON object.');
  }
}

function cleanAnswer(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RequestError(400, 'Invalid answer.');
  const answer = { note: typeof input.note === 'string' ? input.note.trim() : '' };
  if (answer.note.length > 200) throw new RequestError(400, 'Notes can contain at most 200 characters.');
  for (const { id, options } of questions) {
    const value = input[id] ?? null;
    if (value !== null && (!Number.isInteger(value) || value < 0 || value >= options.length)) {
      throw new RequestError(400, 'Invalid answer for ' + id);
    }
    answer[id] = value;
  }
  if (!answer.note && questions.every(({ id }) => answer[id] === null)) {
    throw new RequestError(400, 'At least one answer or note is required.');
  }
  return answer;
}

function localDate() {
  const now = new Date();
  return new Date(now.valueOf() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function createApp({ directory = join(project, 'private'), model = process.env.HEALTH_OBSERVATION_MODEL?.trim(),
  runModel = generateReview } = {}) {
  const store = openStore(directory);

  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      // The loopback host check also protects the local journal from browser DNS rebinding.
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host ?? '')) {
        throw new RequestError(403, 'Use the local loopback address.');
      }
      const url = new URL(request.url, 'http://localhost');
      const { pathname } = url;
      if (request.method === 'GET' && Object.hasOwn(assets, pathname)) {
        const asset = assets[pathname];
        response.writeHead(200, { 'Content-Type': types[asset.split('.').at(-1)] });
        response.end(readFileSync(join(project, asset)));
        return;
      }
      const route = /^\/api\/journals\/(repeat|isolated|missing|local)(?:\/(answers|reviews|reset))?$/.exec(pathname);
      if (!route) throw new RequestError(404, 'Page not found.');
      const [, id, action] = route;
      if (request.method === 'GET' && !action) {
        const journal = store.read(id);
        sendJson(response, 200, { ...journal, modelAvailable: Boolean(model), defaultEnd: id === 'local' ? localDate() : dates.at(-1) });
        return;
      }
      if (request.method !== 'POST' || !action) throw new RequestError(405, 'Method not allowed.');
      if (request.headers.origin && request.headers.origin !== 'http://' + request.headers.host) {
        throw new RequestError(403, 'Use the local app to change the journal.');
      }
      const body = await readJson(request);
      const journal = store.read(id);
      if (action === 'reset') {
        if (!Object.hasOwn(scenarios, id)) throw new RequestError(400, 'Only sample scenarios can be reset.');
        sendJson(response, 200, store.update(id, { entries: sample(id), revision: journal.revision + 1, reviews: {} }));
        return;
      }

      try { reviewDates(body.date); } catch { throw new RequestError(400, 'Use a valid YYYY-MM-DD date.'); }
      if (action === 'answers') {
        const entries = { ...journal.entries, [body.date]: cleanAnswer(body.answer) };
        const reviews = Object.fromEntries(Object.entries(journal.reviews).filter(([date]) => !reviewDates(date).includes(body.date)));
        sendJson(response, 200, store.update(id, { entries, revision: journal.revision + 1, reviews }));
        return;
      }

      const payload = reviewPayload(journal.entries, body.date);
      if (!payload.pairStats.coverage) throw new RequestError(422, 'There are no submitted answers this week.');
      const source = model ? 'ollama' : 'reference';
      if (!model && (id !== 'repeat' || body.date !== dates.at(-1) ||
          JSON.stringify(payload) !== JSON.stringify(reviewPayload(sample('repeat'))))) {
        throw new RequestError(503, 'Configure a local Ollama model to review this journal.');
      }
      let report;
      try {
        report = model ? await runModel(modelPrompt(journal.entries, body.date), payload.history, model) : reference;
        validateReview(report, payload.history);
      } catch {
        throw new RequestError(502, 'The model did not return a valid review. Check the local model and try again.');
      }
      const latest = store.read(id);
      if (latest.revision !== journal.revision) throw new RequestError(409, 'Answers changed during review. Generate it again.');
      const review = { source, ...(model ? { model } : {}), report };
      const reviews = { ...latest.reviews, [body.date]: review };
      store.update(id, { ...latest, reviews });
      sendJson(response, 200, review);
    } catch (error) {
      if (!(error instanceof RequestError)) console.error(error.message);
      sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'The local server could not complete the request.' });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createApp();
  server.listen(port, '127.0.0.1', () => console.log('Health Observation at http://127.0.0.1:' + server.address().port));
}

module.exports = { createApp };
