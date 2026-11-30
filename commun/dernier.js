// Le 💩 des parties : comme le 🏆 des victoires, on compte combien de fois chaque joueur a fini dernier
// d'une partie (p.defaites, gardé dans le salon comme p.victoires). Sans affichage : utilisable aussi dans Node.
export const CACA = '💩';

// indices des derniers au score. valeurs : le score de chaque joueur (null : ne compte pas) ;
// petitGagne : true quand le plus petit score gagne (Skyjo…). Personne si tout le monde est à égalité.
export function derniers(valeurs, { petitGagne = false } = {}) {
  const v = valeurs.map((x) => (x === null || x === undefined || x === '' ? NaN : Number(x)));
  const comptes = v.filter((x) => Number.isFinite(x));
  const res = new Set();
  if (comptes.length < 2) return res;
  const pire = petitGagne ? Math.max(...comptes) : Math.min(...comptes);
  v.forEach((x, i) => { if (x === pire) res.add(i); });
  return res.size === comptes.length ? new Set() : res;
}

// fin de partie : +1 💩 pour le (ou les) dernier(s) ; à appeler une seule fois, au moment où la partie se termine
export function noterDefaites(players, valeurs, options) {
  const d = derniers(valeurs, options);
  d.forEach((i) => { players[i].defaites = (players[i].defaites || 0) + 1; });
  return d;
}

// « 💩 2 » à côté du nom (comme « 🏆 2 ») ; null si le joueur n'a jamais fini dernier
export function badgeDefaites(p, classe = 'trophees') {
  if (!p || !p.defaites) return null;
  const s = document.createElement('span');
  s.className = `${classe} defaites`;
  s.textContent = `${CACA} ${p.defaites}`;
  s.title = `Dernier ${p.defaites} fois`;
  return s;
}
// texte court pour les endroits sans élément (« Léa 💩 2 »)
export const texteDefaites = (p) => (p && p.defaites ? ` ${CACA} ${p.defaites}` : '');
