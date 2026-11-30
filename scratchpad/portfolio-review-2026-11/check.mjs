import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js'; import { readFileSync, mkdirSync } from 'node:fs';
const map = Object.fromEntries(readFileSync('out/blobmap.txt','utf8').trim().split('\n').map(l=>l.split(' ')));
console.log('map', Object.keys(map).length); mkdirSync('out/canvas', { recursive: true });
const idx = JSON.parse(readFileSync('canvas/project/canvas.json')); const only = process.argv.slice(2); const b = await pw.chromium.launch();
for (const [f, bd] of Object.entries(idx.boards)) { if (only.length && !only.includes(f.replace('.dc.html', ''))) continue; const src = readFileSync('canvas/project/' + f, 'utf8');
  const p = await (await b.newContext({ viewport: { width: bd.w, height: bd.h } })).newPage(); const missing = [];
  await p.route('**/_blob/**', r => { const id = r.request().url().split('/').pop(); if (!map[id]) { missing.push(id); return r.abort(); } r.fulfill({ body: readFileSync('assets/up/' + map[id]), contentType: 'image/jpeg' }); });
  await p.route('http://local.test/', r => r.fulfill({ body: '<!doctype html><html lang="ko"><body style="margin:0"></body></html>', contentType: 'text/html; charset=utf-8' })); await p.goto('http://local.test/');
  const res = await p.evaluate(async (src) => {
    const d = new DOMParser().parseFromString(src, 'text/html'); const code = d.querySelector('script[data-dc-script]').textContent; class DCLogic { constructor() { this.props = {}; } } const vals = new Function('DCLogic', code + '; return new Component().renderVals();')(DCLogic);
    const get = (o, k) => k.split('.').reduce((x, y) => x && x[y], o); const fill = (html, ctx) => html.replace(/\{\{\s*([\w.$]+)\s*\}\}/g, (_, k) => get(ctx, k) ?? '');
    let html = d.querySelector('x-dc').innerHTML; const links = [...d.querySelectorAll('helmet link, x-dc link')].map(l => l.outerHTML).join('');
    html = html.replace(/<helmet>[\s\S]*?<\/helmet>/, ''); html = html.replace(/<sc-for list="\{\{\s*([\w.]+)\s*\}\}" as="(\w+)"[^>]*>([\s\S]*?)<\/sc-for>/g, (_, l, as, inner) => get(vals, l).map(it => fill(inner, { [as]: it })).join('')); html = fill(html, vals);
    document.head.insertAdjacentHTML('beforeend', links); document.body.innerHTML = html; await new Promise(r => setTimeout(r, 1200)); await document.fonts.ready; await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    const root = document.body.firstElementChild; const R = root.getBoundingClientRect(); let maxB = 0, maxR = 0, who = ''; root.querySelectorAll('*').forEach(e => { if (getComputedStyle(e).position === 'absolute' || e.closest('[style*="overflow: hidden"]') !== null && e.closest('[style*="overflow: hidden"]') !== root && e.closest('[style*="overflow: hidden"]')) return; const q = e.getBoundingClientRect(); if (q.bottom > maxB) { maxB = q.bottom; who = e.textContent.trim().slice(0, 30); } maxR = Math.max(maxR, q.right); });
    const cut = [...root.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && getComputedStyle(e).display !== 'inline' && !['IMG'].includes(e.tagName)).map(e => e.tagName + ':' + e.textContent.trim().slice(0, 20)).slice(0, 4);
    return { h: R.height, sh: root.scrollHeight, maxB: Math.round(maxB), maxR: Math.round(maxR), who, cut, broken: [...document.images].filter(i => !i.naturalWidth).length }; }, src);
  await p.screenshot({ path: `out/canvas/${f.replace('.dc.html', '')}.png` }); console.log(f, bd.w + 'x' + bd.h, JSON.stringify(res), missing.length ? 'missing ' + missing : ''); await p.close(); }
await b.close();
