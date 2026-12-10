// Gestion des salons, partagée par la Bataille navale et le Skyjo.
// Chaque jeu fournit : etatInitial(nom, nbJoueurs), demarrer(etat), afficher(etat, maPlace),
// et pour le mode un seul téléphone : quiDoitJouer(etat) et secret (faut-il cacher le jeu entre deux tours ;
// une fonction secret(etat) est aussi possible, par exemple pour ne rien cacher en solo contre un bot).
import { localDb } from './local-db.js';
import { creerRelais, de } from './relais.js';
import { EXEMPLE_PSEUDO } from './perso.js';
import { pseudoValide, demanderPseudo } from './pseudo.js';

export { de };

// Firebase n'est chargé que pour le mode en ligne : sans internet, le mode local marche quand même.
let firebase = null;
async function chargerFirebase() {
  if (!firebase) firebase = await import('../firebase.js');
  return firebase;
}

export const $ = (id) => document.getElementById(id);

// Statuts qui veulent dire « partie terminée ». Dans ces jeux, « fin » n'est que la fin d'une manche
// ou d'une main (la manche suivante ne compte pas comme une nouvelle partie) : seul « termine » compte.
// Puissance 4 : « Nouvelle manche » garde les victoires, c'est la même partie (aucune fin de partie).
// Démineur : « Rejouer » et le smiley donnent une nouvelle grille, comptée comme une manche de la même partie.
// Culture G, Explorateur de pays : « Rejouer » / « Nouvelle partie (mêmes joueurs) » relance un quiz, compté comme une manche.
const FINS_DE_PARTIE = { president: ['termine'], cranes: ['termine'], blackjack: ['termine'], poker: ['termine'], puissance4: [], demineur: [], culture: [], pays: [] };
// Jeux en plusieurs manches (ou mains) : le champ de l'état qui tient le numéro de la manche en cours.
// Le nombre de manches de chaque partie est noté au journal du tableau de bord.
const MANCHES = {
  president: 'manche', cranes: 'manche', kassen: 'manche', petitbac: 'manche', puissance4: 'manche',
  blackjack: 'manche', skyjo: 'round', poker: 'mainNo', demineur: 'partie', culture: 'partie', pays: 'partie',
};
// Jeux où le « numéro de partie » de l'état est en fait celui de la manche (une grille au Démineur)
const PARTIE_EST_MANCHE = (jeu) => MANCHES[jeu] === 'partie';
export const numeroManche = (jeu, s) => {
  const n = MANCHES[jeu] && s ? Number(s[MANCHES[jeu]]) : 0;
  return Number.isInteger(n) && n > 0 ? n : (MANCHES[jeu] ? 1 : 0);
};
const FINS_PAR_DEFAUT = ['fin', 'finished', 'termine'];

// Une nouvelle partie commence quand :
//  - en ligne, le salon quitte l'attente (la première partie ; sur ce téléphone elle est comptée au départ) ;
//  - on rejoue après une partie terminée (« Rejouer », « Nouvelle partie », « Revanche »…) ;
//  - le numéro de partie augmente (jeux qui le tiennent : Démineur, Yam's, Cluedo, Skull King…).
export function estNouvellePartie(jeu, avant, apres, local) {
  if (!avant || !apres) return false;
  if (avant.status === 'waiting') return !local && apres.status !== 'waiting';
  const fins = FINS_DE_PARTIE[jeu] || FINS_PAR_DEFAUT;
  const rejouee = fins.includes(avant.status) && !fins.includes(apres.status) && apres.status !== 'waiting';
  const numero = !PARTIE_EST_MANCHE(jeu) && typeof avant.partie === 'number' && typeof apres.partie === 'number' && apres.partie > avant.partie;
  return rejouee || numero;
}

