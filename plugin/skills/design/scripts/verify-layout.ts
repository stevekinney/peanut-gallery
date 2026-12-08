import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { EventEmitter, once } from 'node:events';
import { parseArgs } from 'node:util';
import type { Readable, Writable } from 'node:stream';

type Selectors = { row: string; label: string; prose: string };

// This function runs inside the target page. Count rendered word fragments, not CSS declarations.
async function measure(selectors: Selectors) {
  await document.fonts.ready;
  const findings: { severity: string; container: string; content: string; width: number; reason: string }[] = [];
  let rows = 0;
  let missing = 0;
  const describe = (element: Element) => element.id ? '#' + element.id
    : element.localName + [...element.classList].map(name => '.' + name).join('');
  for (const [index, row] of [...document.querySelectorAll(selectors.row)].entries()) {
    if (!row.checkVisibility() || row.getBoundingClientRect().width === 0) { missing++; continue; }
    const container = describe(row) + ' (row ' + (index + 1) + ')';
    let measured = false;
    for (const [kind, selector] of [['label', selectors.label], ['prose', selectors.prose]]) {
      for (const element of row.querySelectorAll(selector)) {
        const width = Math.round(element.getBoundingClientRect().width);
        if (!width) continue;
        const content = (element as HTMLElement).innerText.trim();
        if (!content) continue;
        const block = (reason: string) => findings.push({ severity: 'blocking', container, content, width, reason });
        const lines = new Map<number, number>();
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.parentElement?.closest('code, kbd, samp, pre, [data-layout-identifier]')) continue;
          for (const match of (node.textContent || '').matchAll(/\S+/gu)) {
            const word = match[0];
            // Only ordinary words count. Leave URLs, identifiers, and discretionary breaks alone.
            const ordinary = word.replace(/^[“‘("'«]+|[.,!?:;”’)"'»]+$/gu, '');
            if (!/^\p{L}+$/u.test(ordinary) || /\p{Ll}\p{Lu}/u.test(ordinary)) continue;
            const start = match.index + word.indexOf(ordinary);
            const range = document.createRange();
            range.setStart(node, start);
            range.setEnd(node, start + ordinary.length);
            const tops = new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => Math.round(rect.top)));
            for (const top of tops) lines.set(top, (lines.get(top) || 0) + 1);
            if (kind === 'label' && tops.size > 1) block('Ordinary label word “' + ordinary + '” breaks across ' + tops.size + ' lines.');
          }
        }
        measured = true;
        const counts = [...lines.values()];
        const sparse = counts.filter(count => count === 1).length;
        if (kind === 'prose' && counts.length >= 4 && sparse >= counts.length * 0.75) {
          block(sparse + ' of ' + counts.length + ' prose lines contain just one ordinary word.');
        }
      }
    }
    if (measured) rows++;
    else missing++;
  }
  return { rows, missing, findings, viewport: { width: innerWidth, height: innerHeight },
    theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' };
}

async function checkCopy(buttonSelector: string, valueSelector: string) {
  const button = document.querySelector<HTMLElement>(buttonSelector);
  const value = document.querySelector<HTMLElement>(valueSelector);
  if (!button?.checkVisibility() || !value?.checkVisibility()) throw new Error('Copy fixture control or value is absent.');
  const expected = value instanceof HTMLInputElement ? value.value : value.innerText;
  if (!expected) throw new Error('Copy fixture value is empty.');
  await navigator.clipboard.writeText(crypto.randomUUID());
  button.click();
  for (let read = 0; read < 20; read++) {
    if (await navigator.clipboard.readText() === expected) return true;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  return false;
}

function chromium() {
  const configured = process.env.PEANUT_GALLERY_CHROMIUM;
  if (configured) return configured;
  // Playwright keeps one headless shell per platform, in a cache folder that differs by operating system.
  const caches = process.env.PLAYWRIGHT_BROWSERS_PATH ? [process.env.PLAYWRIGHT_BROWSERS_PATH] : [
    join(homedir(), 'Library/Caches/ms-playwright'), join(homedir(), '.cache/ms-playwright'),
    ...(process.env.LOCALAPPDATA ? [join(process.env.LOCALAPPDATA, 'ms-playwright')] : [])];
  const candidates: string[] = [];
  for (const cache of caches.filter(path => existsSync(path))) {
    for (const build of readdirSync(cache).filter(name => name.startsWith('chromium_headless_shell-')).sort().reverse()) {
      for (const platform of readdirSync(join(cache, build)).filter(name => name.startsWith('chrome-headless-shell-'))) {
        candidates.push(join(cache, build, platform, 'chrome-headless-shell'), join(cache, build, platform, 'chrome-headless-shell.exe'));
      }
    }
  }
  const names = ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome', 'chrome.exe'];
  for (const folder of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) candidates.push(...names.map(name => join(folder, name)));
  candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap(name => process.env[name]
      ? [join(process.env[name]!, 'Google/Chrome/Application/chrome.exe')] : []));
  const executable = candidates.find(path => existsSync(path));
  if (!executable) throw new Error('No Chrome or Chromium found. Install one (for example `npx playwright install chromium --only-shell`) or set PEANUT_GALLERY_CHROMIUM to its path.');
  return executable;
}

