// The plugin UI's GitHub commit logic against a fake GitHub API that behaves like the real one,
// including its 1 MB limit on the default "contents" response. Run with: npm test
import { readFileSync } from 'fs';
import assert from 'assert';

const html = readFileSync('plugin/ui.html', 'utf8');
const src = html.match(/<script>([\s\S]*)<\/script>/)[1];
const block = src.slice(src.indexOf('const b64'), src.indexOf('function checkSettings'));
const make = (settings, fetch) => new Function('settings', 'fetch', `${block}; return { commitJson };`)(settings, fetch);

function fakeGithub({ existing } = {}) {
  const calls = [];
  const f = async (url, opts = {}) => {
    const path = url.replace('https://api.github.com', '');
    const method = opts.method || 'GET';
    const accept = (opts.headers || {}).Accept;
    calls.push({ method, path, accept, body: opts.body });
    const json = (status, body) => ({ status, ok: status < 300, json: async () => body, text: async () => JSON.stringify(body) });
    if (path === '/repos/o/r') return json(200, { permissions: { push: true }, default_branch: 'main' });
    if (path === '/repos/o/r/branches/main') return json(200, {});
    if (path.startsWith('/repos/o/r/contents/snapshots/library.json?ref=main')) {
      if (!existing) return json(404, { message: 'Not Found' });
      // like GitHub: above 1 MB only the "object" media type works, the default one answers 403 too_large
      if (existing.size > 1024 * 1024 && accept !== 'application/vnd.github.object+json') {
        return json(403, { message: 'This API returns blobs up to 1 MB in size. The requested blob is too large to fetch via the API', errors: [{ code: 'too_large' }] });
      }
      return json(200, { type: 'file', sha: existing.sha, size: existing.size, content: existing.size > 1048576 ? '' : 'e30=', encoding: existing.size > 1048576 ? 'none' : 'base64' });
    }
    if (method === 'PUT' && path === '/repos/o/r/contents/snapshots/library.json') return json(200, {});
    return json(404, { message: 'Not Found' });
  };
  f.calls = calls;
  return f;
}
const settings = () => ({ owner: 'o', repo: 'r', branch: 'main', githubToken: 't' });
const put = (f) => f.calls.find((c) => c.method === 'PUT');

// 1) first save: the file does not exist yet
let f = fakeGithub();
await make(settings(), f).commitJson('snapshots/library.json', { a: 1 }, 'first');
assert.ok(put(f) && !('sha' in JSON.parse(put(f).body)), 'a new file is created without a sha');

// 2) updating a small file
f = fakeGithub({ existing: { sha: 'small123', size: 450 * 1024 } });
await make(settings(), f).commitJson('snapshots/library.json', { a: 2 }, 'update');
assert.equal(JSON.parse(put(f).body).sha, 'small123', 'a small existing file: its sha is sent');

// 3) updating a file above 1 MB — what a schema-2 snapshot is. This failed before the fix.
f = fakeGithub({ existing: { sha: 'big456', size: 3.4 * 1024 * 1024 } });
await make(settings(), f).commitJson('snapshots/library.json', { a: 3 }, 'update big');
const getCall = f.calls.find((c) => c.method === 'GET' && c.path.includes('/contents/'));
assert.equal(getCall.accept, 'application/vnd.github.object+json', 'the sha lookup uses the object media type');
assert.equal(JSON.parse(put(f).body).sha, 'big456', 'a file above 1 MB: its sha is sent, the update goes through');

// 4) the commit content round-trips (UTF-8 survives base64)
f = fakeGithub();
await make(settings(), f).commitJson('snapshots/library.json', { n: 'Zähler “Ü” →' }, 'utf8');
assert.deepEqual(JSON.parse(Buffer.from(JSON.parse(put(f).body).content, 'base64').toString('utf8')), { n: 'Zähler “Ü” →' });

// 5) a large payload (4 MB) is encoded without trouble
f = fakeGithub();
const big = { strings: Array.from({ length: 60000 }, (_, i) => `string number ${i} with some text to make it longer`) };
const t0 = Date.now();
await make(settings(), f).commitJson('snapshots/library.json', big, 'big');
const sent = JSON.parse(put(f).body).content.length;
assert.ok(sent > 4 * 1024 * 1024, `payload is ${(sent / 1048576).toFixed(1)} MB base64`);
assert.ok(Date.now() - t0 < 5000, `encoded in ${Date.now() - t0} ms`);

console.log('✅ plugin ui (github) checks passed');
