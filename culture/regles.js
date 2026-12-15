// ==========================================================================
// Culture G : règles (sans affichage), utilisables aussi dans Node pour les tests
// Tout le monde a la même question en même temps et peut faire autant de tentatives qu'il veut
// jusqu'à la fin du chrono. Une tentative est reconnue toute seule si elle ressemble à la bonne réponse
// (prénom seul, fautes de frappe, accents, nom anglais ou japonais s'il est dans le fichier…).
// Trouvé : 500 points + jusqu'à 500 points de rapidité. À la fin, un bilan : l'hôte peut accorder
// (ou retirer) une réponse d'après les tentatives de chacun, puis valide.
// L'état partagé (salon) :
//   questions: [{ t: texte, r: bonne réponse, img, cat, amb: [mots trop courants pour suffire seuls] }]
//   q : n° de la question en cours ; duree : secondes ; voirEssais : tentatives des autres visibles
//   status : 'jeu' → 'correction' (le bilan) → 'fin' ; phase : 'question' puis 'reponse' (la réponse est montrée
//   à tout le monde quelques secondes, à la fin du chrono ou quand tout le monde a trouvé)
//   players[i]: { name, score, bonnes, reps: { q0: { essais: [...], ok, auto, ms } }, victoires, defaites }
// ==========================================================================
import { noterDefaites } from '../commun/dernier.js';

const EST_IMAGE = /\.(webp|jpe?g|png|gif|avif)$/i;
export const MAX_ESSAIS = 30;
export const PAUSE_REPONSE = 3500; // ms pendant lesquels la réponse reste affichée

// ---------- le fichier des questions ----------
// [Catégorie]  puis  question | bonne réponse | image (facultatif)
// (plusieurs réponses acceptées : « Son Goku / Goku »)
// « | ? » à la place de l'image : une question qui attend son image (elle ne sort pas en jeu tant qu'il n'y en a pas)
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
    const q = { t: morceaux[0], r: morceaux[1], img: morceaux.length > 2 && EST_IMAGE.test(fin) ? fin : '' };
    if (morceaux.length > 2 && fin === '?') q.attente = true;
    cat.questions.push(q);
  });
  return cats.filter((c) => c.questions.length);
}
// l'inverse (pour l'outil d'ajout de questions)
export function ecrireQuestions(cats, entete = '') {
  const lignes = [entete.trim(), ''];
  cats.forEach((c) => {
    lignes.push(`[${c.nom}]`);
    c.questions.forEach((q) => lignes.push([q.t, q.r, ...(q.img ? [q.img] : q.attente ? ['?'] : [])].join(' | ')));
    lignes.push('');
  });
  return lignes.join('\n').replace(/^\n+/, '');
}

