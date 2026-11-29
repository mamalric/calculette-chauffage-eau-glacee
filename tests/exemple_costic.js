/* Exemple de dimensionnement du guide COSTIC "L'intelligence hydraulique" (2018), annexe 3,
   p. 85 à 93 : chaufferie, réseau horizontal de 6 tronçons de 10 m, 6 colonnes de 6 radiateurs
   de 75 l/h (environ 1745 W sous 20 K), acier, robinets thermostatiques à préréglage, régulateurs
   de pression différentielle et vannes associées en pied de colonne. Diamètres intérieurs du guide
   (sections de la p. 88 et 91) : DN15 = 15 mm, DN20 = 20 mm, DN26 = 26 mm, DN33 = 33 mm.
   Coefficients des accidents : tableaux des p. 88 et 91. Organes (mmCE, p. 89 à 92) : robinet
   180 à 75 l/h en position 5, té d'isolement 50, régulateur grand ouvert 90, vanne associée grand
   ouverte 115 à 450 l/h, chaudière 1000, vanne statique de chaufferie réglée à 300.
   `diReel` (facultatif) remplace un diamètre du guide par un diamètre réel : on le lit alors comme la
   désignation de l'ancien tube acier (15 pour 15 x 21, 20 pour 20 x 27, 26 pour 26 x 34, 33 pour
   33 x 42) et le calcul prend le matériau donné dans `opts.materiau`. */
const MMCE = 9.81 / 1000; // kPa par mmCE (eau à 1000 kg/m3, g = 9,81)
function exempleCostic(opts = {}, diReel = d => d) {
  const kvDe = (lh, mmce) => (lh / 1000) / Math.sqrt(mmce * MMCE / 100); // Kv (m3/h, bar) à 1000 kg/m3
  const noeuds = [{ id: "ch", nom: "Chaufferie", type: "circuit", mode: "chauffage", etage: 0 }];
  const troncons = [];
  const debitsH = [2700, 2250, 1800, 1350, 900, 450], diH = [33, 33, 33, 26, 26, 20];
  // zêta du réseau horizontal (p. 91), sommés par tronçon, aller et retour confondus
  const zetaH = [0.5, 0.5, 0.5, 0.5 + 2, 0.5, 1 * 2 + 1 * 2];
  let amont = "ch";
  for (let i = 0; i < 6; i++) {
    const pied = `p${i + 1}`;
    noeuds.push({ id: pied, nom: `Pied colonne ${i + 1}`, type: "noeud", etage: 0 });
    const organes = [];
    if (i === 0) {
      organes.push({ type: "kv", nom: "Chaudière", dp: 1000 * MMCE, qRef: 2700 });
      organes.push({ type: "kv", nom: "Vanne statique de chaufferie", dp: 300 * MMCE, qRef: 2700 });
    }
    troncons.push({ id: `h${i + 1}`, de: amont, vers: pied, longueur: 10, diForce: diReel(diH[i]), zeta: zetaH[i], organes });
    amont = pied;
    // Colonne : 6 radiateurs, le premier à 2 m, puis tous les 3 m (p. 87).
    let a = pied;
    const qCol = [450, 375, 300, 225, 150, 75], diCol = [20, 20, 15, 15, 15, 15];
    const zCol = [0.5, 0.5, 0.5 + 1 * 2, 0.5, 0.5, 0.5];
    for (let j = 0; j < 6; j++) {
      const nd = `c${i + 1}n${j + 1}`, rad = `c${i + 1}r${j + 1}`;
      noeuds.push({ id: nd, nom: `C${i + 1} niveau ${j + 1}`, type: "noeud", etage: j + 1 });
      const org = j === 0 ? [{ type: "regulateurDp", nom: "Régulateur", dpOuvert: 90 * MMCE, plage: [5, 25] },
        { type: "equilibrage", nom: "Vanne associée", kvs: kvDe(450, 115) }] : [];
      troncons.push({ id: `c${i + 1}t${j + 1}`, de: a, vers: nd, longueur: j === 0 ? 2 : 3, diForce: diReel(diCol[j]), zeta: zCol[j], organes: org });
      noeuds.push({ id: rad, nom: `C${i + 1} radiateur ${j + 1}`, type: "emetteur", genre: "radiateur", etage: j + 1, debit: 75,
        dpEmetteur: 50 * MMCE, organe: { type: "rt", kvMax: kvDe(75, 180) } });
      // Branchement du radiateur : 0,85 m (1,7 m aller et retour), 3 coudes de zêta 1,5 sur le dernier (p. 88)
      troncons.push({ id: `c${i + 1}b${j + 1}`, de: nd, vers: rad, longueur: j === 5 ? 0.85 : 0.5, diForce: diReel(15), zeta: j === 5 ? 4.5 : 0 });
      a = nd;
    }
  }
  const etages = [{ nom: "Chaufferie", altitude: 0 }];
  for (let j = 0; j < 6; j++) etages.push({ nom: `Niveau ${j + 1}`, altitude: 2 + 3 * j });
  return { parametres: Object.assign({ regimes: { chaud: { depart: 70, retour: 50 } }, etages, materiau: "perso",
    tubesPerso: [{ tube: "DN15", di: 15 }, { tube: "DN20", di: 20 }, { tube: "DN26", di: 26 }, { tube: "DN33", di: 33 }] }, opts), noeuds, troncons };
}
if (typeof module !== "undefined") module.exports = { exempleCostic, MMCE };
