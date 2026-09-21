const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const folder = 'gns://root/folder';
const file = n => ({ id: `${folder}/${n}`, name: `${n}.pdf` });

function harness(respond, download = options => options.onload()) {
  const requests = [];
  const saved = [];
  const ui = () => ({ textContent: '', disabled: false, hidden: false, children: [],
    replaceChildren() { this.children = []; }, appendChild(item) { this.children.push(item); } });
  const status = ui();
  const failures = ui();
  function XHR() {}
  XHR.prototype.open = function () {};
  XHR.prototype.setRequestHeader = function () {};
  function Worker() {}
  Worker.prototype.postMessage = function () {};
  function Port() {}
  Port.prototype.postMessage = function () {};
  const page = {
    Worker, MessagePort: Port, XMLHttpRequest: XHR,
    fetch: async (path, options = {}) => {
      requests.push({ path, options });
      const result = await respond(path, options);
      return { ok: true, status: 200, json: async () => result, ...result };
    }
  };
  const context = vm.createContext({
    unsafeWindow: page, window: {}, Headers, URL, URLSearchParams, console: { log() {} },
    location: { origin: 'https://disk.pku.edu.cn', href: 'https://disk.pku.edu.cn/anyshare/zh-cn/dir/root/folder',
      pathname: '/anyshare/zh-cn/dir/root/folder' },
    document: { readyState: 'loading', documentElement: { lang: 'zh-CN' },
      addEventListener() {}, createElement: ui },
    GM_download(options) { saved.push(options.name); download(options); },
    testStatus: status, testFailures: failures, testButton: ui()
  });
  let source = fs.readFileSync(require.resolve('../plugin.js'), 'utf8');
  source = source.replace(/\}\)\(\);\s*$/, `
    batchStatus = testStatus; batchFailures = testFailures;
    batchStart = testButton; batchStop = testButton;
    globalThis.subject = { listPdfs, downloadFolder, folderId,
      stop: () => { stopRequested = true; } };
  })();`);
  vm.runInContext(source, context);
  const xhr = new page.XMLHttpRequest();
  xhr.open('GET', '/api/efast/v1/entry-doc-lib');
  xhr.setRequestHeader('Authorization', 'Bearer test-only');
  return { subject: context.subject, requests, saved, status, failures, context, page };
}

test('lists every page, ignores non-PDFs, and deduplicates IDs', async () => {
  const h = harness(path => new URL(path, 'https://disk.pku.edu.cn').searchParams.has('marker')
    ? { files: [file(1), file(2)], next_marker: '' }
    : { files: [file(1), { id: `${folder}/notes`, name: 'notes.txt' }], next_marker: 'next token' });
  assert.equal((await h.subject.listPdfs(folder)).length, 2);
  assert.match(h.requests[1].path, /marker=next\+token/);
  assert.equal(h.requests[0].options.headers.Authorization, 'Bearer test-only');
});

test('refuses an incomplete or looping file list before downloading', async () => {
  for (const result of [{ files: [] }, { files: [file(1)], next_marker: 'loop' }]) {
    const h = harness(() => result);
    await h.subject.downloadFolder();
    assert.equal(h.saved.length, 0);
    assert.match(h.status.textContent, /格式已改变|分页未前进/);
  }
});

test('serial downloads wait for completion and continue after an individual failure', async () => {
  let finish;
  const h = harness(path => path.includes('sub_objects')
    ? { files: [file(1), file(2), file(3)], next_marker: '' }
    : { status: 'completed', url: 'https://diskasu.pku.edu.cn:10002/Bucket/sample' },
  options => {
    if (options.name === '1.pdf') finish = options.onload;
    else if (options.name === '2.pdf') options.onerror({ error: 'not_succeeded' });
    else options.onload();
  });
  const job = h.subject.downloadFolder();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.saved, ['1.pdf']);
  finish();
  await job;
  assert.deepEqual(h.saved, ['1.pdf', '2.pdf', '3.pdf']);
  assert.match(h.status.textContent, /成功 2，失败 1，未处理 0/);
  assert.equal(h.failures.children.length, 1);
  const body = JSON.parse(h.requests[1].options.body);
  assert.deepEqual(body, { id: '1', tool: 'foxit_online', version: '' });
});

test('stop lets current download finish without starting another', async () => {
  let finish;
  const h = harness(path => path.includes('sub_objects')
    ? { files: [file(1), file(2)], next_marker: '' }
    : { status: 'completed', url: 'https://diskasu.pku.edu.cn:10002/Bucket/sample' },
  options => { finish = options.onload; });
  const job = h.subject.downloadFolder();
  await new Promise(resolve => setImmediate(resolve));
  h.subject.stop();
  finish();
  await job;
  assert.deepEqual(h.saved, ['1.pdf']);
  assert.match(h.status.textContent, /已停止.*未处理 1/);
});

test('changing folders while a preview request is pending prevents the download', async () => {
  let resolvePreview;
  const h = harness(path => path.includes('sub_objects')
    ? { files: [file(1)], next_marker: '' }
    : new Promise(resolve => { resolvePreview = resolve; }));
  const job = h.subject.downloadFolder();
  await new Promise(resolve => setImmediate(resolve));
  h.context.location.pathname = '/anyshare/zh-cn/dir/root/other';
  resolvePreview({ status: 'completed', url: 'https://diskasu.pku.edu.cn:10002/Bucket/sample' });
  await job;
  assert.equal(h.saved.length, 0);
  assert.match(h.status.textContent, /未处理 1/);
});

test('authentication errors stop the queue; foreign download URLs are rejected', async () => {
  for (const result of [{ ok: false, status: 401 },
    { status: 'completed', url: 'https://example.org/file.pdf' }]) {
    const h = harness(path => path.includes('sub_objects')
      ? { files: [file(1)], next_marker: '' } : result);
    await h.subject.downloadFolder();
    assert.equal(h.saved.length, 0);
    assert.equal(h.failures.children.length, 1);
  }
});

test('does not capture credentials sent to another origin', async () => {
  const h = harness(() => ({ files: [], next_marker: '' }));
  const xhr = new h.page.XMLHttpRequest();
  xhr.open('GET', 'https://example.org/api/test');
  xhr.setRequestHeader('Authorization', 'Bearer foreign');
  await h.subject.listPdfs(folder);
  assert.equal(h.requests[0].options.headers.Authorization, 'Bearer test-only');
});
