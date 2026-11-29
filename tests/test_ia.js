// Tests du pilotage par une IA : node tests/test_ia.js
// Module des outils (src/api_ia.js), description publiée (b27-outil.json) et serveur MCP
// (src/mcp_serveur.js) piloté comme le ferait un client : ancienne poignée de main initialize,
// puis MCP 2026-07-28 sans état. Repris des tests des Calculettes Eau froide et Eaux pluviales.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const IA = require("../src/api_ia.js");
const HY = require("../src/hydraulique.js");
let n = 0;
async function test(nom, f) { await f(); n++; console.log("ok -", nom); }
const proche = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ""} ${a} attendu ${b}`);

const C = require("../src/pilotage_ia.js");
const client = () => C.clientMCP(path.join(__dirname, "..", "src", "mcp_serveur.js"));
const META = C.META_MCP;
const P = "chauffage_eau_glacee_";
const OUTILS_PARTOUT = [P + "catalogue", P + "exemple", P + "calculer"];

(async () => {
  await test("exemple : un circuit de radiateurs dimensionné, même calcul que le moteur", () => {
    const x = IA.calculer(IA.exemple()), r = x.resume;
    assert.strictEqual(r.conforme, true, r.verdict);
    assert.strictEqual(r.circuits.length, 1);
    const c = r.circuits[0];
    // 3 niveaux x (2 x 4500 + 6000 W) = 45 kW sous 20 K
    const eau = HY.proprietes({ nature: "eau" }, 60);
    proche(c.q_m3h, 45000 / (eau.rho * eau.cp * 20) * 3600, 0.002, "débit du circuit");
    assert.strictEqual(r.terminaux.length, 6);
    assert.ok(r.troncons.every(t => t.j_mmce_m <= 15 + 1e-9), "15 mmCE/m au plus");
    assert.ok(r.equilibrage.length === 1 && r.equilibrage[0].troncon === "T2", "vanne de pied de colonne réglée");
    assert.ok(r.vases.length === 1 && r.vases[0].calcule && r.vases[0].vn_l > 0);
    const brut = HY.calculer(IA.versMoteur(x.reseau));
    assert.strictEqual(brut.regimes.chaud.circuits.C.hmt, x.resultat.regimes.chaud.circuits.C.hmt, "même passage au moteur que la page");
  });
  await test("réversible : deux régimes, puissance froide prise en compte", () => {
    const e = IA.exemple();
    e.noeuds[0].mode = "reversible";
    for (const x of e.noeuds) if (x.type === "groupe") x.puissance.froid = 3000;
    const r = IA.calculer(e).resume;
    assert.deepStrictEqual(r.circuits.map(c => c.regime).sort(), ["chaud", "froid"]);
    const t1 = r.troncons.filter(t => t.id === "T1");
    assert.strictEqual(t1.length, 2); assert.strictEqual(t1[0].di_mm, t1[1].di_mm, "mêmes tubes dans les deux régimes");
  });
  await test("réseau incomplet : erreurs lisibles, rien n'est inventé", () => {
    const r = IA.calculer({ noeuds: [{ id: "S", type: "source", mode: "vapeur" }, { id: "E", type: "groupe", organe: { type: "robinet" } }, { id: "F", type: "groupe", puissance: 1000 }],
      troncons: [{ de: "S", vers: "X", longueur: 3 }, { de: "S", vers: "E" }, { de: "E", vers: "F", longueur: 2, materiau: "fonte" }, { de: "S", vers: "F", longueur: 1 }] }).resume;
    assert.strictEqual(r.conforme, false);
    assert.ok(/invalide/.test(r.verdict));
    assert.ok(r.erreurs.some(e => /vapeur/.test(e) && /eauglacee/.test(e)), "mode inconnu, avec la liste");
    assert.ok(r.erreurs.some(e => /E : puissance \(W\) ou débit/.test(e)));
    assert.ok(r.erreurs.some(e => /robinet/.test(e) && /picv/.test(e)), "organe inconnu, avec la liste");
    assert.ok(r.erreurs.some(e => /X introuvable/.test(e)));
    assert.ok(r.erreurs.some(e => /longueur \(m\) manquante/.test(e)));
    assert.ok(r.erreurs.some(e => /fonte/.test(e) && /acierLeger/.test(e)), "matériau inconnu, avec la liste");
    assert.ok(r.erreurs.some(e => /deux tronçons y arrivent/.test(e)), "arbre");
    assert.deepStrictEqual(r.circuits, []);
    assert.ok(IA.calculer({ noeuds: [{ id: "E", type: "groupe", puissance: 10 }], troncons: [] }).resume.erreurs.some(e => /Aucun départ/.test(e)));
  });
  await test("valeurs par défaut signalées dans completions", () => {
    const r = IA.calculer({ noeuds: [{ id: "S", type: "source" }, { id: "E", type: "groupe", seul: true, etage: 1, puissance: 2000 }], troncons: [{ de: "S", vers: "E", longueur: 10 }] }).resume;
    assert.strictEqual(r.erreurs.length, 0);
    for (const m of [/parametres\.materiau = "acier"/, /parametres\.regimes = \{"chaud":\{"depart":70/, /niveaux par défaut/, /mode chauffage/, /puissance donnée en nombre/, /aucun organe terminal/, /perte de charge d'un émetteur non saisie/i])
      assert.ok(r.completions.some(c => m.test(c)), m);
    assert.strictEqual(r.conforme, true, r.verdict);
  });
  await test("schémas et catalogue : l'exemple n'emploie que des valeurs admises", () => {
    const s = IA.schema(), pn = s.properties.noeuds.items.properties, pt = s.properties.troncons.items.properties;
    for (const x of IA.exemple().noeuds) {
      assert.ok(pn.type.enum.includes(x.type));
      if (x.mode) assert.ok(pn.mode.enum.includes(x.mode));
      if (x.organe) assert.ok(pn.organe.properties.type.enum.includes(x.organe.type));
    }
    for (const t of IA.exemple().troncons) for (const o of t.organes || []) assert.ok(pt.organes.items.properties.type.enum.includes(o.type));
    assert.deepStrictEqual(pt.materiau.enum, Object.keys(HY.MATERIAUX));
    for (const o of IA.description().outils) assert.ok(/^chauffage_eau_glacee_[a-z_]+$/.test(o.name) && o.description && o.inputSchema.type === "object", o.name);
    const c = IA.catalogue();
    assert.strictEqual(c.materiaux.length, Object.keys(HY.MATERIAUX).length);
    assert.strictEqual(c.criteres_defaut.j_cible_mmce_m, 10); assert.strictEqual(c.criteres_defaut.j_max_mmce_m, 15);
    assert.ok(c.materiaux.find(m => m.id === "acier").tubes.some(t => t.di_mm === 16.1 && t.de_mm === 21.3));
  });
  await test("partie commune : copie identique à la copie maîtresse des outils B27", () => {
    const m = C.copieMaitresse();
    if (!m) { console.log("   (copie maîtresse absente de ce poste : comparaison sautée)"); return; }
    const lf = p => fs.readFileSync(p, "utf8").replace(/
/g, "
");   // fins de ligne : Git les change selon le poste
    assert.strictEqual(lf(path.join(__dirname, "..", "src", "pilotage_ia.js")), lf(m), "recopier : python _modele/_outils/pilotage-ia/copier.py <dossier>");
  });
  await test("b27-outil.json à jour (node src/mcp_serveur.js --description > b27-outil.json)", () => {
    const publie = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "b27-outil.json"), "utf8"));
    assert.deepStrictEqual(publie, JSON.parse(JSON.stringify(IA.description())));
  });
  await test("serveur MCP, ancienne poignée de main (clients 2025-11-25)", async () => {
    const c = client();
    const ini = await c.demander("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    assert.strictEqual(ini.result.protocolVersion, "2025-11-25");
    assert.ok(ini.result.capabilities.tools && ini.result.serverInfo.name === "calculette-chauffage-eau-glacee" && ini.result.instructions);
    c.notifier("notifications/initialized");
    const l = await c.demander("tools/list");
    assert.deepStrictEqual(l.result.tools.map(t => t.name), OUTILS_PARTOUT);
    assert.ok(l.result.tools.every(t => t.annotations.readOnlyHint === true && !("lieu" in t)));
    const ex = await c.demander("tools/call", { name: P + "exemple", arguments: {} });
    const r = await c.demander("tools/call", { name: P + "calculer", arguments: { reseau: ex.result.structuredContent } });
    assert.strictEqual(r.result.isError, false);
    assert.deepStrictEqual(JSON.parse(r.result.content[0].text), r.result.structuredContent, "texte = JSON du contenu structuré");
    assert.strictEqual(r.result.structuredContent.conforme, true);
    const mauvais = await c.demander("tools/call", { name: P + "calculer", arguments: { reseau: { noeuds: [], troncons: [{ de: "A", vers: "B" }] } } });
    assert.strictEqual(mauvais.result.isError, true, "réseau invalide signalé à l'agent");
    const inconnu = await c.demander("tools/call", { name: "eau_froide_cvc_calculer", arguments: {} });
    assert.strictEqual(inconnu.error.code, -32602);
    const fin = await c.fermer();
    assert.strictEqual(fin.code, 0, "fin propre à la fermeture de stdin");
    assert.ok(!fin.recus.some(m => m.id === undefined), "aucune réponse à une notification");
  });
  await test("serveur MCP 2026-07-28 : server/discover, _meta à chaque requête", async () => {
    const c = client();
    const d = await c.demander("server/discover", {});
    assert.deepStrictEqual(d.result.supportedVersions, ["2026-07-28"]);
    assert.ok(d.result._meta["io.modelcontextprotocol/serverInfo"].name === "calculette-chauffage-eau-glacee");
    const l = await c.demander("tools/list", { _meta: META });
    assert.strictEqual(l.result.tools.length, 3);
    const r = await c.demander("tools/call", { name: P + "calculer", arguments: { reseau: IA.exemple() }, _meta: META });
    assert.strictEqual(r.result.structuredContent.conforme, true);
    await c.fermer();
  });
  await test("WebMCP : outils déclarés par registerTool et exécutés comme window.B27", async () => {
    const declares = [];
    global.document = { modelContext: { registerTool: o => { declares.push(o); } } };
    const stock = {};
    global.localStorage = { getItem: k => (k in stock ? stock[k] : null), setItem: (k, v) => { stock[k] = String(v); } };
    let reseau = { parametres: {}, noeuds: [{ id: "C", type: "source", mode: "chauffage", x: 0, y: -75 }], troncons: [] }, resultat = null;
    const page = { cle: "essai", versionTrace: 3, reseau: () => reseau, resultat: () => resultat,
      pret: () => !!(resultat && Object.values(resultat.regimes || {}).some(R => Object.values(R.circuits).some(c => c.q > 0))),
      installer: r => { reseau = r; resultat = HY.calculer(IA.versMoteur(r)); return 0; },
      affaire: () => {}, note: () => { throw new Error("pas de note hors navigateur"); } };
    const B27 = IA.brancherPage(page);
    try {
      assert.deepStrictEqual(declares.map(o => o.name), [...OUTILS_PARTOUT, P + "lire", P + "charger", P + "restaurer", P + "note"]);
      assert.strictEqual(B27.webmcp, 7);
      assert.strictEqual(declares.find(o => o.name === P + "charger").annotations.readOnlyHint, false);
      const vide = await B27.appeler(P + "note", {});
      assert.strictEqual(vide.ok, false, "pas de note sans réseau");
      const ch = await declares.find(o => o.name === P + "charger").execute({ reseau: IA.exemple() });
      assert.strictEqual(ch.ok, true); assert.strictEqual(ch.disposition, "automatique");
      assert.strictEqual(ch.resume.conforme, true);
      assert.ok(JSON.parse(stock.essai_avant_ia).noeuds.length === 1, "réseau remplacé gardé");
      const refus = await B27.appeler(P + "charger", { reseau: { noeuds: [{ id: "S", type: "source" }], troncons: [{ de: "S", vers: "Z", longueur: 1 }] } });
      assert.strictEqual(refus.ok, false); assert.ok(refus.erreurs.some(e => /Z introuvable/.test(e)));
      assert.strictEqual(reseau.noeuds.length, 11, "un réseau refusé ne remplace rien");
      const re = await B27.appeler(P + "restaurer", {});
      assert.strictEqual(re.ok, true); assert.strictEqual(reseau.noeuds.length, 1, "réseau d'avant remis");
      await assert.rejects(B27.appeler("eau_froide_cvc_calculer", {}), /inconnu ici/);
    } finally { delete global.document; delete global.localStorage; }
  });
  console.log(`${n} tests passés`);
})().catch(e => { console.error(e); process.exit(1); });
