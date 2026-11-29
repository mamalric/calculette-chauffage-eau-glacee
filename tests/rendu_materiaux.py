# Rendus réalistes des matériaux de canalisation, avec leur raccord typique, par Blender sans
# interface. Demande de Marius du 2026-11-29 : reconnaître un matériau à son raccord et à sa
# brillance, pas seulement à sa couleur.
#   blender -b -P tests/rendu_materiaux.py            (tous les matériaux)
#   blender -b -P tests/rendu_materiaux.py -- cuivre  (un seul)
# Sortie : img/materiaux/<id>.webp (fond transparent), lue par src/materiaux_svg.js.
# Repris de la Calculette Eau froide (même scène, même lumière, mêmes tés) ; les trois aciers du
# chauffage y sont ajoutés le 2026-11-30 à la demande de Marius : acier, acierLeger, acierPression.
import bpy, bmesh, math, os, sys

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(RACINE, "img", "materiaux")
os.makedirs(SORTIE, exist_ok=True)

# ---------------------------------------------------------------- matières (Principled BSDF)
def matiere(nom, couleur, metal=0.0, rugo=0.4, coat=0.0, taches=False, grain=0.0):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*couleur, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rugo
    if coat:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.08
    if taches:
        # fleurs de zinc de l'acier galvanisé : cellules de Voronoï qui font varier la rugosité
        nt = m.node_tree
        v = nt.nodes.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = 9
        r = nt.nodes.new("ShaderNodeMapRange")
        r.inputs["To Min"].default_value = rugo - 0.18; r.inputs["To Max"].default_value = rugo + 0.18
        nt.links.new(v.outputs["Color"], r.inputs["Value"])
        nt.links.new(r.outputs["Result"], b.inputs["Roughness"])
    if grain:
        # surface granuleuse de la fonte : bruit fin en relief
        nt = m.node_tree
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 60; n.inputs["Detail"].default_value = 8
        bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = grain
        nt.links.new(n.outputs["Fac"], bp.inputs["Height"]); nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m

def M():
    return {
        "cuivre": matiere("cuivre", (0.95, 0.52, 0.34), 1, 0.1),
        "cuivre_tube": matiere("cuivre_tube", (0.72, 0.38, 0.22), 1, 0.36),
        "nickel": matiere("nickel", (0.86, 0.86, 0.84), 1, 0.14),
        "brasure": matiere("brasure", (0.86, 0.84, 0.78), 1, 0.38),
        "inox": matiere("inox", (0.80, 0.81, 0.82), 1, 0.12),
        "inox_mat": matiere("inox_mat", (0.74, 0.75, 0.76), 1, 0.3),
        "vert_id": matiere("vert_id", (0.05, 0.55, 0.15), 0, 0.35),
        "pvcc": matiere("pvcc", (0.80, 0.64, 0.40), 0, 0.42),
        "pvcc_raccord": matiere("pvcc_raccord", (0.72, 0.56, 0.34), 0, 0.5),
        "pvcc4": matiere("pvcc4", (0.42, 0.44, 0.46), 0, 0.42),
        "pvcc4_raccord": matiere("pvcc4_raccord", (0.36, 0.38, 0.40), 0, 0.5),
        "per": matiere("per", (0.05, 0.22, 0.75), 0, 0.28, coat=0.3),
        "laiton": matiere("laiton", (0.88, 0.68, 0.32), 1, 0.25),
        "plastique_noir": matiere("plastique_noir", (0.03, 0.03, 0.03), 0, 0.45),
        "plastique_rouge": matiere("plastique_rouge", (0.75, 0.05, 0.04), 0, 0.4),
        "plastique_blanc": matiere("plastique_blanc", (0.92, 0.92, 0.90), 0, 0.45),
        "plastique_bleu": matiere("plastique_bleu", (0.02, 0.16, 0.85), 0, 0.4),
        "ppr": matiere("ppr", (0.04, 0.28, 0.07), 0, 0.33, coat=0.2),
        "blanc": matiere("blanc", (0.93, 0.93, 0.92), 0, 0.3, coat=0.3),
        "alu": matiere("alu", (0.62, 0.64, 0.67), 1, 0.3),
        "galva": matiere("galva", (0.50, 0.52, 0.54), 1, 0.5, taches=True),
        "fonte_galva": matiere("fonte_galva", (0.55, 0.57, 0.58), 1, 0.62, taches=True, grain=0.5),
        "ptfe": matiere("ptfe", (0.95, 0.95, 0.94), 0, 0.55),
        # aciers du chauffage
        "acier_noir": matiere("acier_noir", (0.07, 0.07, 0.075), 1, 0.42, coat=0.45),
        "acier_filete": matiere("acier_filete", (0.55, 0.56, 0.57), 1, 0.3),
        "fonte_noire": matiere("fonte_noire", (0.06, 0.06, 0.06), 1, 0.6, grain=0.5),
        "filasse": matiere("filasse", (0.62, 0.47, 0.26), 0, 0.95, grain=1.2),
        "acier_brut": matiere("acier_brut", (0.20, 0.205, 0.21), 1, 0.48),
        "soudure": matiere("soudure", (0.34, 0.33, 0.32), 1, 0.5, grain=1.4),
        "revenu": matiere("revenu", (0.17, 0.13, 0.10), 1, 0.5, grain=0.3),
        "calamine": matiere("calamine", (0.15, 0.16, 0.18), 1, 0.62, grain=0.15),
        "acier_forge": matiere("acier_forge", (0.11, 0.11, 0.115), 1, 0.5, grain=0.3),
        "peinture_blanche": matiere("peinture_blanche", (0.92, 0.92, 0.90), 0, 0.6),
        "interieur": matiere("interieur", (0.02, 0.02, 0.02), 0, 0.8),
    }

