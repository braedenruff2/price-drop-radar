/**
 * Price Drop Radar — PC Link Server (HTTPS pinned at pairing + Direct Claude / Gemini CLI)
 *
 * Security model matches Wellness & Loudbook:
 * - Self-signed HTTPS cert pinned at pairing (SHA-256 fingerprint verified by Android PcLink)
 * - One-time 12-char pairing code stretched with PBKDF2-HMAC-SHA256 (10 min TTL, 5 tries)
 * - Per-phone 256-bit Bearer token (only SHA-256 hash stored in devices.json)
 * - Private LAN + Tailscale (100.64.0.0/10) + loopback IP allowlist
 *
 * Commands:
 *   node pc/pdr_pc.mjs serve   Start HTTPS PC Link (8790), UDP discovery (8791), and localhost UI (3456)
 *   node pc/pdr_pc.mjs pair    Generate a one-time pairing code & wait for phone
 *   node pc/pdr_pc.mjs forget  Unpair all phones
 */

import http from 'node:http';
import https from 'node:https';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { getConfig } from '../src/config.js';
import { StateStore } from '../src/storage/store.js';
import { EmailService } from '../src/services/emailService.js';
import { MonitorService } from '../src/services/monitorService.js';
import { STORE_REGISTRY } from '../src/registry/stores.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..');
const WWW_DIR = path.join(REPO_ROOT, 'app', 'www');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

export const HTTPS_PORT = Number(process.env.PDR_PC_PORT || 8790);
export const DISCOVERY_PORT = HTTPS_PORT + 1;
export const LOCAL_UI_PORT = Number(process.env.PORT || 3456);
export const PAIR_SALT = 'pdr-pair-v1';
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.apk': 'application/vnd.android.package-archive'
};

export function getPcStateDir() {
  if (process.env.PDR_PC_STATE) return process.env.PDR_PC_STATE;
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'PriceDropRadar', 'pc');
}

export function getNotesDir() {
  if (process.env.PDR_NOTES_DIR) return process.env.PDR_NOTES_DIR;
  const driveWellness = 'G:\\My Drive\\Wellness (private)';
  if (fs.existsSync(driveWellness)) {
    return path.join(driveWellness, 'price-drop-radar');
  }
  return path.join(getPcStateDir(), 'notes');
}

export function isPrivateOrTailscaleIp(rawIp = '') {
  const ip = String(rawIp).replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1') return true;
  const m = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // Tailscale CGNAT
  return false;
}

function findOpenSsl() {
  const candidates = [
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files\\OpenSSL-Win64\\bin\\openssl.exe',
    'openssl'
  ];
  for (const c of candidates) {
    if (c === 'openssl' || fs.existsSync(c)) {
      const check = spawnSync(c, ['version'], { encoding: 'utf8', windowsHide: true });
      if (check.status === 0) return c;
    }
  }
  return null;
}

export function ensureTlsCert(stateDir = getPcStateDir()) {
  fs.mkdirSync(stateDir, { recursive: true });
  const certPath = path.join(stateDir, 'cert.pem');
  const keyPath = path.join(stateDir, 'key.pem');

  if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
    const openssl = findOpenSsl();
    if (!openssl) {
      throw new Error('OpenSSL not found (expected Git for Windows openssl.exe or openssl on PATH).');
    }
    const r = spawnSync(
      openssl,
      [
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
        '-keyout', keyPath, '-out', certPath,
        '-days', '3650', '-subj', '/CN=PriceDropRadar-PC'
      ],
      { encoding: 'utf8', windowsHide: true }
    );
    if (r.status !== 0) {
      throw new Error(`Failed to create TLS certificate: ${r.stderr || r.stdout}`);
    }
  }

  const certPem = fs.readFileSync(certPath, 'utf8');
  const keyPem = fs.readFileSync(keyPath, 'utf8');
  const x509 = new crypto.X509Certificate(certPem);
  const fingerprint = x509.fingerprint256.replace(/:/g, '').toLowerCase();
  return { certPem, keyPem, fingerprint, certPath, keyPath };
}

export function findClaudeExe() {
  const candidates = [
    process.env.PDR_CLAUDE_EXE,
    path.join(os.homedir(), '.local', 'bin', 'claude.exe'),
    path.join(os.homedir(), '.local', 'bin', 'claude'),
    'claude'
  ].filter(Boolean);
  for (const c of candidates) {
    if (c === 'claude') {
      const r = spawnSync(c, ['--version'], { encoding: 'utf8', windowsHide: true });
      if (r.status === 0) return c;
    } else if (fs.existsSync(c)) {
      return c;
    }
  }
  return null;
}

