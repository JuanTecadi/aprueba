// Task 6, «before going public» (decided 17 December 2026, built 21 December 2026): the sign-up tick boxes and the privacy
// notice, the login lines (forgotten password, too many requests), the minimum password length 8, the nickname line,
// «Desactivar mi cuenta», the board's top 20 with its two lines, the copyright line, the points settings sent to
// save_prueba, Pruebas saved without points, and the sweep (touch areas, contrast, horizontal scroll, the pilot mark) on the
// new screens and states at 1180 × 820, 820 × 1180 and 390 × 844.
// Usage: python3 -m http.server 8765 & node tests/test-seguridad.js [screenshot folder]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-supabase.js'), 'utf8');
const TX = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'textos.json'), 'utf8')).textos;
const BANK = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'questions-5to.json'), 'utf8'));
const { smallTargets, lowContrast, pilotMark } = require('./sweep.js');
const URL = 'http://localhost:8765/';
const OUT = process.argv[2] || null;
const res = []; const ok = (n, c, detail) => { res.push([c ? 'PASS' : 'FAIL', n]); if (!c && detail && detail.length) console.log('   ' + n + ':\n     ' + [].concat(detail).join('\n     ')); };
const byStem = {}; for (const q of BANK.questions) byStem[q.stem.replace(/\s+/g, ' ').trim()] = q;

