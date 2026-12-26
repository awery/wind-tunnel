import './styles.css';
import { App } from './ui/App';
import { h } from './ui/dom';

const host = document.getElementById('app')!;
try {
  (window as unknown as { app: App }).app = new App(host);
} catch (e) {
  console.error(e);
  host.replaceChildren(h('div', { class: 'sorry' }, h('h1', { text: 'The tunnel cannot start here' }), h('p', { text: e instanceof Error ? e.message : String(e) }), h('p', { text: 'It needs WebGL 2. Try a recent Chrome, Edge, Firefox or Safari on a computer with its graphics card switched on.' })));
}
