// Exam patterns. Each preset lists its sections in order; question numbers run on across sections.
// A section with `minutes` has its own timer and locks when it ends (CAT, bank exams, GRE...).
// Sections without minutes share the overall timer and can be revisited freely (JEE, NEET...).
// `checked` = when the pattern was last checked against official/major sources. Patterns change; users can edit everything.
const S = (name, count, minutes) => (minutes ? { name, count, minutes } : { name, count });
const R = (from, to, pos, neg, type = 'mcq') => ({ from, to, pos, neg, type });

export const BUILT_IN = [
  { id: 'jee-main', name: 'JEE Main (B.E./B.Tech)', group: 'Engineering', minutes: 180, negMcqOnly: false, checked: '2026-11',
    sections: [S('Physics', 25), S('Chemistry', 25), S('Mathematics', 25)],
    rules: [R(1, 20, 4, -1), R(21, 25, 4, -1, 'nat'), R(26, 45, 4, -1), R(46, 50, 4, -1, 'nat'), R(51, 70, 4, -1), R(71, 75, 4, -1, 'nat')] },
  { id: 'jee-adv', name: 'JEE Advanced (one paper, template)', group: 'Engineering', minutes: 180, negMcqOnly: false, checked: '2026-11',
    note: 'The pattern changes every year. Set the marks and question types to match your paper.',
    sections: [S('Physics', 17), S('Chemistry', 17), S('Mathematics', 17)], rules: [R(1, 51, 3, -1)] },
  { id: 'gate', name: 'GATE (any paper)', group: 'Engineering', minutes: 180, negMcqOnly: true, checked: '2026-11',
    note: 'No negative marks for MSQ and numeric questions. Switch a question\'s type during the test.',
    sections: [S('General Aptitude', 10), S('Technical', 55)],
    rules: [R(1, 5, 1, -1 / 3), R(6, 10, 2, -2 / 3), R(11, 35, 1, -1 / 3), R(36, 65, 2, -2 / 3)] },
  { id: 'neet', name: 'NEET UG', group: 'Medical', minutes: 180, negMcqOnly: false, checked: '2026-11',
    sections: [S('Physics', 45), S('Chemistry', 45), S('Botany', 45), S('Zoology', 45)], rules: [R(1, 180, 4, -1)] },
  { id: 'cuet', name: 'CUET UG (one subject paper)', group: 'University', minutes: 60, negMcqOnly: false, checked: '2026-11',
    sections: [S('Subject', 50)], rules: [R(1, 50, 5, -1)] },
  { id: 'cat', name: 'CAT', group: 'Management', minutes: 120, negMcqOnly: true, checked: '2026-11',
    note: 'TITA (type-in) questions have no negative marks: mark them as Numeric.',
    sections: [S('VARC', 24, 40), S('DILR', 22, 40), S('Quant', 22, 40)], rules: [R(1, 68, 3, -1)] },
  { id: 'gmat', name: 'GMAT Focus', group: 'Management', minutes: 135, negMcqOnly: false, checked: '2026-11',
    note: 'The real test is adaptive and scaled. Here you get raw right/wrong counts.',
    sections: [S('Quantitative', 21, 45), S('Verbal', 23, 45), S('Data Insights', 20, 45)], rules: [R(1, 64, 1, 0)] },
  { id: 'upsc-gs', name: 'UPSC Prelims, GS Paper I', group: 'Government jobs', minutes: 120, negMcqOnly: false, checked: '2026-11',
    sections: [S('General Studies', 100)], rules: [R(1, 100, 2, -2 / 3)] },
  { id: 'upsc-csat', name: 'UPSC Prelims, CSAT', group: 'Government jobs', minutes: 120, negMcqOnly: false, checked: '2026-11',
    sections: [S('CSAT', 80)], rules: [R(1, 80, 2.5, -2.5 / 3)] },
  { id: 'ssc-cgl', name: 'SSC CGL Tier 1', group: 'Government jobs', minutes: 60, negMcqOnly: false, checked: '2026-11',
    sections: [S('Reasoning', 25), S('General Awareness', 25), S('Quant', 25), S('English', 25)], rules: [R(1, 100, 2, -0.5)] },
  { id: 'ibps-po', name: 'IBPS PO Prelims', group: 'Banking', minutes: 60, negMcqOnly: false, checked: '2026-11',
    note: 'Revised in 2025: Reasoning carries 40 marks and Quant 30, so marks per question differ by section.',
    sections: [S('Reasoning', 35, 20), S('English', 30, 20), S('Quant', 35, 20)],
    rules: [R(1, 35, 40 / 35, -10 / 35), R(36, 65, 1, -0.25), R(66, 100, 30 / 35, -7.5 / 35)] },
  { id: 'sbi-po', name: 'SBI PO Prelims', group: 'Banking', minutes: 60, negMcqOnly: false, checked: '2026-11',
    sections: [S('English', 40, 20), S('Quant', 30, 20), S('Reasoning', 30, 20)], rules: [R(1, 100, 1, -0.25)] },
  { id: 'gre', name: 'GRE General (Verbal + Quant)', group: 'Study abroad', minutes: 88, negMcqOnly: false, checked: '2026-11',
    note: 'The real test is section-adaptive and scaled. Here you get raw right/wrong counts.',
    sections: [S('Verbal 1', 12, 18), S('Quant 1', 12, 21), S('Verbal 2', 15, 23), S('Quant 2', 15, 26)], rules: [R(1, 54, 1, 0)] },
  { id: 'sat', name: 'SAT (digital)', group: 'Study abroad', minutes: 134, negMcqOnly: false, checked: '2026-11',
    note: 'About a quarter of Math questions are typed answers: mark them as Numeric.',
    sections: [S('Reading & Writing 1', 27, 32), S('Reading & Writing 2', 27, 32), S('Math 1', 22, 35), S('Math 2', 22, 35)], rules: [R(1, 98, 1, 0)] },
  { id: 'custom', name: 'Custom', group: 'Other', minutes: 60, negMcqOnly: false,
    sections: [S('Section 1', 30)], rules: [R(1, 30, 4, -1)] },
];

