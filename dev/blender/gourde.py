# Cap — gourde photoréaliste rendue avec Blender (Cycles), script réutilisable.
# Lance : blender -b -P dev/blender/gourde.py -- <dossier_sortie> [echantillons]
# Produit deux images de même cadrage (repère de gourde.js, viewBox 120 × 250, rendu ×3) :
#   gourde-vide.png  : verre fumé, anse et bouchon en métal, « 2L » imprimé ;
#   gourde-pleine.png : la même, remplie d'eau bleue jusqu'au niveau HAUT (y = 70).
# Dans l'appli, la pleine est découpée sous la surface animée de l'eau : le niveau, les vagues et
# l'inclinaison restent animés en direct, l'image garde le rendu photoréaliste (verre, réfraction, reflets).
import bpy, bmesh, math, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SORTIE = os.path.abspath(argv[0] if argv else 'rendu')
ECH = int(argv[1]) if len(argv) > 1 else 256
os.makedirs(SORTIE, exist_ok=True)

# ---------------------------------------------------------------- Repère : SVG (x, y vers le bas) → Blender (X, Z)
def P(x, y): return ((x - 60) / 100.0, (250 - y) / 100.0)

def bezier(p0, p1, p2, p3, n):
    out = []
    for i in range(1, n + 1):
        t = i / n; u = 1 - t
        out.append(tuple(u*u*u*a + 3*u*u*t*b + 3*u*t*t*c + t*t*t*d for a, b, c, d in zip(p0, p1, p2, p3)))
    return out

def quad(p0, p1, p2, n):
    out = []
    for i in range(1, n + 1):
        t = i / n; u = 1 - t
        out.append(tuple(u*u*a + 2*u*t*b + t*t*c for a, b, c in zip(p0, p1, p2)))
    return out

# Profil extérieur (côté droit), du goulot au fond — même silhouette que CORPS dans gourde.js
prof = [(76, 60)]
prof += bezier((76, 62), (76, 74), (104, 80), (105, 102), 22)
prof += [(105, 102 + k * 124 / 12) for k in range(1, 13)]
prof += quad((105, 226), (105, 238), (93, 238), 10)
prof += [(93 - k * 33 / 6, 238) for k in range(1, 7)]   # jusqu'à l'axe

def rayon_a(y):  # rayon extérieur à la hauteur y (SVG)
    for (x1, y1), (x2, y2) in zip(prof, prof[1:]):
        if min(y1, y2) <= y <= max(y1, y2) and y1 != y2:
            return x1 + (x2 - x1) * (y - y1) / (y2 - y1)
    return 60

# ---------------------------------------------------------------- Scène vide
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = ECH
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 24; sc.cycles.transmission_bounces = 24; sc.cycles.glossy_bounces = 8; sc.cycles.transparent_max_bounces = 16
sc.cycles.caustics_refractive = True; sc.cycles.caustics_reflective = True
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 360, 750, 100
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'

# Carte graphique si possible (CUDA), sinon processeur
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'CUDA'; pr.get_devices()
    ok = False
    for d in pr.devices:
        d.use = d.type in ('CUDA', 'CPU'); ok = ok or d.type == 'CUDA'
    sc.cycles.device = 'GPU' if ok else 'CPU'
    print('Rendu sur', sc.cycles.device)
except Exception as e:
    print('GPU indisponible :', e); sc.cycles.device = 'CPU'

