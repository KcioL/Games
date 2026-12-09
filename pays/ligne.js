// ==========================================================================
// Explorateur de pays, entre amis : règles (sans affichage), utilisables aussi dans Node pour les tests.
// Tout le monde a la même question en même temps, avec le même chrono.
//   - 4 choix : une seule réponse par question ;
//   - à écrire : autant d'essais qu'on veut jusqu'à la fin du chrono (fautes et accents pardonnés).
// Bonne réponse : 500 points + jusqu'à 500 points de rapidité. À la fin du chrono (ou quand tout le monde
// a répondu / trouvé), la réponse s'affiche pour tous quelques secondes, puis question suivante.
// L'état partagé (salon) :
//   questions: [questions « à plat », voir questions.js] ; q ; phase : 'question' | 'reponse' ; duree ; reponse : 'qcm' | 'ecrire'
//   status : 'jeu' → 'fin' ; players[i].reps : { q0: { c (n° du choix) ou essais: [...], ok, ms } }
// ==========================================================================
import { noterDefaites } from '../commun/dernier.js';

export const PAUSE_REPONSE = 3500;
export const MAX_ESSAIS = 20;

// la question se joue-t-elle avec les 4 choix ? (certaines questions n'existent qu'en choix : continent, voisin…)
export const avecChoix = (s, question) => s.reponse !== 'ecrire' || question.qcm || !question.rep;

export function normaliser(s) {
  s.players = s.players || [];
  s.players.forEach((p) => {
    p.score = p.score || 0;
    p.bonnes = p.bonnes || 0;
    p.reps = p.reps || {};
    p.victoires = p.victoires || 0;
    Object.values(p.reps).forEach((r) => { if (r.essais) r.essais = Object.values(r.essais); });
  });
  s.gagnants = s.gagnants ? Object.values(s.gagnants) : [];
  s.o = s.o || { mode: 'melange', region: 'monde', niveau: 'connus', reponse: 'qcm' };
  s.duree = s.duree || 15;
  s.questions = (s.questions || []).map((q) => ({ ...q, choix: q.choix ? Object.values(q.choix) : [], ...(q.rep ? { rep: Object.values(q.rep) } : {}) }));
  return s;
}
export const joueurs = (s) => s.players.filter((p) => p.joined !== false);
export const reponseDe = (p, q) => ((p && p.reps) || {})[`q${q}`] || null;
export const points = (ms, duree) => 500 + Math.round(500 * Math.max(0, 1 - ms / (duree * 1000)));
const recompter = (s, p) => {
  p.score = s.questions.reduce((t, _, q) => { const r = reponseDe(p, q); return t + (r && r.ok ? points(r.ms, s.duree) : 0); }, 0);
  p.bonnes = s.questions.filter((_, q) => { const r = reponseDe(p, q); return r && r.ok; }).length;
};

export function nouvellePartie(s, questions, maintenant = Date.now()) {
  normaliser(s);
  s.questions = questions;
  s.q = 0;
  s.phase = 'question';
  s.debut = maintenant;
  s.status = questions.length ? 'jeu' : 'fin';
  s.partie = (s.partie || 0) + 1;
  s.gagnants = [];
  s.players.forEach((p) => { p.score = 0; p.bonnes = 0; p.reps = {}; });
  return s;
}
const enCours = (s, q) => s.status === 'jeu' && s.q === q && s.phase === 'question';

// 4 choix : une seule réponse
export function choisir(s, i, q, k, ms) {
  normaliser(s);
  if (!enCours(s, q)) return false;
  const p = s.players[i];
  const question = s.questions[q];
  if (!p || reponseDe(p, q) || !question.choix[k]) return false;
  p.reps[`q${q}`] = { c: k, ok: !!question.choix[k].ok, ms: Math.round(Math.max(0, Math.min(Number(ms) || 0, s.duree * 1000))) };
  recompter(s, p);
  return s;
}
// à écrire : autant d'essais qu'on veut ; ok : l'essai est bon (vérifié par le téléphone du joueur, avec les noms des pays)
export function tenter(s, i, q, txt, ok, ms) {
  normaliser(s);
  if (!enCours(s, q)) return false;
  const p = s.players[i];
  const texte = String(txt || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!p || !texte) return false;
  const r = p.reps[`q${q}`] || (p.reps[`q${q}`] = { essais: [], ok: false });
  if (r.ok || (r.essais || []).length >= MAX_ESSAIS) return false;
  r.essais = [...(r.essais || []), texte];
  if (ok) { r.ok = true; r.ms = Math.round(Math.max(0, Math.min(Number(ms) || 0, s.duree * 1000))); recompter(s, p); }
  return s;
}
// tout le monde a répondu (4 choix) ou trouvé (à écrire) ?
export function tousFini(s, q = s.q) {
  const question = s.questions[q];
  if (!question) return false;
  const choix = avecChoix(s, question);
  return joueurs(s).every((p) => { const r = reponseDe(p, q); return r && (choix ? r.c !== undefined : r.ok); });
}
// fin du chrono : on montre la réponse à tout le monde
export function avancer(s, q = s.q, maintenant = Date.now()) {
  normaliser(s);
  if (!enCours(s, q)) return false;
  s.phase = 'reponse';
  s.debut = maintenant;
  return s;
}
// puis la question suivante, ou la fin
export function suivante(s, q = s.q, maintenant = Date.now()) {
  normaliser(s);
  if (s.status !== 'jeu' || s.q !== q || s.phase !== 'reponse') return false;
  if (q + 1 >= s.questions.length) return terminer(s);
  s.q = q + 1;
  s.phase = 'question';
  s.debut = maintenant;
  return s;
}
export function classement(s) {
  return s.players.map((p, i) => i).filter((i) => s.players[i].joined !== false)
    .sort((a, b) => s.players[b].score - s.players[a].score || s.players[b].bonnes - s.players[a].bonnes);
}
export function terminer(s) {
  s.players.forEach((p) => recompter(s, p));
  s.status = 'fin';
  s.phase = 'fin';
  const cl = classement(s);
  const meilleur = cl.length ? s.players[cl[0]].score : 0;
  s.gagnants = cl.filter((i) => s.players[i].score === meilleur);
  if (cl.length > 1) {
    s.gagnants.forEach((i) => { s.players[i].victoires = (s.players[i].victoires || 0) + 1; });
    noterDefaites(s.players, s.players.map((p) => (p.joined === false ? null : p.score))); // 💩 pour le dernier
  }
  return s;
}