export function findAgyExe() {
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    process.env.PDR_AGY_EXE,
    local ? path.join(local, 'agy', 'bin', 'agy.exe') : '',
    path.join(os.homedir(), '.local', 'bin', 'agy'),
    'agy'
  ].filter(Boolean);
  for (const c of candidates) {
    if (c === 'agy') {
      const r = spawnSync(c, ['--version'], { encoding: 'utf8', windowsHide: true });
      if (r.status === 0) return c;
    } else if (fs.existsSync(c)) {
      return c;
    }
  }
  return null;
}

function buildChatPrompt({ message, history = [], watchlist = [] }) {
  const histText = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
    .join('\n');
  const watchText = watchlist
    .slice(0, 12)
    .map((w) => `- ${w.name} (now: ${w.currentPrice ?? 'n/a'}, target: ${w.targetPrice ?? 'any'})`)
    .join('\n');

  return `You are Braeden's skeptical Canadian shopping & deal-hunting assistant (CAD currency, Atlantic Canada).
Rules:
- Be concise, practical, and honest about store limitations (in-store clearance vs online).
- ALWAYS call out fake-sale / inflated-MSRP anchor scams (e.g., generic brands claiming "Was $180, Now $45" when $45 is normal street price).
- When the user describes a tool or item without knowing a brand, suggest 2-4 reputable brands, a realistic Canadian street-price range, a smart target price, and how long sales typically take.
- If the user wants to track an item, end your reply with a single fenced JSON block:
\`\`\`watch
{"name":"...","keyword":"kw1|kw2","targetPrice":49.99,"storeName":"RedFlagDeals / Flyers"}
\`\`\`

Current watchlist:
${watchText || '(empty)'}

Recent conversation:
${histText || '(new conversation)'}

User message:
${message}`;
}

function extractSuggestedWatch(rawText = '') {
  const m = String(rawText).match(/```watch\s*([\s\S]*?)```/i);
  if (!m) return { reply: String(rawText).trim(), suggestedWatch: null };
  let suggestedWatch = null;
  try {
    const obj = JSON.parse(m[1].trim());
    if (obj && obj.name) suggestedWatch = obj;
  } catch {}
  const reply = String(rawText).replace(m[0], '').trim();
  return { reply, suggestedWatch };
}

function spawnWithStdin(exe, args, stdinText, timeoutMs = 180_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      cwd: os.tmpdir(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('AI CLI timed out'));
    }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() });
    });
    child.stdin.write(stdinText);
    child.stdin.end();
  });
}

export async function runClaudeCli(prompt, timeoutMs = 180_000) {
  const exe = findClaudeExe();
  if (!exe) throw new Error('Claude Code CLI not found on this PC.');
  const { code, stdout, stderr } = await spawnWithStdin(
    exe,
    ['-p', '--output-format', 'json', '--max-turns', '4', '--tools', ''],
    prompt,
    timeoutMs
  );
  let parsed = null;
  try { parsed = JSON.parse(stdout); } catch {}
  if (!parsed || parsed.is_error || (parsed.subtype && parsed.subtype !== 'success')) {
    throw new Error(parsed?.result || stderr || stdout || `Claude exited with ${code}`);
  }
  return String(parsed.result || '').trim();
}

export async function runAgyCli(prompt, timeoutMs = 180_000) {
  const exe = findAgyExe();
  if (!exe) throw new Error('Antigravity CLI (agy) not found on this PC.');
  const payload = JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n';
  const { code, stdout, stderr } = await spawnWithStdin(
    exe,
    ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands', '--print-timeout', `${Math.round(timeoutMs / 1000)}s`],
    payload,
    timeoutMs
  );
  let resultObj = null;
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim().startsWith('{')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.event === 'result') resultObj = obj.result || obj;
      else resultObj = obj;
    } catch {}
  }
  if (!resultObj || resultObj.error || resultObj.is_error) {
    throw new Error(resultObj?.error?.message || resultObj?.error || stderr || stdout || `agy exited with ${code}`);
  }
  const text = resultObj.response || resultObj.result || '';
  if (!text) throw new Error(stderr || 'Gemini returned an empty reply');
  return String(text).trim();
}

