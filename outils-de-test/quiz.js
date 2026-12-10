const { chromium } = require('playwright');
const { JEUX, REGLES, TDB, CAPTURES } = require('./chemins.js');
require('fs').mkdirSync(CAPTURES, { recursive: true });
const { spawn } = require('child_process');
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8912'], { cwd: TDB, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } }); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://localhost:8912/index.html?demo#apercu'); await p.waitForTimeout(1500);
  await p.click('.dock button[data-site="jeux"]'); await p.waitForTimeout(1500);
  for (const jeu of ['culture', 'pays', 'sutom']) {
    await p.evaluate((j) => { const x = [...document.querySelectorAll('[data-cle],[data-p]')].find((e) => (e.dataset.cle || e.dataset.p) === j); x.click(); }, jeu);
    await p.waitForTimeout(1200);
    for (const v of ['jours', 'joueurs', 'parties']) {
      await p.click(`#fiche-resultats-choix button[data-vue="${v}"]`); await p.waitForTimeout(400);
      console.log(jeu, v, '|', await p.textContent('#fiche-resultats-note'), '|', (await p.textContent('#fiche-resultats')).replace(/\s+/g, ' ').slice(0, 200));
      if (jeu !== 'sutom') await p.$eval('#fiche-resultats-bloc', (e) => e.scrollIntoView());
      if (jeu !== 'sutom') await p.screenshot({ path: `${CAPTURES}/quiz-${jeu}-${v}.png` });
    }
    await p.click('#fiche-fermer'); await p.waitForTimeout(500);
  }
  await b.close(); srv.kill();
})();
