// ==========================================================================
// Culture G : quiz de culture générale, seul ou entre amis en ligne (même question pour tous).
// Chacun écrit sa réponse ; à la fin, l'hôte corrige comme au petit bac.
// Les questions viennent de culture/questions.txt (voir regles.js pour le format).
// ==========================================================================
import { $, el, toast, initSalon, initRegles } from '../commun/salon.js';
import { badgeDefaites, surveillerDefaites } from '../commun/dernier.js';
import { boutonPseudo } from '../commun/pseudo.js';
import { decompte, enDecompte } from '../commun/decompte.js';
import * as R from './regles.js';

const CLE = 'jeux-vol:culture';
// espaces insécables avec les guillemets et devant ? ! : (pour ne pas les retrouver seuls en début de ligne)
const typo = (t) => String(t).replace(/« /g, '« ').replace(/ (»|\?|!|:)/g, ' $1');

let CATS = [];        // [{ nom, questions: [...] }]
let etat = null;
let maPlace = 0;
let enRevue = false;  // « Revoir les réponses » après la partie
let dernierEssai = ''; // ma dernière tentative (pour dire « non, essaie encore »)
let tousTrouveDepuis = 0;

// ---------- mémoire du téléphone : réglages + questions déjà vues ----------
const memoire = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { return {}; } };
const ecrireMemoire = (m) => { try { localStorage.setItem(CLE, JSON.stringify(m)); } catch (e) { /* plein */ } };
// (avant la v180, rejoindre une partie en ligne écrivait ici le salon { code, place, local } : on le retire)
(function nettoyerMemoire() {
  const m = memoire();
  if ('code' in m || 'place' in m) { delete m.code; delete m.place; delete m.local; ecrireMemoire(m); }
}());
// vues : { question : n° de la partie où elle est sortie }. Chaque téléphone note les questions de chaque partie
// jouée (pas seulement celui qui crée le salon) : le prochain hôte évite ce que le groupe a déjà eu.
function vuesDe(m) {
  if (Array.isArray(m.vues)) return Object.fromEntries(m.vues.map((k, i) => [k, i + 1])); // ancienne liste
  return m.vues || {};
}
function noterVues(questions) {
  const m = memoire();
  const vues = vuesDe(m);
  const tour = Math.max(0, ...Object.values(vues)) + 1;
  questions.forEach((q) => { vues[R.cleQuestion(q)] = tour; });
  // on garde les 3000 plus récentes
  const garder = Object.entries(vues).sort((a, b) => b[1] - a[1]).slice(0, 3000);
  m.vues = Object.fromEntries(garder);
  ecrireMemoire(m);
}
const partiesNotees = new Set();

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
  m.essais = $('opt-essais').checked;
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
  if (m.temps && [...$('opt-temps').options].some((o) => o.value === m.temps)) $('opt-temps').value = m.temps;
  if (m.essais === false) $('opt-essais').checked = false;
}
$('btn-toutes').addEventListener('click', () => {
  const boutons = [...document.querySelectorAll('#categories .cat-btn')];
  const tout = boutons.every((b) => b.getAttribute('aria-pressed') === 'true');
  boutons.forEach((b, k) => b.setAttribute('aria-pressed', String(!tout || k === 0)));
  sauverReglages();
});
['opt-nb', 'opt-temps', 'opt-essais'].forEach((id) => $(id).addEventListener('change', sauverReglages));

$('btn-creer').disabled = true;
fetch('questions.txt', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('questions'); return r.text(); }).then((t) => {
  // (les questions qui attendent leur image ne comptent pas)
  CATS = R.lireQuestions(t).map((c) => ({ ...c, questions: c.questions.filter((q) => !q.attente) })).filter((c) => c.questions.length);
  afficherCategories();
  $('btn-local').disabled = false;
  $('btn-creer').disabled = false;
}).catch(() => { $('categories').textContent = 'Impossible de charger les questions. Vérifie ta connexion puis recharge la page.'; });

function tirer(s) {
  return R.tirerQuestions(CATS, s.cats, s.nb, vuesDe(memoire()));
}

