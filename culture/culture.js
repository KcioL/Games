// ==========================================================================
// Culture G : quiz de culture générale, seul ou entre amis en ligne (même question pour tous).
// Chacun écrit sa réponse ; à la fin, l'hôte corrige comme au petit bac.
// Les questions viennent de culture/questions.txt (voir regles.js pour le format).
// ==========================================================================
import { $, el, toast, initSalon, initRegles } from '../commun/salon.js';
import { badgeDefaites, surveillerDefaites } from '../commun/dernier.js';
import { boutonPseudo } from '../commun/pseudo.js';
import * as R from './regles.js';

const CLE = 'jeux-vol:culture';
// espaces insécables avec les guillemets et devant ? ! : (pour ne pas les retrouver seuls en début de ligne)
const typo = (t) => String(t).replace(/« /g, '« ').replace(/ (»|\?|!|:)/g, ' $1');

let CATS = [];        // [{ nom, questions: [...] }]
let etat = null;
let maPlace = 0;
let enRevue = false;  // « Revoir les réponses » après la partie

// ---------- mémoire du téléphone : réglages + questions déjà vues ----------
const memoire = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { return {}; } };
const ecrireMemoire = (m) => { try { localStorage.setItem(CLE, JSON.stringify(m)); } catch (e) { /* plein */ } };
function noterVues(questions) {
  const m = memoire();
  m.vues = [...new Set([...(m.vues || []), ...questions.map((q) => q.t)])].slice(-400);
  ecrireMemoire(m);
}

// ---------- les catégories ----------
const categoriesChoisies = () => [...document.querySelectorAll('#categories .cat-btn[aria-pressed="true"]')].map((b) => b.dataset.nom);
function majTout() {
  const boutons = [...document.querySelectorAll('#categories .cat-btn')];
  $('btn-toutes').textContent = boutons.length && boutons.every((b) => b.getAttribute('aria-pressed') === 'true') ? 'tout décocher' : 'tout cocher';
}
function sauverReglages() {
  majTout();
  const m = memoire();
  m.cats = categoriesChoisies();
  m.nb = $('opt-nb').value;
  m.temps = $('opt-temps').value;
  ecrireMemoire(m);
}
function afficherCategories() {
  const m = memoire();
  const zone = $('categories');
  zone.innerHTML = '';
  CATS.forEach((c) => {
    const b = el('button', 'cat-btn');
    b.type = 'button';
    b.dataset.nom = c.nom;
    b.append(document.createTextNode(c.nom), el('small', '', String(c.questions.length)));
    b.setAttribute('aria-pressed', String(!m.cats || !m.cats.length || m.cats.includes(c.nom)));
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      if (!categoriesChoisies().length) { b.setAttribute('aria-pressed', 'true'); toast('Garde au moins une catégorie.'); }
      sauverReglages();
    });
    zone.appendChild(b);
  });
  majTout();
  if (m.nb) $('opt-nb').value = m.nb;
  if (m.temps) $('opt-temps').value = m.temps;
}
$('btn-toutes').addEventListener('click', () => {
  const boutons = [...document.querySelectorAll('#categories .cat-btn')];
  const tout = boutons.every((b) => b.getAttribute('aria-pressed') === 'true');
  boutons.forEach((b, k) => b.setAttribute('aria-pressed', String(!tout || k === 0)));
  sauverReglages();
});
['opt-nb', 'opt-temps'].forEach((id) => $(id).addEventListener('change', sauverReglages));

$('btn-creer').disabled = true;
fetch('questions.txt', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('questions'); return r.text(); }).then((t) => {
  CATS = R.lireQuestions(t);
  afficherCategories();
  $('btn-local').disabled = false;
  $('btn-creer').disabled = false;
}).catch(() => { $('categories').textContent = 'Impossible de charger les questions. Vérifie ta connexion puis recharge la page.'; });

function tirer(s) {
  const qs = R.tirerQuestions(CATS, s.cats, s.nb, new Set(memoire().vues || []));
  noterVues(qs);
  return qs;
}

