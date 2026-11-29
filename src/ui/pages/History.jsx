import { useState } from 'preact/hooks';
import { useAnalyses, backup, importBackup, toast } from '../../lib/store.js';
import { Card, Empty } from '../kit.jsx';
import { TestRow } from './Dashboard.jsx';
import { download, testsCSV, questionsCSV } from '../../lib/util.js';

export function History() {
  const all = useAnalyses();
  const [q, setQ] = useState('');
  const list = all.filter((a) => !q || `${a.exam} ${a.title} ${a.date}`.toLowerCase().includes(q.toLowerCase())).reverse();
  const stamp = new Date().toISOString().slice(0, 10);

  const onImport = async (file) => {
    if (!file) return;
    try {
      const n = importBackup(JSON.parse(await file.text()));
      toast(n ? `Imported ${n} test${n > 1 ? 's' : ''}.` : 'Nothing new in that file.', n ? 'good' : 'info');
    } catch { toast('That file is not an Attrack backup.', 'bad'); }
  };

  return (
    <div class="page">
      <header class="page-h">
        <div><h1>Tests</h1><p class="dim">{all.length} test{all.length === 1 ? '' : 's'}</p></div>
        <input type="search" placeholder="Search by exam, title or date" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search tests" />
      </header>
      <Card>
        {list.length ? <div class="rows">{list.map((a) => <TestRow key={a.id} a={a} />)}</div>
          : <Empty title={all.length ? 'No matches' : 'No tests yet'}>{!all.length && <a class="btn btn-p" href="#/new">Start a test</a>}</Empty>}
      </Card>
      <Card title="Export and backup">
        <div class="row-btns">
          <button class="btn" disabled={!all.length} onClick={() => download(`attrack-summary-${stamp}.csv`, testsCSV(all), 'text/csv')}>Summary CSV</button>
          <button class="btn" disabled={!all.length} onClick={() => download(`attrack-questions-${stamp}.csv`, questionsCSV(all), 'text/csv')}>Question-level CSV</button>
          <button class="btn" onClick={() => download(`attrack-backup-${stamp}.json`, JSON.stringify(backup()), 'application/json')}>Download backup</button>
          <label class="btn">Restore backup<input type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files[0])} /></label>
        </div>
        <p class="dim small">CSV files open in Excel and Google Sheets. With cloud sync on you don't need backups, but they're useful for keeping a copy.</p>
      </Card>
    </div>
  );
}
