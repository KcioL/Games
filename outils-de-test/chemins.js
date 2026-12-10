// Chemins communs aux tests : le site de jeux, ses règles Firebase et le tableau de bord.
// Le tableau de bord (dépôt stats-sites) est cherché à côté du dépôt Games,
// ou à l'adresse donnée par la variable STATS_SITES.
const path = require('path');
const fs = require('fs');
const JEUX = path.resolve(__dirname, '..');
const REGLES = require(path.join(JEUX, 'database.rules.json'));
const TDB = process.env.STATS_SITES
  || [path.resolve(JEUX, '../kciol/stats-sites'), path.resolve(JEUX, '../stats-sites')].find((d) => fs.existsSync(d))
  || path.resolve(JEUX, '../kciol/stats-sites');
const CAPTURES = path.join(__dirname, 'captures');
module.exports = { JEUX, REGLES, TDB, CAPTURES };
