// ==========================================================================
// Culture G : règles (sans affichage), utilisables aussi dans Node pour les tests
// Tout le monde a la même question en même temps et écrit sa réponse. On enchaîne les questions,
// puis l'hôte corrige tout à la fin (status 'correction'), avec la bonne réponse sous chaque réponse.
// Les réponses qui ressemblent à la bonne sont cochées d'avance (accents et petites fautes pardonnés).
// Bonne réponse : 500 points + jusqu'à 500 points de rapidité.
// L'état partagé (salon) :
//   questions: [{ t: texte, r: bonne réponse, img, cat }] ; q : n° de la question en cours ; duree : secondes
//   status : 'jeu' → 'correction' → 'fin'
//   players[i]: { name, score, bonnes, reps: { q0: { txt, ms, ok } }, victoires, defaites }
// ==========================================================================
import { noterDefaites } from '../commun/dernier.js';

const EST_IMAGE = /\.(webp|jpe?g|png|gif|avif)$/i;

// ---------- le fichier des questions ----------
// [Catégorie]  puis  question | bonne réponse | image (facultatif)
// (plusieurs réponses acceptées : « Son Goku / Goku »)
export function lireQuestions(texte) {
  const cats = [];
  let cat = null;
  String(texte).split(/\r?\n/).forEach((brut) => {
    const ligne = brut.trim();
    if (!ligne || ligne.startsWith('#')) return;
    const titre = ligne.match(/^\[(.+)\]$/);
    if (titre) { cat = { nom: titre[1].trim(), questions: [] }; cats.push(cat); return; }
    const morceaux = ligne.split('|').map((x) => x.trim());
    if (!cat || morceaux.length < 2 || !morceaux[0] || !morceaux[1]) return;
    const fin = morceaux[morceaux.length - 1];
    cat.questions.push({ t: morceaux[0], r: morceaux[1], img: morceaux.length > 2 && EST_IMAGE.test(fin) ? fin : '' });
  });
  return cats.filter((c) => c.questions.length);
}
// l'inverse (pour l'outil d'ajout de questions)
export function ecrireQuestions(cats, entete = '') {
  const lignes = [entete.trim(), ''];
  cats.forEach((c) => {
    lignes.push(`[${c.nom}]`);
    c.questions.forEach((q) => lignes.push([q.t, q.r, ...(q.img ? [q.img] : [])].join(' | ')));
    lignes.push('');
  });
  return lignes.join('\n').replace(/^\n+/, '');
}