// ---------- reconnaître une bonne réponse ----------
const PETITS = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'un', 'une', 'the', 'of', 'a', 'an', 'and', 'et', 'en', 'au', 'aux', 's']);
const ROMAINS = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
const chiffre = (m) => /^\d+$/.test(m);
// « L'Attaque des Titans IV » → ['attaque', 'des', 'titans', '4'] (l'article du début est retiré)
export function mots(t) {
  const m = String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, ' ').replace(/(\d) (?=\d{3}\b)/g, '$1').trim().split(' ').filter(Boolean)
    .map((x) => ROMAINS[x] || x.replace(/^(\d+)(e|eme|er|ere|th|st|nd|rd)$/, '$1'));
  while (m.length > 1 && PETITS.has(m[0])) m.shift();
  return m;
}
// nombre de fautes entre deux mots (deux lettres inversées comptent pour une seule faute)
// les initiales : « Sword Art Online » → sao, « Call of Duty » → cod (ou cd), « Red Dead Redemption 2 » → rdr2,
// « Hunter x Hunter » → hxh (les nombres restent entiers)
// (aussi le début d'un titre s'il se termine par son numéro : « Assassin's Creed IV Black Flag » → ac4,
// « Metal Gear Solid V : The Phantom Pain » → mgs5 ou mgsv ; mais pas « ac » tout court)
function initiales(v) {
  const brut = String(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  if (brut.length < 2) return [];
  const debut = (l) => l.map((m) => (chiffre(m) || ROMAINS[m] ? m : m[0])).join('');
  const res = new Set();
  const sansArticle = (l) => { const c = [...l]; while (c.length > 1 && PETITS.has(c[0])) c.shift(); return c; };
  [brut, brut.map((m) => ROMAINS[m] || m)].forEach((l) => {
    const numero = (m) => chiffre(m) || ROMAINS[m];
    [l, sansArticle(l), l.filter((m) => !PETITS.has(m) || chiffre(m))].forEach((liste) => {
      res.add(debut(liste));
      // un début de titre qui finit par le numéro (et qui contient tous les numéros du titre)
      const nums = liste.filter(numero).length;
      liste.forEach((m, k) => {
        if (k >= 1 && k < liste.length - 1 && numero(m) && liste.slice(0, k + 1).filter(numero).length === nums) res.add(debut(liste.slice(0, k + 1)));
      });
    });
  });
  return [...res].filter((x) => x.length >= 2);
}
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let avant = null;
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    for (let j = 1; j <= b.length; j++) {
      cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (avant && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cour[j] = Math.min(cour[j], avant[j - 2] + 1);
    }
    avant = prec;
    prec = cour;
  }
  return prec[b.length];
}
// fautes tolérées selon la longueur
const tolerance = (n) => (n <= 3 ? 0 : n <= 5 ? 1 : n <= 9 ? 2 : 3);
const procheMot = (a, b) => a === b || (!chiffre(a) && !chiffre(b) && Math.min(a.length, b.length) >= 3 && distance(a, b, tolerance(b.length)) <= tolerance(b.length));
// les questions sur une personne ou un personnage : le prénom (ou le nom) seul suffit
const SUR_QUELQUUN = /\b(qui|personnage|acteur|actrice|chanteur|chanteuse|rappeur|joueur|footballeur|tennisman|basketteur|nageur|sprinteur|inventeur|savant|scientifique|mathematicienne|naturaliste|peintre|ecrivain|auteur|auteure|compositeur|realisateur|roi|reine|president|freres|empereur|pharaon|navigateur|general|humoriste|youtubeur|chef|illusionniste|catcheur|personne|heros|heroine|dieu|demon|princesse|star|duo|groupe|dj|francais|francaise|anglais|anglaise|americain|americaine|allemand|allemande|italien|italienne|espagnol|espagnole|belge|suisse|japonais|japonaise|russe|britannique|sorcier|sorciere|detective|cambrioleur|vrai nom|explorateur|exploratrice|astronaute|cosmonaute|aviateur|aviatrice|philosophe|physicien|physicienne|chimiste|biologiste|astronome|mathematicien|chercheur|chercheuse|medecin|musicien|musicienne|poete|sculpteur|architecte|pape|pilote|cycliste|boxeur|champion|championne|entraineur|ministre|dictateur|mannequin|fondateur|fondatrice|createur|creatrice|mangaka|dessinateur|pirate|chevalier|mousquetaire|capitaine|gardien|attaquant|milieu|defenseur|skieur|skieuse|athlete|perchiste|coureur|marathonien|raton laveur)\b/;
export const surQuelquun = (texte) => SUR_QUELQUUN.test(` ${mots(texte).join(' ')} `);