# Monde noir : le verre montre du noir derrière lui (gourde fumée), le fond direct reste transparent
w = bpy.data.worlds.new('Monde'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0

# ---------------------------------------------------------------- Matériaux
def principled(nom, **k):
    m = bpy.data.materials.new(nom); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    for cle, v in k.items(): b.inputs[cle].default_value = v
    return m, b

verre, _ = principled('Verre fumé', **{'Base Color': (0.42, 0.43, 0.46, 1), 'Transmission Weight': 1.0, 'Roughness': 0.04, 'IOR': 1.5})
metal, bm = principled('Acier brossé', **{'Base Color': (0.85, 0.86, 0.88, 1), 'Metallic': 1.0, 'Roughness': 0.22, 'Anisotropic': 0.6})
# Stries verticales du bouchon : bandes en relief selon l'angle autour de l'axe
nt = metal.node_tree
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
at = nt.nodes.new('ShaderNodeMath'); at.operation = 'ARCTAN2'; nt.links.new(sep.outputs['Y'], at.inputs[0]); nt.links.new(sep.outputs['X'], at.inputs[1])
mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = 36; nt.links.new(at.outputs[0], mu.inputs[0])
si = nt.nodes.new('ShaderNodeMath'); si.operation = 'SINE'; nt.links.new(mu.outputs[0], si.inputs[0])
bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.0; nt.links.new(si.outputs[0], bu.inputs['Height'])
nt.links.new(bu.outputs['Normal'], bm.inputs['Normal'])
metal_strie = metal.copy(); metal_strie.name = 'Acier strié'
metal_strie.node_tree.nodes['Bump'].inputs['Strength'].default_value = 1.0
joint, _ = principled('Joint noir', **{'Base Color': (0.012, 0.012, 0.014, 1), 'Roughness': 0.45})
encre, _ = principled('Encre argentée', **{'Base Color': (0.92, 0.92, 0.95, 1), 'Metallic': 0.85, 'Roughness': 0.28})
eau = bpy.data.materials.new('Eau'); eau.use_nodes = True
en = eau.node_tree.nodes; el = eau.node_tree.links
be = en['Principled BSDF']
be.inputs['Base Color'].default_value = (1, 1, 1, 1); be.inputs['Transmission Weight'].default_value = 1.0; be.inputs['Roughness'].default_value = 0.0; be.inputs['IOR'].default_value = 1.333
# Volume : absorption bleue + légère lueur interne (l'eau d'un rendu produit, éclairée par l'arrière)
pv = en.new('ShaderNodeVolumePrincipled')
pv.inputs['Color'].default_value = (0.1, 0.3, 1.0, 1); pv.inputs['Density'].default_value = 3.0
pv.inputs['Absorption Color'].default_value = (0.02, 0.15, 0.9, 1)
pv.inputs['Emission Color'].default_value = (0.06, 0.22, 1.0, 1); pv.inputs['Emission Strength'].default_value = 1.5
el.new(pv.outputs[0], en['Material Output'].inputs['Volume'])

# ---------------------------------------------------------------- Géométrie (révolution d'un profil)
def revolution(nom, pts, mat, epaisseur=0.0, segments=128):
    me = bpy.data.meshes.new(nom); bmx = bmesh.new()
    vs_ = [bmx.verts.new((r, 0, z)) for r, z in pts]
    for a, b in zip(vs_, vs_[1:]): bmx.edges.new((a, b))
    bmx.to_mesh(me); bmx.free()
    ob = bpy.data.objects.new(nom, me); sc.collection.objects.link(ob)
    s = ob.modifiers.new('Révolution', 'SCREW'); s.steps = segments; s.render_steps = segments; s.use_merge_vertices = True; s.use_smooth_shade = True; s.use_normal_calculate = True
    if epaisseur:
        so = ob.modifiers.new('Épaisseur', 'SOLIDIFY'); so.thickness = epaisseur; so.offset = -1; so.use_even_offset = True
    sub = ob.modifiers.new('Lissage', 'SUBSURF'); sub.levels = 1; sub.render_levels = 2
    ob.data.materials.append(mat)
    return ob

corps = revolution('Verre', [P(x, y) for x, y in prof], verre, epaisseur=0.022)
# Eau : profil intérieur (paroi − épaisseur) du niveau HAUT au fond, fermée en haut et en bas
HAUT = 70
yy = [HAUT + k * (233 - HAUT) / 60 for k in range(61)]
ep = 2.6  # en unités SVG, un peu plus que le verre pour éviter les surfaces qui se touchent
pe = [(60, HAUT)] + [(rayon_a(y) - ep, y) for y in yy] + [(60, 236 - ep)]
pe = [(max(60.0, x), y) for x, y in pe]
eau_ob = revolution('Eau', [P(x, y) for x, y in pe], eau)

# Bouchon, bague, anse
def cylindre(nom, x0, y0, x1, y1, mat, bev=0.01, v=128):
    r = (x1 - x0) / 200.0; h = (y1 - y0) / 100.0
    bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r, depth=h, location=(0, 0, (250 - (y0 + y1) / 2) / 100.0))
    ob = bpy.context.object; ob.name = nom
    b = ob.modifiers.new('Biseau', 'BEVEL'); b.width = bev; b.segments = 4; b.limit_method = 'ANGLE'
    bpy.ops.object.shade_smooth(); ob.data.materials.append(mat)
    return ob
