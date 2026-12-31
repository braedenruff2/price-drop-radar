import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

import {
  createPcLinkServers,
  derivePairKey,
  generatePairCode,
  isPrivateOrTailscaleIp
} from '../pc/pdr_pc.mjs';

function httpsJson(port, method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        rejectUnauthorized: false,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          let json = {};
          try { json = JSON.parse(raw); } catch { json = { raw }; }
          resolve({ status: res.statusCode, json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Private & Tailscale IP allowlist allows LAN + 100.64.0.0/10 and blocks public IPs', () => {
  assert.equal(isPrivateOrTailscaleIp('127.0.0.1'), true);
  assert.equal(isPrivateOrTailscaleIp('192.168.4.39'), true);
  assert.equal(isPrivateOrTailscaleIp('100.111.140.83'), true);
  assert.equal(isPrivateOrTailscaleIp('10.0.0.5'), true);
  assert.equal(isPrivateOrTailscaleIp('8.8.8.8'), false);
  assert.equal(isPrivateOrTailscaleIp('1.1.1.1'), false);
});

test('PC Link HTTPS server enforces auth, completes PBKDF2 pairing, syncs autopilot notes, and runs AI chat job', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdr-pclink-test-'));
  const stateDir = path.join(tmpDir, 'pc');
  const notesDir = path.join(tmpDir, 'drive-notes');
  const dataDir = path.join(tmpDir, 'data');

  const { httpsServer, pairFile } = createPcLinkServers({
    stateDir,
    notesDir,
    config: {
      port: 0,
      checkIntervalMinutes: 0,
      defaultZipCode: 'A1A 1A1',
      dataDir,
      stateFile: path.join(dataDir, 'state.json'),
      outboxDir: path.join(dataDir, 'outbox'),
      email: { mode: 'outbox', to: 'test@example.com', from: 'Test <test@example.com>', smtpHost: '', smtpPort: 587, smtpSecure: false, smtpUser: '', smtpPass: '' },
      apis: {},
      ai: {}
    },
    aiRunner: async ({ engine, message }) =>
      `Realistic Canadian street price is $45-$85 CAD for "${message}".\n\`\`\`watch\n{"name":"Braun MultiQuick Immersion Blender","keyword":"braun multiquick|immersion blender","targetPrice":55,"storeName":"RedFlagDeals / Flyers"}\n\`\`\``,
    releaseFetcher: async (url) => {
      if (url.endsWith('/version.json')) {
        return { ok: true, text: async () => JSON.stringify({ code: 10000003, name: '0.1.3', size: 4 }) };
      }
      if (url.endsWith('/PriceDropRadar.apk')) {
        return { ok: true, arrayBuffer: async () => Uint8Array.from([80, 75, 3, 4]).buffer };
      }
      return { ok: false };
    }
  });

  await new Promise((r) => httpsServer.listen(0, '127.0.0.1', r));
  const { port } = httpsServer.address();

  try {
    // 1. Unauthenticated ping rejected
    const unauth = await httpsJson(port, 'GET', '/v1/ping');
    assert.equal(unauth.status, 401);

    // 2. Mutual-auth PBKDF2 pairing handshake
    const code = generatePairCode();
    const key = derivePairKey(code);
    fs.writeFileSync(
      pairFile,
      JSON.stringify({ keyHex: key.toString('hex'), expiresAt: Date.now() + 60_000, tries: 0 })
    );

    const clientNonce = crypto.randomBytes(16).toString('base64url');
    const startRes = await httpsJson(port, 'POST', '/v1/pair/start', { nonce: clientNonce });
    assert.equal(startRes.status, 200);
    const wantPcProof = crypto.createHmac('sha256', key).update(`pc:${clientNonce}:${startRes.json.serverNonce}`).digest('base64url');
    assert.equal(startRes.json.proof, wantPcProof);

    const phoneProof = crypto.createHmac('sha256', key).update(`phone:${clientNonce}:${startRes.json.serverNonce}`).digest('base64url');
    const finishRes = await httpsJson(port, 'POST', '/v1/pair/finish', { proof: phoneProof, deviceName: 'Pixel 10 Pro' });
    assert.equal(finishRes.status, 200);
    const token = finishRes.json.token;
    assert.ok(token && token.length > 20);

    // 3. Authenticated ping works
    const ping = await httpsJson(port, 'GET', '/v1/ping', null, token);
    assert.equal(ping.status, 200);
    assert.equal(ping.json.ok, true);

    // 4. Autopilot notes sync writes autopilot-notes.md in notesDir
    const noteRes = await httpsJson(
      port,
      'POST',
      '/v1/notes',
      { notes: [{ id: 'n_1', text: 'Add per-unit price comparison', screen: 'watchlist' }] },
      token
    );
    assert.equal(noteRes.status, 200);
    const mdContent = fs.readFileSync(path.join(notesDir, 'autopilot-notes.md'), 'utf8');
    assert.match(mdContent, /Add per-unit price comparison/);

    // Editing an existing note updates notes.json and logs the edit in autopilot-notes.md
    const editRes = await httpsJson(
      port,
      'POST',
      '/v1/notes',
      { notes: [{ id: 'n_1', text: 'Add per-unit price comparison ($/100g)', screen: 'watchlist' }] },
      token
    );
    assert.equal(editRes.status, 200);
    const mdAfterEdit = fs.readFileSync(path.join(notesDir, 'autopilot-notes.md'), 'utf8');
    assert.match(mdAfterEdit, /Add per-unit price comparison \(\$\/100g\)/);

    // 5. Direct AI chat job returns answer + extracted suggestedWatch
    const chatStart = await httpsJson(
      port,
      'POST',
      '/v1/chat',
      { engine: 'claude', message: 'I want an immersion blender' },
      token
    );
    assert.equal(chatStart.status, 202);
    assert.ok(chatStart.json.job);

    await new Promise((r) => setTimeout(r, 50));
    const poll = await httpsJson(port, 'GET', `/v1/job?id=${encodeURIComponent(chatStart.json.job)}`, null, token);
    assert.equal(poll.status, 200);
    assert.equal(poll.json.done, true);
    assert.equal(poll.json.result.suggestedWatch.targetPrice, 55);

    // 6. Self-updater endpoint serves cached GitHub Release version.json & APK
    const relVer = await httpsJson(port, 'GET', '/v1/app/version.json', null, token);
    assert.equal(relVer.status, 200);
    assert.equal(relVer.json.code, 10000003);
    assert.equal(relVer.json.name, '0.1.3');
  } finally {
    httpsServer.close();
  }
});
