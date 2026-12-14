/* Calculette Chauffage et eau glacée : la page. Relie le synoptique (src/synoptique.js, repris de
   la Calculette Eau froide, avec l'aller et le retour en double trait), le moteur
   (src/hydraulique.js) et les panneaux. Le calcul se refait à chaque modification.
   Modèle de la page : celui du synoptique (source = départ de circuit, groupe seul = émetteur,
   groupe = groupe d'émetteurs, noeud), traduit pour le moteur par versMoteur(). */
(function () {
  "use strict";
  const HY = window.HYDRAULIQUE, fmt = HY.fmt, MMCE = HY.PA_PAR_MMCE;
  const CLE = "calculette_ch";
  const $ = id => document.getElementById(id);
  const message = CHARTE.message;
  const H = Synoptique.HAUTEUR_NIVEAU;
  const yNiv = i => -(i * H + H / 2);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const lh = q => q * 3.6e6;                      // m3/s -> l/h
  const kPa = p => p / 1000;

  const MODES = { chauffage: "Chauffage", eauglacee: "Eau glacée", reversible: "Réversible 2 tubes", "4tubes": "4 tubes (chaud et froid)" };
  const REGS = { chaud: "chaud", froid: "eau glacée" };
  const GENRES = { radiateur: "Radiateur", ventilo: "Ventilo-convecteur", plancher: "Plancher chauffant ou rafraîchissant", batterie: "Batterie de CTA", autre: "Autre émetteur" };
  const ORGANES = { aucun: "Aucun", rt: "Robinet ou vanne à préréglage", rta: "Robinet auto-équilibrant", picv: "Vanne indépendante de la pression", v2v: "Vanne 2 voies de régulation", v3v: "Vanne 3 voies" };
  const ORG_T = { equilibrage: "Vanne d'équilibrage", regulateurDp: "Régulateur de pression différentielle", kv: "Organe à Kv ou à perte connue (générateur, échangeur)" };

  /* ---------------- modèle */
  function vierge() {
    return {
      projet: "",
      parametres: { materiau: "acier", jCible: 10 * MMCE, jMax: 15 * MMCE, vMin: 0.2, fcomp: 0.3,
        regimes: { chaud: { depart: 70, retour: 50 }, froid: { depart: 7, retour: 12 } }, fluide: { nature: "eau" },
        etages: [{ nom: "RDC", altitude: 0 }, { nom: "R+1", altitude: 3 }], vase: {} },
      noeuds: [{ id: "C", nom: "Circuit 1", type: "source", mode: "chauffage", etage: 0, hauteur: 0, x: 0, y: yNiv(0) }],
      troncons: [], trace: Synoptique.VERSION_TRACE
    };
  }
  function exemple() {
    const r = vierge();
    r.projet = "Exemple, radiateurs d'un petit collectif R+3";
    r.parametres.etages = [{ nom: "RDC", altitude: 0 }, { nom: "R+1", altitude: 3 }, { nom: "R+2", altitude: 6 }, { nom: "R+3", altitude: 9 }];
    r.noeuds[0].nom = "Radiateurs logements";
    r.noeuds.push({ id: "N1", nom: "Pied de colonne", type: "noeud", etage: 0, hauteur: 0, x: 220, y: yNiv(0) });
    for (let et = 1; et <= 3; et++) r.noeuds.push({ id: "N" + (et + 1), nom: "", type: "noeud", etage: et, hauteur: 0, x: 220, y: yNiv(et) });
    r.troncons = [
      { id: "T1", de: "C", vers: "N1", longueur: 15 },
      { id: "T2", de: "N1", vers: "N2", longueur: 3, organes: [{ type: "equilibrage", nom: "Vanne de pied de colonne", kvs: 4 }] },
      { id: "T3", de: "N2", vers: "N3", longueur: 3 },
      { id: "T4", de: "N3", vers: "N4", longueur: 3 }
    ];
    const grp = (id, et, nom, P, nb, x) => ({ id, nom, type: "groupe", etage: et, hauteur: 0, nombre: nb, puissance: { chaud: P }, dpAntenne: 8, volume: 40, organe: { type: "rt", kvMax: 1 }, x, y: yNiv(et) });
    let n = 5, t = 5;
    for (let et = 1; et <= 3; et++) {
      const amont = "N" + (et + 1);
      r.noeuds.push(grp("N" + n, et, "T3", 4500, 2, 120)); r.troncons.push({ id: "T" + t++, de: amont, vers: "N" + n++, longueur: 6 });
      r.noeuds.push(grp("N" + n, et, "T4", 6000, 1, 320)); r.troncons.push({ id: "T" + t++, de: amont, vers: "N" + n++, longueur: 8 });
    }
    return r;
  }

  let reseau = charger() || vierge();
  let resultat = null;
  let regime = "chaud";
  function charger() { try { const s = localStorage.getItem(CLE); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function memoriser() { try { localStorage.setItem(CLE, JSON.stringify(reseau)); } catch (e) { /* stockage indisponible */ } }

  const parId = () => Object.fromEntries(reseau.noeuds.map(n => [n.id, n]));
  const noeud = id => reseau.noeuds.find(n => n.id === id);
  const amont = id => reseau.troncons.find(t => t.vers === id);
  const circuits = () => reseau.noeuds.filter(n => n.type === "source");
  function circuitDe(id) {
    const vus = new Set();
    let x = noeud(id);
    while (x && x.type !== "source" && !vus.has(x.id)) { vus.add(x.id); const t = amont(x.id); x = t ? noeud(t.de) : null; }
    return x && x.type === "source" ? x : null;
  }
  const regsMode = m => m === "eauglacee" ? ["froid"] : (m === "reversible" || m === "4tubes") ? ["chaud", "froid"] : ["chaud"];
  const regsDe = id => { const c = circuitDe(id); return c ? regsMode(c.mode) : ["chaud"]; };
  const nomNoeud = id => { const n = noeud(id); return n ? (n.nom || n.id) : id; };
  const estEmetteur = n => n.type === "groupe";

  /* Traduction pour le moteur : celle du module des outils (src/api_ia.js), pour qu'un agent et
     l'utilisateur obtiennent le même calcul. */
  const versMoteur = r => window.B27_IA.versMoteur(r);

  /* ---------------- synoptique */
  const RADIATEUR = `<rect x="2" y="4" width="20" height="15" rx="2"/><path d="M7 4v15M12 4v15M17 4v15"/>`;
  const syn = new Synoptique($("synoptique"), {
    reseau: () => reseau,
    modifie: () => recalculer(),
    selection: () => { panneau(); recalculer(false); },
    barre: document.querySelector(".outils"),
    coloration: () => colorer(),
    aide: $("aideMode"),
    nomGroupe: "groupe",
    lettreSource: "C",
    double: true,
    zones: () => [],
    pictogramme: () => RADIATEUR,
    message,
    resume: n => {
      const P = n.puissance || {}, regs = regsDe(n.id);
      const parts = regs.map(g => P[g] ? `${fmt(P[g] / 1000, 1)} kW ${g === "froid" ? "froid" : "chaud"}` : "").filter(Boolean);
      return parts.join(", ") || "puissance à saisir";
    },
    nouveauGroupe: n => {
      const k = reseau.noeuds.filter(x => x.type === "groupe" && !!x.seul === !!n.seul).length;
      if (n.seul) Object.assign(n, { nom: "Émetteur " + k, genre: "radiateur", puissance: {}, organe: { type: "rt" } });
      else Object.assign(n, { nom: "Groupe " + k, nombre: n.nombre || 1, puissance: {}, organe: { type: "aucun" } });
    },
    nouveauTroncon: (t, a, b) => {
      const dz = Math.abs(altitude(a) - altitude(b));
      t.longueur = dz > 0 ? Math.round(dz * 10) / 10 : 5;
    },
    etiquette: t => {
      const R = resultat && resultat.regimes[regime], r = R && R.troncons[t.id];
      if (!r || r.vide || !r.tube) return { lignes: [t.id], niveau: null };
      return { lignes: [`${t.id}  ${r.tube.replace(/ \(calibre.*\)/, "")}`, `${fmt(lh(r.q), 0)} l/h  ${fmt(r.v, 2)} m/s`], niveau: alerteDe(t.id) || "ok" };
    },
    critique: () => {
      if (affichage !== "critique" || !resultat || !resultat.regimes[regime]) return null;
      const R = resultat.regimes[regime], ts = new Set();
      let cible = null;
      for (const ch of Object.values(R.chemins || {})) { for (const e of ch.etapes) ts.add(e.troncon); cible = cible || ch.terminal; }
      return { troncons: ts, noeud: cible };
    },
    etatNoeud: n => {
      const R = resultat && resultat.regimes[regime];
      if (!R) return null;
      if (n.type === "source") { const c = R.circuits[n.id]; return c ? { niveau: null, texte: `${fmt(c.q * 3600, 2)} m³/h  ${fmt(kPa(c.hmt), 1)} kPa` } : null; }
      const T = R.terminaux[n.id];
      if (!T || T.vide) return n.type === "groupe" ? { niveau: "moyenne", texte: "débit nul" } : null;
      return { niveau: alerteDe(n.id), texte: `${fmt(lh(T.q), 0)} l/h` };
    }
  });
  function altitude(n) { const e = reseau.parametres.etages[n.etage || 0]; return (e ? Number(e.altitude) || 0 : 0) + (Number(n.hauteur) || 0); }
  function alerteDe(id) {
    if (!resultat) return null;
    const a = resultat.alertes.filter(x => x.cible === id);
    if (a.some(x => x.niveau === "haute")) return "haute";
    if (a.some(x => x.niveau === "moyenne")) return "moyenne";
    return null;
  }

  /* ---------------- calcul */
  function recalculer(sauver = true) {
    resultat = HY.calculer(versMoteur(reseau));
    const regs = Object.keys(resultat.regimes || {});
    if (regs.length && !regs.includes(regime)) regime = regs[0];
    $("vueRegime").hidden = regs.length < 2;
    $("choixRegime").value = regime;
    syn.dessiner();
    resultats();
    resultatSelection();
    if (sauver) memoriser();
  }
  $("choixRegime").addEventListener("change", e => { regime = e.target.value; syn.dessiner(); resultatSelection(); });

  /* ---------------- couleurs du synoptique */
  let affichage = "critique";
  try { affichage = localStorage.getItem("calculette_ch_affichage") || "critique"; } catch (e) { /* rien */ }
  $("affichage").value = affichage;
  if ($("affichage").value !== affichage) { affichage = "critique"; $("affichage").value = affichage; }
  $("affichage").addEventListener("change", () => {
    affichage = $("affichage").value;
    try { localStorage.setItem("calculette_ch_affichage", affichage); } catch (e) { /* rien */ }
    syn.dessiner();
  });
  function colorer() {
    const leg = $("legendeSyn"), R = resultat && resultat.regimes[regime];
    const base = `<span class="item-leg"><span class="pastille-leg" style="background:#c0392b"></span>aller</span><span class="item-leg"><span class="pastille-leg" style="background:#2b6cb0"></span>retour</span>`;
    if (affichage === "critique" || !R) { leg.innerHTML = base + (affichage === "critique" ? `<span class="item-leg"><span class="pastille-leg" style="background:var(--moyenne)"></span>chemin du terminal le plus défavorisé de chaque circuit</span>` : ""); return null; }
    const vt = {};
    let c;
    if (affichage === "materiau") {
      for (const t of reseau.troncons) { const r = R.troncons[t.id]; if (r && r.materiau) vt[t.id] = (HY.MATERIAUX[r.materiau] || { nom: "Tubes personnalisés" }).nom; }
      c = Synoptique.categories(vt);
    } else if (affichage === "diametre") {
      const di = {};
      for (const t of reseau.troncons) { const r = R.troncons[t.id]; if (r && r.tube) { const k = r.tube.replace(/ \(calibre.*\)/, ""); vt[t.id] = k; di[k] = r.di; } }
      c = Synoptique.gradue(vt, (a, b) => di[a] - di[b]);
    } else if (affichage === "vitesse") {
      for (const t of reseau.troncons) { const r = R.troncons[t.id]; if (r && r.v != null && !r.vide) vt[t.id] = r.v; }
      c = Synoptique.degrade(vt, v => fmt(v, 2) + " m/s");
    } else {
      for (const t of reseau.troncons) { const r = R.troncons[t.id]; if (r && r.R != null && !r.vide) vt[t.id] = r.R / MMCE; }
      c = Synoptique.degrade(vt, v => fmt(v, 1) + " mmCE/m");
    }
    leg.innerHTML = c.barre ? `<span class="item-leg">${esc(c.barre[0])}<span class="barre-degrade" style="background:${Synoptique.DEGRADE}"></span>${esc(c.barre[1])}</span><span class="vide">du plus faible au plus fort</span>`
      : c.legende.map(([coul, lib]) => `<span class="item-leg"><span class="pastille-leg" style="background:${coul}"></span>${esc(String(lib))}</span>`).join("") || `<span class="vide">Pas encore de résultat à afficher.</span>`;
    return { troncons: c.couleurs, noeuds: {} };
  }

  /* ---------------- résultats */
  const chiffre = (val, lib) => `<div class="chiffre"><div class="val">${val}</div><div class="lib">${lib}</div></div>`;
  const ligneT = cells => `<tr>${cells.map((v, j) => `<td${j < 2 ? ' class="g"' : ""}>${v}</td>`).join("")}</tr>`;
  function lignesCircuits() {
    const out = [];
    for (const [reg, R] of Object.entries(resultat.regimes)) for (const c of Object.values(R.circuits)) {
      if (!(c.q > 0)) continue; // circuit sans émetteur relié : rien à annoncer
      out.push({ reg, c, crit: c.critique ? nomNoeud(c.critique) : "-" });
    }
    return out;
  }
  function resultats() {
    const r = resultat;
    const lc = lignesCircuits();
    $("chiffres").innerHTML = lc.length
      ? lc.slice(0, 4).map(x => chiffre(`${fmt(x.c.q * 3600, 2)} m³/h · ${fmt(kPa(x.c.hmt), 1)} kPa`, `${esc(x.c.nom || x.c.id)}, ${REGS[x.reg]} (${fmt(x.c.regime.depart, 0)}/${fmt(x.c.regime.retour, 0)} °C)`)).join("")
      : chiffre("-", "pas encore d'émetteur relié à un circuit");
    const al = [...r.erreurs.map(t => ({ niveau: "haute", texte: t })), ...r.alertes];
    $("alertes").innerHTML = al.length ? al.map(a => `<li class="${a.niveau}">${esc(a.texte)}</li>`).join("")
      : (reseau.troncons.length ? `<li class="ok">Aucune alerte.</li>` : "");
    $("tabCircuits").innerHTML = lc.length ? `<thead><tr><th>Circuit</th><th>Régime</th><th>Mode</th><th>Débit (m³/h)</th><th>Débit pompe (m³/h)</th><th>HMT (kPa)</th><th>HMT (mCE)</th><th>Terminal le plus défavorisé</th></tr></thead><tbody>` +
      lc.map(x => ligneT([esc(x.c.nom || x.c.id), `${REGS[x.reg]} ${fmt(x.c.regime.depart, 0)}/${fmt(x.c.regime.retour, 0)} °C`, esc(MODES[x.c.mode] || x.c.mode), fmt(x.c.q * 3600, 2), fmt(x.c.qPompe * 3600, 2), `<b>${fmt(kPa(x.c.hmt), 1)}</b>`, fmt(x.c.hmtM, 2), esc(x.crit)])).join("") + "</tbody>" : "";

    let h = "";
    for (const [reg, R] of Object.entries(r.regimes)) {
      h += `<div class="panel"><h2 data-ico="tuyau">Tronçons, régime ${REGS[reg]}</h2><div class="body"><div class="tableau"><table class="res clic-t">` +
        `<thead><tr><th>Tronçon</th><th>De, vers</th><th>Débit (l/h)</th><th>Tube</th><th>di (mm)</th><th>v (m/s)</th><th>j (mmCE/m)</th><th>L (m)</th><th>ΔP lin. (kPa)</th><th>ΔP sing. (kPa)</th><th>Organes (kPa)</th><th>ΔP total (kPa)</th></tr></thead><tbody>`;
      for (const t of reseau.troncons) {
        const x = R.troncons[t.id];
        if (!x || x.vide) continue;
        const cl = alerteDe(t.id) || "";
        h += `<tr class="clic" data-t="${esc(t.id)}"><td class="g">${esc(t.id)}</td><td class="g">${esc(nomNoeud(t.de))} vers ${esc(nomNoeud(t.vers))}</td><td>${fmt(lh(x.q), 0)}</td>
          <td class="g">${esc(x.tube || "-")}${x.force ? " (imposé)" : ""}</td><td>${fmt(x.di, 1)}</td><td class="${cl}">${fmt(x.v, 2)}</td><td>${fmt(x.R / MMCE, 1)}</td><td>${fmt(x.longueur, 1)}</td>
          <td>${fmt(kPa(x.dpLin), 2)}</td><td>${fmt(kPa(x.dpSing), 2)}${x.singAuForfait ? "" : " (ζ)"}</td><td>${x.dpOrganes ? fmt(kPa(x.dpOrganes), 2) : "-"}</td><td><b>${fmt(kPa(x.dp), 2)}</b></td></tr>`;
      }
      h += `</tbody></table></div></div></div>`;
      const terms = Object.values(R.terminaux).filter(T => !T.vide);
      if (terms.length) {
        h += `<div class="panel"><h2 data-ico="jauge">Émetteurs et équilibrage, régime ${REGS[reg]}</h2><div class="body"><div class="tableau"><table class="res">` +
          `<thead><tr><th>Émetteur ou groupe</th><th>Débit unitaire (l/h)</th><th>ΔP émetteur (kPa)</th><th>Organe</th><th>ΔP organe ouvert (kPa)</th><th>Pression disponible (kPa)</th><th>Excès (kPa)</th><th>Réglage</th></tr></thead><tbody>` +
          terms.map(T => {
            let reg2 = "-";
            if (T.organe === "rt" && T.kvPrereglage) reg2 = `Kv ${fmt(T.kvPrereglage, 2)}`;
            else if ((T.organe === "rta" || T.organe === "picv") && T.dpVanne != null) reg2 = `${fmt(kPa(T.dpVanne), 1)} kPa sur la vanne`;
            else if (T.organe === "v2v" && T.v2v) reg2 = `Kvs ${fmt(T.v2v.kvs, 2)}${T.v2v.kvsCalcule ? " (calculé)" : ""}, autorité ${fmt(T.v2v.autorite, 2)}`;
            return `<tr class="clic" data-n="${esc(T.id)}"><td class="g">${esc(T.nom || T.id)}${T.nombre > 1 ? " (× " + T.nombre + ")" : ""}</td><td>${fmt(lh(T.qUnitaire), 0)}</td><td>${fmt(kPa(T.dpEmetteur), 1)}</td>
              <td class="g">${esc(ORGANES[T.organe] || T.organe)}</td><td>${fmt(kPa(T.dpOrgane), 1)}</td><td>${fmt(kPa(T.disponible), 1)}</td><td class="${T.id === (R.circuits[(circuitDe(T.id) || {}).id] || {}).critique ? "ok" : ""}">${fmt(kPa(T.exces), 1)}</td><td class="g">${reg2}</td></tr>`;
          }).join("") + `</tbody></table></div>`;
        if (R.equilibrage.length || R.regulateurs.length) {
          h += `<div class="tableau" style="margin-top:12px"><table class="res"><thead><tr><th>Organe de tronçon</th><th>Tronçon</th><th>Débit (l/h)</th><th>ΔP ouvert (kPa)</th><th>ΔP à créer (kPa)</th><th>Réglage</th></tr></thead><tbody>` +
            R.equilibrage.map(e => `<tr class="clic" data-t="${esc(e.troncon)}"><td class="g">${esc(e.nom || ORG_T[e.type] || e.type)}</td><td class="g">${esc(e.troncon)}</td><td>${fmt(lh(e.q), 0)}</td><td>${fmt(kPa(e.dpOuvert), 1)}</td><td>${fmt(kPa(e.dpACreer), 1)}</td><td class="g">Kv ${fmt(e.kvReglage, 2)}${e.kvs ? " (Kvs " + fmt(e.kvs, 2) + ")" : ""}</td></tr>`).join("") +
            R.regulateurs.map(x => `<tr class="clic" data-t="${esc(x.troncon)}"><td class="g">${esc(x.nom || "Régulateur")}</td><td class="g">${esc(x.troncon)}</td><td>-</td><td>-</td><td>-</td><td class="g">consigne ${fmt(kPa(x.consigne), 1)} kPa${x.plage ? ` (plage ${fmt(x.plage[0], 0)} à ${fmt(x.plage[1], 0)} kPa)` : ""}</td></tr>`).join("") +
            `</tbody></table></div>`;
        }
        h += `<p class="hint">Excès : pression à dissiper dans l'organe terminal une fois les organes de tronçon réglés ; nul au terminal le plus défavorisé. Réglage au débit nominal.</p></div></div>`;
      }
    }
    $("parRegime").innerHTML = h;
    CHARTE.poserIcones($("parRegime"));

    const vs = Object.values(r.vases || {});
    $("tabVases").innerHTML = vs.length ? `<thead><tr><th>Système</th><th>Volume d'eau (l)</th><th>Températures (°C)</th><th>Dilatation e</th><th>Ve (l)</th><th>p0 (bar)</th><th>pfin (bar)</th><th>Gonflage pini (bar)</th><th>VN mini (l)</th><th>VN retenu (l)</th></tr></thead><tbody>` +
      vs.map(v => v.nonCalcule ? `<tr><td class="g">${esc(nomSys(v.systeme))}</td><td colspan="9" class="g vide">non calculé : voir les alertes</td></tr>`
        : `<tr><td class="g">${esc(nomSys(v.systeme))}</td><td>${fmt(v.vSysteme, 0)}</td><td>${fmt(v.tMin, 0)} à ${fmt(v.tMax, 0)}</td><td>${fmt(v.e, 4)}</td><td>${fmt(v.vEx, 1)}</td><td>${fmt(v.p0, 2)}</td><td>${fmt(v.pFin, 2)}</td><td>${fmt(v.pIni, 2)}</td><td>${fmt(v.vNMin, 1)}</td><td><b>${fmt(v.vN, 1)}</b></td></tr>`).join("") + "</tbody>"
      : `<tbody><tr><td class="vide">Pas encore de réseau à remplir.</td></tr></tbody>`;
    $("hypotheses").innerHTML = [...r.hypotheses, ...r.completions].map(t => `<li>${esc(t)}</li>`).join("");
    resumer(lc, al);
  }
  const nomSys = s => ({ chaud: "Chauffage", froid: "Eau glacée", reversible: "Réversible" }[s] || s);
  $("onglet-resultats").addEventListener("click", e => {
    const tr = e.target.closest("tr[data-t], tr[data-n]");
    if (!tr) return;
    syn.selectionner(tr.dataset.t ? { type: "troncon", id: tr.dataset.t } : { type: "noeud", id: tr.dataset.n });
    CHARTE.montrerOnglet("reseau");
  });

  /* ---------------- panneau de sélection */
  function champ(lib, html, aide, pleine) {
    html = html.replace(/^<(input|select)/, `<$1 aria-label="${esc(lib)}"`);
    return `<div class="fld${pleine ? " pleine" : ""}"><span class="intitule"${aide ? ` data-aide="${aide}"` : ""}>${lib}</span>${html}</div>`;
  }
  const num = (k, v, step, ph) => `<input type="number" step="${step || "any"}" data-k="${k}" value="${v == null ? "" : v}"${ph ? ` placeholder="${esc(ph)}"` : ""}>`;
  const opts = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}" ${k === v ? "selected" : ""}>${esc(l)}</option>`).join("");
  function grilleMat(val, avecDefaut) {
    const carte = (id, nom, det, choisi, vue) => `<button type="button" class="mat-carte" data-mat="${id}" aria-pressed="${choisi}" title="${esc(nom)}">${MATERIAUX_SVG.rendu(vue, 104, 60)}<span class="mat-nom">${esc(nom)}</span><span class="mat-det">${esc(det)}</span></button>`;
    const pm = reseau.parametres.materiau;
    let h = avecDefaut ? carte("", "Par défaut", HY.MATERIAUX[pm].nom, val === "", pm) : "";
    for (const [id, m] of Object.entries(HY.MATERIAUX)) h += carte(id, m.nom, `${m.source}, k ${String(m.k).replace(".", ",")} mm`, val === id, id);
    return h;
  }

  function blocTroncon(t) {
    const mat = t.materiau || reseau.parametres.materiau;
    let tubes = `<option value="">Automatique</option>`;
    for (const c of HY.catalogue(mat, reseau.parametres)) tubes += `<option value="${c.di}" ${Number(t.diForce) === c.di ? "selected" : ""}>${esc(c.tube)} (di ${fmt(c.di, 1)})</option>`;
    const org = (t.organes || []).map((o, i) => {
      let f = champ("Nom", `<input type="text" data-o="${i}" data-ok="nom" value="${esc(o.nom || "")}">`, null, true);
      if (o.type === "equilibrage") f += champ("Kvs (m³/h)", `<input type="number" step="0.1" min="0" data-o="${i}" data-ok="kvs" value="${o.kvs ?? ""}" placeholder="à saisir">`, "kvs");
      else if (o.type === "regulateurDp") f += champ("ΔP ouvert (kPa)", `<input type="number" step="0.5" min="0" data-o="${i}" data-ok="dpOuvert" value="${o.dpOuvert ?? ""}">`) +
        champ("Plage mini (kPa)", `<input type="number" step="1" min="0" data-o="${i}" data-ok="plage0" value="${o.plage ? o.plage[0] : ""}">`) +
        champ("Plage maxi (kPa)", `<input type="number" step="1" min="0" data-o="${i}" data-ok="plage1" value="${o.plage ? o.plage[1] : ""}">`);
      else f += champ("Kv (m³/h)", `<input type="number" step="0.1" min="0" data-o="${i}" data-ok="kv" value="${o.kv ?? ""}" placeholder="ou perte connue">`) +
        champ("ou ΔP (kPa)", `<input type="number" step="0.5" min="0" data-o="${i}" data-ok="dp" value="${o.dp ?? ""}">`) +
        champ("au débit (l/h)", `<input type="number" step="10" min="0" data-o="${i}" data-ok="qRef" value="${o.qRef ?? ""}">`);
      return `<div class="sel-org"><div class="sel-org-tete"><b>${esc(ORG_T[o.type] || o.type)}</b><button type="button" class="bouton-icone" data-orgsuppr="${i}" data-ico="corbeille" aria-label="Retirer cet organe"></button></div><div class="grid2">${f}</div></div>`;
    }).join("");
    return `<section class="sel-bloc"><h3>Tronçon ${esc(t.id)} <span class="sel-de">${esc(nomNoeud(t.de))} vers ${esc(nomNoeud(t.vers))}</span></h3><div class="grid2">` +
      champ("Longueur (m)", `<input type="number" min="0" step="0.5" data-t="longueur" value="${t.longueur ?? ""}">`, "longueur") +
      champ("Pertes singulières", `<input type="number" min="0" step="0.5" data-t="zeta" value="${t.zeta ?? ""}" placeholder="forfait ${fmt(reseau.parametres.fcomp, 2)}">`, "zeta") +
      champ("Matériau", `<div class="mat-grille">${grilleMat(t.materiau || "", true)}</div>`, null, true) +
      champ("Diamètre", `<select data-t="diForce">${tubes}</select>`, null, true) +
      `</div><label class="case" style="margin-top:10px"><input type="checkbox" data-t="sousSol" ${t.sousSol ? "checked" : ""}> <span data-aide="soussol">Posé en sous-sol</span></label>` +
      `<h3 style="margin-top:14px">Organes du tronçon</h3>${org || `<p class="hint" style="margin:0">Aucun organe sur ce tronçon.</p>`}` +
      `<div class="fld" style="margin-top:8px"><select data-ajoutorg aria-label="Ajouter un organe"><option value="">Ajouter un organe...</option>${opts(ORG_T, "")}</select></div>` +
      `<div id="selRes"></div></section>`;
  }

  function panneau() {
    const el = $("panneau"), sel = syn.sel;
    if (!sel) {
      el.innerHTML = `<p class="vide" style="margin-top:0">Cliquez un élément du synoptique pour le modifier.</p>
        <p class="vide">Pour saisir : outil Tracer, partez du départ de circuit (C) et tracez de nœud en nœud, à angle droit ; un clic sur un tronçon y pose un piquage. Un nœud en bout de ligne devient un émetteur (bouton "Émetteur") ou un groupe d'émetteurs identiques, un logement ou une zone (bouton "Groupe"). Le bouton "Circuit" ajoute un départ avec sa pompe. Chaque trait porte l'aller et le retour. Suppr efface l'élément, Échap arrête un tracé.</p>`;
      return;
    }
    const ALERTES = `<ul class="alertes sel-alertes" id="selAlertes"></ul>`;
    if (sel.type === "troncon") {
      const t = reseau.troncons.find(x => x.id === sel.id);
      if (!t) { syn.sel = null; return panneau(); }
      el.innerHTML = ALERTES + blocTroncon(t) + `<button type="button" class="btn sec petit danger" data-action="supprimer" data-ico="corbeille">Supprimer le tronçon</button>`;
      lierTroncon(el, t);
    } else {
      const n = noeud(sel.id);
      if (!n) { syn.sel = null; return panneau(); }
      const nomEt = (reseau.parametres.etages[n.etage] || {}).nom || "";
      const titre = n.type === "source" ? "Départ de circuit" : n.type === "groupe" ? (n.seul ? "Émetteur" : "Groupe d'émetteurs") : "Nœud";
      let h = ALERTES + `<section class="sel-bloc"><h3>${titre} <span class="sel-de">${esc(nomEt)}</span></h3><div class="grid2">` +
        champ("Nom", `<input type="text" data-n="nom" value="${esc(n.nom || "")}">`, null, true);
      if (n.type === "source") {
        h += champ("Mode", `<select data-n="mode">${opts(MODES, n.mode || "chauffage")}</select>`, "mode", true) +
          champ("Foisonnement de la pompe", `<input type="number" min="0" max="1" step="0.05" data-n="foisonnement" value="${n.foisonnement ?? ""}" placeholder="1">`, "foisonnement");
      } else {
        h += champ("Hauteur (m)", `<input type="number" step="0.1" data-n="hauteur" value="${n.hauteur || 0}">`, "hauteur");
      }
      if (n.type === "groupe") {
        const regs = regsDe(n.id), P = n.puissance || {}, og = n.organe || { type: "aucun" };
        if (n.seul) h += champ("Genre", `<select data-n="genre">${opts(GENRES, n.genre || "radiateur")}</select>`);
        else h += champ("Nombre identique", `<input type="number" min="1" step="1" data-n="nombre" value="${n.nombre || 1}">`, "nombre");
        for (const g of regs) h += champ(`Puissance ${g === "froid" ? "froide" : "chaude"} (W)`, `<input type="number" min="0" step="100" data-p="${g}" value="${P[g] ?? ""}" placeholder="à saisir">`, "puissance");
        const kdp = n.seul ? "dpEmetteur" : "dpAntenne";
        h += champ(n.seul ? "Perte de charge de l'émetteur (kPa)" : "Perte de charge de l'antenne (kPa)", `<input type="number" min="0" step="0.5" data-n="${kdp}" value="${n[kdp] ?? ""}" placeholder="fiche du fabricant">`, n.seul ? "dpemetteur" : "dpantenne", true) +
          champ("Volume d'eau (l)", `<input type="number" min="0" step="1" data-n="volume" value="${n.volume ?? ""}" placeholder="pour le vase">`, "volume") +
          `</div></section><section class="sel-bloc"><h3>Organe terminal</h3><div class="grid2">` +
          champ("Type", `<select data-og="type">${opts(ORGANES, og.type || "aucun")}</select>`, "organe", true);
        if (og.type === "rt") h += champ("Kv au réglage maxi (m³/h)", `<input type="number" min="0" step="0.05" data-og="kvMax" value="${og.kvMax ?? ""}" placeholder="fiche du fabricant">`, null, true);
        if (og.type === "rta" || og.type === "picv") h += champ("ΔP mini (kPa)", `<input type="number" min="0" step="1" data-og="dpMin" value="${og.dpMin ?? ""}">`) + champ("ΔP maxi (kPa)", `<input type="number" min="0" step="1" data-og="dpMax" value="${og.dpMax ?? ""}">`);
        if (og.type === "v2v" || og.type === "v3v") h += champ("Kvs (m³/h)", `<input type="number" min="0" step="0.1" data-og="kvs" value="${og.kvs ?? ""}" placeholder="${og.type === "v2v" ? "vide : calculé pour 0,5" : "à saisir"}">`, og.type === "v2v" ? "autorite" : null, true);
        h += `</div><div id="selTerm"></div>`;
      } else h += `</div>`;
      if (n.type === "source") h += `<p class="hint">Les régimes de température se règlent dans l'onglet Projet et hypothèses. Le foisonnement, entre 0 et 1, ne réduit que le débit de la pompe ; les tronçons restent dimensionnés au débit total.</p>`;
      h += `</section>`;
      const t = amont(n.id);
      if (t) h += blocTroncon(t);
      if (n.type !== "source" || circuits().length > 1) h += `<button type="button" class="btn sec petit danger" data-action="supprimer" data-ico="corbeille">Supprimer</button>`;
      el.innerHTML = h;
      el.querySelectorAll("[data-n]").forEach(inp => inp.addEventListener(inp.tagName === "SELECT" ? "change" : "input", () => {
        const k = inp.dataset.n;
        if (k === "nombre") n.nombre = Math.max(1, Math.round(Number(inp.value) || 1));
        else if (k === "nom" || k === "mode" || k === "genre") n[k] = inp.value;
        else if (inp.value === "") delete n[k];
        else n[k] = Number(inp.value);
        recalculer();
        if (k === "mode") panneauGarde();
      }));
      el.querySelectorAll("[data-p]").forEach(inp => inp.addEventListener("input", () => {
        n.puissance = n.puissance || {};
        if (inp.value === "") delete n.puissance[inp.dataset.p]; else n.puissance[inp.dataset.p] = Number(inp.value) || 0;
        recalculer();
      }));
      el.querySelectorAll("[data-og]").forEach(inp => inp.addEventListener(inp.tagName === "SELECT" ? "change" : "input", () => {
        n.organe = n.organe || { type: "aucun" };
        const k = inp.dataset.og;
        if (k === "type") { n.organe = { type: inp.value }; recalculer(); panneauGarde(); return; }
        if (inp.value === "") delete n.organe[k]; else n.organe[k] = Number(inp.value);
        recalculer();
      }));
      if (t) lierTroncon(el, t);
    }
    const b = el.querySelector("[data-action=supprimer]");
    if (b) b.addEventListener("click", () => syn.supprimer(sel));
    CHARTE.poserIcones(el); CHARTE.poserAides(el);
  }
  function panneauGarde() { const el = $("panneau"), y = el.scrollTop; panneau(); el.scrollTop = y; resultatSelection(); }

  function lierTroncon(el, t) {
    el.querySelectorAll("[data-mat]").forEach(b => b.addEventListener("click", () => {
      t.materiau = b.dataset.mat || undefined; delete t.diForce; recalculer(); panneauGarde();
    }));
    el.querySelectorAll("[data-t]").forEach(inp => inp.addEventListener(inp.tagName === "SELECT" || inp.type === "checkbox" ? "change" : "input", () => {
      const k = inp.dataset.t;
      if (k === "sousSol") { if (inp.checked) t.sousSol = true; else delete t.sousSol; }
      else if (k === "diForce") { if (inp.value) t.diForce = Number(inp.value); else delete t.diForce; }
      else if (k === "zeta") { if (inp.value === "") delete t.zeta; else t.zeta = Math.max(0, Number(inp.value) || 0); }
      else if (k === "longueur") t.longueur = Math.max(0, Number(inp.value) || 0);
      recalculer();
    }));
    el.querySelectorAll("[data-o]").forEach(inp => inp.addEventListener("input", () => {
      const o = t.organes[Number(inp.dataset.o)], k = inp.dataset.ok;
      if (k === "nom") o.nom = inp.value;
      else if (k === "plage0" || k === "plage1") { o.plage = o.plage || [null, null]; o.plage[k === "plage0" ? 0 : 1] = inp.value === "" ? null : Number(inp.value); if (o.plage[0] == null && o.plage[1] == null) delete o.plage; }
      else if (inp.value === "") delete o[k]; else o[k] = Number(inp.value);
      recalculer();
    }));
    el.querySelectorAll("[data-orgsuppr]").forEach(b => b.addEventListener("click", () => { t.organes.splice(Number(b.dataset.orgsuppr), 1); if (!t.organes.length) delete t.organes; recalculer(); panneauGarde(); }));
    const aj = el.querySelector("[data-ajoutorg]");
    if (aj) aj.addEventListener("change", () => { if (!aj.value) return; t.organes = t.organes || []; t.organes.push({ type: aj.value, nom: ORG_T[aj.value].split(" (")[0] }); recalculer(); panneauGarde(); });
  }

  function resultatSelection() {
    if (!syn.sel || !resultat) return;
    const t = syn.sel.type === "troncon" ? reseau.troncons.find(x => x.id === syn.sel.id) : amont(syn.sel.id);
    const ul = $("selAlertes");
    if (ul) {
      const ids = new Set([syn.sel.id, t && t.id, t && t.vers].filter(Boolean));
      const al = resultat.alertes.filter(a => ids.has(a.cible));
      ul.innerHTML = al.map(a => `<li class="${a.niveau}">${esc(a.texte)}</li>`).join("");
      ul.hidden = !al.length;
    }
    const R = resultat.regimes[regime];
    const st = $("selTerm"), T = R && R.terminaux[syn.sel.id];
    if (st) st.innerHTML = T && !T.vide ? `<dl class="det"><dt>Débit</dt><dd>${fmt(lh(T.q), 0)} l/h${T.nombre > 1 ? `, ${fmt(lh(T.qUnitaire), 0)} l/h par unité` : ""} (${REGS[regime]})</dd><dt>Pression disponible</dt><dd>${fmt(kPa(T.disponible), 1)} kPa, dont ${fmt(kPa(T.exces), 1)} kPa à dissiper</dd>${T.kvPrereglage ? `<dt>Préréglage</dt><dd><b>Kv ${fmt(T.kvPrereglage, 2)}</b></dd>` : ""}${T.v2v ? `<dt>Vanne 2 voies</dt><dd>Kvs ${fmt(T.v2v.kvs, 2)}, autorité ${fmt(T.v2v.autorite, 2)}</dd>` : ""}</dl>` : `<p class="vide">Débit nul : saisir la puissance ${regsDe(syn.sel.id).map(g => g === "froid" ? "froide" : "chaude").join(" et ")}.</p>`;
    const div = $("selRes");
    if (!div) return;
    const x = t && R && R.troncons[t.id];
    if (!x || x.vide) { div.innerHTML = `<p class="vide">Pas encore d'émetteur en aval.</p>`; return; }
    const lignes = [
      ["Débit", `<b>${fmt(lh(x.q), 0)} l/h</b> (${REGS[regime]})`],
      ["Tube retenu", `<b>${esc(x.tube)}</b>, di ${fmt(x.di, 1)} mm${x.dimensionne && x.dimensionne !== regime && x.dimensionne !== "egal" ? `, fixé par le régime ${REGS[x.dimensionne]}` : ""}`],
      ["Vitesse", `${fmt(x.v, 2)} m/s${x.vLimite != null ? ` (limite contre le bruit ${fmt(x.vLimite, 2)} m/s)` : ""}`],
      ["Perte linéique", `${fmt(x.R / MMCE, 1)} mmCE/m (${fmt(x.R, 0)} Pa/m), rugosité ${fmt(x.k, 3)} mm`],
      ["Pertes du tronçon", `${fmt(kPa(x.dpLin), 2)} kPa linéaires (aller et retour), ${fmt(kPa(x.dpSing), 2)} kPa singulières${x.dpOrganes ? `, ${fmt(kPa(x.dpOrganes), 2)} kPa d'organes` : ""}`]
    ];
    div.innerHTML = `<dl class="det">${lignes.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`;
  }

  /* ---------------- émetteur, groupe et circuits (boutons de la barre) */
  document.querySelector('.outils [data-action="seul"]').addEventListener("click", () => {
    if (!syn.possibles().seul.ok) return;
    const n = noeud(syn.sel.id);
    n.seul = true;
    if (!syn.transformer(n.id, "groupe")) delete n.seul;
  });
  document.querySelector('.outils [data-action="compteur"]').addEventListener("click", () => {
    let x = 0;
    for (const n of reseau.noeuds) x = Math.max(x, syn.emprise(n).x1);
    const n = { id: syn.nouvelId("N", reseau.noeuds), nom: "Circuit " + (circuits().length + 1), type: "source", mode: "chauffage", etage: 0, hauteur: 0, x: Math.round((x + 160) / 10) * 10, y: syn.yNiveau(0) };
    reseau.noeuds.push(n);
    syn.sel = { type: "noeud", id: n.id };
    recalculer(); panneau(); syn.cadrer();
    message(`${n.nom} ajouté à droite du réseau : tracez depuis lui le réseau qu'il dessert.`);
  });

  /* ---------------- paramètres et niveaux */
  function parametres() {
    const p = reseau.parametres, rg = p.regimes || {};
    $("rChD").value = (rg.chaud || {}).depart ?? ""; $("rChR").value = (rg.chaud || {}).retour ?? "";
    $("rFrD").value = (rg.froid || {}).depart ?? ""; $("rFrR").value = (rg.froid || {}).retour ?? "";
    const f = p.fluide || { nature: "eau" };
    $("pFluide").value = f.nature === "autre" ? "autre" : "eau";
    $("blocFluide").hidden = f.nature !== "autre";
    $("fRho").value = f.rho ?? ""; $("fCp").value = f.cp ?? ""; $("fNu").value = f.nu_mm2s ?? ""; $("fRhoMin").value = f.rhoMin ?? ""; $("fRhoMax").value = f.rhoMax ?? "";
    $("pCible").value = p.jCible != null ? Math.round(p.jCible / MMCE * 10) / 10 : 10;
    $("pMax").value = p.jMax != null ? Math.round(p.jMax / MMCE * 10) / 10 : 15;
    $("pVmin").value = p.vMin ?? 0.2; $("pFcomp").value = p.fcomp ?? 0.3; $("pRug").value = p.rugosite ?? "";
    $("pMateriau").innerHTML = grilleMat(p.materiau, false);
    const v = ((p.vase || {}).chaud) || {};
    $("vPsv").value = v.psv ?? ""; $("vAutres").value = v.volumeAutres ?? ""; $("vAlt").value = v.altitude ?? "";
    niveaux();
  }
  const regIn = (id, reg, k) => $(id).addEventListener("input", e => {
    const p = reseau.parametres; p.regimes = p.regimes || {}; p.regimes[reg] = p.regimes[reg] || {};
    p.regimes[reg][k] = Number(e.target.value); recalculer();
  });
  regIn("rChD", "chaud", "depart"); regIn("rChR", "chaud", "retour"); regIn("rFrD", "froid", "depart"); regIn("rFrR", "froid", "retour");
  $("pFluide").addEventListener("change", e => {
    const p = reseau.parametres;
    p.fluide = e.target.value === "autre" ? Object.assign({ nom: "eau glycolée" }, p.fluide, { nature: "autre" }) : { nature: "eau" };
    $("blocFluide").hidden = e.target.value !== "autre"; recalculer();
  });
  for (const [id, k] of [["fRho", "rho"], ["fCp", "cp"], ["fNu", "nu_mm2s"], ["fRhoMin", "rhoMin"], ["fRhoMax", "rhoMax"]]) $(id).addEventListener("input", e => {
    const f = reseau.parametres.fluide = reseau.parametres.fluide || { nature: "autre" };
    if (e.target.value === "") delete f[k]; else f[k] = Number(e.target.value);
    recalculer();
  });
  $("pCible").addEventListener("input", e => { reseau.parametres.jCible = Math.max(0, Number(e.target.value) || 0) * MMCE; recalculer(); });
  $("pMax").addEventListener("input", e => { const v = Number(e.target.value); if (v > 0) { reseau.parametres.jMax = v * MMCE; recalculer(); } });
  $("pVmin").addEventListener("input", e => { reseau.parametres.vMin = Math.max(0, Number(e.target.value) || 0); recalculer(); });
  $("pFcomp").addEventListener("input", e => { reseau.parametres.fcomp = Math.max(0, Number(e.target.value) || 0); recalculer(); });
  $("pRug").addEventListener("input", e => { if (e.target.value === "") delete reseau.parametres.rugosite; else reseau.parametres.rugosite = Number(e.target.value); recalculer(); });
  $("pMateriau").addEventListener("click", e => {
    const b = e.target.closest("[data-mat]"); if (!b) return;
    reseau.parametres.materiau = b.dataset.mat; $("pMateriau").innerHTML = grilleMat(b.dataset.mat, false); recalculer(); panneau();
  });
  for (const [id, k] of [["vPsv", "psv"], ["vAutres", "volumeAutres"], ["vAlt", "altitude"]]) $(id).addEventListener("input", e => {
    const p = reseau.parametres; p.vase = p.vase || {};
    for (const s of ["chaud", "froid", "reversible"]) { p.vase[s] = p.vase[s] || {}; if (e.target.value === "") delete p.vase[s][k]; else p.vase[s][k] = Number(e.target.value); }
    recalculer();
  });
  function niveaux() {
    const et = reseau.parametres.etages;
    $("listeEtages").innerHTML = et.map((e, i) => `<tr><td><input type="text" data-e="${i}" data-k="nom" value="${esc(e.nom)}" aria-label="Nom du niveau"></td>
      <td><input type="number" step="0.1" data-e="${i}" data-k="altitude" value="${e.altitude}" aria-label="Altitude"></td></tr>`).reverse().join("");
    $("listeEtages").querySelectorAll("input").forEach(inp => inp.addEventListener("input", () => {
      const e = et[Number(inp.dataset.e)];
      e[inp.dataset.k] = inp.dataset.k === "altitude" ? Number(inp.value) || 0 : inp.value;
      recalculer();
    }));
  }
  $("bAjoutEtage").addEventListener("click", () => {
    const et = reseau.parametres.etages, der = et[et.length - 1];
    et.push({ nom: "R+" + et.length, altitude: Math.round(((der ? der.altitude : 0) + 3) * 10) / 10 });
    niveaux(); recalculer(); syn.cadrer();
  });
  $("bRetireEtage").addEventListener("click", () => {
    const et = reseau.parametres.etages;
    if (et.length <= 1) return;
    if (reseau.noeuds.some(n => (n.etage || 0) === et.length - 1)) { message("Ce niveau porte encore des éléments : les déplacer d'abord."); return; }
    et.pop(); niveaux(); recalculer(); syn.cadrer();
  });

  /* ---------------- fichiers */
  $("bCadrer").addEventListener("click", () => syn.cadrer());
  function remplacer(r) {
    reseau = r; syn.normaliser(); syn.sel = null;
    const s = circuits()[0]; if (s) syn.sel = { type: "noeud", id: s.id };
    initAffaire(); parametres(); recalculer(); panneau();
    if (!$("onglet-reseau").hidden) syn.cadrer(); else cadre = false;
  }
  $("bNouveau").addEventListener("click", () => { if (confirm("Effacer le réseau en cours ?")) remplacer(vierge()); });
  $("bExemple").addEventListener("click", () => { if (!reseau.troncons.length || confirm("Remplacer le réseau en cours par l'exemple ?")) remplacer(exemple()); });
  $("bEnregistrer").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ format: "calculette-chauffage-eau-glacee 1", ...reseau }, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (reseau.projet || "reseau").replace(/[\\/:*?"<>|]+/g, "_") + " - chauffage et eau glacée.json";
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("bOuvrir").addEventListener("click", () => $("fichier").click());
  $("fichier").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try {
      const r = JSON.parse(await f.text());
      if (!r.parametres || !Array.isArray(r.noeuds) || !Array.isArray(r.troncons)) throw new Error();
      delete r.format; remplacer(r);
    } catch (err) { message("Ce fichier n'est pas un réseau de la calculette."); }
  });

  /* ---------------- note de calcul */
  const NB = window.NOTE_B27;
  function initAffaire() {
    reseau.affaire = NB.affaireParDefaut(reseau.affaire);
    if (!reseau.affaire.projet && reseau.projet) reseau.affaire.projet = reseau.projet;
    const change = k => { if (k === "projet") reseau.projet = reseau.affaire.projet; memoriser(); };
    NB.formulaireAffaire($("formAffaire"), reseau.affaire, change, ["projet", "lieu", "etabli", "indice"]);
    NB.formulaireAffaire($("formNote"), reseau.affaire, change, ["phase", "numero", "reference", "date", "moa", "moaAdresse", "archi", "archiAdresse", "verifie"]);
  }
  function note() {
    const r = resultat, p = reseau.parametres;
    const n = new NoteB27(reseau.affaire, "Réseaux de chauffage et d'eau glacée", "réseaux hydrauliques");
    const lc = lignesCircuits();
    n.titre1("Objet");
    n.para("La présente note dimensionne les réseaux hydrauliques fermés de l'opération, du départ de chaque circuit jusqu'aux émetteurs : débits, diamètres, pertes de charge, point de fonctionnement des pompes, réglages d'équilibrage au débit nominal et vase d'expansion.");
    if (lc.length) n.chiffresCles(lc.slice(0, 4).map(x => [fmt(kPa(x.c.hmt), 1), "kPa", `HMT ${x.c.nom || x.c.id} (${REGS[x.reg]}), ${fmt(x.c.q * 3600, 2)} m³/h`]));

    n.titre1("Hypothèses et méthode");
    n.titre2("Données d'entrée");
    const f = p.fluide || { nature: "eau" };
    n.tableau(["Donnée", "Valeur", "Origine"], [
      ["Régime chaud", `${fmt(p.regimes.chaud.depart, 0)} / ${fmt(p.regimes.chaud.retour, 0)} °C`, "choix du projet"],
      ["Régime d'eau glacée", `${fmt(p.regimes.froid.depart, 0)} / ${fmt(p.regimes.froid.retour, 0)} °C`, "choix du projet"],
      ["Fluide", f.nature === "autre" ? `${f.nom || "fluide saisi"}, ${fmt(f.rho, 0)} kg/m³, ${fmt(f.nu_mm2s, 2)} mm²/s` : "eau, propriétés selon la température", f.nature === "autre" ? "fiche du fabricant" : "NIST Chemistry WebBook (SRD 69, IAPWS-95)"],
      ["Perte de charge linéique", `visée ${fmt(p.jCible / MMCE, 0)} mmCE/m, ${fmt(p.jMax / MMCE, 0)} mmCE/m au plus`, "guide RAGE Circuits hydrauliques (2015), § 4.2 ; guide COSTIC (2018), p. 79"],
      ["Vitesse minimale", `${fmt(p.vMin, 2)} m/s (alerte)`, "guide COSTIC (2018), p. 79"],
      ["Pertes singulières", `forfait de ${fmt(p.fcomp, 2)} fois les pertes linéaires, ou coefficients ζ saisis`, "NF EN 15316-3 (2017), formule 21 ; guide COSTIC (2018), p. 86"],
      ["Matériau par défaut", HY.MATERIAUX[p.materiau].nom, HY.MATERIAUX[p.materiau].source]
    ], { largeurs: [28, 36, 36] });
    n.tableau(["Niveau", "Altitude du plancher (m)"], p.etages.map(e => [e.nom, fmt(e.altitude, 2)]).reverse(), { droite: [1], largeurs: [50, 50] });
    n.titre2("Méthode");
    n.puces([
      "Débit de chaque émetteur : q = P / (ρ · cp · Δθ), au régime nominal (NF DTU 65.16 P1-1, § 6.1.5.1) ; débit d'un tronçon : somme des débits qu'il dessert, sans simultanéité.",
      "Diamètre : parmi les tubes de la série du matériau dont la perte de charge linéique reste sous le maximum, celui dont la perte est la plus proche de la valeur visée (guide RAGE Circuits hydrauliques, 2015, § 4.2).",
      "Pertes linéaires : Darcy-Weisbach et Colebrook-White, comptées à l'aller et au retour ; rugosité par matériau (guide Caleffi, 2006, § 2.4) ; propriétés de l'eau à la température moyenne du régime.",
      "Hauteur manométrique de chaque pompe : somme des pertes jusqu'au terminal le plus défavorisé, organes compris (guide COSTIC, 2018, p. 71).",
      "Équilibrage au débit nominal : la pression en excès sur chaque terminal est dissipée par les organes de tronçon, puis par l'organe terminal (préréglage) ; autorité des vannes 2 voies entre 0,33 et 0,5 (guide COSTIC, 2018, p. 25 et 78).",
      "Vase d'expansion : NF EN 12828+A1 (mai 2014), annexe D."
    ]);
    const hyp = [...r.hypotheses, ...r.completions].map(NB.remis);
    if (hyp.length) { n.titre2("Hypothèses de calcul et données à confirmer"); n.puces(hyp); }

    n.titre1("Synoptique");
    syn.cadrer();
    n.figureSvg(NB.copieSynoptique($("synoptique")), `Synoptique du réseau, régime ${REGS[regime]} : tronçon, tube, débit et vitesse ; aller en rouge, retour en bleu.`);

    n.titre1("Résultats", true);
    n.titre2("Circuits et pompes");
    n.tableau(["Circuit", "Régime", "Débit (m³/h)", "Débit pompe (m³/h)", "HMT (kPa)", "HMT (mCE)", "Terminal défavorisé"],
      lc.map(x => [x.c.nom || x.c.id, `${REGS[x.reg]} ${fmt(x.c.regime.depart, 0)}/${fmt(x.c.regime.retour, 0)} °C`, fmt(x.c.q * 3600, 2), fmt(x.c.qPompe * 3600, 2), fmt(kPa(x.c.hmt), 1), fmt(x.c.hmtM, 2), x.crit]),
      { droite: [2, 3, 4, 5], largeurs: [18, 16, 12, 12, 11, 11, 20] });
    for (const [reg, R] of Object.entries(r.regimes)) {
      n.titre2(`Tronçons, régime ${REGS[reg]}`);
      n.tableau(["Tronçon", "De, vers", "Q (l/h)", "Tube", "v (m/s)", "j (mmCE/m)", "L (m)", "ΔP (kPa)"],
        reseau.troncons.map(t => [t, R.troncons[t.id]]).filter(([, x]) => x && !x.vide).map(([t, x]) => [t.id, `${nomNoeud(t.de)} vers ${nomNoeud(t.vers)}`, fmt(lh(x.q), 0), x.tube, fmt(x.v, 2), fmt(x.R / MMCE, 1), fmt(x.longueur, 1), fmt(kPa(x.dp), 2)]),
        { droite: [2, 4, 5, 6, 7], largeurs: [8, 24, 9, 23, 8, 10, 7, 11], legende: "ΔP : pertes linéaires (aller et retour), singulières et d'organes du tronçon." });
      const terms = Object.values(R.terminaux).filter(T => !T.vide);
      if (terms.length) n.tableau(["Émetteur ou groupe", "q unitaire (l/h)", "ΔP émetteur (kPa)", "Organe", "Disponible (kPa)", "Excès (kPa)", "Réglage"],
        terms.map(T => [T.nom + (T.nombre > 1 ? ` (× ${T.nombre})` : ""), fmt(lh(T.qUnitaire), 0), fmt(kPa(T.dpEmetteur), 1), ORGANES[T.organe] || T.organe, fmt(kPa(T.disponible), 1), fmt(kPa(T.exces), 1),
          T.kvPrereglage ? `Kv ${fmt(T.kvPrereglage, 2)}` : T.v2v ? `Kvs ${fmt(T.v2v.kvs, 2)}, a = ${fmt(T.v2v.autorite, 2)}` : T.dpVanne != null ? `${fmt(kPa(T.dpVanne), 1)} kPa` : "-"]),
        { droite: [1, 2, 4, 5], largeurs: [22, 11, 11, 20, 11, 10, 15] });
      if (R.equilibrage.length || R.regulateurs.length) n.tableau(["Organe de tronçon", "Tronçon", "ΔP à créer (kPa)", "Réglage"],
        [...R.equilibrage.map(e => [e.nom || ORG_T[e.type], e.troncon, fmt(kPa(e.dpACreer), 1), `Kv ${fmt(e.kvReglage, 2)}`]),
          ...R.regulateurs.map(x => [x.nom || "Régulateur", x.troncon, "-", `consigne ${fmt(kPa(x.consigne), 1)} kPa`])], { droite: [2], largeurs: [34, 14, 18, 34] });
    }
    const vs = Object.values(r.vases || {}).filter(v => !v.nonCalcule);
    if (vs.length) {
      n.titre2("Vase d'expansion (NF EN 12828+A1, annexe D)");
      n.tableau(["Système", "Volume (l)", "e", "Ve (l)", "p0 (bar)", "pfin (bar)", "pini (bar)", "VN (l)"],
        vs.map(v => [nomSys(v.systeme), fmt(v.vSysteme, 0), fmt(v.e, 4), fmt(v.vEx, 1), fmt(v.p0, 2), fmt(v.pFin, 2), fmt(v.pIni, 2), fmt(v.vN, 1)]), { droite: [1, 2, 3, 4, 5, 6, 7], largeurs: [20, 12, 10, 10, 12, 12, 12, 12] });
    }
    const al = [...r.erreurs, ...r.alertes.map(x => x.texte)];
    if (al.length) n.encadre(al.join(" "), "Points d'attention", "info");
    n.titre1("Conclusion");
    if (lc.length) n.encadre(lc.map(x => `pompe ${x.c.nom || x.c.id} (${REGS[x.reg]}) : **${fmt(x.c.qPompe * 3600, 2)} m³/h** sous **${fmt(kPa(x.c.hmt), 1)} kPa** (${fmt(x.c.hmtM, 2)} mCE)`).join(" ; ") + ".", "Retenu", "ok");
    return n;
  }
  $("bNote").addEventListener("click", () => { if (!resultat || !reseau.troncons.length) { message("Rien à mettre dans la note : saisissez d'abord le réseau."); return; } note().ouvrir(); });

  /* ---------------- pastilles, synthèse, à propos, aides */
  function resumer(lc, al) {
    const nH = al.filter(a => a.niveau === "haute").length, nM = al.filter(a => a.niveau === "moyenne").length;
    const p = [];
    if (lc.length) for (const x of lc.slice(0, 2)) p.push({ etat: "ok", ico: "jauge", texte: `${fmt(x.c.q * 3600, 2)} m³/h · ${fmt(kPa(x.c.hmt), 0)} kPa`, titre: `${x.c.nom || x.c.id}, ${REGS[x.reg]} : débit et HMT` });
    else p.push({ etat: "attente", ico: "jauge", texte: "Pompe", titre: "Pas encore d'émetteur relié à un circuit", onglet: "reseau" });
    if (reseau.troncons.length) p.push(nH ? { etat: "ko", ico: "echec", texte: `${nH} alerte${nH > 1 ? "s" : ""}` } : nM ? { etat: "ambre", ico: "attention", texte: `${nM} point${nM > 1 ? "s" : ""} d'attention` } : { etat: "ok", ico: "succes", texte: "Aucune alerte" });
    CHARTE.resume(p);
  }
  function synthese() {
    const r = resultat, p = reseau.parametres, a = reseau.affaire || {};
    const L = [`Réseaux de chauffage et d'eau glacée${a.projet ? " : " + a.projet : ""}${a.lieu ? " (" + a.lieu + ")" : ""}`];
    L.push(`Régimes ${fmt(p.regimes.chaud.depart, 0)}/${fmt(p.regimes.chaud.retour, 0)} °C et ${fmt(p.regimes.froid.depart, 0)}/${fmt(p.regimes.froid.retour, 0)} °C ; diamètres vers ${fmt(p.jCible / MMCE, 0)} mmCE/m, ${fmt(p.jMax / MMCE, 0)} au plus ; matériau par défaut ${HY.MATERIAUX[p.materiau].nom}.`, "");
    const lc = r ? lignesCircuits() : [];
    if (!lc.length) { L.push("Pas encore d'émetteur relié à un circuit."); return L.join("\n"); }
    L.push("Pompes :");
    for (const x of lc) L.push(`- ${x.c.nom || x.c.id}, ${REGS[x.reg]} : ${fmt(x.c.qPompe * 3600, 2)} m³/h sous ${fmt(kPa(x.c.hmt), 1)} kPa (${fmt(x.c.hmtM, 2)} mCE), terminal défavorisé ${x.crit}`);
    for (const [reg, R] of Object.entries(r.regimes)) {
      L.push("", `Tronçons, régime ${REGS[reg]} (débit, tube, vitesse) :`);
      for (const t of reseau.troncons) { const x = R.troncons[t.id]; if (x && !x.vide) L.push(`- ${t.id}, ${nomNoeud(t.de)} vers ${nomNoeud(t.vers)} : ${fmt(lh(x.q), 0)} l/h, ${x.tube}, ${fmt(x.v, 2)} m/s`); }
    }
    for (const v of Object.values(r.vases || {})) if (!v.nonCalcule) L.push("", `Vase ${nomSys(v.systeme).toLowerCase()} : ${fmt(v.vN, 1)} l, gonflage ${fmt(v.pIni, 2)} bar (NF EN 12828+A1, annexe D).`);
    const al = [...r.erreurs, ...r.alertes.map(x => x.texte)];
    if (al.length) { L.push("", "Points d'attention :"); al.forEach(t => L.push("- " + t)); }
    return L.join("\n");
  }
  const APROPOS = {
    versions: [{ v: "v3", date: "2026-12-14", titre: "Passage jour / nuit animé",
        texte: "Le passage du thème clair au thème sombre s'ouvre en cercle depuis le bouton et le soleil et la lune se remplacent, comme dans la Bible technique. Le choix est désormais commun à tous les outils." },
      { v: "v2", date: "2026-12-14", titre: "Boutons en icônes",
        texte: "En haut de la page, Ouvrir, Enregistrer, Synthèse et Note de calcul ne montrent plus que leur icône (le nom s'affiche au survol), le pilotage par une IA a sa propre icône, dont la couleur et la pastille disent l'état, et les boutons ne tournent plus au survol." },
      { v: "v1", date: "2026-11-29", titre: "Première version",
      texte: "Réseaux bitubes de chauffage et d'eau glacée saisis sur un synoptique par niveaux (repris de la Calculette Eau froide) : circuits, émetteurs et groupes, tronçons et organes. Débits, diamètres, pertes de charge, HMT des pompes, équilibrage au débit nominal, deux régimes sur un même tracé, vase d'expansion, note de calcul à la charte B27." }],
    outil: [["Domaine", "réseaux fermés de chauffage (jusqu'à 105 °C, NF EN 12828+A1) et d'eau glacée, en arborescence, au débit nominal"], ["Contrôle du moteur", "node tests/test_hydraulique.js"]],
    methode: `<p><b>Débits.</b> q = P / (ρ·cp·Δθ) au régime nominal (NF DTU 65.16 P1-1, § 6.1.5.1), sans simultanéité.</p>
      <p><b>Diamètres.</b> Tube au plus près de 10 mmCE/m sans dépasser 15 (guide RAGE Circuits hydrauliques 2015, § 4.2 ; guide COSTIC 2018, p. 79 et 85) ; alerte sous 0,2 m/s et au-delà des vitesses limites contre le bruit (guide RAGE, figure 4-1, reprise de l'ancien CCTG abrogé en 2012).</p>
      <p><b>Pertes de charge.</b> Darcy-Weisbach et Colebrook-White, aller et retour, rugosité par matériau (guide Caleffi 2006, § 2.4) ; pertes singulières au forfait (NF EN 15316-3, formule 21) ou par coefficients (guide COSTIC, p. 86) ; organes par leur Kv.</p>
      <p><b>Pompe et équilibrage.</b> HMT par le terminal le plus défavorisé ; excès dissipé par les organes de tronçon puis par l'organe terminal ; autorité des vannes 2 voies entre 0,33 et 0,5 (guide COSTIC, p. 25 et 78).</p>
      <p><b>Vase.</b> NF EN 12828+A1 (mai 2014), annexe D.</p>`,
    sources: [
      ["Propriétés de l'eau", "NIST Chemistry WebBook, SRD 69 (IAPWS-95)"],
      ["Diamètres des tubes", "NF DTU 60.11 P1-1 (août 2013), tableaux 4 à 11 ; acier : NF DTU 61.1 P7 (décembre 2008), tableau A.2"],
      ["Rugosités", "guide Caleffi \"Les pertes de charge dans les conduites d'eau\" (2006), § 2.4"],
      ["Critères", "guide RAGE \"Circuits hydrauliques\" (2015), § 4.2 ; guide COSTIC \"L'intelligence hydraulique\" (2018)"],
      ["Vase d'expansion", "NF EN 12828+A1 (mai 2014), annexe D"],
      ["Pied de colonne", "arrêté du 4 août 2021, art. 31"]
    ]
  };
  const AIDES_PAGE = {
    regime: { titre: "Régime", texte: "<p>Températures de départ et de retour au débit nominal. L'écart fixe le débit de chaque émetteur : q = P / (ρ·cp·Δθ).</p>" },
    fluide: { titre: "Fluide", texte: "<p>Eau : masse volumique, capacité thermique et viscosité tirées des tables du NIST à la température moyenne du régime. Eau glycolée : propriétés à saisir d'après la fiche du fabricant de l'antigel.</p>" },
    dilatation: { titre: "Masses volumiques extrêmes", texte: "<p>Pour le vase d'expansion d'un fluide saisi : masse volumique à la température la plus haute et à la plus basse du système (fiche du fabricant).</p>" },
    cible: { titre: "Perte de charge linéique", texte: "<p>Le guide RAGE Circuits hydrauliques (2015, § 4.2) conseille de calculer à 10 mmCE/m sans dépasser 15 ; le guide COSTIC (2018) retient 15 au plus. L'outil choisit, parmi les tubes sous le maximum, celui dont la perte est la plus proche de la valeur visée. Une valeur visée à 0 donne le plus petit tube sous le maximum.</p>" },
    vmin: { titre: "Vitesse minimale", texte: "<p>Sous 0,2 m/s environ, les boues et les bulles d'air ne sont plus entraînées vers le pot à boues et le dégazeur (guide COSTIC 2018, p. 79). Alerte seulement.</p>" },
    fcomp: { titre: "Forfait singulier", texte: "<p>Pertes des coudes, tés et accessoires, en fraction des pertes linéaires : 0,3 par défaut (NF EN 15316-3, formule 21). Un tronçon qui porte ses coefficients ζ n'utilise pas le forfait.</p>" },
    rugosite: { titre: "Rugosité imposée", texte: "<p>Vide : rugosité du matériau (0,007 mm pour le cuivre et les plastiques, 0,09 mm pour l'acier, guide Caleffi 2006, § 2.4). Une valeur saisie remplace celle de tous les tubes : 0,2 à 1 mm pour un réseau existant entartré ou corrodé.</p>" },
    soupape: { titre: "Soupape de sécurité", texte: "<p>Pression de tarage : elle fixe la pression finale du vase (NF EN 12828+A1, annexe D), moins l'écart de fermeture de la soupape (0,5 bar pour les soupapes marquées H, E.4.6).</p>" },
    volautres: { titre: "Volume des appareils", texte: "<p>Eau contenue dans les générateurs, ballons tampons et échangeurs, à ajouter à celle des tuyauteries et des émetteurs (fiches des fabricants).</p>" },
    altvase: { titre: "Altitude du vase", texte: "<p>Altitude du point de raccordement du vase ; vide, celle du pied du circuit. Elle fixe la pression statique jusqu'au point haut.</p>" },
    mode: { titre: "Mode du circuit", texte: "<p>Chauffage ou eau glacée : un régime. Réversible 2 tubes : les mêmes tubes servent en chaud et en froid, au plus grand diamètre des deux. 4 tubes : deux réseaux sur le même tracé, chacun son diamètre.</p>" },
    foisonnement: { titre: "Foisonnement", texte: "<p>Coefficient entre 0 et 1 appliqué au seul débit de la pompe, choix de l'ingénieur (la NF EN 12828+A1, § 4.3.1, demande d'examiner la diversité de la demande). Les tronçons restent au débit total.</p>" },
    hauteur: { titre: "Hauteur", texte: "<p>Hauteur du point au-dessus du plancher de son niveau, en mètres : elle sert au volume et au vase (point haut).</p>" },
    nombre: { titre: "Nombre identique", texte: "<p>Logements ou zones identiques desservis depuis ce point : la puissance saisie est celle d'une unité.</p>" },
    puissance: { titre: "Puissance", texte: "<p>Puissance de l'émetteur ou d'une unité du groupe au régime nominal, tirée de Pléiades (déperditions, apports) ou du choix de l'émetteur.</p>" },
    dpemetteur: { titre: "Perte de charge de l'émetteur", texte: "<p>Perte de charge de l'émetteur à son débit nominal, lue sur la fiche du fabricant.</p>" },
    dpantenne: { titre: "Perte de charge de l'antenne", texte: "<p>Perte de charge du groupe, de son point de raccordement jusqu'à son émetteur le plus défavorisé, émetteur compris.</p>" },
    volume: { titre: "Volume d'eau", texte: "<p>Eau contenue dans l'émetteur, ou dans une unité du groupe, pour le vase d'expansion.</p>" },
    organe: { titre: "Organe terminal", texte: "<p>Robinet ou vanne à préréglage : l'outil donne le Kv de réglage. Robinet auto-équilibrant ou vanne indépendante de la pression : pression minimale comptée, maximale contrôlée. Vanne 2 voies : Kvs pour une autorité de 0,5 si vide (guide COSTIC 2018, p. 78).</p>" },
    autorite: { titre: "Autorité", texte: "<p>Perte de la vanne grande ouverte divisée par la même plus celle du circuit à débit variable ; entre 0,33 et 0,5 (guide COSTIC 2018, p. 25 et 78).</p>" },
    longueur: { titre: "Longueur", texte: "<p>Longueur du tronçon, une seule fois : l'outil compte l'aller et le retour.</p>" },
    zeta: { titre: "Pertes singulières", texte: "<p>Vide : forfait du projet. Sinon, somme des coefficients ζ des accidents du tronçon, aller et retour confondus (guide COSTIC 2018, p. 86 : coude 90° R/D 1,5 : 0,5 ; té en séparation, branche : 1,5...).</p>" },
    soussol: { titre: "Pose en sous-sol", texte: "<p>Change la vitesse limite contre le bruit des gros tubes acier (guide RAGE 2015, figure 4-1) ; les tronçons sont en étage par défaut.</p>" },
    kvs: { titre: "Kvs", texte: "<p>Kv de la vanne grande ouverte, en m³/h sous 1 bar (fiche du fabricant). L'outil en déduit le Kv de réglage.</p>" }
  };

  /* ---------------- démarrage */
  CHARTE.poserIcones();
  CHARTE.initTheme();
  CHARTE.initAide(AIDES_PAGE);
  CHARTE.initModales({ apropos: APROPOS, synthese });
  initAffaire();
  parametres();
  syn.normaliser();
  if (!syn.sel) { const s = circuits()[0]; if (s) syn.sel = { type: "noeud", id: s.id }; }
  recalculer(false);
  panneau();
  let cadre = false;
  CHARTE.initOnglets("calculette_ch_onglet", id => { if (id === "reseau" && !cadre) { cadre = true; requestAnimationFrame(() => syn.cadrer()); } });

  /* ---------------- pilotage par une IA : window.B27 et outils WebMCP (src/api_ia.js, partie
     commune src/pilotage_ia.js). Un agent lit, charge ou calcule un réseau et produit la note. */
  function affaireIA(champs) {
    reseau.affaire = NB.affaireParDefaut(reseau.affaire);
    for (const [k] of NB.CHAMPS_AFFAIRE) if (champs[k] != null) reseau.affaire[k] = String(champs[k]);
    if (champs.projet != null) reseau.projet = reseau.affaire.projet;
    memoriser(); initAffaire();
  }
  if (window.B27_IA) window.B27_IA.brancherPage({
    cle: CLE, versionTrace: Synoptique.VERSION_TRACE,
    reseau: () => reseau, resultat: () => resultat,
    installer: (r, disposer) => { reseau = r; const k = disposer ? syn.disposer() : 0; remplacer(r); return k; },
    pret: () => !!(resultat && reseau.troncons.length && Object.values(resultat.regimes || {}).some(R => Object.values(R.circuits || {}).some(c => c.q > 0))),
    affaire: affaireIA,
    note: () => note()
  });
})();
