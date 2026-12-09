// ==========================================================================
// Explorateur de pays, entre amis en ligne : les quiz de l'Explorateur (drapeaux, capitales, carte, géographie),
// tout le monde a la même question en même temps, avec un chrono et des points de rapidité.
// Les règles sont dans ligne.js, les questions dans questions.js (les mêmes que le jeu seul).
// ==========================================================================
import { $, el, toast, initSalon, initRegles } from '../commun/salon.js';
import { badgeDefaites, surveillerDefaites } from '../commun/dernier.js';
import { boutonPseudo } from '../commun/pseudo.js';
import { decompte, enDecompte } from '../commun/decompte.js';
import { imageDrapeau, bonneReponse, chargerPays, chargerCarte, dessinerCarte, tirerQuestions, depuisEtat } from './questions.js';
import * as R from './ligne.js';

const CLE = 'jeux-vol:pays-amis';
let etat = null;
let maPlace = 0;
let dernierEssai = '';
let tousFiniDepuis = 0;
const pret = { pays: false };

// ---------- les réglages (gardés sur le téléphone) ----------
const memoire = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { return {}; } };
const ecrireMemoire = (m) => { try { localStorage.setItem(CLE, JSON.stringify(m)); } catch (e) { /* plein */ } };
const modeChoisi = () => document.querySelector('#modes [aria-checked="true"]').dataset.mode;
const options = () => ({ mode: modeChoisi(), region: $('opt-region').value, niveau: $('opt-niveau').value, reponse: $('opt-reponse').value });
function sauverReglages() {
  ecrireMemoire({ ...options(), nb: $('opt-nb').value, temps: $('opt-temps').value, essais: $('opt-essais').checked });
}
function choisirMode(mode) {
  document.querySelectorAll('#modes [role="radio"]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
  // la carte n'a pas de version « à écrire » pour toutes les questions : on garde le choix, il vaut pour celles qui l'ont
}
(function reprendreReglages() {
  const m = memoire();
  if (m.mode && document.querySelector(`#modes [data-mode="${m.mode}"]`)) choisirMode(m.mode);
  [['opt-region', m.region], ['opt-niveau', m.niveau], ['opt-reponse', m.reponse], ['opt-nb', m.nb], ['opt-temps', m.temps]].forEach(([id, v]) => {
    if (v && [...$(id).options].some((o) => o.value === v)) $(id).value = v;
  });
  if (m.essais === false) $('opt-essais').checked = false;
}());
document.querySelectorAll('#modes [role="radio"]').forEach((b) => b.addEventListener('click', () => { choisirMode(b.dataset.mode); sauverReglages(); }));
['opt-region', 'opt-niveau', 'opt-reponse', 'opt-nb', 'opt-temps', 'opt-essais'].forEach((id) => $(id).addEventListener('change', sauverReglages));

// ---------- les données ----------
$('btn-creer').disabled = true;
$('btn-rejoindre').disabled = true; // (la partie peut démarrer sur le téléphone de celui qui rejoint)
chargerPays().then(() => {
  pret.pays = true;
  $('btn-local').disabled = false;
  $('btn-creer').disabled = false;
  $('btn-rejoindre').disabled = false;
  if (etat) rendre();
}).catch(() => toast('Impossible de charger les pays. Vérifie ta connexion puis recharge la page.'));
chargerCarte().then(() => { if (etat) rendre(true); }).catch(() => { /* la carte s'affichera au prochain essai */ });

// ---------- le salon ----------
$('btn-local').before(boutonPseudo());
const salon = initSalon({
  jeu: 'pays',
  etatInitial: (nom, nb, { local }) => {
    const players = Array.from({ length: local ? 1 : nb }, (_, i) => ({ name: i === 0 ? nom : 'En attente', joined: i === 0, victoires: 0 }));
    return { players, o: options(), reponse: $('opt-reponse').value, nb: parseInt($('opt-nb').value, 10) || 10,
      duree: parseInt($('opt-temps').value, 10) || 15, voirEssais: $('opt-essais').checked };
  },
  demarrer: (s) => { R.nouvellePartie(s, tirerQuestions(s.o, s.nb)); },
  afficher: (s, place) => {
    if (s && s.players) surveillerDefaites(s.players); // 💩 : l'écran « LOOSER » pour le dernier
    const avant = etat;
    etat = R.normaliser(s);
    maPlace = place;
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
const pts = (n) => n.toLocaleString('fr-FR');

// ---------- résultats pour le tableau de bord (voir suivi.js) ----------
const resultatsEnvoyes = new Set();
function envoyerResultats(s) {
  const cle = `${s.createdAt || ''}-${s.partie}`;
  if (resultatsEnvoyes.has(cle) || !window.suivi || !window.suivi.resultat) return;
  resultatsEnvoyes.add(cle);
  s.players.forEach((p) => {
    if (!p || p.joined === false || !Object.keys(p.reps || {}).length) return;
    try {
      window.suivi.resultat('pays', {
        n: p.name, e: p.bonnes, i: s.questions.length - p.bonnes,
        s: Object.values(p.reps).reduce((t, r) => t + (r.ok ? r.ms : s.duree * 1000), 0) / 1000,
        g: 'trouve', m: salon.estLocal() ? 'chrono' : 'amis', // (le mode : 2 à 10 lettres, sans tiret)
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
  const q = etat.q;
  if (etat.phase === 'reponse') {
    barre.style.width = '0%';
    if (ecoule > (solo() ? 2200 : R.PAUSE_REPONSE) && uneFois('suite')) agir((s) => R.suivante(s, q));
    return;
  }
  barre.style.width = `${(reste / total) * 100}%`;
  barre.classList.toggle('presse', reste < 4000);
  // tout le monde a répondu : on passe tout de suite à la réponse
  if (R.tousFini(etat)) {
    if (!tousFiniDepuis) tousFiniDepuis = Date.now();
    if (Date.now() - tousFiniDepuis > (solo() ? 500 : 1200) && uneFois('tous')) agir((s) => R.avancer(s, q));
  } else tousFiniDepuis = 0;
  if (ecoule > total + 400 && uneFois('fin')) agir((s) => R.avancer(s, q));
}, 100);

// ---------- affichage ----------
let visuelAffiche = '';
function rendreVisuel(question, force) {
  const v = $('visuel');
  const cle = `${etat.partie}-${etat.q}`;
  if (!force && visuelAffiche === cle) return;
  visuelAffiche = cle;
  v.innerHTML = '';
  v.className = 'visuel-ps';
  const vis = question.visuel;
  if (vis && vis.drapeau) {
    v.classList.add(vis.petit ? 'avec-petit-drapeau' : 'avec-drapeau');
    const img = imageDrapeau(vis.drapeau, 'drapeau-question', vis.petit ? 160 : 320);
    img.loading = 'eager';
    img.alt = vis.petit ? '' : 'Drapeau à deviner';
    v.appendChild(img);
  } else if (vis && vis.carte) {
    v.classList.add('avec-carte');
    dessinerCarte(v, vis.carte.c);
  }
  v.hidden = !vis;
}
// le drapeau de la question suivante, chargé à l'avance
function prechargerSuivante() {
  const e = etat.questions[etat.q + 1];
  if (!e || !pret.pays) return;
  const s = depuisEtat(e);
  if (s.visuel && s.visuel.drapeau) imageDrapeau(s.visuel.drapeau, '', s.visuel.petit ? 160 : 320);
  s.choix.forEach((c) => { if (c.drapeau && c.pays) imageDrapeau(c.pays, '', 160); });
}

function rendre(forceVisuel = false) {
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
  $('fin').hidden = !fin;
  if (fin) { rendreFin(); return; }
  if (etat.status !== 'jeu' || !pret.pays) return;
  const q = etat.q;
  const e = etat.questions[q];
  if (!e) return;
  const question = depuisEtat(e);
  const moi = etat.players[maPlace];
  const r = R.reponseDe(moi, q);
  const revele = etat.phase === 'reponse';
  const choix = R.avecChoix(etat, e);
  $('num').textContent = `Question ${q + 1} / ${etat.questions.length}`;
  $('mon-score').textContent = `⭐ ${pts(scoreVisible(moi))}`;
  $('question').textContent = question.texte;
  rendreVisuel(question, forceVisuel);
  if (nouvelle) prechargerSuivante();

  // la réponse, pour tout le monde à la fin du chrono
  const rev = $('reponse-revelee');
  rev.hidden = !revele;
  if (revele) {
    rev.innerHTML = '';
    rev.append(el('span', '', 'La réponse'), el('strong', '', question.solution));
  }

  // les 4 choix
  const zone = $('choix');
  zone.hidden = !choix;
  if (choix) {
    if (nouvelle || !zone.childElementCount || zone.dataset.q !== `${etat.partie}-${q}`) {
      zone.dataset.q = `${etat.partie}-${q}`;
      zone.innerHTML = '';
      zone.className = `choix-ps${question.choix.some((c) => c.drapeau) ? ' drapeaux' : ''}`;
      question.choix.forEach((c, k) => {
        const b = el('button', 'choix-btn');
        b.type = 'button';
        if (c.drapeau) { b.appendChild(imageDrapeau(c.pays, '', 160)); b.setAttribute('aria-label', `Drapeau ${k + 1}`); } else b.textContent = c.texte;
        b.addEventListener('click', () => choisir(k));
        zone.appendChild(b);
      });
      zone.dataset.pret = String(Date.now() + 500); // un tap lancé sur l'ancienne question ne répond pas à la nouvelle
    }
    const qui = quiAChoisi(q);
    [...zone.children].forEach((b, k) => {
      b.disabled = revele || !!r;
      b.classList.toggle('choisi', !!r && r.c === k);
      b.classList.toggle('bon', revele && question.choix[k].ok);
      b.classList.toggle('faux', revele && !!r && r.c === k && !question.choix[k].ok);
      // à la fin du chrono : qui a choisi quoi
      const ancien = b.querySelector('.qui-am');
      if (ancien) ancien.remove();
      if (revele && !solo() && qui[k] && qui[k].length) b.appendChild(el('span', 'qui-am', qui[k].join(', ')));
    });
  }

  // la réponse à écrire (le champ reste affiché : sinon le clavier du téléphone se fermerait)
  $('ecrire').hidden = choix;
  const champ = $('reponse');
  const trouve = !!(r && r.ok);
  if (!choix) {
    if (nouvelle && !revele) { champ.value = ''; dernierEssai = ''; }
    champ.disabled = false;
    champ.readOnly = trouve || revele;
    champ.placeholder = revele ? 'Question suivante…' : trouve ? 'Trouvé ! Attends la question suivante…' : 'Ta réponse…';
    if (revele || trouve) champ.value = '';
    $('ecrire').querySelector('button').disabled = trouve || revele;
    if (nouvelle && !revele && document.activeElement !== champ) { champ.focus({ preventScroll: true }); requestAnimationFrame(() => champ.focus({ preventScroll: true })); }
  }

  // le message sous la question
  const info = $('info');
  info.className = 'info-am';
  if (revele) {
    const ok = !!(r && r.ok);
    info.classList.add(ok ? 'ok' : 'ko');
    info.textContent = ok ? `✅ Bonne réponse · +${pts(R.points(r.ms, etat.duree))} points` : (r && (r.c !== undefined || (r.essais || []).length) ? '❌ Raté cette fois' : '⏰ Pas de réponse');
  } else if (choix) {
    info.textContent = r ? (solo() ? 'Réponse envoyée…' : 'Réponse envoyée ! On attend les autres…') : (solo() ? '' : 'Une seule réponse, réfléchis bien !');
  } else if (trouve) {
    info.classList.add('ok');
    info.textContent = `✅ Trouvé : « ${r.essais[r.essais.length - 1]} » · +${pts(R.points(r.ms, etat.duree))} points`;
  } else if (r && (r.essais || []).length && dernierEssai) {
    info.classList.add('ko');
    info.textContent = `❌ « ${dernierEssai} » : non, essaie encore !`;
  } else info.textContent = 'Autant d\'essais que tu veux jusqu\'à la fin du chrono.';

  // mes essais
  const ul = $('mes-essais');
  ul.innerHTML = '';
  if (!choix && r) (r.essais || []).forEach((t, k) => ul.appendChild(el('li', trouve && k === r.essais.length - 1 ? 'bon' : 'rate', t)));
  rendreJoueurs(q, choix, revele);
}

// pendant une question à 4 choix, les points de cette question restent cachés (sinon on saurait qui a bon)
function scoreVisible(p) {
  if (!p) return 0;
  const e = etat.questions[etat.q];
  if (etat.status !== 'jeu' || etat.phase !== 'question' || !e || !R.avecChoix(etat, e)) return p.score;
  const r = R.reponseDe(p, etat.q);
  return r && r.ok ? p.score - R.points(r.ms, etat.duree) : p.score;
}
function quiAChoisi(q) {
  const qui = {};
  etat.players.forEach((p) => {
    if (p.joined === false) return;
    const r = R.reponseDe(p, q);
    if (r && r.c !== undefined) (qui[r.c] = qui[r.c] || []).push(p.name);
  });
  return qui;
}

// la liste des joueurs à côté de la question
function rendreJoueurs(q, choix, revele) {
  const aside = $('joueurs');
  aside.hidden = solo();
  if (solo()) return;
  const ul = $('liste-joueurs');
  ul.innerHTML = '';
  const voir = etat.voirEssais !== false;
  etat.players.map((p, i) => [p, i]).filter(([p]) => p.joined !== false)
    .sort(([a], [b]) => scoreVisible(b) - scoreVisible(a)).forEach(([p, i]) => {
      const r = R.reponseDe(p, q);
      const ok = !!(r && r.ok);
      const fini = choix ? !!(r && r.c !== undefined) : ok;
      let statut = '⏳';
      if (revele) statut = ok ? '✅' : '❌';
      else if (fini) statut = choix ? '✔️' : '✅';
      const li = el('li', `${revele ? (ok ? 'trouve' : 'rate') : (!choix && ok ? 'trouve' : '')}${i === maPlace ? ' moi' : ''}`);
      const tete = el('div', 'tete-joueur');
      const nom = el('strong', '', p.name + (i === maPlace ? ' (toi)' : ''));
      const d = badgeDefaites(p, 'badge');
      if (d) nom.appendChild(d);
      tete.append(el('span', 'statut', statut), nom, el('span', 'pts', pts(scoreVisible(p))));
      li.appendChild(tete);
      if (choix) {
        if (fini && !revele) li.appendChild(el('div', 'essais-joueur', 'a répondu'));
      } else {
        const essais = (r && r.essais) || [];
        if (voir || i === maPlace) {
          const liste = el('div', 'essais-joueur');
          essais.slice(-8).forEach((t, k, tab) => {
            const bon = ok && k === tab.length - 1;
            // la bonne réponse des autres reste cachée jusqu'à la fin du chrono
            liste.appendChild(el('span', bon ? 'bon' : 'rate', bon && i !== maPlace && !revele ? 'trouvé !' : t));
          });
          if (essais.length > 8) liste.prepend(el('span', '', `+${essais.length - 8}`));
          if (essais.length) li.appendChild(liste);
        } else if (essais.length) li.appendChild(el('div', 'essais-joueur', `${essais.length} essai${essais.length > 1 ? 's' : ''}`));
      }
      ul.appendChild(li);
    });
}

// ---------- répondre ----------
function choisir(k) {
  if (!etat || etat.status !== 'jeu' || etat.phase !== 'question' || enDecompte()) return;
  if (Date.now() < Number($('choix').dataset.pret || 0)) return;
  const q = etat.q;
  if (R.reponseDe(etat.players[maPlace], q)) return;
  const ms = Date.now() - departLocal;
  agir((s) => R.choisir(s, maPlace, q, k, ms));
}
$('ecrire').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (!etat || etat.status !== 'jeu' || etat.phase !== 'question' || $('reponse').readOnly) return;
  if (enDecompte()) return;
  const txt = $('reponse').value.trim();
  if (!txt) { $('reponse').focus(); return; }
  const q = etat.q;
  const e = etat.questions[q];
  const ok = !!(e && e.rep && bonneReponse(txt, e.rep));
  const ms = Date.now() - departLocal;
  dernierEssai = txt;
  $('reponse').value = '';
  $('reponse').focus({ preventScroll: true });
  agir((s) => R.tenter(s, maPlace, q, txt, ok, ms));
});

// ---------- la fin ----------
function rendreFin() {
  const cl = R.classement(etat);
  const moi = etat.players[maPlace];
  const n = etat.questions.length;
  const gagne = (etat.gagnants || []).includes(maPlace);
  $('joueurs').hidden = true;
  if (solo()) {
    const part = moi ? moi.bonnes / n : 0;
    $('fin-emoji').textContent = part === 1 ? '🏆' : part >= 0.8 ? '🎉' : part >= 0.5 ? '👍' : '🌍';
    $('fin-titre').textContent = `${moi.bonnes} / ${n} bonnes réponses`;
    const m = memoire();
    const cle = `${etat.o.mode}|${etat.o.region}|${etat.o.niveau}|${etat.reponse}|${n}|${etat.duree}`;
    const records = m.records || {};
    const record = records[cle] || 0;
    $('fin-texte').textContent = `${pts(moi.score)} points${moi.score >= record && moi.score > 0 ? ' · 🎖️ record !' : ` · record : ${pts(record)}`}`;
    if (moi.score > record) { m.records = { ...records, [cle]: moi.score }; ecrireMemoire(m); }
  } else {
    $('fin-emoji').textContent = gagne ? '🏆' : (cl[cl.length - 1] === maPlace ? '💩' : '🎉');
    $('fin-titre').textContent = gagne ? 'Tu as gagné !' : `Victoire de ${(etat.gagnants || []).map((i) => etat.players[i].name).join(' et ')}`;
    $('fin-texte').textContent = moi ? `${moi.bonnes} / ${n} bonnes réponses · ${pts(moi.score)} points` : '';
  }
  const ol = $('fin-classement');
  ol.innerHTML = '';
  ol.hidden = solo();
  cl.forEach((i, rang) => {
    const p = etat.players[i];
    const li = el('li', (etat.gagnants || []).includes(i) ? 'gagnant' : '');
    const nom = el('span', '', p.name + (i === maPlace ? ' (toi)' : ''));
    if (p.victoires) nom.appendChild(el('span', 'badge', ` 🏆 ${p.victoires}`));
    const d = badgeDefaites(p, 'badge');
    if (d) nom.appendChild(d);
    li.append(el('span', '', ['🥇', '🥈', '🥉'][rang] || `${rang + 1}.`), nom, el('b', '', pts(p.score)));
    ol.appendChild(li);
  });
  $('btn-rejouer').hidden = !hote();
  $('btn-rejouer').textContent = solo() ? 'Rejouer' : 'Nouvelle partie (mêmes joueurs)';
}
$('btn-rejouer').addEventListener('click', () => {
  if (!hote() || !pret.pays) return;
  // de nouvelles questions, avec les réglages de l'écran d'accueil
  const o = options();
  const nb = parseInt($('opt-nb').value, 10) || 10;
  const duree = parseInt($('opt-temps').value, 10) || 15;
  const voir = $('opt-essais').checked;
  const questions = tirerQuestions(o, nb);
  agir((s) => {
    if (s.status !== 'fin') return false;
    Object.assign(s, { o, reponse: o.reponse, nb, duree, voirEssais: voir });
    return R.nouvellePartie(s, questions);
  });
});