# ---------------------------------------------------------------- formes (axe des tubes : X)
def lisser(o):
    for p in o.data.polygons: p.use_smooth = True

def tube(r, paroi, x0, x1, mat, n=96, interieur=None):
    """Tube creux de x0 à x1, rayon extérieur r, paroi visible aux extrémités."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=x1 - x0, location=((x0 + x1) / 2, 0, 0), rotation=(0, math.pi / 2, 0))
    o = bpy.context.object
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if len(f.verts) > 4], context="FACES")
    bm.to_mesh(o.data); bm.free()
    s = o.modifiers.new("paroi", "SOLIDIFY"); s.thickness = paroi; s.offset = -1; s.use_even_offset = True
    s.material_offset = 1 if interieur else 0
    o.data.materials.append(mat)
    if interieur: o.data.materials.append(interieur)
    lisser(o)
    return o

def anneau(R, r, x, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=(x, 0, 0), rotation=(0, math.pi / 2, 0), major_segments=96, minor_segments=24)
    o = bpy.context.object; o.data.materials.append(mat); lisser(o); return o

def six_pans(r, x0, x1, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=r, depth=x1 - x0, location=((x0 + x1) / 2, 0, 0), rotation=(0, math.pi / 2, 0))
    o = bpy.context.object; o.data.materials.append(mat)
    b = o.modifiers.new("chanfrein", "BEVEL"); b.width = 0.05; b.segments = 2
    return o

def plein(r, x0, x1, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=r, depth=x1 - x0, location=((x0 + x1) / 2, 0, 0), rotation=(0, math.pi / 2, 0))
    o = bpy.context.object; o.data.materials.append(mat); lisser(o)
    b = o.modifiers.new("chanfrein", "BEVEL"); b.width = 0.04; b.segments = 3; b.limit_method = "ANGLE"
    return o

def trou(x, mat):
    # trou de contrôle de la douille, sur le dessus
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.07, depth=0.1, location=(x, -0.35, 1.13), rotation=(math.radians(-17), 0, 0))
    bpy.context.object.data.materials.append(mat)

def fenetre(x, mat):
    # fenêtre de la bague plastique (on y voit le tube enfoncé)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -0.5, 1.36), rotation=(math.radians(-20), 0, 0))
    o = bpy.context.object; o.scale = (0.2, 0.32, 0.12); o.data.materials.append(mat)

ANGLE = math.radians(-35)   # côté du tube tourné vers la caméra : y < 0, vers le haut

def pastille(x, mat, r=1.22):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.2, location=(x, r * math.sin(ANGLE), r * math.cos(ANGLE)), rotation=(ANGLE, 0, 0))
    o = bpy.context.object; o.data.materials.append(mat); lisser(o); o.scale = (1, 1, 0.6)

def trait(x0, x1, r, mat):
    # trait de marquage le long du tube
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (r + 0.003) * math.sin(ANGLE), (r + 0.003) * math.cos(ANGLE)), rotation=(ANGLE, 0, 0))
    o = bpy.context.object; o.scale = (x1 - x0, 0.09, 0.01); o.data.materials.append(mat)

# ---------------------------------------------------------------- un té par matériau
# Demande de Marius du 2026-11-29 : un té, plus représentatif qu'un manchon. Centre du té en x = C ;
# trois bras : "g" (vers -x, tube ouvert dont on voit la coupe), "d" (vers +x), "h" (vers le haut).
# Les distances se comptent depuis le centre, le long du bras.
C = 1.0
def P(bras, d): return (C - d, 0, 0) if bras == "g" else (C + d, 0, 0) if bras == "d" else (C, 0, d)
def ROT(bras): return (0, math.pi / 2, 0) if bras in ("g", "d") else (0, 0, 0)
def milieu(bras, d0, d1): return P(bras, (d0 + d1) / 2)

def cyl(bras, r, d0, d1, mat, n=96, chanfrein=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=abs(d1 - d0), location=milieu(bras, d0, d1), rotation=ROT(bras))
    o = bpy.context.object; o.data.materials.append(mat); lisser(o)
    if chanfrein:
        b = o.modifiers.new("chanfrein", "BEVEL"); b.width = 0.04; b.segments = 3; b.limit_method = "ANGLE"
    return o

def tor(bras, R, r, d, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=P(bras, d), rotation=ROT(bras), major_segments=96, minor_segments=24)
    o = bpy.context.object; o.data.materials.append(mat); lisser(o); return o

def creux(bras, r, paroi, d0, d1, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=r, depth=abs(d1 - d0), location=milieu(bras, d0, d1), rotation=ROT(bras))
    o = bpy.context.object
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if len(f.verts) > 4], context="FACES")
    bm.to_mesh(o.data); bm.free()
    m = o.modifiers.new("paroi", "SOLIDIFY"); m.thickness = paroi; m.offset = -1; m.use_even_offset = True
    o.data.materials.append(mat); lisser(o); return o

# côté tourné vers la caméra : pour les bras horizontaux, en haut vers l'avant ; pour le bras haut, vers l'avant gauche
VUE_H = (-0.72, -0.69)
def face(bras, d, R):
    if bras == "h": return (C + R * VUE_H[0], R * VUE_H[1], d)
    x = P(bras, d)[0]; return (x, R * math.sin(ANGLE), R * math.cos(ANGLE))

def point_vert(bras, d, R, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.17, location=face(bras, d, R))
    o = bpy.context.object; o.data.materials.append(mat); lisser(o)

def trait_bras(bras, d0, d1, mat):
    a, b = P(bras, d0)[0], P(bras, d1)[0]
    trait(min(a, b), max(a, b), 1.0, mat)

def fenetre_bras(bras, d, mat):
    if bras == "h": return
    fenetre(P(bras, d)[0], mat)

def trou_bras(bras, d, mat):
    if bras == "h": return
    trou(P(bras, d)[0], mat)

def tuyaux(m, mat, paroi, entree, haut=3.6, ext=None):
    """Tube gauche (bout ouvert), droit et montant, enfoncés dans le té jusqu'à la distance entree."""
    creux("g", 1, paroi, entree, C + 4.5, mat); creux("d", 1, paroi, entree, 6.0, mat)
    if haut > entree: creux("h", 1, paroi, entree, haut, mat)

