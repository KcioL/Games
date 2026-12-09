// ==========================================================================
// Explorateur de pays : les données, la carte et les questions, communs au jeu seul (pays.js)
// et au jeu entre amis en ligne (amis.js).
// ==========================================================================
import { el } from '../commun/salon.js';

export const CONTINENTS = ['Afrique', 'Amérique du Nord', 'Amérique du Sud', 'Asie', 'Europe', 'Océanie'];
// capitales trop discutées pour en faire une question
export const SANS_QUESTION_CAPITALE = new Set(['ISR', 'PSE']);

export let PAYS = [];          // les 195 pays
export let PAR_CODE = {};      // 'FRA' -> pays
export let CARTE = null;       // { vb, p: {code: chemin}, b: {code: [x, y, l, h]}, c: {code: [x, y]} }
let chargementCarte = null;

export function hasard(graine) { // mulberry32 : le même défi pour tout le monde
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let alea = Math.random;
// le hasard utilisé pour tirer les questions (une graine fixe : les mêmes questions pour tout le monde)
export const choisirHasard = (f) => { alea = f || Math.random; };
export const pioche = (liste) => liste[Math.floor(alea() * liste.length)];
export function melanger(liste) {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}
export const drapeau = (p, largeur = 320) => `https://flagcdn.com/w${largeur}/${p.a2}.png`;
export function imageDrapeau(p, classe = '', largeur = 320) {
  const i = el('img', classe);
  i.src = drapeau(p, largeur);
  i.srcset = `${drapeau(p, largeur * 2)} 2x`;
  i.alt = '';
  i.loading = 'lazy';
  i.decoding = 'async';
  return i;
}

export function normaliser(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/[’'`.\-_,()]/g, ' ')
    .replace(/\s+/g, ' ').trim().replace(/^(le|la|les|l|the|el) /, '').replace(/^(republique|royaume|etat|ile|iles) (du |de la |des |de |d )?/, (m) => m);
}
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    let mini = i;
    for (let j = 1; j <= b.length; j++) {
      cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      mini = Math.min(mini, cour[j]);
    }
    if (mini > max) return max + 1;
    prec = cour;
  }
  return prec[b.length];
}
export function bonneReponse(texte, reponses) {
  const t = normaliser(texte);
  if (!t) return false;
  return reponses.some((r) => {
    const n = normaliser(r);
    const tolerance = n.length <= 4 ? 0 : n.length <= 8 ? 1 : 2;
    return t === n || distance(t, n, tolerance) <= tolerance;
  });
}

// ---------- chargement ----------
export async function chargerPays() {
  const r = await fetch(new URL('./donnees.json', import.meta.url));
  PAYS = await r.json();
  PAR_CODE = Object.fromEntries(PAYS.map((p) => [p.c, p]));
}
export function chargerCarte() {
  if (!chargementCarte) chargementCarte = fetch(new URL('./carte.json', import.meta.url)).then((r) => r.json()).then((c) => { CARTE = c; return c; });
  return chargementCarte;
}

// ---------- la carte ----------
let cheminsSvg = '';
// une carte du monde cadrée sur un pays, colorié en doré (avec un rond s'il est minuscule)
export function dessinerCarte(boite, code) {
  if (!CARTE) { boite.textContent = 'Chargement de la carte…'; return; }
  if (!cheminsSvg) cheminsSvg = Object.entries(CARTE.p).map(([c, d]) => `<path data-c="${c}" d="${d}"/>`).join('');
  const [, , L, H] = CARTE.vb.split(' ').map(Number);
  const b = CARTE.b[code];
  const centre = b ? [b[0] + b[2] / 2, b[1] + b[3] / 2] : (CARTE.c[code] || [L / 2, H / 2]);
  const w = b ? b[2] : 0.5;
  const h = b ? b[3] : 0.5;
  const RATIO = 1.6;
  let largeur = Math.max(w * 2.6, h * 2.6 * RATIO, 26);
  largeur = Math.min(largeur, L);
  const hauteur = largeur / RATIO;
  const x = centre[0] - largeur / 2;
  const y = centre[1] - hauteur / 2;
  const petit = Math.max(w, h) < largeur / 22;
  boite.innerHTML = `<svg class="carte-svg" viewBox="${x.toFixed(1)} ${y.toFixed(1)} ${largeur.toFixed(1)} ${hauteur.toFixed(1)}" role="img" aria-label="Carte">
    <rect x="${x - 50}" y="${y - 50}" width="${largeur + 100}" height="${hauteur + 100}" class="mer"/>${cheminsSvg}</svg>`;
  const svg = boite.firstElementChild;
  const cible = svg.querySelector(`[data-c="${code}"]`);
  if (cible) { cible.classList.add('cible'); svg.appendChild(cible); }
  if (petit || !cible) {
    const r = largeur / 32;
    const rond = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    rond.setAttribute('cx', centre[0]); rond.setAttribute('cy', centre[1]); rond.setAttribute('r', r);
    rond.setAttribute('class', 'repere');
    svg.appendChild(rond);
  }
}

