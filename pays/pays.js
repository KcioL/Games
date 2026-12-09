// ==========================================================================
// Explorateur de pays : quiz de drapeaux, capitales, carte et géographie + fiches des pays.
// Données : pays/donnees.json (world-countries de mledoze + populations REST Countries),
// carte : pays/carte.json (formes simplifiées, projection Robinson) ; drapeaux : flagcdn.com.
// ==========================================================================
import { $, el, toast, initRegles, compterPartie } from '../commun/salon.js';
import { numeroDuJour } from '../commun/mots/semantique.js';
import { pseudo, assurerPseudo, boutonPseudo } from '../commun/pseudo.js';

initRegles();

const CLE = 'jeux-vol:pays';
const CONTINENTS = ['Afrique', 'Amérique du Nord', 'Amérique du Sud', 'Asie', 'Europe', 'Océanie'];
const NOMS_MODES = { drapeaux: 'Drapeaux', capitales: 'Capitales', carte: 'Carte', geo: 'Géographie', melange: 'Tout mélangé', jour: 'Défi du jour' };
// capitales trop discutées pour en faire une question
const SANS_QUESTION_CAPITALE = new Set(['ISR', 'PSE']);
const WIKI = { GEO: 'Géorgie (pays)', GRD: 'Grenade (pays)', DMA: 'Dominique (pays)', MUS: 'Maurice (pays)', LUX: 'Luxembourg (pays)',
  DJI: 'Djibouti (pays)', COG: 'République du Congo', COD: 'République démocratique du Congo', PSE: 'Palestine (État)', IRL: 'Irlande (pays)',
  FSM: 'États fédérés de Micronésie', SGP: 'Singapour', VAT: 'Vatican', MCO: 'Monaco' };

let PAYS = [];          // les 195 pays
let PAR_CODE = {};      // 'FRA' -> pays
let CARTE = null;       // { vb, p: {code: chemin}, b: {code: [x, y, l, h]}, c: {code: [x, y]} }
let chargementCarte = null;

