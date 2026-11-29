/* Calculette Chauffage et eau glacée : moteur hydraulique des réseaux fermés bitubes
   (distribution, du départ de chaque circuit jusqu'aux émetteurs). Aucune dépendance ni DOM :
   le même fichier sert à la page et aux tests (Node).

   Textes lus le 2026-11-29 ; la source est rappelée sur chaque valeur :
   - NF EN 12828+A1 (mai 2014) : domaine (§ 1), distribution (§ 4.3), vase d'expansion (annexe D),
     soupapes (annexe E) ;
   - NF DTU 65.16 P1-1 (juin 2017), § 6.1.5.1 : débit et HMT sur la boucle la plus défavorable ;
   - NF EN 15316-3 (juin 2017), formule 21 et annexe B.5.2.2 : forfait des pertes singulières ;
   - NF DTU 60.11 P1-1 (août 2013), tableaux 4 à 11 : diamètres intérieurs des tubes ;
   - guide Caleffi "Les pertes de charge dans les conduites d'eau" (avril 2006), § 2.4 (p. 7) :
     rugosité par classe de matériau (choix de Marius du 2026-11-29 : une rugosité par matériau) ;
   - guide COSTIC "L'intelligence hydraulique" (2018) : critères de dimensionnement (p. 79, 85),
     coefficients des accidents (p. 86), autorité des vannes (p. 25, 78), organes (p. 11, 13, 27) ;
   - arrêté du 4 août 2021 (exigences RE2020), art. 31, et arrêté du 3 mai 2007 modifié, art. 23 :
     organe d'équilibrage en pied de colonne ;
   - NIST Chemistry WebBook (SRD 69, formulation IAPWS-95) : propriétés de l'eau.

   Unités d'entrée : longueurs et hauteurs en m, puissances en W, débits en l/h, pertes de charge
   en kPa, Kv en m3/h sous 1 bar, températures en °C, volumes en litres, pressions en bar
   (surpressions). Unités internes : SI (m3/s, Pa). */