// ---------- le salon ----------
$('btn-local').before(boutonPseudo());
const salon = initSalon({
  jeu: 'culture',
  etatInitial: (nom, nb, { local }) => {
    const players = Array.from({ length: local ? 1 : nb }, (_, i) => ({ name: i === 0 ? nom : 'En attente', joined: i === 0, victoires: 0 }));
    return { players, cats: categoriesChoisies(), nb: parseInt($('opt-nb').value, 10) || 10, duree: parseInt($('opt-temps').value, 10) || 20,
      voirEssais: $('opt-essais').checked };
  },
  demarrer: (s) => { R.nouvellePartie(s, tirer(s)); },
  afficher: (s, place) => {
    if (s && s.players) surveillerDefaites(s.players); // 💩 : l'écran « LOOSER » pour le dernier
    const avant = etat;
    etat = R.normaliser(s);
    maPlace = place;
    if (!avant || avant.partie !== etat.partie) enRevue = false;
    // les questions de cette partie sont notées « vues » sur ce téléphone (une fois par partie)
    const cleP = `${etat.createdAt || ''}-${etat.partie}`;
    if ((etat.status === 'jeu' || etat.status === 'fin') && etat.questions && etat.questions.length && !partiesNotees.has(cleP)) {
      partiesNotees.add(cleP);
      noterVues(etat.questions);
    }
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
        s: Object.values(p.reps).reduce((t, r) => t + (r.ok && r.auto ? r.ms : s.duree * 1000), 0) / 1000,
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
  if (Date.now() < departLocal) { $('temps').style.width = '100%'; $('temps').classList.remove('presse'); return; } // compte à rebours
  const total = etat.duree * 1000;
  const ecoule = Date.now() - departLocal;
  const reste = Math.max(0, total - ecoule);
  const barre = $('temps');
  barre.style.width = `${(reste / total) * 100}%`;
  barre.classList.toggle('presse', reste < 5000);
  // fin du chrono : la question suivante (le premier téléphone qui arrive au bout s'en charge) ;
  // tout le monde a trouvé : on laisse voir le ✅ un instant, puis on passe à la suite
  const q = etat.q;
  if (etat.phase === 'reponse') {
    // la réponse reste affichée un moment, puis la question suivante
    barre.style.width = '0%';
    if (ecoule > (solo() ? 2500 : R.PAUSE_REPONSE) && uneFois('suite')) agir((s) => R.suivante(s, q));
    return;
  }
  if (R.tousTrouve(etat)) {
    if (!tousTrouveDepuis) tousTrouveDepuis = Date.now();
    if (Date.now() - tousTrouveDepuis > 1600 && uneFois('tous')) agir((s) => R.avancer(s, q));
  } else tousTrouveDepuis = 0;
  if (ecoule > total + 400 && uneFois('fin')) agir((s) => R.avancer(s, q));
}, 100);

// ---------- affichage ----------
function rendre() {
  if (!etat) return;
  const cle = `${etat.partie}-${etat.q}-${etat.status}-${etat.phase}`;
  const nouvelle = cle !== cleMinuteur;
  if (nouvelle) {
    cleMinuteur = cle;
    departLocal = Date.now();
    // une nouvelle partie (ou « Rejouer ») : 3, 2, 1… et le chrono ne part qu'après
    if (etat.status === 'jeu' && etat.q === 0 && etat.phase === 'question') departLocal = decompte(`${etat.createdAt || ''}-${etat.partie}`);
  }
  const fin = etat.status === 'fin';
  $('fin').hidden = !fin || enRevue;
  // le champ reste affiché pendant toute la partie (s'il disparaissait, le clavier du téléphone se fermerait)
  $('ecrire').hidden = etat.status !== 'jeu' || (fin && enRevue);
  $('correction').hidden = true;
  $('revue').hidden = true;
  $('joueurs').hidden = true;
  $('reponse-revelee').hidden = true;
  $('mes-essais').innerHTML = '';
  if (fin) rendreFin();
  if (fin && enRevue) { rendreRevue(); return; }
  if (etat.status === 'correction') { rendreCorrection(); return; }
  if (etat.status !== 'jeu') return;
  const q = etat.q;
  const question = etat.questions[q];
  if (!question) return;
  const moi = etat.players[maPlace];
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
  const r = R.reponseDe(moi, q);
  const trouve = !!(r && r.ok);
  const revele = etat.phase === 'reponse';
  $('mon-score').textContent = `⭐ ${R.pointsDe(etat, moi).toLocaleString('fr-FR')}`;
  // la fin du chrono : la réponse pour tout le monde
  $('reponse-revelee').hidden = !revele;
  if (revele) {
    const variantes = question.r.split(/\s+\/\s+/);
    $('reponse-revelee').innerHTML = '';
    $('reponse-revelee').append(el('span', 'etiquette-rev', 'La réponse'), el('strong', '', typo(variantes[0])));
    if (variantes.length > 1) $('reponse-revelee').appendChild(el('small', '', `aussi : ${variantes.slice(1).join(' · ')}`));
    // le champ reste là (et le clavier ouvert), mais on ne peut plus rien envoyer
    $('reponse').readOnly = true;
    $('reponse').value = '';
    $('reponse').placeholder = 'Question suivante…';
    $('ecrire').querySelector('button').disabled = true;
    $('info').className = `info-cg ${trouve ? 'ok' : 'ko'}`;
    $('info').textContent = trouve ? `✅ Trouvé · +${R.pointsReponse(etat, r).toLocaleString('fr-FR')} points` : '❌ Pas trouvé cette fois';
    const ul = $('mes-essais');
    ul.innerHTML = '';
    (r ? r.essais : []).forEach((e, k) => ul.appendChild(el('li', trouve && k === r.essais.length - 1 ? 'bon' : 'rate', e)));
    rendreJoueurs(q);
    return;
  }
  // le champ de réponse : on garde ce qui est en train d'être écrit
  $('ecrire').hidden = false;
  const champ = $('reponse');
  if (nouvelle) { champ.value = ''; dernierEssai = ''; }
  // trouvé : le champ ne sert plus pour cette question, mais il garde le curseur (et le clavier reste ouvert)
  champ.disabled = false;
  champ.readOnly = trouve;
  champ.placeholder = trouve ? 'Trouvé ! Attends la question suivante…' : 'Ta réponse…';
  $('ecrire').querySelector('button').disabled = trouve;
  // nouvelle question : le curseur va tout seul dans le champ
  if (nouvelle && document.activeElement !== champ) { champ.focus({ preventScroll: true }); requestAnimationFrame(() => champ.focus({ preventScroll: true })); }
  const info = $('info');
  info.className = 'info-cg';
  if (trouve) { info.textContent = `✅ Trouvé : « ${r.essais[r.essais.length - 1]} » · +${R.pointsReponse(etat, r).toLocaleString('fr-FR')} points`; info.classList.add('ok'); champ.value = ''; }
  else if (r && r.essais.length && dernierEssai) { info.textContent = `❌ « ${dernierEssai} » : non, essaie encore !`; info.classList.add('ko'); }
  else info.textContent = solo() ? 'Autant d\'essais que tu veux jusqu\'à la fin du chrono.' : '';
  // mes tentatives
  const ul = $('mes-essais');
  ul.innerHTML = '';
  (r ? r.essais : []).forEach((e, k) => ul.appendChild(el('li', trouve && k === r.essais.length - 1 ? 'bon' : 'rate', e)));
  rendreJoueurs(q);
}

// la liste des joueurs à côté de la question : qui a trouvé, et leurs tentatives
function rendreJoueurs(q) {
  const aside = $('joueurs');
  aside.hidden = solo();
  if (solo()) return;
  const ul = $('liste-joueurs');
  ul.innerHTML = '';
  const voir = etat.voirEssais !== false;
  etat.players.map((p, i) => [p, i]).filter(([p]) => p.joined !== false)
    .sort(([a], [b]) => R.pointsDe(etat, b) - R.pointsDe(etat, a)).forEach(([p, i]) => {
      const r = R.reponseDe(p, q);
      const trouve = !!(r && r.ok);
      const li = el('li', `${trouve ? 'trouve' : ''}${i === maPlace ? ' moi' : ''}`);
      const tete = el('div', 'tete-joueur');
      tete.append(el('span', 'statut', trouve ? '✅' : '⏳'), el('strong', '', p.name + (i === maPlace ? ' (toi)' : '')), el('span', 'pts', R.pointsDe(etat, p).toLocaleString('fr-FR')));
      li.appendChild(tete);
      const essais = r ? r.essais : [];
      if (voir || i === maPlace) {
        const liste = el('div', 'essais-joueur');
        essais.slice(-8).forEach((e, k, t) => {
          const bon = trouve && k === t.length - 1;
          // la bonne réponse des autres reste cachée jusqu'à la fin du chrono
          liste.appendChild(el('span', bon ? 'bon' : 'rate', bon && i !== maPlace && etat.phase !== 'reponse' ? 'trouvé !' : e));
        });
        if (essais.length > 8) liste.prepend(el('span', 'plus', `+${essais.length - 8}`));
        if (essais.length) li.appendChild(liste);
      } else if (essais.length) li.appendChild(el('div', 'essais-joueur', `${essais.length} tentative${essais.length > 1 ? 's' : ''}`));
      ul.appendChild(li);
    });
}

$('ecrire').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!etat || etat.status !== 'jeu' || etat.phase === 'reponse' || $('reponse').readOnly) return;
  if (enDecompte()) return;
  const txt = $('reponse').value.trim();
  if (!txt) { $('reponse').focus(); return; }
  const q = etat.q;
  const ms = Date.now() - departLocal;
  dernierEssai = txt;
  $('reponse').value = '';
  $('reponse').focus({ preventScroll: true });
  agir((s) => R.tenter(s, maPlace, q, txt, ms));
});
$('image-q').addEventListener('error', () => { $('image').classList.add('manque'); });