def marquage(texte, x, h, mat, r=1.0):
    """Texte peint sur le tube de droite, côté caméra, lu le long du tube."""
    bpy.ops.object.text_add(location=(x, (r + 0.012) * math.sin(ANGLE), (r + 0.012) * math.cos(ANGLE)), rotation=(-ANGLE, 0, 0))
    o = bpy.context.object
    o.data.body = texte; o.data.size = h; o.data.align_x = "CENTER"; o.data.align_y = "CENTER"
    o.data.materials.append(mat)
    return o

BRAS = ("g", "d", "h")
def modele(id, m):
    if id in ("cuivre", "inox"):
        # té à sertir : corps lisse, un bourrelet (joint torique dedans) près de chaque bouche, lèvre
        # courte au-delà ; inox : pastille verte sur chaque bourrelet et trait vert sur les tubes
        corps, tubem = (m["cuivre"], m["cuivre_tube"]) if id == "cuivre" else (m["inox"], m["inox"])
        tuyaux(m, tubem, 0.08, 1.4)
        for b in BRAS:
            L = 2.2
            cyl(b, 1.1, 0, L, corps)
            tor(b, 1.17, 0.24, L - 0.42, corps)
            if id == "inox": point_vert(b, L - 0.42, 1.38, m["vert_id"])
        if id == "inox":
            trait_bras("g", 2.6, C + 4.2, m["vert_id"]); trait_bras("d", 2.6, 6.0, m["vert_id"])
    elif id in ("pvcc63", "pvcc4"):
        # té à coller : corps épais et lisse, collerette à chaque bouche
        k, w = ("pvcc", 0.13) if id == "pvcc63" else ("pvcc4", 0.2)
        tuyaux(m, m[k], w, 0.9)
        for b in BRAS:
            cyl(b, 1.24, 0, 1.45, m[k + "_raccord"])
            cyl(b, 1.31, 1.2, 1.45, m[k + "_raccord"])
    elif id == "ppr":
        # té polyfusion vert : trois bouches lisses à collerette, tube vert dans chacune
        tuyaux(m, m["ppr"], 0.3, 0.9)
        for b in BRAS:
            cyl(b, 1.3, 0, 1.6, m["ppr"]); cyl(b, 1.37, 1.38, 1.6, m["ppr"])
    elif id in ("pex", "multicouche"):
        # té à sertir : corps laiton ; à chaque bouche une bague plastique puis une douille inox à
        # bord roulé et trou de contrôle
        k = "per" if id == "pex" else "blanc"
        bague = m["plastique_blanc"] if id == "pex" else m["plastique_bleu"]
        creux("g", 1, 0.1 if id == "multicouche" else 0.2, 1.0, C + 4.5, m[k])
        if id == "multicouche":
            creux("g", 0.9, 0.05, 1.0, C + 4.495, m["alu"]); creux("g", 0.85, 0.12, 1.0, C + 4.49, m["blanc"])
        creux("d", 1, 0.2, 1.0, 6.0, m[k]); creux("h", 1, 0.2, 1.3, 3.7, m[k])
        # d'après une photo de Marius : corps laiton bien visible, bague plastique fine à la jonction
        for b in BRAS:
            L = 2.7
            cyl(b, 1.16, 0, 1.05, m["laiton"])
            cyl(b, 1.3, 1.05, 1.2, bague)
            cyl(b, 1.17, 1.2, L, m["inox"]); tor(b, 1.13, 0.07, L, m["inox"]); trou_bras(b, L - 0.35, m["interieur"])
    elif id == "galva":
        # té en fonte malléable galvanisée, granuleuse, bande renforcée à chaque bouche ; ruban PTFE
        # blanc sur les filets à l'entrée ; filetage visible au bout du tube ouvert
        tuyaux(m, m["galva"], 0.16, 1.2)
        for i in range(9): tor("g", 0.97, 0.045, C + 4.5 - 0.12 - i * 0.11, m["galva"])
        for b in BRAS:
            cyl(b, 1.22, 0, 1.5, m["fonte_galva"]); cyl(b, 1.36, 1.15, 1.5, m["fonte_galva"])
            e = 1.95 if b != "h" else 1.7
            cyl(b, 1.04, 1.5, e, m["ptfe"], chanfrein=False)
            for i in range(3): tor(b, 1.04, 0.025, 1.56 + i * 0.12, m["ptfe"])
    elif id == "acier":
        # NF EN 10255 série moyenne, filetable : tube noir verni, té fileté en fonte malléable noire
        # à bande renforcée, filasse au pied de chaque bouche ; filets nus (vernis enlevé) au bout ouvert
        tuyaux(m, m["acier_noir"], 0.16, 1.2)
        for i in range(9): tor("g", 0.97, 0.045, C + 4.5 - 0.12 - i * 0.11, m["acier_filete"])
        for b in BRAS:
            cyl(b, 1.22, 0, 1.5, m["fonte_noire"]); cyl(b, 1.36, 1.15, 1.5, m["fonte_noire"])
            e = 1.85 if b != "h" else 1.7
            cyl(b, 1.045, 1.5, e, m["filasse"], chanfrein=False)
            for i in range(3): tor(b, 1.05, 0.035, 1.55 + i * 0.1, m["filasse"])
    elif id in ("acierLeger", "acierPression"):
        # tubes soudés bout à bout sur un té à souder de même diamètre extérieur : cordon de soudure
        # à chaque bouche, teintes de revenu de part et d'autre. Série légère : paroi mince, té formé
        # en acier brut. NF EN 10216-1 ou 10217-1 : paroi épaisse, té forgé, tube en calamine et
        # marquage de la norme peint le long du tube.
        leger = id == "acierLeger"
        tubem = m["acier_noir"] if leger else m["calamine"]
        corps = m["acier_brut"] if leger else m["acier_forge"]
        E = 1.6
        tuyaux(m, tubem, 0.09 if leger else 0.24, E)
        for b in BRAS:
            cyl(b, 1.0, 0, E, corps)
            for d0, d1 in ((E - 0.3, E - 0.08), (E + 0.08, E + 0.3)):
                creux(b, 1.003, 0.002, d0, d1, m["revenu"])
            tor(b, 1.0, 0.15, E, m["soudure"])
        if not leger:
            marquage("EN 10216-1", C - 3.0, 0.4, m["peinture_blanche"])

