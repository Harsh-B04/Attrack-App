import { useState } from 'preact/hooks';
import { useAnalyses, useStore, api, toast } from '../../lib/store.js';
import { coachSummary, coachPrompt } from '../../engine/index.js';
import { Card, Empty } from '../kit.jsx';

// Render the model's plain text safely: paragraphs and "- " bullets, no HTML.
function Reply({ text }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div class="reply">
      {blocks.map((b, i) => {
        const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
        const bullets = lines.length && lines.every((l) => /^([-*•]|\d+[.)])\s/.test(l));
        return bullets
          ? <ul key={i}>{lines.map((l, j) => <li key={j}>{l.replace(/^([-*•]|\d+[.)])\s/, '').replace(/\*\*/g, '')}</li>)}</ul>
          : <p key={i}>{lines.join(' ').replace(/\*\*/g, '').replace(/^#+\s*/, '')}</p>;
      })}
    </div>
  );
}

export function Coach() {
  const all = useAnalyses().filter((a) => !a.pending);
  const user = useStore((s) => s.user);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);

  const ask = async (q) => {
    setBusy(true);
    try {
      const r = await api('/api/coach', { summary: coachSummary(all), question: q || undefined });
      setOut(r);
    } catch (e) { toast(e.message, 'bad'); }
    finally { setBusy(false); }
  };
  const copy = async () => { await navigator.clipboard.writeText(coachPrompt(all)); toast('Prompt copied. Paste it into ChatGPT, Claude or Gemini.', 'good'); };

  return (
    <div class="page narrow">
      <header class="page-h"><div><h1>AI coach</h1><p class="dim">Reads your last {Math.min(8, all.length) || ''} graded tests and tells you what's costing you marks.</p></div></header>
      {!all.length ? <Card><Empty title="No graded tests yet">The coach needs at least one test with an answer key.</Empty></Card> : (
        <>
          <Card>
            {user ? (
              <div class="stack">
                <button class="btn btn-p btn-lg" disabled={busy} onClick={() => ask('')}>{busy ? 'Thinking…' : 'Analyse my tests'}</button>
                <form class="nat" onSubmit={(e) => { e.preventDefault(); question.trim() && ask(question.trim()); }}>
                  <input value={question} onInput={(e) => setQuestion(e.target.value)} placeholder="Or ask something, e.g. why do I run out of time?" maxLength={500} />
                  <button class="btn" disabled={busy || !question.trim()}>Ask</button>
                </form>
              </div>
            ) : <p><a href="#/account">Sign in</a> to use the built-in coach. It runs on Cloudflare's AI and only sees a summary of your tests.</p>}
          </Card>
          {out && <Card title="Coach" action={<span class="dim small">{out.remaining} left today</span>}><Reply text={out.text} /></Card>}
          <Card title="Prefer another AI?">
            <p class="dim">Copy a ready-made prompt with your test summary and paste it into any chat assistant.</p>
            <button class="btn" onClick={copy}>Copy prompt</button>
          </Card>
        </>
      )}
    </div>
  );
}