async function run() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    viewport: { type: 'string', default: '768x1024' }, theme: { type: 'string', default: 'light' },
    row: { type: 'string', default: '[data-layout-field]' }, label: { type: 'string', default: '[data-layout-label]' },
    prose: { type: 'string', default: '[data-layout-prose]' },
    'copy-button': { type: 'string' }, 'copy-value': { type: 'string' },
  } });
  if (positionals.length !== 1 || !/^(https?|file):$/.test(new URL(positionals[0]).protocol) ||
      !/^[1-9]\d{0,4}x[1-9]\d{0,4}$/.test(values.viewport) || !['light', 'dark'].includes(values.theme)) {
    throw new Error('Supply one file or web URL, --viewport WIDTHxHEIGHT and --theme light or dark.');
  }
  const [width, height] = values.viewport.split('x').map(Number);
  const executable = chromium();
  const profile = mkdtempSync(join(tmpdir(), 'peanut-gallery-layout-'));
  const browser = spawn(executable, ['--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--password-store=basic', '--use-mock-keychain',
    '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const closed = new Promise<void>(resolve => browser.once('close', () => resolve()));
  const signalBrowser = (signal: NodeJS.Signals) => {
    if (browser.pid === undefined) return;
    try { process.kill(-browser.pid, signal); }
    catch { browser.kill(signal); }
  };
  async function stopBrowser() {
    if (browser.exitCode === null) signalBrowser('SIGTERM');
    const grace = new Promise<void>(resolve => setTimeout(resolve, 250));
    await Promise.race([closed, grace]);
    if (browser.exitCode === null) signalBrowser('SIGKILL');
    await closed;
  }
  const stopped = new AbortController();
  browser.once('error', error => stopped.abort(error));
  browser.once('exit', () => stopped.abort(new Error('Chromium stopped before returning a measurement.')));
  let phase = 'starting Chromium';
  const deadline = setTimeout(() => stopped.abort(new Error('Chromium timed out during ' + phase)), 10000);
  const input = browser.stdio[3] as Writable;
  const output = browser.stdio[4] as Readable;
  input.on('error', error => stopped.abort(error));
  output.setEncoding('utf8');
  let buffer = '';
  let nextId = 0;
  const events = new EventEmitter();
  output.on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      events.emit(message.id === undefined ? message.sessionId + ':' + message.method : String(message.id), message);
    }
  });
  const wait = (name: string) => once(events, name, { signal: stopped.signal });
  async function call(method: string, params = {}, sessionId?: string) {
    phase = method;
    const id = ++nextId;
    const reply = wait(String(id));
    input.write(JSON.stringify({ method, params, id, sessionId }) + '\0');
    const [message] = await reply;
    if (message.error) throw new Error(message.error.message);
    return message.result;
  }
  try {
    // Chromium was launched with this blank page. Attach to its renderer instead of starting a second one.
    const { targetInfos } = await call('Target.getTargets');
    const page = targetInfos.find((target: { type: string; url: string }) => target.type === 'page' && target.url === 'about:blank');
    if (!page) throw new Error('Chromium did not advertise its initial blank page.');
    const { targetId } = page;
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    await call('Page.enable', {}, sessionId);
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: values.theme }] }, sessionId);
    const loaded = wait(sessionId + ':Page.loadEventFired');
    // Navigation errors can settle before the load event.
    loaded.catch(() => {});
    const navigation = await call('Page.navigate', { url: positionals[0] }, sessionId);
    if (navigation.errorText) throw new Error(navigation.errorText);
    phase = 'page load';
    await loaded;
    const selectors = { row: values.row, label: values.label, prose: values.prose };
    const evaluation = await call('Runtime.evaluate', { expression: '(' + measure.toString() + ')(' + JSON.stringify(selectors) + ')',
      awaitPromise: true, returnByValue: true }, sessionId);
    if (evaluation.exceptionDetails) throw new Error(evaluation.exceptionDetails.exception?.description || 'Page measurement failed.');
    const result: Awaited<ReturnType<typeof measure>> = evaluation.result.value;
    if (result.viewport.width !== width || result.viewport.height !== height || result.theme !== values.theme) {
      throw new Error('Rendered viewport or theme did not match the request.');
    }
    let copiedExactly: boolean | undefined;
    if (values['copy-button'] || values['copy-value']) {
      const url = new URL(positionals[0]);
      if (!values['copy-button'] || !values['copy-value'] || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
        throw new Error('Copy checks require a loopback fixture URL and both --copy-button and --copy-value.');
      }
      await call('Browser.grantPermissions', { origin: url.origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
      // Headless Chromium can acknowledge bringToFront while the document still lacks clipboard focus.
      await call('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
      const copy = await call('Runtime.evaluate', { userGesture: true, awaitPromise: true, returnByValue: true,
        expression: '(' + checkCopy.toString() + ')(' + [values['copy-button'], values['copy-value']].map(value => JSON.stringify(value)).join(',') + ')' }, sessionId);
      if (copy.exceptionDetails) throw new Error(copy.exceptionDetails.exception?.description || 'Clipboard check unavailable.');
      copiedExactly = copy.result.value === true;
      if (!copiedExactly) result.findings.push({ severity: 'blocking', container: values['copy-button'],
        content: 'Copy control', width, reason: 'Clicking Copy did not put the exact visible value on the clipboard.' });
    }
    const verdict = result.findings.length ? 'block' : !result.rows || result.missing ? 'unavailable' : 'pass';
    return { verdict, ...result, copiedExactly, ...(verdict === 'unavailable' ? { error: 'No measurable text in one or more selected rows. Check selectors and page state.' } : {}) };
  } catch (error) {
    throw stopped.signal.aborted ? stopped.signal.reason : error;
  } finally {
    clearTimeout(deadline);
    await stopBrowser();
    rmSync(profile, { recursive: true, force: true });
  }
}

try {
  const receipt = await run();
  console.log(JSON.stringify(receipt));
  process.exitCode = receipt.verdict === 'pass' ? 0 : receipt.verdict === 'block' ? 1 : 2;
}
catch (error) {
  console.log(JSON.stringify({ verdict: 'unavailable', error: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 2;
}
