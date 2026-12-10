const { chromium } = require('playwright');
const { JEUX, REGLES, TDB, CAPTURES } = require('./chemins.js');
const { spawn } = require('child_process');
const { brancher } = require('./faux-firebase.js');
const regles = REGLES;
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8904'], { cwd: JEUX, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP site.test 127.0.0.1'] });
  const c = await b.newContext({ viewport: { width: 1000, height: 900 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' });
  await c.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); localStorage.setItem('jeux-vol:pseudo', 'Loïck'); });
  const fb = brancher(c, regles);
  await c.route('**/commun/perso.js', (r) => r.fulfill({ contentType: 'application/javascript', body: "export const EXEMPLE_PSEUDO = 'Léa';" }));
  const p = await c.newPage(); const err = []; p.on('pageerror', (e) => err.push(e.message)); p.on('dialog', (d) => d.accept());
  const jour = () => Object.values(fb.base.donnees?.stats?.jeux?.jours || {})[0] || {};
  const jouer = async () => { for (let k = 0; k < 40; k++) {
    if (await p.isVisible('#btn-passer')) await p.click('#btn-passer').catch(() => {}); await p.waitForTimeout(150);
    if (await p.isVisible('#btn-suivant')) await p.click('#btn-suivant').catch(() => {}); await p.waitForTimeout(150);
    if (await p.isVisible('#btn-rejouer')) break; } };
  await p.goto('http://site.test:8904/pays/amis.html'); await p.clock.install(); await p.waitForTimeout(3000);
  await p.evaluate(() => { const o = document.querySelector('[data-volet="volet-local"]'); if (o) o.click(); }); await p.waitForTimeout(300); await p.evaluate(() => document.getElementById('btn-local').click()); await p.waitForTimeout(2000);
  const quiz = async () => { for (let k = 0; k < 60; k++) {
    await p.evaluate(() => { const b = document.querySelector('#choix button:not([disabled])'); if (b) b.click(); });
    await p.clock.runFor(31000); await p.waitForTimeout(250);
    if (await p.isVisible('#btn-rejouer')) break; } };
  await quiz();
  for (let r = 0; r < 2; r++) { await p.evaluate(() => document.getElementById('btn-rejouer').click()); await p.waitForTimeout(1500); await quiz(); }
  await p.waitForTimeout(1500);
  const j = jour();
  console.log('journal :', JSON.stringify(Object.values(j.journal || {}).map((e) => ({ p: e.p, a: e.a, j: e.j, n: e.n, m: e.m, d: e.d, x: e.x }))));
  console.log('résultats :', Object.values(j.resultats || {}).length, '| actions:', JSON.stringify(j.actions || {}));
  console.log('refus :', fb.refus.length ? JSON.stringify(fb.refus).slice(0, 600) : 'aucun', '| erreurs :', err.length ? err.slice(0, 3) : 'aucune');
  await b.close(); srv.kill();
})();