// ---------- le salon ----------
$('btn-local').before(boutonPseudo());
const salon = initSalon({
  jeu: 'culture',
  etatInitial: (nom, nb, { local }) => {
    const players = Array.from({ length: local ? 1 : nb }, (_, i) => ({ name: i === 0 ? nom : 'En attente', joined: i === 0, victoires: 0 }));
    return { players, cats: categoriesChoisies(), nb: parseInt($('opt-nb').value, 10) || 10, duree: parseInt($('opt-temps').value, 10) || 15 };
  },
  demarrer: (s) => { R.nouvellePartie(s, tirer(s)); },
  afficher: (s, place) => {
    if (s && s.players) surveillerDefaites(s.players); // 💩 : l'écran « LOOSER » pour le dernier
    const avant = etat;
    etat = R.normaliser(s);
    maPlace = place;
    if (!avant || avant.partie !== etat.partie) enRevue = false;
    if (etat.status === 'fin' && avant && avant.status !== 'fin' && (salon.estLocal() || maPlace === 0)) envoyerResultats(etat);
    rendre();
  },
  quiDoitJouer: () => -1,
  secret: false,
  pseudoObligatoire: true, // le pseudo apparaît dans les résultats du tableau de bord
});
initRegles();
const agir = (fn) => salon.agir((s) => fn(R.normaliser(s)));
const solo = () => salon.estLocal() || R.joueurs(etat).length <= 1;
const hote = () => salon.estLocal() || maPlace === 0;

// ---------- résultats pour le tableau de bord (voir suivi.js) ----------
// e : bonnes réponses ; i : mauvaises ; s : temps de réponse total ; m : 'solo' ou 'ligne'
const resultatsEnvoyes = new Set();
function envoyerResultats(s) {
  const cle = `${s.createdAt || ''}-${s.partie}`;
  if (resultatsEnvoyes.has(cle) || !window.suivi || !window.suivi.resultat) return;
  resultatsEnvoyes.add(cle);
  s.players.forEach((p) => {
    if (!p || p.joined === false || !Object.keys(p.reps || {}).length) return;
    try {
      window.suivi.resultat('culture', {
        n: p.name, e: p.bonnes, i: s.questions.length - p.bonnes,
        s: Object.values(p.reps).reduce((t, r) => t + (r.ms || 0), 0) / 1000,
        g: 'trouve', m: salon.estLocal() ? 'solo' : 'ligne',
      });
    } catch (e) { /* jamais bloquant */ }
  });
}

// ---------- le minuteur (chaque téléphone compte depuis l'arrivée de la question chez lui) ----------
let cleMinuteur = '';
let departLocal = 0;
const faites = new Set(); // chaque action automatique n'est demandée qu'une fois par question
const uneFois = (nom) => { const k = `${cleMinuteur}:${nom}`; if (faites.has(k)) return false; faites.add(k); return true; };
setInterval(() => {
  if (!etat || etat.status !== 'jeu' || $('jeu').hidden) return;
  const total = etat.duree * 1000;
  const ecoule = Date.now() - departLocal;
  const reste = Math.max(0, total - ecoule);
  const barre = $('temps');
  barre.style.width = `${(reste / total) * 100}%`;
  barre.classList.toggle('presse', reste < 4000);
  const q = etat.q;
  const moi = etat.players[maPlace];
  // temps écoulé : on envoie ce qui est écrit ; et si quelqu'un ne répond jamais (parti), on passe quand même
  if (reste <= 0 && moi && !R.reponseDe(moi, q) && uneFois('temps')) { const txt = $('reponse').value; agir((s) => R.repondre(s, maPlace, q, txt, s.duree * 1000)); }
  if (ecoule > total + 3000 && uneFois('force')) agir((s) => R.avancer(s, q));
}, 100);

