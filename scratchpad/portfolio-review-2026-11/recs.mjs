/** 처음 디자인(추천 첫째)이 실제 작가 75명에게 무엇이 되는가 — node recs.mjs (5173 → 4000 복제본, 공개 API) */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js';
import { execSync } from 'node:child_process';
const env = execSync("grep '^#DATABASE_URL_PROD_REPLICA' /home/jho4255/ArtLink/backend/.env").toString().replace(/^#[A-Z_]+="([^"?]+)[\s\S]*/, '$1');
const ids = execSync(`psql "${env}" -At -c "select u.id from \\"User\\" u join \\"Portfolio\\" p on p.\\"userId\\"=u.id where u.role='ARTIST' and u.\\"deletedAt\\" is null and exists(select 1 from \\"PortfolioImage\\" i where i.\\"portfolioId\\"=p.id) order by u.id"`).toString().trim().split('\n').map(Number);
const b = await pw.chromium.launch(); const p = await b.newPage(); await p.addInitScript(() => { navigator.sendBeacon = () => true; });
await p.goto('http://localhost:5173/terms', { waitUntil: 'domcontentloaded' });
const rows = await p.evaluate(async (ids) => {
  const [a, d, art] = await Promise.all([import('/src/lib/artworkAnalysis.ts'), import('/src/lib/portfolioDirection.ts'), import('/src/lib/artwork.ts')]);
  const out = [];
  for (const id of ids) {
    const pf = await (await fetch('/api/portfolio/' + id)).json(); if (!pf.user) continue;
    const c = a.analyzePortfolio({ images: pf.images, seriesInfo: pf.seriesInfo, statement: pf.statement, biography: pf.biography, careerCount: Object.values(art.normalizeCareer(pf.career)).reduce((n, l) => n + l.length, 0), aspects: a.aspectMap(pf.images) });
    const r = d.recommendDirections(c);
    out.push({ id, n: c.works, cap: +c.captioned.toFixed(2), desc: +c.described.toFixed(2), land: +c.mix.landscape.toFixed(2), port: +c.mix.portrait.toFixed(2), st: c.hasStatement, first: r[0].direction.key, s: r.map((x) => x.direction.key + ':' + x.score).join(' ') });
  }
  return out;
}, ids);
const n = {}; for (const r of rows) n[r.first] = (n[r.first] || 0) + 1;
console.log(n); console.table(rows.map(({ id, n, cap, desc, land, port, st, s }) => ({ id, n, cap, desc, land, port, st, s })));
await b.close();
