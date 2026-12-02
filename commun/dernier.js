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

// ---------- L'écran « LOOSER » quand quelqu'un prend un 💩 ----------
// Chaque jeu appelle surveillerDefaites(joueurs) à chaque affichage : si le 💩 d'un joueur augmente,
// on montre l'écran (à tout le monde, en ligne comme sur le même téléphone).
// Image : mets un fichier commun/looser.gif (ou .webp/.jpg) pour avoir ton propre gif ;
// sans fichier, une animation « LOOSER » avec une pluie de 💩 le remplace.
const vus = new Map(); // « place:nom » -> nombre de 💩 déjà vus
export function surveillerDefaites(joueurs) {
  if (typeof document === 'undefined' || !Array.isArray(joueurs)) return;
  const nouveaux = [];
  joueurs.forEach((p, i) => {
    if (!p) return;
    const cle = `${i}:${p.name}`;
    const n = p.defaites || 0;
    if (vus.has(cle) && n > vus.get(cle)) nouveaux.push(p.name);
    vus.set(cle, n);
  });
  if (nouveaux.length) afficherLooser(nouveaux);
}

const IMAGES = ['looser.gif', 'looser.webp', 'looser.jpg', 'looser.png'].map((f) => new URL(`./${f}`, import.meta.url).href);
let imageTrouvee; // undefined : pas encore cherché ; null : aucune
async function chercherImage() {
  if (imageTrouvee !== undefined) return imageTrouvee;
  imageTrouvee = null;
  for (const u of IMAGES) {
    try { const r = await fetch(u, { method: 'HEAD', cache: 'no-cache' }); if (r.ok) { imageTrouvee = u; break; } } catch (e) { /* hors ligne */ }
  }
  return imageTrouvee;
}

function styleLooser() {
  if (document.getElementById('style-looser')) return;
  const st = document.createElement('style');
  st.id = 'style-looser';
  st.textContent = `
.looser { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; background: rgba(5, 8, 25, .72);
  backdrop-filter: blur(2px); animation: looser-entre .25s ease-out; cursor: pointer; overflow: hidden; }
.looser.part { animation: looser-sort .3s ease-in forwards; }
.looser-boite { position: relative; display: grid; justify-items: center; gap: 10px; padding: 18px 22px; max-width: min(92vw, 420px);
  text-align: center; animation: looser-saute .6s cubic-bezier(.2, 1.6, .4, 1) both; }
.looser-boite img { width: min(78vw, 340px); border-radius: 14px; box-shadow: 0 12px 40px rgba(0, 0, 0, .5); }
.looser-titre { font: 900 clamp(2.4rem, 12vw, 4.8rem)/1 'Fredoka', system-ui, sans-serif; letter-spacing: .04em; white-space: nowrap; color: #ffd54a;
  text-shadow: 0 4px 0 #b4501e, 0 10px 24px rgba(0, 0, 0, .6); animation: looser-tremble .5s ease-in-out .4s 3; }
.looser-l { font-size: clamp(4rem, 24vw, 8rem); line-height: 1; animation: looser-l 1s ease-in-out infinite; }
.looser-noms { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 14px; }
.looser-nom { display: inline-flex; align-items: center; gap: .3em; padding: 6px 18px 6px 20px; border-radius: 999px;
  background: #fff; color: #4a2a12; box-shadow: 0 6px 0 #b4501e, 0 12px 28px rgba(0, 0, 0, .5);
  font: 800 clamp(1.8rem, 9vw, 3rem)/1.15 'Fredoka', system-ui, sans-serif; overflow-wrap: anywhere;
  animation: looser-saute .6s cubic-bezier(.2, 1.6, .4, 1) .25s both; }
.looser-nom b { font-size: 1.25em; animation: looser-l 1s ease-in-out infinite; }
.looser-goutte { position: absolute; top: -10vh; font-size: 2rem; animation: looser-pluie linear forwards; pointer-events: none; }
@keyframes looser-entre { from { opacity: 0; } }
@keyframes looser-sort { to { opacity: 0; } }
@keyframes looser-saute { from { transform: scale(.3) rotate(-8deg); opacity: 0; } }
@keyframes looser-tremble { 25% { transform: rotate(-4deg); } 75% { transform: rotate(4deg); } }
@keyframes looser-l { 50% { transform: translateY(-8px) rotate(-6deg); } }
@keyframes looser-pluie { to { transform: translateY(125vh) rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .looser *, .looser { animation: none !important; } .looser-goutte { display: none; } }`;
  document.head.appendChild(st);
}

let ouvert = null;
export async function afficherLooser(noms) {
  if (typeof document === 'undefined') return;
  styleLooser();
  if (ouvert) ouvert.remove();
  const fond = document.createElement('div');
  fond.className = 'looser';
  fond.setAttribute('role', 'dialog');
  fond.setAttribute('aria-label', `Looser : ${noms.join(', ')}`);
  const boite = document.createElement('div');
  boite.className = 'looser-boite';
  const img = await chercherImage();
  if (img) {
    const i = document.createElement('img');
    i.src = img; i.alt = 'Looser';
    boite.appendChild(i);
  } else {
    const l = document.createElement('div');
    l.className = 'looser-l'; l.textContent = '🫵';
    boite.appendChild(l);
  }
  const t = document.createElement('div');
  t.className = 'looser-titre'; t.textContent = 'LOOSER !';
  // le nom du (ou des) perdant(s), en gros, avec son 💩
  const n = document.createElement('div');
  n.className = 'looser-noms';
  noms.forEach((nom) => {
    const s = document.createElement('span');
    s.className = 'looser-nom';
    const c = document.createElement('b'); c.textContent = CACA;
    s.append(nom, c);
    n.appendChild(s);
  });
  boite.append(t, n);
  fond.appendChild(boite);
  for (let k = 0; k < 22; k++) { // la pluie de 💩
    const g = document.createElement('span');
    g.className = 'looser-goutte'; g.textContent = CACA;
    g.style.left = `${Math.random() * 100}vw`;
    g.style.animationDuration = `${2.2 + Math.random() * 2.5}s`;
    g.style.animationDelay = `${Math.random() * 1.8}s`;
    g.style.fontSize = `${1.4 + Math.random() * 1.6}rem`;
    fond.appendChild(g);
  }
  const fermer = () => {
    if (!fond.isConnected) return;
    fond.classList.add('part');
    setTimeout(() => fond.remove(), 300);
    if (ouvert === fond) ouvert = null;
  };
  fond.addEventListener('click', fermer);
  setTimeout(fermer, 5000);
  document.body.appendChild(fond);
  ouvert = fond;
}