export function derivePairKey(code) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.pbkdf2Sync(clean, PAIR_SALT, 100_000, 32, 'sha256');
}

export function generatePairCode() {
  const bytes = crypto.randomBytes(12);
  let out = '';
  for (let i = 0; i < 12; i++) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
    if (i === 3 || i === 7) out += '-';
  }
  return out;
}

function readJsonSafe(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function appendNotesToDrive(notesDir, incoming = []) {
  fs.mkdirSync(notesDir, { recursive: true });
  const ledgerPath = path.join(notesDir, 'notes.json');
  const mdPath = path.join(notesDir, 'autopilot-notes.md');
  const existing = readJsonSafe(ledgerPath, []);
  const byId = new Map(existing.map((n) => [n.id, n]));
  const newlyAdded = [];

  for (const n of incoming) {
    if (!n || !n.id || !n.text) continue;
    const cleanText = String(n.text).slice(0, 2000);
    const existingRec = byId.get(n.id);
    if (existingRec) {
      if (existingRec.text !== cleanText) {
        existingRec.text = cleanText;
        existingRec.editedAt = n.editedAt || new Date().toISOString();
        existingRec.handled = false;
        newlyAdded.push({ ...existingRec, isEdit: true });
      }
      continue;
    }
    const rec = {
      id: String(n.id),
      text: cleanText,
      screen: String(n.screen || 'app'),
      createdAt: n.createdAt || new Date().toISOString(),
      handled: false,
      reply: ''
    };
    byId.set(rec.id, rec);
    newlyAdded.push(rec);
  }

  const all = Array.from(byId.values());
  writeJsonAtomic(ledgerPath, all);

  if (!fs.existsSync(mdPath)) {
    fs.writeFileSync(
      mdPath,
      '# Price Drop Radar — Notes for Autopilot\n\nRequests sent from the phone or PC app. Autopilot reads this first on every run and moves handled items under `## Done`.\n\n## Open\n',
      'utf8'
    );
  }
  if (newlyAdded.length) {
    const lines = newlyAdded
      .map((n) => `- (${n.createdAt.slice(0, 10)}, screen: ${n.screen}, id: ${n.id}${n.isEdit ? ', edited' : ''}) ${n.text.replace(/\r?\n/g, ' ')}`)
      .join('\n');
    fs.appendFileSync(mdPath, `${lines}\n`, 'utf8');
  }

  return all.filter((n) => n.reply || n.handled);
}

function mergeWatchlistItems(serverItems = [], clientItems = []) {
  const byId = new Map();
  for (const item of [...serverItems, ...clientItems]) {
    if (!item || !item.id) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
      continue;
    }
    const histMap = new Map();
    for (const h of [...(prev.history || []), ...(item.history || [])]) {
      if (!h || !h.at) continue;
      histMap.set(`${h.at.slice(0, 16)}|${h.price}`, h);
    }
    const mergedHistory = Array.from(histMap.values())
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .slice(-2000);
    byId.set(item.id, {
      ...prev,
      ...item,
      history: mergedHistory
    });
  }
  return Array.from(byId.values());
}

function readBody(req, maxBytes = 2_000_000) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > maxBytes) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const buf = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length });
  res.end(buf);
}

export const GITHUB_RELEASE_BASE = 'https://github.com/braedenruff2/price-drop-radar/releases/latest/download';

