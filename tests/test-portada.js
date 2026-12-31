// Progress on the main page tiles (decided 30 December 2026): the % and bar of each Materia and of the whole grade, by the
// rules of the Tema tiles (rounded down, from avanceDesde, ✓ from level 5), and «Ver mi avance» on the main page, always
// visible and the same choice as on the Materia screen; at 1180 × 820, 820 × 1180 and 390 × 844, in the three grades.
// Seed: Ciencias 34 %, Lengua 12 %, Matemáticas 82 %, Sociales 3 % (below avanceDesde: no bar).
// Usage: python3 -m http.server 8765 & node tests/test-portada.js [screenshot folder]   (FONTS=<google fonts ofl folder> for the real fonts)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { smallTargets, lowContrast, pilotMark } = require('./sweep');
const R = (...a) => fs.readFileSync(path.join(__dirname, ...a), 'utf8');
const MOCK = R('mock-supabase.js'), TX = JSON.parse(R('..', 'textos.json')).textos, CFG = JSON.parse(R('..', 'ajustes.json'));
const OUT = process.argv[2] || null, URL = 'http://localhost:8765/', OFL = process.env.FONTS;
const res = []; const ok = (n, c, extra) => res.push([c ? 'PASS' : 'FAIL', n + (c || !extra ? '' : ' → ' + extra)]);
const PLAN = { CIE: .34, LEN: .12, MAT: .82, SOC: .03 }, DOM = CFG.niveles[CFG.niveles.length - 1].desde;
const b64 = f => fs.readFileSync(path.join(OFL, f)).toString('base64');
const FONT = OFL ? `@font-face{font-family:"Bricolage Grotesque";font-weight:200 800;src:url(data:font/ttf;base64,${b64('bricolagegrotesque/BricolageGrotesque[opsz,wdth,wght].ttf')})}`
  + ['Regular:400', 'Bold:700'].map(x => x.split(':')).map(([n, w]) => `@font-face{font-family:"Atkinson Hyperlegible";font-weight:${w};src:url(data:font/ttf;base64,${b64(`atkinsonhyperlegible/AtkinsonHyperlegible-${n}.ttf`)})}`).join('') : null;