// Compte une partie lancée pour le tableau de bord (voir suivi.js) ; mode : 'en-ligne' ou 'telephone'
// Renvoie la référence de la partie au journal (pour noter ses manches ensuite), ou null.
export function compterPartie(jeu, mode, manche = 0, joueurs = '', noms = []) {
  try {
    const details = {};
    if (manche) details.m = manche;
    if (joueurs) details.j = joueurs;
    if (noms && noms.length) details.noms = noms; // pseudos des joueurs (tableau de bord : « Toutes les parties »)
    if (window.suivi) return window.suivi.action(`parties-${mode}`, jeu, details) || null;
  } catch (e) { /* jamais bloquant */ }
  return null;
}
// Pseudos des joueurs de la partie, tels qu'ils sont (« Joueur 2 » aussi), les bots marqués « (bot) »
export function nomsJoueurs(s) {
  return (s && Array.isArray(s.players) ? s.players : [])
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p && p.joined !== false && !p.spectateur)
    .map(({ p, i }) => {
      const nom = String(p.name || '').trim() || `Joueur ${i + 1}`;
      return p.bot ? `${nom} (bot)` : nom;
    });
}
// Joueurs encore dans la partie : sans les spectateurs (Poker, Blackjack : à sec), ceux qui ont abandonné
// (Démineur, Mastermind) ni ceux qui n'ont plus de vies (Gwynt · Kassen). « 3 » ou « 3+1 » (3 joueurs, 1 bot).
export function compoJoueurs(s) {
  const la = (s && Array.isArray(s.players) ? s.players : [])
    .filter((p) => p && p.joined !== false && !p.spectateur && !p.abandon && !(typeof p.vies === 'number' && p.vies <= 0));
  const bots = la.filter((p) => p.bot).length;
  const humains = Math.min(99, la.length - bots);
  if (!la.length) return '';
  return bots ? `${humains}+${Math.min(99, bots)}` : String(humains);
}
// La partie en cours est gardée dans le téléphone : après un rechargement (« Reprendre »), ses manches
// continuent d'être notées sur la même partie.
const clePartieSuivie = (jeu) => `jeux-vol:partie-suivie:${jeu}`;
function garderPartie(jeu, cle, ref) {
  try {
    if (ref) localStorage.setItem(clePartieSuivie(jeu), JSON.stringify({ cle, ref }));
    else localStorage.removeItem(clePartieSuivie(jeu));
  } catch (e) { /* rien */ }
}
function partieGardee(jeu, cle) {
  try {
    const g = JSON.parse(localStorage.getItem(clePartieSuivie(jeu)));
    return g && g.cle === cle && g.ref && g.ref.id ? g.ref : null;
  } catch (e) { return null; }
}
// Manches jouées : une manche compte au premier coup joué dedans (une grille relancée sans y jouer ne compte pas).
// ref.n : numéro de la manche en cours ; ref.attente : nouvelle manche pas encore jouée ; ref.m : manches comptées.
// Partie allée jusqu'au bout (sinon, quittée en cours de route, elle compte comme abandonnée).
// Démineur seul : la grille est finie quand chaque joueur a gagné, perdu ou abandonné.
export function partieFinie(jeu, s) {
  if (!s) return false;
  if (jeu === 'demineur' && s.mode !== 'course') return s.players.length > 0 && s.players.every((p) => p && p.etat && p.etat !== 'jeu');
  const fins = FINS_DE_PARTIE[jeu] && FINS_DE_PARTIE[jeu].length ? FINS_DE_PARTIE[jeu] : FINS_PAR_DEFAUT;
  return fins.includes(s.status);
}
// Durée de la partie (du premier au dernier coup : le temps passé ensuite sur l'écran de fin ne compte pas)
// et sa fin, notées au journal du tableau de bord
let partieEnCours = null;
function noterDuree(ref, finie = false) {
  if (!ref || !ref.debut) return;
  const d = Math.round(((ref.dernier || Date.now()) - ref.debut) / 1000);
  try { if (window.suivi && window.suivi.partie) window.suivi.partie(ref, { d: Math.max(1, d), x: finie || undefined }); } catch (e) { /* rien */ }
}
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', () => noterDuree(partieEnCours));
  document.addEventListener('visibilitychange', () => { if (document.hidden) noterDuree(partieEnCours); });
}
function suivreManches(ref, n, coupJoue, s) {
  if (!ref || !n) return;
  if (n !== ref.n) { ref.n = n; ref.attente = true; return; }
  if (!ref.attente || !coupJoue) return;
  ref.attente = false;
  try { if (window.suivi && window.suivi.manches) window.suivi.manches(ref, (ref.m || 1) + 1, compoJoueurs(s)); } catch (e) { /* rien */ }
  noterDuree(ref);
}

