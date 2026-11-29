#!/usr/bin/env node
/* Calculette Chauffage et eau glacée : serveur MCP local (transport stdio), sans dépendance.
   Il expose les outils de src/api_ia.js qui tournent partout (catalogue, exemple, calcul) ; la
   note de calcul, elle, se produit dans la page (outil chauffage_eau_glacee_note en WebMCP ou
   window.B27.note()). La boucle du serveur (MCP 2026-07-28 et 2025-11-25) est la partie commune
   des outils B27 (src/pilotage_ia.js).
   Usage :
     node src/mcp_serveur.js                 serveur MCP
     node src/mcp_serveur.js --description   écrit la description publiée (b27-outil.json) */
"use strict";
const IA = require("./api_ia.js");
require("./pilotage_ia.js").serveurMCP({
  outil: IA.OUTIL,
  outils: IA.outils(),
  description: IA.description,
  etiquette: "chauffage-eau-glacee",
  instructions: `${IA.OUTIL.description} Commencer par chauffage_eau_glacee_catalogue et chauffage_eau_glacee_exemple pour le format ; chauffage_eau_glacee_calculer rend, pour chaque circuit et chaque régime, le débit et la HMT de la pompe, puis les tronçons, les réglages et le vase. Chaque résumé dit s'il est conforme, cite le texte dans ses alertes et liste les valeurs prises par défaut (completions) : les rapporter à l'utilisateur. La note de calcul se produit dans la page ${IA.OUTIL.url} (outils WebMCP ou window.B27.note()). ${IA.OUTIL.avertissement}`
});
