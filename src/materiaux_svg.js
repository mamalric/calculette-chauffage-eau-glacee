/* Vignettes des matériaux de canalisation : un bout de tube vu en perspective, ombré comme un
   rendu 3D (dégradés et reflet), avec sa coupe au bout (épaisseur de paroi, couches du
   multicouche). Demande de Marius du 2026-11-29 : reconnaître le matériau d'un coup d'œil plutôt
   que de lire une liste. Global MATERIAUX_SVG. */
(function (racine) {
  "use strict";
  // Teintes du fût, de l'ombre au reflet ; paroi (coupe) ; intérieur ; épaisseur relative de paroi
  const M = {
    cuivre: { fut: ["#4a240d", "#9c5527", "#e08f55", "#ffd9b8", "#c06a32", "#5a2e12"], coupe: "#d9874a", paroi: 0.12 },
    inox: { fut: ["#3f444a", "#8c949b", "#d4d9dd", "#ffffff", "#a3abb2", "#4c5258"], coupe: "#c3c9ce", paroi: 0.1 },
    pvcc63: { fut: ["#6f6553", "#b8ad97", "#e6dcc8", "#fbf7ee", "#cfc4ae", "#7a705d"], coupe: "#e2d6bd", paroi: 0.16 },
    pvcc4: { fut: ["#6f6553", "#b8ad97", "#e6dcc8", "#fbf7ee", "#cfc4ae", "#7a705d"], coupe: "#e2d6bd", paroi: 0.24 },
    pex: { fut: ["#0c2a57", "#245fae", "#4f8fe0", "#b7d6fa", "#3b78c9", "#123b73"], coupe: "#5d97e0", paroi: 0.2 },
    ppr: { fut: ["#173d1a", "#3a7e35", "#62ad55", "#c6ecb6", "#4c9443", "#1d4a20"], coupe: "#6db35f", paroi: 0.26 },
    multicouche: { fut: ["#7f858b", "#c9cdd2", "#eef0f2", "#ffffff", "#dadde1", "#8a9096"], coupe: "#f4f5f6", paroi: 0.22, alu: true },
    galva: { fut: ["#3a3f44", "#7d848a", "#aeb5bb", "#e2e6e9", "#959ca2", "#42474c"], coupe: "#a9b0b6", paroi: 0.16, paillettes: true },
    // Aciers du chauffage (Calculette Chauffage et eau glacée) : rendus Blender depuis le
    // 2026-11-30 ; ces teintes ne servent plus qu'en secours
    acier: { fut: ["#121314", "#2c2f31", "#4b5053", "#8d9396", "#3a3e41", "#161819"], coupe: "#6f7477", paroi: 0.16 },
    acierLeger: { fut: ["#121314", "#2c2f31", "#4b5053", "#8d9396", "#3a3e41", "#161819"], coupe: "#6f7477", paroi: 0.11 },
    acierPression: { fut: ["#1b1d1f", "#34383b", "#575d61", "#a0a6aa", "#454a4e", "#1f2224"], coupe: "#7c8185", paroi: 0.13 }
  };
  const IMAGES = new Set(["cuivre", "inox", "pvcc63", "pvcc4", "pex", "ppr", "multicouche", "galva", "acier", "acierLeger", "acierPression"]);
  let n = 0;
  function svg(id, l, h) {
    const m = M[id] || M.cuivre, k = "mt" + (++n);
    l = l || 120; h = h || 48;
    const cy = 24, r = 15, x0 = 10, x1 = 96, rx = 6, ri = r * (1 - m.paroi);
    const stops = m.fut.map((c, i) => `<stop offset="${[0, .22, .42, .52, .7, 1][i]}" stop-color="${c}"/>`).join("");
    let paillettes = "";
    if (m.paillettes) {
      // fleurs de zinc : petites taches claires et sombres sur le fût
      const pts = [[22, 14, 3], [34, 29, 2.4], [47, 17, 2.8], [58, 33, 2.2], [70, 13, 2.6], [83, 27, 3], [28, 36, 2], [64, 22, 2], [88, 16, 2.2], [41, 24, 1.8]];
      paillettes = pts.map(([x, y, s], i) => `<path d="M${x} ${y - s}l${s * .9} ${s * .6}l-${s * .2} ${s * 1.1}l-${s * 1.1} ${s * .2}l-${s * .5} -${s}z" fill="${i % 2 ? "#ffffff" : "#2e3338"}" opacity="${i % 2 ? .28 : .16}"/>`).join("");
    }
    const anneaux = m.alu
      ? `<ellipse cx="${x1}" cy="${cy}" rx="${rx}" ry="${r}" fill="${m.coupe}" stroke="#9aa0a6" stroke-width=".6"/>` +
        `<ellipse cx="${x1}" cy="${cy}" rx="${rx * .86}" ry="${r * .86}" fill="url(#${k}a)"/>` +
        `<ellipse cx="${x1}" cy="${cy}" rx="${rx * .8}" ry="${r * .8}" fill="#f4f5f6"/>`
      : `<ellipse cx="${x1}" cy="${cy}" rx="${rx}" ry="${r}" fill="${m.coupe}" stroke="rgba(0,0,0,.25)" stroke-width=".6"/>`;
    return `<svg class="tube-3d" width="${l}" height="${h}" viewBox="0 0 106 48" aria-hidden="true">
<defs><linearGradient id="${k}f" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>
<radialGradient id="${k}i" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#3a3f44"/><stop offset="1" stop-color="#0d0f11"/></radialGradient>
<linearGradient id="${k}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d949a"/><stop offset=".45" stop-color="#eef1f3"/><stop offset="1" stop-color="#7b8288"/></linearGradient>
<radialGradient id="${k}o" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="${(x0 + x1) / 2}" cy="${cy + r + 4}" rx="${(x1 - x0) / 2 + 6}" ry="4" fill="url(#${k}o)"/>
<ellipse cx="${x0}" cy="${cy}" rx="${rx}" ry="${r}" fill="url(#${k}f)"/>
<rect x="${x0}" y="${cy - r}" width="${x1 - x0}" height="${2 * r}" fill="url(#${k}f)"/>
${paillettes}
<path d="M${x0} ${cy - r * .55}H${x1}" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/>
${anneaux}
<ellipse cx="${x1}" cy="${cy}" rx="${rx * (ri / r)}" ry="${ri}" fill="url(#${k}i)"/>
</svg>`;
  }
  /* Rendu réaliste fait par Blender (tests/rendu_materiaux.py) : le tube avec son raccord typique
     (manchon à braser, raccord à sertir, manchon collé, polyfusion, filetage, soudure), sa couleur et sa
     brillance. Le dessin SVG ci-dessus reste en secours si l'image manque. */
  function rendu(id, l, h) {
    if (!M[id]) id = "cuivre";
    if (!IMAGES.has(id)) return svg(id, l, h);
    return `<img class="tube-3d" src="img/materiaux/${id}.webp?v=8" width="${l}" height="${h}" alt="" onerror="this.outerHTML=MATERIAUX_SVG.svg('${id}',${l},${h})">`;
  }
  racine.MATERIAUX_SVG = { svg, rendu, TEINTES: M };
})(this);