async function newPage(b, w = 1180, h = 820, db = null) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(() => { try { if (!localStorage.getItem("aprueba.v03.avanceCard")) localStorage.setItem("aprueba.v03.avanceCard", "\"shown\""); } catch (e) {} });   // 21 Dec 2026: the one-time explainer card is tested in test-avance.js
  if (db) await ctx.addInitScript(d => { if (!localStorage.getItem('mock.db')) localStorage.setItem('mock.db', d); }, db);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'application/javascript', body: MOCK }));
  await p.route('**/fonts.googleapis.com/**', r => r.abort()); await p.route('**/fonts.gstatic.com/**', r => r.abort());
  await p.goto(URL, { waitUntil: 'networkidle' });
  return p;
}
const mockdb = p => p.evaluate(() => JSON.parse(localStorage.getItem('mock.db')));
const me = async p => { const d = await mockdb(p), id = await p.evaluate(() => JSON.parse(localStorage.getItem('mock.session'))); return d.users.find(u => u.id === id); };
const err = async p => (await p.locator('#err').innerText()).trim();
async function signUp(p, email, nick, board) {
  await p.click('#swap'); await p.fill('#email', email); await p.fill('#pass', 'clave123'); await p.check('#adulto');
  if (board) await p.check('#ctabla');
  await p.click('#go'); await p.waitForTimeout(150);
  await p.fill('#nick', nick); await p.click('#go'); await p.waitForTimeout(150);
  await p.click('[data-g="5to"]'); await p.click('#go'); await p.waitForTimeout(150);
}
async function sweep(p, tag) {
  ok(`${tag}: no horizontal scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  const s = await smallTargets(p); ok(`${tag}: touch areas of 56 px`, !s.length, s);
  const c = await lowContrast(p); ok(`${tag}: contrast`, !c.length, c);
  const m = await pilotMark(p); ok(`${tag}: pilot mark`, !m.length, m);
}
const shot = async (p, n, w) => { if (OUT) await p.screenshot({ path: `${OUT}/seg-${n}-${w}.png` }); };

(async () => {
  const b = await chromium.launch();

  // ---------- 1. Login and sign-up, at three widths ----------
  for (const [w, h] of [[1180, 820], [820, 1180], [390, 844]]) {
    const p = await newPage(b, w, h);
    ok(`${w} login: the forgotten-password line`, (await p.locator('.lcard .olvido').innerText()) === TX.loginOlvido);
    ok(`${w} login: the copyright line under the card`, (await p.locator('.lside > .copy').innerText()) === TX.copyright
      && await p.evaluate(() => document.querySelector('.lside > .copy').getBoundingClientRect().top >= document.querySelector('.lcard').getBoundingClientRect().bottom));
    await shot(p, '1-login', w); await sweep(p, `${w} login`);
    await p.fill('#email', 'mama@x.com'); await p.click('#swap');
    ok(`${w} sign-up: the required box names the privacy notice as a link`, (await p.locator('label.check:has(#adulto)').innerText()).replace(/\s+/g, ' ').includes('acepto el aviso de privacidad')
      && (await p.locator('#aviso').innerText()) === TX.crearAvisoEnlace);
    ok(`${w} sign-up: the leaderboard box, unticked, with the parent line`, !(await p.isChecked('#ctabla')) && (await p.locator('.ctab').innerText()).includes(TX.crearTablaNota));
    ok(`${w} sign-up: no forgotten-password line`, (await p.locator('.olvido').count()) === 0);
    ok(`${w} sign-up: the copyright line`, (await p.locator('.lside > .copy').count()) === 1);
    await shot(p, '2-crear', w); await sweep(p, `${w} sign-up`);
    // The privacy notice over the form
    await p.fill('#pass', 'clave123');
    await p.click('#aviso'); await p.waitForTimeout(80);
    ok(`${w} the link opens the privacy notice`, await p.isVisible('#pover [role=dialog]') && (await p.locator('#pover-t').innerText()) === TX.privacidadTitulo);
    const txt = await p.locator('#pover .ptext').innerText();
    ok(`${w} the notice: subtitle, eight sections, the copyright line`, txt.includes(TX.privacidadSub) && [1, 2, 3, 4, 5, 6, 7, 8].every(i => txt.includes(TX['privacidad' + i + 'Titulo']) && txt.includes(TX['privacidad' + i])) && txt.includes(TX.copyright));
    ok(`${w} the notice: «un año» in Cuánto tiempo`, TX.privacidad6.includes('durante un año'));
    ok(`${w} the notice: focus on «Cerrar»`, await p.evaluate(() => document.activeElement && document.activeElement.id === 'pclose'));
    ok(`${w} tapping the link does not tick the box`, !(await p.isChecked('#adulto')));
    await shot(p, '3-aviso', w); await sweep(p, `${w} privacy notice`);
    ok(`${w} the notice fits the screen (its text scrolls)`, await p.evaluate(() => { const r = document.querySelector('#pover .box').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
    await p.keyboard.press('Escape'); await p.waitForTimeout(60);
    ok(`${w} Escape closes it, focus back on the link, the form keeps what was typed`, (await p.locator('#pover').count()) === 0
      && await p.evaluate(() => document.activeElement && document.activeElement.id === 'aviso') && (await p.inputValue('#email')) === 'mama@x.com' && (await p.inputValue('#pass')) === 'clave123');
    await p.click('#aviso'); await p.click('#pclose'); await p.waitForTimeout(60);
    ok(`${w} «Cerrar» closes it`, (await p.locator('#pover').count()) === 0);
    await p.click('#aviso'); await p.mouse.click(5, 5); await p.waitForTimeout(60);
    ok(`${w} a tap outside closes it`, (await p.locator('#pover').count()) === 0);
    // Password of 7 characters refused, with the minimum 8 in the message
    await p.fill('#pass', 'clave12'); await p.check('#adulto'); await p.click('#go'); await p.waitForTimeout(100);
    ok(`${w} a 7-character password is refused («al menos 8 caracteres»)`, (await err(p)).includes('al menos 8 caracteres'));
    // Too many requests (Supabase 429)
    await p.evaluate(() => localStorage.setItem('mock.ratelimit', 'true'));
    await p.fill('#pass', 'clave123'); await p.click('#go'); await p.waitForTimeout(100);
    ok(`${w} sign-up: «too many requests» line`, (await err(p)) === TX.errorDemasiados);
    await p.click('#swap'); await p.fill('#email', 'otra@x.com'); await p.fill('#pass', 'secreto1'); await p.click('#go'); await p.waitForTimeout(100);
    ok(`${w} login: «too many requests» line`, (await err(p)) === TX.errorDemasiados);
    await p.evaluate(() => localStorage.removeItem('mock.ratelimit'));
    await p.click('#go'); await p.waitForTimeout(200);
    ok(`${w} login works once the limit is gone (an older 8-character password)`, (await p.locator('#top').innerText()).includes('Sofía'));
    ok(`${w} no page errors`, p.errs.length === 0, p.errs);
    await p.context().close();
  }

  // ---------- 2. The parent's leaderboard choice reaches the account and the nickname switch ----------
  {
    const p = await newPage(b);
    await p.click('#swap'); await p.fill('#email', 'sin@x.com'); await p.fill('#pass', 'clave123'); await p.check('#adulto'); await p.click('#go'); await p.waitForTimeout(150);
    ok('unticked: stored off the board at sign-up', (await me(p)).leaderboard === false);
    ok('unticked: the nickname switch starts off', (await p.getAttribute('#swt', 'aria-checked')) === 'false');
    ok('nickname screen: the line for the child', (await p.locator('.ncard').innerText()).includes(TX.apodoPrivacidad));
    await shot(p, '4-apodo', 1180); await sweep(p, '1180 nickname');
    await p.fill('#nick', 'SinTabla'); await p.click('#go'); await p.waitForTimeout(150); await p.click('[data-g="5to"]'); await p.click('#go'); await p.waitForTimeout(150);
    ok('unticked: saved off the board with the nickname', (await me(p)).leaderboard === false);
    await p.context().close();
    const q = await newPage(b);
    await q.click('#swap'); await q.fill('#email', 'con@x.com'); await q.fill('#pass', 'clave123'); await q.check('#adulto'); await q.check('#ctabla'); await q.click('#go'); await q.waitForTimeout(150);
    ok('ticked: stored on the board at sign-up, switch starts on', (await me(q)).leaderboard === true && (await q.getAttribute('#swt', 'aria-checked')) === 'true');
    await q.context().close();
  }

  // ---------- 3. «Desactivar mi cuenta» ----------
  for (const [w, h] of [[1180, 820], [820, 1180], [390, 844]]) {
    const OTH = [{ id: 'u-z', email: 'z@x.com', pass: 'x', nickname: 'Zorro', leaderboard: true, puntos: { ALL: 300 } }];
    const p = await newPage(b, w, h, JSON.stringify({ users: OTH, pruebas: [], answers: [], ratings: [], rpcCalls: 0 }));
    await signUp(p, `d${w}@x.com`, 'Desa' + w, true);
    await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('mock.db')); const u = d.users.find(x => x.email.startsWith('d')); u.puntos = { ALL: 200 }; localStorage.setItem('mock.db', JSON.stringify(d)); });
    await p.click('[data-rail="config"]'); await p.waitForTimeout(100);
    ok(`${w} Configuración: «Desactivar mi cuenta»`, (await p.locator('#desact').innerText()) === TX.desactivarCuenta);
    await shot(p, '5-config', w); await sweep(p, `${w} Configuración`);
    await p.click('#desact'); await p.waitForTimeout(60);
    ok(`${w} one confirmation, «Cancelar» focused`, (await p.locator('#dconf p').innerText()) === TX.desactivarPregunta && await p.evaluate(() => document.activeElement.id === 'des-no'));
    await shot(p, '6-desactivar', w); await sweep(p, `${w} confirmation`);
    await p.click('#des-no'); await p.waitForTimeout(60);
    ok(`${w} «Cancelar» closes it, nothing changes`, (await p.locator('#dconf').count()) === 0 && (await me(p)).activa !== false);
    await p.click('#desact'); await p.keyboard.press('Escape'); await p.waitForTimeout(60);
    ok(`${w} Escape closes it`, (await p.locator('#dconf').count()) === 0);
    // without a connection: the message, still signed in
    await p.click('#desact'); await p.evaluate(() => localStorage.setItem('mock.offline', 'true'));
    await p.click('#des-yes'); await p.waitForTimeout(100);
    ok(`${w} no connection: the message, still signed in`, (await p.locator('#deserr').innerText()) === TX.errorConexion && await p.isVisible('#desact'));
    await p.evaluate(() => localStorage.removeItem('mock.offline'));
    await p.click('#desact'); await p.click('#des-yes'); await p.waitForTimeout(200);
    const u = (await mockdb(p)).users.find(x => x.email === `d${w}@x.com`);
    ok(`${w} «Sí, desactivar»: saved inactive and signed out to the login`, u.activa === false && u.leaderboard === true && await p.isVisible('.lcard') && !(await p.evaluate(() => localStorage.getItem('mock.session'))));
    // the board, seen by another student, leaves the inactive account out
    await p.fill('#email', 'z@x.com'); await p.fill('#pass', 'x'); await p.click('#go'); await p.waitForTimeout(200);
    await p.click('[data-rail="tabla"]'); await p.waitForTimeout(300);
    ok(`${w} the board leaves the inactive account out`, !(await p.locator('.brd5').innerText()).includes('Desa' + w));
    await p.click('[data-rail="config"]'); await p.click('#salir'); await p.waitForTimeout(150);
    // signing in again reactivates it
    await p.fill('#email', `d${w}@x.com`); await p.fill('#pass', 'clave123'); await p.click('#go'); await p.waitForTimeout(250);
    ok(`${w} signing in again reactivates the account`, (await mockdb(p)).users.find(x => x.email === `d${w}@x.com`).activa === true && (await p.locator('#top').innerText()).includes('Desa' + w));
    await p.click('[data-rail="tabla"]'); await p.waitForTimeout(300);
    ok(`${w} back on the board`, (await p.locator('.brd5').innerText()).includes('Desa' + w));
    ok(`${w} no page errors`, p.errs.length === 0, p.errs);
    await p.context().close();
  }

  // ---------- 4. The board: top 20, the line above the list, «Te faltan {n} puntos» ----------
  const many = n => Array.from({ length: n }, (_, i) => ({ id: 'u-m' + i, email: `m${i}@x.com`, pass: 'x', nickname: 'Est' + String(i + 1).padStart(2, '0'), leaderboard: true, puntos: { ALL: 3000 - i * 100 } }));
  for (const [w, h] of [[1180, 820], [820, 1180], [390, 844]]) {
    const p = await newPage(b, w, h, JSON.stringify({ users: many(25), pruebas: [], answers: [], ratings: [], rpcCalls: 0 }));
    await signUp(p, `t${w}@x.com`, 'Yo' + w, true);
    await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('mock.db')); d.users.find(x => x.email.startsWith('t')).puntos = { ALL: 450 }; localStorage.setItem('mock.db', JSON.stringify(d)); });
    await p.click('[data-rail="tabla"]'); await p.waitForTimeout(300);
    const rows = await p.locator('.brd5 li').count();
    ok(`${w} the board lists 20 and the own row`, rows === 21 && (await p.locator('.brd5 li.me').count()) === 1);
    ok(`${w} the line above the list`, (await p.locator('.ttop5').innerText()) === TX.tablaTopLinea.replace('{n}', '20'));
    // 20th place = Est20 with 3000 − 19×100 = 1100 points; the student has 450 → 1100 − 450 + 1 = 651
    ok(`${w} «Te faltan 651 puntos» under the list`, (await p.locator('.tfalta').innerText()) === TX.tablaTeFaltan.replace('{n}', '651'));
    await shot(p, '7-tabla', w); await sweep(p, `${w} Tabla with «Te faltan»`);
    // in the top 20: no bottom line
    await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('mock.db')); d.users.find(x => x.email.startsWith('t')).puntos = { ALL: 2950 }; localStorage.setItem('mock.db', JSON.stringify(d)); });
    await p.reload({ waitUntil: 'networkidle' }); await p.click('[data-rail="tabla"]'); await p.waitForTimeout(300);
    ok(`${w} inside the top 20: no «Te faltan» line, 20 rows`, (await p.locator('.tfalta').count()) === 0 && (await p.locator('.brd5 li').count()) === 20);
    // off the board: no invitation
    await p.click('#swt4, #swt4b >> visible=true'); await p.waitForTimeout(300);
    ok(`${w} off the board: no «Te faltan» line`, (await p.locator('.tfalta').count()) === 0);
    ok(`${w} no page errors`, p.errs.length === 0, p.errs);
    await p.context().close();
  }
  {   // fewer than 20 on the board: no bottom line
    const p = await newPage(b, 1180, 820, JSON.stringify({ users: many(5), pruebas: [], answers: [], ratings: [], rpcCalls: 0 }));
    await signUp(p, 'f@x.com', 'Pocos', true);
    await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('mock.db')); d.users.find(x => x.email === 'f@x.com').puntos = { ALL: 10 }; localStorage.setItem('mock.db', JSON.stringify(d)); });
    await p.reload({ waitUntil: 'networkidle' }); await p.click('[data-rail="tabla"]'); await p.waitForTimeout(300);
    ok('fewer than 20 on the board: every row, the top line, no «Te faltan»', (await p.locator('.brd5 li').count()) === 6 && await p.isVisible('.ttop5') && (await p.locator('.tfalta').count()) === 0);
    await p.context().close();
  }

  // ---------- 5. Saving: the points settings go to save_prueba; Pruebas saved without points ----------
  {
    const p = await newPage(b);
    await signUp(p, 's@x.com', 'Guarda', true);
    await p.click('[data-m="CIE"]'); await p.click('#all'); await p.click('#start'); await p.waitForTimeout(150);
    for (let i = 0; i < 10; i++) { const q = byStem[(await p.locator('.qstem').innerText()).replace(/\s+/g, ' ').trim()]; await p.click(`.qo[data-o="${q.correct}"]`); await p.waitForTimeout(30); await p.click('#next'); await p.waitForTimeout(30); }
    await p.waitForTimeout(300);
    const pend = await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('aprueba.v02.pendientes.')); return k ? JSON.parse(localStorage.getItem(k)) : []; });
    const d = await mockdb(p), pr = d.pruebas.find(x => x.student_id === (d.users.find(u => u.email === 's@x.com') || {}).id);
    ok('the Prueba is saved, points worked out from the answers (10 × 10)', pr && pr.n_correctas === 10 && pr.puntos === 100 && !pr.sin_puntos);
    ok('nothing left waiting on the device', pend.length === 0);
    // the payload carries the points settings: check through the page's own builder of the payload
    const aj = await p.evaluate(() => { const s = document.querySelector('script:not([src])').textContent; return /ajustes: \{ puntosPorCorrecta: CFG\.puntosPorCorrecta, puntosPorIncorrecta: CFG\.puntosPorIncorrecta,/.test(s); });
    ok('save_prueba gets puntosPorCorrecta and puntosPorIncorrecta in ajustes', aj);
    // an implausible Prueba (the stand-in applies the rule when asked): saved without points or bonuses
    await p.evaluate(() => localStorage.setItem('mock.sinPuntos', 'true'));
    await p.click('#again'); await p.click('#all'); await p.click('#start'); await p.waitForTimeout(150);
    for (let i = 0; i < 10; i++) { const q = byStem[(await p.locator('.qstem').innerText()).replace(/\s+/g, ' ').trim()]; await p.click(`.qo[data-o="${q.correct}"]`); await p.waitForTimeout(20); await p.click('#next'); await p.waitForTimeout(20); }
    await p.waitForTimeout(300);
    const d2 = await mockdb(p), uid = d2.users.find(u => u.email === 's@x.com').id, mine = d2.pruebas.filter(x => x.student_id === uid);
    const last = mine[mine.length - 1], bon = d2.answers.filter(a => a.prueba_id === last.id).reduce((a, x) => a + (x.bono || 0), 0);
    ok('a Prueba under 2 s a question is saved with sin_puntos, 0 points and no bonuses', mine.length === 2 && last.sin_puntos === true && last.puntos === 0 && bon === 0 && last.bono_racha === 0);
    ok('no page errors', p.errs.length === 0, p.errs);
    await p.context().close();
  }

  // ---------- 6. Ayuda and the files: the copyright line and the ownership notices ----------
  for (const [w, h] of [[1180, 820], [820, 1180], [390, 844]]) {
    const p = await newPage(b, w, h);
    await signUp(p, `a${w}@x.com`, 'Ayu' + w, false);
    await p.click('[data-rail="ayuda"]'); await p.waitForTimeout(120);
    ok(`${w} Ayuda: the copyright line at the foot of the videos card`, (await p.locator('.vcard .copy').innerText()) === TX.copyright);
    await shot(p, '8-ayuda', w); await sweep(p, `${w} Ayuda`);
    await p.context().close();
  }
  for (const g of ['4to', '5to', '6to']) {
    const q = JSON.parse(fs.readFileSync(path.join(__dirname, '..', `questions-${g}.json`), 'utf8'));
    ok(`questions-${g}.json starts with the copyright notice`, Object.keys(q)[0] === 'copyright' && q.copyright.startsWith('© TECADI Training Technologies Ltd.'));
  }
  ok('index.html carries the copyright comment', fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').slice(0, 200).includes('© TECADI Training Technologies Ltd.'));
  ok('no text left in the code: crearAvisoTabla and tablaPorDefecto are gone', !/crearAvisoTabla|tablaPorDefecto/.test(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')));

  await b.close();
  for (const r of res) if (r[0] === 'FAIL') console.log(r.join('  '));
  console.log(res.filter(r => r[0] === 'PASS').length + ' passed, ' + res.filter(r => r[0] === 'FAIL').length + ' failed');
  process.exit(res.some(r => r[0] === 'FAIL') ? 1 : 0);
})();
