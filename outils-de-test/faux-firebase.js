// Fausse Realtime Database pour Playwright : chaque requête passe par le simulateur de règles.
const { Base } = require('./simulateur-regles.js');
function brancher(contexte, regles) {
  const base = new Base(regles);
  const refus = [];
  const ecritures = [];
  contexte.route('https://*.firebasedatabase.app/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const chemin = decodeURIComponent(u.pathname.replace(/\.json$/, '')).replace(/^\/+/, '');
    const m = req.method();
    const entete = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...entete, 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' } });
    if (m === 'GET') {
      let v = chemin ? chemin.split('/').reduce((d, k) => (d && typeof d === 'object' ? d[k] : undefined), base.donnees) : base.donnees;
      if (v === undefined) v = null;
      if (u.searchParams.get('shallow') === 'true' && v && typeof v === 'object') v = Object.fromEntries(Object.keys(v).map((k) => [k, true]));
      return route.fulfill({ status: 200, headers: entete, body: JSON.stringify(v) });
    }
    let corps = null;
    try { corps = req.postData() ? JSON.parse(req.postData()) : null; } catch (e) { corps = null; }
    let chemins;
    if (m === 'PATCH') chemins = Object.fromEntries(Object.entries(corps || {}).map(([k, v]) => [chemin ? `${chemin}/${k}` : k, v]));
    else if (m === 'PUT') chemins = { [chemin]: corps };
    else chemins = { [chemin]: null };
    const r = base.ecrire(chemins);
    ecritures.push({ m, chemins, ok: r === true });
    if (r !== true) refus.push(`${m} ${Object.keys(chemins).join(', ')} → ${r}`);
    return route.fulfill({ status: r === true ? 200 : 401, headers: entete, body: r === true ? '{}' : '{"error":"Permission denied"}' });
  });
  return { base, refus, ecritures };
}
module.exports = { brancher };
