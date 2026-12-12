import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Check, Chrome, Copy, Github, Image, LockKeyhole, MousePointer2, RotateCcw, ScanLine, ShieldCheck, Terminal } from 'lucide-react';

import extensionZip from '../packages/extension/pin-to-prompt-extension.zip?url';
// Real get_pins capture from the first-run journey, with the demo URL and a stable pin ID.
import report from './checkout.txt?raw';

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
      const selection = window.getSelection();
      selection?.selectAllChildren(document.getElementById('command')!);
      setResult('Copy manually');
    }
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setResult('Copy'), 2500);
  }
  return <section id="install" aria-label="Two-step setup">
    <div className="step">
      <a className="download" href={extensionZip} download="pin-to-prompt-extension.zip">
        <Chrome size={20}/> Get the Chrome extension <ArrowDownToLine size={17}/>
      </a>
      <p>Unzip it. In <code>chrome://extensions</code>, turn on <b>Developer mode</b> and choose <b>Load unpacked</b> to select the folder.</p>
    </div>
    <div className="step">
      <button className="command" onClick={copy} aria-label="Copy setup command">
        <Terminal size={18}/><code id="command">{command}</code>
        <span aria-live="polite">{result === 'Copied' ? <Check/> : <Copy/>}{result}</span>
      </button>
      <p>Run with Node.js 20+ to pair Chrome and configure your agents. Reload your agent. <a href={repo + '#local-setup'}>No npm package? Install from source.</a></p>
    </div>
  </section>;
}

function CheckoutButton({ onPin }: { onPin: () => void }) {
  return <button id="checkout" onClick={onPin}>Checkout</button>;
}

CheckoutButton.displayName = 'CheckoutButton';

function Demo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pinned, setPinned] = useState(false);
  function reset() {
    setPinned(false);
    document.getElementById('checkout')?.focus();
  }

  return <section className="demo" aria-label="Interactive demo">
    <div className="browser">
      <div className="bar">
        <span className="lights" aria-hidden="true"><i/><i/><i/></span>
        <span>localhost:3000/cart</span>
      </div>
      <div className="shop">
        <div className="art" aria-hidden="true">
          <div className="vinyl"/>
          <svg viewBox="0 0 128 128">
            <defs>
              <linearGradient id="sky" x2="0" y2="1">
                <stop stopColor="#fa795b"/><stop offset=".68" stopColor="#ffe499"/>
              </linearGradient>
              <pattern id="lines" width="1" height="3" patternUnits="userSpaceOnUse">
                <path d="M0 0h1" stroke="#351f48" strokeOpacity=".2"/>
              </pattern>
            </defs>
            <rect width="128" height="128" fill="url(#sky)"/>
            <circle cx="78" cy="51" r="26" fill="#fff3c8"/>
            <path fill="#f17458" d="M0 77 41 50 60 63 98 43 128 64V128H0Z"/>
            <path fill="#ae425e" d="M0 44 26 54 74 79 128 49V128H0Z"/>
            <path fill="#512950" d="M0 72 26 66 64 84 108 63 128 60V128H0Z"/>
            <path fill="#241f3e" d="M0 73 42 82 66 97 128 71V128H0Z"/>
            <rect width="128" height="128" fill="url(#lines)"/>
            <text x="9" y="115" fontSize="19" fontFamily="Georgia,serif" fontStyle="italic" fill="#ffefc2">Afterglow</text>
          </svg>
        </div>
        <div className="album"><strong>Afterglow</strong><small>12″ vinyl · 1 LP</small></div>
        <strong>$28</strong>
        <div className="checkout-row">
          <b>Subtotal</b><strong>$28.00</strong>
          <div className="target">
            <CheckoutButton onPin={() => setPinned(true)}/>
            {pinned ? <span className="pin">1</span> : <MousePointer2 className="cursor" fill="white" size={28}/>}
          </div>
        </div>
      </div>
    </div>
    <div className="result" aria-live="polite">
      {pinned ? <>
        <div className="prompt"><span>You paste</span><code>Check pin-to-prompt batch #1 (get_pins) and fix the pins.</code><button onClick={reset}><RotateCcw size={14}/> Reset</button></div>
        <p>“Make the full Checkout label visible.”</p>
        <div className="payload">
          <code>#checkout</code><code>&lt;CheckoutButton /&gt;</code>
          <button onClick={() => dialog.current?.showModal()}><Image size={14}/> Agent view</button>
        </div>
      </> : <>
        <div className="eyebrow"><MousePointer2 size={16}/> Interactive demo</div>
        <h2>Click the clipped Checkout button.</h2>
        <p>See what your agent gets. No install needed.</p>
      </>}
    </div>
    <dialog ref={dialog} aria-labelledby="agent-view">
      <form method="dialog"><h2 id="agent-view">What your agent gets</h2><button>Close</button></form>
      <img src="./checkout.png" alt="Annotated screenshot with pin 1 over the clipped Checkout button"/>
      <pre>{report}</pre>
    </dialog>
  </section>;
}

export default function App() {
  return <>
    <header>
      <strong><svg width="25" height="25" viewBox="0 0 24 24" fill="#ff805b" aria-hidden="true"><path fillRule="evenodd" d="M12 23C10 20 3 14.5 3 10a9 9 0 1 1 18 0c0 4.5-7 10-9 13Zm0-9.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/></svg>Pin-to-Prompt</strong>
      <a href={repo}><Github size={17}/> GitHub</a>
    </header>
    <main>
      <section className="intro">
        <div className="eyebrow"><Chrome size={16}/> Chrome extension + MCP</div>
        <h1>Pin the bug.<br/><em>Skip the essay.</em></h1>
        <p>Click a UI bug in Chrome, add a note, then paste the copied prompt into Claude, Codex, Gemini or Cursor.</p>
      </section>
      <Demo/>
      <Setup/>
    </main>
    <footer>
      <div className="trust">
        <span><LockKeyhole/> Local by default · 127.0.0.1</span>
        <span><ShieldCheck/> No account or cloud upload</span>
        <span><ScanLine/> Pixel redaction</span>
        <a href={repo + '/blob/main/LICENSE'}><Github/> Open source · MIT</a>
      </div>
      <p>Works with Claude Code, Claude Desktop, Codex, Gemini, Antigravity, Cursor, Windsurf and Pi.</p>
      <p>Press <kbd>{navigator.platform.includes('Mac') ? 'Option' : 'Alt'}+Shift+P</kbd> on a web page. Use <b>Copy Prompt</b> without setup or <b>Send to Agent</b> with MCP.</p>
      <p>Redaction covers screenshot pixels only. Review page text and logs before sharing with your agent.</p>
    </footer>
  </>;
}
