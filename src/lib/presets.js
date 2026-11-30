// Marking rules: ranges of questions with their marks and default question type. Later rules win.
const R = (from, to, pos, neg, type = 'mcq') => ({ from, to, pos, neg, type });

export function buildQuestions(count, rules) {
  const qs = [];
  for (let n = 1; n <= count; n++) {
    const r = [...rules].reverse().find((x) => n >= x.from && n <= x.to) || rules[rules.length - 1] || R(1, count, 4, -1);
    qs.push({ n, type: r.type, pos: +r.pos, neg: +r.neg, answer: null, first: null, changes: 0, visits: 0, time: 0, conf: null, skip: '', skipNote: '', flag: false });
  }
  return qs;
}

export const SKIP_REASONS = [
  ['concept', "Don't know the concept"], ['lengthy', 'Too lengthy'], ['time', 'Running out of time'],
  ['low_conf', 'Not confident'], ['revisit', 'Will come back'], ['misjudged', 'Harder than it looked'],
  ['revision', 'Need to revise this'], ['fatigued', 'Tired'], ['bored', 'Bored'], ['other', 'Other'],
];
export const SKIP_LABEL = Object.fromEntries(SKIP_REASONS);

export const EARLY_REASONS = ['Finished everything', 'Tired', 'Lost motivation', 'Ran out of things I could solve', 'Other'];

export const CONF_LABEL = { high: 'Sure', medium: 'Fairly sure', low: 'Unsure', tukka: 'Tukka' };

export const CAUSES = [['concept', 'Concept gap'], ['calc', 'Calculation slip'], ['misread', 'Misread it'], ['careless', 'Careless'], ['guess', 'Guessed'], ['time', 'Rushed for time']];
export const CAUSE_LABEL = Object.fromEntries(CAUSES);
