// A short practice paper so the app can be tried without a PDF. Two sections, keys filled in automatically.
export const DEMO_SECTIONS = [{ name: 'Aptitude & reasoning', count: 4 }, { name: 'Language & science', count: 4 }];
export const DEMO = [
  { q: 'Pipe A fills a tank in 12 hours. Pipe B empties it in 18 hours. With both open, the tank fills in', o: ['30 hours', '36 hours', '42 hours', '24 hours'], k: 'B' },
  { q: 'What comes next: 2, 6, 12, 20, 30, …', o: ['36', '40', '42', '48'], k: 'C' },
  { q: 'A shopkeeper marks goods 40% above cost and gives a 20% discount. His profit is', o: ['12%', '20%', '15%', '8%'], k: 'A' },
  { q: 'All roses are flowers. Some flowers fade quickly. Which statement must be true?', o: ['All roses fade quickly', 'Some roses fade quickly', 'No rose fades quickly', 'None of these must be true'], k: 'D' },
  { q: 'Which word is closest in meaning to "taciturn"?', o: ['Talkative', 'Reserved', 'Angry', 'Cheerful'], k: 'B' },
  { q: 'Which spelling is correct?', o: ['Accomodate', 'Acommodate', 'Accommodate', 'Acomodate'], k: 'C' },
  { q: 'The SI unit of force is the', o: ['joule', 'pascal', 'newton', 'watt'], k: 'C' },
  { q: 'Which gas do plants mainly take in for photosynthesis?', o: ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Hydrogen'], k: 'C' },
];
export const demoKey = () => Object.fromEntries(DEMO.map((d, i) => [i + 1, d.k]));
