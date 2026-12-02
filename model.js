'use strict';

function validateReview(report, history) {
  const isText = value => typeof value === 'string' && value.trim().length > 0;
  if (!isText(report?.summary) || !Array.isArray(report.observations)
      || report.observations.length > 2 || !Array.isArray(report.limitations)
      || !report.limitations.every(isText)) throw new Error('Invalid review structure');
  const byDate = new Map(history.map(entry => [entry.date, entry]));
  for (const observation of report.observations) {
    if (!isText(observation?.finding) || !isText(observation.hypothesis)
        || !isText(observation.follow_up) || !Array.isArray(observation.evidence)
        || !observation.evidence.length) throw new Error('Invalid observation structure');
    for (const item of observation.evidence) {
      const entry = byDate.get(item?.date);
      const actual = item?.field === 'note' ? entry?.note : entry?.answers?.[item?.field];
      if (!isText(item?.value) || actual !== item.value) {
        throw new Error('Evidence does not match the diary: ' + item?.date + ' ' + item?.field);
      }
    }
  }
  return report;
}

async function generateReview(prompt, history, model, send = fetch) {
  if (!model?.trim()) throw new Error('Set HEALTH_OBSERVATION_MODEL to an installed local Ollama model.');
  const response = await send('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      format: 'json',
      stream: false,
      options: { temperature: 0 }
    }),
    signal: AbortSignal.timeout(120000)
  });
  const result = await response.json();
  if (!response.ok) throw new Error('Ollama request failed: ' + (result.error ?? response.status));
  if (typeof result.message?.content !== 'string') throw new Error('Ollama returned no review text');
  return validateReview(JSON.parse(result.message.content), history);
}

module.exports = { validateReview, generateReview };
