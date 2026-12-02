(function (root) {
  'use strict';

  const weeklyReviewPrompt = typeof module === 'object' && module.exports
    ? require('./prompts/weekly-review') : root.WeeklyReviewPrompt;

  const questions = [
    { id: 'dinner', label: '今天晚饭吃了多少？', options: ['照常', '比平时少', '没吃晚饭'] },
    { id: 'wake', label: '昨晚夜里醒了几次？', options: ['没醒', '1 次', '2 次及以上'] },
    { id: 'water', label: '今天喝水和平时比怎么样？', options: ['差不多', '比平时少', '比平时多'] },
    { id: 'walk', label: '今天走路大概多久？', options: ['没走', '不到 20 分钟', '20 分钟或更久'] }
  ];
  const scenarios = {
    repeat: '重复共现',
    isolated: '偶发波动',
    missing: '多日缺填'
  };
  const dates = Array.from({ length: 28 }, (_, index) =>
    new Date(Date.UTC(2026, 10, 2 + index)).toISOString().slice(0, 10)
  );
  const currentWeek = dates.slice(-7);
  const shortDate = date => date.slice(5).replace('-', '/');

  function sample(scenario) {
    if (!Object.hasOwn(scenarios, scenario)) throw new Error('未知场景');
    const entries = {};
    dates.forEach((date, index) => {
      if (scenario === 'missing' && index >= 23 && index <= 26) return;
      const smallerDinner = scenario === 'repeat' ? [21, 23, 25].includes(index) : index === 21;
      // Night waking belongs to the following day's answer.
      const moreWaking = scenario === 'repeat' ? [22, 24, 26].includes(index) : index === 22;
      entries[date] = {
        dinner: smallerDinner ? 1 : 0,
        wake: moreWaking ? 2 : index % 4 === 0 ? 1 : 0,
        water: index % 5 === 0 ? 1 : 0,
        walk: index % 3 === 0 ? 1 : 2,
        note: scenario === 'repeat' && index === 23 ? '这几天晚饭时间比平常晚。' : ''
      };
    });
    return entries;
  }

  function reviewDates(endDate) {
    const last = new Date(endDate + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || !Number.isFinite(last.valueOf())
        || last.toISOString().slice(0, 10) !== endDate) {
      throw new Error('日期必须是有效的 YYYY-MM-DD');
    }
    return Array.from({ length: 28 }, (_, index) =>
      new Date(last.valueOf() - (27 - index) * 86400000).toISOString().slice(0, 10)
    );
  }

  function summarize(entries, week = currentWeek, historyDates = dates) {
    const coverage = week.filter(date => entries[date]).length;
    const weekPairs = [];
    const baselinePairs = [];
    for (let index = 1; index < historyDates.length; index += 1) {
      const dinner = historyDates[index - 1];
      const wake = historyDates[index];
      const amount = entries[dinner]?.dinner;
      const awakenings = entries[wake]?.wake;
      if (![0, 1, 2].includes(amount) || ![0, 1, 2].includes(awakenings)) continue;
      const pair = { dinner, wake, matches: amount > 0 && awakenings === 2 };
      (week.includes(wake) ? weekPairs : baselinePairs).push(pair);
    }
    const matches = weekPairs.filter(pair => pair.matches);
    const prior = baselinePairs.filter(pair => pair.matches).length;
    const kind = weekPairs.length < 5 || baselinePairs.length < 10 ? 'insufficient'
      : matches.length >= 3 && matches.length / weekPairs.length > prior / baselinePairs.length ? 'repeat'
      : 'no-pattern';
    return { coverage, missing: week.filter(date => !entries[date]), available: weekPairs.length,
      baseline: baselinePairs.length, prior, matches, kind };
  }

  function reviewPayload(entries, endDate = dates.at(-1)) {
    const historyDates = reviewDates(endDate);
    const week = historyDates.slice(-7);
    const { coverage, missing, available, baseline, prior, matches, kind } = summarize(entries, week, historyDates);
    const matchedDates = matches.map(({ dinner, wake }) => ({
      dinner: { date: dinner, answer: questions[0].options[entries[dinner].dinner] },
      wake: { date: wake, answer: questions[1].options[entries[wake].wake] }
    }));
    const history = historyDates.map(date => {
      const entry = entries[date];
      if (!entry) return { date, status: '未填写' };
      const answers = Object.fromEntries(questions.map(({ id, options }) => [
        id, options[entry[id]] ?? null
      ]));
      return { date, status: '已填写', answers, note: entry.note || null };
    });
    return {
      week,
      fields: Object.fromEntries(questions.map(({ id, label }) => [id, label])),
      pairStats: { coverage, missing, available, baseline, prior, matchedDates, kind },
      history
    };
  }

  function modelPrompt(entries, endDate) {
    return weeklyReviewPrompt + '\n\nInput data:\n' + JSON.stringify(reviewPayload(entries, endDate), null, 2);
  }

  const api = { questions, scenarios, dates, currentWeek, shortDate, sample, summarize, reviewDates, reviewPayload, modelPrompt };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Observation = api;
}(typeof window === 'object' ? window : globalThis));
