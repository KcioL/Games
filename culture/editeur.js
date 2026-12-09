// ==========================================================================
// Culture G : outil pour ajouter / modifier des questions (avec image en glisser-déposer).
// Tout se passe sur cet appareil : à la fin, un zip contient culture/questions.txt et les nouvelles
// images (culture/images/…), à envoyer sur GitHub comme les autres mises à jour.
// ==========================================================================
import { lireQuestions, ecrireQuestions } from './regles.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const NOUVELLE = '__nouvelle__';
const TAILLE_MAX = 900;

let entete = '';           // les commentaires du début du fichier
let base = new Set();      // les questions du fichier du site (pour savoir ce qui a changé)
let baseIds = new Set();      // question + réponse (beaucoup de questions ont le même texte, « Qui est ce personnage ? »)
const ident = (q) => `${q.t}\u0001${q.r}`;
let cats = [];             // les catégories en cours de modification
let images = new Map();    // nouvelles images : nom -> Blob
let supprimees = 0;
let source = '';           // le fichier du site au moment où le brouillon a commencé
let edition = null;        // { c, q } : la question en cours de modification
let imageForm = null;      // { nom, blob?, url }
let attente = [];          // images glissées en plusieurs d'un coup, à traiter l'une après l'autre

const cle = (q) => [q.t, q.r, q.img || '', q.attente ? '?' : ''].join('|');

// ---------- brouillon (IndexedDB : les images y tiennent sans problème) ----------
function bd() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('culture-editeur', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('brouillon');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function sauver() {
  try {
    const db = await bd();
    const tx = db.transaction('brouillon', 'readwrite');
    tx.objectStore('brouillon').put({ cats, images: [...images.entries()], supprimees, source }, 'etat');
  } catch (e) { /* tant pis : le travail reste dans la page */ }
}
async function lireBrouillon() {
  try {
    const db = await bd();
    return await new Promise((ok) => {
      const r = db.transaction('brouillon').objectStore('brouillon').get('etat');
      r.onsuccess = () => ok(r.result || null);
      r.onerror = () => ok(null);
    });
  } catch (e) { return null; }
}
async function effacerBrouillon() {
  try { const db = await bd(); db.transaction('brouillon', 'readwrite').objectStore('brouillon').delete('etat'); } catch (e) { /* rien */ }
}

// ---------- démarrage ----------
(async () => {
  let texte = '';
  try { texte = await (await fetch('questions.txt', { cache: 'no-cache' })).text(); } catch (e) { $('erreur').textContent = 'Impossible de lire questions.txt : tu peux quand même ajouter des questions.'; }
  entete = texte.split(/\r?\n/).filter((l, i, t) => l.trim().startsWith('#') && t.slice(0, i).every((x) => !x.trim().startsWith('['))).join('\n');
  const duSite = lireQuestions(texte);
  duSite.forEach((c) => c.questions.forEach((q) => { base.add(cle(q)); baseIds.add(ident(q)); }));
  source = texte;
  const b = await lireBrouillon();
  if (b && b.cats && b.cats.length && b.source === texte) {
    // le brouillon part du fichier actuel du site : on le reprend tel quel
    cats = b.cats;
    images = new Map(b.images || []);
    supprimees = b.supprimees || 0;
  } else if (b && b.cats && b.cats.length) {
    // le fichier du site a changé depuis (mise à jour envoyée, ou modifié à la main) :
    // on repart du site et on garde seulement les questions ajoutées ici qui n'y sont pas encore
    cats = duSite;
    const avant = new Set(lireQuestions(b.source || '').flatMap((c) => c.questions.map(ident)));
    const imgs = new Map(b.images || []);
    let gardees = 0;
    b.cats.forEach((c) => c.questions.forEach((q) => {
      if (avant.has(ident(q)) || baseIds.has(ident(q))) return;
      let cat = cats.find((x) => x.nom === c.nom);
      if (!cat) { cat = { nom: c.nom, questions: [] }; cats.push(cat); }
      cat.questions.push(q);
      if (q.img && imgs.has(q.img)) images.set(q.img, imgs.get(q.img));
      gardees += 1;
    }));
    if (gardees) $('erreur').textContent = `Le fichier du site a changé : tes ${gardees} question${gardees > 1 ? 's' : ''} pas encore envoyée${gardees > 1 ? 's' : ''} ont été gardée${gardees > 1 ? 's' : ''}.`;
    if (!gardees) effacerBrouillon(); else sauver();
  } else cats = duSite;
  remplirCategories();
  rendreListe();
})();

// ---------- le formulaire ----------
function remplirCategories(choix) {
  const s = $('categorie');
  const avant = choix || s.value;
  s.innerHTML = '';
  cats.forEach((c) => s.appendChild(new Option(`${c.nom} (${c.questions.length})`, c.nom)));
  s.appendChild(new Option('➕ Nouvelle catégorie…', NOUVELLE));
  if (avant && [...s.options].some((o) => o.value === avant)) s.value = avant;
  $('ligne-nouvelle-cat').hidden = s.value !== NOUVELLE;
}
$('categorie').addEventListener('change', () => { $('ligne-nouvelle-cat').hidden = $('categorie').value !== NOUVELLE; });
document.querySelectorAll('#modeles button').forEach((b) => b.addEventListener('click', () => { $('question').value = b.textContent; $('bonne').focus(); }));

// ---------- l'image ----------
const depot = $('depot');
depot.addEventListener('click', (e) => { if (e.target.closest('.retirer')) return; $('fichier').click(); });
depot.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fichier').click(); } });
$('fichier').addEventListener('change', () => { recevoir([...$('fichier').files]); $('fichier').value = ''; });
['dragenter', 'dragover'].forEach((t) => depot.addEventListener(t, (e) => { e.preventDefault(); depot.classList.add('survol'); }));
['dragleave', 'drop'].forEach((t) => depot.addEventListener(t, () => depot.classList.remove('survol')));
depot.addEventListener('drop', (e) => { e.preventDefault(); recevoir([...e.dataTransfer.files]); });
// on peut aussi glisser l'image n'importe où sur la page
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => { if (!depot.contains(e.target)) { e.preventDefault(); recevoir([...e.dataTransfer.files]); } });
document.addEventListener('paste', (e) => {
  const f = [...(e.clipboardData ? e.clipboardData.files : [])].filter((x) => x.type.startsWith('image/'));
  if (f.length) { e.preventDefault(); recevoir(f); }
});
$('btn-retirer-image').addEventListener('click', () => { imageForm = null; montrerImage(); });