// ---------- les questions ----------
// pool : les pays de la partie (région + niveau) ; tous : les 195, pour compléter les mauvaises réponses
const parContinent = (cont, sauf) => PAYS.filter((p) => p.cont === cont && !sauf.includes(p.c));
// 3 mauvais pays, de préférence du même continent (plus dur), sinon n'importe où
function intrus(cible, n = 3, filtre = () => true) {
  const sauf = [cible.c];
  let l = melanger(parContinent(cible.cont, sauf).filter(filtre));
  if (l.length < n) l = l.concat(melanger(PAYS.filter((p) => !sauf.includes(p.c) && !l.includes(p) && filtre(p))));
  return l.slice(0, n);
}
const choixPays = (bon, autres) => melanger([{ texte: bon.n, ok: true, pays: bon }, ...autres.map((p) => ({ texte: p.n, ok: false, pays: p }))]);

export const TYPES = {
  drapeau: {
    ok: () => true,
    faire: (c) => ({ texte: 'À quel pays est ce drapeau ?', visuel: { drapeau: c }, choix: choixPays(c, intrus(c)), reponses: [c.n, ...c.alt], solution: c.n }),
  },
  drapeauInverse: {
    qcm: true,
    ok: () => true,
    faire: (c) => ({ texte: `Quel est le drapeau de ce pays : ${c.n} ?`, choix: choixPays(c, intrus(c)).map((x) => ({ ...x, drapeau: true })), solution: c.n }),
  },
  capitale: {
    ok: (c) => !SANS_QUESTION_CAPITALE.has(c.c),
    faire: (c) => {
      const autres = intrus(c, 3, (p) => !SANS_QUESTION_CAPITALE.has(p.c) && p.cap !== c.cap);
      return { texte: `Quelle est la capitale de ce pays : ${c.n} ?`, visuel: { drapeau: c, petit: true },
        choix: melanger([{ texte: c.cap, ok: true, pays: c }, ...autres.map((p) => ({ texte: p.cap, ok: false, pays: p }))]),
        reponses: [c.cap, ...c.capAlt], solution: c.cap };
    },
  },
  capitaleInverse: {
    ok: (c) => !SANS_QUESTION_CAPITALE.has(c.c),
    faire: (c) => ({ texte: `${c.cap} est la capitale de quel pays ?`, choix: choixPays(c, intrus(c, 3, (p) => p.cap !== c.cap)), reponses: [c.n, ...c.alt], solution: c.n }),
  },
  carte: {
    ok: () => true,
    faire: (c) => ({ texte: 'Quel est ce pays en doré sur la carte ?', visuel: { carte: c }, choix: choixPays(c, intrus(c)), reponses: [c.n, ...c.alt], solution: c.n }),
  },
  continent: {
    qcm: true,
    ok: () => true,
    faire: (c) => ({ texte: `Sur quel continent se trouve ce pays : ${c.n} ?`, visuel: { drapeau: c, petit: true },
      choix: CONTINENTS.map((k) => ({ texte: k, ok: k === c.cont, pays: c })), solution: c.cont }),
  },
  voisin: {
    qcm: true,
    ok: (c) => c.vois.length > 0,
    faire: (c) => {
      const v = PAR_CODE[pioche(c.vois)];
      const autres = intrus(c, 3, (p) => !c.vois.includes(p.c));
      return { texte: `Lequel de ces pays est un voisin de ce pays : ${c.n} ?`, choix: choixPays(v, autres), solution: v.n, cible: v, aussi: c };
    },
  },
  plusGrand: { qcm: true, ok: () => true, faire: (c) => plusQue(c, 'sup', 'Lequel de ces pays est le plus grand (en superficie) ?') },
  plusPeuple: { qcm: true, ok: (c) => c.pop > 0, faire: (c) => plusQue(c, 'pop', 'Lequel de ces pays a le plus d\'habitants ?') },
  monnaie: {
    qcm: true,
    ok: (c) => c.mon.length > 0,
    faire: (c) => {
      const vues = new Set([c.mon[0]]);
      const autres = [];
      for (const p of melanger([...parContinent(c.cont, [c.c]), ...PAYS])) {
        if (p.mon[0] && !vues.has(p.mon[0]) && !c.mon.includes(p.mon[0])) { vues.add(p.mon[0]); autres.push(p.mon[0]); }
        if (autres.length === 3) break;
      }
      return { texte: `Quelle est la monnaie de ce pays : ${c.n} ?`, visuel: { drapeau: c, petit: true },
        choix: melanger([{ texte: c.mon[0], ok: true, pays: c }, ...autres.map((m) => ({ texte: m, ok: false, pays: c }))]), solution: c.mon[0] };
    },
  },
  enclave: {
    qcm: true,
    ok: (c) => c.enclave,
    faire: (c) => ({ texte: 'Lequel de ces pays n\'a aucun accès à la mer ?', choix: choixPays(c, intrus(c, 3, (p) => !p.enclave)), solution: c.n }),
  },
};
// 4 pays bien différents (le premier dépasse le deuxième d'au moins 25 %) ; la bonne réponse est le plus grand
function plusQue(c, champ, texte) {
  for (let essai = 0; essai < 30; essai++) {
    const groupe = [c, ...intrus(c, 3, (p) => p[champ] > 0)].sort((a, b) => b[champ] - a[champ]);
    if (groupe[0][champ] >= groupe[1][champ] * 1.25) {
      return { texte, choix: choixPays(groupe[0], groupe.slice(1)), solution: groupe[0].n, cible: groupe[0], champ };
    }
  }
  const groupe = [c, ...intrus(c, 3, (p) => p[champ] > 0)].sort((a, b) => b[champ] - a[champ]);
  return { texte, choix: choixPays(groupe[0], groupe.slice(1)), solution: groupe[0].n, cible: groupe[0], champ };
}
export const MODES = {
  drapeaux: [['drapeau', 3], ['drapeauInverse', 1]],
  capitales: [['capitale', 3], ['capitaleInverse', 2]],
  carte: [['carte', 1]],
  geo: [['continent', 2], ['voisin', 3], ['plusGrand', 2], ['plusPeuple', 2], ['monnaie', 2], ['enclave', 1]],
  melange: [['drapeau', 3], ['capitale', 2], ['capitaleInverse', 1], ['carte', 3], ['continent', 1], ['voisin', 2], ['plusGrand', 1], ['plusPeuple', 1], ['monnaie', 1], ['enclave', 1]],
};
// le défi du jour : 10 questions, de plus en plus dures (pays connus puis tous)
export const DEFI = ['drapeau', 'capitale', 'carte', 'continent', 'drapeauInverse', 'voisin', 'capitaleInverse', 'plusPeuple', 'carte', 'drapeau'];

