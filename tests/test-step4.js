// v0.3 step 4 (8 Nov 2026): Progreso (the heat map since 21 Dec 2026: four Materia panels, the tone by level, the ✓ at Dominado) and Tabla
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
  const rgb = s => { const v = s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number); return s.startsWith('color(') ? v.map(x => x * 255) : v; };   // color-mix() gives color(srgb …) (21 Dec 2026)
  const L = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  let el = e, bg = getComputedStyle(el).backgroundColor; while (/rgba\(0, 0, 0, 0\)|transparent/.test(bg) && el.parentElement) { el = el.parentElement; bg = getComputedStyle(el).backgroundColor; }
  const a = L(rgb(getComputedStyle(e).color)), b = L(rgb(bg)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
});

(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[1180, 820], [820, 1180], [390, 844]]) {
    const p = await open(b, w, h), tag = `${w}`;
    const shot = async n => { if (OUT) await p.screenshot({ path: `${OUT}/${n}-${w}.png`, fullPage: w === 390 }); ok(`${tag} ${n}: no horizontal scroll`, await noScrollX(p)); };

    // ---------- Progreso: the heat map (21 Dec 2026; replaces the summary and the Materia maps of 3 Dec 2026) ----------
    // From the seed: Ciencias T12 all right (Dominado), T01 half (level 3), T03 answered all wrong (soft tint);
    // Matemáticas T01 all right (Dominado); nothing else answered. Sociales has 11 Temas (Tema 12 plain).
    await p.click('[data-rail="progreso"]'); await p.waitForTimeout(80);
    ok(`${tag} map: title, grade pill, rail Progreso selected, no back link`, (await p.locator('#top h1').innerText()) === TX.mapaTodoTitulo
      && (await p.locator('#top .gpill').count()) === 1 && (await p.getAttribute('[data-rail="progreso"]', 'aria-current')) === 'page' && (await p.locator('#top .b-back').count()) === 0);
    ok(`${tag} map: none of the old map parts`, (await p.locator('.ptile, .pgr, .pmini, .tc4, .mkey, .mtr').count()) === 0);
    ok(`${tag} map: four Materia panels, buttons, in order`, (await p.locator('button.hpan').count()) === 4
      && (await p.locator('.hpan .hph b').allInnerTexts()).join() === 'Ciencias,Lengua,Matemáticas,Sociales');
    ok(`${tag} map: 12 tiles a panel, numbered 1 to 12, no names`, (await p.locator('.hpan.m-CIE .hx').count()) === 12
      && (await p.locator('.hpan.m-CIE .hx b').allInnerTexts()).join() === '1,2,3,4,5,6,7,8,9,10,11,12'
      && !(await p.locator('.hpan.m-CIE').innerText()).includes(BANK.materias[0].temas[0].name));
    const hx = (m, n) => `.hpan.m-${m} .hx:nth-child(${n})`;
    ok(`${tag} map: Ciencias Tema 12 Dominado: full Ciencias tone and the yellow ✓`, (await p.locator(hx('CIE', 12)).getAttribute('class')).includes('h5')
      && (await p.locator(hx('CIE', 12) + ' .tck').count()) === 1 && (await css(p, hx('CIE', 12), 'backgroundColor')) === 'rgb(10, 110, 156)');
    ok(`${tag} map: Ciencias Tema 1 (half right) on step 3, no ✓`, (await p.locator(hx('CIE', 1)).getAttribute('class')).includes('h3') && (await p.locator(hx('CIE', 1) + ' .tck').count()) === 0);
    ok(`${tag} map: Ciencias Tema 3 (all wrong) and Tema 5 (not started) on the soft tint`, (await p.locator(hx('CIE', 3)).getAttribute('class')).includes('h0')
      && (await css(p, hx('CIE', 5), 'backgroundColor')) === 'rgb(227, 244, 252)');
    ok(`${tag} map: Matemáticas Tema 1 Dominado`, (await p.locator(hx('MAT', 1)).getAttribute('class')).includes('h5') && (await p.locator(hx('MAT', 1) + ' .tck').count()) === 1);
    ok(`${tag} map: Sociales 11 tiles and a plain Tema 12`, (await p.locator('.hpan.m-SOC .hx:not(.hoff)').count()) === 11 && (await p.locator(hx('SOC', 12)).getAttribute('class')).includes('hoff')
      && (await p.locator(hx('SOC', 12)).innerText()) === '');
    ok(`${tag} map: one ✓ in Ciencias and Matemáticas, none in Lengua and Sociales`, (await p.locator('.hpan .tck').count()) === 2);
    const lab = (m, d, tot) => TX.mapaPanel.replace('{materia}', m).replace('{d}', d).replace('{total}', tot);
    ok(`${tag} map: panel labels for screen readers`, (await p.getAttribute('.hpan.m-CIE', 'aria-label')) === lab('Ciencias', 1, 12)
      && (await p.getAttribute('.hpan.m-SOC', 'aria-label')) === lab('Sociales', 0, 11) && (await p.locator('.hgrid [aria-hidden="true"]').count()) >= 48);
    ok(`${tag} map: the Materia symbol drawn faint over the tiles`, (await p.locator('.hpan .hsym .ic').count()) === 4 && Number(await css(p, '.hpan.m-CIE .hsym', 'opacity')) < 0.5);
    ok(`${tag} map: the note`, (await p.locator('.mnote').innerText()) === TX.mapaNota2);
    ok(`${tag} map: no points, no mascot`, !/puntos/i.test(await p.locator('#app').innerText()) && (await p.locator('#app img').count()) === 0);
    const crS = [await contrast(p, hx('CIE', 1) + ' b'), await contrast(p, hx('CIE', 3) + ' b'), await contrast(p, hx('CIE', 12) + ' b'), await contrast(p, hx('MAT', 1) + ' b'),
      await contrast(p, hx('LEN', 2) + ' b'), await contrast(p, hx('SOC', 2) + ' b'), await contrast(p, '.hpan.m-MAT .hph b'), await contrast(p, '.hpan.m-SOC .hph b')];
    ok(`${tag} map: numbers and names pass 4.5:1 (${crS.map(x => x.toFixed(1)).join(', ')})`, Math.min(...crS) >= 4.5);
    const top = m => p.locator('.hpan.m-' + m).evaluate(e => Math.round(e.getBoundingClientRect().top));
    const cols = (await top('CIE')) === (await top('LEN')) ? 2 : 1;
    ok(`${tag} map: ${w === 820 ? 'one panel a row on the tablet held upright' : 'two panels a row'}`, cols === (w === 820 ? 1 : 2));
    if (w === 1180) ok(`${tag} map: fits on screen`, (await p.locator('.mnote').evaluate(e => e.getBoundingClientRect().bottom)) <= h);
    ok(`${tag} map: every panel is a touch area of 56 px or more`, Math.min(...await p.$$eval('.hpan', es => es.map(e => Math.min(e.offsetWidth, e.offsetHeight)))) >= 56);
    await shot('1-mapa');

    // ---------- From the map to a Materia and back ----------
    await p.click('.hpan.m-CIE'); await p.waitForTimeout(80);
    ok(`${tag} panel Ciencias: opens the Ciencias Pruebas screen, rail Pruebas selected`, (await p.locator('#top h1').innerText()) === 'Ciencias' && (await p.locator('.ttiles').count()) === 1
      && (await p.getAttribute('[data-rail="home"]', 'aria-current')) === 'page');
    await p.click('#back'); await p.waitForTimeout(80);
    ok(`${tag} «‹ Volver» after the map: back to the map`, (await p.locator('.hmap').count()) === 1 && (await p.locator('#top h1').innerText()) === TX.mapaTodoTitulo);
    await p.click('.hpan.m-MAT'); await p.waitForTimeout(60); await p.click('.ttile[data-t]'); await p.waitForTimeout(60); await p.click('#back'); await p.waitForTimeout(60);
    ok(`${tag} intro then «‹ Volver»: the Matemáticas screen`, (await p.locator('#top h1').innerText()) === 'Matemáticas');
    await p.click('#back'); await p.waitForTimeout(60);
    ok(`${tag} … and «‹ Volver» again: still back to the map`, (await p.locator('.hmap').count()) === 1);
    await p.click('[data-rail="home"]'); await p.waitForTimeout(60); await p.click('[data-m="LEN"]'); await p.waitForTimeout(60); await p.click('#back'); await p.waitForTimeout(60);
    ok(`${tag} a Materia opened from the main page: «‹ Volver» to the main page`, (await p.locator('.hmap').count()) === 0 && (await p.getAttribute('[data-rail="home"]', 'aria-current')) === 'page');
    await p.click('[data-rail="progreso"]'); await p.waitForTimeout(60);
    ok(`${tag} Progreso opens on the map again`, (await p.locator('.hmap').count()) === 1);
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
    const t1 = qs('CIE', 'T01').length, ciePts = qs('CIE', 'T12').length * 10, now = qs('MAT', 'T01').length * 10 + Math.floor(t1 / 2) * 10;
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