// ---------- affichage ----------
function rendre() {
  if (!etat) return;
  const cle = `${etat.partie}-${etat.q}-${etat.status}`;
  const nouvelle = cle !== cleMinuteur;
  if (nouvelle) { cleMinuteur = cle; departLocal = Date.now(); }
  const fin = etat.status === 'fin';
  $('fin').hidden = !fin || enRevue;
  $('ecrire').hidden = true;
  $('correction').hidden = true;
  $('revue').hidden = true;
  if (fin) rendreFin();
  if (fin && enRevue) { rendreRevue(); return; }
  if (etat.status === 'correction') { rendreCorrection(); return; }
  if (etat.status !== 'jeu') return;
  const q = etat.q;
  const question = etat.questions[q];
  if (!question) return;
  const moi = etat.players[maPlace];
  const ma = R.reponseDe(moi, q);
  $('num').textContent = `Question ${q + 1} / ${etat.questions.length}`;
  $('cat').textContent = question.cat;
  $('mon-score').textContent = '';
  $('question').textContent = typo(question.t);
  // l'image (et la suivante, chargée à l'avance)
  const boite = $('image');
  const img = $('image-q');
  boite.hidden = !question.img;
  if (question.img && img.dataset.src !== question.img) {
    img.dataset.src = question.img;
    boite.classList.remove('manque');
    img.src = `images/${question.img}`;
  }
  const prochaine = etat.questions[q + 1];
  if (prochaine && prochaine.img) { const p = new Image(); p.src = `images/${prochaine.img}`; }
  // le champ de réponse
  $('ecrire').hidden = false;
  const champ = $('reponse');
  if (nouvelle) { champ.value = ''; champ.focus({ preventScroll: true }); }
  champ.disabled = !!ma;
  $('ecrire').querySelector('button').disabled = !!ma;
  if (ma) champ.value = ma.txt;
  const ont = R.joueurs(etat).filter((p) => R.reponseDe(p, q)).length;
  const combien = solo() ? '' : `${ont} / ${R.joueurs(etat).length} ont répondu`;
  $('info').textContent = ma ? `Réponse envoyée ✓${combien ? ` · ${combien}` : ''}` : combien;
}

$('ecrire').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!etat || etat.status !== 'jeu') return;
  const txt = $('reponse').value.trim();
  if (!txt) { $('reponse').focus(); return; }
  const q = etat.q;
  const ms = Date.now() - departLocal;
  $('reponse').disabled = true;
  agir((s) => R.repondre(s, maPlace, q, txt, ms));
});
$('image-q').addEventListener('error', () => { $('image').classList.add('manque'); });

// ---------- la correction : l'hôte coche ou décoche chaque réponse ----------
function vider(titre) {
  $('num').textContent = titre;
  $('cat').textContent = '';
  $('question').textContent = '';
  $('image').hidden = true;
  $('temps').style.width = '0%';
  $('mon-score').textContent = '';
  $('info').textContent = '';
}
function rendreCorrection() {
  vider('Correction');
  const peut = hote();
  const z = $('correction');
  z.hidden = false;
  z.innerHTML = '';
  z.appendChild(el('p', 'info-cg', peut ? 'Touche une réponse pour la passer de ✅ à ❌ (ou l\'inverse), puis valide en bas.' : 'L\'hôte corrige les réponses…'));
  // les totaux, d'après la correction en cours
  if (solo()) z.appendChild(el('p', 'total-cg', `⭐ ${R.pointsDe(etat, etat.players[maPlace]).toLocaleString('fr-FR')} points`));
  else {
    const tot = el('ol', 'scores-cg');
    R.joueurs(etat).map((p) => [p, R.pointsDe(etat, p)]).sort((a, b) => b[1] - a[1]).forEach(([p, pts], rang) => {
      const li = el('li', etat.players.indexOf(p) === maPlace ? 'moi' : '');
      li.append(el('span', 'rang-cg', `${rang + 1}`), el('span', 'nom-cg', p.name), el('b', '', pts.toLocaleString('fr-FR')));
      tot.appendChild(li);
    });
    z.appendChild(tot);
  }
  etat.questions.forEach((q, k) => {
    const bloc = el('div', 'bloc-correction');
    const tete = el('div', 'tete-correction');
    if (q.img) { const i = el('img'); i.src = `images/${q.img}`; i.alt = ''; i.loading = 'lazy'; tete.appendChild(i); }
    const t = el('div');
    t.append(el('strong', '', `${k + 1}. ${typo(q.t)}`), el('span', 'bonne-cg', `✅ ${typo(q.r)}`));
    tete.appendChild(t);
    bloc.appendChild(tete);
    etat.players.forEach((p, i) => {
      if (p.joined === false) return;
      const r = R.reponseDe(p, k);
      const b = el('button', `rep-cg${r && r.ok ? ' ok' : ' ko'}`);
      b.type = 'button';
      b.append(el('span', 'qui', solo() ? '' : p.name), el('span', 'txt', r && r.txt ? r.txt : '— pas de réponse'), el('span', 'marque', r && r.ok ? '✅' : '❌'));
      b.disabled = !peut || !r;
      b.addEventListener('click', () => agir((s) => R.basculer(s, i, k)));
      bloc.appendChild(b);
    });
    z.appendChild(bloc);
  });
  if (peut) {
    const v = el('button', 'btn btn-principal suite-cg', 'Valider les résultats ›');
    v.type = 'button';
    v.addEventListener('click', () => agir((s) => R.validerCorrection(s)));
    z.appendChild(v);
  }
}

