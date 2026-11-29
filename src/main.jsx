import { render } from 'preact';
import { App } from './ui/App.jsx';
import { init } from './lib/store.js';
import './styles.css';

render(<App />, document.getElementById('app'));
init();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
