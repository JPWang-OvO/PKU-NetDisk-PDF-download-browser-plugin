// ==UserScript==
// @name         PKU Disk PDF Link Catcher
// @namespace    local.pdf.catcher
// @version      0.5.0
// @description  Capture PDF links and download PDFs in the current PKU disk folder.
// @match        https://disk.pku.edu.cn/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_download
// @connect      diskasu.pku.edu.cn
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const TARGET_PREFIX = 'https://diskasu.pku.edu.cn:10002/Bucket/';
  const page = unsafeWindow;
  const xhrUrls = new WeakMap();
  let authorization = '';
  let latestPdfUrl = '';

  function extractTargetUrl(text) {
    const start = text.indexOf(TARGET_PREFIX);

    if (start === -1) {
      return '';
    }

    const rest = text.slice(start);
    const end = rest.search(/[\s"'<>\\]/);

    return end === -1 ? rest : rest.slice(0, end);
  }

  function findTargetUrl(value, seen = new WeakSet()) {
    if (typeof value === 'string') {
      return extractTargetUrl(value);
    }

    if (!value || typeof value !== 'object') {
      return '';
    }

    if (seen.has(value)) {
      return '';
    }

    seen.add(value);

    if (typeof value.url === 'string') {
      const url = extractTargetUrl(value.url);

      if (url) {
        return url;
      }
    }

    for (const key of Object.keys(value)) {
      const url = findTargetUrl(value[key], seen);

      if (url) {
        return url;
      }
    }

    return '';
  }

  function ensureButton() {
  let button = document.getElementById('pdf-catcher-button');

  if (button) {
    return button;
  }

  button = document.createElement('button');
  button.id = 'pdf-catcher-button';
  button.type = 'button';
  button.innerHTML = `
    <span id="pdf-catcher-dot"></span>
    <span id="pdf-catcher-label">等待 PDF 链接</span>
  `;

  Object.assign(button.style, {
    position: 'fixed',
    right: '24px',
    bottom: '24px',
    zIndex: '2147483647',
    height: '44px',
    padding: '0 16px',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '9px',
    border: '1px solid rgba(0, 0, 0, 0.08)',
    borderRadius: '999px',
    background: 'rgba(248, 248, 248, 0.82)',
    color: '#1d1d1f',
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif',
    fontSize: '14px',
    fontWeight: '500',
    letterSpacing: '0',
    cursor: 'pointer',
    boxShadow: '0 10px 28px rgba(0, 0, 0, 0.16), 0 1px 2px rgba(0, 0, 0, 0.08)',
    backdropFilter: 'saturate(180%) blur(18px)',
    WebkitBackdropFilter: 'saturate(180%) blur(18px)',
    transition: 'transform 160ms ease, background 160ms ease, box-shadow 160ms ease'
  });

  const dot = button.querySelector('#pdf-catcher-dot');

  Object.assign(dot.style, {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    background: '#8e8e93',
    boxShadow: '0 0 0 4px rgba(142, 142, 147, 0.14)',
    flex: '0 0 auto'
  });

  button.addEventListener('mouseenter', () => {
    button.style.transform = 'translateY(-1px)';
    button.style.background = 'rgba(255, 255, 255, 0.92)';
    button.style.boxShadow = '0 14px 34px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.08)';
  });

  button.addEventListener('mouseleave', () => {
    button.style.transform = 'translateY(0)';
    button.style.background = 'rgba(248, 248, 248, 0.82)';
    button.style.boxShadow = '0 10px 28px rgba(0, 0, 0, 0.16), 0 1px 2px rgba(0, 0, 0, 0.08)';
  });

  button.addEventListener('click', () => {
    if (!latestPdfUrl) {
      console.log('[PDF catcher] 尚未捕获 PDF 下载链接');
      return;
    }

    window.open(latestPdfUrl, '_blank', 'noopener');
  });

  document.documentElement.appendChild(button);
  return button;
}

  function capture(value, source) {
    const url = findTargetUrl(value);

    if (!url) {
      return;
    }

    latestPdfUrl = url;
    const button = ensureButton();
    button.querySelector('#pdf-catcher-label').textContent = '打开 PDF 下载链接';
    button.querySelector('#pdf-catcher-dot').style.background = '#34c759';
    button.querySelector('#pdf-catcher-dot').style.boxShadow = '0 0 0 4px rgba(52, 199, 89, 0.16)';
    console.log('[PDF catcher] captured from ' + source + ':', latestPdfUrl);
  }

  const originalWorkerPostMessage = page.Worker.prototype.postMessage;
  page.Worker.prototype.postMessage = function () {
    capture(arguments[0], 'Worker.postMessage');
    return originalWorkerPostMessage.apply(this, arguments);
  };

  const originalPortPostMessage = page.MessagePort.prototype.postMessage;
  page.MessagePort.prototype.postMessage = function () {
    capture(arguments[0], 'MessagePort.postMessage');
    return originalPortPostMessage.apply(this, arguments);
  };

  const originalFetch = page.fetch;
  page.fetch = function (input, options) {
    const url = typeof input === 'string' ? input : input.url;
    if (isApiUrl(url)) {
      const headers = new Headers(options?.headers || input.headers);
      rememberAuthorization(headers.get('Authorization'));
    }
    capture(arguments[0], 'fetch');
    return originalFetch.apply(this, arguments);
  };

  const originalOpen = page.XMLHttpRequest.prototype.open;
  page.XMLHttpRequest.prototype.open = function () {
    xhrUrls.set(this, String(arguments[1]));
    capture(arguments[1], 'XMLHttpRequest.open');
    return originalOpen.apply(this, arguments);
  };

  const originalSetHeader = page.XMLHttpRequest.prototype.setRequestHeader;
  page.XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (name.toLowerCase() === 'authorization' && isApiUrl(xhrUrls.get(this))) {
      rememberAuthorization(value);
    }
    return originalSetHeader.apply(this, arguments);
  };

  function isApiUrl(value) {
    if (!value) return false;
    const url = new URL(value, location.href);
    return url.origin === location.origin && url.pathname.startsWith('/api/');
  }

  function rememberAuthorization(value) {
    if (value) authorization = value;
  }

  function folderId() {
    const match = location.pathname.match(/^\/anyshare\/[^/]+\/dir\/(.+?)\/?$/);
    return match ? 'gns://' + decodeURIComponent(match[1]) : '';
  }

  async function apiJson(path, body) {
    if (!authorization) throw new Error('尚未取得登录状态，请刷新文件夹页面后重试');
    const response = await originalFetch.call(page, path, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
        'X-Language': document.documentElement.lang || 'zh-CN'
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!response.ok) {
      const error = new Error(response.status === 401
        ? '登录认证无效或已过期（HTTP 401），请重新登录并刷新文件夹页面'
        : `网盘接口返回 HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  async function listPdfs(id) {
    const files = [];
    const ids = new Set();
    const markers = new Set();
    let marker = '';
    do {
      if (stopRequested || folderId() !== id) throw new Error('已停止：停止请求或当前文件夹已改变');
      const query = new URLSearchParams({
        limit: '100', sort: 'name', direction: 'asc', permission_attributes_required: 'false'
      });
      if (marker) query.set('marker', marker);
      const data = await apiJson(`/api/efast/v1/folders/${encodeURIComponent(id)}/sub_objects?${query}`);
      if (!Array.isArray(data.files) || typeof data.next_marker !== 'string') {
        throw new Error('文件列表接口格式已改变，未开始下载');
      }
      for (const file of data.files) {
        if (!/\.pdf$/i.test(file.name) || ids.has(file.id)) continue;
        if (typeof file.id !== 'string' || !file.id.startsWith(id + '/')) {
          throw new Error('文件列表包含无效文件 ID，未开始下载');
        }
        ids.add(file.id);
        files.push(file);
      }
      marker = data.next_marker;
      if (marker && markers.has(marker)) throw new Error('文件列表分页未前进，未开始下载');
      markers.add(marker);
    } while (marker);
    return files;
  }

  async function pdfUrl(file) {
    const data = await apiJson('/api/open-doc/v1/file-edit', {
      id: file.id.split('/').pop(), tool: 'foxit_online', version: ''
    });
    if (data.status !== 'completed' || typeof data.url !== 'string' || !data.url.startsWith(TARGET_PREFIX)) {
      throw new Error('未取得可用的 PDF 链接');
    }
    return data.url;
  }

  function downloadPdf(url, name) {
    return new Promise((resolve, reject) => {
      GM_download({
        url,
        name: name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_'),
        saveAs: false,
        onload: resolve,
        onerror: error => {
          const code = error?.error || 'unknown';
          const failure = new Error(`下载失败：${code}`);
          failure.fatal = ['not_enabled', 'not_permitted', 'not_supported', 'not_whitelisted'].includes(code);
          reject(failure);
        },
        ontimeout: () => reject(new Error('下载超时'))
      });
    });
  }

  let running = false;
  let stopRequested = false;
  let batchPanel;
  let batchStart;
  let batchStop;
  let batchStatus;
  let batchFailures;

  async function downloadFolder() {
    const id = folderId();
    if (running || !id) return;
    running = true;
    stopRequested = false;
    batchStart.disabled = true;
    batchStop.hidden = false;
    batchFailures.replaceChildren();
    let completed = 0;
    let failed = 0;
    let processed = 0;
    try {
      batchStatus.textContent = '正在读取完整 PDF 列表…';
      const files = await listPdfs(id);
      for (const file of files) {
        if (stopRequested || folderId() !== id) break;
        batchStatus.textContent = `${processed + 1}/${files.length}：${file.name}（成功 ${completed}，失败 ${failed}）`;
        try {
          const url = await pdfUrl(file);
          if (stopRequested || folderId() !== id) break;
          await downloadPdf(url, file.name);
          completed++;
        } catch (error) {
          failed++;
          const item = document.createElement('li');
          item.textContent = `${file.name}：${error.message}`;
          batchFailures.appendChild(item);
          if (error.fatal || error.status === 401 || error.status === 403) throw error;
        }
        processed++;
      }
      const state = processed === files.length ? '处理结束' : '已停止';
      batchStatus.textContent = `${state}：共 ${files.length} 个 PDF，成功 ${completed}，失败 ${failed}，未处理 ${files.length - processed}`;
    } catch (error) {
      batchStatus.textContent = `已停止：${error.message}（成功 ${completed}，失败 ${failed}）`;
    } finally {
      running = false;
      batchStart.disabled = false;
      batchStop.hidden = true;
    }
  }

  function ensureBatchPanel() {
    if (!batchPanel) {
      batchPanel = document.createElement('section');
      batchPanel.id = 'pdf-catcher-batch';
      Object.assign(batchPanel.style, {
        position: 'fixed', right: '24px', bottom: '80px', zIndex: '2147483647',
        width: '320px', maxWidth: 'calc(100vw - 48px)', padding: '14px',
        borderRadius: '12px', background: '#f8f8f8', color: '#1d1d1f',
        boxShadow: '0 4px 24px #0003', font: '13px/1.6 sans-serif'
      });
      batchStart = document.createElement('button');
      batchStart.textContent = '下载当前文件夹全部 PDF';
      batchStart.addEventListener('click', downloadFolder);
      batchStop = document.createElement('button');
      batchStop.textContent = '停止';
      batchStop.hidden = true;
      batchStop.style.marginLeft = '8px';
      batchStop.addEventListener('click', () => {
        stopRequested = true;
        batchStatus.textContent = '停止请求已收到，等待当前操作结束…';
      });
      batchStatus = document.createElement('div');
      batchStatus.textContent = '仅下载当前目录的 PDF，不包含子文件夹。';
      batchStatus.setAttribute('role', 'status');
      batchFailures = document.createElement('ul');
      Object.assign(batchFailures.style, { maxHeight: '160px', overflow: 'auto', overflowWrap: 'anywhere' });
      batchPanel.append(batchStart, batchStop, batchStatus, batchFailures);
      document.documentElement.appendChild(batchPanel);
    }
    batchPanel.hidden = !folderId() && !running;
  }

  function initUi() {
    ensureButton();
    ensureBatchPanel();
    // AnyShare switches directories without reloading the document.
    new MutationObserver(ensureBatchPanel).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUi);
  } else {
    initUi();
  }

  console.log('[PDF catcher] hook installed');
})();