// ---------- la fin ----------
function rendreFin() {
  const cl = R.classement(etat);
  const moi = etat.players[maPlace];
  const n = etat.questions.length;
  const gagne = etat.gagnants && etat.gagnants.includes(maPlace);
  if (solo()) {
    const part = moi ? moi.bonnes / n : 0;
    $('fin-emoji').textContent = part === 1 ? '🏆' : part >= 0.8 ? '🎉' : part >= 0.5 ? '👍' : '📚';
    $('fin-titre').textContent = `${moi.bonnes} / ${n} bonnes réponses`;
    const m = memoire();
    const cle = `${etat.nb}-${etat.duree}`;
    const record = (m.records || {})[cle] || 0;
    $('fin-texte').textContent = `${moi.score.toLocaleString('fr-FR')} points${moi.score >= record && moi.score > 0 ? ' · 🎖️ record !' : ` · record : ${record.toLocaleString('fr-FR')}`}`;
    if (moi.score > record) { m.records = { ...(m.records || {}), [cle]: moi.score }; ecrireMemoire(m); }
  } else {
    $('fin-emoji').textContent = gagne ? '🏆' : (cl[cl.length - 1] === maPlace ? '💩' : '🎉');
    $('fin-titre').textContent = gagne ? 'Tu as gagné !' : `Victoire de ${etat.gagnants.map((i) => etat.players[i].name).join(' et ')}`;
    $('fin-texte').textContent = moi ? `${moi.bonnes} / ${n} bonnes réponses · ${moi.score.toLocaleString('fr-FR')} points` : '';
  }
  const ol = $('fin-classement');
  ol.innerHTML = '';
  ol.hidden = solo();
  cl.forEach((i, rang) => {
    const p = etat.players[i];
    const li = el('li', etat.gagnants.includes(i) ? 'gagnant' : '');
    const nom = el('span', 'nom-cg', p.name + (i === maPlace ? ' (toi)' : ''));
    if (p.victoires) nom.appendChild(el('span', 'badge-cg', ` 🏆 ${p.victoires}`));
    const d = badgeDefaites(p, 'badge-cg');
    if (d) nom.appendChild(d);
    li.append(el('span', 'rang-cg', ['🥇', '🥈', '🥉'][rang] || `${rang + 1}.`), nom, el('b', '', `${p.score.toLocaleString('fr-FR')}`));
    ol.appendChild(li);
  });
  $('btn-rejouer').hidden = !hote();
  $('btn-rejouer').textContent = solo() ? 'Rejouer' : 'Nouvelle partie (mêmes joueurs)';
}
$('btn-rejouer').addEventListener('click', () => {
  if (!hote()) return;
  // de nouvelles questions, avec les catégories cochées sur l'écran d'accueil
  const cats = categoriesChoisies();
  agir((s) => {
    if (s.status !== 'fin') return false;
    s.cats = cats.length ? cats : s.cats;
    return R.nouvellePartie(s, tirer(s));
  });
});
$('btn-revoir').addEventListener('click', () => { enRevue = true; rendre(); });

function rendreRevue() {
  vider('Les réponses');
  const zone = $('revue');
  zone.hidden = false;
  zone.innerHTML = '';
  const moi = etat.players[maPlace];
  const liste = el('ol', 'revue-liste');
  etat.questions.forEach((q, k) => {
    const r = R.reponseDe(moi, k);
    const bon = !!(r && r.ok);
    const li = el('li', bon ? 'ok' : 'ko');
    li.append(el('span', 'revue-q', `${bon ? '✅' : '❌'} ${q.t}`), el('span', 'revue-r', `→ ${q.r}${r && r.txt ? ` (toi : ${r.txt})` : ''}`));
    liste.appendChild(li);
  });
  zone.appendChild(liste);
  const retour = el('button', 'btn btn-principal', 'Retour au résultat');
  retour.type = 'button';
  retour.addEventListener('click', () => { enRevue = false; rendre(); });
  zone.appendChild(retour);
}
