// Run: npm test. Uses free ports on this machine only, no camera needed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import tls from 'node:tls';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { start } from './server.mjs';

let game;
const recordings = mkdtempSync(join(tmpdir(), 'swing-test-'));
before(async () => { game = await start({ host: '127.0.0.1', laptopPort: 0, phonePort: 0, recordings }); });
after(() => { game.close(); rmSync(recordings, { recursive: true }); });

const statusOf = url => new Promise((resolve, reject) =>
  https.get(url, { rejectUnauthorized: false }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject));

// Opens a socket and keeps every message, so none is lost before the test looks.
function open(url, options) {
  const socket = new WebSocket(url, { rejectUnauthorized: false, ...options });
  const seen = [];
  socket.on('message', data => { seen.push(JSON.parse(data)); socket.emit('seen'); });
  socket.next = async type => {
    for (;;) {
      const i = seen.findIndex(m => m.type === type);
      if (i >= 0) return seen.splice(i, 1)[0];
      await once(socket, 'seen', { signal: AbortSignal.timeout(2000) });
    }
  };
  return socket;
}
const laptop = () => open(game.laptopUrl.replace('http', 'ws'), { origin: game.laptopUrl });
const phone = () => open(game.phoneUrl.replace('https', 'wss'));
const refused = async socket => {
  const [error] = await once(socket, 'error');
  assert.match(error.message, /403/);
};

test('phone message reaches laptop, and laptop learns when phone leaves', async () => {
  const screen = laptop();
  const join = await screen.next('join');
  assert.equal(join.url, game.phoneUrl);
  assert.match(join.qr, /^data:image\/png/);

  const camera = phone();
  await once(camera, 'open');
  camera.send(JSON.stringify({ type: 'phone', camera: { width: 1280, height: 720, fps: 30 } }));
  assert.equal((await screen.next('phone')).camera.fps, 30);

  camera.close();
  await screen.next('gone');
  screen.close();
});

test('phone messages are saved on disk, with no laptop page open', async () => {
  const camera = phone();
  await once(camera, 'open');
  camera.send(JSON.stringify({ type: 'points', t: 777 }));
  camera.send(JSON.stringify({ type: 'points', t: 778 }));
  const saved = () => readdirSync(recordings).map(f => readFileSync(join(recordings, f), 'utf8')).find(text => text.includes('777'));
  for (let i = 0; i < 40 && !saved()?.includes('778'); i++) await new Promise(r => setTimeout(r, 50));
  assert.deepEqual(saved().trim().split('\n').map(line => JSON.parse(line).t), [777, 778]);
  camera.close();
  await once(camera, 'close');
});

test('laptop answers reach the phone, so the phone can measure delay', async () => {
  const screen = laptop();
  const camera = phone();
  await Promise.all([once(screen, 'open'), once(camera, 'open')]);
  screen.send(JSON.stringify({ type: 'seen', t: 12.5 }));
  assert.equal((await camera.next('seen')).t, 12.5);
  camera.close(); screen.close();
});

test('laptop page opened after the phone still sees the phone', async () => {
  const first = laptop();
  const camera = phone();
  await once(camera, 'open');
  camera.send(JSON.stringify({ type: 'phone', camera: null }));
  await first.next('phone');

  const late = laptop();
  await late.next('phone');
  camera.close(); first.close(); late.close();
});

test('a late laptop page also gets the scanned object, not only the newest message', async () => {
  const first = laptop();
  const camera = phone();
  await once(camera, 'open');
  camera.send(JSON.stringify({ type: 'object', picture: 'x' }));
  camera.send(JSON.stringify({ type: 'points', t: 1 }));
  await first.next('points');
  const late = laptop();
  assert.equal((await late.next('object')).picture, 'x');
  await late.next('points');
  camera.close(); first.close(); late.close();
});

test('game results are saved with the recording', async () => {
  const screen = laptop();
  const camera = phone();
  await Promise.all([once(screen, 'open'), once(camera, 'open')]);
  screen.send(JSON.stringify({ type: 'result', score: 4321 }));
  await camera.next('result');
  const saved = () => readdirSync(recordings).some(f => readFileSync(join(recordings, f), 'utf8').includes('4321'));
  for (let i = 0; i < 40 && !saved(); i++) await new Promise(r => setTimeout(r, 50));
  assert.ok(saved());
  camera.close(); screen.close();
});

test('only the listed files are served', async () => {
  assert.equal(await statusOf(game.phoneUrl.replace('/phone', '/object.js')), 200);
  for (const path of ['/server.mjs', '/.cert/127.0.0.1.key', '/..%2fserver.mjs']) assert.equal(await statusOf(game.phoneUrl.replace('/phone', path)), 404);
});

test('a device without the key is refused', async () => {
  const wrong = game.phoneUrl.replace(/k=.*/, 'k=wrong');
  assert.equal(await statusOf(game.phoneUrl), 200);
  assert.equal(await statusOf(wrong), 403);
  assert.equal(await statusOf(wrong.replace('/phone', '/object.js')), 403);
  await refused(open(wrong.replace('https', 'wss')));
});

test('another website open on the laptop cannot listen in', async () => {
  await refused(open(game.laptopUrl.replace('http', 'ws'), { origin: 'https://example.com' }));
});

test('a broken request does not stop the server', async () => {
  const { port } = new URL(game.phoneUrl);
  const socket = tls.connect({ host: '127.0.0.1', port, rejectUnauthorized: false });
  socket.end('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  socket.resume();
  await once(socket, 'close');
  assert.equal(await statusOf(game.phoneUrl), 200);
});