cylindre('Bouchon', 39, 28, 81, 52, metal_strie, bev=0.012)
cylindre('Bague', 42, 51, 78, 63, joint, bev=0.004)
# Anse : arc en U (même tracé que gourde.js), tube de section ronde
cu = bpy.data.curves.new('Anse', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.032; cu.bevel_resolution = 8; cu.resolution_u = 24
sp = cu.splines.new('BEZIER')
pts = [(46, 31), (46, 16), (60, 5), (74, 16), (74, 31)]
sp.bezier_points.add(len(pts) - 1)
for bp, (x, y) in zip(sp.bezier_points, pts):
    X, Z = P(x, y); bp.co = (X, 0, Z); bp.handle_left_type = bp.handle_right_type = 'AUTO'
an = bpy.data.objects.new('Anse', cu); sc.collection.objects.link(an); cu.materials.append(metal)

# Inscription imprimée sur la face avant (« 2L », « 2,5L »…), épousant la courbure du verre
fnt = None
for f in ('C:/Windows/Fonts/ariblk.ttf', 'C:/Windows/Fonts/arialbd.ttf'):
    if os.path.exists(f): fnt = bpy.data.fonts.load(f); break
def etiquette(txt):
    tx = bpy.data.curves.new('Etiquette', 'FONT'); tx.body = txt; tx.align_x = 'CENTER'; tx.align_y = 'CENTER'; tx.space_character = 0.92
    tx.size = 0.44 if len(txt) <= 2 else 0.30 if len(txt) <= 4 else 0.27
    if fnt: tx.font = fnt
    tx.extrude = 0.0015
    to = bpy.data.objects.new('Etiquette ' + txt, tx); sc.collection.objects.link(to)
    to.location = (0, -0.6, (250 - 152) / 100.0); to.rotation_euler = (math.radians(90), 0, 0)
    for o in bpy.context.selected_objects: o.select_set(False)
    bpy.context.view_layer.objects.active = to; to.select_set(True)
    bpy.ops.object.convert(target='MESH')
    to = bpy.context.object
    rm = to.modifiers.new('Plaquage', 'SHRINKWRAP'); rm.target = corps; rm.wrap_method = 'PROJECT'; rm.use_project_y = True; rm.use_negative_direction = True; rm.use_positive_direction = True; rm.offset = 0.0008
    to.data.materials.append(encre)
    return to
CAPACITES = ['1,5L', '2L', '2,5L', '3L', '3,5L', '4L']
etiquettes = {t: etiquette(t) for t in CAPACITES}

# ---------------------------------------------------------------- Lumières de studio (boîtes à lumière visibles dans les reflets)
def boite(nom, loc, rot, taille, force, couleur=(1, 1, 1)):
    l = bpy.data.lights.new(nom, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = taille; l.energy = force; l.color = couleur
    o = bpy.data.objects.new(nom, l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
    o.visible_transmission = False  # pas de lampe vue à travers le verre
    return o
boite('Principale gauche', (-1.6, -1.3, 1.5), (90, 0, -52), (0.35, 2.6), 420)
boite('Contre droite', (1.7, 0.9, 1.4), (90, 0, 118), (0.22, 2.4), 260, (0.85, 0.9, 1.0))
boite('Dessus', (0, -0.3, 3.4), (8, 0, 0), (1.2, 0.6), 160)
boite('Douce bas', (-0.9, -2.2, -0.4), (115, 0, -25), (0.5, 0.3), 30)
# Fond de lumière bleue sous l'eau (rebond doux)
boite('Rebond', (0, -0.8, -0.6), (-60, 0, 0), (1.2, 0.5), 25, (0.5, 0.65, 1.0))

# ---------------------------------------------------------------- Caméra orthographique : cadrage exact du viewBox 120 × 250
cam = bpy.data.cameras.new('Caméra'); cam.type = 'ORTHO'; cam.ortho_scale = 2.5
co = bpy.data.objects.new('Caméra', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0, -6, 1.25); co.rotation_euler = (math.radians(90), 0, 0)

# ---------------------------------------------------------------- Rendus
# 1) la gourde sans inscription, vide puis pleine ; 2) chaque inscription seule (le reste en « holdout »,
#    pour garder les bons masquages), à poser par-dessus dans l'appli selon la capacité.
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SORTIE, 'gourde.blend'))
def rendre(nom):
    sc.render.filepath = os.path.join(SORTIE, nom + '.png'); bpy.ops.render.render(write_still=True); print('Rendu écrit :', sc.render.filepath)
for e in etiquettes.values(): e.hide_render = True
for nom, avec_eau in (('gourde-vide', False), ('gourde-pleine', True)):
    eau_ob.hide_render = not avec_eau; rendre(nom)
eau_ob.hide_render = False
autres = [o for o in sc.objects if o.type in ('MESH', 'CURVE') and o not in etiquettes.values()]
for o in autres: o.is_holdout = True
for t, e in etiquettes.items():
    for e2 in etiquettes.values(): e2.hide_render = e2 is not e
    rendre('gourde-etiquette-' + t.replace(',', '-').lower())
