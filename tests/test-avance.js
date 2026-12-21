// Progress on the Tema tiles (decided 18 December 2026, sketch v4): the «Ver mi avance» switch on the Materia screen,
// a thin bar with the real % from avanceDesde, the yellow ✓ after «Tema N» from level 5 («Dominado» for screen readers),
// the one-time explainer card and the same card in Ayuda; at 1180 × 820, 820 × 1180 and 390 × 844.
// Seed (5to Ciencias): T01 51 %, T02 17 %, T03 3 % (below avanceDesde: no bar), T04 84 %, T12 100 %; the rest not started.
// Usage: python3 -m http.server 8765 & node tests/test-avance.js [screenshot folder]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { smallTargets, lowContrast, pilotMark } = require('./sweep');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-supabase.js'), 'utf8');
const BANK = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'questions-5to.json'), 'utf8'));
const TX = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'textos.json'), 'utf8')).textos;
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'ajustes.json'), 'utf8'));
const OUT = process.argv[2] || null;
const URL = 'http://localhost:8765/';
const res = []; const ok = (n, c, extra) => res.push([c ? 'PASS' : 'FAIL', n + (c || !extra ? '' : ' → ' + extra)]);
const qs = (m, t) => BANK.questions.filter(q => q.materia === m && q.tema === t);
const PLAN = { T01: .51, T02: .17, T03: .03, T04: .84, T12: 1 };
const right = t => Math.ceil(qs('CIE', t).length * PLAN[t]);
const pct = t => Math.floor(right(t) / qs('CIE', t).length * 100);
const shows = t => right(t) / qs('CIE', t).length >= CFG.avanceDesde;
const dom = t => right(t) / qs('CIE', t).length >= CFG.niveles[CFG.niveles.length - 1].desde;
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);

function seed() {
  const pr = [], an = []; const now = Date.now();
  for (const t of Object.keys(PLAN)) {
    const list = qs('CIE', t), r = right(t), id = 'p-' + pr.length;
    list.forEach((q, i) => an.push({ prueba_id: id, question_id: q.id, posicion: i + 1, opcion: i < r ? 'K' : 'D1', correcta: i < r, tiempo_ms: 4000 }));
    const fin = new Date(now - 60000 * (pr.length + 1)).toISOString();
    pr.push({ id, student_id: 'UID', tipo: 'tema', materia: 'CIE', tema: t, started_at: fin, finished_at: fin, duracion_seg: 60, n_correctas: r, n_preguntas: list.length, puntos: r * 10 });
  }
  return { pr, an };
}
async function open(b, w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'application/javascript', body: MOCK }));
  await p.route('**/fonts.googleapis.com/**', r => r.abort()); await p.route('**/fonts.gstatic.com/**', r => r.abort());
  await p.goto(URL, { waitUntil: 'networkidle' });
  await p.click('#swap'); await p.fill('#email', 'a@x.com'); await p.fill('#pass', 'clave123'); await p.check('#adulto'); await p.click('#go');
  await p.waitForTimeout(150); await p.fill('#nick', 'Ana'); await p.click('#go'); await p.waitForTimeout(150);
  await p.click('[data-g="5to"]'); await p.click('#go'); await p.waitForTimeout(150);
  return p;
}
const seedIn = async p => { await p.evaluate(s => { const d = JSON.parse(localStorage.getItem('mock.db')), uid = JSON.parse(localStorage.getItem('mock.session'));
  s.pr.forEach(x => { x.student_id = uid; }); d.pruebas.push(...s.pr); d.answers.push(...s.an); localStorage.setItem('mock.db', JSON.stringify(d)); }, seed());
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(200); };
const toMateria = async (p, m) => { await p.click('[data-rail="home"]').catch(() => {}); await p.click(`[data-m="${m}"]`); await p.waitForTimeout(150); };
const noScrollX = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const sweep = async (p, tag) => {
  const st = await smallTargets(p), lc = await lowContrast(p), pm = await pilotMark(p);
  ok(`${tag}: touch areas 56 px`, !st.length, st.join('; '));
  ok(`${tag}: contrast`, !lc.length, lc.join('; '));
  ok(`${tag}: pilot mark`, !pm.length, pm.join('; '));
  ok(`${tag}: no horizontal scroll`, await noScrollX(p));
};

