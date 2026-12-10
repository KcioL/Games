const { chromium } = require('playwright');
const { JEUX, REGLES, TDB, CAPTURES } = require('./chemins.js');
const { spawn } = require('child_process');
const { brancher } = require('./faux-firebase.js');
const regles = REGLES;
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8901'], { cwd: JEUX, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP site.test 127.0.0.1'] });
  const c = await b.newContext({ viewport: { width: 1000, height: 900 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' });
  await c.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); localStorage.setItem('jeux-vol:pseudo', 'Loïck'); });
  const fb = brancher(c, regles);
  await c.route('**/commun/perso.js', (r) => r.fulfill({ contentType: 'application/javascript', body: "export const EXEMPLE_PSEUDO = 'Léa';" }));
  const p = await c.newPage(); const err = []; p.on('pageerror', (e) => err.push(e.message)); p.on('dialog', (d) => d.accept());
  const journal = () => Object.values(Object.values(fb.base.donnees?.stats?.jeux?.jours || {})[0]?.journal || {});
  // Puissance 4 sur un seul téléphone, 2 joueurs (le 2e garde « Joueur 2 »)
  await p.goto('http://site.test:8901/puissance4/'); await p.waitForTimeout(2500);
  console.log('onglets P4 :', await p.$$eval('.onglets [role="tab"]', (l) => l.map((x) => x.textContent + (x.dataset.solo ? '(solo)' : ''))));
  await p.evaluate(() => { const o = [...document.querySelectorAll('.onglets [role="tab"]')].find((x) => x.dataset.volet === 'volet-local' && !x.dataset.solo); if (o) o.click(); }); await p.waitForTimeout(400);
  await p.evaluate(() => { const i = document.querySelectorAll('#local-noms input'); if (i[1]) i[1].value = ''; });
  await p.click('#btn-local'); await p.waitForTimeout(1500);
  await p.evaluate(() => { const cs = document.querySelectorAll('#grille .colonne, #grille [data-col], #grille > *'); cs[0].click(); }); await p.waitForTimeout(1500);
  // UNO sur ce téléphone, 3 joueurs
  await p.goto('http://site.test:8901/uno/'); await p.waitForTimeout(2500);
  await p.click('#btn-local'); await p.waitForTimeout(500);
  await p.selectOption('#local-nb', '3').catch(() => {}); await p.waitForTimeout(300);
  await p.click('#local-go').catch(() => {}); await p.waitForTimeout(2500);
  console.log('journal :', JSON.stringify(journal().map((e) => ({ p: e.p, j: e.j, n: e.n }))));
  console.log('refus :', fb.refus.length ? fb.refus : 'aucun', '| erreurs :', err.length ? err.slice(0, 3) : 'aucune');
  const srv2 = spawn('python3', ['-m', 'http.server', '8902'], { cwd: TDB, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const t = await c.newPage(); t.on('pageerror', (e) => console.log('ERR tableau', e.message));
  await t.goto('http://localhost:8902/index.html#apercu'); await t.waitForTimeout(3000);
  await t.click('.dock button[data-site="jeux"]'); await t.waitForTimeout(1200);
  console.log('tableau :', await t.textContent('#note-liste-parties'), '|', (await t.textContent('#lignes-parties')).replace(/\s+/g, ' '));
  srv2.kill();
  await b.close(); srv.kill();
})();
