# Calculette Chauffage et eau glacée

Calculette web autonome, sans serveur ni build : dimensionnement des réseaux hydrauliques fermés bitubes de chauffage et d'eau glacée, du départ de chaque circuit aux émetteurs, saisis sur un synoptique (débits, diamètres, pertes de charge, HMT des pompes, équilibrage, deux régimes sur un même tracé, vase d'expansion selon la NF EN 12828+A1), avec sa note de calcul à la charte B27.

Ouvrir `index.html` (ou `start.bat` en local). Tests : `node tests/test_hydraulique.js` et `node tests/test_ia.js`. Pilotage par une IA : `llms.txt`. La fiche du projet est `FICHE.md`.
