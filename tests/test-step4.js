// v0.3 step 4 (8 Nov 2026): Progreso (the summary since 3 Dec 2026, and the map of one Materia, with the Materia colour scale) and Tabla
// («Posiciones» with medals, filters in one row and the switch card; «Mi práctica»); at 1180 × 820, 820 × 1180 and 390 × 844.
// Progress and Pruebas are seeded in the stand-in database: Ciencias Tema 12 and Matemáticas Tema 1 fully right
// («Dominado»), Ciencias Tema 1 about half, Ciencias Tema 3 answered but all wrong, one Prueba last week.
// Usage: python3 -m http.server 8765 & node tests/test-step4.js [screenshot folder]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-supabase.js'), 'utf8');
const BANK = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'questions-5to.json'), 'utf8'));
const TX = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'textos.json'), 'utf8')).textos;
const OUT = process.argv[2] || null;
const URL = 'http://localhost:8765/';
const res = []; const ok = (n, c) => res.push([c ? 'PASS' : 'FAIL', n]);
const qs = (m, t) => BANK.questions.filter(q => q.materia === m && q.tema === t);
const temaName = (m, t) => BANK.materias.find(x => x.id === m).temas.find(x => x.id === t).name;
const DAY = 864e5;

// Ten other students on the board (all ahead of Ana, so her own row is last)
const OTHERS = ['Pana_Andrés', 'LunaVerde', 'Tigre21', 'Sofi.R', 'Capi10', 'Mariposa', 'ElRayo', 'Kiki', 'Zeta', 'Nube']
  .map((n, i) => ({ id: 'u-o' + i, email: `o${i}@x.com`, pass: 'x', nickname: n, leaderboard: true, puntos: { ALL: 5000 - i * 100, CIE: i < 3 ? 900 - i * 100 : 0 } }));

function seedPruebas(uid) {
  const pr = [], an = [];
  const add = (m, t, list, rightN, when) => {
    const id = 'p-' + pr.length;
    list.forEach((q, i) => an.push({ prueba_id: id, question_id: q.id, posicion: i + 1, opcion: i < rightN ? 'K' : 'D1', correcta: i < rightN, tiempo_ms: 4000 }));
    const fin = new Date(when).toISOString();
    pr.push({ id, student_id: uid, tipo: 'tema', materia: m, tema: t, started_at: fin, finished_at: fin, duracion_seg: 60, n_correctas: rightN, n_preguntas: list.length, puntos: rightN * 10 });
  };
  const now = Date.now();
  add('CIE', 'T12', qs('CIE', 'T12'), qs('CIE', 'T12').length, now - 7 * DAY);   // last week
  add('MAT', 'T01', qs('MAT', 'T01'), qs('MAT', 'T01').length, now - 60000);
  const t1 = qs('CIE', 'T01'); add('CIE', 'T01', t1, Math.floor(t1.length / 2), now - 50000);
  add('CIE', 'T03', qs('CIE', 'T03').slice(0, 5), 0, now - 40000);
  return { pr, an };
}