// ---------- petits outils ----------
const memoire = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { return {}; } };
const ecrireMemoire = (m) => { try { localStorage.setItem(CLE, JSON.stringify(m)); } catch (e) { /* plein */ } };
function hasard(graine) { // mulberry32 : le même défi pour tout le monde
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
const pioche = (liste) => liste[Math.floor(alea() * liste.length)];
function melanger(liste) {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}
const drapeau = (p, largeur = 320) => `https://flagcdn.com/w${largeur}/${p.a2}.png`;
function imageDrapeau(p, classe = '', largeur = 320) {
  const i = el('img', classe);
  i.src = drapeau(p, largeur);
  i.srcset = `${drapeau(p, largeur * 2)} 2x`;
  i.alt = '';
  i.loading = 'lazy';
  i.decoding = 'async';
  return i;
}
const nombre = (n) => Math.round(n).toLocaleString('fr-FR');
function population(n) {
  if (!n) return 'inconnue';
  if (n >= 1e9) return `${(n / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} milliard${n >= 2e9 ? 's' : ''}`;
  if (n >= 1e6) return `${(n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: n >= 1e7 ? 0 : 1 })} millions`;
  return nombre(n);
}
// pour comparer une réponse écrite : sans accents, sans majuscules, sans tirets ni article au début
function normaliser(t) {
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
function bonneReponse(texte, reponses) {
  const t = normaliser(texte);
  if (!t) return false;
  return reponses.some((r) => {
    const n = normaliser(r);
    const tolerance = n.length <= 4 ? 0 : n.length <= 8 ? 1 : 2;
    return t === n || distance(t, n, tolerance) <= tolerance;
  });
}

// ---------- chargement ----------
async function chargerPays() {
  const r = await fetch('donnees.json');
  PAYS = await r.json();
  PAR_CODE = Object.fromEntries(PAYS.map((p) => [p.c, p]));
}
function chargerCarte() {
  if (!chargementCarte) chargementCarte = fetch('carte.json').then((r) => r.json()).then((c) => { CARTE = c; return c; });
  return chargementCarte;
}

// ---------- la carte ----------
let cheminsSvg = '';
// une carte du monde cadrée sur un pays, colorié en doré (avec un rond s'il est minuscule)
function dessinerCarte(boite, code) {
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
let pool = [];
const parContinent = (cont, sauf) => PAYS.filter((p) => p.cont === cont && !sauf.includes(p.c));
// 3 mauvais pays, de préférence du même continent (plus dur), sinon n'importe où
function intrus(cible, n = 3, filtre = () => true) {
  const sauf = [cible.c];
  let l = melanger(parContinent(cible.cont, sauf).filter(filtre));
  if (l.length < n) l = l.concat(melanger(PAYS.filter((p) => !sauf.includes(p.c) && !l.includes(p) && filtre(p))));
  return l.slice(0, n);
}
const choixPays = (bon, autres) => melanger([{ texte: bon.n, ok: true, pays: bon }, ...autres.map((p) => ({ texte: p.n, ok: false, pays: p }))]);

const TYPES = {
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
const MODES = {
  drapeaux: [['drapeau', 3], ['drapeauInverse', 1]],
  capitales: [['capitale', 3], ['capitaleInverse', 2]],
  carte: [['carte', 1]],
  geo: [['continent', 2], ['voisin', 3], ['plusGrand', 2], ['plusPeuple', 2], ['monnaie', 2], ['enclave', 1]],
  melange: [['drapeau', 3], ['capitale', 2], ['capitaleInverse', 1], ['carte', 3], ['continent', 1], ['voisin', 2], ['plusGrand', 1], ['plusPeuple', 1], ['monnaie', 1], ['enclave', 1]],
};
// le défi du jour : 10 questions, de plus en plus dures (pays connus puis tous)
const DEFI = ['drapeau', 'capitale', 'carte', 'continent', 'drapeauInverse', 'voisin', 'capitaleInverse', 'plusPeuple', 'carte', 'drapeau'];

function piocherType(mode, ecrire, region) {
  let liste = MODES[mode].filter(([t]) => !(region !== 'monde' && t === 'continent'));
  if (ecrire && liste.some(([t]) => !TYPES[t].qcm)) liste = liste.filter(([t]) => !TYPES[t].qcm || mode === 'geo');
  const total = liste.reduce((s, [, p]) => s + p, 0);
  let x = alea() * total;
  for (const [t, p] of liste) { x -= p; if (x < 0) return t; }
  return liste[0][0];
}
function poolDe(region, niveau) {
  return PAYS.filter((p) => (region === 'monde' || p.cont === region || (region === 'Amériques' && p.cont.startsWith('Amérique')))
    && (niveau === 'tous' || p.connu));
}
// une question d'un type donné, sur un pays pas encore vu dans la partie (si possible)
function fabriquerQuestion(type, liste, deja) {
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

// ---------- la partie ----------
let partie = null;
const options = () => ({ mode: document.querySelector('#modes [aria-checked="true"]').dataset.mode, region: $('opt-region').value,
  niveau: $('opt-niveau').value, reponse: $('opt-reponse').value, longueur: $('opt-longueur').value });
const cleRecord = (o) => `${o.mode}|${o.region}|${o.niveau}|${o.reponse}|${o.longueur}`;

function montrer(ecran) {
  ['menu', 'quiz', 'fin', 'explorer'].forEach((e) => { $(`ecran-${e}`).hidden = e !== ecran; });
  window.scrollTo({ top: 0 });
}

async function lancer(o) {
  if (!pseudo()) { const n = await assurerPseudo(); if (!n) return; }
  const jour = o.mode === 'jour';
  alea = jour ? hasard(numeroDuJour() * 7919 + 17) : Math.random;
  const longueur = jour ? DEFI.length : o.longueur === 'serie' ? Infinity : Number(o.longueur);
  partie = { o, jour, num: jour ? numeroDuJour() : 0, longueur, i: 0, score: 0, serie: 0, meilleureSerie: 0, erreurs: [], deja: new Set(),
    debut: Date.now(), questions: [], fini: false };
  if (jour) { // les 10 questions sont tirées d'avance (identiques pour tous)
    const connus = poolDe('monde', 'connus');
    const tous = poolDe('monde', 'tous');
    partie.questions = DEFI.map((t, k) => fabriquerQuestion(t, k < 5 ? connus : tous, partie.deja));
    const m = memoire();
    const enCours = m.defi && m.defi.num === partie.num ? m.defi : null;
    if (enCours) Object.assign(partie, { i: enCours.i, score: enCours.score, erreurs: enCours.erreurs.map((c) => PAR_CODE[c]).filter(Boolean), debut: Date.now() - (enCours.s || 0) * 1000 });
  } else {
    pool = poolDe(o.region, o.niveau);
  }
  if (partie.questions.some((q) => q && q.type === 'carte') || o.mode === 'carte' || o.mode === 'melange') await chargerCarte().catch(() => {});
  compterPartie('pays', 'telephone', 0, '1', [pseudo()]);
  montrer('quiz');
  questionSuivante();
}

function questionSuivante() {
  const p = partie;
  if (p.i >= p.longueur || (p.o.longueur === 'serie' && !p.jour && p.erreurs.length)) { terminer(); return; }
  let q;
  if (p.jour) q = p.questions[p.i];
  else {
    for (let essai = 0; !q && essai < 10; essai++) q = fabriquerQuestion(piocherType(p.o.mode, p.o.reponse === 'ecrire', p.o.region), pool, p.deja);
    if (p.deja.size >= pool.length) p.deja.clear(); // tous vus : on recommence
  }
  if (!q) { terminer(); return; }
  if (q.type === 'carte' && !CARTE) { chargerCarte().then(() => afficherQuestion()).catch(() => {}); }
  p.q = q;
  p.repondu = false;
  afficherQuestion();
}

function afficherQuestion() {
  const p = partie;
  const q = p.q;
  const ecrire = !p.jour && p.o.reponse === 'ecrire' && !q.qcm && q.reponses;
  $('progression').textContent = p.longueur === Infinity ? `Question ${p.i + 1}` : `${p.i + 1} / ${p.longueur}`;
  $('score').textContent = `✅ ${p.score}${p.serie >= 3 ? ` · 🔥 ${p.serie}` : ''}`;
  $('avance').style.width = p.longueur === Infinity ? '100%' : `${(p.i / p.longueur) * 100}%`;
  $('question').textContent = q.texte;
  const v = $('visuel');
  v.innerHTML = '';
  v.className = 'visuel-ps';
  if (q.visuel && q.visuel.drapeau) {
    v.classList.add(q.visuel.petit ? 'avec-petit-drapeau' : 'avec-drapeau');
    const img = imageDrapeau(q.visuel.drapeau, 'drapeau-question', q.visuel.petit ? 160 : 320);
    img.loading = 'eager';
    img.alt = q.visuel.petit ? '' : 'Drapeau à deviner';
    v.appendChild(img);
  } else if (q.visuel && q.visuel.carte) {
    v.classList.add('avec-carte');
    dessinerCarte(v, q.visuel.carte.c);
  }
  const ch = $('choix');
  ch.innerHTML = '';
  ch.className = `choix-ps${q.choix.some((c) => c.drapeau) ? ' drapeaux' : ''}`;
  ch.hidden = !!ecrire;
  if (!ecrire) {
    q.choix.forEach((c) => {
      const b = el('button', 'choix-btn');
      b.type = 'button';
      if (c.drapeau) { b.appendChild(imageDrapeau(c.pays, '', 160)); b.setAttribute('aria-label', `Drapeau ${q.choix.indexOf(c) + 1}`); } else b.textContent = c.texte;
      b.addEventListener('click', () => repondre(c.ok, b));
      c.bouton = b;
      ch.appendChild(b);
    });
  }
  $('ecrire').hidden = !ecrire;
  $('reponse').value = '';
  $('reponse').disabled = false;
  if (ecrire) $('reponse').focus({ preventScroll: true });
  $('retour').textContent = '';
  $('retour').className = 'retour-ps';
  $('btn-passer').hidden = false;
  $('btn-suivant').hidden = true;
  $('btn-fiche').hidden = true;
  // un tap lancé sur l'ancienne question (« Suivant ») ne doit pas répondre à la nouvelle
  p.pretA = Date.now() + 600;
}

let minuteur = null;
function repondre(ok, bouton) {
  const p = partie;
  if (!p || p.repondu) return;
  if (bouton !== 'ecrit' && p.pretA && Date.now() < p.pretA) return;
  p.repondu = true;
  const q = p.q;
  clearTimeout(minuteur);
  q.choix.forEach((c) => { if (c.bouton) { c.bouton.disabled = true; if (c.ok) c.bouton.classList.add('bon'); } });
  if (bouton && !ok) bouton.classList.add('faux');
  $('reponse').disabled = true;
  if (ok) {
    p.score += 1;
    p.serie += 1;
    p.meilleureSerie = Math.max(p.meilleureSerie, p.serie);
    $('retour').textContent = pioche(['✅ Bravo !', '✅ Bien joué !', '✅ Exact !', '✅ Parfait !']) + (q.type === 'drapeau' || q.type === 'carte' ? ` C'est ${q.solution}.` : '');
    $('retour').classList.add('ok');
  } else {
    p.serie = 0;
    p.erreurs.push(q.cible);
    $('retour').textContent = `❌ La bonne réponse : ${q.solution}`;
    $('retour').classList.add('ko');
  }
  // on garde la vue sur la carte des réponses : un tap sur un mauvais choix montre ce pays
  $('score').textContent = `✅ ${p.score}${p.serie >= 3 ? ` · 🔥 ${p.serie}` : ''}`;
  p.i += 1;
  if (p.jour) sauverDefi();
  $('btn-passer').hidden = true;
  $('btn-fiche').hidden = false;
  $('btn-suivant').hidden = false;
  // bonne réponse : on passe tout seul à la suivante, le bouton est grisé (il se remplit en attendant)
  $('btn-suivant').disabled = ok;
  $('btn-suivant').classList.toggle('auto', ok);
  $('btn-suivant').textContent = (p.i >= p.longueur || (p.o.longueur === 'serie' && !p.jour && !ok)) ? 'Voir le résultat ›' : 'Suivant ›';
  if (ok) minuteur = setTimeout(suiteAuto, 1300);
  else $('btn-suivant').focus({ preventScroll: true });
}

// la suite automatique (après une bonne réponse) ; si la fiche est ouverte, on attend qu'elle se ferme
function suiteAuto() {
  const p = partie;
  if (!p || !p.repondu || p.fini || $('ecran-quiz').hidden) return;
  if ($('fiche').open) { $('btn-suivant').disabled = false; $('btn-suivant').classList.remove('auto'); return; }
  questionSuivante();
}

function sauverDefi() {
  const p = partie;
  const m = memoire();
  m.defi = { num: p.num, i: p.i, score: p.score, erreurs: p.erreurs.map((x) => x.c), s: Math.round((Date.now() - p.debut) / 1000), fini: p.i >= p.longueur };
  if (m.defi.fini) { m.jours = m.jours || {}; m.jours[p.num] = { score: p.score, sur: p.longueur }; }
  ecrireMemoire(m);
}

function terminer() {
  const p = partie;
  if (!p || p.fini) return;
  p.fini = true;
  clearTimeout(minuteur);
  // arrêtée en route : on compte sur les questions jouées
  const sur = p.longueur === Infinity ? null : Math.min(p.longueur, p.i) || p.longueur;
  const secondes = Math.round((Date.now() - p.debut) / 1000);
  // record
  let record = false;
  if (!p.jour) {
    const m = memoire();
    m.records = m.records || {};
    const cle = cleRecord(p.o);
    if (p.score > (m.records[cle] || 0)) { m.records[cle] = p.score; record = p.score > 0; }
    ecrireMemoire(m);
  }
  noterResultat(p.erreurs.length === 0 && sur ? 'trouve' : p.i > 0 ? 'trouve' : 'abandon');
  const part = sur ? p.score / sur : null;
  $('fin-emoji').textContent = part === null ? (p.score >= 20 ? '🏆' : p.score >= 10 ? '🎉' : '🌍') : part === 1 ? '🏆' : part >= 0.8 ? '🎉' : part >= 0.5 ? '👍' : '🧭';
  $('fin-titre').textContent = sur ? `${p.score} / ${sur}` : `${p.score} bonne${p.score > 1 ? 's' : ''} réponse${p.score > 1 ? 's' : ''} d'affilée`;
  const duree = secondes >= 60 ? `${Math.floor(secondes / 60)} min ${String(secondes % 60).padStart(2, '0')}` : `${secondes} s`;
  $('fin-texte').textContent = `${NOMS_MODES[p.jour ? 'jour' : p.o.mode]}${sur && sur < p.longueur ? ' (arrêté en route)' : ''} · en ${duree}${record ? ' · 🎖️ Nouveau record !' : ''}${p.jour ? ' · Nouveau défi demain !' : ''}`;
  const ul = $('erreurs');
  ul.innerHTML = '';
  const vus = new Set();
  p.erreurs.forEach((c) => {
    if (!c || vus.has(c.c)) return;
    vus.add(c.c);
    const li = el('li');
    const b = el('button', 'erreur-btn');
    b.type = 'button';
    b.append(imageDrapeau(c, '', 80), el('span', 'erreur-nom', c.n), el('span', 'erreur-cap', c.cap));
    b.addEventListener('click', () => ouvrirFiche(c));
    li.appendChild(b);
    ul.appendChild(li);
  });
  $('titre-erreurs').hidden = !vus.size;
  $('btn-rejouer').hidden = p.jour;
  montrer('fin');
  afficherMenu();
}

// ---------- Résultat pour le tableau de bord (voir suivi.js) ----------
// e : bonnes réponses ; i : erreurs ; m : le type de quiz ; k : numéro du défi du jour
function noterResultat(g) {
  const p = partie;
  if (!p || p.envoye) return;
  p.envoye = true;
  try {
    if (window.suivi && window.suivi.resultat) window.suivi.resultat('pays', {
      n: pseudo(), e: p.score, i: p.erreurs.length, s: (Date.now() - p.debut) / 1000, g,
      m: p.jour ? 'jour' : p.o.mode, k: p.jour ? p.num : undefined,
    });
  } catch (e) { /* jamais bloquant */ }
}

// ---------- le menu ----------
function afficherMenu() {
  const m = memoire();
  const num = numeroDuJour();
  const fait = m.jours && m.jours[num];
  const enCours = m.defi && m.defi.num === num && !m.defi.fini && m.defi.i > 0 ? m.defi : null;
  $('defi-etat').textContent = fait ? `Fait : ${fait.score} / ${fait.sur} · nouveau défi demain` : enCours ? `En cours : question ${enCours.i + 1} / ${DEFI.length}` : '10 questions, les mêmes pour tout le monde';
  $('btn-defi').classList.toggle('fait', !!fait);
  const o = options();
  const r = m.records && m.records[cleRecord(o)];
  $('record').textContent = r ? `🎖️ Ton record ici : ${r}${o.longueur === 'serie' ? ' d\'affilée' : ` / ${o.longueur}`}` : '';
  $('opt-reponse').disabled = o.mode === 'geo';
}

// ---------- l'explorateur ----------
let filtreContinent = 'tous';
function afficherExplorateur() {
  const t = normaliser($('cherche').value);
  const tri = $('tri').value;
  let l = PAYS.filter((p) => (filtreContinent === 'tous' || p.cont === filtreContinent)
    && (!t || [p.n, ...p.alt, p.cap, ...p.capAlt].some((x) => normaliser(x).includes(t))));
  if (tri === 'pop') l = [...l].sort((a, b) => b.pop - a.pop);
  else if (tri === 'sup') l = [...l].sort((a, b) => b.sup - a.sup);
  $('nb-pays').textContent = `${l.length} pays`;
  const g = $('grille');
  g.innerHTML = '';
  l.forEach((p) => {
    const li = el('li');
    const b = el('button', 'carte-pays');
    b.type = 'button';
    const info = tri === 'pop' ? `👥 ${population(p.pop)}` : tri === 'sup' ? `📐 ${nombre(p.sup)} km²` : `🏛️ ${p.cap}`;
    b.append(imageDrapeau(p, '', 160), el('strong', '', p.n), el('small', '', info));
    b.addEventListener('click', () => ouvrirFiche(p));
    li.appendChild(b);
    g.appendChild(li);
  });
  if (!l.length) g.appendChild(el('li', 'vide-ps', 'Aucun pays ne correspond.'));
}
function preparerFiltres() {
  const f = $('filtres');
  ['tous', ...CONTINENTS].forEach((k) => {
    const b = el('button', 'filtre', k === 'tous' ? 'Tous' : k);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(k === filtreContinent));
    b.addEventListener('click', () => {
      filtreContinent = k;
      f.querySelectorAll('.filtre').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      afficherExplorateur();
    });
    f.appendChild(b);
  });
}

// ---------- la fiche d'un pays ----------
function ouvrirFiche(p) {
  const d = $('fiche');
  const img = $('fiche-drapeau');
  img.src = drapeau(p, 320);
  img.srcset = `${drapeau(p, 640)} 2x`;
  img.alt = `Drapeau : ${p.n}`;
  $('fiche-nom').textContent = p.n;
  $('fiche-sous').textContent = `${p.cont} · ${p.sous}`;
  const infos = $('fiche-infos');
  infos.innerHTML = '';
  const ligne = (t, v) => { infos.append(el('dt', '', t), el('dd', '', v)); };
  ligne('Capitale', p.cap + (p.capNote ? ` (${p.capNote})` : ''));
  ligne('Population', `≈ ${population(p.pop)} d'habitants`);
  ligne('Superficie', `${nombre(p.sup)} km²`);
  if (p.pop && p.sup) ligne('Densité', `${nombre(p.pop / p.sup)} hab./km²`);
  ligne(p.lang.length > 1 ? 'Langues' : 'Langue', p.lang.join(', ') || '—');
  ligne(p.mon.length > 1 ? 'Monnaies' : 'Monnaie', p.mon.join(', ') || '—');
  ligne('Accès à la mer', p.enclave ? 'Non (pays enclavé)' : 'Oui');
  const v = $('fiche-voisins');
  v.innerHTML = '';
  if (p.vois.length) {
    v.appendChild(el('h3', '', `Voisins (${p.vois.length})`));
    const l = el('div', 'voisins');
    p.vois.map((c) => PAR_CODE[c]).filter(Boolean).sort((a, b) => a.n.localeCompare(b.n, 'fr')).forEach((x) => {
      const b = el('button', 'voisin');
      b.type = 'button';
      b.append(imageDrapeau(x, '', 40), document.createTextNode(x.n));
      b.addEventListener('click', () => ouvrirFiche(x));
      l.appendChild(b);
    });
    v.appendChild(l);
  } else v.appendChild(el('p', 'sans-voisin', p.enclave ? '' : 'Aucune frontière terrestre : un pays entouré par la mer.'));
  $('fiche-wiki').href = `https://fr.wikipedia.org/wiki/${encodeURIComponent((WIKI[p.c] || p.n).replace(/ /g, '_'))}`;
  const boite = $('fiche-carte');
  if (CARTE) dessinerCarte(boite, p.c);
  else { boite.textContent = 'Chargement de la carte…'; chargerCarte().then(() => { if (d.open) dessinerCarte(boite, p.c); }).catch(() => { boite.textContent = ''; }); }
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
$('fiche-fermer').addEventListener('click', () => $('fiche').close());
$('fiche').addEventListener('click', (e) => { if (e.target === $('fiche')) $('fiche').close(); });

// ---------- les boutons ----------
document.querySelectorAll('#modes button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#modes button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  const m = memoire();
  m.options = options();
  ecrireMemoire(m);
  afficherMenu();
}));
['opt-region', 'opt-niveau', 'opt-reponse', 'opt-longueur'].forEach((id) => $(id).addEventListener('change', () => {
  const m = memoire();
  m.options = options();
  ecrireMemoire(m);
  afficherMenu();
}));
$('btn-jouer').addEventListener('click', () => lancer(options()));
$('btn-defi').addEventListener('click', () => {
  const m = memoire();
  const fait = m.jours && m.jours[numeroDuJour()];
  if (fait) { toast(`Défi du jour déjà fait : ${fait.score} / ${fait.sur}. Reviens demain !`); return; }
  lancer({ mode: 'jour', region: 'monde', niveau: 'tous', reponse: 'qcm', longueur: '10' });
});
$('btn-passer').addEventListener('click', () => repondre(false, null));
$('btn-suivant').addEventListener('click', () => questionSuivante());
$('btn-fiche').addEventListener('click', () => { if (partie && partie.q) ouvrirFiche(partie.q.cible); });
$('btn-quitter').addEventListener('click', () => {
  if (!partie) return;
  if (partie.jour) { // le défi est gardé : on pourra le reprendre
    clearTimeout(minuteur);
    montrer('menu');
    afficherMenu();
    return;
  }
  if (partie.i === 0) { partie = null; montrer('menu'); return; }
  terminer();
});
$('ecrire').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = partie && partie.q;
  if (!q || partie.repondu) return;
  const t = $('reponse').value.trim();
  if (!t) return;
  const ok = bonneReponse(t, q.reponses);
  repondre(ok, 'ecrit');
  if (ok && normaliser(t) !== normaliser(q.solution)) $('retour').textContent += ` (« ${q.solution} »)`;
});
$('btn-menu').addEventListener('click', () => { montrer('menu'); afficherMenu(); });
$('btn-rejouer').addEventListener('click', () => lancer(partie ? partie.o : options()));
$('btn-explorer').addEventListener('click', () => { montrer('explorer'); afficherExplorateur(); chargerCarte().catch(() => {}); });
$('btn-retour-explorer').addEventListener('click', () => { montrer('menu'); afficherMenu(); });
$('cherche').addEventListener('input', afficherExplorateur);
$('tri').addEventListener('change', afficherExplorateur);
document.addEventListener('keydown', (e) => { // Entrée : question suivante
  if (e.key === 'Enter' && partie && partie.repondu && !$('btn-suivant').disabled && !$('ecran-quiz').hidden && !$('fiche').open) { e.preventDefault(); questionSuivante(); }
});

// ---------- démarrage ----------
$('btn-explorer').after(boutonPseudo());
(async () => {
  const m = memoire();
  if (m.options) {
    const o = m.options;
    if (o.region) $('opt-region').value = o.region;
    if (o.niveau) $('opt-niveau').value = o.niveau;
    if (o.reponse) $('opt-reponse').value = o.reponse;
    if (o.longueur) $('opt-longueur').value = o.longueur;
    if (o.mode) document.querySelectorAll('#modes button').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.mode === o.mode)));
  }
  preparerFiltres();
  try { await chargerPays(); } catch (e) { toast('Impossible de charger la liste des pays.', true); return; }
  afficherMenu();
})();