# ---------------------------------------------------------------- scène, lumière, rendu
def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"; s.cycles.samples = 96; s.cycles.use_denoising = True
    s.cycles.device = "CPU"
    s.render.resolution_x, s.render.resolution_y = 520, 300
    s.render.film_transparent = True
    s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
    w = bpy.data.worlds.new("monde"); s.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.82, 0.86, 0.92, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.3
    # studio : une grande boîte à lumière au-dessus (reflet allongé sur les métaux), une latérale, un contre-jour
    def lampe(nom, loc, rot, taille, puissance):
        l = bpy.data.lights.new(nom, "AREA"); l.size = taille; l.energy = puissance; l.shape = "RECTANGLE"; l.size_y = taille / 4
        o = bpy.data.objects.new(nom, l); o.location = loc; o.rotation_euler = rot; s.collection.objects.link(o)
    lampe("dessus", (1, -1.5, 7), (math.radians(12), 0, 0), 14, 1000)
    lampe("cote", (-8, -6, 3), (math.radians(70), 0, math.radians(-55)), 6, 420)
    lampe("contre", (4, 8, 4), (math.radians(-60), 0, math.radians(20)), 6, 380)
    # sol : ne garde que l'ombre portée
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -1.4))
    bpy.context.object.is_shadow_catcher = True
    # caméra trois-quarts, qui voit le bout ouvert du tube A
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    s.collection.objects.link(cam); s.camera = cam
    cam.data.lens = 40
    cam.location = (-11.5, -11, 5.2)
    vise = bpy.data.objects.new("vise", None); vise.location = (1.0, 0, 0.9); s.collection.objects.link(vise)
    c = cam.constraints.new("TRACK_TO"); c.target = vise; c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
    return s

IDS = ["cuivre", "inox", "pvcc63", "pvcc4", "pex", "ppr", "multicouche", "galva", "acier", "acierLeger", "acierPression"]
choix = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else IDS
for id in choix:
    s = scene()
    modele(id, M())
    s.render.image_settings.file_format = "WEBP"; s.render.image_settings.color_mode = "RGBA"; s.render.image_settings.quality = 86
    s.render.filepath = os.path.join(SORTIE, id + ".webp")
    bpy.ops.render.render(write_still=True)
    print("rendu", id)
