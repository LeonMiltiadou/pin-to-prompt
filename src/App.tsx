import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, Check, ChevronDown, Chrome, Copy, Github, Terminal } from 'lucide-react';
import extensionZip from '../packages/extension/pin-to-prompt-extension.zip?url';
import { Demo } from './Demo';

const repo = 'https://github.com/LeonMiltiadou/pin-to-prompt';
const command = 'npx -y pin-to-prompt-mcp init';

function Setup() {
  const [result, setResult] = useState('Copy');
  const resetTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setResult('Copied');
    } catch {
      window.getSelection()?.selectAllChildren(document.getElementById('command')!);
      setResult('Copy manually');
    }
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setResult('Copy'), 2500);
  }

  return <section id="install" aria-label="Two-step setup">
    <a className="download" href={extensionZip} download="pin-to-prompt-extension.zip">
      <Chrome size={21}/> Get the Chrome extension <ArrowDownToLine size={18}/>
    </a>
    <button className="command" onClick={copy} aria-label="Copy setup command">
      <Terminal size={17}/><code id="command">{command}</code>
      {result === 'Copied' ? <Check size={17}/> : <Copy size={17}/>}
      <span role="status" className={result === 'Copy' ? 'idle' : ''}>{result}</span>
    </button>
    <details>
      <summary>Install steps <ChevronDown size={14}/></summary>
      <ol>
        <li>Unzip. In <code>chrome://extensions</code>, turn on Developer mode and load the unpacked folder.</li>
        <li>Run the command with Node.js 20+, pair Chrome and reload your agent.</li>
      </ol>
    </details>
    <a className="source" href={repo + '#local-setup'}>Install from source <ArrowUpRight size={14}/></a>
  </section>;
}

export default function App() {
  return <>
    <header>
      <strong>
        <svg width="33" height="36" viewBox="0 0 33 36" aria-hidden="true">
          <path fill="currentColor" d="M4 35 12 16l5 4Z"/>
          <circle cx="19" cy="14" r="13" fill="var(--coral)" stroke="currentColor" strokeWidth="2"/>
          <circle cx="19" cy="14" r="4" fill="currentColor"/>
        </svg>
        Pin-to-Prompt
      </strong>
      <a href={repo}><Github size={18}/> GitHub <ArrowUpRight size={15}/></a>
    </header>
    <main>
      <section className="intro">
        <h1>Pin the bug.<br/><em>Skip the essay.</em></h1>
        <p>Click a UI bug in Chrome. Give your coding agent the screenshot, code context and a note.</p>
      </section>
      <Demo/>
      <Setup/>
    </main>
    <footer>Local by default <span>·</span> <a href={repo + '/blob/main/LICENSE'}>MIT license</a> <span>·</span> <a href={repo + '#install-in-two-steps'}>Docs <ArrowUpRight size={13}/></a></footer>
  </>;
}