function recevoir(fichiers) {
  const imgs = fichiers.filter((f) => f.type.startsWith('image/'));
  if (!imgs.length) return;
  if (imageForm && imageForm.blob && !edition) attente.push(...imgs);
  else { attente.push(...imgs.slice(1)); preparerImage(imgs[0]); }
  majAttente();
}
function majAttente() {
  $('file-attente').hidden = !attente.length;
  $('file-attente').textContent = `📚 Encore ${attente.length} image${attente.length > 1 ? 's' : ''} en attente après celle-ci.`;
}
// réduite à 900 px et compressée en WebP (ou JPEG si le navigateur ne sait pas faire de WebP)
async function preparerImage(fichier) {
  $('erreur').textContent = '';
  try {
    const bmp = await createImageBitmap(fichier);
    const r = Math.min(1, TAILLE_MAX / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * r);
    c.height = Math.round(bmp.height * r);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
    imageForm = { blob, url: URL.createObjectURL(blob), ext: blob.type === 'image/webp' ? 'webp' : 'jpg' };
    montrerImage();
    if (!$('question').value) $('question').focus();
  } catch (e) {
    $('erreur').textContent = 'Cette image n\'a pas pu être lue. Essaie un autre format (JPG, PNG, WebP).';
  }
}
function montrerImage() {
  const a = $('apercu');
  a.hidden = !imageForm;
  if (imageForm) a.src = imageForm.url;
  $('depot-texte').hidden = !!imageForm;
  $('btn-retirer-image').hidden = !imageForm;
}
function urlImage(nom) { return images.has(nom) ? URL.createObjectURL(images.get(nom)) : `images/${encodeURIComponent(nom)}`; }
function nomImage(reponse, ext) {
  const base = String(reponse).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image';
  let nom;
  do { nom = `${base}-${Math.random().toString(16).slice(2, 6)}.${ext}`; } while (images.has(nom));
  return nom;
}

