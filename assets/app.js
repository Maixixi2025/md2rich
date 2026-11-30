// md2rich — Markdown to Rich Text converter
// 100% client-side. Zero server. Zero tracking.

import { marked } from 'https://cdn.jsdelivr.net/npm/marked@11.1.1/+esm';

// Platform tag whitelists — based on platform docs / open-source specs. Adjust based on real-world testing.
const PLATFORMS = {
  'linkedin': {
    name: 'LinkedIn',
    mode: 'markdown-hint',  // LinkedIn doesn't support rich paste reliably
    note: 'LinkedIn does not support rich text paste. Output as Markdown-hint text — use a tool like Markdown Here to render in LinkedIn.'
  },
  'medium': {
    name: 'Medium',
    allowedTags: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'strong', 'b', 'em', 'i',
                  'a', 'blockquote', 'ul', 'ol', 'li', 'br', 'pre', 'code', 'hr',
                  'figure', 'figcaption', 'img', 'iframe'],
    stripTags: ['table', 'thead', 'tbody', 'tr', 'td', 'th'],
    imagePolicy: 'passthrough',  // Medium supports <img> via paste
    note: 'Paste into Medium editor (Cmd+V). Images will be uploaded by Medium.'
  },
  'html': {
    name: 'HTML (any)',
    allowedTags: ['*'],  // No restriction
    imagePolicy: 'passthrough',
    note: 'Pure HTML — works anywhere that accepts rich text.'
  },
  'x-articles': {
    name: 'X Articles (X Premium)',
    allowedTags: ['h2', 'h3', 'h4', 'p', 'strong', 'b', 'em', 'i', 's', 'del',
                  'a', 'blockquote', 'ul', 'ol', 'li', 'br', 'pre', 'code', 'hr',
                  'figure', 'figcaption'],
    stripTags: ['h1', 'img', 'table', 'thead', 'tbody', 'tr', 'td', 'th'],
    imagePolicy: 'placeholder',  // X Articles doesn't support direct image embed via paste
    note: 'X Premium only. Whitelist based on mdpress spec — may need calibration with real X Premium account. Images replaced with [Image] placeholder.'
  },
  'markdown': {
    name: 'Raw Markdown',
    mode: 'passthrough',
    note: 'Returns your markdown as plain text (no conversion).'
  }
};

// Initialize EasyMDE
const easyMDE = new EasyMDE({
  element: document.getElementById('editor'),
  autofocus: false,
  spellChecker: false,
  status: false,
  toolbar: ["bold", "italic", "heading", "|", "quote", "unordered-list", "ordered-list", "|", "link", "image", "code", "table", "|", "preview", "side-by-side", "fullscreen", "|", "guide"],
  minHeight: '400px',
  placeholder: 'Type or paste your markdown here...'
});

// Configure marked
marked.setOptions({
  gfm: true,
  breaks: true,
  headerIds: false,
  mangle: false
});

const previewEl = document.getElementById('preview');
const charCountEl = document.getElementById('char-count');
const platformEl = document.getElementById('platform');
const copyBtn = document.getElementById('copy-rich');
const downloadBtn = document.getElementById('download-html');
const clearBtn = document.getElementById('clear');
const statusEl = document.getElementById('status');

function getMarkdown() {
  return easyMDE.value();
}

function setStatus(msg, type = 'info') {
  statusEl.textContent = msg;
  statusEl.className = 'mt-3 text-sm ' +
    (type === 'success' ? 'text-emerald-600' :
     type === 'error' ? 'text-red-600' :
     'text-gray-600');
}

function updatePreview() {
  const md = getMarkdown();
  charCountEl.textContent = `${md.length} chars`;
  try {
    const html = marked.parse(md);
    const clean = DOMPurify.sanitize(html, { ADD_ATTR: ['target', 'rel'] });
    previewEl.innerHTML = clean;
  } catch (e) {
    previewEl.textContent = 'Preview error: ' + e.message;
  }
}

// Apply platform-specific filtering
function applyPlatform(html, platformKey) {
  const p = PLATFORMS[platformKey];
  if (!p || p.mode === 'passthrough') return html;

  // Strip disallowed tags (keep text content)
  let filtered = html;
  if (p.allowedTags && !p.allowedTags.includes('*')) {
    const allowed = p.allowedTags.join(',');
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const walker = document.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
    const toRemove = [];
    let node;
    while (node = walker.nextNode()) {
      if (!allowed.includes(node.tagName.toLowerCase())) {
        toRemove.push(node);
      }
    }
    toRemove.forEach(n => {
      // Keep text content, unwrap
      const parent = n.parentNode;
      while (n.firstChild) parent.insertBefore(n.firstChild, n);
      parent.removeChild(n);
    });
    filtered = doc.body.innerHTML;
  }

  // Image policy
  if (p.imagePolicy === 'placeholder') {
    filtered = filtered.replace(/<img[^>]*>/gi, '[Image]');
    filtered = filtered.replace(/\[!\[([^\]]*)\]\([^\)]*\)\]\(([^\)]*)\)/g, '[$1]($2)');
  }

  return filtered;
}

