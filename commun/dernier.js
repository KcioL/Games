// Le 💩 à côté du nom de celui (ou ceux) qui est dernier au score.
// valeurs : le score de chaque joueur (null pour un joueur qui ne compte pas : place vide, spectateur…)
// petitGagne : true quand le plus petit score gagne (Skyjo…) ; le dernier est alors celui qui a le plus de points.
// Rien tant que tout le monde est à égalité (en début de partie, par exemple).
export const CACA = '💩';
export function derniers(valeurs, { petitGagne = false } = {}) {
  const v = valeurs.map((x) => (x === null || x === undefined || x === '' ? NaN : Number(x)));
  const comptes = v.filter((x) => Number.isFinite(x));
  const res = new Set();
  if (comptes.length < 2) return res;
  const pire = petitGagne ? Math.max(...comptes) : Math.min(...comptes);
  v.forEach((x, i) => { if (x === pire) res.add(i); });
  return res.size === comptes.length ? new Set() : res;
}
// « Léa » → « Léa 💩 » pour le dernier
export const avecCaca = (nom, dernier) => (dernier ? `${nom} ${CACA}` : nom);
// un petit 💩 à ajouter dans un élément (avec une bulle d'explication)
export function badgeCaca() {
  const s = document.createElement('span');
  s.className = 'caca';
  s.textContent = ` ${CACA}`;
  s.title = 'Dernier au score';
  s.setAttribute('aria-label', 'dernier au score');
  return s;
}