// ---------- ajouter / modifier ----------
function lireForm() {
  const v = (id) => $(id).value.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
  return { t: v('question'), r: v('bonne') };
}
$('btn-ajouter').addEventListener('click', () => {
  const f = lireForm();
  const err = !f.t ? 'Écris la question.' : !f.r ? 'Écris la bonne réponse.' : '';
  if (err) { $('erreur').textContent = err; return; }
  // la catégorie
  let nomCat = $('categorie').value;
  if (nomCat === NOUVELLE) {
    nomCat = $('nouvelle-cat').value.replace(/[[\]|]/g, '').trim();
    if (!nomCat) { $('erreur').textContent = 'Donne un nom à la nouvelle catégorie.'; return; }
  }
  let cat = cats.find((c) => c.nom === nomCat);
  if (!cat) { cat = { nom: nomCat, questions: [] }; cats.push(cat); }
  // l'image
  let img = '';
  if (imageForm && imageForm.blob) { img = nomImage(f.r.split(' / ')[0], imageForm.ext); images.set(img, imageForm.blob); } else if (imageForm && imageForm.nom) img = imageForm.nom;
  const q = { ...f, img };
  if (edition) {
    const ancienne = cats[edition.c].questions[edition.q];
    if (ancienne.attente && !img) q.attente = true; // toujours pas d'image : elle reste « à compléter »
    if (ancienne.img && ancienne.img !== img && images.has(ancienne.img)) images.delete(ancienne.img);
    cats[edition.c].questions.splice(edition.q, 1);
    if (cats[edition.c] === cat) cat.questions.splice(edition.q, 0, q); else cat.questions.push(q);
  } else cat.questions.push(q);
  cats = cats.filter((c) => c.questions.length);
  viderForm();
  remplirCategories(nomCat);
  rendreListe();
  sauver();
  // l'image suivante, s'il y en a en attente
  if (attente.length) { preparerImage(attente.shift()); majAttente(); }
});
function viderForm() {
  ['question', 'bonne', 'nouvelle-cat'].forEach((id) => { $(id).value = ''; });
  $('erreur').textContent = '';
  imageForm = null;
  edition = null;
  montrerImage();
  $('titre-form').textContent = 'Nouvelle question';
  $('btn-ajouter').textContent = 'Ajouter la question';
  $('btn-annuler').hidden = true;
}
$('btn-annuler').addEventListener('click', viderForm);
function modifier(c, k) {
  const q = cats[c].questions[k];
  edition = { c, q: k };
  $('categorie').value = cats[c].nom;
  $('ligne-nouvelle-cat').hidden = true;
  $('question').value = q.t;
  $('bonne').value = q.r;
  imageForm = q.img ? { nom: q.img, url: urlImage(q.img) } : null;
  montrerImage();
  $('titre-form').textContent = q.attente ? '🖼️ Ajoute l\'image de cette question' : 'Modifier la question';
  $('btn-ajouter').textContent = 'Enregistrer';
  $('btn-annuler').hidden = false;
  $('bloc-form').scrollIntoView({ behavior: 'smooth' });
}
function supprimer(c, k) {
  const q = cats[c].questions[k];
  if (!confirm(`Supprimer « ${q.t} » ?`)) return;
  if (q.img && images.has(q.img)) images.delete(q.img);
  if (base.has(cle(q))) supprimees += 1;
  cats[c].questions.splice(k, 1);
  cats = cats.filter((x) => x.questions.length);
  if (edition) viderForm();
  remplirCategories();
  rendreListe();
  sauver();
}