// « itachi » = « Itachi Uchiwa », « pekin » = « Pékin », « gta 5 » = « GTA V », « 90 » = « 90 minutes »…
// amb : les mots qui ne suffisent pas seuls (un nom de famille partagé, comme « Uchiwa » ou « Ackerman »)
export function ressemble(essai, bonne, { personne = false, amb = [] } = {}) {
  const g = mots(essai);
  if (!g.length) return false;
  const gc = g.join('');
  const gSignif = g.filter((m) => !PETITS.has(m) || chiffre(m));
  const ambigus = new Set(amb);
  // les variantes : « A / B », et ce qui est entre parenthèses
  const variantes = [];
  String(bonne).split(/\s+\/\s+/).forEach((v) => {
    variantes.push(v);
    const sans = v.replace(/\([^)]*\)/g, ' ').trim();
    if (sans && sans !== v) variantes.push(sans);
    (v.match(/\(([^)]*)\)/g) || []).forEach((p) => variantes.push(p.slice(1, -1)));
  });
  return variantes.some((v) => {
    const b = mots(v);
    if (!b.length) return false;
    const bc = b.join('');
    // tout pareil (aux fautes près, sauf pour un nombre)
    if (gc === bc) return true;
    // une abréviation (« sao », « cod », « gta5 », « rdr2 », « lol », « got »…)
    if (gc.length >= 2 && gc.length <= 8 && initiales(v).includes(gc)) return true;
    if (!/\d/.test(bc) && bc.length >= 4 && distance(gc, bc, tolerance(bc.length)) <= tolerance(bc.length)) return true;
    const signif = b.filter((m) => !PETITS.has(m) || chiffre(m));
    if (!signif.length) return false;
    const nombres = signif.filter(chiffre);
    const nombresEssai = gSignif.filter(chiffre);
    // une réponse qui commence par un nombre (« 90 minutes », « 22 mois ») : le nombre suffit
    if (chiffre(signif[0]) && nombresEssai.length && nombresEssai.every((n) => nombres.includes(n)) && nombresEssai.includes(signif[0])
      && gSignif.every((m) => chiffre(m) || signif.some((w) => procheMot(m, w)))) return true;
    // les nombres doivent être les mêmes (« GTA 5 » ≠ « GTA 6 »)
    if (nombres.some((n) => !nombresEssai.includes(n)) || nombresEssai.some((n) => !nombres.includes(n))) return false;
    // chaque mot de la tentative doit être dans la réponse (pas de liste de noms au hasard)
    if (!gSignif.every((m) => signif.some((w) => procheMot(m, w)))) return false;
    const trouves = signif.filter((w) => gSignif.some((m) => procheMot(m, w)));
    // une personne : un seul mot suffit (prénom ou nom), sauf un nom partagé par plusieurs personnages
    if (personne) return trouves.some((w) => w.length >= 3 && !ambigus.has(w)) || trouves.length >= 2;
    // un titre, un objet… : l'essentiel des mots
    return trouves.length / signif.length >= 0.6;
  });
}
// les mots qui apparaissent dans plusieurs réponses différentes (« Uchiwa », « Ackerman »…) : pas assez seuls
// (deux réponses qui ont une variante en commun, comme « Dark Vador / Anakin Skywalker » et « Anakin Skywalker »,
// désignent la même personne : leurs mots ne sont pas ambigus entre elles)
export function motsAmbigus(cats) {
  const entites = []; // [{ cles: Set, mots: Set }]
  cats.forEach((c) => c.questions.forEach((q) => {
    const variantes = q.r.split(/\s+\/\s+/).map((v) => mots(v.replace(/\([^)]*\)/g, ' '))).filter((m) => m.length);
    const cles = new Set(variantes.map((m) => m.join(' ')));
    const lesMots = new Set(variantes.flat().filter((m) => m.length >= 3 && !chiffre(m)));
    const memes = entites.filter((e) => [...cles].some((k) => e.cles.has(k)));
    const e = { cles, mots: lesMots };
    memes.forEach((x) => { x.cles.forEach((k) => e.cles.add(k)); x.mots.forEach((m) => e.mots.add(m)); entites.splice(entites.indexOf(x), 1); });
    entites.push(e);
  }));
  const compte = new Map();
  entites.forEach((e) => e.mots.forEach((m) => compte.set(m, (compte.get(m) || 0) + 1)));
  return new Set([...compte].filter(([, n]) => n >= 2).map(([m]) => m));
}

