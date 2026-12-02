'use strict';

const { questions, dates, shortDate, sample, summarize, modelPrompt, reviewDates } = window.Observation;
const scenarioSelect = document.querySelector('#scenario');
const form = document.querySelector('#form');
const answerDate = document.querySelector('#answer-date');
const status = document.querySelector('#status');
const views = [...document.querySelectorAll('[data-view]')];
const entriesByScenario = {};
const endDateInput = document.querySelector('#end-date');
const runReview = document.querySelector('#run-review');
const aiStatus = document.querySelector('#ai-status');
const resetButton = document.querySelector('#reset');
const submitButton = form.querySelector('[type="submit"]');
let journal = null;
let serverMode = false;
let endDate = dates.at(-1);

async function requestJournal(action = '', body) {
  const response = await fetch('api/journals/' + scenarioSelect.value + action, body ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  } : undefined);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? '请求失败');
  return result;
}

function setBusy(busy) {
  for (const control of [scenarioSelect, endDateInput, answerDate, runReview, submitButton, resetButton]) {
    control.disabled = busy;
  }
}

function activeEntries() {
  if (journal) return journal.entries;
  const key = scenarioSelect.value;
  entriesByScenario[key] ||= sample(key);
  return entriesByScenario[key];
}

function renderAI() {
  if (!journal) return;
  const saved = journal.reviews[endDate];
  const target = document.querySelector('#ai-review');
  target.replaceChildren();
  const canPreview = scenarioSelect.value === 'repeat' &&
    modelPrompt(journal.entries, endDate) === modelPrompt(sample('repeat'));
  runReview.textContent = journal.modelAvailable ? '生成 AI 回顾' : '查看参考回顾';
  runReview.hidden = !journal.modelAvailable && !canPreview;
  aiStatus.textContent = journal.modelAvailable || canPreview || saved ? '' : '配置本地模型后可在此生成 AI 回顾。';
  if (!saved) return;
  const { report } = saved;
  const card = element('article', '', 'finding');
  card.append(element('h3', saved.source === 'reference' ? '参考回顾 · 手工示例' : 'AI 回顾 · ' + saved.model));
  card.append(element('p', report.summary));
  for (const observation of report.observations) {
    const row = element('div', '', 'evidence');
    for (const item of observation.evidence) {
      const label = questions.find(({ id }) => id === item.field)?.label ?? '生活备注';
      const button = element('button', shortDate(item.date) + ' · ' + label);
      button.addEventListener('click', () => openEntry(item.date));
      row.append(button);
    }
    card.append(element('h4', observation.finding), row,
      element('p', '可能的解释 · ' + observation.hypothesis),
      element('p', '后续观察 · ' + observation.follow_up));
  }
  for (const limitation of report.limitations) card.append(element('p', limitation, 'muted'));
  target.append(card);
}

function showView(id) {
  views.forEach(button => {
    const active = button.dataset.view === id;
    button.setAttribute('aria-pressed', String(active));
    document.getElementById(button.dataset.view).hidden = !active;
  });
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function renderReport() {
  const entries = activeEntries();
  const windowDates = reviewDates(endDate);
  const week = windowDates.slice(-7);
  const data = summarize(entries, week, windowDates);
  document.querySelector('#review-window').textContent = shortDate(week[0]) + ' – ' + shortDate(endDate) + ' · 规则统计';
  const report = document.querySelector('#report-content');
  const headline = {
    repeat: '晚饭减少与随后一晚夜醒反复共现',
    insufficient: '可比较的记录不足',
    'no-pattern': '本周缺少重复共现的证据'
  };
  const card = element('article', '', 'finding');
  card.append(element('h3', headline[data.kind]));
  card.append(element('p', `已填 ${data.coverage}/7 天 · 可配对 ${data.available} 晚 · 前三周可配对 ${data.baseline} 晚`, 'muted'));
  card.append(element('p', `本周记录到 ${data.matches.length} 晚同时出现晚饭减少和随后一晚夜醒至少两次；前三周为 ${data.prior} 晚。`));
  if (data.missing.length) {
    card.append(element('p', `未填日期 ${data.missing.map(shortDate).join('、')}。这些日期没有计入配对。`, 'muted'));
  }
  for (const { dinner, wake } of data.matches) {
    const row = element('div', '', 'evidence');
    for (const [date, label] of [[dinner, '晚饭记录'], [wake, '夜醒记录']]) {
      const button = element('button', `${shortDate(date)} ${label}`);
      button.addEventListener('click', () => openEntry(date));
      row.append(button);
    }
    card.append(row);
  }
  if (data.kind === 'repeat') {
    card.append(element('p', '可以问问她，这几天晚饭时间、睡觉时间或日常安排有没有变化？', 'followup'));
  }
  report.replaceChildren(card);
  document.querySelector('#prompt').value = modelPrompt(entries, endDate);
  renderAI();
}

function renderTimeline() {
  const entries = activeEntries();
  const list = document.querySelector('#entries');
  list.replaceChildren();
  for (const date of reviewDates(endDate).reverse()) {
    const entry = entries[date];
    const row = document.createElement('details');
    row.id = `entry-${date}`;
    row.append(element('summary', `${shortDate(date)} · ${entry ? '已记录' : '未填写'}`));
    const body = element('div', '', 'entry-body');
    if (entry) {
      const answers = document.createElement('dl');
      for (const question of questions) {
        answers.append(element('dt', question.label),
          element('dd', question.options[entry[question.id]] ?? '跳过'));
      }
      body.append(answers);
      if (entry.note) body.append(element('p', entry.note, 'note'));
    } else {
      body.append(element('p', '这一天没有答卷。'));
    }
    row.append(body);
    list.append(row);
  }
}

function openEntry(date) {
  showView('timeline');
  const entry = document.getElementById(`entry-${date}`);
  entry.open = true;
  entry.querySelector('summary').focus();
}

function loadForm() {
  const entry = activeEntries()[answerDate.value];
  for (const question of questions) {
    const value = entry?.[question.id] ?? '';
    form.querySelectorAll(`[name="${question.id}"]`).forEach(input => {
      input.checked = input.value === String(value);
    });
  }
  form.elements.note.value = entry?.note ?? '';
  status.textContent = '';
}

for (const question of questions) {
  const group = document.createElement('fieldset');
  group.append(element('legend', question.label));
  const choices = element('div', '', 'choices');
  [...question.options, '跳过'].forEach((text, index) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = question.id;
    input.value = index === question.options.length ? '' : String(index);
    label.append(input, element('span', text));
    choices.append(label);
  });
  group.append(choices);
  document.querySelector('#questions').append(group);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const data = new FormData(form);
  const entry = { note: data.get('note').trim() };
  for (const question of questions) {
    const value = data.get(question.id);
    entry[question.id] = value ? Number(value) : null;
  }
  if (!entry.note && questions.every(question => entry[question.id] === null)) {
    status.textContent = '请至少记录一项，再保存。';
    return;
  }
  const savedDate = answerDate.value;
  if (serverMode) {
    setBusy(true);
    try {
      journal = { ...journal, ...await requestJournal('/answers', { date: savedDate, answer: entry }) };
    } catch (error) {
      status.textContent = '保存失败 · ' + error.message;
      return;
    } finally {
      setBusy(false);
    }
  } else {
    activeEntries()[savedDate] = entry;
  }
  renderReport();
  renderTimeline();
  status.replaceChildren(document.createTextNode(`${shortDate(answerDate.value)} 已保存。 `));
  const link = element('button', '查看答卷');
  link.addEventListener('click', () => openEntry(savedDate));
  status.append(link);
});