// ---------- la liste ----------
$('cherche').addEventListener('input', rendreListe);
let seulementAttente = false;
$('filtre-attente').addEventListener('click', () => { seulementAttente = !seulementAttente; rendreListe(); });
function rendreListe() {
  const t = $('cherche').value.trim().toLowerCase();
  const zone = $('liste');
  zone.innerHTML = '';
  let total = 0;
  cats.forEach((c, ci) => {
    const qs = c.questions.map((q, k) => [q, k]).filter(([q]) => (!t || [q.t, q.r].some((x) => x.toLowerCase().includes(t))) && (!seulementAttente || q.attente));
    total += c.questions.length;
    if (!qs.length) return;
    zone.appendChild(el('h3', 'cat-titre', `${c.nom} · ${c.questions.length}`));
    // les dernières ajoutées en haut
    qs.reverse().forEach(([q, k]) => {
      const nouvelle = !baseIds.has(ident(q));
      const ligne = el('div', `question-l${nouvelle ? ' nouvelle' : !base.has(cle(q)) ? ' modifiee' : ''}`);
      let v;
      if (q.img) { v = el('img', 'vignette'); v.src = urlImage(q.img); v.alt = ''; v.loading = 'lazy'; } else v = el('span', `vignette${q.attente ? ' attente' : ''}`, q.attente ? '🖼️' : '❓');
      const txt = el('div', 'txt');
      txt.append(el('strong', '', q.t));
      txt.appendChild(el('span', 'ok', `✅ ${q.r}`));
      if (q.attente) txt.appendChild(el('span', 'a-completer', '🖼️ image à ajouter : ✏️ puis glisse l\'image (pas encore dans le jeu)'));
      const boutons = el('div', 'boutons');
      const m = el('button', '', '✏️'); m.title = 'Modifier'; m.addEventListener('click', () => modifier(ci, k));
      const s = el('button', '', '🗑️'); s.title = 'Supprimer'; s.addEventListener('click', () => supprimer(ci, k));
      boutons.append(m, s);
      ligne.append(v, txt, boutons);
      zone.appendChild(ligne);
    });
  });
  $('compte').textContent = `(${total})`;
  const nbAttente = cats.reduce((n, c) => n + c.questions.filter((q) => q.attente).length, 0);
  $('filtre-attente').hidden = !nbAttente && !seulementAttente;
  $('filtre-attente').textContent = seulementAttente ? '← Toutes les questions' : `🖼️ Questions qui attendent leur image (${nbAttente})`;
  majResume();
}
function changements() {
  let ajoutees = 0;
  let modifiees = 0;
  cats.forEach((c) => c.questions.forEach((q) => { if (!baseIds.has(ident(q))) ajoutees += 1; else if (!base.has(cle(q))) modifiees += 1; }));
  return { ajoutees, modifiees };
}
function majResume() {
  const { ajoutees, modifiees } = changements();
  const morceaux = [];
  if (ajoutees) morceaux.push(`${ajoutees} question${ajoutees > 1 ? 's' : ''} ajoutée${ajoutees > 1 ? 's' : ''}`);
  if (modifiees) morceaux.push(`${modifiees} modifiée${modifiees > 1 ? 's' : ''}`);
  if (supprimees) morceaux.push(`${supprimees} supprimée${supprimees > 1 ? 's' : ''}`);
  if (images.size) morceaux.push(`${images.size} image${images.size > 1 ? 's' : ''}`);
  $('resume').textContent = morceaux.length ? `À envoyer : ${morceaux.join(', ')}.` : 'Aucun changement pour l\'instant.';
  $('btn-zip').disabled = !morceaux.length;
  $('btn-effacer').hidden = !morceaux.length;
}
$('btn-effacer').addEventListener('click', async () => {
  if (!confirm('Tout effacer ? Les questions ajoutées ici et pas encore envoyées seront perdues.')) return;
  await effacerBrouillon();
  location.reload();
});

// ---------- le zip ----------
const TABLE_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(d) { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = TABLE_CRC[(c ^ d[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
// un zip sans compression (les images WebP sont déjà compressées)
function zip(fichiers) {
  const enc = new TextEncoder();
  const morceaux = [];
  const central = [];
  let pos = 0;
  const now = new Date();
  const heure = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  fichiers.forEach(({ nom, data }) => {
    const n = enc.encode(nom);
    const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, heure, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
    morceaux.push(new Uint8Array(h.buffer), n, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, heure, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, n.length, true); c.setUint16(30, 0, true); c.setUint16(32, 0, true); c.setUint16(34, 0, true); c.setUint16(36, 0, true);
    c.setUint32(38, 0, true); c.setUint32(42, pos, true);
    central.push(new Uint8Array(c.buffer), n);
    pos += 30 + n.length + data.length;
  });
  const tailleCentral = central.reduce((s, x) => s + x.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, tailleCentral, true); fin.setUint32(16, pos, true);
  return new Blob([...morceaux, ...central, new Uint8Array(fin.buffer)], { type: 'application/zip' });
}
$('btn-zip').addEventListener('click', async () => {
  const texte = ecrireQuestions(cats, entete || '# Questions de Culture G');
  const fichiers = [{ nom: 'culture/questions.txt', data: new TextEncoder().encode(texte) }];
  for (const [nom, blob] of images) fichiers.push({ nom: `culture/images/${nom}`, data: new Uint8Array(await blob.arrayBuffer()) });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(zip(fichiers));
  const d = new Date();
  a.download = `questions-culture-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
});

// ---------- aide ----------
$('btn-aide').addEventListener('click', () => $('aide').showModal());
$('aide').querySelector('.fermer').addEventListener('click', () => $('aide').close());