function melanger(l, alea = Math.random) {
  const r = [...l];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
// n questions des catégories choisies, mélangées et réparties entre les catégories
export function tirerQuestions(cats, noms, n, dejaVues = new Set(), alea = Math.random) {
  const choisies = cats.filter((c) => !noms || !noms.length || noms.includes(c.nom));
  const piles = melanger(choisies, alea).map((c) => {
    const neuves = c.questions.filter((q) => !dejaVues.has(q.t));
    return { c, pile: melanger(neuves.length >= Math.min(3, c.questions.length) ? neuves : c.questions, alea) };
  });
  const res = [];
  while (res.length < n && piles.some((p) => p.pile.length)) {
    piles.forEach(({ c, pile }) => {
      if (res.length >= n || !pile.length) return;
      const q = pile.shift();
      res.push({ t: q.t, r: q.r, img: q.img || '', cat: c.nom });
    });
  }
  return melanger(res, alea);
}

// ---------- la réponse écrite ressemble-t-elle à la bonne ? ----------
const sansAccents = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae');
export function normaliserTexte(t) {
  return sansAccents(t).replace(/[’'`.,;:!?()"«»\-_/]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(le|la|les|l|un|une|des|du|de la|de|d|the|a|an) /, '').replace(/ /g, '');
}
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    for (let j = 1; j <= b.length; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cour;
  }
  return prec[b.length];
}
// « pekin » = « Pékin », « goku » = « Son Goku », « edison » = « Thomas Edison »…
export function ressemble(txt, bonne) {
  const t = normaliserTexte(txt);
  if (!t) return false;
  const variantes = String(bonne).split(/\s+\/\s+|\(|\)/).map(normaliserTexte).filter((x) => x.length >= 1);
  return variantes.some((b) => {
    if (t === b) return true;
    const tol = b.length <= 4 ? 0 : b.length <= 8 ? 1 : 2;
    if (distance(t, b, tol) <= tol) return true;
    // un mot de plus ou de moins : le nom de famille seul, « princesse Peach »…
    return t.length >= 4 && b.length >= 4 && (b.endsWith(t) || b.startsWith(t) || t.includes(b)) && t.length >= b.length * 0.4;
  });
}

// ---------- la partie ----------
export function normaliser(s) {
  s.players = s.players || [];
  s.players.forEach((p) => {
    p.score = p.score || 0;
    p.bonnes = p.bonnes || 0;
    p.reps = p.reps || {};
    p.victoires = p.victoires || 0;
  });
  s.questions = s.questions || [];
  return s;
}
export const joueurs = (s) => s.players.filter((p) => p.joined !== false);
export const reponseDe = (p, q) => ((p && p.reps) || {})[`q${q}`] || null;
export const points = (ms, duree) => 500 + Math.round(500 * Math.max(0, 1 - ms / (duree * 1000)));

export function nouvellePartie(s, questions, maintenant = Date.now()) {
  normaliser(s);
  s.questions = questions;
  s.q = 0;
  s.debut = maintenant;
  s.status = questions.length ? 'jeu' : 'fin';
  s.partie = (s.partie || 0) + 1;
  s.gagnants = [];
  s.players.forEach((p) => { p.score = 0; p.bonnes = 0; p.reps = {}; });
  return s;
}

// un joueur envoie sa réponse (ms : le temps qu'il a mis)
export function repondre(s, i, q, txt, ms) {
  normaliser(s);
  if (s.status !== 'jeu' || s.q !== q) return false;
  const p = s.players[i];
  if (!p || reponseDe(p, q)) return false;
  const texte = String(txt || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  p.reps[`q${q}`] = { txt: texte, ms: Math.round(Math.max(0, Math.min(Number(ms) || 0, s.duree * 1000))), ok: ressemble(texte, s.questions[q].r) };
  if (joueurs(s).every((x) => reponseDe(x, q))) avancer(s);
  return s;
}
// tout le monde a répondu (ou le temps est écoulé) : la question suivante, ou la correction
export function avancer(s, q = s.q, maintenant = Date.now()) {
  normaliser(s);
  if (s.status !== 'jeu' || s.q !== q) return false;
  // ceux qui n'ont rien envoyé (partis, ou trop lents) : pas de réponse
  joueurs(s).forEach((p) => { if (!reponseDe(p, q)) p.reps[`q${q}`] = { txt: '', ms: s.duree * 1000, ok: false }; });
  if (q + 1 >= s.questions.length) { s.status = 'correction'; return s; }
  s.q = q + 1;
  s.debut = maintenant;
  return s;
}
// l'hôte coche ou décoche une réponse
export function basculer(s, i, q) {
  normaliser(s);
  if (s.status !== 'correction') return false;
  const r = reponseDe(s.players[i], q);
  if (!r) return false;
  r.ok = !r.ok;
  return s;
}
// les points d'un joueur d'après la correction en cours
export const pointsDe = (s, p) => s.questions.reduce((t, _, q) => { const r = reponseDe(p, q); return t + (r && r.ok ? points(r.ms, s.duree) : 0); }, 0);
export function validerCorrection(s) {
  normaliser(s);
  if (s.status !== 'correction') return false;
  s.players.forEach((p) => {
    p.score = pointsDe(s, p);
    p.bonnes = s.questions.filter((_, q) => { const r = reponseDe(p, q); return r && r.ok; }).length;
  });
  s.status = 'fin';
  const cl = classement(s);
  const meilleur = cl.length ? s.players[cl[0]].score : 0;
  s.gagnants = cl.filter((i) => s.players[i].score === meilleur);
  if (cl.length > 1) {
    s.gagnants.forEach((i) => { s.players[i].victoires = (s.players[i].victoires || 0) + 1; });
    noterDefaites(s.players, s.players.map((p) => (p.joined === false ? null : p.score))); // 💩 pour le dernier
  }
  return s;
}
export function classement(s) {
  return s.players.map((p, i) => i).filter((i) => s.players[i].joined !== false)
    .sort((a, b) => s.players[b].score - s.players[a].score || s.players[b].bonnes - s.players[a].bonnes);
}