function refresh() {
  renderReport();
  renderTimeline();
  loadForm();
}

function updateDateChoices() {
  const windowDates = reviewDates(endDate);
  answerDate.replaceChildren(...windowDates.slice(-7).reverse().map(date => new Option(shortDate(date), date)));
  endDateInput.value = endDate;
  document.querySelector('#end-date-label').hidden = scenarioSelect.value !== 'local';
  resetButton.hidden = scenarioSelect.value === 'local';
  document.querySelector('#fill-hint').textContent = scenarioSelect.value === 'local'
    ? '选择日期，保存后可以在时间线查看。' : '选择演示日期，提交后可以在时间线查看。请使用虚构内容。';
  refresh();
}

async function changeJournal() {
  if (serverMode) journal = await requestJournal();
  endDate = journal?.defaultEnd ?? dates.at(-1);
  updateDateChoices();
}

resetButton.addEventListener('click', async () => {
  setBusy(true);
  try {
    if (serverMode) journal = { ...journal, ...await requestJournal('/reset', {}) };
    else entriesByScenario[scenarioSelect.value] = sample(scenarioSelect.value);
    refresh();
    status.textContent = '已恢复本场景的示例数据。';
  } catch (error) {
    status.textContent = '恢复失败 · ' + error.message;
  } finally {
    setBusy(false);
  }
});
let loadedScenario = scenarioSelect.value;
scenarioSelect.addEventListener('change', async () => {
  setBusy(true);
  try {
    await changeJournal();
    loadedScenario = scenarioSelect.value;
  } catch (error) {
    scenarioSelect.value = loadedScenario;
    aiStatus.textContent = '加载失败 · ' + error.message;
  } finally {
    setBusy(false);
  }
});
endDateInput.addEventListener('change', () => {
  if (!endDateInput.value) {
    endDateInput.value = endDate;
    return;
  }
  endDate = endDateInput.value;
  updateDateChoices();
});
runReview.addEventListener('click', async () => {
  setBusy(true);
  aiStatus.textContent = '正在生成回顾…';
  try {
    journal.reviews[endDate] = await requestJournal('/reviews', { date: endDate });
    renderAI();
  } catch (error) {
    aiStatus.textContent = '生成失败 · ' + error.message;
  } finally {
    setBusy(false);
  }
});
answerDate.addEventListener('change', loadForm);
views.forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
updateDateChoices();
showView('report');

async function connectLocalServer() {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return;
  setBusy(true);
  try {
    journal = await requestJournal();
    serverMode = true;
    document.querySelector('#app-mode').textContent = '本地应用';
    document.querySelector('#storage-hint').textContent = '家庭健康观察 · 答卷和回顾保存在本机';
    document.querySelector('#ai-panel').hidden = false;
    scenarioSelect.add(new Option('我的本地记录', 'local'));
    updateDateChoices();
  } catch {
    // Static hosting can serve the same page without the local API.
  } finally {
    setBusy(false);
  }
}
connectLocalServer();