// Subject suggestions for tagging. Sections already act as subjects for most exams; these cover single-section papers and GATE branches.
const GA = ['Verbal Aptitude', 'Quantitative Aptitude', 'Analytical Aptitude', 'Spatial Aptitude'];
export const GATE_BRANCHES = {
  ME: ['Engineering Mathematics', 'Engineering Mechanics', 'Mechanics of Materials', 'Theory of Machines', 'Vibrations', 'Machine Design', 'Fluid Mechanics', 'Heat Transfer', 'Thermodynamics', 'Applications (Power, IC Engines, RAC)', 'Engineering Materials', 'Casting, Forming & Joining', 'Machining', 'Metrology & Inspection', 'Computer Integrated Manufacturing', 'Production Planning & Control', 'Inventory Control', 'Operations Research'],
  CE: ['Engineering Mathematics', 'Engineering Mechanics', 'Solid Mechanics', 'Structural Analysis', 'Construction Materials & Management', 'Concrete Structures', 'Steel Structures', 'Soil Mechanics', 'Foundation Engineering', 'Fluid Mechanics', 'Hydraulics', 'Hydrology & Irrigation', 'Environmental Engineering', 'Transportation Engineering', 'Geomatics'],
  EE: ['Engineering Mathematics', 'Electric Circuits', 'Electromagnetic Fields', 'Signals & Systems', 'Electrical Machines', 'Power Systems', 'Control Systems', 'Measurements', 'Analog & Digital Electronics', 'Power Electronics'],
  EC: ['Engineering Mathematics', 'Networks', 'Signals & Systems', 'Electronic Devices', 'Analog Circuits', 'Digital Circuits', 'Control Systems', 'Communications', 'Electromagnetics'],
  CS: ['Engineering Mathematics', 'Discrete Mathematics', 'Digital Logic', 'Computer Organization & Architecture', 'Programming & Data Structures', 'Algorithms', 'Theory of Computation', 'Compiler Design', 'Operating Systems', 'Databases', 'Computer Networks'],
};
export const gateSubjects = (b) => [...GA, ...(GATE_BRANCHES[b] || [])];
export const SUBJECTS = {
  'upsc-gs': ['History', 'Art & Culture', 'Geography', 'Polity & Governance', 'Economy', 'Environment & Ecology', 'Science & Technology', 'Current Affairs'],
  'upsc-csat': ['Comprehension', 'Logical Reasoning', 'Quantitative Aptitude', 'Data Interpretation'],
  cuet: [],
};

export const GROUPS = ['Engineering', 'Medical', 'Management', 'Government jobs', 'Banking', 'University', 'Study abroad', 'Mine', 'Other'];

// Turn section counts into question ranges: [{ name, from, to, minutes? }]
export function withRanges(sections) {
  let n = 1;
  return sections.map((s) => {
    const r = { name: s.name, from: n, to: n + s.count - 1 };
    if (s.minutes) r.minutes = s.minutes;
    n += s.count;
    return r;
  });
}

export const totalCount = (sections) => sections.reduce((t, s) => t + s.count, 0);

// Validate a preset coming from a file or the network. Returns a clean copy or throws.
export function cleanPreset(p) {
  const fail = (m) => { throw new Error(`Not a valid preset: ${m}`); };
  if (!p || typeof p !== 'object') fail('empty');
  const name = String(p.name || '').trim().slice(0, 60);
  if (!name) fail('missing name');
  if (!Array.isArray(p.sections) || !p.sections.length || p.sections.length > 20) fail('sections');
  const sections = p.sections.map((s) => {
    const count = Math.round(+s.count);
    if (!(count >= 1 && count <= 300)) fail('section size');
    const out = { name: String(s.name || 'Section').slice(0, 40), count };
    if (+s.minutes > 0) out.minutes = Math.min(600, +s.minutes);
    return out;
  });
  const total = totalCount(sections);
  if (total > 400) fail('too many questions');
  const rules = (Array.isArray(p.rules) ? p.rules : []).slice(0, 60).map((r) => ({
    from: Math.max(1, Math.round(+r.from) || 1), to: Math.min(total, Math.round(+r.to) || total),
    pos: Number.isFinite(+r.pos) ? +r.pos : 1, neg: Number.isFinite(+r.neg) ? Math.min(0, +r.neg) : 0,
    type: ['mcq', 'msq', 'nat'].includes(r.type) ? r.type : 'mcq',
  }));
  const timed = sections.every((s) => s.minutes);
  return {
    id: String(p.id || '').startsWith('my-') ? String(p.id).slice(0, 60) : `my-${Date.now().toString(36)}`,
    name, group: 'Mine', negMcqOnly: !!p.negMcqOnly, note: p.note ? String(p.note).slice(0, 200) : undefined,
    minutes: timed ? sections.reduce((t, s) => t + s.minutes, 0) : Math.min(600, Math.max(1, +p.minutes || 60)),
    sections: timed ? sections : sections.map(({ name: nm, count }) => ({ name: nm, count })),
    rules: rules.length ? rules : [R(1, total, 4, -1)],
  };
}
