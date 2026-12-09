// ==========================================================================
// Compte à rebours « 3, 2, 1, C'est parti ! » avant une partie (ou une manche) avec chrono.
// Chaque téléphone le joue de son côté dès que la nouvelle partie arrive chez lui, et son chrono
// ne part qu'à la fin : personne n'est pris par surprise, même en cliquant sur « Rejouer ».
//   const fin = decompte(cle)   →  l'heure (Date.now()) où le compte à rebours se termine
//   (cle : un identifiant de la partie ; une même clé n'est jouée qu'une fois, même si l'écran se redessine)
//   enDecompte()               →  true tant qu'il est affiché (pour ignorer les réponses trop tôt)
// ==========================================================================
export const DUREE_DECOMPTE = 3000;

let voile = null;
let finActuelle = 0;
const dejaJoues = new Set();

function preparer() {
  if (voile) return voile;
  const style = document.createElement('style');
  style.textContent = `
.decompte { position: fixed; inset: 0; z-index: 900; display: grid; place-items: center; align-content: center; gap: 6px;
  background: rgba(8, 12, 30, .94); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); text-align: center; }
.decompte[hidden] { display: none; }
.decompte.fini { background: transparent; backdrop-filter: none; -webkit-backdrop-filter: none; pointer-events: none; transition: background .2s; }
.decompte.fini p { visibility: hidden; }
.decompte p { margin: 0; color: var(--brume, #A9B4D6); font-weight: 600; font-size: 1.05rem; }
.decompte strong { display: block; font-size: clamp(6rem, 32vw, 11rem); line-height: 1; font-weight: 700; color: var(--or, #F2B632);
  text-shadow: 0 6px 40px rgba(242, 182, 50, .35); animation: decompte-pop .9s cubic-bezier(.2, .9, .3, 1.2) both; font-variant-numeric: tabular-nums; }
.decompte strong.go { font-size: clamp(3rem, 14vw, 5.5rem); color: #8BE0AE; text-shadow: 0 6px 40px rgba(139, 224, 174, .35); }
@keyframes decompte-pop { 0% { transform: scale(1.8); opacity: 0; } 25% { transform: scale(1); opacity: 1; } 85% { opacity: 1; } 100% { transform: scale(.85); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .decompte strong { animation: none; } }`;
  document.head.appendChild(style);
  voile = document.createElement('div');
  voile.className = 'decompte';
  voile.hidden = true;
  voile.setAttribute('role', 'status');
  voile.setAttribute('aria-live', 'assertive');
  document.body.appendChild(voile);
  return voile;
}

export const enDecompte = () => Date.now() < finActuelle;

export function decompte(cle, texte = 'Prépare-toi…') {
  if (cle !== undefined && dejaJoues.has(cle)) return finActuelle;
  if (cle !== undefined) dejaJoues.add(cle);
  const v = preparer();
  const debut = Date.now();
  finActuelle = debut + DUREE_DECOMPTE;
  const fin = finActuelle;
  const montrer = (n) => {
    if (finActuelle !== fin) return; // un autre compte à rebours a pris la place
    v.innerHTML = '';
    const p = document.createElement('p');
    p.textContent = texte;
    const s = document.createElement('strong');
    if (n > 0) s.textContent = String(n);
    else { s.textContent = 'C\'est parti !'; s.className = 'go'; }
    v.append(p, s);
    v.classList.toggle('fini', n === 0); // « C'est parti ! » : la partie est déjà jouable derrière
    v.hidden = false;
  };
  const etapes = Math.round(DUREE_DECOMPTE / 1000);
  for (let k = 0; k < etapes; k++) setTimeout(() => montrer(etapes - k), k * 1000);
  setTimeout(() => montrer(0), DUREE_DECOMPTE);
  setTimeout(() => { if (finActuelle === fin) v.hidden = true; }, DUREE_DECOMPTE + 800);
  return fin;
}
