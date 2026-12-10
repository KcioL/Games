const { chromium } = require('playwright');
const { JEUX, REGLES, TDB, CAPTURES } = require('./chemins.js');
const { spawn } = require('child_process');
const { brancher } = require('./faux-firebase.js');
const regles = REGLES;
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8903'], { cwd: JEUX, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP site.test 127.0.0.1'] });
  const c = await b.newContext({ viewport: { width: 1000, height: 900 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' });
  await c.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); localStorage.setItem('jeux-vol:pseudo', 'Loïck'); });
  const fb = brancher(c, regles);
  const qs = '[Histoire]\n' + Array.from({ length: 12 }, (_, i) => `Question ${i} ? | rep${i}`).join('\n');
  await c.route('**/culture/questions.txt', (r) => r.fulfill({ contentType: 'text/plain', body: qs }));
  await c.route('**/commun/perso.js', (r) => r.fulfill({ contentType: 'application/javascript', body: "export const EXEMPLE_PSEUDO = 'Léa';" }));
  const p = await c.newPage(); const err = []; p.on('pageerror', (e) => err.push(e.message)); p.on('dialog', (d) => d.accept());
  const jour = () => Object.values(fb.base.donnees?.stats?.jeux?.jours || {})[0] || {};
  // Culture G seul
  await p.goto('http://site.test:8903/culture/'); await p.clock.install(); await p.waitForTimeout(3000);
  await p.click('#btn-local'); await p.waitForTimeout(2000);
  for (let k = 0; k < 40; k++) {
    const q = await p.evaluate(() => (document.body.innerText.match(/Question (\d+) \?/) || [])[1]);
    await p.fill('#reponse', k % 3 ? `rep${q}` : 'zzz').catch(() => {}); await p.press('#reponse', 'Enter').catch(() => {});
    await p.clock.runFor(31000); await p.waitForTimeout(250);
    const st = await p.evaluate(() => document.querySelector('#fin, .fin, [id*=fin]:not([hidden])') ? 1 : 0);
    if (await p.isVisible('#btn-rejouer')) break;
    // boutons de correction éventuels
    await p.evaluate(() => { const x = [...document.querySelectorAll('button')].find((b) => b.offsetParent && /valider|terminer|résultats|voir le classement|continuer/i.test(b.textContent)); if (x) x.click(); });
  }
  for (let r = 0; r < 2; r++) {
    await p.click('#btn-rejouer'); await p.waitForTimeout(1500);
  for (let k = 0; k < 40; k++) {
    const q = await p.evaluate(() => (document.body.innerText.match(/Question (\d+) \?/) || [])[1]);
    await p.fill('#reponse', k % 3 ? `rep${q}` : 'zzz').catch(() => {}); await p.press('#reponse', 'Enter').catch(() => {});
    await p.clock.runFor(31000); await p.waitForTimeout(250);
    const st = await p.evaluate(() => document.querySelector('#fin, .fin, [id*=fin]:not([hidden])') ? 1 : 0);
    if (await p.isVisible('#btn-rejouer')) break;
    // boutons de correction éventuels
    await p.evaluate(() => { const x = [...document.querySelectorAll('button')].find((b) => b.offsetParent && /valider|terminer|résultats|voir le classement|continuer/i.test(b.textContent)); if (x) x.click(); });
  }
  }
  await p.waitForTimeout(1500);
  const j = jour();
  console.log('journal :', JSON.stringify(Object.values(j.journal || {}).map((e) => ({ p: e.p, a: e.a, j: e.j, n: e.n, m: e.m, d: e.d, x: e.x }))));
  console.log('résultats :', JSON.stringify(Object.values(j.resultats || {})));
  console.log('pages :', JSON.stringify(j.pages || {}), '| actions:', JSON.stringify(j.actions || {}).slice(0, 300));
  console.log('refus :', fb.refus.length ? JSON.stringify(fb.refus).slice(0, 600) : 'aucun', '| erreurs :', err.length ? err.slice(0, 3) : 'aucune');
  await b.close(); srv.kill();
})();
