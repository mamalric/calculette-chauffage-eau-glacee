// Tests du moteur hydraulique : node tests/test_hydraulique.js
const assert = require("assert");
const H = require("../src/hydraulique.js");
const { exempleCostic, MMCE } = require("./exemple_costic.js");
let n = 0;
function test(nom, f) { f(); n++; console.log("ok -", nom); }
const proche = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ""} ${a} attendu ${b} (tolérance ${tol})`);
const PA_MMCE = 9.81;
// Fluide de référence des calculs à la main : masse volumique 1000 kg/m3 comme le guide COSTIC (p. 88).
const FLUIDE_1000 = { nature: "autre", nom: "eau à 1000 kg/m3", rho: 1000, cp: 4.2, nu_mm2s: 0.5 };

test("eau : valeurs de la table NIST et interpolation", () => {
  const e60 = H.eau(60);
  proche(e60.rho, 983.28, 1e-9); proche(e60.cp, 4184.5, 1e-6); proche(e60.mu, 0.00046608, 1e-12);
  const e625 = H.eau(62.5);
  proche(e625.rho, (983.28 + 980.64) / 2, 1e-9);
  assert.ok(H.eau(3).horsTable && !H.eau(50).horsTable);
});

test("pression de vapeur : 15 kPa environ à 55 °C (guide COSTIC 2018, p. 82)", () => {
  proche(H.pVapeur(55) * 100, 15.76, 0.01, "kPa");
  proche(H.pVapeur(55) * 100, 15, 1, "ordre de grandeur du guide");
});

test("Colebrook : laminaire et accord avec la formule explicite de Swamee et Jain", () => {
  proche(H.lambda(1000, 0, 0.02), 0.064, 1e-12);
  const sj = (re, k, d) => 0.25 / Math.pow(Math.log10(k / (3.7 * d) + 5.74 / Math.pow(re, 0.9)), 2);
  for (const [re, k, d] of [[1e4, 0.0001, 0.015], [5e4, 0.0001, 0.033], [2e5, 0.00005, 0.1], [2e4, 0, 0.02]]) {
    const a = H.lambda(re, k, d), b = sj(re, k, d);
    // la formule explicite s'écarte de Colebrook de 1 à 3 % selon le domaine
    assert.ok(Math.abs(a - b) / b < 0.03, `Re ${re} : ${a} contre ${b}`);
    // et Colebrook est bien vérifiée par la valeur trouvée
    proche(1 / Math.sqrt(a), -2 * Math.log10(k / (3.71 * d) + 2.51 / (re * Math.sqrt(a))), 1e-9);
  }
});

test("débit d'une puissance : 1745 W sous 20 K donnent environ 75 l/h (guide COSTIC 2018, p. 86)", () => {
  const q = H.debitPuissance(1745, 20, H.eau(60)) * 3.6e6;
  proche(q, 1745 / (983.28 * 4184.5 * 20) * 3.6e6, 1e-9);
  assert.ok(Math.abs(q - 75) / 75 < 0.03, `${q} l/h`);
});

test("Kv : la vanne qui fait 180 mmCE à 75 l/h les refait (guide COSTIC 2018, p. 77 et 89)", () => {
  const kv = 0.075 / Math.sqrt(180 * MMCE / 100);
  proche(H.dpKv(75 / 3.6e6, kv, 1000) / PA_MMCE, 180, 1e-6);
  proche(H.kvPour(75 / 3.6e6, 180 * PA_MMCE, 1000), kv, 1e-9);
});

// Réseau à la main : un circuit, un tronçon commun, deux branches de longueurs différentes.
function deuxBranches(extra = {}) {
  return {
    parametres: Object.assign({ fluide: FLUIDE_1000, regimes: { chaud: { depart: 50, retour: 40 } }, materiau: "perso",
      tubesPerso: [{ tube: "16", di: 16 }, { tube: "20", di: 20 }], rugosite: 0.1, vase: { chaud: { volumeAutres: 0 } } }, extra.parametres || {}),
    noeuds: [
      { id: "C", nom: "Départ", type: "circuit", mode: extra.mode || "chauffage" },
      { id: "N", nom: "Té", type: "noeud" },
      { id: "E1", nom: "Proche", type: "emetteur", puissance: extra.p1 || 1000, dpEmetteur: 2, organe: extra.o1 || { type: "rt", kvMax: 1 } },
      { id: "E2", nom: "Loin", type: "emetteur", puissance: extra.p2 || 1000, dpEmetteur: 2, organe: extra.o2 || { type: "rt", kvMax: 1 } }
    ],
    troncons: [
      { id: "T1", de: "C", vers: "N", longueur: 10, diForce: 16, zeta: 0, organes: extra.org1 || [] },
      { id: "T2", de: "N", vers: "E1", longueur: 5, diForce: 16, zeta: 0, organes: extra.org2 || [] },
      { id: "T3", de: "N", vers: "E2", longueur: 15, diForce: 16, zeta: 0 }
    ]
  };
}

test("deux branches : débits, HMT par le plus défavorisé, préréglage du robinet proche", () => {
  const r = H.calculer(deuxBranches());
  assert.deepStrictEqual(r.erreurs, []);
  const R = r.regimes.chaud, q = 1000 / (1000 * 4200 * 10);
  proche(R.terminaux.E1.q, q, 1e-12);
  proche(R.troncons.T1.q, 2 * q, 1e-12);
  const prop = { rho: 1000, nu: 0.5e-6 };
  const dp = (qq, L) => 2 * H.lineique(qq, 16, prop, 0.1).R * L;
  const dpRt = Math.pow(q * 3600 / 1, 2) * 1e5;
  const besoin2 = dp(2 * q, 10) + dp(q, 15) + 2000 + dpRt, besoin1 = dp(2 * q, 10) + dp(q, 5) + 2000 + dpRt;
  proche(R.circuits.C.hmt, besoin2, 1e-6);
  assert.strictEqual(R.circuits.C.critique, "E2");
  proche(R.terminaux.E1.exces, besoin2 - besoin1, 1e-6);
  proche(R.terminaux.E1.kvPrereglage, q * 3600 / Math.sqrt((dpRt + besoin2 - besoin1) / 1e5), 1e-9);
  proche(R.terminaux.E2.exces, 0, 1e-9);
});

test("vanne d'équilibrage sur la branche proche : elle prend l'excès, le robinet reste grand ouvert", () => {
  const r = H.calculer(deuxBranches({ org2: [{ type: "equilibrage", kvs: 2 }] }));
  const R = r.regimes.chaud, e = R.equilibrage.find(x => x.troncon === "T2");
  const sansVanne = H.calculer(deuxBranches()).regimes.chaud.terminaux.E1.exces;
  const dpOuvert = Math.pow(R.troncons.T2.q * 3600 / 2, 2) * 1e5;
  proche(e.dpOuvert, dpOuvert, 1e-6);
  proche(e.dpACreer, sansVanne - dpOuvert, 1e-6);
  proche(R.terminaux.E1.exces, 0, 1e-9);
});

test("régulateur de pression différentielle : consigne égale au besoin en aval", () => {
  const r = H.calculer(deuxBranches({ org1: [{ type: "regulateurDp", dpOuvert: 1, plage: [5, 25] }] }));
  const R = r.regimes.chaud, rr = R.regulateurs[0], T1 = R.troncons.T1;
  proche(rr.consigne, T1.dpLin + T1.dpSing + (R.terminaux.E2.besoin - T1.dp), 1e-6);
  assert.ok(r.alertes.some(a => /hors de sa plage/.test(a.texte)) === (rr.consigne < 5000 || rr.consigne > 25000));
});

test("vanne 2 voies : Kvs calculé pour une autorité de 0,5, alerte sous 0,33", () => {
  let R = H.calculer(deuxBranches({ o2: { type: "v2v" } })).regimes.chaud;
  proche(R.terminaux.E2.v2v.autorite, 0.5, 1e-9);
  const r = H.calculer(deuxBranches({ o2: { type: "v2v", kvs: 10 } }));
  R = r.regimes.chaud;
  assert.ok(R.terminaux.E2.v2v.autorite < 0.33);
  assert.ok(r.alertes.some(a => /autorité/.test(a.texte)));
});

test("vanne indépendante de la pression : pression minimale comptée, excès absorbé, maximum contrôlé", () => {
  // l'excès de la branche proche est d'environ 0,4 kPa : un maximum de 20,2 kPa est dépassé
  const r = H.calculer(deuxBranches({ o1: { type: "picv", dpMin: 20, dpMax: 20.2 }, o2: { type: "picv", dpMin: 20, dpMax: 400 } }));
  const R = r.regimes.chaud;
  proche(R.terminaux.E2.dpOrgane, 20000, 1e-9);
  proche(R.terminaux.E1.dpVanne, 20000 + R.terminaux.E1.exces, 1e-9);
  assert.ok(r.alertes.some(a => a.cible === "E1" && /pression maximale/.test(a.texte)));
});

test("diamètre libre : au plus près de 10 mmCE/m sans dépasser 15 (guide RAGE 2015, § 4.2)", () => {
  const tubes = [10, 12, 14, 16, 20, 25];
  const prop = { rho: 1000, nu: 0.5e-6 };
  const R = j => j * PA_MMCE;
  for (const cible of [undefined, 0]) {
    const res = deuxBranches();
    for (const t of res.troncons) delete t.diForce;
    res.parametres.tubesPerso = tubes.map(di => ({ tube: `di ${di}`, di }));
    if (cible === 0) res.parametres.jCible = 0;
    const r = H.calculer(res);
    for (const id of ["T1", "T2", "T3"]) {
      const t = r.regimes.chaud.troncons[id];
      const sous15 = tubes.filter(di => H.lineique(t.q, di, prop, 0.1).R <= R(15));
      const ecart = di => Math.abs(H.lineique(t.q, di, prop, 0.1).R - R(10));
      const attendu = cible === 0 ? sous15[0] : sous15.reduce((a, b) => (ecart(b) < ecart(a) - 1e-9 ? b : a));
      assert.strictEqual(t.di, attendu, `${id}, cible ${cible}`);
    }
  }
});

test("vitesses limites contre le bruit (guide RAGE 2015, fig. 4-1) : alerte seulement, étage ou sous-sol", () => {
  assert.strictEqual(H.vitesseLimite("acier", 60.3, false), 1.0);
  assert.strictEqual(H.vitesseLimite("acierLeger", 60.3, true), 1.1);
  assert.strictEqual(H.vitesseLimite("cuivre", 22, false), 0.7);
  assert.strictEqual(H.vitesseLimite("cuivre", 22, true), null); // pas de valeur en sous-sol pour le cuivre
  assert.strictEqual(H.vitesseLimite("acier", 165.1, false), null); // absent du tableau
  assert.strictEqual(H.vitesseLimite("multicouche", 26, false), null);
  // 60,3 x 3,6 (di 53,1 mm) à 1,05 m/s : au-delà de 1,00 en étage, sous 1,10 en sous-sol.
  const q = 1.05 * Math.PI * 0.0531 * 0.0531 / 4 * 3.6e6;
  const reseau = sousSol => ({ parametres: { fluide: FLUIDE_1000, materiau: "acier", regimes: { chaud: { depart: 70, retour: 50 } } },
    noeuds: [{ id: "C", type: "circuit", mode: "chauffage" }, { id: "E", type: "emetteur", debit: q, dpEmetteur: 10 }],
    troncons: [{ id: "T", de: "C", vers: "E", longueur: 10, diForce: 53.1, sousSol }] });
  const alertes = r => r.alertes.filter(a => /bruits de circulation/.test(a.texte));
  const etage = H.calculer(reseau(false));
  assert.deepStrictEqual(etage.erreurs, []);
  assert.strictEqual(alertes(etage).length, 1);
  assert.strictEqual(etage.regimes.chaud.troncons.T.vLimite, 1.0);
  assert.strictEqual(alertes(H.calculer(reseau(true))).length, 0);
});

test("pertes linéaires : tableaux de prédimensionnement du guide RAGE 2015 (fig. 4-3 à 4-5, 15 mmCE/m à 80 °C)", () => {
  const p = H.proprietes({ nature: "eau" }, 80);
  const j = (lh, di, k) => H.lineique(lh / 3.6e6, di, p, k).R / PA_MMCE;
  // acier série légère, 0,09 mm : 15 mmCE/m à 4 % près
  for (const [di, lh] of [[16.6, 295], [22.2, 650], [27.9, 1180], [36.6, 2450], [42.5, 3680], [53.8, 6800], [70.3, 13500]])
    assert.ok(Math.abs(j(lh, di, H.RUGOSITE.moyenne) / 15 - 1) < 0.04, `acier di ${di}`);
  // cuivre et matériau de synthèse, 0,007 mm : 5 à 12 % sous le guide (écart signalé dans les hypothèses)
  for (const [di, lh] of [[14, 200], [20, 520], [30, 1550], [40, 3400], [13, 170], [26.2, 1080], [61.4, 10750]]) {
    const x = j(lh, di, H.RUGOSITE.faible) / 15;
    assert.ok(x > 0.87 && x < 0.97, `di ${di} : ${x.toFixed(3)}`);
  }
});

test("réversible 2 tubes : le froid (écart de 5 K) dimensionne, mêmes tubes dans les deux régimes", () => {
  // écart de 10 K en chaud, de 5 K en froid, même puissance : le débit froid double
  const res = deuxBranches({ mode: "reversible", p1: { chaud: 1000, froid: 1000 }, p2: { chaud: 1000, froid: 1000 },
    parametres: { regimes: { chaud: { depart: 40, retour: 30 }, froid: { depart: 7, retour: 12 } } } });
  for (const t of res.troncons) delete t.diForce;
  res.parametres.tubesPerso = [8, 10, 12, 14, 16, 20, 25].map(di => ({ tube: `di ${di}`, di }));
  const r = H.calculer(res);
  assert.deepStrictEqual(r.erreurs, []);
  for (const id of ["T1", "T2", "T3"]) {
    assert.strictEqual(r.troncons[id].chaud.di, r.troncons[id].froid.di, id);
    assert.ok(["froid", "egal"].includes(r.troncons[id].chaud.dimensionne), id);
  }
  assert.ok(r.regimes.froid.troncons.T1.q > 1.9 * r.regimes.chaud.troncons.T1.q);
  assert.ok(r.vases.reversible && !r.vases.chaud);
});

test("rugosité par matériau (guide Caleffi 2006, § 2.4) : 0,007 mm cuivre, 0,09 mm galvanisé", () => {
  const res = deuxBranches();
  delete res.parametres.rugosite;
  res.parametres.materiau = "cuivre";
  for (const t of res.troncons) delete t.diForce;
  res.troncons[2].materiau = "galva";
  const r = H.calculer(res), R = r.regimes.chaud;
  proche(R.troncons.T1.k, 0.007, 1e-12);
  proche(R.troncons.T3.k, 0.09, 1e-12);
  const t1 = R.troncons.T1;
  proche(t1.R, H.lineique(t1.q, t1.di, { rho: 1000, nu: 0.5e-6 }, 0.007).R, 1e-9);
  assert.ok(r.completions.some(c => /Caleffi/.test(c)));
  // une rugosité saisie pour le projet remplace celle des matériaux
  res.parametres.rugosite = 0.5;
  proche(H.calculer(res).regimes.chaud.troncons.T1.k, 0.5, 1e-12);
});

test("4 tubes : chaque régime garde ses diamètres", () => {
  const res = deuxBranches({ mode: "4tubes", p1: { chaud: 300, froid: 2000 }, p2: { chaud: 300, froid: 2000 } });
  res.parametres.regimes.froid = { depart: 7, retour: 12 };
  for (const t of res.troncons) delete t.diForce;
  res.parametres.tubesPerso = [8, 10, 12, 14, 16, 20, 25].map(di => ({ tube: `di ${di}`, di }));
  const r = H.calculer(res);
  assert.ok(r.troncons.T1.froid.di > r.troncons.T1.chaud.di);
  assert.ok(r.vases.chaud && r.vases.froid);
});

test("pied de colonne sans organe d'équilibrage : alerte ; avec une vanne : aucune", () => {
  const col = org => ({
    parametres: { fluide: FLUIDE_1000, regimes: { chaud: { depart: 50, retour: 40 } }, materiau: "perso", tubesPerso: [{ tube: "16", di: 16 }],
      etages: [{ nom: "RDC", altitude: 0 }, { nom: "R+1", altitude: 3 }] },
    noeuds: [{ id: "C", type: "circuit", etage: 0 }, { id: "P", type: "noeud", etage: 0 }, { id: "H", type: "noeud", etage: 1 },
      { id: "E", type: "emetteur", etage: 1, puissance: 1000, dpEmetteur: 1 }],
    troncons: [{ id: "T1", de: "C", vers: "P", longueur: 5 }, { id: "T2", de: "P", vers: "H", longueur: 3, organes: org },
      { id: "T3", de: "H", vers: "E", longueur: 1 }]
  });
  assert.ok(H.calculer(col([])).alertes.some(a => /pied/.test(a.texte) && /art\. 31/.test(a.texte)));
  assert.ok(!H.calculer(col([{ type: "equilibrage", kvs: 2 }])).alertes.some(a => /pied/.test(a.texte)));
});

test("vase d'expansion : annexe D de la NF EN 12828+A1 refaite à la main", () => {
  const res = deuxBranches({ parametres: { fluide: undefined, regimes: { chaud: { depart: 80, retour: 60 } },
    etages: [{ nom: "Bas", altitude: 0 }, { nom: "Haut", altitude: 15 }],
    vase: { chaud: { tMin: 10, tMax: 80, volumeAutres: 1000, psv: 3, ecartFermeture: 0.5 } } } });
  res.noeuds.find(x => x.id === "E2").etage = 1;
  const v = H.calculer(res).vases.chaud;
  const e = 1 - 971.88 / 999.80;
  proche(v.e, e, 1e-12);
  proche(v.vSysteme, 1000 + v.volumeTuyauteries, 1e-9);
  const vEx = v.vSysteme * e, pst = 15 * 999.80 * 9.81 / 1e5, p0 = pst + 0.2, pFin = 2.5;
  proche(v.pst, pst, 1e-9); proche(v.p0, p0, 1e-9); proche(v.pV, 0, 1e-12);
  const vWr = Math.max(0.005 * v.vSysteme, 3);
  const vNMin = (vEx + vWr) * (pFin + 1) / (pFin - p0);
  proche(v.vNMin, vNMin, 1e-9);
  const a = ((pFin + 1) / (p0 + 1.3) - 1) * (p0 + 1) / (pFin + 1);
  proche(v.vN, Math.max(vNMin, vEx / a), 1e-9);
  assert.ok(v.pIni >= p0 + 0.3 - 1e-9);
});

test("tubes acier : diamètres intérieurs du NF DTU 61.1 P7, tableau A.2", () => {
  const di = id => Object.fromEntries(H.MATERIAUX[id].tubes.map(([l, d]) => [l.split(" (")[0], d]));
  const m = di("acier"), p = di("acierPression");
  proche(m["21,3 x 2,6"], 16.1, 1e-9);
  proche(m["42,4 x 3,2"], 36.0, 1e-9);
  proche(m["139,7 x 5"], 129.7, 1e-9); // note 6 : 5 mm dans la NF EN 10255
  proche(p["114,3 x 3,6"], 107.1, 1e-9);
  for (const id of ["acier", "acierPression"]) {
    const d = H.MATERIAUX[id].tubes.map(x => x[1]);
    assert.ok(d.every((x, i) => i === 0 || x > d[i - 1]), id + " : diamètres croissants");
    assert.strictEqual(H.MATERIAUX[id].k, H.RUGOSITE.moyenne);
  }
  const a = deuxBranches();
  a.parametres.materiau = "acier";
  for (const t of a.troncons) delete t.diForce;
  const r = H.calculer(a);
  assert.deepStrictEqual(r.erreurs, []);
  for (const t of Object.values(r.regimes.chaud.troncons)) assert.ok(t.R <= H.DEFAUTS.jMax + 1e-9, t.id);
});

test("erreurs : matériau inconnu, réseau alimenté deux fois", () => {
  const a = deuxBranches();
  a.parametres.materiau = "fonte";
  for (const t of a.troncons) delete t.diForce;
  assert.ok(H.calculer(a).erreurs.some(x => /fonte inconnu/.test(x)));
  const b = deuxBranches();
  b.troncons.push({ id: "T4", de: "E1", vers: "E2", longueur: 1 });
  assert.ok(H.calculer(b).erreurs.length > 0);
});

test("départ au-delà de 105 °C : alerte sur le domaine de la NF EN 12828+A1", () => {
  const r = H.calculer(deuxBranches({ parametres: { regimes: { chaud: { depart: 110, retour: 90 } } } }));
  assert.ok(r.alertes.some(a => /105 °C/.test(a.texte)));
});

test("exemple du guide COSTIC (annexe 3) : singularités, organes et émetteur à 1 % près", () => {
  const r = H.calculer(exempleCostic({ fluide: { nature: "autre", nom: "eau du guide", rho: 1000, cp: 4.186, nu_mm2s: 0.413 } }));
  assert.deepStrictEqual(r.erreurs, []);
  const R = r.regimes.chaud, c = R.circuits.ch, ch = R.chemins.ch;
  assert.strictEqual(c.critique, "c6r6");
  proche(c.q * 3600, 2.7, 1e-9);
  // Singularité du dernier tronçon (3 coudes de zêta 1,5 à 75 l/h en DN 15) : 3,19 mmCE (p. 88).
  proche(R.troncons.c6b6.dpSing / PA_MMCE, 3.19, 0.03);
  // Hors pertes linéaires, le guide compte : colonne 43 + 230 mmCE, réseau horizontal 143,
  // régulateur et vanne associée 90 + 115, chaudière 1000, vanne statique 300 (p. 88 à 92).
  const horsLineaire = (ch.sing + ch.organes + ch.terminalDp) / PA_MMCE;
  assert.ok(Math.abs(horsLineaire - (43 + 230 + 143 + 205 + 1000 + 300)) / 1921 < 0.01, `${horsLineaire} mmCE`);
  // Pertes linéaires : le guide les lit sur des abaques de fabricant (254 + 1522 mmCE) ; Colebrook
  // avec 0,1 mm de rugosité et les diamètres du guide donne plus (écart documenté).
  const ratio = ch.lin / PA_MMCE / (254.24 + 1521.6);
  console.log(`   HMT ${(c.hmt / PA_MMCE).toFixed(0)} mmCE (guide : 3688) ; pertes linéaires ${(ch.lin / PA_MMCE).toFixed(0)} mmCE, ${ratio.toFixed(2)} fois celles du guide`);
  assert.ok(ratio > 1);
});

test("exemple du guide COSTIC avec les diamètres réels de l'acier (NF DTU 61.1 P7, tableau A.2)", () => {
  // Les désignations du guide (15, 20, 26, 33) sont celles des tubes 15 x 21, 20 x 27, 26 x 34 et
  // 33 x 42 : diamètres extérieurs 21,3, 26,9, 33,7 et 42,4 mm. Série légère : celle des abaques
  // d'acier du guide RAGE Circuits hydrauliques (2015, fig. 4-2) ; série moyenne : NF EN 10255.
  const de = { 15: "21,3", 20: "26,9", 26: "33,7", 33: "42,4" };
  const limites = { acierLeger: [1, 1.06, 0.02], acier: [1.1, 1.2, 0.08] }; // ratio linéaire min, max ; écart de HMT
  for (const [mat, [rMin, rMax, eHmt]] of Object.entries(limites)) {
    const cat = H.MATERIAUX[mat].tubes;
    const diReel = d => cat.find(([l]) => l.startsWith(de[d] + " x"))[1];
    const r = H.calculer(exempleCostic({ materiau: mat, fluide: { nature: "autre", nom: "eau du guide", rho: 1000, cp: 4.186, nu_mm2s: 0.413 } }, diReel));
    assert.deepStrictEqual(r.erreurs, []);
    const c = r.regimes.chaud.circuits.ch, ch = r.regimes.chaud.chemins.ch;
    assert.strictEqual(c.critique, "c6r6");
    const ratio = ch.lin / PA_MMCE / (254.24 + 1521.6), hmt = c.hmt / PA_MMCE;
    console.log(`   ${H.MATERIAUX[mat].nom} : HMT ${hmt.toFixed(0)} mmCE (guide : 3688) ; pertes linéaires ${(ch.lin / PA_MMCE).toFixed(0)} mmCE, ${ratio.toFixed(2)} fois celles du guide`);
    assert.ok(ratio > rMin && ratio < rMax, `${mat} : ${ratio.toFixed(3)}`);
    assert.ok(Math.abs(hmt / 3688 - 1) < eHmt, `${mat} : HMT ${hmt.toFixed(0)}`);
  }
});

console.log(`${n} tests passés`);
