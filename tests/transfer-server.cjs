// Synthetic, throttled loopback endpoint for the Android transfer smoke test.
const http = require('node:http');
const crypto = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const source = Buffer.alloc(8388608, 71);
source.set([80, 75, 3, 4]);
let received = 0;
const server = http.createServer(async (req, res) => {
  function reply(body) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  }
  const path = new URL(req.url, 'http://localhost');
  if (path.pathname === '/test.zip') {
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': source.length });
    for (let i = 0; i < source.length && !res.destroyed; i += 131072) {
      res.write(source.subarray(i, i + 131072));
      await sleep(300);
    }
    return res.end();
  }
  const parts = [];
  for await (const part of req) parts.push(part);
  const data = Buffer.concat(parts);
  if (path.pathname === '/api/v1/auth/login')
    return reply({ ok: true, account: { id: 'test' }, accessToken: 'fixture', refreshToken: 'fixture' });
  if (path.pathname.endsWith('/uploads')) {
    received = 0;
    return reply({ id: 'receipt', received, chunk: 524288 });
  }
  if (path.pathname.endsWith('/pack')) {
    if (
      +path.searchParams.get('offset') !== received ||
      data.length !== 524288 ||
      !data.equals(source.subarray(received, received + data.length)) ||
      req.headers['x-piece-sha256'] !== crypto.createHash('sha256').update(data).digest('hex')
    ) {
      console.log('invalid chunk');
      res.writeHead(400);
      return res.end();
    }
    await sleep(1000);
    received += data.length;
    console.log('Bytes', received);
    return reply({ received });
  }
  if (path.pathname.endsWith('/finish') && received === source.length) return reply({ state: 'done', ok: true });
  if (/^\/(result|failed)\//.test(path.pathname)) {
    console.log(decodeURIComponent(path.pathname));
    if (path.pathname === '/result/Upload-background') server.close();
    return reply({ ok: true });
  }
  res.writeHead(404);
  res.end();
});
server.listen(18572, '127.0.0.1', () => console.log('Local fixture ready'));
setTimeout(() => server.close(), 8 * 60 * 1000).unref();