export function piocherType(mode, ecrire, region) {
  let liste = MODES[mode].filter(([t]) => !(region !== 'monde' && t === 'continent'));
  if (ecrire && liste.some(([t]) => !TYPES[t].qcm)) liste = liste.filter(([t]) => !TYPES[t].qcm || mode === 'geo');
  const total = liste.reduce((s, [, p]) => s + p, 0);
  let x = alea() * total;
  for (const [t, p] of liste) { x -= p; if (x < 0) return t; }
  return liste[0][0];
}
export function poolDe(region, niveau) {
  return PAYS.filter((p) => (region === 'monde' || p.cont === region || (region === 'Amériques' && p.cont.startsWith('Amérique')))
    && (niveau === 'tous' || p.connu));
}
// une question d'un type donné, sur un pays pas encore vu dans la partie (si possible)
export function fabriquerQuestion(type, liste, deja) {
  const T = TYPES[type];
  let candidats = liste.filter((p) => T.ok(p) && !deja.has(p.c));
  if (!candidats.length) candidats = liste.filter((p) => T.ok(p));
  if (!candidats.length) return null;
  const c = pioche(candidats);
  const q = T.faire(c);
  q.type = type;
  q.qcm = !!T.qcm;
  q.cible = q.cible || c;
  deja.add(c.c);
  return q;
}

// ---------- pour le jeu en ligne : une question « à plat » (codes des pays) qu'on peut ranger dans le salon ----------
export function versEtat(q) {
  const v = q.visuel ? (q.visuel.drapeau ? { d: q.visuel.drapeau.c, petit: !!q.visuel.petit } : { c: q.visuel.carte.c }) : null;
  return {
    type: q.type, t: q.texte, qcm: !!q.qcm, sol: q.solution, cible: q.cible.c,
    ...(v ? { vis: v } : {}),
    choix: q.choix.map((c) => ({ t: c.texte, ok: !!c.ok, ...(c.drapeau ? { d: c.pays.c } : {}) })),
    ...(q.reponses ? { rep: q.reponses } : {}),
  };
}
export function depuisEtat(e) {
  const vis = e.vis ? (e.vis.d ? { drapeau: PAR_CODE[e.vis.d], petit: !!e.vis.petit } : { carte: PAR_CODE[e.vis.c] }) : null;
  return {
    type: e.type, texte: e.t, qcm: !!e.qcm, solution: e.sol, cible: PAR_CODE[e.cible], visuel: vis,
    choix: (e.choix || []).map((c) => ({ texte: c.t, ok: !!c.ok, drapeau: !!c.d, pays: c.d ? PAR_CODE[c.d] : PAR_CODE[e.cible] })),
    reponses: e.rep || null,
  };
}
// n questions pour une partie entre amis (o : { mode, region, niveau, reponse })
export function tirerQuestions(o, n) {
  choisirHasard(Math.random);
  const pool = poolDe(o.region, o.niveau);
  const deja = new Set();
  const res = [];
  for (let k = 0; k < n; k++) {
    let q = null;
    for (let essai = 0; !q && essai < 10; essai++) q = fabriquerQuestion(piocherType(o.mode, o.reponse === 'ecrire', o.region), pool, deja);
    if (!q) break;
    if (deja.size >= pool.length) deja.clear();
    res.push(versEtat(q));
  }
  return res;
}