export function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function melanger(tab) {
  for (let i = tab.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tab[i], tab[j]] = [tab[j], tab[i]];
  }
  return tab;
}

// ---------- Message flottant ----------
let toastEl = null;
let toastTimer = null;
export function toast(texte, fort = false) {
  if (!toastEl) {
    toastEl = el('div', 'toast');
    toastEl.setAttribute('role', 'status');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = texte;
  toastEl.classList.toggle('fort', fort);
  void toastEl.offsetWidth;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 3200);
}

function messageErreur(err) {
  const m = String(err && err.message || err);
  if (m.includes('permission')) return "La base de données a refusé l'accès : vérifie les règles Firebase.";
  if (m.includes('import') || m.includes('fetch')) return "Pas de connexion internet. Utilise l'onglet « Sur ce téléphone ».";
  return 'Problème de connexion : ' + m;
}

// ---------- Règles du jeu ----------
export function initRegles() {
  const d = $('regles');
  $('btn-regles').addEventListener('click', () => d.showModal());
  d.querySelector('.fermer').addEventListener('click', () => d.close());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
}

// ---------- Salon ----------
const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sans I ni O, pour éviter les confusions

function genererCode() {
  let c = '';
  for (let i = 0; i < 4; i++) c += LETTRES[Math.floor(Math.random() * LETTRES.length)];
  return c;
}