// Convert MD to platform-specific HTML
function convertForPlatform(md, platformKey) {
  const p = PLATFORMS[platformKey];

  if (p.mode === 'markdown-hint') {
    // Return MD as plain text with hint header
    return {
      type: 'text',
      content: `【Tip: This is Markdown format. Use a browser extension like "Markdown Here" to render in LinkedIn.】

${md}`,
      note: p.note
    };
  }

  if (p.mode === 'passthrough' && platformKey === 'markdown') {
    return { type: 'text', content: md, note: p.note };
  }

  // Default: MD → HTML
  const raw = marked.parse(md);
  const filtered = applyPlatform(raw, platformKey);
  const clean = DOMPurify.sanitize(filtered);
  return { type: 'html', content: clean, note: p.note };
}

// Copy rich text to clipboard
async function copyAsRichText() {
  const md = getMarkdown();
  if (!md.trim()) {
    setStatus('Nothing to copy — editor is empty.', 'error');
    return;
  }
  const platform = platformEl.value;
  const result = convertForPlatform(md, platform);

  try {
    if (result.type === 'text') {
      await navigator.clipboard.writeText(result.content);
      setStatus(`✅ Copied as plain text (${PLATFORMS[platform].name}). ${result.note}`, 'success');
    } else {
      const htmlBlob = new Blob([result.content], { type: 'text/html' });
      const textBlob = new Blob([md], { type: 'text/plain' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': htmlBlob,
          'text/plain': textBlob
        })
      ]);
      setStatus(`✅ Copied as rich text (${PLATFORMS[platform].name}). ${result.note}`, 'success');
    }
  } catch (e) {
    setStatus(`❌ Copy failed: ${e.message}. Try Cmd+C manually after selecting.`, 'error');
  }
}

// Download — export exactly what the preview shows. The platform
// filtering in convertForPlatform() exists for clipboard paste
// (e.g. Medium strips tables on paste); a downloaded .html file
// must be the faithful conversion, tables included. Raw Markdown
// mode downloads the source as a .md file instead of wrapping it
// in an HTML shell that pretends to be converted output.
function downloadHTML() {
  const md = getMarkdown();
  if (!md.trim()) {
    setStatus('Nothing to download — editor is empty.', 'error');
    return;
  }
  const platform = platformEl.value;

  if (platform === 'markdown') {
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `md2rich-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus(`✅ Downloaded Markdown source (.md).`, 'success');
    return;
  }

  const html = DOMPurify.sanitize(marked.parse(md), { ADD_ATTR: ['target', 'rel'] });

  const fullHTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>md2rich export</title>
<style>
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 720px; margin: 2rem auto; padding: 0 1rem; line-height: 1.6; }
h1, h2, h3 { line-height: 1.3; }
code { background: #f4f4f4; padding: 2px 6px; border-radius: 3px; }
pre { background: #f4f4f4; padding: 1rem; border-radius: 6px; overflow-x: auto; }
blockquote { border-left: 4px solid #ddd; padding-left: 1rem; color: #555; margin-left: 0; }
img { max-width: 100%; }
</style>
</head>
<body>
${html}
<hr>
<p><small>Generated by <a href="https://md2rich.com">md2rich.com</a></small></p>
</body>
</html>`;

  const blob = new Blob([fullHTML], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `md2rich-${Date.now()}.html`;
  a.click();
  URL.revokeObjectURL(url);
  setStatus(`✅ Downloaded HTML file.`, 'success');
}

// Clear — two-step inline confirm. The old code used native
// confirm(), which some browsers / automated environments
// auto-dismiss (returning false), so the button appeared dead:
// no dialog, no effect. First click arms, second click clears,
// 5s timeout disarms.
let clearArmed = false;
let clearArmTimer = null;

function disarmClear() {
  clearArmed = false;
  clearBtn.textContent = 'Clear';
  if (clearArmTimer) { clearTimeout(clearArmTimer); clearArmTimer = null; }
  setStatus('Ready. Type or paste Markdown \u2192 pick platform \u2192 Copy as Rich Text.', 'info');
}

function clearAll() {
  if (!clearArmed) {
    clearArmed = true;
    clearBtn.textContent = 'Click again to clear';
    setStatus('Click Clear again to confirm \u2014 this empties the editor.', 'info');
    clearArmTimer = setTimeout(disarmClear, 5000);
    return;
  }
  disarmClear();
  easyMDE.value('');
  updatePreview();
  setStatus('Editor cleared.', 'info');
}

// Wire up events
easyMDE.codemirror.on('change', updatePreview);
copyBtn.addEventListener('click', copyAsRichText);
downloadBtn.addEventListener('click', downloadHTML);
clearBtn.addEventListener('click', clearAll);

// Initial render
updatePreview();
setStatus('Ready. Type or paste Markdown → pick platform → Copy as Rich Text.', 'info');