function data(g) {
  const bank = JSON.parse(R('..', `questions-${g}.json`)), pr = [], an = [], want = {}; let c = 0, n = 0;
  Object.keys(PLAN).forEach((m, k) => {
    const list = bank.questions.filter(q => q.materia === m), r = Math.ceil(list.length * PLAN[m]), id = `p-${g}-${m}`;
    c += r; n += list.length; want[m] = { x: r / list.length, p: Math.floor(r / list.length * 100) };
    list.slice(0, r).forEach((q, i) => an.push({ prueba_id: id, question_id: q.id, posicion: i + 1, opcion: 'K', correcta: true, tiempo_ms: 4000 }));
    const fin = new Date(Date.now() - 60000 * (k + 1)).toISOString();
    pr.push({ id, grado: g, tipo: 'materia', materia: m, tema: null, started_at: fin, finished_at: fin, duracion_seg: 60, n_correctas: r, n_preguntas: r, puntos: r * 10 });
  });
  want.ALL = { x: c / n, p: Math.floor(c / n * 100) };
  return { pr, an, want };
}
(async () => {
  const b = await chromium.launch();
  for (const g of ['5to', '4to', '6to']) for (const [w, h] of [[1180, 820], [820, 1180], [390, 844]]) {
    const tag = `${g} ${w}`, ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: OUT ? 1.5 : 1 }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await ctx.addInitScript(() => localStorage.setItem('aprueba.v03.avanceCard', JSON.stringify('shown')));
    await p.route('**/cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'application/javascript', body: MOCK }));
    await p.route('**/fonts.googleapis.com/**', r => FONT ? r.fulfill({ contentType: 'text/css', body: FONT }) : r.abort());
    await p.route('**/fonts.gstatic.com/**', r => r.abort());
    const wait = ms => p.waitForTimeout(ms);
    const shot = async n => { if (OUT) await p.screenshot({ path: `${OUT}/portada-${g}-${n}-${w}.png`, fullPage: w === 390 }); };
    const sweep = async s => {
      for (const [k, v] of [['touch areas', await smallTargets(p)], ['contrast', await lowContrast(p)], ['pilot mark', await pilotMark(p)]]) ok(`${tag} ${s}: ${k}`, !v.length, v.join('; '));
      ok(`${tag} ${s}: no horizontal scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    };
    const on = () => p.getAttribute('#avsw', 'aria-checked'), bars = () => p.locator('.tbar').count();
    const heights = () => p.evaluate(() => [...document.querySelectorAll('.mtile, .gtile')].map(e => Math.round(e.getBoundingClientRect().height)).join());
    await p.goto(URL, { waitUntil: 'networkidle' });
    await p.click('#swap'); await p.fill('#email', 'a@x.com'); await p.fill('#pass', 'clave123'); await p.check('#adulto'); await p.click('#go');
    await wait(150); await p.fill('#nick', 'Mariana'); await p.click('#go'); await wait(150);
    await p.click(`[data-g="${g}"]`); await p.click('#go'); await wait(400);
    ok(`${tag} new student: the switch shows, on, no bars`, (await on()) === 'true' && (await p.locator('#avl').innerText()) === TX.avanceSwitch && (await bars()) === 0);
    await shot('nuevo'); await sweep('new');
    const D = data(g);
    await p.evaluate(s => { const d = JSON.parse(localStorage.getItem('mock.db')), uid = JSON.parse(localStorage.getItem('mock.session'));
      s.pr.forEach(x => { x.student_id = uid; }); d.pruebas.push(...s.pr); d.answers.push(...s.an); localStorage.setItem('mock.db', JSON.stringify(d)); }, D);
    await p.reload({ waitUntil: 'networkidle' }); await wait(400);
    const why = [];
    for (const [m, x] of Object.entries(D.want)) {
      const e = p.locator(m === 'ALL' ? '#c-grado' : `.mtile[data-m="${m}"]`), show = x.x >= CFG.avanceDesde, dom = x.x >= DOM;
      if ((await e.locator('.tbar').count()) !== +show) why.push(`${m} bar`);
      if ((await e.locator('.tck').count()) !== +dom) why.push(`${m} ✓`);
      if (show && (await e.locator('.tbar b').innerText()).replace(/\s/g, ' ') !== `${x.p} %`) why.push(`${m} ${await e.locator('.tbar b').innerText()} not ${x.p}`);
      if (show && (await e.locator('.sr').textContent()) !== TX.avanceTotal.replace('{p}', x.p) + (dom ? '. ' + TX.mapaDominado : '')) why.push(`${m} sr`);
    }
    ok(`${tag} bars: real % of each Materia and the grade, none below avanceDesde, ✓ from level 5`, !why.length, why.join('; '));
    const hit = await p.evaluate(() => { const bad = [], B = e => e.getBoundingClientRect();
      for (const t of document.querySelectorAll('.mtile, .gtile')) { const T = B(t), k = [...t.querySelectorAll(':scope > .ic, :scope > svg, :scope > span:not(.hbar), .tbar, .tck')];
        k.forEach((x, i) => { const X = B(x); if (X.left < T.left || X.right > T.right || X.top < T.top || X.bottom > T.bottom) bad.push('outside ' + t.innerText);
          k.slice(i + 1).forEach(y => { const Y = B(y); if (X.right > Y.left + .5 && X.left < Y.right - .5 && X.bottom > Y.top + .5 && X.top < Y.bottom - .5) bad.push(`overlap ${t.innerText}: ${x.className.baseVal ?? x.className}/${y.className}`); }); }); }
      return bad; });
    ok(`${tag} bars: nothing overlaps or leaves its tile`, !hit.length, hit.join('; '));
    const hOn = await heights(); await shot('on'); await sweep('on');
    await p.click('#avsw'); await wait(120);
    ok(`${tag} off: no bars, focus kept, the tiles keep their height`, (await on()) === 'false' && (await bars()) === 0 && (await p.evaluate(() => document.activeElement.id)) === 'avsw' && (await heights()) === hOn);
    await shot('off');
    await p.click('[data-m="CIE"]'); await wait(150);
    ok(`${tag} off here is off on the Materia screen`, (await on()) === 'false' && (await bars()) === 0);
    await p.click('#avsw'); await wait(100); await p.click('[data-rail="home"]'); await wait(150);
    ok(`${tag} on there is on here`, (await on()) === 'true' && (await bars()) > 0);
    await p.click('#c-grado'); await wait(150);
    ok(`${tag} the grade tile still opens its intro`, (await p.locator('.htiles').count()) === 0);
    ok(`${tag} no page errors`, !errs.length, errs.join('; '));
    await ctx.close();
  }
  await b.close();
  res.forEach(([s, n]) => console.log(s, n));
  const f = res.filter(r => r[0] === 'FAIL').length; console.log(`${res.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
})();