export function createPcLinkServers({
  stateDir = getPcStateDir(),
  notesDir = getNotesDir(),
  config = getConfig(),
  aiRunner = null,
  releaseFetcher = null
} = {}) {
  const tls = ensureTlsCert(stateDir);
  const devicesFile = path.join(stateDir, 'devices.json');
  const pairFile = path.join(stateDir, 'pair-pending.json');
  const store = new StateStore(config.stateFile);
  const emailService = new EmailService(config);
  const monitor = new MonitorService({ store, emailService, config });
  const jobs = new Map();

  function isAuthorized(req) {
    const auth = String(req.headers.authorization || '');
    if (!auth.startsWith('Bearer ')) return false;
    const token = auth.slice(7).trim();
    if (!token) return false;
    const hash = crypto.createHash('sha256').update(Buffer.from(token, 'base64url')).digest('hex');
    const devices = readJsonSafe(devicesFile, []);
    return devices.some((d) => d.hash === hash);
  }

  async function executeAiChat({ engine = 'auto', message, history, watchlist }) {
    const prompt = buildChatPrompt({ message, history, watchlist });
    if (aiRunner) {
      const out = await aiRunner({ engine, prompt, message });
      return typeof out === 'string' ? { engine, ...extractSuggestedWatch(out) } : out;
    }

    if (engine === 'claude') {
      const raw = await runClaudeCli(prompt);
      return { engine: 'Claude (PC)', ...extractSuggestedWatch(raw) };
    }
    if (engine === 'gemini') {
      const raw = await runAgyCli(prompt);
      return { engine: 'Gemini / agy (PC)', ...extractSuggestedWatch(raw) };
    }
    // Auto: Claude first, automatic fallback to Gemini (matches Wellness)
    try {
      const raw = await runClaudeCli(prompt);
      return { engine: 'Claude (PC)', ...extractSuggestedWatch(raw) };
    } catch (claudeErr) {
      try {
        const raw = await runAgyCli(prompt);
        return { engine: 'Gemini / agy fallback (PC)', ...extractSuggestedWatch(raw) };
      } catch (gemErr) {
        throw new Error(`Claude failed (${claudeErr.message}) and Gemini failed (${gemErr.message})`);
      }
    }
  }

  async function handleApi(req, res, { requireAuth }) {
    const remoteIp = req.socket?.remoteAddress || '';
    if (!isPrivateOrTailscaleIp(remoteIp)) {
      return sendJson(res, 403, { error: 'Private network or Tailscale only' });
    }

    const urlObj = new URL(req.url, 'https://localhost');
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    // Pairing endpoints (unauthenticated, protected by one-time PBKDF2 pairing code)
    if (pathname === '/v1/pair/start' && method === 'POST') {
      const pending = readJsonSafe(pairFile, null);
      if (!pending || Date.now() > pending.expiresAt || pending.tries >= 5) {
        return sendJson(res, 403, { error: 'No active pairing code on PC. Run "Pair a phone.bat" first.' });
      }
      const body = await readBody(req);
      const clientNonce = String(body.nonce || '');
      if (clientNonce.length < 8) return sendJson(res, 400, { error: 'Missing nonce' });
      const serverNonce = crypto.randomBytes(16).toString('base64url');
      const key = Buffer.from(pending.keyHex, 'hex');
      const proof = crypto.createHmac('sha256', key).update(`pc:${clientNonce}:${serverNonce}`).digest('base64url');
      pending.lastChallenge = { clientNonce, serverNonce };
      writeJsonAtomic(pairFile, pending);
      return sendJson(res, 200, { serverNonce, proof, hostName: os.hostname() });
    }

    if (pathname === '/v1/pair/finish' && method === 'POST') {
      const pending = readJsonSafe(pairFile, null);
      if (!pending || !pending.lastChallenge || Date.now() > pending.expiresAt || pending.tries >= 5) {
        return sendJson(res, 403, { error: 'Pairing session expired.' });
      }
      const body = await readBody(req);
      const key = Buffer.from(pending.keyHex, 'hex');
      const { clientNonce, serverNonce } = pending.lastChallenge;
      const expected = crypto.createHmac('sha256', key).update(`phone:${clientNonce}:${serverNonce}`).digest('base64url');
      const got = String(body.proof || '');
      const valid =
        got.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));

      if (!valid) {
        pending.tries = (pending.tries || 0) + 1;
        writeJsonAtomic(pairFile, pending);
        return sendJson(res, 403, { error: 'Wrong pairing code.' });
      }

      const rawToken = crypto.randomBytes(32);
      const token = rawToken.toString('base64url');
      const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const devices = readJsonSafe(devicesFile, []);
      devices.push({
        name: String(body.deviceName || 'Android Phone').slice(0, 60),
        hash,
        added: new Date().toISOString()
      });
      writeJsonAtomic(devicesFile, devices);
      try { fs.unlinkSync(pairFile); } catch {}
      return sendJson(res, 200, { token, hostName: os.hostname(), fingerprint: tls.fingerprint });
    }

    if (requireAuth && !isAuthorized(req)) {
      return sendJson(res, 401, { error: 'Not paired. Pair this phone in Settings > PC Link.' });
    }

    if (pathname === '/v1/ping' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        hostName: os.hostname(),
        claude: Boolean(findClaudeExe()),
        gemini: Boolean(findAgyExe()),
        notesDir
      });
    }

    if (pathname === '/v1/notes' && method === 'POST') {
      const body = await readBody(req);
      const replies = appendNotesToDrive(notesDir, body.notes || []);
      return sendJson(res, 200, { ok: true, replies });
    }

    if (pathname === '/v1/sync' && method === 'POST') {
      const body = await readBody(req);
      const serverItems = store.listItems();
      const merged = mergeWatchlistItems(serverItems, body.items || []);
      const stateObj = store.readState();
      stateObj.items = merged;
      store.writeState(stateObj);
      return sendJson(res, 200, { ok: true, items: merged, stores: STORE_REGISTRY });
    }

    if (pathname === '/v1/check-all' && method === 'POST') {
      const outcomes = await monitor.checkAll();
      return sendJson(res, 200, { checked: outcomes.length, items: store.listItems() });
    }

    if (pathname === '/v1/chat' && method === 'POST') {
      const body = await readBody(req);
      const jobId = 'j_' + crypto.randomBytes(6).toString('hex');
      jobs.set(jobId, { done: false, startedAt: Date.now() });
      executeAiChat(body)
        .then((result) => jobs.set(jobId, { done: true, result }))
        .catch((err) => jobs.set(jobId, { done: true, error: err.message }));
      return sendJson(res, 202, { job: jobId });
    }

    if (pathname === '/v1/job' && method === 'GET') {
      const id = urlObj.searchParams.get('id') || '';
      const job = jobs.get(id);
      if (!job) return sendJson(res, 404, { error: 'Job not found' });
      return sendJson(res, 200, job);
    }

    // Serve self-update APK directly from local dist/ or cached GitHub Release
    async function ensureCachedRelease() {
      const localV = path.join(DIST_DIR, 'version.json');
      const localApk = path.join(DIST_DIR, 'PriceDropRadar.apk');
      if (fs.existsSync(localV) && fs.existsSync(localApk)) {
        return { versionFile: localV, apkFile: localApk };
      }

      const cacheDir = path.join(stateDir, 'dist-cache');
      const cacheV = path.join(cacheDir, 'version.json');
      const cacheApk = path.join(cacheDir, 'PriceDropRadar.apk');
      const lastFetchFile = path.join(cacheDir, '.fetchedAt');
      const now = Date.now();
      const lastFetch = fs.existsSync(lastFetchFile) ? Number(fs.readFileSync(lastFetchFile, 'utf8')) : 0;

      if (!fs.existsSync(cacheV) || !fs.existsSync(cacheApk) || now - lastFetch > 5 * 60_000) {
        try {
          const doFetch = releaseFetcher || ((u) => fetch(u, { redirect: 'follow' }));
          const vr = await doFetch(`${GITHUB_RELEASE_BASE}/version.json`);
          if (vr && vr.ok) {
            const vText = await vr.text();
            const vObj = JSON.parse(vText);
            const curObj = readJsonSafe(cacheV, null);
            if (!curObj || Number(vObj.code) > Number(curObj.code || 0) || !fs.existsSync(cacheApk)) {
              const ar = await doFetch(`${GITHUB_RELEASE_BASE}/PriceDropRadar.apk`);
              if (ar && ar.ok) {
                const apkBuf = Buffer.from(await ar.arrayBuffer());
                if (apkBuf.length > 0) {
                  fs.mkdirSync(cacheDir, { recursive: true });
                  fs.writeFileSync(`${cacheApk}.tmp`, apkBuf);
                  fs.renameSync(`${cacheApk}.tmp`, cacheApk);
                  fs.writeFileSync(`${cacheV}.tmp`, vText, 'utf8');
                  fs.renameSync(`${cacheV}.tmp`, cacheV);
                }
              }
            }
            fs.mkdirSync(cacheDir, { recursive: true });
            fs.writeFileSync(lastFetchFile, String(now), 'utf8');
          }
        } catch {
          // Fall back to any existing cached files if GitHub is unreachable
        }
      }

      if (fs.existsSync(cacheV) && fs.existsSync(cacheApk)) {
        return { versionFile: cacheV, apkFile: cacheApk };
      }
      return null;
    }

    if (pathname === '/v1/app/version.json' && method === 'GET') {
      const rel = await ensureCachedRelease();
      if (!rel) return sendJson(res, 404, { error: 'No APK build available locally or from GitHub Releases' });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return fs.createReadStream(rel.versionFile).pipe(res);
    }
    if (pathname === '/v1/app/PriceDropRadar.apk' && method === 'GET') {
      const rel = await ensureCachedRelease();
      if (!rel) return sendJson(res, 404, { error: 'No APK build available locally or from GitHub Releases' });
      res.writeHead(200, { 'Content-Type': MIME['.apk'], 'Content-Length': fs.statSync(rel.apkFile).size });
      return fs.createReadStream(rel.apkFile).pipe(res);
    }

    return false;
  }

  function serveStaticWww(req, res) {
    const urlObj = new URL(req.url, 'http://127.0.0.1');
    const rel = urlObj.pathname === '/' ? 'index.html' : urlObj.pathname.replace(/^\/+/, '');
    const full = path.resolve(WWW_DIR, rel);
    if (!full.startsWith(WWW_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  }

  const httpsServer = https.createServer({ key: tls.keyPem, cert: tls.certPem }, async (req, res) => {
    try {
      const handled = await handleApi(req, res, { requireAuth: true });
      if (handled === false) sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });

  const localUiServer = http.createServer(async (req, res) => {
    try {
      if (req.url.startsWith('/v1/')) {
        const handled = await handleApi(req, res, { requireAuth: false });
        if (handled !== false) return;
      }
      serveStaticWww(req, res);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });

  return { httpsServer, localUiServer, tls, stateDir, pairFile, devicesFile };
}

function startDiscoveryUdp(port = DISCOVERY_PORT) {
  const sock = dgram.createSocket('udp4');
  sock.on('message', (msg, rinfo) => {
    if (!isPrivateOrTailscaleIp(rinfo.address)) return;
    if (!String(msg).includes('pdr-hello')) return;
    const reply = Buffer.from(
      JSON.stringify({ type: 'pdr-pc', name: os.hostname(), port: HTTPS_PORT })
    );
    sock.send(reply, 0, reply.length, rinfo.port, rinfo.address);
  });
  sock.on('error', () => {});
  sock.bind(port);
  return sock;
}

function listLocalAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal && isPrivateOrTailscaleIp(ni.address)) {
        out.push(ni.address);
      }
    }
  }
  return out;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const cmd = process.argv[2] || 'serve';
  const stateDir = getPcStateDir();

  if (cmd === 'serve') {
    const { httpsServer, localUiServer, tls } = createPcLinkServers({ stateDir });
    httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
      console.log(`Price Drop Radar PC Link ready on port ${HTTPS_PORT} (HTTPS pinned cert: ${tls.fingerprint.slice(0, 16)}...)`);
    });
    localUiServer.listen(LOCAL_UI_PORT, '127.0.0.1', () => {
      console.log(`Local Web UI ready at http://127.0.0.1:${LOCAL_UI_PORT}`);
    });
    startDiscoveryUdp(DISCOVERY_PORT);
  } else if (cmd === 'pair') {
    ensureTlsCert(stateDir);
    const code = generatePairCode();
    const keyHex = derivePairKey(code).toString('hex');
    const pairFile = path.join(stateDir, 'pair-pending.json');
    const devicesFile = path.join(stateDir, 'devices.json');
    const beforeCount = readJsonSafe(devicesFile, []).length;
    writeJsonAtomic(pairFile, { keyHex, expiresAt: Date.now() + 10 * 60_000, tries: 0 });

    console.log('\n  Pair a phone with Price Drop Radar on this PC');
    console.log('  =============================================');
    console.log('  On your phone: Settings > PC Link > Find my PC (or type an address below) > Pair');
    console.log(`  PC address:  ${listLocalAddresses().join(', ') || '127.0.0.1'}`);
    console.log(`  Code:        ${code}`);
    console.log('\n  Code valid for 10 minutes. Waiting for phone...');

    const deadline = Date.now() + 10 * 60_000;
    const poll = setInterval(() => {
      const nowCount = readJsonSafe(devicesFile, []).length;
      if (nowCount > beforeCount) {
        clearInterval(poll);
        console.log('\n  Paired! You can close this window.');
        process.exit(0);
      }
      if (Date.now() > deadline) {
        clearInterval(poll);
        try { fs.unlinkSync(pairFile); } catch {}
        console.log('\n  Pairing timed out.');
        process.exit(1);
      }
    }, 1000);
  } else if (cmd === 'forget') {
    writeJsonAtomic(path.join(stateDir, 'devices.json'), []);
    console.log('All paired phones removed.');
  }
}