export function initSalon({ jeu, etatInitial, demarrer, afficher, quiDoitJouer, secret, validerLocal, validerEnLigne, pseudoObligatoire = false }) {
  // (« salon: » : sans lui, la clé était celle des réglages de certains jeux, comme Culture G ou l'Explorateur de pays,
  //  et rejoindre une partie les effaçait)
  const cleSession = `jeux-vol:salon:${jeu}`;
  const ancienneCle = 'jeux-vol:' + jeu;
  const clePseudo = 'jeux-vol:pseudo';
  const CODE_LOCAL = 'LOCAL';
  let code = null;
  let place = null;
  let arreterEcoute = null;
  let api = null;          // base utilisée : Firebase ou base locale
  let local = false;
  let departLocal = false; // une partie sur ce téléphone vient d'être créée
  let relais = null;
  let dernierEtat = null;
  let voileAuDebut = false;

  const ui = {
    lobby: $('lobby'), attente: $('attente'), jeuZone: $('jeu'),
    pseudo: $('pseudo'), nb: $('nb-joueurs'), codeInput: $('code-salon'),
    creer: $('btn-creer'), rejoindre: $('btn-rejoindre'), reprendre: $('btn-reprendre'),
    infoSalon: $('info-salon'), codeAffiche: $('code-affiche'),
    codeGrand: $('code-grand'), places: $('liste-places'), quitter: $('btn-quitter'),
    onglets: document.querySelectorAll('.onglets [role="tab"]'),
    localNb: $('local-nb'), localNoms: $('local-noms'), local: $('btn-local'),
  };

  // ---------- Onglets « En ligne » / « Solo » / « Sur ce téléphone » ----------
  // Les jeux qu'on peut lancer seul sur cet appareil (contre des bots, le croupier…) ont un onglet « Solo » à part.
  // Il utilise le même volet que « Sur ce téléphone », mais avec un seul joueur humain ;
  // « Sur ce téléphone » sert alors à jouer à plusieurs en se passant l'appareil.
  const ongletLocal = [...ui.onglets].find((o) => o.dataset.volet === 'volet-local');
  const optionsNb = ui.localNb ? [...ui.localNb.options] : [];
  const soloPossible = !!ongletLocal && optionsNb.some((o) => o.value === '1') && optionsNb.some((o) => parseInt(o.value, 10) >= 2);
  const voletLocal = $('volet-local');
  const intro = voletLocal ? voletLocal.querySelector(':scope > p') : null;
  const texteIntro = intro ? intro.textContent : '';
  let nbAPlusieurs = null; // nombre de joueurs choisi dans « Sur ce téléphone », retrouvé en y revenant
  if (soloPossible) {
    const b = el('button', '', 'Solo');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.dataset.volet = 'volet-local';
    b.dataset.solo = '1';
    b.setAttribute('aria-selected', 'false');
    ongletLocal.before(b);
    // le volet « Sur ce téléphone » était ouvert d'office : c'est maintenant « Solo » (jouer seul était le cas habituel)
    if (ongletLocal.getAttribute('aria-selected') === 'true') { ongletLocal.setAttribute('aria-selected', 'false'); b.setAttribute('aria-selected', 'true'); }
    ui.onglets = document.querySelectorAll('.onglets [role="tab"]');
  }
  function appliquerMode(solo) {
    if (!soloPossible) return;
    const avant = ui.localNb.value;
    if (!solo && avant !== '1') nbAPlusieurs = avant;
    optionsNb.forEach((op) => { const cache = !solo && op.value === '1'; op.hidden = cache; op.disabled = cache; });
    if (solo) ui.localNb.value = '1';
    else if (ui.localNb.value === '1') ui.localNb.value = nbAPlusieurs || optionsNb.find((op) => op.value !== '1').value;
    const etiquette = ui.localNb.closest('label');
    if (etiquette) etiquette.hidden = solo || optionsNb.filter((op) => !op.disabled).length < 2;
    if (intro) intro.textContent = solo ? 'Joue tout seul contre l\'ordinateur, sans besoin d\'internet.' : texteIntro;
    voletLocal.classList.toggle('solo', solo);
    if (ui.localNb.value !== avant) ui.localNb.dispatchEvent(new Event('change'));
  }
  const cleOnglet = `jeux-vol:onglet:${jeu}`;
  const nomOnglet = (o) => (o.dataset.solo ? 'solo' : o.dataset.volet);
  function choisirOnglet(o, memoriser = true) {
    ui.onglets.forEach((x) => x.setAttribute('aria-selected', String(x === o)));
    new Set([...ui.onglets].map((x) => x.dataset.volet)).forEach((v) => { $(v).hidden = v !== o.dataset.volet; });
    if (o.dataset.volet === 'volet-local') appliquerMode(!!o.dataset.solo);
    if (memoriser) { try { localStorage.setItem(cleOnglet, nomOnglet(o)); } catch (e) { /* rien */ } }
  }
  ui.onglets.forEach((o) => o.addEventListener('click', () => choisirOnglet(o)));
  // Liens qui mènent directement à un onglet (ex. « Joue sur ce téléphone »)
  document.querySelectorAll('[data-aller-volet]').forEach((l) => l.addEventListener('click', () => {
    const cible = [...ui.onglets].find((o) => o.dataset.volet === l.dataset.allerVolet);
    if (cible) { choisirOnglet(cible); cible.focus(); }
  }));

  function construireNoms() {
    const n = ui.localNb ? parseInt(ui.localNb.value, 10) : 2;
    const anciens = [...ui.localNoms.querySelectorAll('input')].map((i) => i.value);
    ui.localNoms.innerHTML = '';
    for (let i = 0; i < n; i++) {
      const input = el('input');
      input.maxLength = 16;
      input.placeholder = `Joueur ${i + 1}`;
      input.setAttribute('aria-label', `Nom du joueur ${i + 1}`);
      input.value = anciens[i] !== undefined ? anciens[i] : (i === 0 ? (ui.pseudo.value || '') : '');
      ui.localNoms.appendChild(input);
    }
  }
  if (ui.localNb) ui.localNb.addEventListener('change', construireNoms);

  ui.pseudo.placeholder = `Ex : ${EXEMPLE_PSEUDO}`;
  try { ui.pseudo.value = localStorage.getItem(clePseudo) || ''; } catch (e) { /* stockage indisponible */ }

  function lirePseudo() {
    const nom = ui.pseudo.value.trim().slice(0, 16);
    try { if (nom) localStorage.setItem(clePseudo, nom); } catch (e) { /* rien */ }
    return nom;
  }

  function montrer(ecran) {
    ui.lobby.hidden = ecran !== 'lobby';
    ui.attente.hidden = ecran !== 'attente';
    ui.jeuZone.hidden = ecran !== 'jeu';
    ui.infoSalon.hidden = ecran === 'lobby';
    ui.quitter.hidden = ecran === 'lobby';
    const barre = document.querySelector('.barre');
    // deuxième ligne (code du salon + Quitter) seulement en ligne ; sur un seul téléphone tout tient sur une ligne
    if (barre) barre.classList.toggle('en-salon', ecran !== 'lobby' && !local);
  }

  // Session mémorisée : permet de revenir dans la partie après un rechargement de la page
  function lireSession() {
    try {
      const s = JSON.parse(localStorage.getItem(cleSession));
      if (s) return s;
      // une partie en cours enregistrée avant le changement de clé (seulement si c'est bien une partie)
      const ancien = JSON.parse(localStorage.getItem(ancienneCle));
      return ancien && typeof ancien.code === 'string' && typeof ancien.place === 'number' ? ancien : null;
    } catch (e) { return null; }
  }
  function ecrireSession(s) {
    try {
      if (s) localStorage.setItem(cleSession, JSON.stringify(s));
      else localStorage.removeItem(cleSession);
      // l'ancienne clé : effacée seulement si elle contenait une partie (jamais les réglages d'un jeu)
      const ancien = JSON.parse(localStorage.getItem(ancienneCle) || 'null');
      if (ancien && typeof ancien.code === 'string' && typeof ancien.place === 'number') localStorage.removeItem(ancienneCle);
    } catch (e) { /* rien */ }
  }

  function afficherReprendre() {
    const session = lireSession();
    const partieLocale = localDb.lireMaintenant(`${jeu}/${CODE_LOCAL}`);
    if (session && session.local && partieLocale) {
      ui.reprendre.hidden = false;
      ui.reprendre.textContent = 'Reprendre la partie sur ce téléphone';
    } else if (session && session.code && !session.local) {
      ui.reprendre.hidden = false;
      ui.reprendre.textContent = `Reprendre la partie ${session.code}`;
    } else {
      ui.reprendre.hidden = true;
    }
  }
  // onglet de départ : le dernier utilisé pour ce jeu, sinon celui prévu par la page
  {
    let memo = null;
    try { memo = localStorage.getItem(cleOnglet); } catch (e) { /* rien */ }
    const depart = [...ui.onglets].find((o) => memo && nomOnglet(o) === memo)
      || [...ui.onglets].find((o) => o.getAttribute('aria-selected') === 'true') || ui.onglets[0];
    // (après coup, pour que les réglages propres au jeu suivent le nombre de joueurs)
    queueMicrotask(() => {
      if (soloPossible && depart && depart.dataset.volet !== 'volet-local') appliquerMode(true); // volet prêt pour « Solo »
      if (depart) choisirOnglet(depart, false);
    });
  }
  construireNoms();
  afficherReprendre();

  async function passerEnLigne() {
    const fb = await chargerFirebase();
    api = fb;
    local = false;
  }

  function passerEnLocal() {
    api = localDb;
    local = true;
    if (!relais) relais = creerRelais();
  }

  // Jeux où le pseudo apparaît dans les résultats (pseudoObligatoire) : on le demande s'il manque
  function premierNomLocal(n) {
    const premier = ui.localNoms && ui.localNoms.querySelector('input');
    if (premier && (!premier.value.trim() || !pseudoValide(premier.value))) premier.value = n;
  }
  function pseudoManquant() {
    if (!pseudoObligatoire) return false;
    let n = ui.pseudo.value.trim();
    if (!pseudoValide(n)) { try { n = (localStorage.getItem(clePseudo) || '').trim(); } catch (e) { n = ''; } }
    if (!pseudoValide(n)) return true;
    ui.pseudo.value = n;
    premierNomLocal(n);
    return false;
  }
  function exigerPseudo(suite) {
    demanderPseudo().then((n) => {
      if (!n) return;
      ui.pseudo.value = n;
      premierNomLocal(n);
      suite();
    });
  }
  document.addEventListener('pseudo-change', (e) => { if (pseudoObligatoire && e.detail) { ui.pseudo.value = e.detail; const p = ui.localNoms && ui.localNoms.querySelector('input'); if (p) p.value = e.detail; } });

  async function creer() {
    if (pseudoManquant()) { exigerPseudo(creer); return; }
    const nom = lirePseudo() || 'Joueur 1';
    const nb = ui.nb ? parseInt(ui.nb.value, 10) : 2;
    const erreur = validerEnLigne ? validerEnLigne() : '';
    if (erreur) { toast(erreur); return; }
    ui.creer.disabled = true;
    try {
      await passerEnLigne();
      for (let essai = 0; essai < 6; essai++) {
        const c = genererCode();
        const etat = etatInitial(nom, nb, { local: false });
        etat.status = 'waiting';
        etat.createdAt = Date.now();
        etat.majAt = Date.now(); // dernière activité (les salons inactifs plus de 24 h sont supprimés)
        const res = await api.runTransaction(api.ref(api.db, `${jeu}/${c}`), (actuel) => (actuel === null ? etat : undefined));
        if (res.committed) { entrer(c, 0); return; }
      }
      toast("Impossible de créer un salon, réessaie.");
    } catch (err) {
      toast(messageErreur(err), true);
    } finally {
      ui.creer.disabled = false;
    }
  }

  async function rejoindre(c) {
    if (pseudoManquant()) { exigerPseudo(() => rejoindre(c)); return; }
    const nom = lirePseudo();
    if (!/^[A-Z]{4}$/.test(c)) { toast('Le code du salon fait 4 lettres.'); return; }
    let maPlace = -1;
    let raison = '';
    ui.rejoindre.disabled = true;
    try {
      await passerEnLigne();
      const res = await api.runTransaction(api.ref(api.db, `${jeu}/${c}`), (s) => {
        maPlace = -1; raison = '';
        if (!s) { raison = 'introuvable'; return s; }
        const joueurs = s.players || [];
        if (s.status === 'waiting') {
          const libre = joueurs.findIndex((p) => !p.joined);
          if (libre < 0) { raison = 'complet'; return; }
          let nomFinal = nom || `Joueur ${libre + 1}`;
          if (joueurs.some((p) => p.joined && p.name === nomFinal)) nomFinal += ' 2';
          joueurs[libre].joined = true;
          joueurs[libre].name = nomFinal;
          maPlace = libre;
          s.majAt = Date.now();
          return s;
        }
        // Partie déjà lancée : on retrouve sa place grâce au pseudo
        const idx = joueurs.findIndex((p) => p.name === nom);
        if (idx >= 0) { maPlace = idx; return; }
        raison = 'commencee';
        return;
      });
      if (maPlace >= 0) { entrer(c, maPlace); return; }
      if (raison === 'introuvable' || !res.snapshot.exists()) toast("Aucun salon avec ce code.");
      else if (raison === 'complet') toast('Ce salon est complet.');
      else toast('La partie a commencé. Rejoins avec le même pseudo que tout à l’heure.');
    } catch (err) {
      toast(messageErreur(err), true);
    } finally {
      ui.rejoindre.disabled = false;
    }
  }

  function afficherAttente(s) {
    ui.codeGrand.textContent = code;
    ui.places.innerHTML = '';
    s.players.forEach((p, i) => {
      const li = el('li', p.joined ? 'ok' : 'vide', p.joined ? p.name : 'Place libre');
      if (i === place) li.append(' (toi)');
      ui.places.appendChild(li);
    });
  }

  function entrer(c, p) {
    code = c;
    place = p;
    ecrireSession({ code, place, local });
    ui.codeAffiche.textContent = local ? 'Sur ce téléphone' : code;
    ui.infoSalon.classList.toggle('local', local);
    montrer('attente');
    if (arreterEcoute) arreterEcoute();
    let precedent = null; // état d'avant (statut, numéro de partie, dernière action), pour repérer une nouvelle partie
    let aCompter = false;  // nouvelle partie lancée, comptée seulement au premier coup joué
    let refPartie = null;  // la partie en cours au journal, pour y noter le nombre de manches
    const depart = departLocal; // partie sur ce téléphone qui vient d'être créée (pas une reprise)
    departLocal = false;
    arreterEcoute = api.onValue(api.ref(api.db, `${jeu}/${code}`), (snap) => {
      const s = snap.val();
      if (!s) {
        toast("Ce salon n'existe plus.");
        quitter();
        return;
      }
      s.players = s.players || [];
      // Comptage des parties pour le tableau de bord (en ligne : par l'hôte seulement, pour ne compter qu'une fois)
      // Une grille ou une partie relancée sans y jouer (ex. le smiley du Démineur appuyé plusieurs fois) ne compte pas.
      if (local || place === 0) {
        const nouvelle = precedent ? estNouvellePartie(jeu, precedent, s, local) : (depart && s.status !== 'waiting');
        const cle = `${code}-${s.createdAt || ''}-${PARTIE_EST_MANCHE(jeu) ? '' : s.partie || ''}`;
        if (!precedent && !nouvelle) refPartie = partieGardee(jeu, cle); // reprise
        if (nouvelle) { noterDuree(refPartie); aCompter = true; refPartie = null; garderPartie(jeu, cle, null); }
        // (une écriture qui change de manche, comme une nouvelle grille, n'est pas un coup joué)
        else if (aCompter && precedent && s.majAt !== precedent.majAt && s.status !== 'waiting' && numeroManche(jeu, s) === precedent.n) {
          aCompter = false;
          refPartie = compterPartie(jeu, local ? 'telephone' : 'en-ligne', MANCHES[jeu] ? 1 : 0, compoJoueurs(s), nomsJoueurs(s));
          if (refPartie) {
            refPartie.debut = Date.now();
            if (MANCHES[jeu]) { refPartie.n = numeroManche(jeu, s); refPartie.attente = false; }
            garderPartie(jeu, cle, refPartie);
          }
        } else if (refPartie) {
          suivreManches(refPartie, numeroManche(jeu, s), precedent && s.majAt !== precedent.majAt, s);
          garderPartie(jeu, cle, refPartie);
        }
        if (refPartie && precedent && s.majAt !== precedent.majAt) refPartie.dernier = Date.now();
        if (refPartie && !refPartie.x && partieFinie(jeu, s)) { noterDuree(refPartie, true); garderPartie(jeu, cle, refPartie); }
        partieEnCours = refPartie;
      }
      precedent = { status: s.status, partie: s.partie, majAt: s.majAt, n: numeroManche(jeu, s) };
      if (s.status === 'waiting') {
        montrer('attente');
        afficherAttente(s);
        if (place === 0 && s.players.every((j) => j.joined)) lancer();
      } else {
        montrer('jeu');
        if (local) gererTourLocal(s);
        else afficher(s, place);
      }
    }, (err) => toast(messageErreur(err), true));
  }

  // ---------- Mode un seul téléphone ----------
  function commencerLocal() {
    if (pseudoManquant()) { exigerPseudo(commencerLocal); return; }
    const erreur = validerLocal ? validerLocal() : '';
    if (erreur) { toast(erreur); return; }
    const noms = [...ui.localNoms.querySelectorAll('input')]
      .map((i, k) => i.value.trim().slice(0, 16) || `Joueur ${k + 1}`);
    noms.forEach((n, k) => { if (noms.indexOf(n) !== k) noms[k] = `${n} ${k + 1}`; });
    if (noms[0]) { try { localStorage.setItem(clePseudo, noms[0]); } catch (e) { /* rien */ } }
    passerEnLocal();
    const etat = etatInitial(noms[0], noms.length, { local: true });
    // Les joueurs au-delà des prénoms saisis (les bots du Poker) gardent leur nom
    etat.players.forEach((p, k) => { if (k < noms.length) p.name = noms[k]; p.joined = true; });
    etat.createdAt = Date.now();
    etat.status = 'waiting';
    demarrer(etat);
    departLocal = true; // comptée au premier coup joué
    localDb.set(localDb.ref(localDb.db, `${jeu}/${CODE_LOCAL}`), etat).then(() => {
      voileAuDebut = !!secret;
      entrer(CODE_LOCAL, 0);
    });
  }

  function gererTourLocal(s) {
    dernierEtat = s;
    const cible = quiDoitJouer ? quiDoitJouer(s) : -1;
    if (relais.voileVisible()) return; // le jeu s'affichera quand la bonne personne aura le téléphone

    const cacher = typeof secret === 'function' ? !!secret(s) : !!secret;
    if (!cacher) voileAuDebut = false;
    if (cible >= 0 && (voileAuDebut || (cacher && cible !== place))) {
      if (voileAuDebut) {
        voileAuDebut = false;
        montrerVoile(cible);
        return;
      }
      afficher(s, place);
      relais.barre(s.players[cible].name, () => montrerVoile(cible));
      return;
    }
    relais.cacherBarre();
    if (cible >= 0) place = cible;
    ecrireSession({ code, place, local });
    afficher(s, place);
  }

  function montrerVoile(cible) {
    relais.cacherBarre();
    relais.voile(dernierEtat.players[cible].name, () => {
      place = cible;
      ecrireSession({ code, place, local });
      afficher(dernierEtat, place);
    });
  }

  function lancer() {
    agir((s) => {
      if (s.status !== 'waiting' || !s.players.every((j) => j.joined)) return false;
      demarrer(s);
    });
  }

  function quitter() {
    if (arreterEcoute) arreterEcoute();
    arreterEcoute = null;
    code = null;
    place = null;
    if (relais) { relais.cacherBarre(); }
    if (!local) ecrireSession(null); // une partie sur ce téléphone reste disponible
    afficherReprendre();
    montrer('lobby');
  }

  // Toute action de jeu passe par une transaction : l'état du serveur fait foi.
  // fn modifie l'état ; si elle renvoie false, rien n'est écrit.
  function agir(fn) {
    if (!code || !api) return Promise.resolve();
    return api.runTransaction(api.ref(api.db, `${jeu}/${code}`), (s) => {
      if (!s) return s;
      s.players = s.players || [];
      if (fn(s) === false) return undefined;
      s.majAt = Date.now(); // dernière activité
      return s;
    }).catch((err) => toast(messageErreur(err), true));
  }

  ui.creer.addEventListener('click', creer);
  ui.rejoindre.addEventListener('click', () => rejoindre(ui.codeInput.value.trim().toUpperCase()));
  ui.codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') ui.rejoindre.click(); });
  ui.reprendre.addEventListener('click', async () => {
    const s = lireSession();
    if (!s) return;
    // (une partie commencée avant que le pseudo soit demandé)
    if (pseudoManquant()) { exigerPseudo(() => ui.reprendre.click()); return; }
    if (s.local) {
      passerEnLocal();
      voileAuDebut = !!secret;
      entrer(CODE_LOCAL, s.place || 0);
      return;
    }
    try {
      await passerEnLigne();
      entrer(s.code, s.place);
    } catch (err) {
      toast(messageErreur(err), true);
    }
  });
  ui.local.addEventListener('click', commencerLocal);
  ui.quitter.addEventListener('click', () => {
    const message = local
      ? 'Revenir au menu ? La partie reste enregistrée sur ce téléphone.'
      : 'Quitter ce salon ? Tu pourras revenir avec le même code et le même pseudo.';
    if (confirm(message)) quitter();
  });

  montrer('lobby');
  return { agir, estLocal: () => local };
}
