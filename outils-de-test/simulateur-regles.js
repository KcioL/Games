// Petit simulateur des règles Realtime Database (le sous-ensemble utilisé par les règles « stats »).
// .write descend en cascade ; .validate est vérifié pour chaque nœud non nul modifié, ses descendants
// et ses ancêtres ; $autre:false refuse les clés inconnues.
'use strict';

String.prototype.matches = function (re) { return re.test(String(this)); };
String.prototype.beginsWith = function (s) { return String(this).startsWith(s); };
String.prototype.contains = function (s) { return String(this).includes(s); };

const copie = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
function lireChemin(arbre, segs) { let d = arbre; for (const s of segs) { if (d === null || typeof d !== 'object') return null; d = d[s]; if (d === undefined) return null; } return d; }
function nettoyer(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return v;
  const o = {};
  for (const [k, x] of Object.entries(v)) { const c = nettoyer(x); if (c !== null) o[k] = c; }
  return Object.keys(o).length ? o : null;
}
function ecrireChemin(arbre, segs, v) {
  if (!segs.length) return v;
  const racine = arbre && typeof arbre === 'object' ? arbre : {};
  let o = racine;
  for (let i = 0; i < segs.length - 1; i++) { if (!o[segs[i]] || typeof o[segs[i]] !== 'object') o[segs[i]] = {}; o = o[segs[i]]; }
  if (v === null || v === undefined) delete o[segs[segs.length - 1]]; else o[segs[segs.length - 1]] = v;
  return nettoyer(racine);
}
class Instantane {
  constructor(arbre, segs) { this.arbre = arbre; this.segs = segs; }
  val() { const v = lireChemin(this.arbre, this.segs); return v === undefined ? null : v; }
  exists() { return this.val() !== null; }
  child(k) { return new Instantane(this.arbre, [...this.segs, ...String(k).split('/')]); }
  parent() { return new Instantane(this.arbre, this.segs.slice(0, -1)); }
  hasChild(k) { return this.child(k).exists(); }
  hasChildren(l) { const v = this.val(); if (!v || typeof v !== 'object') return false; return (l || Object.keys(v)).every((k) => v[k] !== undefined && v[k] !== null); }
  isNumber() { return typeof this.val() === 'number'; }
  isString() { return typeof this.val() === 'string'; }
  isBoolean() { return typeof this.val() === 'boolean'; }
}
function evaluer(expr, ctx) {
  if (expr === true || expr === false) return expr;
  const noms = Object.keys(ctx.vars);
  // eslint-disable-next-line no-new-func
  const f = new Function('newData', 'data', 'now', 'root', 'auth', 'query', ...noms, `return (${expr});`);
  try { return !!f(ctx.newData, ctx.data, ctx.now, ctx.root, null, {}, ...noms.map((n) => ctx.vars[n])); } catch (e) { return false; }
}
function descendre(regles, segs) {
  const etapes = [{ regle: regles, vars: {} }];
  let r = regles; const vars = {};
  for (const s of segs) {
    if (!r || typeof r !== 'object') { etapes.push({ regle: null, vars: { ...vars } }); r = null; continue; }
    if (Object.prototype.hasOwnProperty.call(r, s)) r = r[s];
    else {
      const v = Object.keys(r).find((k) => k.startsWith('$'));
      if (v) { vars[v] = s; r = r[v]; } else r = null;
    }
    etapes.push({ regle: r, vars: { ...vars } });
  }
  return etapes;
}
function resoudre(v, ancien, now) {
  if (v && typeof v === 'object') {
    if (v['.sv'] === 'timestamp') return now;
    if (v['.sv'] && typeof v['.sv'] === 'object' && 'increment' in v['.sv']) return (typeof ancien === 'number' ? ancien : 0) + v['.sv'].increment;
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = resoudre(x, ancien && typeof ancien === 'object' ? ancien[k] : undefined, now);
    return o;
  }
  return v;
}
class Base {
  constructor(regles) { this.regles = regles.rules || regles; this.donnees = null; this.now = Date.now(); }
  ecrire(chemins) {
    const now = (this.now += 7);
    let apres = copie(this.donnees);
    const segsListe = [];
    for (const [chemin, v] of Object.entries(chemins)) {
      const segs = chemin.split('/').filter(Boolean);
      apres = ecrireChemin(apres, segs, resoudre(copie(v), lireChemin(this.donnees, segs), now));
      segsListe.push(segs);
    }
    const ctxBase = (segs, vars) => ({ data: new Instantane(this.donnees, segs), newData: new Instantane(apres, segs), root: new Instantane(this.donnees, []), now, vars });
    for (const segs of segsListe) {
      const etapes = descendre(this.regles, segs);
      let accorde = false;
      etapes.forEach((e, i) => { if (!accorde && e.regle && '.write' in e.regle && evaluer(e.regle['.write'], ctxBase(segs.slice(0, i), e.vars))) accorde = true; });
      if (!accorde) return `écriture refusée : /${segs.join('/')}`;
      const verifier = (s) => {
        const ets = descendre(this.regles, s);
        const e = ets[ets.length - 1];
        if (!e.regle) return 'pas de règle';
        if ('.validate' in e.regle && lireChemin(apres, s) !== null && !evaluer(e.regle['.validate'], ctxBase(s, e.vars))) return `validation refusée : /${s.join('/')}`;
        return true;
      };
      for (let i = 1; i <= segs.length; i++) { const r = verifier(segs.slice(0, i)); if (r !== true && r !== 'pas de règle') return r; }
      const parcourir = (v, s) => {
        if (v === null || typeof v !== 'object') return true;
        for (const k of Object.keys(v)) {
          const ss = [...s, k];
          const ets = descendre(this.regles, ss);
          const parent = ets[ets.length - 2].regle;
          if (parent && parent.$autre && parent.$autre['.validate'] === false && !(k in parent) && ets[ets.length - 1].regle === parent.$autre) return `clé refusée : /${ss.join('/')}`;
          const r = verifier(ss); if (r !== true && r !== 'pas de règle') return r;
          const rr = parcourir(v[k], ss); if (rr !== true) return rr;
        }
        return true;
      };
      const r = parcourir(lireChemin(apres, segs), segs);
      if (r !== true) return r;
    }
    this.donnees = apres;
    return true;
  }
}
module.exports = { Base };
