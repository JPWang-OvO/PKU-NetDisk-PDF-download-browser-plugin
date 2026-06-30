// ==UserScript==
// @name         PKU Disk PDF Link Catcher
// @namespace    local.pdf.catcher
// @version      0.4.0
// @description  Capture PKU disk PDF URL before it is sent to PDF worker.
// @match        https://disk.pku.edu.cn/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const TARGET_PREFIX = 'https://diskasu.pku.edu.cn:10002/Bucket/';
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

  const originalWorkerPostMessage = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function () {
    capture(arguments[0], 'Worker.postMessage');
    return originalWorkerPostMessage.apply(this, arguments);
  };

  const originalPortPostMessage = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function () {
    capture(arguments[0], 'MessagePort.postMessage');
    return originalPortPostMessage.apply(this, arguments);
  };

  const originalFetch = window.fetch;
  window.fetch = function () {
    capture(arguments[0], 'fetch');
    return originalFetch.apply(this, arguments);
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function () {
    capture(arguments[1], 'XMLHttpRequest.open');
    return originalOpen.apply(this, arguments);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureButton);
  } else {
    ensureButton();
  }

  console.log('[PDF catcher] hook installed');
})();
