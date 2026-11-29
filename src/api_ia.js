/* Calculette Chauffage et eau glacée : pilotage par une IA, convention "b27-outil 1" de la
   Calculette Eau froide (docs/pilotage-ia.md de ce projet-là). Module sans dépendance ni accès au
   DOM, chargé par la page (script classique, global B27_IA) et par Node (require).
   Il décrit le réseau tel que la page l'enregistre, le complète, le passe au moteur
   (src/hydraulique.js, seule source des résultats), rend un résumé fait pour un agent, déclare les
   outils (window.B27, WebMCP, serveur MCP src/mcp_serveur.js). Le passage du réseau de la page au
   format du moteur (versMoteur) est aussi celui de la page : un agent et l'utilisateur obtiennent
   le même calcul. */
(function (racine) {
  "use strict";
  const enNode = typeof module !== "undefined" && module.exports;
  const HY = (racine && racine.HYDRAULIQUE) || (enNode ? require("./hydraulique.js") : null);
  const C = (racine && racine.PILOTAGE_IA) || (enNode ? require("./pilotage_ia.js") : null);   // partie commune du pilotage par une IA

  const CONVENTION = C.CONVENTION;
  const OUTIL = {
    id: "calculette-chauffage-eau-glacee",
    nom: "Calculette Chauffage et eau glacée",
    version: "1",
    url: "https://mamalric.github.io/calculette-chauffage-eau-glacee/",
    description: "Dimensionnement des réseaux hydrauliques fermés bitubes de chauffage et d'eau glacée, du départ de chaque circuit aux émetteurs, en arborescence et au débit nominal : débits (NF DTU 65.16 P1-1, § 6.1.5.1), diamètres au plus près de 10 mmCE/m sans dépasser 15 (guide RAGE Circuits hydrauliques 2015, § 4.2 ; guide COSTIC 2018), pertes de charge par Colebrook aller et retour, hauteur manométrique de chaque pompe, réglages d'équilibrage, vannes 2 voies, deux régimes sur un même tracé (réversible 2 tubes, 4 tubes) et vase d'expansion (NF EN 12828+A1, annexe D).",
    avertissement: "Outil d'aide au dimensionnement à usage professionnel : il ne remplace pas le jugement de l'ingénieur, qui vérifie les hypothèses et signe la note. Hors de l'outil : réseaux maillés, monotubes, au-delà de 105 °C, simulation à charge partielle, local technique (bouteille, tampon), isolation."
  };
  const P = "chauffage_eau_glacee_";

  const arr = (x, d = 3) => x == null || !isFinite(x) ? null : Math.round(x * Math.pow(10, d)) / Math.pow(10, d);
  const copie = x => JSON.parse(JSON.stringify(x == null ? {} : x));
  const num = x => x != null && x !== "" && isFinite(Number(x));
  const MMCE = HY ? HY.PA_PAR_MMCE : 9.81;
  const lh = q => q * 3.6e6, kPa = p => p / 1000;

  const MODES = { chauffage: "chauffage", eauglacee: "eau glacée", reversible: "réversible 2 tubes (mêmes tubes, plus grand diamètre des deux régimes)", "4tubes": "4 tubes (deux réseaux sur le même tracé)" };
  const GENRES = { radiateur: "radiateur", ventilo: "ventilo-convecteur", plancher: "plancher chauffant ou rafraîchissant", batterie: "batterie de CTA", autre: "autre émetteur" };
  const ORGANES = { aucun: "aucun", rt: "robinet ou vanne à préréglage (kvMax)", rta: "robinet auto-équilibrant (dpMin, dpMax)", picv: "vanne indépendante de la pression (dpMin, dpMax)", v2v: "vanne 2 voies de régulation (kvs, sinon calculé pour une autorité de 0,5)", v3v: "vanne 3 voies (kvs)" };
  const ORG_T = { equilibrage: "vanne d'équilibrage (kvs)", regulateurDp: "régulateur de pression différentielle (dpOuvert en kPa, plage [min, max] en kPa)", kv: "organe à Kv (kv) ou à perte connue (dp en kPa au débit qRef en l/h) : générateur, échangeur" };
  const SOURCES = [
    "NF EN 12828+A1 (mai 2014) : domaine (§ 1, 105 °C) et vase d'expansion (annexe D)",
    "NF DTU 65.16 P1-1 (juin 2017), § 6.1.5.1 : débit q = P / (rho cp dT)",
    "NF EN 15316-3 (juin 2017), formule 21 : forfait des pertes singulières",
    "Guide RAGE Circuits hydrauliques, composants et règles de conception (septembre 2015), § 4.2 : 10 mmCE/m sans dépasser 15, vitesses limites contre le bruit (figure 4-1)",
    "Guide COSTIC L'intelligence hydraulique (2018) : 15 mmCE/m au plus, 0,2 m/s au moins (p. 79), coefficients des accidents (p. 86), autorité des vannes 2 voies (p. 25 et 78)",
    "Guide Caleffi Les pertes de charge dans les conduites d'eau (2006), § 2.4 : rugosité par matériau",
    "NF DTU 60.11 P1-1 (août 2013), tableaux 4 à 11, et NF DTU 61.1 P7 (décembre 2008), tableau A.2 : diamètres des tubes",
    "Arrêté du 4 août 2021, art. 31 : organe d'équilibrage en pied de colonne",
    "NIST Chemistry WebBook, SRD 69 (IAPWS-95) : propriétés de l'eau"
  ];
  // Valeurs par défaut : celles du moteur, et le matériau par défaut de la page (acier NF EN 10255 série moyenne)
  const DEF = () => ({ materiau: "acier", jCible: HY.DEFAUTS.jCible, jMax: HY.DEFAUTS.jMax, vMin: HY.DEFAUTS.vMin, fcomp: HY.DEFAUTS.fcomp,
    regimes: copie(HY.DEFAUTS.regimes), fluide: { nature: "eau" } });

  /* ------------------------------------------------------------------ format du réseau
     Celui que la page enregistre (bouton Enregistrer) : départs de circuit ("source"), nœuds,
     émetteurs et groupes ("groupe", seul = true pour un émetteur), tronçons du départ vers les
     émetteurs. */
  function schema() {
    const mats = HY ? Object.keys(HY.MATERIAUX) : [];
    const puiss = { type: ["object", "number"], description: "Puissance au régime nominal en W : { chaud, froid } (un nombre vaut pour le seul régime chaud). Pour un groupe, celle d'une unité.", properties: { chaud: { type: "number", minimum: 0 }, froid: { type: "number", minimum: 0 } } };
    return {
      type: "object",
      description: "Réseau bitube en arbre, de chaque départ de circuit (type source, avec sa pompe) jusqu'aux émetteurs (type groupe), par des nœuds (type noeud). Un tronçon va de son nœud \"de\" (côté pompe) à son nœud \"vers\" (côté émetteur) ; il porte l'aller et le retour, sa longueur se donne une fois. Les coordonnées x et y sont facultatives : la page dispose le synoptique elle-même.",
      required: ["noeuds", "troncons"],
      properties: {
        projet: { type: "string", description: "Nom de l'affaire." },
        parametres: {
          type: "object", description: "Paramètres du projet ; chaque valeur absente prend sa valeur par défaut, listée dans completions.",
          properties: {
            regimes: { type: "object", description: "Régimes de température au débit nominal, en °C : chaud 70/50 et froid 7/12 par défaut.", properties: {
              chaud: { type: "object", properties: { depart: { type: "number" }, retour: { type: "number" } } },
              froid: { type: "object", properties: { depart: { type: "number" }, retour: { type: "number" } } } } },
            fluide: { type: "object", description: "{ nature: \"eau\" } (propriétés selon la température, tables du NIST) ou { nature: \"autre\", nom, rho (kg/m3), cp (kJ/(kg.K)), nu_mm2s (mm2/s), rhoMin et rhoMax (kg/m3 aux températures haute et basse, pour le vase) } d'après la fiche du fabricant (eau glycolée).",
              properties: { nature: { type: "string", enum: ["eau", "autre"] }, nom: { type: "string" }, rho: { type: "number" }, cp: { type: "number" }, nu_mm2s: { type: "number" }, rhoMin: { type: "number" }, rhoMax: { type: "number" } } },
            fluideFroid: { type: "object", description: "Fluide du régime froid s'il diffère (même forme que fluide)." },
            materiau: { type: "string", enum: mats, default: "acier", description: "Matériau par défaut des tronçons (voir chauffage_eau_glacee_catalogue : séries de tubes, sources, rugosités)." },
            jCible: { type: "number", minimum: 0, description: "Perte de charge linéique visée en Pa/m (98,1 = 10 mmCE/m, guide RAGE 2015, § 4.2) ; 0 : le plus petit tube sous jMax." },
            jMax: { type: "number", exclusiveMinimum: 0, description: "Perte de charge linéique maximale en Pa/m (147,15 = 15 mmCE/m, guide RAGE 2015 et guide COSTIC 2018, p. 79)." },
            vMin: { type: "number", minimum: 0, description: "Vitesse sous laquelle une alerte est levée, en m/s (0,2, guide COSTIC 2018, p. 79)." },
            vMax: { type: "number", minimum: 0, description: "Vitesse maximale imposée en m/s, choix de l'ingénieur (0 ou absent : aucune ; les vitesses limites contre le bruit restent en alerte)." },
            fcomp: { type: "number", minimum: 0, description: "Forfait des pertes singulières, en fraction des pertes linéaires (0,3, NF EN 15316-3, formule 21) ; un tronçon qui porte zeta ne l'utilise pas." },
            rugosite: { type: "number", exclusiveMinimum: 0, description: "Rugosité en mm imposée à tous les tubes (réseau existant entartré : 0,2 à 1 mm, guide Caleffi 2006, § 2.4) ; absente, celle de chaque matériau." },
            autorite: { type: "number", description: "Autorité visée des vannes 2 voies dont le Kvs n'est pas donné (0,5, guide COSTIC 2018, p. 78)." },
            etages: { type: "array", description: "Niveaux du bas vers le haut ; l'indice sert de champ etage aux nœuds.", items: { type: "object", required: ["nom", "altitude"], properties: { nom: { type: "string" }, altitude: { type: "number", description: "Altitude du plancher en m." } } } },
            vase: { type: "object", description: "Données du vase par système (chaud, froid, reversible) : { psv (bar, tarage de la soupape), volumeAutres (l, générateurs et ballons), altitude (m), tMin, tMax (°C), type (membrane), ecartFermeture (bar) } ; absentes, valeurs par défaut listées dans completions." }
          }
        },
        noeuds: {
          type: "array",
          items: { type: "object", required: ["id", "type"], properties: {
            id: { type: "string" }, nom: { type: "string" },
            type: { type: "string", enum: ["source", "noeud", "groupe"], description: "source : départ de circuit et sa pompe ; noeud : piquage, coude ou pied de colonne ; groupe : émetteur (seul = true) ou groupe d'émetteurs identiques (logement, zone)." },
            etage: { type: "integer", minimum: 0, default: 0, description: "Indice du niveau dans parametres.etages." },
            hauteur: { type: "number", description: "Hauteur au-dessus du plancher du niveau, en m." },
            mode: { type: "string", enum: Object.keys(MODES), default: "chauffage", description: "Départ de circuit : chauffage, eauglacee, reversible (2 tubes, plus grand diamètre des deux régimes) ou 4tubes (deux réseaux sur le même tracé)." },
            foisonnement: { type: "number", minimum: 0, maximum: 1, description: "Départ de circuit : coefficient appliqué au seul débit de la pompe, choix de l'ingénieur (NF EN 12828+A1, § 4.3.1)." },
            seul: { type: "boolean", default: false, description: "Groupe : true pour un émetteur seul (radiateur, ventilo-convecteur, batterie), false pour un groupe d'émetteurs." },
            genre: { type: "string", enum: Object.keys(GENRES), description: "Émetteur : genre (affichage)." },
            nombre: { type: "integer", minimum: 1, default: 1, description: "Groupe : nombre d'unités identiques desservies à ce point." },
            puissance: puiss,
            debit: { type: ["object", "number"], description: "Débit imposé en l/h ({ chaud, froid }), à la place de la puissance." },
            dpEmetteur: { type: ["object", "number"], description: "Émetteur : perte de charge à son débit nominal, en kPa (fiche du fabricant) ; { chaud, froid } si elle diffère." },
            dpAntenne: { type: ["object", "number"], description: "Groupe : perte de charge de son point de raccordement à son émetteur le plus défavorisé, émetteur compris, en kPa." },
            volume: { type: "number", minimum: 0, description: "Eau contenue dans l'émetteur ou dans une unité du groupe, en l (vase d'expansion)." },
            organe: { type: "object", description: "Organe terminal : { type, kvMax (rt, m3/h), dpMin et dpMax (rta, picv, kPa), kvs (v2v, v3v, m3/h) }.", properties: {
              type: { type: "string", enum: Object.keys(ORGANES), default: "aucun" }, kvMax: { type: "number" }, dpMin: { type: "number" }, dpMax: { type: "number" }, kvs: { type: "number" } } },
            x: { type: "number" }, y: { type: "number" }
          } }
        },
        troncons: {
          type: "array",
          items: { type: "object", required: ["de", "vers", "longueur"], properties: {
            id: { type: "string", description: "Identifiant ; T1, T2... par défaut." },
            de: { type: "string", description: "Nœud côté pompe." },
            vers: { type: "string", description: "Nœud côté émetteur." },
            longueur: { type: "number", minimum: 0, description: "Longueur du tronçon en m, une fois : l'outil compte l'aller et le retour." },
            materiau: { type: "string", enum: mats, description: "Matériau du tronçon ; absent, parametres.materiau." },
            diForce: { type: "number", description: "Diamètre intérieur imposé en mm (un tube de la série, voir le catalogue) ; absent, choisi par l'outil." },
            zeta: { type: "number", minimum: 0, description: "Somme des coefficients des accidents du tronçon, aller et retour confondus (guide COSTIC 2018, p. 86) ; absent, forfait parametres.fcomp." },
            sousSol: { type: "boolean", description: "Pose en sous-sol (vitesse limite contre le bruit des gros tubes acier, guide RAGE 2015, figure 4-1) ; en étage par défaut." },
            organes: { type: "array", description: "Organes du tronçon, à leur ouverture maximale.", items: { type: "object", required: ["type"], properties: {
              type: { type: "string", enum: Object.keys(ORG_T) }, nom: { type: "string" }, kvs: { type: "number" }, kv: { type: "number" }, dp: { type: "number" }, qRef: { type: "number" },
              dpOuvert: { type: "number" }, plage: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 } } } }
          } }
        }
      }
    };
  }

  function niveauxDefaut(n) {
    const e = [];
    for (let i = 0; i < n; i++) e.push({ nom: i === 0 ? "RDC" : "R+" + i, altitude: 3 * i });
    return e;
  }

  function completer(entree) {
    const r = copie(entree), erreurs = [], ajouts = [];
    delete r.format;
    const p0 = (entree && entree.parametres) || {}, D0 = DEF();
    const p = r.parametres = Object.assign({}, D0, r.parametres || {});
    for (const k of ["materiau", "jCible", "jMax", "vMin", "fcomp", "regimes", "fluide"]) if (p0[k] == null) ajouts.push(`parametres.${k} = ${JSON.stringify(D0[k])} (valeur par défaut)`);
    p.regimes = p.regimes || {};
    for (const g of ["chaud", "froid"]) {
      const x = p.regimes[g] = Object.assign({}, p.regimes[g] || {});
      for (const k of ["depart", "retour"]) if (!num(x[k])) { x[k] = D0.regimes[g][k]; ajouts.push(`parametres.regimes.${g}.${k} = ${x[k]} °C (valeur par défaut)`); }
    }
    if (HY && !HY.MATERIAUX[p.materiau] && !(p.materiau === "perso" && Array.isArray(p.tubesPerso))) erreurs.push(`parametres.materiau "${p.materiau}" inconnu (${Object.keys(HY.MATERIAUX).join(", ")}).`);
    if (p.fluide && p.fluide.nature === "autre" && !(num(p.fluide.rho) && num(p.fluide.nu_mm2s))) erreurs.push("parametres.fluide autre : rho (kg/m3) et nu_mm2s (mm2/s) à donner d'après la fiche du fabricant.");
    if (!Array.isArray(r.noeuds)) { erreurs.push("noeuds doit être une liste."); r.noeuds = []; }
    if (!Array.isArray(r.troncons)) { erreurs.push("troncons doit être une liste."); r.troncons = []; }
    const nEt = Math.max(1, ...r.noeuds.map(n => Number.isInteger(Number(n.etage)) ? Number(n.etage) + 1 : 1));
    if (!Array.isArray(p.etages) || !p.etages.length) { p.etages = niveauxDefaut(nEt); ajouts.push(`parametres.etages : ${p.etages.map(e => e.nom).join(", ")} (niveaux par défaut, 3 m d'écart)`); }

    const ids = new Set();
    r.noeuds.forEach((n, i) => {
      if (n.id == null || n.id === "") { n.id = "N" + (i + 1); ajouts.push(`nœud ${i + 1} sans id : ${n.id}`); }
      n.id = String(n.id);
      if (ids.has(n.id)) erreurs.push(`Deux nœuds portent l'id ${n.id}.`); ids.add(n.id);
      if (!["source", "noeud", "groupe"].includes(n.type)) erreurs.push(`Nœud ${n.id} : type "${n.type}" inconnu (source, noeud ou groupe).`);
      n.etage = Number.isInteger(Number(n.etage)) ? Number(n.etage) : 0;
      if (n.etage < 0 || n.etage >= p.etages.length) erreurs.push(`Nœud ${n.id} : etage ${n.etage} hors des ${p.etages.length} niveaux de parametres.etages.`);
      n.hauteur = Number(n.hauteur) || 0;
      if (n.nom == null) n.nom = n.type === "groupe" ? n.id : n.type === "source" ? "Circuit " + n.id : "";
      if (n.type === "source") {
        if (n.mode == null) { n.mode = "chauffage"; ajouts.push(`circuit ${n.id} : mode chauffage (par défaut)`); }
        if (!MODES[n.mode]) erreurs.push(`Circuit ${n.id} : mode "${n.mode}" inconnu (${Object.keys(MODES).join(", ")}).`);
      }
      if (n.type !== "groupe") return;
      n.seul = !!n.seul;
      if (typeof n.puissance === "number") { n.puissance = { chaud: n.puissance }; ajouts.push(`${n.id} : puissance donnée en nombre, prise pour le régime chaud`); }
      if (typeof n.debit === "number") { n.debit = { chaud: n.debit }; ajouts.push(`${n.id} : débit donné en nombre, pris pour le régime chaud`); }
      const a = o => o && typeof o === "object" && Object.values(o).some(v => Number(v) > 0);
      if (!a(n.puissance) && !a(n.debit)) erreurs.push(`${n.seul ? "Émetteur" : "Groupe"} ${n.id} : puissance (W) ou débit (l/h) manquant.`);
      if (!n.seul) n.nombre = Math.max(1, Math.round(Number(n.nombre) || 1));
      if (n.genre != null && !GENRES[n.genre]) erreurs.push(`Émetteur ${n.id} : genre "${n.genre}" inconnu (${Object.keys(GENRES).join(", ")}).`);
      if (n.organe == null) { n.organe = { type: "aucun" }; ajouts.push(`${n.id} : aucun organe terminal (par défaut)`); }
      if (!ORGANES[n.organe.type]) erreurs.push(`${n.id} : organe terminal "${n.organe.type}" inconnu (${Object.keys(ORGANES).join(", ")}).`);
    });
    if (!r.noeuds.some(n => n.type === "source")) erreurs.push("Aucun départ de circuit (nœud de type source) : poser le départ de chaque circuit, avec sa pompe.");

    const tr = new Set(), parent = {};
    r.troncons.forEach((t, i) => {
      if (t.id == null || t.id === "") { let k = i + 1; while (r.troncons.some(u => u.id === "T" + k) || tr.has("T" + k)) k++; t.id = "T" + k; }
      t.id = String(t.id);
      if (tr.has(t.id)) erreurs.push(`Deux tronçons portent l'id ${t.id}.`); tr.add(t.id);
      t.de = String(t.de); t.vers = String(t.vers);
      if (!ids.has(t.de) || !ids.has(t.vers)) erreurs.push(`Tronçon ${t.id} : nœud ${!ids.has(t.de) ? t.de : t.vers} introuvable.`);
      if (parent[t.vers]) erreurs.push(`Nœud ${t.vers} : deux tronçons y arrivent (${parent[t.vers]} et ${t.id}) ; le réseau est un arbre, de chaque départ vers les émetteurs.`);
      parent[t.vers] = t.id;
      if (!(Number(t.longueur) >= 0) || t.longueur === "" || t.longueur == null) erreurs.push(`Tronçon ${t.id} : longueur (m) manquante ou invalide.`);
      if (t.materiau != null && HY && !HY.MATERIAUX[t.materiau]) erreurs.push(`Tronçon ${t.id} : matériau "${t.materiau}" inconnu (${Object.keys(HY.MATERIAUX).join(", ")}).`);
      for (const o of t.organes || []) if (!ORG_T[o.type]) erreurs.push(`Tronçon ${t.id} : organe "${o.type}" inconnu (${Object.keys(ORG_T).join(", ")}).`);
    });
    for (const n of r.noeuds) if (n.type === "source" && parent[n.id]) erreurs.push(`Départ ${n.id} : il est au départ du réseau, aucun tronçon n'y arrive par "vers".`);
    return { reseau: r, erreurs, ajouts };
  }

  /* ------------------------------------------------------------------ passage au moteur
     Commun à la page et aux agents : types du moteur (circuit, noeud, emetteur, groupe), le reste
     ne change pas. */
  function versMoteur(r) {
    const c = copie(r);
    for (const n of c.noeuds || []) {
      if (n.type === "source") n.type = "circuit";
      else if (n.type === "groupe") n.type = n.seul ? "emetteur" : "groupe";
    }
    return c;
  }

  /* ------------------------------------------------------------------ résumé pour un agent */
  function resume(r, res, complement) {
    const parId = Object.fromEntries((r.noeuds || []).map(n => [n.id, n]));
    const nomDe = id => (parId[id] && (parId[id].nom || id)) || id;
    const erreurs = [...(complement.erreurs || []), ...((res && res.erreurs) || [])];
    const alertes = ((res && res.alertes) || []).map(a => ({ niveau: a.niveau, texte: a.texte, source: a.source || null, ...(a.cible ? { cible: a.cible } : {}) }));
    const regimes = erreurs.length || !res ? {} : res.regimes || {};
    const circuits = [];
    for (const [reg, R] of Object.entries(regimes)) for (const c of Object.values(R.circuits || {})) {
      circuits.push({ id: c.id, nom: c.nom || c.id, regime: reg, mode: c.mode, depart_c: c.regime.depart, retour_c: c.regime.retour,
        q_m3h: arr(c.q * 3600, 3), q_pompe_m3h: arr(c.qPompe * 3600, 3), hmt_kpa: arr(kPa(c.hmt), 2), hmt_mce: arr(c.hmtM, 2),
        terminal_critique: c.critique || null, terminal_critique_nom: c.critique ? nomDe(c.critique) : null });
    }
    const avecDebit = circuits.filter(c => c.q_m3h > 0);
    const hautes = alertes.filter(a => a.niveau === "haute"), moyennes = alertes.filter(a => a.niveau === "moyenne");
    const conforme = !erreurs.length && avecDebit.length > 0 && !hautes.length;
    const troncons = [], terminaux = [], equilibrage = [], regulateurs = [], vannes2v = [];
    for (const [reg, R] of Object.entries(regimes)) {
      for (const t of r.troncons) {
        const x = R.troncons[t.id];
        if (!x || x.vide) continue;
        troncons.push({ id: t.id, regime: reg, de: t.de, vers: t.vers, de_nom: nomDe(t.de), vers_nom: nomDe(t.vers), q_lh: arr(lh(x.q), 1),
          materiau: x.materiau, tube: x.tube, di_mm: arr(x.di, 1), impose: !!x.force, dimensionne_par: x.dimensionne || reg,
          v_ms: arr(x.v, 3), v_limite_bruit_ms: x.vLimite != null ? x.vLimite : null, j_mmce_m: arr(x.R / MMCE, 2), j_pa_m: arr(x.R, 1), rugosite_mm: x.k,
          longueur_m: arr(x.longueur, 2), dp_lin_kpa: arr(kPa(x.dpLin), 3), dp_sing_kpa: arr(kPa(x.dpSing), 3), sing_au_forfait: !!x.singAuForfait,
          dp_organes_kpa: arr(kPa(x.dpOrganes || 0), 3), dp_kpa: arr(kPa(x.dp), 3) });
      }
      for (const T of Object.values(R.terminaux || {})) {
        if (T.vide) continue;
        terminaux.push({ id: T.id, regime: reg, nom: T.nom || T.id, type: T.type, nombre: T.nombre, q_lh: arr(lh(T.q), 1), q_unitaire_lh: arr(lh(T.qUnitaire), 1),
          dp_emetteur_kpa: arr(kPa(T.dpEmetteur), 2), organe: T.organe, dp_organe_kpa: arr(kPa(T.dpOrgane), 2), pression_disponible_kpa: arr(kPa(T.disponible), 2),
          exces_kpa: arr(kPa(T.exces), 2), ...(T.kvPrereglage ? { kv_prereglage: arr(T.kvPrereglage, 3) } : {}), ...(T.dpVanne != null ? { dp_vanne_kpa: arr(kPa(T.dpVanne), 2) } : {}) });
      }
      for (const e of R.equilibrage || []) equilibrage.push({ regime: reg, troncon: e.troncon, nom: e.nom || null, type: e.type, q_lh: arr(lh(e.q), 1),
        dp_ouvert_kpa: arr(kPa(e.dpOuvert), 2), dp_a_creer_kpa: arr(kPa(e.dpACreer), 2), kv_reglage: arr(e.kvReglage, 3), kvs: e.kvs });
      for (const x of R.regulateurs || []) regulateurs.push({ regime: reg, troncon: x.troncon, nom: x.nom || null, consigne_kpa: arr(kPa(x.consigne), 2), plage_kpa: x.plage || null });
      for (const v of R.vannes2v || []) vannes2v.push({ regime: reg, terminal: v.terminal, nom: v.nom || null, kvs: arr(v.kvs, 3), kvs_calcule: !!v.kvsCalcule, autorite: arr(v.autorite, 3) });
    }
    const vases = erreurs.length || !res ? [] : Object.values(res.vases || {}).map(v => v.nonCalcule ? { systeme: v.systeme, calcule: false }
      : { systeme: v.systeme, calcule: true, volume_installation_l: arr(v.vSysteme, 1), t_min_c: v.tMin, t_max_c: v.tMax, dilatation_e: arr(v.e, 5),
        volume_expansion_l: arr(v.vEx, 2), reserve_l: arr(v.vWr, 2), p0_bar: arr(v.p0, 3), pfin_bar: arr(v.pFin, 3), pini_bar: arr(v.pIni, 3), vn_min_l: arr(v.vNMin, 2), vn_l: arr(v.vN, 2), psv_bar: v.psv });
    return {
      outil: P.slice(0, -1),
      textes_reference: SOURCES,
      conforme,
      verdict: erreurs.length ? `Réseau incomplet ou invalide : ${erreurs.length} erreur${erreurs.length > 1 ? "s" : ""} à corriger.`
        : !avecDebit.length ? "Aucun émetteur relié à un départ de circuit : pas de débit."
        : hautes.length ? `À reprendre : ${hautes.length} alerte${hautes.length > 1 ? "s" : ""} haute${hautes.length > 1 ? "s" : ""} (voir alertes).`
        : `Réseau dimensionné${moyennes.length ? `, avec ${moyennes.length} point${moyennes.length > 1 ? "s" : ""} d'attention` : ""} : ${avecDebit.map(c => `${c.nom} (${c.regime}) ${c.q_pompe_m3h} m3/h sous ${c.hmt_kpa} kPa`).join(" ; ")}.`,
      circuits, troncons, terminaux, equilibrage, regulateurs, vannes_2_voies: vannes2v, vases,
      alertes, erreurs,
      hypotheses: (res && res.hypotheses) || [],
      completions: [...(complement.ajouts || []), ...((res && res.completions) || [])]
    };
  }

  function calculer(entree) {
    if (!HY) throw new Error("Moteur hydraulique absent (src/hydraulique.js).");
    const c = completer(entree);
    if (c.erreurs.length) return { reseau: c.reseau, resultat: null, resume: resume(c.reseau, null, c) };
    const res = HY.calculer(versMoteur(c.reseau));
    return { reseau: c.reseau, resultat: res, resume: resume(c.reseau, res, c) };
  }

  /* Les radiateurs du petit collectif R+3 de l'exemple de la page, sans coordonnées. */
  function exemple() {
    const r = {
      projet: "Exemple, radiateurs d'un petit collectif R+3",
      parametres: { materiau: "acier", jCible: HY.DEFAUTS.jCible, jMax: HY.DEFAUTS.jMax, vMin: 0.2, fcomp: 0.3, regimes: { chaud: { depart: 70, retour: 50 }, froid: { depart: 7, retour: 12 } },
        fluide: { nature: "eau" }, etages: [{ nom: "RDC", altitude: 0 }, { nom: "R+1", altitude: 3 }, { nom: "R+2", altitude: 6 }, { nom: "R+3", altitude: 9 }], vase: {} },
      noeuds: [{ id: "C", nom: "Radiateurs logements", type: "source", mode: "chauffage", etage: 0 }, { id: "N1", nom: "Pied de colonne", type: "noeud", etage: 0 }],
      troncons: [{ id: "T1", de: "C", vers: "N1", longueur: 15 }, { id: "T2", de: "N1", vers: "N2", longueur: 3, organes: [{ type: "equilibrage", nom: "Vanne de pied de colonne", kvs: 4 }] },
        { id: "T3", de: "N2", vers: "N3", longueur: 3 }, { id: "T4", de: "N3", vers: "N4", longueur: 3 }]
    };
    for (let et = 1; et <= 3; et++) r.noeuds.push({ id: "N" + (et + 1), nom: "", type: "noeud", etage: et });
    const grp = (id, et, nom, P, nb) => ({ id, nom, type: "groupe", etage: et, nombre: nb, puissance: { chaud: P }, dpAntenne: 8, volume: 40, organe: { type: "rt", kvMax: 1 } });
    let n = 5, t = 5;
    for (let et = 1; et <= 3; et++) {
      const amont = "N" + (et + 1);
      r.noeuds.push(grp("N" + n, et, "T3", 4500, 2)); r.troncons.push({ id: "T" + t++, de: amont, vers: "N" + n++, longueur: 6 });
      r.noeuds.push(grp("N" + n, et, "T4", 6000, 1)); r.troncons.push({ id: "T" + t++, de: amont, vers: "N" + n++, longueur: 8 });
    }
    return r;
  }

  /* ------------------------------------------------------------------ catalogue */
  function catalogue() {
    return {
      textes_reference: SOURCES,
      modes: Object.entries(MODES).map(([id, nom]) => ({ id, nom })),
      regimes_defaut_c: HY.DEFAUTS.regimes,
      criteres_defaut: { j_cible_mmce_m: arr(HY.DEFAUTS.jCible / MMCE, 1), j_max_mmce_m: arr(HY.DEFAUTS.jMax / MMCE, 1), v_min_ms: HY.DEFAUTS.vMin, forfait_singulier: HY.DEFAUTS.fcomp,
        autorite_v2v: [HY.AUTORITE_MIN, HY.AUTORITE_MAX], temperature_max_c: HY.DEFAUTS.tMaxDomaine },
      materiaux: Object.entries(HY.MATERIAUX).map(([id, m]) => ({ id, nom: m.nom, source: m.source, rugosite_mm: m.k,
        tubes: HY.catalogue(id).map(t => ({ tube: t.tube, di_mm: t.di, ...(t.de ? { de_mm: t.de } : {}) })) })),
      emetteurs: Object.entries(GENRES).map(([id, nom]) => ({ id, nom })),
      organes_terminaux: Object.entries(ORGANES).map(([id, nom]) => ({ id, nom })),
      organes_troncon: Object.entries(ORG_T).map(([id, nom]) => ({ id, nom })),
      accidents_zeta: Object.entries(HY.ACCIDENTS).map(([id, a]) => ({ id, nom: a.nom, zeta: a.zeta })),
      accidents_source: "guide COSTIC L'intelligence hydraulique (2018), p. 86",
      vitesses_limites_bruit: { source: HY.VITESSES_LIMITES.source, acier_de_mm_sous_sol_etage: HY.VITESSES_LIMITES.acier, cuivre_de_mm_etage: HY.VITESSES_LIMITES.cuivre.map(x => [x[0], x[2]]) }
    };
  }

  /* ------------------------------------------------------------------ outils */
  const sansEntree = { type: "object", properties: {}, additionalProperties: false };
  function outils() {
    return [
      { name: P + "catalogue", title: "Catalogue des matériaux, organes et critères", lieu: "partout", lecture: true,
        description: "Rend les modes de circuit, les régimes et critères par défaut, les matériaux avec leurs séries de tubes (diamètres intérieurs et extérieurs, source, rugosité), les émetteurs, les organes terminaux et de tronçon et leurs champs, les coefficients des accidents (guide COSTIC 2018, p. 86) et les vitesses limites contre le bruit. À lire avant de saisir un réseau.",
        inputSchema: sansEntree, executer: () => catalogue() },
      { name: P + "exemple", title: "Exemple de réseau", lieu: "partout", lecture: true,
        description: "Rend un réseau complet (radiateurs d'un petit collectif R+3 : un circuit, une colonne avec sa vanne de pied, deux groupes de logements par niveau) au format attendu par chauffage_eau_glacee_calculer : modèle à recopier.",
        inputSchema: sansEntree, executer: () => exemple() },
      { name: P + "calculer", title: "Calculer un réseau de chauffage ou d'eau glacée", lieu: "partout", lecture: true,
        description: "Dimensionne un réseau bitube de chauffage ou d'eau glacée au débit nominal : débits des émetteurs, diamètres (au plus près de 10 mmCE/m sans dépasser 15), pertes de charge aller et retour, HMT de chaque pompe et terminal le plus défavorisé, réglages des organes d'équilibrage et préréglages, Kvs et autorité des vannes 2 voies, deux régimes sur un même tracé, vase d'expansion. Rend conforme, verdict, alertes citées, hypothèses et valeurs prises par défaut. Ne modifie rien.",
        inputSchema: { type: "object", required: ["reseau"], properties: { reseau: schema() } }, executer: a => calculer(a && a.reseau).resume }
    ];
  }
  function outilsPage() {
    return [
      { name: P + "lire", title: "Lire le réseau de la page", lieu: "page", lecture: true,
        description: "Rend le réseau affiché dans la page (celui que l'utilisateur a saisi) et le résumé de son calcul.", inputSchema: sansEntree },
      { name: P + "charger", title: "Charger un réseau dans la page", lieu: "page", lecture: false,
        description: "Remplace le réseau de la page par celui donné, dispose le synoptique s'il n'a pas de coordonnées, recalcule et rend le résumé. Le réseau remplacé reste récupérable par chauffage_eau_glacee_restaurer.",
        inputSchema: { type: "object", required: ["reseau"], properties: { reseau: schema() } } },
      { name: P + "restaurer", title: "Restaurer le réseau d'avant", lieu: "page", lecture: false,
        description: "Remet dans la page le réseau qu'avait remplacé le dernier chauffage_eau_glacee_charger.", inputSchema: sansEntree },
      { name: P + "note", title: "Note de calcul", lieu: "page", lecture: true,
        description: "Produit la note de calcul à la charte B27 (page de garde, hypothèses, synoptique, circuits et pompes, tronçons, émetteurs et réglages, vase, conclusion) pour le réseau de la page, à imprimer en PDF depuis le navigateur. Option affaire : champs de la page de garde (projet, lieu, phase, numero, reference, date, indice, moa, moaAdresse, archi, archiAdresse, etabli, verifie). L'indice ne change qu'à une nouvelle diffusion.",
        inputSchema: { type: "object", properties: {
          affaire: { type: "object", additionalProperties: { type: "string" }, description: "Champs de la page de garde à reprendre (ils restent enregistrés dans la page)." },
          sortie: { type: "string", enum: ["ouvrir", "telecharger", "html", "resume"], default: "ouvrir", description: "ouvrir : la note s'ouvre dans un nouvel onglet ; telecharger : fichier .html ; html : rend le HTML complet ; resume : titre, nom de fichier et sommaire seulement." } } } }
    ];
  }

  const publie = C.publie;   // forme publiée (b27-outil.json, tools/list), sans executer

  function description() {
    return {
      convention: CONVENTION, ...OUTIL,
      pages: [{ url: OUTIL.url + "index.html", titre: "Dimensionnement des réseaux de chauffage et d'eau glacée", api: "window.B27", webmcp: true }],
      moteurs: [
        { fichier: "src/api_ia.js", global: "B27_IA", node: "require('./src/api_ia.js')", role: "outils, schémas, passage au moteur, calcul et résumé" },
        { fichier: "src/pilotage_ia.js", global: "PILOTAGE_IA", node: "require('./src/pilotage_ia.js')", role: "partie commune du pilotage par une IA des outils B27 (window.B27, WebMCP, serveur MCP)" },
        { fichier: "src/hydraulique.js", global: "HYDRAULIQUE", node: "require('./src/hydraulique.js')", role: "moteur hydraulique : débits, diamètres, pertes de charge, pompes, équilibrage, vase" }
      ],
      mcp: { transport: "stdio", commande: "node src/mcp_serveur.js", versions: ["2026-07-28", "2025-11-25"] },
      outils: [...outils().map(publie), ...outilsPage().map(publie)]
    };
  }

  /* ------------------------------------------------------------------ dans la page
     Actions de la page (lire, charger, restaurer, note), window.B27 et WebMCP : partie commune
     (src/pilotage_ia.js). La page fournit reseau(), resultat(), installer(r, disposer), pret(),
     affaire(champs), note(), cle et versionTrace. */
  function actionsPage(page) {
    return C.actionsPage({ page, completer, cle: "reseau",
      // résumé du réseau de la page : même calcul qu'un agent (completer, puis versMoteur)
      resumer: (reseau, res, c) => {
        const x = calculer(reseau);
        if (c && c.ajouts) x.resume.completions = [...new Set([...c.ajouts, ...x.resume.completions])];
        return x.resume;
      },
      messages: { noteVide: () => ["Rien à mettre dans la note : chargez d'abord un réseau sans erreur, avec un émetteur relié à un départ de circuit."] } });
  }
  function brancherPage(page) {
    return C.brancherPage({
      outil: OUTIL, prefixe: P, cle: "reseau", decrire: description,
      outils: outils(), outilsPage: outilsPage(), actions: actionsPage(page),
      aide: "Calculette Chauffage et eau glacée pilotable : B27.outils() liste les outils, B27.appeler(nom, entree) en lance un ; raccourcis B27.catalogue(), B27.exemple(), B27.calculer(reseau), B27.charger(reseau), B27.lire(), B27.restaurer(), B27.note(). Description complète : B27.decrire() ou b27-outil.json à la racine du site.",
      raccourcis: { catalogue, exemple, calculer: reseau => calculer(reseau).resume }
    });
  }

  const API = { CONVENTION, OUTIL, SOURCES, schema, completer, versMoteur, resume, calculer, exemple, catalogue,
    outils, outilsPage, publie, description, actionsPage, brancherPage };
  if (enNode) module.exports = API;
  else racine.B27_IA = API;
})(typeof window !== "undefined" ? window : this);
