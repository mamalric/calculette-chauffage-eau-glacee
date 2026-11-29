---
id: 2026-11-29-calculette-chauffage-eau-glacee    # AAAA-MM-JJ-slug, écrit une fois, jamais modifié (même si le dossier bouge)
nom: Calculette Chauffage et eau glacée
type: application
statut: en_cours
pitch: Réseaux de chauffage et d'eau glacée sur synoptique : débits, diamètres, pompes, équilibrage, vase et note de calcul.
cree: 2026-11-29
maj: 2026-11-30
tags: [chauffage, eau-glacee, hydraulique, calculette, nf-en-12828, equilibrage]
stack: HTML + CSS + JS vanilla, une seule page, sans build (comme la Calculette Eau froide)
lancer: double-clic sur start.bat (serveur local, port 8793) ou ouvrir index.html ; tests : node tests/test_hydraulique.js et node tests/test_ia.js
site: https://mamalric.github.io/calculette-chauffage-eau-glacee/
depot: https://github.com/mamalric/calculette-chauffage-eau-glacee
---

# Calculette Chauffage et eau glacée

## Objectif
Donner aux chargés d'affaires CVC de B27 une calculette web, publiée sur le Hub B27, pour dimensionner un réseau hydraulique fermé de chauffage ou d'eau glacée saisi sur un synoptique : débits, diamètres, point de fonctionnement de la pompe de chaque circuit, grille d'équilibrage, vase d'expansion, et une note de calcul à la charte B27. Elle reprend l'application de la Calculette Eau froide (interface, synoptique, note, pilotage par une IA) et applique ses propres textes (NF EN 12828+A1, NF DTU 65.16, NF DTU 65.11, arrêtés du 4 août 2021 et du 3 mai 2007).

## État actuel
Vision proposée le 2026-11-29 dans `docs/cahier-des-charges.md`, en discussion avec Marius. Tranchés : le périmètre (la distribution en v1, le local technique en v2) les critères de dimensionnement (15 mmCE/m au plus, guide COSTIC 2018) la saisie (émetteurs et groupes au choix) un tracé à deux régimes (réversible 2 tubes, 4 tubes) le débit variable au régime nominal, la carte du Hub et l'identifiant. Carte du parcours version 1 validée le 2026-11-29. Le moteur hydraulique est codé (`src/hydraulique.js`) et testé (`tests/test_hydraulique.js`, dont l'exemple chiffré du guide COSTIC), avec une rugosité par matériau tirée du guide Caleffi 2006 (§ 2.4) les tubes acier (NF EN 10255 série moyenne, soudé série légère, NF EN 10216-1 ou 10217-1, d'après le NF DTU 61.1 P7, tableau A.2), le choix du diamètre au plus près de 10 mmCE/m sans dépasser 15 et l'alerte des vitesses limites contre le bruit (guide RAGE Circuits hydrauliques 2015) ; 23 tests, l'exemple COSTIC retrouvé à 0,1 % près sur la HMT avec l'acier soudé série légère. La page est codée (`index.html`, `src/page.js`) à partir des briques de la Calculette Eau froide (synoptique, charte, note B27), avec l'aller et le retour en double trait, et vérifiée dans le navigateur sur l'exemple : saisie, tracé, émetteurs et groupes, mode réversible et choix du régime affiché, résultats par circuit, tronçon et émetteur, réglages d'équilibrage, vase, note de calcul. Pilotable par une IA (convention `b27-outil 1`, partie commune `src/pilotage_ia.js`) : `window.B27` et outils WebMCP dans la page, `llms.txt` et `b27-outil.json` à la racine, serveur MCP local `src/mcp_serveur.js`, module `src/api_ia.js` partagé avec la page (même passage au moteur) ; 10 tests dans `tests/test_ia.js`, et `window.B27` vérifié dans la page (charger, disposer, lire, note, restaurer). Publiée le 2026-11-29 à la demande de Marius : dépôt GitHub public `mamalric/calculette-chauffage-eau-glacee`, GitHub Pages depuis `main`, carte du Hub "Dimensionnement des réseaux de chauffage et d'eau glacée" en catégorie Chauffage avec le badge bêta ; calculette et carte vérifiées en ligne.

## Prochaine étape
Faire essayer la calculette en ligne à Marius sur une affaire et relire la note ; essayer les organes de tronçon, les vannes 2 voies, les vannes indépendantes de la pression et le mode 4 tubes. Corriger selon ses retours, puis republier (commit et push sur `main`) à sa demande.

## Utilisation
En local : double-clic sur `start.bat`, qui sert le dossier sur http://localhost:8793 et ouvre la page. Bouton Exemple pour un petit réseau de radiateurs ; Note de calcul pour la note à la charte B27, à enregistrer en PDF par l'impression du navigateur. Tests : `node tests/test_hydraulique.js` (moteur) et `node tests/test_ia.js` (pilotage par une IA) depuis le dossier du projet (Node, sans dépendance). Serveur MCP pour Claude Code : `claude mcp add chauffage-eau-glacee -- node "<dossier>/src/mcp_serveur.js"`.
