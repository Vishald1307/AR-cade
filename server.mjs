// Serves the laptop page on this machine only, and the phone page on the Wi-Fi.
// Passes messages between the phone page and the laptop page, and saves what the phone sends.
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { WebSocketServer } from 'ws';

const root = import.meta.dirname;

// Set HOST yourself if this picks the wrong network.
function wifiAddress() {
  const found = Object.entries(networkInterfaces())
    .flatMap(([name, list]) => list.map(a => ({ name, ...a })))
    .filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .sort((a, b) => /wi-?fi|wlan/i.test(b.name) - /wi-?fi|wlan/i.test(a.name));
  if (!found.length) throw new Error('No network found. Connect the laptop to Wi-Fi, then start again.');
  return found[0].address;
}

// Phone cameras need HTTPS. One certificate per address is kept, so the phone warns only once.
function certificate(host) {
  const dir = join(root, '.cert');
  const key = join(dir, `${host}.key`);
  const cert = join(dir, `${host}.crt`);
  if (!existsSync(cert)) {
    mkdirSync(dir, { recursive: true });
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '800',
      '-subj', '/CN=swing-game', '-addext', `subjectAltName=IP:${host}`,
      '-keyout', key, '-out', cert], { stdio: 'pipe' });
  }
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

// One file per phone connection, one message per line: body points, the object's cut-out picture, game results. Never video.
function record(dir) {
  mkdirSync(dir, { recursive: true });
  const now = new Date();
  const time = `${now.toLocaleString('sv').replace(' ', '_').replaceAll(':', '-')}-${String(now.getMilliseconds()).padStart(3, '0')}`;
  return createWriteStream(join(dir, `${time}.jsonl`), { flags: 'a' }).on('error', e => console.error(`Recording failed: ${e.message}`));
}

export async function start({ host = process.env.HOST || wifiAddress(), laptopPort = 8080, phonePort = 8443,
  recordings = join(root, 'recordings') } = {}) {
  const key = randomBytes(12).toString('base64url');
  const hasKey = req => URL.parse(req.url, 'http://x')?.searchParams.get('k') === key;
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  const laptops = new Set();
  let phone = null;
  let file = null;
  const latest = new Map(); // Newest phone message of each type, for laptop pages opened later.
  let laptopUrl, phoneUrl, join_;

  const tellLaptops = text => laptops.forEach(l => l.send(text));

  const send = (res, status, body, type = 'text/plain') =>
    res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body);
  const serve = (res, name) => name
    ? send(res, 200, readFileSync(join(root, name)), name.endsWith('.js') ? 'text/javascript' : 'text/html')
    : send(res, 404, 'Not found');
  const laptopFiles = new Map([['/', 'laptop.html'], ['/swing.js', 'swing.js']]);
  const phoneFiles = new Map([['/phone', 'phone.html'], ['/object.js', 'object.js']]);

  const laptopServer = http.createServer((req, res) => serve(res, laptopFiles.get(req.url)));

  const phoneServer = https.createServer(certificate(host), (req, res) =>
    hasKey(req) ? serve(res, phoneFiles.get(URL.parse(req.url, 'http://x').pathname))
      : send(res, 403, 'This link is old. Scan the QR code on the laptop again.'));

  const upgrade = (server, allowed, joined) => server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (!allowed(req)) return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    sockets.handleUpgrade(req, socket, head, ws => { ws.on('error', () => ws.terminate()); joined(ws); });
  });

  // The origin check stops other websites open on the laptop from listening.
  upgrade(laptopServer, req => req.headers.origin === laptopUrl, ws => {
    laptops.add(ws);
    ws.on('close', () => laptops.delete(ws));
    ws.on('message', data => {
      const text = data.toString();
      phone?.send(text);
      if (text.startsWith('{"type":"result"')) file?.write(`${text}\n`);
    });
    ws.send(join_);
    latest.forEach(text => ws.send(text));
  });

  // ponytail: a phone that loses Wi-Fi without closing stays "connected" for a while.
  // Step 2 streams points, so the laptop can then judge by the age of the last point.
  upgrade(phoneServer, hasKey, ws => {
    phone?.close();
    phone = ws;
    file?.end();
    file = record(recordings);
    latest.clear();
    ws.on('message', data => {
      if (ws !== phone) return;
      const text = data.toString();
      latest.set(text.match(/^\{"type":"(\w+)"/)?.[1], text);
      file.write(`${text}\n`);
      tellLaptops(text);
    });
    ws.on('close', () => {
      if (ws !== phone) return;
      file.end();
      phone = file = null;
      latest.clear();
      tellLaptops('{"type":"gone"}');
    });
  });

  laptopServer.listen(laptopPort, 'localhost');
  phoneServer.listen(phonePort, host);
  await Promise.all([once(laptopServer, 'listening'), once(phoneServer, 'listening')]);

  laptopUrl = `http://localhost:${laptopServer.address().port}`;
  phoneUrl = `https://${host}:${phoneServer.address().port}/phone?k=${key}`;
  join_ = JSON.stringify({ type: 'join', url: phoneUrl, qr: await QRCode.toDataURL(phoneUrl, { width: 480, margin: 2 }) });

  return {
    laptopUrl, phoneUrl,
    close() {
      sockets.clients.forEach(c => c.terminate());
      laptopServer.close();
      phoneServer.close();
    },
  };
}

if (import.meta.main) {
  const { laptopUrl } = await start();
  console.log(`Open this on the laptop: ${laptopUrl}`);
}
