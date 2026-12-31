import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

/**
 * Self-contained background browser for unattended checks.
 *
 * Launches the installed Chrome (or Edge) headless with a throwaway profile, so it needs no
 * Antigravity Hub window, no "Allow remote debugging?" approval, and never touches the user's
 * own Chrome, tabs or sign-ins. It does not disguise itself and never answers CAPTCHAs:
 * callers must check for a block page and report it.
 */
export function findBrowser(env = process.env, exists = fs.existsSync) {
  const candidates = [
    env.PDR_BROWSER,
    ...[env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA]
      .filter(Boolean)
      .map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    ...[env['PROGRAMFILES(X86)'], env.PROGRAMFILES]
      .filter(Boolean)
      .map((d) => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].filter(Boolean);
  return candidates.find((c) => exists(c)) || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchBrowser({ executable = findBrowser(), startTimeoutMs = 30000 } = {}) {
  if (!executable) throw new Error('No Chrome or Edge found. Install Chrome or set PDR_BROWSER to its path.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pdr-browser-'));
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--mute-audio',
      '--window-size=1366,900',
      '--lang=en-CA',
      'about:blank'
    ],
    { stdio: 'ignore', windowsHide: true }
  );
  let exited = false;
  let spawnError = null;
  child.on('exit', () => { exited = true; });
  child.on('error', (e) => { spawnError = e; exited = true; });

  const cleanup = async () => {
    if (!exited && child.pid) {
      // Only ever our own process tree, by pid.
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } else {
        child.kill('SIGKILL');
      }
    }
    for (let i = 0; i < 10; i++) {
      try {
        fs.rmSync(profile, { recursive: true, force: true });
        return;
      } catch {
        await sleep(300);
      }
    }
  };

  let ws;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    const deadline = Date.now() + startTimeoutMs;
    let endpoint = null;
    while (!endpoint) {
      if (spawnError) throw spawnError;
      if (Date.now() > deadline) throw new Error('Background browser did not start in time.');
      if (exited) throw new Error('Background browser closed while starting.');
      try {
        const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
        if (port && wsPath) endpoint = `ws://127.0.0.1:${port}${wsPath}`;
      } catch { /* not written yet */ }
      if (!endpoint) await sleep(100);
    }
    ws = new WebSocket(endpoint);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error('Could not connect to the background browser.'));
    });
  } catch (err) {
    await cleanup();
    throw err;
  }

  let nextId = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    } else {
      for (const l of listeners) l(msg);
    }
  };
  ws.onclose = () => {
    for (const p of pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('Background browser closed.'));
    }
    pending.clear();
  };
  const send = (method, params = {}, sessionId = undefined, timeoutMs = 30000) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });

  async function newPage() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cmd = (method, params, timeoutMs) => send(method, params, sessionId, timeoutMs);
    let status = null;
    let mainFrameId = null;
    let capture = null;
    let matched = new Map();
    const onEvent = (m) => {
      if (m.sessionId !== sessionId) return;
      if (
        m.method === 'Network.responseReceived' &&
        m.params.type === 'Document' &&
        m.params.frameId === mainFrameId
      ) {
        status = m.params.response.status;
      }
      if (m.method === 'Network.responseReceived' && capture?.test(m.params.response.url)) {
        matched.set(m.params.requestId, { url: m.params.response.url, status: m.params.response.status, done: false });
      }
      if (m.method === 'Network.loadingFinished' && matched.has(m.params.requestId)) {
        matched.get(m.params.requestId).done = true;
      }
    };
    listeners.add(onEvent);
    await cmd('Page.enable');
    await cmd('Network.enable');
    mainFrameId = (await cmd('Page.getFrameTree')).frameTree.frame.id;

    const page = {
      async evaluate(expression) {
        const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) {
          throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        }
        return r.result.value;
      },
      /**
       * Open a URL and wait until its text stops changing. With `captureUrl` (a RegExp), also wait
       * for the page's own matching response and return its body in `captured`.
       */
      async open(url, { captureUrl = null, timeoutMs = 25000 } = {}) {
        status = null;
        capture = captureUrl;
        matched = new Map();
        const nav = await cmd('Page.navigate', { url }, timeoutMs);
        if (nav.errorText) throw new Error(`${nav.errorText} opening ${url}`);
        const end = Date.now() + timeoutMs;
        let last = -1;
        let stable = 0;
        while (Date.now() < end) {
          await sleep(500);
          try {
            const len = await page.evaluate(
              "document.readyState === 'complete' ? (document.body?.innerText || '').length : -1"
            );
            stable = len > 0 && len === last ? stable + 1 : 0;
            last = len;
            const captureDone = !capture || [...matched.values()].some((c) => c.done);
            // A refused page never makes the request we are waiting for.
            if (stable >= 4 && (captureDone || status >= 400)) break;
          } catch { /* page is mid-navigation */ }
        }
        const captured = [];
        for (const [requestId, c] of matched) {
          if (!c.done) continue;
          const res = await cmd('Network.getResponseBody', { requestId }).catch(() => null);
          if (res) {
            captured.push({ ...c, body: res.base64Encoded ? Buffer.from(res.body, 'base64').toString('utf8') : res.body });
          }
        }
        return { ...(await page.read()), captured };
      },
      async read() {
        const r = await page.evaluate(
          `({ url: location.href, title: document.title, text: document.body?.innerText || '', html: document.documentElement.outerHTML })`
        );
        return { status, ...r };
      },
      async screenshot(file) {
        const { data } = await cmd('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
      },
      async close() {
        listeners.delete(onEvent);
        await send('Target.closeTarget', { targetId }).catch(() => {});
      }
    };
    return page;
  }

  return {
    newPage,
    async close() {
      await send('Browser.close', {}, undefined, 5000).catch(() => {});
      for (let i = 0; i < 20 && !exited; i++) await sleep(100);
      try { ws.close(); } catch { /* already closed */ }
      await cleanup();
    }
  };
}