(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[1180, 820], [820, 1180], [390, 844]]) {
    const tag = String(w), p = await open(b, w, h);
    const shot = async n => { if (OUT) await p.screenshot({ path: `${OUT}/avance-${n}-${w}.png`, fullPage: w === 390 }); };
    // ---------- before any progress: switch on by default, no bars, no card ----------
    await p.click('[data-m="CIE"]'); await p.waitForTimeout(150);
    ok(`${tag} new student: the switch shows, on, with its label`, (await p.getAttribute('#avsw', 'aria-checked')) === 'true'
      && (await p.locator('#avl').innerText()) === TX.avanceSwitch && (await p.getAttribute('#avsw', 'role')) === 'switch');
    ok(`${tag} new student: no bar, no ✓, no card`, (await p.locator('.tbar').count()) === 0 && (await p.locator('.tck').count()) === 0 && (await p.locator('.aover').count()) === 0);
    ok(`${tag} new student: «Tema N» at the top of each tile`, await p.locator('.ttile.tav').first().evaluate(e => e.firstElementChild.classList.contains('thd')));
    // ---------- with progress ----------
    await seedIn(p); await p.click('[data-m="CIE"]'); await p.waitForTimeout(250);
    ok(`${tag} card: shown once the first bar appears, with title, four lines and the button`, (await p.locator('.aover [role=dialog]').count()) === 1
      && (await p.locator('#aover-t').innerText()) === TX.avanceCardTitulo && (await p.locator('.aover .alines li').count()) === 4
      && (await p.locator('#aok').innerText()) === TX.avanceCardBoton);
    const lines = await p.locator('.aover .alines li').allInnerTexts().then(a => a.map(x => x.split('\n').pop()));
    ok(`${tag} card: the lines, with the Dominado limit in line 2`, lines[0] === TX.avanceCard1 && lines[1] === fill(TX.avanceCard2, { p: Math.round(CFG.niveles[4].desde * 100) })
      && lines[2] === TX.avanceCard3 && lines[3] === TX.avanceCard4, JSON.stringify(lines));
    ok(`${tag} card: focus on the button`, await p.evaluate(() => document.activeElement && document.activeElement.id === 'aok'));
    ok(`${tag} card: the sample tile is hidden from screen readers`, (await p.getAttribute('.aover .asample', 'aria-hidden')) === 'true');
    await shot('card'); await sweep(p, `${tag} card`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(80);
    ok(`${tag} card: Escape closes it`, (await p.locator('.aover').count()) === 0);
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(200); await p.click('[data-m="CIE"]'); await p.waitForTimeout(200);
    ok(`${tag} card: not shown again on this device`, (await p.locator('.aover').count()) === 0);
    // the tiles
    let good = true, why = [];
    for (const t of Object.keys(PLAN)) {
      const tile = p.locator(`.ttile[data-t="${t}"]`);
      const bar = await tile.locator('.tbar').count(), ck = await tile.locator('.thd .tck').count();
      if (bar !== (shows(t) ? 1 : 0)) { good = false; why.push(`${t} bar ${bar}`); }
      if (bar && (await tile.locator('.tbar b').innerText()).replace(/\s/g, ' ') !== `${pct(t)} %`) { good = false; why.push(`${t} % ${await tile.locator('.tbar b').innerText()}`); }
      if (bar && (await tile.locator('.tbk i').evaluate(e => e.style.width)) !== `${pct(t)}%`) { good = false; why.push(`${t} width`); }
      if (ck !== (dom(t) ? 1 : 0)) { good = false; why.push(`${t} ✓ ${ck}`); }
      const sr = await tile.locator('.sr').count() ? await tile.locator('.sr').textContent() : '';
      const want = shows(t) ? fill(TX.avanceTema, { p: pct(t) }) + (dom(t) ? '. ' + TX.mapaDominado : '') : '';
      if (sr !== want) { good = false; why.push(`${t} sr «${sr}»`); }
    }
    ok(`${tag} tiles: bar and real % from avanceDesde, ✓ from level 5, screen-reader line`, good, why.join('; '));
    ok(`${tag} tiles: Temas not started have no bar`, (await p.locator('.ttile[data-t="T06"] .tbar').count()) === 0 && (await p.locator('.ttile[data-t="T06"] .tno').innerText()) === fill(TX.temaN, { n: 6 }));
    ok(`${tag} tiles: the bar and the ✓ use the Materia colour and yellow`, (await p.locator('.ttile[data-t="T01"] .tbk i').evaluate(e => getComputedStyle(e).backgroundColor))
      === (await p.locator('.mpage').evaluate(e => { const d = document.createElement('i'); d.style.color = 'var(--mt)'; e.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; }))
      && (await p.locator('.ttile[data-t="T12"] .tck').evaluate(e => getComputedStyle(e).backgroundColor)) === 'rgb(255, 201, 60)');
    ok(`${tag} tiles: «Tema N», ✓ and points chip do not overlap`, await p.locator('.ttile[data-t="T12"]').evaluate(e => {
      const a = e.querySelector('.tno').getBoundingClientRect(), c = e.querySelector('.tck').getBoundingClientRect(), d = e.querySelector('.tpts').getBoundingClientRect();
      const hit = (x, y) => x.right > y.left && x.left < y.right && x.bottom > y.top && x.top < y.bottom;
      return !hit(a, c) && !hit(c, d) && !hit(a, d) && a.height < 24;
    }));
    ok(`${tag} tiles: nothing runs outside a tile`, await p.evaluate(() => [...document.querySelectorAll('.ttile.tav')].every(e => {
      const r = e.getBoundingClientRect(); return [...e.querySelectorAll('.thd, .tslot, .tn, .tbar')].every(c => { const q = c.getBoundingClientRect(); return q.bottom <= r.bottom + .5 && q.right <= r.right + .5; }); })));
    const hOn = await p.locator('.ttile[data-t="T01"]').evaluate(e => e.getBoundingClientRect().height);
    await shot('on'); await sweep(p, `${tag} switch on`);
    // ---------- switch off: the tiles as before ----------
    await p.click('#avsw'); await p.waitForTimeout(120);
    ok(`${tag} off: switch off, focus kept, no bars, no ✓, «Tema N» at the bottom`, (await p.getAttribute('#avsw', 'aria-checked')) === 'false'
      && await p.evaluate(() => document.activeElement && document.activeElement.id === 'avsw') && (await p.locator('.tbar, .tck, .ttile.tav').count()) === 0
      && await p.locator('.ttile[data-t="T01"]').evaluate(e => e.lastElementChild.classList.contains('tno')));
    ok(`${tag} off: the tiles keep their height`, Math.abs(hOn - await p.locator('.ttile[data-t="T01"]').evaluate(e => e.getBoundingClientRect().height)) < .5);
    await shot('off'); await sweep(p, `${tag} switch off`);
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(200); await p.click('[data-m="CIE"]'); await p.waitForTimeout(150);
    ok(`${tag} off: remembered on the device`, (await p.getAttribute('#avsw', 'aria-checked')) === 'false' && (await p.locator('.tbar').count()) === 0);
    await p.click('#avsw'); await p.waitForTimeout(120);
    ok(`${tag} on again: bars back`, (await p.locator('.tbar').count()) === Object.keys(PLAN).filter(shows).length);
    // a tile still opens its Prueba
    await p.click('.ttile[data-t="T04"]'); await p.waitForTimeout(150);
    ok(`${tag} a tile with a bar opens its Prueba intro`, (await p.locator('#go, .gcard, [class*="intro"]').count()) > 0 && !(await p.locator('.ttiles').count()));
    // ---------- Ayuda: the same card, without the button ----------
    await p.click('[data-rail="ayuda"]'); await p.waitForTimeout(150);
    ok(`${tag} Ayuda: the card with its title, sample tile and four lines, no button`, (await p.locator('.acard h2').innerText()) === TX.avanceCardTitulo
      && (await p.locator('.acard .asample').count()) === 1 && (await p.locator('.acard .alines li').count()) === 4 && (await p.locator('.acard button').count()) === 0);
    await shot('ayuda'); await sweep(p, `${tag} Ayuda`);
    ok(`${tag} no page errors`, !p.errs.length, p.errs.join('; '));
    await p.context().close();
  }
  await b.close();
  res.forEach(([s, n]) => console.log(s, n));
  const f = res.filter(r => r[0] === 'FAIL').length; console.log(`${res.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
})();
