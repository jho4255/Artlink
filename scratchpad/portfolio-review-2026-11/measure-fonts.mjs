/**
 * 글꼴 6종의 글자 폭을 브라우저에서 잰다(2000px) → out/metrics.json. 그다음 `python3 gen-metrics.py` 가 `lib/portfolioMetrics.ts` 의 TABLES 를 찍는다.
 * 글꼴 프리셋을 더하거나 바꾸면 다시 돌릴 것. 5183(데모 프론트)이 떠 있어야 한다.
 */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js'; import { writeFileSync } from 'node:fs';
const b = await pw.chromium.launch(); const page = await b.newPage();
await page.addInitScript(() => { navigator.sendBeacon = () => true; });
await page.goto('http://localhost:5183/terms', { waitUntil: 'domcontentloaded' });
const out = await page.evaluate(async () => {
  const m = await import('/src/lib/portfolioFonts.ts');
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = m.PORTFOLIO_FONT_HREF; document.head.appendChild(l);
  await new Promise((r) => { l.onload = r; setTimeout(r, 8000); });
  const FACES = { pretendard: "'Pretendard Variable'", myeongjo: "'Nanum Myeongjo'", notoSerif: "'Noto Serif KR'", gowun: "'Gowun Batang'", plex: "'IBM Plex Sans KR'", nanumGothic: "'Nanum Gothic'" };
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
  const extra = [...'“”‘’·…—–×「」『』《》〈〉【】（）、。，：；！？～№℃㎝㎡㎜°±÷→←↑↓★☆●○■□◆◇▲△▼▽※†‡§¶©®™²³½¼¾éèêëáàâäóòôöúùûüíìîïñçÉÈÀÁÖÜß'];
  // KS X 1001 2350자 근사: 자모 조합 전부(11172)에서 고르게 표본
  const hangul = []; for (let c = 0xac00; c <= 0xd7a3; c += 7) hangul.push(String.fromCharCode(c));
  const hanja = [...'美術館作家展示會個人團體大學校東西南北山水花鳥風月時間'];
  const jamo = [...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ'];
  const kana = [...'あいうえおアイウエオ'];
  const cv = document.createElement('canvas').getContext('2d');
  const res = {};
  for (const [k, fam] of Object.entries(FACES)) for (const w of [400, 700]) {
    const font = `${w} 2000px ${fam}`;
    const all = [...ascii, ...extra, ...hangul, ...hanja, ...jamo, ...kana].join('');
    await document.fonts.load(font, all); await document.fonts.ready;
    cv.font = font + ', monospace';
    const meas = (c) => +(cv.measureText(c).width / 2000).toFixed(4);
    const has = (c) => { cv.font = `${w} 2000px ${fam}, monospace`; const a = cv.measureText(c).width; cv.font = `${w} 2000px ${fam}, serif`; const d = cv.measureText(c).width; cv.font = `${w} 2000px ${fam}, monospace`; return Math.abs(a - d) < 0.5; };
    const H = hangul.map(meas); const mean = H.reduce((a, c) => a + c, 0) / H.length;
    res[`${k}-${w}`] = { loaded: document.fonts.check(font, '가A'), hangul: { min: Math.min(...H), max: Math.max(...H), mean: +mean.toFixed(4) }, ascii: ascii.map(meas), extra: Object.fromEntries(extra.map((c) => [c, meas(c)])), extraHas: extra.filter((c) => !has(c)).join(''), hanja: [Math.min(...hanja.map(meas)), Math.max(...hanja.map(meas))], hanjaMiss: hanja.filter((c) => !has(c)).join(''), jamo: [Math.min(...jamo.map(meas)), Math.max(...jamo.map(meas))], kana: [Math.min(...kana.map(meas)), Math.max(...kana.map(meas))] };
  }
  return res;
});
writeFileSync(new URL('./out/metrics.json', import.meta.url), JSON.stringify(out, null, 1));
for (const [k, v] of Object.entries(out)) console.log(k, v.loaded, 'hangul', v.hangul.min, v.hangul.max, v.hangul.mean, 'sp', v.ascii[0], 'a', v.ascii[65], 'M', v.ascii[45], '0', v.ascii[16], '1', v.ascii[17], '“', v.extra['“'], '…', v.extra['…'], '「', v.extra['「'], '《', v.extra['《'], '·', v.extra['·'], 'miss', v.extraHas, 'hanja', v.hanja.join('~'), v.hanjaMiss, 'jamo', v.jamo.join('~'), 'kana', v.kana.join('~'));
await b.close();