async function open(b, w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(() => { try { if (!localStorage.getItem("aprueba.v03.avanceCard")) localStorage.setItem("aprueba.v03.avanceCard", "\"shown\""); } catch (e) {} });   // 21 Dec 2026: the one-time explainer card is tested in test-avance.js
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'application/javascript', body: MOCK }));
  await p.route('**/fonts.googleapis.com/**', r => r.abort()); await p.route('**/fonts.gstatic.com/**', r => r.abort());
  await p.goto(URL, { waitUntil: 'networkidle' });
  await p.click('#swap'); await p.fill('#email', 'a@x.com'); await p.fill('#pass', 'clave123'); await p.check('#adulto'); await p.check('#ctabla'); await p.click('#go');
  await p.waitForTimeout(150); await p.fill('#nick', 'Ana'); await p.click('#go'); await p.waitForTimeout(150);
  await p.click('[data-g="5to"]'); await p.click('#go'); await p.waitForTimeout(150);   // the grade step (4to and 6to, 18 Nov 2026)
  await p.evaluate(({ others, seed }) => {
    const d = JSON.parse(localStorage.getItem('mock.db')), uid = JSON.parse(localStorage.getItem('mock.session'));
    seed.pr.forEach(x => { x.student_id = uid; });
    d.users.push(...others); d.pruebas.push(...seed.pr); d.answers.push(...seed.an);
    localStorage.setItem('mock.db', JSON.stringify(d));
  }, { others: OTHERS, seed: seedPruebas('UID') });
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(200);
  return p;
}
const noScrollX = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const css = (p, sel, prop) => p.locator(sel).first().evaluate((e, pr) => getComputedStyle(e)[pr], prop);
// WCAG contrast between an element's text colour and its background colour
const contrast = (p, sel) => p.locator(sel).first().evaluate(e => {
  const rgb = s => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
  const L = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  let el = e, bg = getComputedStyle(el).backgroundColor; while (/rgba\(0, 0, 0, 0\)|transparent/.test(bg) && el.parentElement) { el = el.parentElement; bg = getComputedStyle(el).backgroundColor; }
  const a = L(rgb(getComputedStyle(e).color)), b = L(rgb(bg)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
});

(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[1180, 820], [820, 1180], [390, 844]]) {
    const p = await open(b, w, h), tag = `${w}`;
    const shot = async n => { if (OUT) await p.screenshot({ path: `${OUT}/${n}-${w}.png`, fullPage: w === 390 }); ok(`${tag} ${n}: no horizontal scroll`, await noScrollX(p)); };

    // ---------- Progreso summary (3 Dec 2026; replaces the Todo map of 48 rows) ----------
    // Expected shares from the seed: Ciencias T12 all right, T01 half; Matemáticas T01 all right; nothing else right
    const nM = m => BANK.questions.filter(q => q.materia === m).length;
    const rightCIE = qs('CIE', 'T12').length + Math.floor(qs('CIE', 'T01').length / 2), rightMAT = qs('MAT', 'T01').length;
    const pc = { CIE: Math.floor(rightCIE / nM('CIE') * 100), LEN: 0, MAT: Math.floor(rightMAT / nM('MAT') * 100), SOC: 0 };
    const pcG = Math.floor((rightCIE + rightMAT) / BANK.questions.length * 100);
    await p.click('[data-rail="progreso"]'); await p.waitForTimeout(80);
    ok(`${tag} summary: title, grade pill, rail Progreso selected, no back link, no tabs`, (await p.locator('#top h1').innerText()) === TX.mapaTodoTitulo
      && (await p.locator('#top .gpill').count()) === 1 && (await p.getAttribute('[data-rail="progreso"]', 'aria-current')) === 'page' && (await p.locator('#top .b-back').count()) === 0
      && (await p.locator('[data-mat]').count()) === 0 && (await p.locator('.mtr').count()) === 0);
    ok(`${tag} summary: the grade tile «Todo 5to» ${pcG} %, not a button`, (await p.locator('.pgr b').innerText()) === 'Todo 5to' && (await p.locator('.pgr .ppct').innerText()) === `${pcG} %`
      && (await p.locator('.pgr').evaluate(e => e.tagName)) === 'DIV');
    ok(`${tag} summary: four Materia tiles, buttons, in order`, (await p.locator('button.ptile').count()) === 4 && (await p.locator('.ptile .ptn').allInnerTexts()).join() === 'Ciencias,Lengua,Matemáticas,Sociales');
    for (const m of ['CIE', 'LEN', 'MAT', 'SOC']) ok(`${tag} summary: ${m} ${pc[m]} % with its bar`, (await p.locator(`[data-go="${m}"] .ppct`).innerText()) === `${pc[m]} %`
      && (await p.locator(`[data-go="${m}"] .ptrk i`).getAttribute('style')).includes(`width:${pc[m]}%`));
    ok(`${tag} summary: Temas started (Ciencias 3 de 12, Sociales 0 de 11)`, (await p.locator('[data-go="CIE"] .pini').innerText()) === TX.mapaTemasIniciados.replace('{n}', 3).replace('{total}', 12)
      && (await p.locator('[data-go="SOC"] .pini').innerText()) === TX.mapaTemasIniciados.replace('{n}', 0).replace('{total}', 11));
    ok(`${tag} summary: no «Dominado» under 80 %`, (await p.locator('.pdom').count()) === 0);
    ok(`${tag} summary: the note`, (await p.locator('.mnote').innerText()) === TX.mapaResumenNota);
    ok(`${tag} summary: no points, no mascot`, !/puntos/i.test(await p.locator('#app').innerText()) && (await p.locator('#app img').count()) === 0);
    const crS = [await contrast(p, '.pgr b'), await contrast(p, '[data-go="MAT"] .ppct'), await contrast(p, '[data-go="SOC"] .pini'), await contrast(p, '[data-go="CIE"] .ptn')];
    ok(`${tag} summary: texts pass 4.5:1 (${crS.map(x => x.toFixed(1)).join(', ')})`, Math.min(...crS) >= 4.5);
    if (w === 1180) ok(`${tag} summary: fits on screen`, (await p.locator('.mnote').evaluate(e => e.getBoundingClientRect().bottom)) <= h);
    await shot('1-mapa-resumen');

    // ---------- Map: one Materia ----------
    await p.click('[data-go="CIE"]'); await p.waitForTimeout(80);
    ok(`${tag} Ciencias map: title, deep Ciencias background, «‹ Volver»`, (await p.locator('#top h1').innerText()) === 'Mapa · Ciencias'
      && (await p.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(10, 78, 112)' && (await p.locator('#top #back').count()) === 1);
    ok(`${tag} Ciencias map: five small tiles (Todo 5to and the four Materias), Ciencias ringed`, (await p.locator('.pmini .pmt').count()) === 5
      && (await p.locator('.pmt.pmg b').innerText()) === 'Todo 5to' && (await p.locator('.pmt.pmg span').innerText()) === `${pcG} %`
      && (await p.getAttribute('.pmt[data-go="CIE"]', 'aria-pressed')) === 'true' && (await p.getAttribute('.pmt[data-go="LEN"]', 'aria-pressed')) === 'false'
      && (await p.locator('.pmt[data-go="CIE"] span').innerText()) === `${pc.CIE} %`);
    ok(`${tag} Ciencias map: 12 Tema cards with the Tema icon and «TEMA N»`, (await p.locator('.tc4').count()) === 12 && (await p.locator('.tc4 .tch .ic').count()) === 12
      && (await p.locator('.tc4:nth-child(1) .tch').innerText()).trim() === 'TEMA 1');
    ok(`${tag} Ciencias map: Tema 12 «✓ Dominado», full bar, 100 %`, (await p.locator('.tc4:nth-child(12) .dom').count()) === 1 && (await p.locator('.tc4:nth-child(12) .tcb b').innerText()) === '100 %'
      && (await css(p, '.tc4:nth-child(12)', 'backgroundColor')) === 'rgb(10, 110, 156)');
    const t1 = qs('CIE', 'T01').length, pc1 = Math.floor(Math.floor(t1 / 2) / t1 * 100);
    ok(`${tag} Ciencias map: Tema 1 bar and number = ${pc1} %`, (await p.locator('.tc4:nth-child(1) .tcb b').innerText()) === `${pc1} %`
      && (await p.locator('.tc4:nth-child(1) .trk i').getAttribute('style')).includes(`width:${pc1}%`));
    ok(`${tag} Ciencias map: Tema 3 answered all wrong shows 0 %`, (await p.locator('.tc4:nth-child(3) .tcb b').innerText()) === '0 %');
    ok(`${tag} Ciencias map: not started = dashed card «Aún no»`, (await p.locator('.tc4:nth-child(5) .tcno').innerText()) === TX.mapaAunNo && (await css(p, '.tc4:nth-child(5)', 'borderTopStyle')) === 'dashed');
    // 3 Dec 2026: the key under the cards, one scale «Por practicar», the dashed box, five steps, «Dominado»
    ok(`${tag} Ciencias map: the key «Por practicar» dashed + five steps «Dominado»`, (await p.locator('.mkey').innerText()).replace(/\s+/g, ' ').trim() === `${TX.mapaPorPracticar} ${TX.mapaDominado}`
      && (await p.locator('.mkey .sw4').count()) === 6 && (await p.locator('.mkey .sw4').first().getAttribute('class')).includes('lv0'));
    ok(`${tag} Ciencias map: the note under the map with 80`, (await p.locator('.mnote').innerText()) === TX.mapaNota.replace('{p}', '80'));
    const cr = [await contrast(p, '.tc4:nth-child(1) .tch span'), await contrast(p, '.tc4:nth-child(1) .tcn'), await contrast(p, '.tc4:nth-child(12) .tcn'), await contrast(p, '.tc4:nth-child(5) .tcno'), await contrast(p, '.tc4:nth-child(12) .dom'),
      await contrast(p, '.pmt.pmg b'), await contrast(p, '.pmt[data-go="LEN"] b')];
    ok(`${tag} Ciencias map: texts pass 4.5:1 (${cr.map(x => x.toFixed(1)).join(', ')})`, Math.min(...cr) >= 4.5);
    if (w === 1180) ok(`${tag} Ciencias map: tiles, 12 cards, key and note fit on screen`, (await p.locator('.mnote').evaluate(e => e.getBoundingClientRect().bottom)) <= h);
    await shot('2-mapa-ciencias');
    await p.click('.pmt[data-go="LEN"]'); await p.waitForTimeout(60);
    ok(`${tag} small tile Lengua: its map, 12 Tema icons, deep Lengua background, Lengua ringed`, (await p.locator('#top h1').innerText()) === 'Mapa · Lengua' && (await p.locator('.tc4 .tch .ic').count()) === 12
      && (await p.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(129, 27, 78)' && (await p.getAttribute('.pmt[data-go="LEN"]', 'aria-pressed')) === 'true');
    await p.click('.pmt[data-go="SOC"]'); await p.waitForTimeout(60);
    ok(`${tag} Sociales map: 11 cards and «Tema 12» not active`, (await p.locator('.tc4:not(.off)').count()) === 11 && (await p.locator('.tc4.off').innerText()) === 'TEMA 12');
    await p.click('.pmt[data-go="MAT"]'); await p.waitForTimeout(60);
    ok(`${tag} Matemáticas map: Tema 1 Dominado`, (await p.locator('.tc4:nth-child(1) .dom').count()) === 1);
    await shot('3-mapa-matematicas');
    await p.click('.pmt.pmg'); await p.waitForTimeout(60);
    ok(`${tag} small tile Todo 5to: back to the summary`, (await p.locator('.pgr').count()) === 1 && (await p.locator('#top h1').innerText()) === TX.mapaTodoTitulo);
    await p.click('[data-go="SOC"]'); await p.waitForTimeout(60); await p.click('#back'); await p.waitForTimeout(60);
    ok(`${tag} «‹ Volver» on a map: back to the summary`, (await p.locator('.pgr').count()) === 1);
    await p.click('[data-go="MAT"]'); await p.waitForTimeout(60); await p.click('[data-rail="progreso"]'); await p.waitForTimeout(60);
    ok(`${tag} rail Progreso from a map: the summary`, (await p.locator('.pgr').count()) === 1);
    await p.click('[data-rail="home"]'); await p.click('[data-rail="progreso"]'); await p.waitForTimeout(60);
    ok(`${tag} Progreso opens on the summary again`, (await p.locator('.pgr').count()) === 1);
    if (w === 390) ok(`${tag} phone: the title on its own line, clear of the sound button`, await p.evaluate(() => {
      const a = document.querySelector('#top h1').getBoundingClientRect(), b = document.querySelector('#top .snd').getBoundingClientRect(); return a.top >= b.bottom - 1; }));

    // ---------- Tabla: Posiciones (redesign decided 12 Nov 2026, option C; built 17 Nov 2026) ----------
    const narrow = w < 960, swId = narrow ? '#swt4b' : '#swt4', swCard = narrow ? '.tswb5 .swcard5' : '.tside5 .swcard5';
    const filtro = (per, mat) => TX.tablaFiltro.replace('{periodo}', per).replace('{materia}', mat);
    // choose period and Materia: the left column on a tablet in landscape, the filter panel elsewhere
    const pick = async (per, mat) => {
      if (!narrow) { await p.click(`[data-per="${per}"]`); await p.waitForTimeout(100); await p.click(`[data-tm="${mat}"]`); await p.waitForTimeout(120); return; }
      await p.click('#tfbtn'); await p.waitForTimeout(60); await p.click(`[data-dper="${per}"]`); await p.waitForTimeout(100); await p.click(`[data-dmat="${mat}"]`); await p.waitForTimeout(150);
    };
    await p.click('[data-rail="tabla"]'); await p.waitForTimeout(150);
    ok(`${tag} Tabla: «Posiciones | Mi práctica» in the information area, «Posiciones» pressed`, (await p.locator('#top [data-tv]').count()) === 2 && (await p.getAttribute('#top [data-tv="pos"]', 'aria-pressed')) === 'true');
    ok(`${tag} Tabla: title and pill ${w === 390 ? 'hidden on phones' : 'shown'}`, w === 390
      ? !(await p.locator('#top h1').isVisible()) && !(await p.locator('#top .gpill').isVisible())
      : (await p.locator('#top h1').innerText()) === TX.tablaTitulo && (await p.locator('#top .gpill').isVisible()));
    if (!narrow) {
      ok(`${tag} Tabla: the view switch lines up with the left edge of the list`, await p.evaluate(() => Math.abs(document.querySelector('.tvseg').getBoundingClientRect().left - document.querySelector('.tlist5').getBoundingClientRect().left) < 2));
      ok(`${tag} Tabla: left column with «Período» (3) and «Materia» (5), vertical, «Esta semana» and «Todo 5to» pressed`, await p.locator('.tside5').isVisible()
        && (await p.locator('.tside5 [data-per]').count()) === 3 && (await p.locator('.tside5 [data-tm]').count()) === 5
        && (await p.getAttribute('[data-per="semana"]', 'aria-pressed')) === 'true' && (await p.getAttribute('[data-tm="ALL"]', 'aria-pressed')) === 'true'
        && await p.evaluate(() => { const [a, b] = [...document.querySelectorAll('.tside5 [data-per]')].map(e => e.getBoundingClientRect()); return b.top > a.top && Math.abs(a.left - b.left) < 1; })
        && !(await p.locator('#tfbtn').isVisible()));
      ok(`${tag} Tabla: the line above the list «Esta semana · Todo 5to»`, (await p.locator('.thead5 b').innerText()) === filtro(TX.tablaSemana, TX.tipoGrado.replace('{grado}', '5to')));
    } else {
      ok(`${tag} Tabla: one filter button «Esta semana · Todo 5to», no left column`, (await p.locator('#tfbtn').innerText()).trim() === filtro(TX.tablaSemana, TX.tipoGrado.replace('{grado}', '5to'))
        && !(await p.locator('.tside5').isVisible()) && (await p.getAttribute('#tfbtn', 'aria-expanded')) === 'false');
    }
    const rows = await p.locator('.brd5 li').allInnerTexts();
    ok(`${tag} Tabla: everyone who joined (11 rows), own row «Ana (tú)» last`, rows.length === 11 && rows[10].includes('Ana (tú)') && (await p.locator('.brd5 li.me').count()) === 1 && (await p.locator('.brd5 li.gap').count()) === 0);
    ok(`${tag} Tabla: rows of 44 px`, await p.evaluate(() => [...document.querySelectorAll('.brd5 li')].every(li => Math.round(li.getBoundingClientRect().height) === 44)));
    ok(`${tag} Tabla: at least 10 rows fit in view`, await p.evaluate(() => document.querySelector('.tscroll5').clientHeight >= 10 * 48 - 4));
    ok(`${tag} Tabla: own row stays at the bottom of the list while out of view`, await p.evaluate(() => {
      const sc = document.querySelector('.tscroll5'), me = document.querySelector('.brd5 li.me').getBoundingClientRect(), box = sc.getBoundingClientRect();
      sc.scrollTop = 0; return sc.scrollHeight <= sc.clientHeight + 1 || Math.abs(me.bottom - box.bottom) < 2; }));
    ok(`${tag} Tabla: points as «N puntos»`, rows[0].includes('5000 puntos') && rows[0].includes('Pana_Andrés'));
    ok(`${tag} Tabla: medal circles for ranks 1 to 3 only`, (await css(p, '.brd5 li:nth-child(1) .rk4', 'backgroundColor')) === 'rgb(255, 201, 60)' && (await p.locator('.rk4.md2').count()) === 1
      && (await p.locator('.rk4.md3').count()) === 1 && (await p.locator('.rk4[class*="md"]').count()) === 3);
    ok(`${tag} Tabla: own row in yellow`, (await css(p, '.brd5 li.me', 'backgroundColor')) === 'rgb(255, 243, 204)');
    ok(`${tag} Tabla: «La tabla empieza de cero cada lunes» on Esta semana`, (await p.locator('.thead5').innerText()).includes(TX.tablaReinicio));
    ok(`${tag} Tabla: switch card on, with its note${narrow ? ', under the list' : ', at the foot of the column'}`, (await p.getAttribute(swId, 'aria-checked')) === 'true' && (await p.locator(swCard).innerText()).includes(TX.tablaDentroNota)
      && (await p.locator(swCard).innerText()).includes(TX.tablaSwitch) && await p.locator(swCard).isVisible()
      && (!narrow || await p.evaluate(() => document.querySelector('.tswb5').getBoundingClientRect().top >= document.querySelector('.tlist5').getBoundingClientRect().bottom)));
    ok(`${tag} Tabla: no mascot`, (await p.locator('#app img').count()) === 0);
    await shot('4-tabla-posiciones');
    if (narrow) {
      await p.click('#tfbtn'); await p.waitForTimeout(350);   // the panel slides in (0.22 s)
      ok(`${tag} Tabla panel: opens from the bottom with «Período», «Materia» (Todo 5to across) and no «Ver tabla» button`, (await p.locator('.tsheet5[role="dialog"]').count()) === 1
        && (await p.locator('[data-dper]').count()) === 3 && (await p.locator('[data-dmat]').count()) === 5 && (await p.locator('#tver').count()) === 0
        && (await p.locator('.tsheet5 .b-pri').count()) === 0
        && await p.evaluate(() => { const a = document.querySelector('[data-dmat="ALL"]').getBoundingClientRect(), b = document.querySelector('[data-dmat="CIE"]').getBoundingClientRect(); return a.width > b.width * 1.8; })
        && await p.evaluate(() => Math.abs(document.querySelector('.tsheet5').getBoundingClientRect().bottom - innerHeight) < 2)
        && (await p.getAttribute('#tfbtn', 'aria-expanded')) === 'true');
      if (OUT) await p.screenshot({ path: `${OUT}/4b-tabla-panel-${w}.png` });
      await p.keyboard.press('Escape'); await p.waitForTimeout(80);
      ok(`${tag} Tabla panel: Escape closes it without changing the filter`, (await p.locator('.tsheet5').count()) === 0 && (await p.locator('#tfbtn').innerText()).includes(TX.tablaSemana));
      await p.click('#tfbtn'); await p.waitForTimeout(60); await p.click('[data-dmat="MAT"]'); await p.waitForTimeout(150);
      ok(`${tag} Tabla panel: one tap on a Materia applies it at once and closes the panel`, (await p.locator('.tsheet5').count()) === 0
        && (await p.locator('#tfbtn').innerText()).trim() === filtro(TX.tablaSemana, 'Matemáticas'));
      await p.click('#tfbtn'); await p.waitForTimeout(60); await p.click('[data-dper="siempre"]'); await p.waitForTimeout(150);
      ok(`${tag} Tabla panel: a tap on a period applies it at once (the filter button shows it), the panel stays open, the Materia kept`, (await p.locator('.tsheet5').count()) === 1
        && (await p.getAttribute('[data-dper="siempre"]', 'aria-pressed')) === 'true'
        && (await p.locator('#tfbtn').innerText()).trim() === filtro(TX.tablaSiempre, 'Matemáticas'));
      await p.locator('#tback').click({ position: { x: 10, y: 10 } }); await p.waitForTimeout(80);
      ok(`${tag} Tabla panel: tapping outside closes it and keeps the period`, (await p.locator('.tsheet5').count()) === 0
        && (await p.locator('#tfbtn').innerText()).trim() === filtro(TX.tablaSiempre, 'Matemáticas'));
      await p.click('#tfbtn'); await p.waitForTimeout(60); await p.click('[data-dper="semana"]'); await p.waitForTimeout(100); await p.click('[data-dmat="ALL"]'); await p.waitForTimeout(150);
      ok(`${tag} Tabla panel: period then Materia in one opening, closed after the Materia`, (await p.locator('.tsheet5').count()) === 0
        && (await p.locator('#tfbtn').innerText()).trim() === filtro(TX.tablaSemana, TX.tipoGrado.replace('{grado}', '5to')));
    }
    await pick('mes', 'ALL');
    ok(`${tag} Tabla: «Este mes» hides the Monday line`, !(await p.locator('#app').innerText()).includes(TX.tablaReinicio)
      && (narrow ? (await p.locator('#tfbtn').innerText()).includes(TX.tablaMes) : (await p.getAttribute('[data-per="mes"]', 'aria-pressed')) === 'true'));
    await pick('mes', 'SOC');
    ok(`${tag} Tabla: nobody in Sociales → «Todavía nadie…» and own row with «–»`, (await p.locator('#app').innerText()).includes(TX.tablaVacia) && (await p.locator('.brd5 li.me .rk4').innerText()) === '–'
      && (!narrow || (await p.locator('#tfbtn').innerText()).trim() === filtro(TX.tablaMes, 'Sociales')));
    await pick('mes', 'ALL'); await p.click(swId); await p.waitForTimeout(150);
    ok(`${tag} Tabla: switch off → note changes, own row leaves the board`, (await p.getAttribute(swId, 'aria-checked')) === 'false' && (await p.locator(swCard).innerText()).includes(TX.tablaFueraNota) && (await p.locator('.brd5 li.me').count()) === 0);
    await p.click(swId); await p.waitForTimeout(150);
    ok(`${tag} Tabla: switch on again → own row back`, (await p.locator('.brd5 li.me').count()) === 1);

    // ---------- Tabla: Mi práctica ----------
    await p.click('[data-tv="prac"]'); await p.waitForTimeout(80);
    const nums = await p.locator('.pnum b').allInnerTexts();
    const ciePts = qs('CIE', 'T12').length * 10, now = qs('MAT', 'T01').length * 10 + Math.floor(t1 / 2) * 10;
    ok(`${tag} Mi práctica: this week ${now} and last week ${ciePts}`, nums[0] === String(now) && nums[1] === String(ciePts));
    ok(`${tag} Mi práctica: 8 weeks, current in yellow, «N pruebas» under each`, (await p.locator('.wk4').count()) === 8 && (await css(p, '.wk4.cur .bt4 i', 'backgroundColor')) === 'rgb(255, 201, 60)'
      && (await p.locator('.wk4.cur .wn').innerText()) === '3 pruebas' && (await p.locator('.wk4.cur .wd b').innerText()) === TX.progresoSemanaActual);
    ok(`${tag} Mi práctica: one Prueba last week says «1 prueba», empty weeks «0 pruebas»`, (await p.locator('.wk4:nth-child(7) .wn').innerText()) === '1 prueba' && (await p.locator('.wk4:nth-child(1) .wn').innerText()) === '0 pruebas');
    ok(`${tag} Mi práctica: title and «Solo tú ves esta página.»`, (await p.locator('.chart4 h2').innerText()) === TX.progresoTitulo && (await p.locator('.chart4').innerText()).includes(TX.progresoNota));
    ok(`${tag} Mi práctica: the tallest bar is the best week`, await p.evaluate(() => { const hs = [...document.querySelectorAll('.bt4 i')].map(i => i.getBoundingClientRect().height); return hs[7] === Math.max(...hs) && hs[6] > 6; }));
    ok(`${tag} Mi práctica: week labels stay inside their column`, await p.evaluate(() => [...document.querySelectorAll('.wk4')].every(c => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('.wn, .wd')].every(e => e.scrollWidth <= Math.ceil(r.width) + 1); })));
    if (w === 1180) ok(`${tag} Mi práctica: fits on screen`, (await p.locator('.chart4').evaluate(e => e.getBoundingClientRect().bottom)) <= h);
    await shot('5-tabla-practica');
    await p.click('[data-rail="home"]'); await p.click('#ptsbtn'); await p.waitForTimeout(120);
    ok(`${tag} Points chip opens the Tabla on «Posiciones»`, (await p.getAttribute('[data-tv="pos"]', 'aria-pressed')) === 'true');
    // 16 Nov 2026: on the Materia screen the chip carries the Materia and opens the Tabla filtered to it
    await p.click('[data-rail="home"]'); await p.click('[data-m="CIE"]'); await p.waitForTimeout(60);
    ok(`${tag} Materia screen: the chip shows the Ciencias points with its icon`, (await p.locator('#ptsbtn .sc use').getAttribute('href')) === '#i-CIE'
      && (await p.getAttribute('#ptsbtn', 'aria-label')) === TX.verTablaMateria.replace('{p}', String(ciePts + Math.floor(t1 / 2) * 10)).replace(/\{materia\}/g, 'Ciencias'));
    await p.click('#ptsbtn'); await p.waitForTimeout(150);
    ok(`${tag} Materia chip opens the Tabla filtered to Ciencias`, narrow ? (await p.locator('#tfbtn').innerText()).includes('Ciencias') : (await p.getAttribute('[data-tm="CIE"]', 'aria-pressed')) === 'true');
    ok(`${tag} no page errors`, p.errs.length === 0);
    if (p.errs.length) console.log(p.errs);
    await p.context().close();
  }
  await b.close();
  const fail = res.filter(r => r[0] === 'FAIL');
  for (const r of res) if (r[0] === 'FAIL' || process.env.V) console.log(r[0], r[1]);
  console.log(`${res.length - fail.length}/${res.length} checks passed`);
  process.exit(fail.length ? 1 : 0);
})();