(function (racine) {
  "use strict";

  const G = 9.81;
  /* 1 mmCE = 9,81 Pa : conversion du guide COSTIC (2018), qui prend l'eau à 1000 kg/m3 (p. 88). */
  const PA_PAR_MMCE = 9.81;

  /* Eau liquide sous 0,3 MPa (3 bar absolus) : température (°C), masse volumique (kg/m3),
     capacité thermique massique (kJ/(kg.K)), viscosité dynamique (Pa.s). NIST Chemistry WebBook,
     base SRD 69, "Thermophysical Properties of Fluid Systems", eau, isobare 0,3 MPa, relevé le
     2026-11-29 (formulation IAPWS-95). Interpolation linéaire entre deux lignes. */
  const EAU = [
    [5, 1000.1, 4.2042, 0.0015179], [10, 999.80, 4.1944, 0.0013057], [15, 999.20, 4.1878, 0.0011375],
    [20, 998.30, 4.1834, 0.0010015], [25, 997.14, 4.1807, 0.00088999], [30, 995.74, 4.1793, 0.00079722],
    [35, 994.12, 4.1787, 0.00071914], [40, 992.30, 4.1789, 0.00065275], [45, 990.30, 4.1797, 0.00059580],
    [50, 988.12, 4.1809, 0.00054656], [55, 985.78, 4.1825, 0.00050367], [60, 983.28, 4.1845, 0.00046608],
    [65, 980.64, 4.1869, 0.00043295], [70, 977.85, 4.1896, 0.00040360], [75, 974.93, 4.1928, 0.00037747],
    [80, 971.88, 4.1963, 0.00035410], [85, 968.70, 4.2003, 0.00033313], [90, 965.40, 4.2048, 0.00031423],
    [95, 961.98, 4.2097, 0.00029714], [100, 958.44, 4.2152, 0.00028164], [105, 954.79, 4.2213, 0.00026753],
    [110, 951.02, 4.2280, 0.00025465]];
  /* Pression de vapeur saturante de l'eau (MPa absolus), même source, table de saturation. */
  const P_SAT = [
    [5, 0.00087258], [10, 0.0012282], [15, 0.0017058], [20, 0.0023393], [25, 0.0031699], [30, 0.0042470],
    [35, 0.0056290], [40, 0.0073849], [45, 0.0095950], [50, 0.012352], [55, 0.015762], [60, 0.019946],
    [65, 0.025042], [70, 0.031201], [75, 0.038595], [80, 0.047414], [85, 0.057867], [90, 0.070182],
    [95, 0.084608], [100, 0.10142], [105, 0.12090], [110, 0.14338], [115, 0.16918], [120, 0.19867],
    [125, 0.23224], [130, 0.27028]];

  function interpole(table, x, col) {
    if (x <= table[0][0]) return table[0][col];
    const n = table.length - 1;
    if (x >= table[n][0]) return table[n][col];
    for (let i = 1; i <= n; i++) {
      if (x <= table[i][0]) {
        const a = table[i - 1], b = table[i], f = (x - a[0]) / (b[0] - a[0]);
        return a[col] + f * (b[col] - a[col]);
      }
    }
    return table[n][col];
  }
  function eau(t) {
    const rho = interpole(EAU, t, 1), cp = interpole(EAU, t, 2) * 1000, mu = interpole(EAU, t, 3);
    return { nature: "eau", rho, cp, mu, nu: mu / rho, horsTable: t < EAU[0][0] || t > EAU[EAU.length - 1][0] };
  }
  /* Pression de vapeur saturante en bar absolus. */
  function pVapeur(t) { return interpole(P_SAT, t, 1) * 10; }

  /* Fluide : { nature: "eau" } (par défaut), ou { nature: "autre", nom, rho (kg/m3), cp (kJ/(kg.K)),
     nu_mm2s (viscosité cinématique en mm2/s), rhoMin, rhoMax (kg/m3, aux températures minimale et
     maximale, pour le vase), source } : eau glycolée, d'après la fiche du fabricant de l'antigel.
     Les valeurs d'un fluide "autre" sont prises à la température moyenne du régime. */
  function proprietes(fluide, t) {
    if (!fluide || fluide.nature !== "autre") return eau(t);
    const rho = Number(fluide.rho) || 1000, nu = (Number(fluide.nu_mm2s) || 1) * 1e-6;
    return { nature: "autre", nom: fluide.nom || "fluide saisi", rho, cp: (Number(fluide.cp) || 4.18) * 1000, nu, mu: nu * rho, horsTable: false };
  }

  /* Tubes : diamètres intérieurs des tableaux 4 à 11 du NF DTU 60.11 P1-1 (août 2013), relevés
     pour la Calculette Eau froide et revus le 2026-11-29 (cuivre : le tableau 4 donne di 25, 32 et
     39 mm pour les 28, 35 et 42 x 1,0 ; on reprend les valeurs du texte). Un seul tube par diamètre
     intérieur, du plus petit au plus gros.
     Acier : la NF EN 10255+A1 (juillet 2007) est référencée sur Batipédia sans son texte (vendue par
     l'AFNOR). Diamètres extérieurs et épaisseurs relevés le 2026-11-29 dans le NF DTU 61.1 P7
     (décembre 2008), annexe A, tableau A.2 (page 12, en image), colonnes "NF EN 10255 série
     moyenne", "NF EN 10255 soudé série légère" et "NF EN 10216-1 / NF EN 10217-1", avec sa note 6 : en série moyenne, le tube de
     139,7 mm a 5 mm d'épaisseur dans la NF EN 10255 (4,5 dans l'ancienne NF A 49-115). Diamètre
     intérieur = diamètre extérieur - 2 x épaisseur. Au-delà de 165,1 mm, le tableau ne donne plus
     d'épaisseur : tubes personnalisés. La série légère est celle des abaques d'acier du guide RAGE
     "Circuits hydrauliques" (2015, fig. 4-2 et 4-5 : 15 x 21 en 2,33 mm, 26 x 34 en 2,9 mm...).
     Chaque tube porte son diamètre extérieur quand il est connu (vitesses limites contre le bruit).
     Rugosité k (mm) : guide Caleffi (avril 2006), § 2.4 (p. 7), qui range les tubes du commerce en
     trois classes : faible rugosité, de 0,001 à 0,007 mm, pour le cuivre, l'inox, le multicouche et
     les plastiques ; moyenne, de 0,020 à 0,090 mm, pour l'acier noir et zingué ; forte, de 0,200 à
     1,000 mm, pour les tubes entartrés et corrodés. On retient la borne haute de la classe (côté
     sécurité) ; une rugosité saisie pour le projet (réseau existant entartré par exemple) la remplace. */
  const RUGOSITE = { faible: 0.007, moyenne: 0.09, forteMin: 0.2, forteMax: 1.0 };
  const MATERIAUX = {
    cuivre: { nom: "Cuivre", source: "NF DTU 60.11 P1-1, tableau 4", k: RUGOSITE.faible, tubes: [
      ["12 x 1,0", 10, 12], ["14 x 1,0", 12, 14], ["15 x 1,0", 13, 15], ["16 x 1,0", 14, 16], ["18 x 1,0", 16, 18],
      ["22 x 1,0", 20, 22], ["28 x 1,0", 25, 28], ["35 x 1,0", 32, 35], ["42 x 1,0", 39, 42]] },
    inox: { nom: "Acier inoxydable", source: "NF DTU 60.11 P1-1, tableau 5", k: RUGOSITE.faible, tubes: [
      ["15 x 1,0", 13], ["18 x 1,0", 16], ["22 x 1,0", 19.6], ["28 x 1,2", 25.6], ["35 x 1,5", 32], ["42 x 1,5", 39]] },
    pvcc63: { nom: "PVC-C série 6,3", source: "NF DTU 60.11 P1-1, tableau 6", k: RUGOSITE.faible, tubes: [
      ["DN 32", 27.2], ["DN 40", 34], ["DN 50", 42.6]] },
    pvcc4: { nom: "PVC-C série 4", source: "NF DTU 60.11 P1-1, tableau 7", k: RUGOSITE.faible, tubes: [
      ["16 x 1,8", 12.4], ["20 x 2,3", 15.4], ["25 x 2,8", 19.4], ["32 x 3,6", 24.8], ["40 x 4,5", 31], ["50 x 5,6", 38.8]] },
    pex: { nom: "PER ou PB série 5", source: "NF DTU 60.11 P1-1, tableau 8", k: RUGOSITE.faible, tubes: [
      ["12 x 1,1", 9.8], ["16 x 1,5", 13], ["20 x 1,9", 16.2], ["25 x 2,3", 20.4], ["32 x 3", 26], ["40 x 3,7", 32.6], ["50 x 4,6", 40.8]] },
    ppr: { nom: "PPR série 2,5", source: "NF DTU 60.11 P1-1, tableau 9", k: RUGOSITE.faible, tubes: [
      ["16 x 2,7", 10.6], ["20 x 3,4", 13.2], ["25 x 4,2", 16.6], ["32 x 5,4", 21.2], ["40 x 6,7", 26.6], ["50 x 8,4", 33.2], ["63 x 10,5", 42]] },
    multicouche: { nom: "Multicouche", source: "NF DTU 60.11 P1-1, tableau 10", k: RUGOSITE.faible, tubes: [
      ["16 x 2,25", 11.5], ["18 x 2", 14], ["20 x 2,5", 15], ["26 x 3", 20], ["32 x 3", 26], ["40 x 3,5", 33], ["50 x 4", 42]] },
    galva: { nom: "Acier galvanisé", source: "NF DTU 60.11 P1-1, tableau 11", k: RUGOSITE.moyenne, tubes: [
      ["DN 15", 16], ["DN 20", 21.6], ["DN 25", 27.2], ["DN 32", 35.9], ["DN 40", 41.8], ["DN 50", 53]] },
    acier: { nom: "Acier noir NF EN 10255 série moyenne", source: "NF DTU 61.1 P7, tableau A.2", k: RUGOSITE.moyenne,
      tubes: tubesAcier([[8, 13.5, 2.3], [12, 17.2, 2.3], [15, 21.3, 2.6], [20, 26.9, 2.6], [25, 33.7, 3.2], [32, 42.4, 3.2],
        [40, 48.3, 3.2], [50, 60.3, 3.6], [65, 76.1, 3.6], [80, 88.9, 4], [100, 114.3, 4.5], [125, 139.7, 5], [150, 165.1, 5]]) },
    acierPression: { nom: "Acier NF EN 10216-1 ou NF EN 10217-1", source: "NF DTU 61.1 P7, tableau A.2", k: RUGOSITE.moyenne,
      tubes: tubesAcier([[8, 13.5, 1.8], [12, 17.2, 1.8], [15, 21.3, 2], [20, 26.9, 2], [25, 33.7, 2.3], [32, 42.4, 2.6],
        [40, 48.3, 2.6], [50, 60.3, 2.9], [65, 76.1, 2.9], [80, 88.9, 3.2], [100, 114.3, 3.6], [125, 139.7, 4], [150, 165.1, 4.5]]) },
    acierLeger: { nom: "Acier soudé série légère", source: "NF DTU 61.1 P7, tableau A.2", k: RUGOSITE.moyenne,
      tubes: tubesAcier([[8, 13.5, 2], [12, 17.2, 2], [15, 21.3, 2.3], [20, 26.9, 2.3], [25, 33.7, 2.9], [32, 42.4, 2.9],
        [40, 48.3, 2.9], [50, 60.3, 3.2], [65, 76.1, 3.2], [80, 88.9, 3.2], [100, 114.3, 3.6], [125, 139.7, 4.5], [150, 165.1, 4.5]]) }
  };
  // [calibre, diamètre extérieur, épaisseur] du tableau A.2 -> [libellé, diamètre intérieur, extérieur] (mm)
  function tubesAcier(L) {
    const v = x => String(x).replace(".", ",");
    return L.map(([cal, de, e]) => [`${v(de)} x ${v(e)} (calibre ${cal})`, Math.round((de - 2 * e) * 10) / 10, de]);
  }

  /* Vitesses limites contre les bruits de circulation (m/s), selon le diamètre extérieur (mm) et la
     pose en sous-sol ou en étage : guide RAGE "Circuits hydrauliques : composants et règles de
     conception" (septembre 2015), § 4.2 et figure 4-1 (p. 38), qui reprend le CCTG des marchés
     publics de génie climatique, abrogé le 1er juillet 2012. Tube acier : [extérieur, sous-sol,
     étage] ; tube cuivre : en étage seulement. Un diamètre absent du tableau n'est pas contrôlé.
     Décision de Marius du 2026-11-29 : une alerte, pas un critère de choix du diamètre. */
  const VITESSES_LIMITES = {
    source: "guide RAGE Circuits hydrauliques (2015), fig. 4-1, d'après l'ancien CCTG génie climatique abrogé en 2012",
    acier: [[17.2, 0.45, 0.45], [21.3, 0.55, 0.55], [26.9, 0.70, 0.70], [33.7, 0.80, 0.80], [42.4, 0.90, 0.90],
      [48.3, 0.95, 0.95], [60.3, 1.10, 1.00], [70.0, 1.30, 1.10], [76.1, 1.30, 1.10], [88.9, 1.40, 1.20],
      [101.6, 1.50, 1.20], [108.0, 1.50, 1.20], [114.3, 1.50, 1.20], [133.0, 1.50, 1.20], [139.7, 1.50, 1.20],
      [159.0, 1.50, 1.20]],
    cuivre: [[12, null, 0.45], [14, null, 0.50], [16, null, 0.55], [18, null, 0.60], [20, null, 0.65], [22, null, 0.70]]
  };
  const FAMILLE_VITESSE = { acier: "acier", acierPression: "acier", acierLeger: "acier", cuivre: "cuivre" };
  function vitesseLimite(mat, de, sousSol) {
    const fam = FAMILLE_VITESSE[mat];
    if (!fam || !(de > 0)) return null;
    const ligne = VITESSES_LIMITES[fam].find(x => Math.abs(x[0] - de) < 0.05);
    if (!ligne) return null;
    return sousSol ? ligne[1] : ligne[2];
  }
  function catalogue(idMat, parametres) {
    if (idMat === "perso") {
      return ((parametres && parametres.tubesPerso) || []).map(t => ({ tube: String(t.tube || `di ${t.di}`), di: Number(t.di) }))
        .filter(t => t.di > 0).sort((a, b) => a.di - b.di);
    }
    const m = MATERIAUX[idMat];
    return m ? m.tubes.map(([tube, di, de]) => ({ tube, di, de: de || null })) : [];
  }

  /* Coefficients de pertes de charge singulières des accidents de géométrie, guide COSTIC (2018),
     p. 86 (valeurs imprimées ; pour le coude arrondi, la valeur de 0,50 à R/D = 1,5 est celle du
     guide, non monotone : à vérifier avant de s'en servir). */
  const ACCIDENTS = {
    derivEquerreSepBranche: { nom: "Dérivation d'équerre, séparation, branche", zeta: 1.5 },
    derivEquerreSepDroit: { nom: "Dérivation d'équerre, séparation, passage direct", zeta: 0 },
    derivEquerreJonBranche: { nom: "Dérivation d'équerre, jonction, branche", zeta: 1 },
    derivEquerreJonDroit: { nom: "Dérivation d'équerre, jonction, passage direct", zeta: 0.5 },
    derivObliqueSepBranche: { nom: "Dérivation oblique, séparation, branche", zeta: 0.5 },
    derivObliqueJonBranche: { nom: "Dérivation oblique, jonction, branche", zeta: 0.5 },
    teDroitSep: { nom: "Té droit, séparation", zeta: 3 },
    teDroitJon: { nom: "Té droit, jonction", zeta: 3 },
    culotteSep: { nom: "Culotte, séparation", zeta: 1.5 },
    culotteJon: { nom: "Culotte, jonction", zeta: 1.5 },
    coudeArrondi05: { nom: "Coude arrondi 90°, R/D 0,5", zeta: 1.0 },
    coudeArrondi10: { nom: "Coude arrondi 90°, R/D 1,0", zeta: 0.35 },
    coudeArrondi15: { nom: "Coude arrondi 90°, R/D 1,5", zeta: 0.5 },
    coudeArrondi20: { nom: "Coude arrondi 90°, R/D 2,0", zeta: 0.3 },
    coudeArrondi25: { nom: "Coude arrondi 90°, R/D 2,5", zeta: 0.2 },
    coudeArrondi30: { nom: "Coude arrondi 90°, R/D 3,0", zeta: 0.15 },
    coudeEquerre90: { nom: "Coude d'équerre 90°", zeta: 1.3 },
    coudeEquerre60: { nom: "Coude d'équerre 60°", zeta: 0.8 },
    coudeEquerre45: { nom: "Coude d'équerre 45°", zeta: 0.4 },
    contreCoude05: { nom: "Contre-coude (léger)", zeta: 0.5 },
    contreCoude1: { nom: "Contre-coude", zeta: 1 },
    contreCoude2: { nom: "Contre-coude (prononcé)", zeta: 2 },
    changementSection: { nom: "Changement brusque de section", zeta: 1.0 },
    plongeur: { nom: "Manomètre ou thermomètre plongeur", zeta: 1.0 }
  };

  /* Organes. Sur un tronçon (placés à son départ, côté alimentation) :
     equilibrage (vanne d'équilibrage statique, kvs facultatif), regulateurDp (régulateur de
     pression différentielle : dpOuvert, plage [min, max] en kPa), kv (organe quelconque : compteur
     d'énergie, filtre, clapet, générateur, échangeur ; kv, ou dp en kPa au débit qRef en l/h),
     v2v et v3v (kvs).
     En bout de ligne (organe terminal d'un émetteur ou d'un groupe) : rt (robinet thermostatique
     à préréglage, kvMax au réglage maximal), rta (robinet auto-équilibrant, dpMin, dpMax), picv
     (vanne de régulation et d'équilibrage indépendante de la pression, dpMin, dpMax), v2v (kvs, ou
     calculé pour l'autorité visée), v3v (kvs), aucun. */
  const ORGANES_TERMINAUX = ["aucun", "rt", "rta", "picv", "v2v", "v3v"];

  /* Critères par défaut, décisions du 2026-11-29 (cahier des charges) : le tube dont la perte de
     charge linéaire est la plus proche de 10 mmCE/m sans dépasser 15 (guide RAGE "Circuits
     hydrauliques" 2015, § 4.2, p. 37 ; 15 au plus aussi dans le guide COSTIC 2018, p. 79 et 85),
     alerte sous 0,2 m/s (guide COSTIC 2018, p. 79), vitesses limites contre le bruit en alerte
     seulement (VITESSES_LIMITES), pas de vitesse maximale imposée par défaut, forfait de
     0,3 (NF EN 15316-3, annexe B.5.2.2), rugosité par matériau (guide Caleffi 2006, § 2.4) ;
     tubes personnalisés : classe moyenne (acier noir), à adapter à leur matériau. */
  const DEFAUTS = {
    jMax: 15 * PA_PAR_MMCE, jCible: 10 * PA_PAR_MMCE, vMin: 0.2, vMax: 0, fcomp: 0.3, rugositePerso: RUGOSITE.moyenne, autorite: 0.5,
    regimes: { chaud: { depart: 70, retour: 50 }, froid: { depart: 7, retour: 12 } },
    tMaxDomaine: 105
  };
  /* Autorité des vannes 2 voies : 0,33 au moins, 0,5 au plus (guide COSTIC 2018, p. 25 et 78). */
  const AUTORITE_MIN = 0.33, AUTORITE_MAX = 0.5;

  function vitesse(q, diMm) { return q / (Math.PI * Math.pow(diMm / 1000, 2) / 4); }

  /* Colebrook-White, résolue par itération (même méthode que la NF EN 805, § 7.3.2, déjà codée
     pour l'eau froide) ; laminaire sous Re 2300. */
  function lambda(re, kM, dM) {
    if (re <= 0) return 0;
    if (re < 2300) return 64 / re;
    let x = 0.02;
    for (let i = 0; i < 60; i++) {
      const y = 1 / Math.pow(-2 * Math.log10(2.51 / (re * Math.sqrt(x)) + kM / (3.71 * dM)), 2);
      if (Math.abs(y - x) < 1e-12) return y;
      x = y;
    }
    return x;
  }
  /* Perte de charge linéique (Pa/m) d'un débit q (m3/s) dans un tube de diamètre intérieur di. */
  function lineique(q, diMm, prop, kMm) {
    const v = vitesse(q, diMm), d = diMm / 1000;
    const re = v * d / prop.nu;
    const l = lambda(re, kMm / 1000, d);
    return { v, re, lambda: l, R: l / d * prop.rho * v * v / 2 };
  }
  /* Perte de charge d'un organe de Kv donné (m3/h sous 1 bar d'eau) : q = Kv racine(dp), corrigée
     de la masse volumique (guide COSTIC 2018, p. 77, pour la relation entre q, Kv et dp). */
  function dpKv(q, kv, rho) {
    if (!(kv > 0)) return 0;
    const qh = q * 3600;
    return Math.pow(qh / kv, 2) * 1e5 * (rho / 1000);
  }
  function kvPour(q, dp, rho) {
    if (!(dp > 0)) return null;
    return q * 3600 / Math.sqrt(dp / 1e5 / (rho / 1000));
  }

  /* Débit volumique (m3/s) pour une puissance P (W) et un écart dT (K) : P / (rho cp dT), relation
     posée par le NF DTU 65.16 P1-1, § 6.1.5.1. */
  function debitPuissance(P, dT, prop) { return P > 0 && dT > 0 ? P / (prop.rho * prop.cp * dT) : 0; }

  /* ------------------------------------------------------------------
     Réseau : { parametres, noeuds: [...], troncons: [...] }.
     parametres : { fluide, fluideFroid, regimes: { chaud: {depart, retour}, froid: {...} },
       jMax (Pa/m), jCible (Pa/m, 0 = le plus petit tube sous jMax), vMin, vMax (m/s, 0 = sans), fcomp, rugosite (mm, remplace celle de tous les
       matériaux), rugositePerso (mm, tubes personnalisés), materiau, tubesPerso,
       autorite, etages: [{ nom, altitude }], collectif (true par défaut), vase: { chaud, froid,
       reversible : { tMin, tMax, volumeAutres (l), type: "membrane" | "pompe", rendement, psv
       (bar), ecartFermeture (bar), p0 (bar, facultatif), altitude (m, point de raccordement),
       tRemplissage } } }.
     noeud : { id, nom, type: "circuit" | "noeud" | "emetteur" | "groupe", etage, hauteur }.
       circuit : { mode: "chauffage" | "eauglacee" | "reversible" | "4tubes", regimes?,
         foisonnement? (0 à 1, débit de la pompe seulement) }.
       emetteur : { genre, puissance (W, ou { chaud, froid }), debit (l/h, ou { chaud, froid }),
         dpEmetteur (kPa, ou { chaud, froid }), organe: { type, ... }, volume (l) }.
       groupe : mêmes champs pour un groupe (logement, zone), plus nombre (groupes identiques) et
         dpAntenne (kPa, jusqu'à son émetteur le plus défavorisé).
     troncon : { id, de, vers, longueur, materiau?, diForce?, zeta? (somme aller et retour),
       accidents?: [{ id, n }], organes?: [{ type, ... }], sousSol? (vitesses limites) }.
     ------------------------------------------------------------------ */

  function nombre(x, d) { const n = Number(x); return isFinite(n) && x !== "" && x != null ? n : d; }
  function parRegime(x, reg) {
    if (x == null) return undefined;
    if (typeof x === "object") return x[reg];
    return x;
  }
  function regimesDuMode(mode) {
    if (mode === "eauglacee") return ["froid"];
    if (mode === "reversible" || mode === "4tubes") return ["chaud", "froid"];
    return ["chaud"];
  }

  function calculer(reseau) {
    const res = { regimes: {}, troncons: {}, vases: {}, volumes: {}, alertes: [], hypotheses: [], completions: [], erreurs: [] };
    const alerte = (niveau, texte, cible, source) => res.alertes.push({ niveau, texte, cible, source });
    const completer = texte => { if (!res.completions.includes(texte)) res.completions.push(texte); };
    const p = Object.assign({}, reseau.parametres || {});
    const noeuds = reseau.noeuds || [], troncons = reseau.troncons || [];

    // Paramètres et valeurs par défaut, signalées.
    const jMax = nombre(p.jMax, null) != null && Number(p.jMax) > 0 ? Number(p.jMax) : DEFAUTS.jMax;
    if (!(Number(p.jMax) > 0)) completer("Perte de charge linéaire maximale prise à 15 mmCE/m, soit 147 Pa/m (guide RAGE Circuits hydrauliques 2015, § 4.2 ; guide COSTIC 2018, p. 79 et 85).");
    const jCible = p.jCible == null ? DEFAUTS.jCible : Math.max(0, nombre(p.jCible, 0));
    if (p.jCible == null) completer("Diamètre choisi au plus près de 10 mmCE/m sans dépasser le maximum (guide RAGE Circuits hydrauliques 2015, § 4.2, p. 37).");
    const vMin = nombre(p.vMin, DEFAUTS.vMin), vMax = nombre(p.vMax, DEFAUTS.vMax);
    const fcomp = nombre(p.fcomp, DEFAUTS.fcomp);
    if (p.fcomp == null) completer("Pertes singulières au forfait de 0,3 fois les pertes linéaires, sauf sur les tronçons qui portent leurs coefficients (NF EN 15316-3, formule 21 et annexe B.5.2.2).");
    // Rugosité : celle du projet si elle est saisie, sinon celle du matériau (guide Caleffi 2006, § 2.4).
    const kProjet = Number(p.rugosite) > 0 ? Number(p.rugosite) : null;
    const kPerso = Number(p.rugositePerso) > 0 ? Number(p.rugositePerso) : DEFAUTS.rugositePerso;
    const HYP_RUGOSITE = "Cuivre, inox, multicouche et plastiques à 0,007 mm de rugosité (guide Caleffi 2006, § 2.4) : à débit égal, les tableaux de prédimensionnement du guide RAGE Circuits hydrauliques (2015, fig. 4-3 et 4-4, eau à 80 °C) donnent des pertes linéaires 5 à 12 % plus fortes ; l'acier à 0,09 mm les retrouve à 4 % près (fig. 4-5).";
    const kDe = mat => {
      if (kProjet != null) return kProjet;
      if (mat === "perso") {
        if (!(Number(p.rugositePerso) > 0)) completer("Tubes personnalisés : rugosité prise à 0,09 mm, borne haute de la classe de l'acier noir et zingué (guide Caleffi 2006, § 2.4) : à adapter si les tubes sont d'un autre matériau.");
        return kPerso;
      }
      const m = MATERIAUX[mat];
      if (m && m.k === RUGOSITE.faible && !res.hypotheses.includes(HYP_RUGOSITE)) res.hypotheses.push(HYP_RUGOSITE);
      completer("Rugosité par matériau, à la borne haute de sa classe : 0,007 mm pour le cuivre, l'inox, le multicouche et les plastiques, 0,09 mm pour l'acier noir et zingué (guide Caleffi 2006, § 2.4).");
      return m ? m.k : kPerso;
    };
    if (kProjet != null) completer(`Rugosité de ${fmt(kProjet, 3)} mm saisie pour tout le projet ; le guide Caleffi (2006, § 2.4) donne 0,2 à 1 mm pour des tubes entartrés ou corrodés.`);
    const autoriteVisee = nombre(p.autorite, DEFAUTS.autorite);
    const materiauDefaut = p.materiau || "cuivre";
    const etages = p.etages || [];
    const altitude = n => { const e = etages[nombre(n.etage, 0)]; return (e ? nombre(e.altitude, 0) : 0) + nombre(n.hauteur, 0); };

    // Arbre : chaque noeud a au plus un tronçon d'alimentation ; les racines sont les circuits.
    const parId = {}, fils = {}, tronconVers = {};
    for (const n of noeuds) { parId[n.id] = n; fils[n.id] = []; }
    for (const t of troncons) {
      if (!parId[t.de] || !parId[t.vers]) { res.erreurs.push(`Tronçon ${t.id} : extrémité inconnue.`); continue; }
      if (tronconVers[t.vers]) { res.erreurs.push(`${parId[t.vers].nom || t.vers} est alimenté deux fois : le réseau doit être ramifié.`); continue; }
      if (parId[t.vers].type === "circuit") { res.erreurs.push(`Le départ de circuit ${parId[t.vers].nom || t.vers} ne peut pas être alimenté par un tronçon.`); continue; }
      tronconVers[t.vers] = t; fils[t.de].push(t);
    }
    const circuits = noeuds.filter(n => n.type === "circuit");
    if (!circuits.length) { res.erreurs.push("Il manque un départ de circuit."); return res; }
    const circuitDe = {}, ordre = {};
    for (const c of circuits) {
      const o = [], vus = new Set(), pile = [c.id];
      while (pile.length) {
        const id = pile.pop();
        if (vus.has(id)) { res.erreurs.push("Le réseau contient une boucle."); continue; }
        vus.add(id); o.push(id); circuitDe[id] = c.id;
        for (const t of fils[id]) pile.push(t.vers);
      }
      ordre[c.id] = o;
    }
    for (const n of noeuds) if (!circuitDe[n.id]) res.erreurs.push(`${n.nom || n.id} n'est relié à aucun départ de circuit.`);
    for (const n of noeuds) {
      if ((n.type === "emetteur" || n.type === "groupe") && fils[n.id].length)
        res.erreurs.push(`${n.nom || n.id} est un ${n.type === "groupe" ? "groupe" : "émetteur"} : il termine une ligne et ne peut rien alimenter.`);
    }
    if (res.erreurs.length) return res;

    // Régime de chaque circuit.
    const regimeDe = (c, reg) => {
      const r = Object.assign({}, DEFAUTS.regimes[reg], (p.regimes || {})[reg] || {}, (c.regimes || {})[reg] || {});
      if (!((c.regimes || {})[reg] && (c.regimes[reg].depart != null)) && !((p.regimes || {})[reg] && p.regimes[reg].depart != null))
        completer(`Régime ${reg === "chaud" ? "chaud" : "froid"} non saisi, pris à ${DEFAUTS.regimes[reg].depart}/${DEFAUTS.regimes[reg].retour} °C : à confirmer.`);
      r.depart = Number(r.depart); r.retour = Number(r.retour);
      r.dT = Math.abs(r.depart - r.retour); r.tMoy = (r.depart + r.retour) / 2;
      r.fluide = reg === "froid" ? (p.fluideFroid || p.fluide) : p.fluide;
      r.prop = proprietes(r.fluide, r.tMoy);
      if (r.prop.horsTable) alerte("moyenne", `Température moyenne ${fmt(r.tMoy, 1)} °C hors de la table de l'eau (5 à 110 °C) : propriétés prises au bord de la table. Pour de l'eau glycolée, saisir le fluide.`, c.id);
      if (reg === "chaud" && r.depart > DEFAUTS.tMaxDomaine)
        alerte("haute", `${c.nom || c.id} : départ à ${fmt(r.depart, 0)} °C, au-delà de 105 °C : les exigences de sécurité du § 4.6 de la NF EN 12828+A1 peuvent ne plus suffire (§ 1).`, c.id, "NF EN 12828+A1, § 1");
      return r;
    };

    const tousRegimes = new Set();
    const infosCircuit = {};
    for (const c of circuits) {
      const mode = c.mode || "chauffage";
      const regs = regimesDuMode(mode);
      infosCircuit[c.id] = { mode, regs, regimes: {} };
      for (const reg of regs) { infosCircuit[c.id].regimes[reg] = regimeDe(c, reg); tousRegimes.add(reg); }
    }

    // Débits des émetteurs et des groupes, puis débits cumulés, par régime.
    const debits = {}; // debits[reg][noeud] = débit en aval du noeud (m3/s) ; terminal : son propre débit
    const debitTerminal = {};
    for (const reg of tousRegimes) { debits[reg] = {}; debitTerminal[reg] = {}; }
    for (const c of circuits) {
      const info = infosCircuit[c.id];
      for (const reg of info.regs) {
        const r = info.regimes[reg], o = ordre[c.id];
        for (let i = o.length - 1; i >= 0; i--) {
          const id = o[i], n = parId[id];
          let q = 0;
          if (n.type === "emetteur" || n.type === "groupe") {
            const nb = n.type === "groupe" ? Math.max(1, nombre(n.nombre, 1)) : 1;
            const qSaisi = nombre(parRegime(n.debit, reg), 0);
            const P = nombre(parRegime(n.puissance, reg), 0);
            const qUn = qSaisi > 0 ? qSaisi / 3.6e6 : debitPuissance(P, r.dT, r.prop);
            q = qUn * nb;
            debitTerminal[reg][id] = q;
          }
          for (const t of fils[id]) q += debits[reg][t.vers] || 0;
          debits[reg][id] = q;
        }
        if (!(debits[reg][c.id] > 0)) alerte("moyenne", `${c.nom || c.id}, régime ${reg} : aucun débit (puissances ou débits des émetteurs à saisir).`, c.id);
      }
    }

    // Choix libre du diamètre de chaque tronçon, par régime : parmi les tubes de la série dont la
    // perte de charge linéaire reste sous jMax (et la vitesse sous vMax si elle est saisie), celui
    // dont la perte est la plus proche de jCible ; le plus petit à égalité, ou sans jCible.
    const choixLibre = {}; // choixLibre[reg][troncon] = { tube, di }
    const tubesDe = t => {
      const mat = t.materiau || materiauDefaut;
      const cat = catalogue(mat, p);
      return { mat, cat };
    };
    const materiauxManquants = new Set();
    for (const reg of tousRegimes) {
      choixLibre[reg] = {};
      for (const c of circuits) {
        if (!infosCircuit[c.id].regs.includes(reg)) continue;
        const r = infosCircuit[c.id].regimes[reg];
        for (const id of ordre[c.id]) {
          const t = tronconVers[id];
          if (!t) continue;
          const q = debits[reg][id] || 0;
          if (q <= 0) continue;
          const { mat, cat } = tubesDe(t);
          if (Number(t.diForce) > 0) {
            const di = Number(t.diForce), connu = cat.find(x => Math.abs(x.di - di) < 1e-6);
            choixLibre[reg][t.id] = { tube: connu ? connu.tube : `di ${fmt(di, 1)} mm`, di, de: connu ? connu.de : null, force: true, mat };
            continue;
          }
          if (!cat.length) { materiauxManquants.add(mat); continue; }
          let choix = null, ecart = Infinity;
          for (const x of cat) {
            const l = lineique(q, x.di, r.prop, kDe(mat));
            if (!(l.R <= jMax + 1e-9 && (!(vMax > 0) || l.v <= vMax + 1e-9))) continue;
            if (!(jCible > 0)) { choix = x; break; }
            const e = Math.abs(l.R - jCible);
            if (e < ecart - 1e-9) { choix = x; ecart = e; }
          }
          if (!choix) {
            choix = cat[cat.length - 1];
            alerte("haute", `Tronçon ${t.id} : aucun tube de la série ${mat === "perso" ? "personnalisée" : MATERIAUX[mat].nom} ne tient ${fmt(jMax / PA_PAR_MMCE, 1)} mmCE/m pour ${fmt(q * 3.6e6, 0)} l/h ; le plus gros est retenu.`, t.id);
          }
          choixLibre[reg][t.id] = { tube: choix.tube, di: choix.di, de: choix.de, force: false, mat };
        }
      }
    }
    for (const mat of materiauxManquants) {
      res.erreurs.push(`Matériau ${mat} inconnu ou série personnalisée vide.`);
    }
    if (res.erreurs.length) return res;

    // Tube retenu par tronçon et par régime. Réversible 2 tubes : le plus grand des deux diamètres,
    // pour les deux régimes ; 4 tubes et un seul régime : chaque régime garde le sien.
    const retenu = {}; // retenu[reg][troncon]
    for (const reg of tousRegimes) retenu[reg] = {};
    for (const c of circuits) {
      const info = infosCircuit[c.id];
      for (const id of ordre[c.id]) {
        const t = tronconVers[id];
        if (!t) continue;
        if (info.mode === "reversible") {
          const a = choixLibre.chaud[t.id], b = choixLibre.froid[t.id];
          const g = !a ? b : !b ? a : (b.di > a.di ? b : a);
          if (!g) continue;
          const dimensionne = !a ? "froid" : !b ? "chaud" : (b.di > a.di ? "froid" : (a.di > b.di ? "chaud" : "egal"));
          retenu.chaud[t.id] = Object.assign({ dimensionne }, g);
          retenu.froid[t.id] = Object.assign({ dimensionne }, g);
        } else {
          for (const reg of info.regs) if (choixLibre[reg][t.id]) retenu[reg][t.id] = Object.assign({ dimensionne: reg }, choixLibre[reg][t.id]);
        }
      }
    }

    // Colonnes : un tronçon qui change de niveau ; son pied est le premier tronçon de la colonne.
    const estColonne = t => nombre(parId[t.de].etage, 0) !== nombre(parId[t.vers].etage, 0);
    const absorbe = o => o && (o.type === "equilibrage" || o.type === "regulateurDp");

    // Calcul hydraulique, par régime et par circuit.
    for (const reg of tousRegimes) {
      const R = { troncons: {}, terminaux: {}, circuits: {}, equilibrage: [], regulateurs: [], vannes2v: [], chemins: {} };
      res.regimes[reg] = R;
      for (const c of circuits) {
        const info = infosCircuit[c.id];
        if (!info.regs.includes(reg)) continue;
        const rg = info.regimes[reg], prop = rg.prop;
        const o = ordre[c.id];

        // Pertes de chaque tronçon (aller et retour).
        for (const id of o) {
          const t = tronconVers[id];
          if (!t) continue;
          const q = debits[reg][id] || 0, choix = retenu[reg][t.id];
          const L = Math.max(0, nombre(t.longueur, 0));
          const r = { id: t.id, de: t.de, vers: t.vers, q, longueur: L, colonne: estColonne(t) };
          if (q <= 0 || !choix) { r.vide = true; R.troncons[t.id] = r; continue; }
          const l = lineique(q, choix.di, prop, kDe(choix.mat));
          r.tube = choix.tube; r.di = choix.di; r.materiau = choix.mat; r.force = choix.force; r.dimensionne = choix.dimensionne;
          r.v = l.v; r.re = l.re; r.R = l.R; r.k = kDe(choix.mat);
          r.dpLin = 2 * l.R * L; // aller et retour
          let zeta = nombre(t.zeta, null);
          if (Array.isArray(t.accidents) && t.accidents.length) {
            zeta = (zeta || 0) + t.accidents.reduce((s, a) => s + (ACCIDENTS[a.id] ? ACCIDENTS[a.id].zeta * Math.max(0, nombre(a.n, 1)) : 0), 0);
          }
          r.zeta = zeta;
          r.dpSing = zeta != null ? zeta * prop.rho * l.v * l.v / 2 : fcomp * r.dpLin;
          r.singAuForfait = zeta == null;
          // Organes du tronçon, à leur ouverture maximale.
          r.organes = (t.organes || []).map(og => {
            let dp = 0;
            if (og.type === "kv" && Number(og.kv) > 0) dp = dpKv(q, Number(og.kv), prop.rho);
            else if (og.type === "kv" && Number(og.dp) > 0) {
              const qRef = Number(og.qRef) > 0 ? Number(og.qRef) / 3.6e6 : q;
              dp = Number(og.dp) * 1000 * Math.pow(q / qRef, 2);
            } else if ((og.type === "equilibrage" || og.type === "v2v" || og.type === "v3v") && Number(og.kvs) > 0) dp = dpKv(q, Number(og.kvs), prop.rho);
            else if (og.type === "regulateurDp") dp = nombre(og.dpOuvert, 0) * 1000;
            return { type: og.type, nom: og.nom, dpOuvert: dp, source: og };
          });
          r.dpOrganes = r.organes.reduce((s, x) => s + x.dpOuvert, 0);
          r.dp = r.dpLin + r.dpSing + r.dpOrganes;
          if (r.force && l.R > jMax + 1e-9) alerte("moyenne", `Tronçon ${t.id} : ${fmt(l.R / PA_PAR_MMCE, 1)} mmCE/m avec le diamètre imposé, au-delà de ${fmt(jMax / PA_PAR_MMCE, 1)} mmCE/m (guide COSTIC 2018, p. 79).`, t.id, "guide COSTIC 2018, p. 79");
          if (vMax > 0 && l.v > vMax + 1e-9) alerte("moyenne", `Tronçon ${t.id} : ${fmt(l.v, 2)} m/s, au-delà des ${fmt(vMax, 2)} m/s saisis.`, t.id);
          const vLim = vitesseLimite(choix.mat, choix.de, !!t.sousSol);
          r.vLimite = vLim;
          if (vLim != null && l.v > vLim + 1e-9) alerte("moyenne", `Tronçon ${t.id} : ${fmt(l.v, 2)} m/s, au-delà des ${fmt(vLim, 2)} m/s admis contre les bruits de circulation pour un tube ${FAMILLE_VITESSE[choix.mat]} de ${fmt(choix.de, 1)} mm ${t.sousSol ? "en sous-sol" : "en étage"} (${VITESSES_LIMITES.source}).`, t.id, VITESSES_LIMITES.source);
          if (vMin > 0 && l.v < vMin - 1e-9) alerte("info", `Tronçon ${t.id} : ${fmt(l.v, 2)} m/s, sous les 0,2 m/s préconisés pour entraîner boues et bulles d'air (guide COSTIC 2018, p. 79).`, t.id, "guide COSTIC 2018, p. 79");
          R.troncons[t.id] = r;
        }

        // Perte de charge cumulée depuis la pompe jusqu'à chaque noeud (aller et retour).
        const cumul = {}; cumul[c.id] = 0;
        for (const id of o) {
          const t = tronconVers[id];
          if (!t) continue;
          cumul[id] = cumul[t.de] + ((R.troncons[t.id] && R.troncons[t.id].dp) || 0);
        }

        // Besoin de chaque terminal : émetteur (ou antenne du groupe) et son organe terminal.
        const terminaux = o.filter(id => parId[id].type === "emetteur" || parId[id].type === "groupe");
        for (const id of terminaux) {
          const n = parId[id], q = debitTerminal[reg][id] || 0;
          const T = { id, nom: n.nom, type: n.type, q, nombre: n.type === "groupe" ? Math.max(1, nombre(n.nombre, 1)) : 1 };
          if (q <= 0) { T.vide = true; R.terminaux[id] = T; continue; }
          const qUn = q / T.nombre;
          T.qUnitaire = qUn;
          const dpE = n.type === "groupe" ? nombre(parRegime(n.dpAntenne, reg), null) : nombre(parRegime(n.dpEmetteur, reg), null);
          if (dpE == null) completer(`Perte de charge ${n.type === "groupe" ? "de l'antenne d'un groupe" : "d'un émetteur"} non saisie, prise à 0 : à relever sur la fiche du fabricant (${n.nom || id}).`);
          T.dpEmetteur = (dpE || 0) * 1000;
          const og = Object.assign({ type: "aucun" }, n.organe || {});
          T.organe = og.type;
          let dpOrg = 0;
          if (og.type === "rt") {
            if (Number(og.kvMax) > 0) dpOrg = dpKv(qUn, Number(og.kvMax), prop.rho);
            else completer(`Robinet thermostatique sans Kv au réglage maximal, perte prise à 0 (${n.nom || id}) : à relever sur la fiche du fabricant.`);
          } else if (og.type === "rta" || og.type === "picv") {
            const dm = nombre(og.dpMin, null);
            if (dm == null) {
              alerte("moyenne", `${n.nom || id} : pression différentielle minimale de ${og.type === "picv" ? "la vanne indépendante de la pression" : "du robinet auto-équilibrant"} à saisir (fiche du fabricant ; le guide COSTIC 2018 cite ${og.type === "picv" ? "15 à 35 kPa selon les modèles, p. 27" : "généralement 10 kPa, p. 13"}).`, id, "guide COSTIC 2018");
            }
            dpOrg = (dm || 0) * 1000;
          } else if (og.type === "v2v") {
            // Autorité : perte de la vanne grande ouverte / (la même + perte du circuit à débit
            // variable), guide COSTIC 2018, p. 78. Circuit à débit variable pris ici comme l'émetteur
            // et son tronçon d'antenne.
            const tA = tronconVers[id], dpCircuit = T.dpEmetteur + ((tA && R.troncons[tA.id] && R.troncons[tA.id].dp) || 0);
            let kvs = Number(og.kvs) > 0 ? Number(og.kvs) : null, dpV;
            if (kvs) dpV = dpKv(qUn, kvs, prop.rho);
            else {
              dpV = dpCircuit * autoriteVisee / (1 - autoriteVisee);
              kvs = kvPour(qUn, dpV, prop.rho);
            }
            const a = dpV + dpCircuit > 0 ? dpV / (dpV + dpCircuit) : null;
            T.v2v = { kvs, kvsCalcule: !(Number(og.kvs) > 0), dp: dpV, dpCircuit, autorite: a };
            R.vannes2v.push(Object.assign({ terminal: id, nom: n.nom }, T.v2v));
            if (a != null && (a < AUTORITE_MIN - 1e-9 || a > AUTORITE_MAX + 1e-9))
              alerte("moyenne", `${n.nom || id} : autorité de la vanne 2 voies de ${fmt(a, 2)}, hors de 0,33 à 0,5 (guide COSTIC 2018, p. 25 et 78).`, id, "guide COSTIC 2018, p. 78");
            dpOrg = dpV;
          } else if (og.type === "v3v") {
            if (Number(og.kvs) > 0) dpOrg = dpKv(qUn, Number(og.kvs), prop.rho);
            else completer(`Vanne 3 voies sans Kvs, perte prise à 0 (${n.nom || id}).`);
          }
          T.dpOrgane = dpOrg;
          T.dpTerminal = T.dpEmetteur + dpOrg;
          T.cumul = cumul[id];
          T.besoin = cumul[id] + T.dpTerminal;
          R.terminaux[id] = T;
        }

        // Pompe : HMT donnée par le terminal le plus défavorisé.
        let crit = null;
        for (const id of terminaux) { const T = R.terminaux[id]; if (!T.vide && (crit == null || T.besoin > R.terminaux[crit].besoin)) crit = id; }
        const hmt = crit ? R.terminaux[crit].besoin : 0;
        const qPompe = (debits[reg][c.id] || 0) * (nombre(c.foisonnement, 1) > 0 && nombre(c.foisonnement, 1) <= 1 ? nombre(c.foisonnement, 1) : 1);
        if (nombre(c.foisonnement, 1) < 1) res.hypotheses.push(`${c.nom || c.id} : foisonnement de ${fmt(c.foisonnement, 2)} appliqué au seul débit de la pompe, saisi par l'ingénieur ; les tronçons sont dimensionnés au débit total (NF EN 12828+A1, § 4.3.1, demande d'examiner la diversité de la demande).`);
        R.circuits[c.id] = { id: c.id, nom: c.nom, mode: info.mode, regime: { depart: rg.depart, retour: rg.retour, dT: rg.dT, tMoy: rg.tMoy, fluide: prop.nature, rho: prop.rho, cp: prop.cp, nu: prop.nu },
          q: debits[reg][c.id] || 0, qPompe, hmt, hmtM: hmt / (prop.rho * G), critique: crit };
        if (crit) R.chemins[c.id] = chemin(R, tronconVers, crit, c.id);

        // Équilibrage au débit nominal : chaque terminal reçoit hmt - cumul ; l'excès sur son besoin
        // est dissipé d'abord par les organes d'équilibrage rencontrés depuis la pompe (la plus
        // petite marge des terminaux qu'ils alimentent), puis par l'organe terminal.
        const reste = {};
        for (const id of terminaux) if (!R.terminaux[id].vide) reste[id] = hmt - R.terminaux[id].besoin;
        const terminauxAval = {};
        for (let i = o.length - 1; i >= 0; i--) {
          const id = o[i];
          terminauxAval[id] = reste[id] != null ? [id] : [];
          for (const t of fils[id]) terminauxAval[id] = terminauxAval[id].concat(terminauxAval[t.vers]);
        }
        for (const id of o) {
          const t = tronconVers[id];
          if (!t || !R.troncons[t.id] || R.troncons[t.id].vide) continue;
          const tr = R.troncons[t.id];
          const ogs = tr.organes.filter(x => absorbe(x));
          if (!ogs.length) continue;
          const aval = terminauxAval[id];
          if (!aval.length) continue;
          const marge = Math.max(0, Math.min(...aval.map(x => reste[x])));
          for (const x of aval) reste[x] -= marge;
          // Une vanne d'équilibrage prend l'excès ; un régulateur seul le prend s'il n'y a pas de vanne.
          const vanne = ogs.find(x => x.type === "equilibrage"), regul = ogs.find(x => x.type === "regulateurDp");
          const porteur = vanne || regul;
          const dpTotal = porteur.dpOuvert + marge;
          const e = { troncon: t.id, circuit: c.id, type: porteur.type, nom: porteur.source.nom, q: tr.q, dpOuvert: porteur.dpOuvert, dpACreer: marge, dpTotal,
            kvReglage: kvPour(tr.q, dpTotal, prop.rho), kvs: Number(porteur.source.kvs) || null };
          if (vanne && !(Number(vanne.source.kvs) > 0)) e.sansKvs = true;
          R.equilibrage.push(e);
          if (regul) {
            // Consigne : pression différentielle nécessaire en aval du régulateur, au nominal (la
            // conduite du tronçon comprise, ses organes non).
            const consigne = (tr.dpLin + tr.dpSing) + Math.max(...aval.map(x => R.terminaux[x].besoin - cumul[t.vers]));
            const pl = regul.source.plage || [];
            const rr = { troncon: t.id, circuit: c.id, nom: regul.source.nom, consigne, plage: pl };
            R.regulateurs.push(rr);
            if (pl.length === 2 && (consigne < Number(pl[0]) * 1000 - 1e-6 || consigne > Number(pl[1]) * 1000 + 1e-6))
              alerte("moyenne", `Régulateur de pression différentielle du tronçon ${t.id} : consigne de ${fmt(consigne / 1000, 1)} kPa hors de sa plage (${fmt(pl[0], 0)} à ${fmt(pl[1], 0)} kPa).`, t.id);
          }
        }
        for (const id of terminaux) {
          const T = R.terminaux[id];
          if (T.vide) continue;
          T.exces = Math.max(0, reste[id]);
          T.disponible = hmt - T.cumul;
          const n = parId[id], og = n.organe || {};
          if (T.organe === "rt") {
            T.kvPrereglage = kvPour(T.qUnitaire, T.dpOrgane + T.exces, prop.rho);
          } else if (T.organe === "rta" || T.organe === "picv") {
            const dpVanne = T.dpOrgane + T.exces;
            T.dpVanne = dpVanne;
            if (Number(og.dpMax) > 0 && dpVanne > Number(og.dpMax) * 1000 + 1e-6)
              alerte("moyenne", `${n.nom || id} : ${fmt(dpVanne / 1000, 1)} kPa sur ${T.organe === "rta" ? "le robinet" : "la vanne"}, au-delà de sa pression maximale de ${fmt(og.dpMax, 0)} kPa (guide COSTIC 2018, p. 13).`, id, "guide COSTIC 2018, p. 13");
          } else if (T.exces > 0.01 * hmt + 100) {
            alerte("moyenne", `${n.nom || id} : ${fmt(T.exces / 1000, 1)} kPa en excès au débit nominal, sans organe pour les dissiper : prévoir un organe de réglage (vanne d'équilibrage, robinet à préréglage).`, id);
          }
        }
        // Pied de colonne sans organe d'équilibrage.
        if (p.collectif !== false) {
          for (const id of o) {
            const t = tronconVers[id];
            if (!t || !estColonne(t) || !R.troncons[t.id] || R.troncons[t.id].vide) continue;
            const parent = tronconVers[t.de];
            if (parent && estColonne(parent)) continue; // pas un pied
            const aOrgane = (t.organes || []).some(absorbe) || (parent && (parent.organes || []).some(absorbe));
            if (!aOrgane) alerte("moyenne", `Colonne du tronçon ${t.id} sans organe d'équilibrage en pied : exigé pour les réseaux collectifs (arrêté du 4 août 2021, art. 31, en neuf ; arrêté du 3 mai 2007 modifié, art. 23, en existant).`, t.id, "arrêté du 4 août 2021, art. 31");
          }
        }
      }
    }

    // Tubes retenus et volumes d'eau des réseaux (aller et retour).
    const systemeDe = (c, reg) => infosCircuit[c.id].mode === "reversible" ? "reversible" : reg;
    for (const c of circuits) {
      const info = infosCircuit[c.id];
      for (const reg of info.regs) {
        const sys = systemeDe(c, reg);
        if (info.mode === "reversible" && reg === "froid") continue; // un seul réseau
        res.volumes[sys] = res.volumes[sys] || { tuyauteries: 0, terminaux: 0, altMax: -Infinity, altMin: Infinity, circuits: [] };
        const V = res.volumes[sys];
        V.circuits.push(c.id);
        for (const id of ordre[c.id]) {
          const n = parId[id];
          V.altMax = Math.max(V.altMax, altitude(n)); V.altMin = Math.min(V.altMin, altitude(n));
          const t = tronconVers[id], ch = t && retenu[reg][t.id];
          if (ch) V.tuyauteries += Math.PI * Math.pow(ch.di / 1000, 2) / 4 * Math.max(0, nombre(t.longueur, 0)) * 2 * 1000;
          if ((n.type === "emetteur" || n.type === "groupe") && nombre(n.volume, 0) > 0)
            V.terminaux += nombre(n.volume, 0) * (n.type === "groupe" ? Math.max(1, nombre(n.nombre, 1)) : 1);
        }
        V.altRacine = Math.min(V.altRacine == null ? Infinity : V.altRacine, altitude(c));
      }
    }
    for (const reg of tousRegimes) {
      for (const [tid, ch] of Object.entries(retenu[reg])) {
        res.troncons[tid] = res.troncons[tid] || {};
        res.troncons[tid][reg] = { tube: ch.tube, di: ch.di, materiau: ch.mat, force: ch.force, dimensionne: ch.dimensionne };
      }
    }

    // Vases d'expansion, un par système (chaud, froid, réversible).
    for (const [sys, V] of Object.entries(res.volumes)) {
      res.vases[sys] = vase(sys, V, (p.vase || {})[sys] || {}, p, infosCircuit, circuits, res, alerte, completer);
    }
    return res;
  }

  /* Vase d'expansion à diaphragme ou à pompe, NF EN 12828+A1 (mai 2014), annexe D (informative).
     Pressions en bar relatifs ; le texte ajoute 1 pour passer en absolu (formules D.2, D.6, D.8). */
  function vase(sys, V, pv, p, infosCircuit, circuits, res, alerte, completer) {
    const out = { systeme: sys };
    const regsSys = sys === "reversible" ? ["froid", "chaud"] : [sys];
    // Températures extrêmes du système (départs des seuls circuits qu'il dessert).
    const departs = { chaud: [], froid: [] };
    for (const c of circuits) {
      if (!V.circuits.includes(c.id)) continue;
      for (const reg of infosCircuit[c.id].regs) departs[reg].push(infosCircuit[c.id].regimes[reg].depart);
    }
    let tMin = nombre(pv.tMin, null), tMax = nombre(pv.tMax, null);
    if (tMin == null) {
      tMin = sys === "chaud" ? 10 : Math.min(...departs.froid);
      completer(`Vase ${nomSysteme(sys)} : température la plus basse prise à ${fmt(tMin, 0)} °C (${sys === "chaud" ? "eau de remplissage" : "départ froid"}) : à confirmer.`);
    }
    if (tMax == null) {
      tMax = sys === "froid" ? 30 : Math.max(...departs.chaud);
      completer(`Vase ${nomSysteme(sys)} : température la plus haute prise à ${fmt(tMax, 0)} °C (${sys === "froid" ? "réseau à l'arrêt, local non refroidi" : "départ chaud"}) : à confirmer.`);
    }
    out.tMin = tMin; out.tMax = tMax;
    const fluide = sys === "froid" ? (p.fluideFroid || p.fluide) : p.fluide;
    let rhoMin, rhoMax, rhoFil;
    const tFil = nombre(pv.tRemplissage, tMin);
    if (fluide && fluide.nature === "autre") {
      rhoMin = Number(fluide.rhoMin); rhoMax = Number(fluide.rhoMax); rhoFil = rhoMin;
      if (!(rhoMin > 0 && rhoMax > 0)) { alerte("moyenne", `Vase ${nomSysteme(sys)} : masses volumiques du fluide saisi aux températures extrêmes à donner (fiche du fabricant) ; vase non calculé.`); out.nonCalcule = true; return out; }
    } else {
      rhoMin = eau(tMin).rho; rhoMax = eau(tMax).rho; rhoFil = eau(tFil).rho;
    }
    // Formule D.1 : e = 1 - rho(tmax) / rho(tmin).
    out.e = 1 - rhoMax / rhoMin;
    out.volumeTuyauteries = V.tuyauteries;
    out.volumeTerminaux = V.terminaux;
    out.volumeAutres = nombre(pv.volumeAutres, 0);
    if (pv.volumeAutres == null) completer(`Vase ${nomSysteme(sys)} : volume des générateurs, ballons et échangeurs non saisi, pris à 0 l.`);
    out.vSysteme = V.tuyauteries + V.terminaux + out.volumeAutres;
    out.vEx = out.vSysteme * out.e;
    // Pression statique : hauteur entre le raccordement du vase et le point le plus haut (D.1 c).
    const altVase = nombre(pv.altitude, V.altRacine);
    out.hst = Math.max(0, V.altMax - altVase);
    out.pst = out.hst * rhoMin * G / 1e5;
    // Pression de vapeur à la température maximale, en surpression (D.1 d) ; nulle sous 100 °C.
    out.pV = Math.max(0, pVapeur(tMax) - 1);
    // Pression minimale : pression statique + pression de vapeur + 0,2 bar recommandés (D.1 e).
    const p0Mini = out.pst + out.pV + 0.2;
    out.p0 = nombre(pv.p0, null) != null ? Number(pv.p0) : p0Mini;
    if (out.p0 < p0Mini - 1e-9) alerte("moyenne", `Vase ${nomSysteme(sys)} : pression de gonflage de ${fmt(out.p0, 2)} bar sous la pression statique + vapeur + 0,2 bar recommandés (${fmt(p0Mini, 2)} bar, NF EN 12828+A1, D.1 e).`, null, "NF EN 12828+A1, annexe D");
    // Pression finale : tarage de la soupape moins l'écart de fermeture (D.1 g, annexe E).
    out.psv = nombre(pv.psv, null);
    if (out.psv == null) { out.psv = 3; completer(`Vase ${nomSysteme(sys)} : tarage de la soupape de sécurité pris à 3 bar : à confirmer.`); }
    out.ecart = nombre(pv.ecartFermeture, null);
    if (out.ecart == null) { out.ecart = 0.5; completer(`Vase ${nomSysteme(sys)} : écart de fermeture de la soupape pris à 0,5 bar (soupapes marquées H, NF EN 12828+A1, E.4.6) : à confirmer selon la soupape.`); }
    out.pFin = out.psv - out.ecart;
    if (out.pFin <= out.p0) {
      alerte("haute", `Vase ${nomSysteme(sys)} : pression finale (${fmt(out.pFin, 2)} bar) sous la pression de gonflage (${fmt(out.p0, 2)} bar) : soupape à tarer plus haut ou pressurisation à revoir.`, null, "NF EN 12828+A1, annexe D");
      out.nonCalcule = true; return out;
    }
    out.type = pv.type === "pompe" ? "pompe" : "membrane";
    const f = (out.pFin + 1) / (out.pFin - out.p0);
    if (out.type === "pompe") {
      const eta = nombre(pv.rendement, null);
      if (!(eta > 0)) { alerte("moyenne", `Vase ${nomSysteme(sys)} à pompe ou compresseur : rendement d'utilisation à saisir (fabricant) ; vase non calculé.`); out.nonCalcule = true; return out; }
      out.vWr = Math.max(0.005 * out.vSysteme, 3);
      out.vN = (out.vEx + out.vWr) / eta; // D.3
      out.vNMin = out.vN;
      return out;
    }
    // Réserve d'eau (D.2 a) : 20 % du volume nominal jusqu'à 15 l, sinon 0,5 % du volume du
    // système, au moins 3 l. Formule D.2 : VN,min = (Vex + Vwr) (pfin + 1) / (pfin - p0).
    let vWr = Math.max(0.005 * out.vSysteme, 3), vN = (out.vEx + vWr) * f;
    if (vN <= 15 && 1 - 0.2 * f > 0) {
      const v2 = out.vEx * f / (1 - 0.2 * f);
      if (v2 <= 15) { vN = v2; vWr = 0.2 * v2; }
    }
    out.vWr = vWr; out.vNMin = vN;
    // Pression initiale (D.6) au moins égale à p0 + 0,3 bar (D.7) : sinon le volume augmente.
    // Le texte imprime "VN <= VN,min" en D.4 ; D.5 et D.7 montrent qu'il faut lire VN >= VN,min.
    const pIni = v => (out.pFin + 1) / (1 + out.vEx / v * (out.pFin + 1) / (out.p0 + 1)) - 1;
    const a = ((out.pFin + 1) / (out.p0 + 1.3) - 1) * (out.p0 + 1) / (out.pFin + 1);
    const vPourIni = a > 0 ? out.vEx / a : Infinity;
    out.vN = Math.max(vN, vPourIni);
    out.pIni = pIni(out.vN);
    out.contraintePIni = vPourIni > vN;
    // Pression de remplissage (D.8).
    const den = out.vN - out.vSysteme * (1 - rhoFil / rhoMin) - out.vWr;
    out.pFil = den > 0 ? out.vN * (out.p0 + 1) / den - 1 : null;
    out.tRemplissage = tFil;
    res.hypotheses.push(`Vase ${nomSysteme(sys)} : NF EN 12828+A1, annexe D ; la formule D.4 est imprimée "VN <= VN,min", lue comme VN >= VN,min (D.5 et D.7).`);
    if (sys !== "chaud") res.hypotheses.push(`Vase ${nomSysteme(sys)} : la NF EN 12828+A1 vise le chauffage ; sa méthode est appliquée par analogie à ${sys === "froid" ? "l'eau glacée" : "un réseau réversible"}.`);
    return out;
  }
  function nomSysteme(sys) { return sys === "chaud" ? "chaud" : sys === "froid" ? "eau glacée" : "réversible"; }

  /* Chemin de la pompe au terminal cible : une étape par tronçon, avec ses pertes (Pa). */
  function chemin(R, tronconVers, cible, racineId) {
    const etapes = [];
    let id = cible;
    while (tronconVers[id] && id !== racineId) {
      const t = tronconVers[id], r = R.troncons[t.id] || {};
      etapes.unshift({ troncon: t.id, q: r.q, tube: r.tube, di: r.di, v: r.v, R: r.R, longueur: r.longueur,
        lin: r.dpLin || 0, sing: r.dpSing || 0, organes: r.dpOrganes || 0, dp: r.dp || 0 });
      id = t.de;
    }
    const T = R.terminaux[cible];
    const tot = c => etapes.reduce((s, e) => s + e[c], 0);
    return { terminal: cible, etapes, lin: tot("lin"), sing: tot("sing"), organes: tot("organes"), terminalDp: T ? T.dpTerminal : 0,
      longueur: tot("longueur"), total: tot("dp") + (T ? T.dpTerminal : 0) };
  }

  function fmt(x, d) {
    if (x == null || !isFinite(x)) return "-";
    return Number(x).toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  const API = { G, PA_PAR_MMCE, EAU, P_SAT, RUGOSITE, MATERIAUX, VITESSES_LIMITES, vitesseLimite, ACCIDENTS, ORGANES_TERMINAUX, DEFAUTS, AUTORITE_MIN, AUTORITE_MAX,
    eau, pVapeur, proprietes, catalogue, vitesse, lambda, lineique, dpKv, kvPour, debitPuissance, calculer, chemin, fmt };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else racine.HYDRAULIQUE = API;
})(this);