// ---------- la correction : l'hôte coche ou décoche chaque réponse ----------
function vider(titre) {
  $('joueurs').hidden = true;
  $('mes-essais').innerHTML = '';
  $('num').textContent = titre;
  $('cat').textContent = '';
  $('question').textContent = '';
  $('image').hidden = true;
  $('temps').style.width = '0%';
  $('mon-score').textContent = '';
  $('info').textContent = '';
}
function rendreCorrection() {
  vider('Bilan');
  const peut = hote();
  const z = $('correction');
  z.hidden = false;
  z.innerHTML = '';
  z.appendChild(el('p', 'info-cg', peut
    ? 'Voici les tentatives de chacun. Une réponse refusée mais juste ? Touche-la pour l\'accorder (+500 points). Puis valide en bas.'
    : 'Celui qui a créé le salon vérifie les réponses…'));
  // les totaux, d'après le bilan en cours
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
      const essais = r ? r.essais : [];
      const ok = !!(r && r.ok);
      const b = el('button', `rep-cg${ok ? ' ok' : ' ko'}`);
      b.type = 'button';
      const txt = essais.length ? essais.join(' · ') : '— rien tenté';
      b.append(el('span', 'qui', solo() ? '' : p.name), el('span', 'txt', txt),
        el('span', 'marque', ok ? `✅ ${R.pointsReponse(etat, r)}` : (peut ? '➕ accorder' : '❌')));
      b.disabled = !peut;
      b.title = ok ? 'Retirer cette réponse' : 'Accorder cette réponse (+500 points)';
      b.addEventListener('click', () => agir((s) => R.basculer(s, i, k)));
      bloc.appendChild(b);
    });
    z.appendChild(bloc);
  });
  if (peut) {
    const v = el('button', 'btn btn-principal suite-cg', 'Valider les scores ›');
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
    const essais = r ? r.essais : [];
    const li = el('li', bon ? 'ok' : 'ko');
    li.append(el('span', 'revue-q', `${bon ? '✅' : '❌'} ${q.t}`), el('span', 'revue-r', `→ ${q.r}${essais.length ? ` (toi : ${essais.join(' · ')})` : ''}`));
    liste.appendChild(li);
  });
  zone.appendChild(liste);
  const retour = el('button', 'btn btn-principal', 'Retour au résultat');
  retour.type = 'button';
  retour.addEventListener('click', () => { enRevue = false; rendre(); });
  zone.appendChild(retour);
}
