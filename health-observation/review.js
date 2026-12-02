'use strict';

const { readFileSync } = require('node:fs');
const { questions, dates, sample, reviewDates, reviewPayload, modelPrompt } = require('./observation');
const { generateReview } = require('./model');

const usage = [
  'node review.js demo [repeat|isolated|missing]',
  'node review.js sample [repeat|isolated|missing]',
  'node review.js report <答卷.json> [周末日期 YYYY-MM-DD]',
  'node review.js prompt <答卷.json> [周末日期 YYYY-MM-DD]',
  'node review.js ai <答卷.json> [周末日期 YYYY-MM-DD]',
  'node review.js ai-demo [repeat|isolated|missing]',
  'node review.js entry <答卷.json> <日期 YYYY-MM-DD>'
].join('\n');

function readEntries(file) {
  const entries = JSON.parse(readFileSync(file, 'utf8'));
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    throw new Error('答卷应为以日期为键的 JSON 对象');
  }
  for (const [date, answer] of Object.entries(entries)) {
    reviewDates(date);
    if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
      throw new Error(date + ' 的答卷必须是对象。缺填时省略该日期');
    }
    for (const [field, value] of Object.entries(answer)) {
      if (field === 'note' && (typeof value === 'string' || value === null)) continue;
      const question = questions.find(question => question.id === field);
      if (question && (value === null ||
          (Number.isInteger(value) && value >= 0 && value < question.options.length))) continue;
      throw new Error(date + ' 的字段 ' + field + ' 或选项值无效');
    }
  }
  return entries;
}

function report(entries, endDate) {
  const { week, pairStats: stats } = reviewPayload(entries, endDate);
  const verdicts = {
    repeat: '晚饭减少与随后一晚夜醒反复共现',
    insufficient: '可比较的记录不足',
    'no-pattern': '本周缺少重复共现的证据'
  };
  return [
    week[0] + ' 至 ' + week.at(-1),
    verdicts[stats.kind],
    '已填 ' + stats.coverage + '/7 天',
    '本周共现 ' + stats.matchedDates.length + '/' + stats.available + ' 晚，前三周 ' + stats.prior + '/' + stats.baseline + ' 晚',
    ...(stats.missing.length ? ['缺填日期 ' + stats.missing.join('、')] : []),
    ...stats.matchedDates.map(({ dinner, wake }) =>
      '- ' + dinner.date + ' 晚饭「' + dinner.answer + '」 → ' + wake.date + ' 填写「夜里醒了 ' + wake.answer + '」')
  ].join('\n');
}

async function ai(entries, endDate) {
  const { history } = reviewPayload(entries, endDate);
  const report = await generateReview(modelPrompt(entries, endDate), history, process.env.HEALTH_OBSERVATION_MODEL);
  return JSON.stringify(report, null, 2);
}

async function main([command, input, date, ...extra]) {
  if (!command || command === '--help') return usage;
  if (extra.length) throw new Error('参数过多');
  if (['demo', 'sample', 'ai-demo'].includes(command)) {
    if (date) throw new Error('示例命令仅接受场景名称');
    const entries = sample(input ?? 'repeat');
    if (command === 'ai-demo') return ai(entries, dates.at(-1));
    return command === 'sample' ? JSON.stringify(entries, null, 2) : report(entries, dates.at(-1));
  }
  if (!['entry', 'report', 'prompt', 'ai'].includes(command) || !input) throw new Error(usage);
  const entries = readEntries(input);
  const endDate = date ?? Object.keys(entries).sort().at(-1);
  if (command === 'entry') {
    if (!date) throw new Error('查阅答卷需要指定日期');
    const entry = reviewPayload(entries, date).history.at(-1);
    return JSON.stringify(entry, null, 2);
  }
  if (!endDate) throw new Error('空答卷文件需要指定回顾结束日期');
  if (command === 'ai') return ai(entries, endDate);
  return command === 'prompt' ? modelPrompt(entries, endDate) : report(entries, endDate);
}

main(process.argv.slice(2)).then(output => console.log(output)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