function melanger(l, alea = Math.random) {
  const r = [...l];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
// n questions des catégories choisies, bien mélangées entre les catégories
// dejaVues : { question (texte + réponse) : n° de la partie où elle est sortie } (ou un Set)
// Catégorie de chaque question : tirée au sort, d'autant plus souvent qu'elle est grande (racine carrée du nombre
// de questions : les grandes ne prennent pas toute la place), et moins souvent si elle est déjà sortie dans la partie.
// Question dans la catégorie : une jamais vue si possible, sinon une au hasard parmi la moitié vue il y a le plus
// longtemps (pas « la plus ancienne » : sinon les questions d'une même vieille partie reviendraient ensemble).
export const cleQuestion = (q) => q.t + q.r + (q.img ? `|${q.img}` : ''); // (l'image : plusieurs « De quel anime vient cette image ? » ont la même réponse)
export function tirerQuestions(cats, noms, n, dejaVues = {}, alea = Math.random) {
  const vue = dejaVues instanceof Set ? (k) => (dejaVues.has(k) ? 1 : 0) : (k) => dejaVues[k] || 0;
  const ambigus = motsAmbigus(cats);
  // les questions qui attendent encore leur image ne sortent pas
  const jouables = cats.map((c) => ({ ...c, questions: c.questions.filter((q) => !q.attente) })).filter((c) => c.questions.length);
  const choisies = jouables.filter((c) => !noms || !noms.length || noms.includes(c.nom));
  const piles = choisies.map((c) => ({ c, pile: [...c.questions], taille: c.questions.length, prises: 0 }));
  const prendre = (pile) => {
    const neuves = pile.filter((q) => !vue(cleQuestion(q)));
    let parmi = neuves;
    if (!parmi.length) {
      const anciennes = [...pile].sort((x, y) => vue(cleQuestion(x)) - vue(cleQuestion(y)));
      parmi = anciennes.slice(0, Math.max(1, Math.ceil(anciennes.length / 2)));
    }
    const q = parmi[Math.floor(alea() * parmi.length)];
    pile.splice(pile.indexOf(q), 1);
    return q;
  };
  const res = [];
  while (res.length < n && piles.some((p) => p.pile.length)) {
    const poids = piles.map((p) => (p.pile.length ? Math.sqrt(p.taille) / (1 + p.prises) ** 2 : 0));
    let r = alea() * poids.reduce((s, x) => s + x, 0);
    const choix = piles.find((p, i) => (r -= poids[i]) < 0) || piles.find((p) => p.pile.length);
    const q = prendre(choix.pile);
    choix.prises += 1;
    const amb = [...new Set(q.r.split(/\s+\/\s+/).flatMap((v) => mots(v)))].filter((m) => ambigus.has(m));
    res.push({ t: q.t, r: q.r, img: q.img || '', cat: choix.c.nom, ...(amb.length ? { amb } : {}) });
  }
  return melanger(res, alea);
}
export const reconnue = (question, essai) => ressemble(essai, question.r, { personne: surQuelquun(question.t), amb: question.amb || [] });

// ---------- la partie ----------
export function normaliser(s) {
  s.players = s.players || [];
  s.players.forEach((p) => {
    p.score = p.score || 0;
    p.bonnes = p.bonnes || 0;
    p.reps = p.reps || {};
    p.victoires = p.victoires || 0;
    Object.values(p.reps).forEach((r) => { r.essais = r.essais ? Object.values(r.essais) : []; });
  });
  s.questions = s.questions || [];
  return s;
}
export const joueurs = (s) => s.players.filter((p) => p.joined !== false);
export const reponseDe = (p, q) => ((p && p.reps) || {})[`q${q}`] || null;
export const points = (ms, duree) => 500 + Math.round(500 * Math.max(0, 1 - ms / (duree * 1000)));
// 500 + rapidité si trouvé tout seul ; 500 si l'hôte l'accorde au bilan
export const pointsReponse = (s, r) => (!r || !r.ok ? 0 : r.auto ? points(r.ms, s.duree) : 500);
export const pointsDe = (s, p) => s.questions.reduce((t, _, q) => t + pointsReponse(s, reponseDe(p, q)), 0);
export const bonnesDe = (s, p) => s.questions.filter((_, q) => { const r = reponseDe(p, q); return r && r.ok; }).length;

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

// une tentative (ms : le temps écoulé depuis le début de la question, chez le joueur)
export function tenter(s, i, q, txt, ms) {
  normaliser(s);
  if (s.status !== 'jeu' || s.q !== q || s.phase === 'reponse') return false;
  const p = s.players[i];
  const texte = String(txt || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!p || !texte) return false;
  const r = p.reps[`q${q}`] || (p.reps[`q${q}`] = { essais: [], ok: false });
  if (r.ok || r.essais.length >= MAX_ESSAIS) return false;
  r.essais.push(texte);
  if (reconnue(s.questions[q], texte)) {
    r.ok = true;
    r.auto = true;
    r.ms = Math.round(Math.max(0, Math.min(Number(ms) || 0, s.duree * 1000)));
    p.score = pointsDe(s, p);
    p.bonnes = bonnesDe(s, p);
  }
  return s;
}
// tout le monde a trouvé ? (on passe alors à la suite sans attendre la fin du chrono)
export const tousTrouve = (s, q = s.q) => joueurs(s).every((x) => { const y = reponseDe(x, q); return y && y.ok; });
// fin du chrono (ou tout le monde a trouvé) : on montre la réponse à tout le monde
export function avancer(s, q = s.q, maintenant = Date.now()) {
  normaliser(s);
  if (s.status !== 'jeu' || s.q !== q || s.phase === 'reponse') return false;
  s.phase = 'reponse';
  s.debut = maintenant;
  return s;
}
// puis la question suivante, ou le bilan
export function suivante(s, q = s.q, maintenant = Date.now()) {
  normaliser(s);
  if (s.status !== 'jeu' || s.q !== q || s.phase !== 'reponse') return false;
  s.phase = 'question';
  if (q + 1 >= s.questions.length) { s.status = 'correction'; return s; }
  s.q = q + 1;
  s.debut = maintenant;
  return s;
}
// au bilan, l'hôte accorde (ou retire) une réponse
export function basculer(s, i, q) {
  normaliser(s);
  if (s.status !== 'correction') return false;
  const p = s.players[i];
  if (!p) return false;
  const r = p.reps[`q${q}`] || (p.reps[`q${q}`] = { essais: [], ok: false });
  r.ok = !r.ok;
  p.score = pointsDe(s, p);
  p.bonnes = bonnesDe(s, p);
  return s;
}
export function validerCorrection(s) {
  normaliser(s);
  if (s.status !== 'correction') return false;
  s.players.forEach((p) => { p.score = pointsDe(s, p); p.bonnes = bonnesDe(s, p); });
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
