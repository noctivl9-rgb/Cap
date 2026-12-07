# Cap — gourde photoréaliste rendue avec Blender (Cycles), script réutilisable.
# Lance : blender -b -P dev/blender/gourde.py -- <dossier_sortie> [echantillons] [niveaux | test]
#   niveaux : nombre d'images de remplissage (0 % → 100 %), par défaut 33 ; « test » : une seule image à 50 %.
# Produit (cadrage identique, viewBox de gourde.js 120 × 250, 288 × 600 px) :
#   gourde-NN.png            : la gourde remplie au niveau NN (00 = vide), gouttes de condensation sous l'eau ;
#   gourde-etiquette-XL.png  : l'inscription seule (« 2L », « 2,5L »…), posée par-dessus selon la capacité.
# Éclairage : HDRI « studio » fournie avec Blender (CC0, Poly Haven) + deux boîtes à lumière verticales.
import bpy, bmesh, math, sys, os

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SORTIE = os.path.abspath(argv[0] if argv else 'rendu')
ECH = int(argv[1]) if len(argv) > 1 else 256
TEST = len(argv) > 2 and argv[2] == 'test'
NIV = 33 if len(argv) < 3 or TEST else int(argv[2])
os.makedirs(SORTIE, exist_ok=True)

def P(x, y): return ((x - 60) / 100.0, (250 - y) / 100.0)   # SVG (x, y vers le bas) → Blender (X, Z)
def bezier(p0, p1, p2, p3, n):
    return [tuple((1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d for a, b, c, d in zip(p0, p1, p2, p3)) for t in (i / n for i in range(1, n + 1))]
def quad(p0, p1, p2, n):
    return [tuple((1-t)**2*a + 2*(1-t)*t*b + t*t*c for a, b, c in zip(p0, p1, p2)) for t in (i / n for i in range(1, n + 1))]

# Profil extérieur (même silhouette que CORPS dans gourde.js)
prof = [(76, 60)] + bezier((76, 62), (76, 74), (104, 80), (105, 102), 24) + [(105, 102 + k * 124 / 14) for k in range(1, 15)] \
     + quad((105, 226), (105, 238), (93, 238), 12) + [(93 - k * 33 / 6, 238) for k in range(1, 7)]
def rayon_a(y):
    for (x1, y1), (x2, y2) in zip(prof, prof[1:]):
        if min(y1, y2) <= y <= max(y1, y2) and y1 != y2: return x1 + (x2 - x1) * (y - y1) / (y2 - y1)
    return 60

EP = 2.2                    # épaisseur du verre (unités SVG)
HAUT, FOND = 72, 238 - EP   # niveau plein (sous l'épaule) et fond intérieur

# ---------------------------------------------------------------- Rendu
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
cy = sc.cycles
cy.samples = ECH; cy.use_denoising = True
cy.max_bounces = 32; cy.transmission_bounces = 32; cy.glossy_bounces = 12; cy.transparent_max_bounces = 32; cy.volume_bounces = 2
cy.caustics_refractive = True; cy.caustics_reflective = True; cy.blur_glossy = 0.5
sc.render.film_transparent = True; cy.film_transparent_glass = True
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 288, 600, 100
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Base Contrast'
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'CUDA'; pr.get_devices(); ok = False
    for d in pr.devices: d.use = d.type == 'CUDA'; ok = ok or d.use
    cy.device = 'GPU' if ok else 'CPU'
except Exception as e:
    print('GPU indisponible :', e); cy.device = 'CPU'
print('Rendu sur', cy.device)

# Monde : HDRI studio (reflets réalistes), invisible au fond (transparent)
w = bpy.data.worlds.new('Studio'); sc.world = w
wn = w.node_tree.nodes; wl = w.node_tree.links
env = wn.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(os.path.join(os.path.dirname(bpy.app.binary_path), '%d.%d' % bpy.app.version[:2], 'datafiles', 'studiolights', 'world', 'studio.exr'))
mp = wn.new('ShaderNodeMapping'); tco = wn.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value[2] = math.radians(70)
wl.new(tco.outputs['Generated'], mp.inputs['Vector']); wl.new(mp.outputs[0], env.inputs['Vector'])
wl.new(env.outputs['Color'], wn['Background'].inputs['Color']); wn['Background'].inputs['Strength'].default_value = 0.9

# ---------------------------------------------------------------- Matériaux
def principled(nom, **k):
    m = bpy.data.materials.new(nom); b = m.node_tree.nodes['Principled BSDF']
    for cle, v in k.items(): b.inputs[cle].default_value = v
    return m, b
verre, _ = principled('Verre', **{'Base Color': (0.93, 0.95, 0.97, 1), 'Transmission Weight': 1.0, 'Roughness': 0.0, 'IOR': 1.52})
eau, be = principled('Eau', **{'Base Color': (1, 1, 1, 1), 'Transmission Weight': 1.0, 'Roughness': 0.0, 'IOR': 1.333})
va = eau.node_tree.nodes.new('ShaderNodeVolumeAbsorption'); va.inputs['Color'].default_value = (0.08, 0.4, 1.0, 1); va.inputs['Density'].default_value = 2.6
vsc = eau.node_tree.nodes.new('ShaderNodeVolumeScatter'); vsc.inputs['Color'].default_value = (0.35, 0.62, 1.0, 1); vsc.inputs['Density'].default_value = 0.22
vad = eau.node_tree.nodes.new('ShaderNodeAddShader'); eau.node_tree.links.new(va.outputs[0], vad.inputs[0]); eau.node_tree.links.new(vsc.outputs[0], vad.inputs[1])
vem = eau.node_tree.nodes.new('ShaderNodeEmission'); vem.inputs['Color'].default_value = (0.12, 0.38, 1.0, 1); vem.inputs['Strength'].default_value = 0.5
vad2 = eau.node_tree.nodes.new('ShaderNodeAddShader'); eau.node_tree.links.new(vad.outputs[0], vad2.inputs[0]); eau.node_tree.links.new(vem.outputs[0], vad2.inputs[1])
eau.node_tree.links.new(vad2.outputs[0], eau.node_tree.nodes['Material Output'].inputs['Volume'])
goutte, _ = principled('Gouttes', **{'Base Color': (1, 1, 1, 1), 'Transmission Weight': 1.0, 'Roughness': 0.0, 'IOR': 1.333})
metal, bm = principled('Acier brossé', **{'Base Color': (0.9, 0.9, 0.92, 1), 'Metallic': 1.0, 'Roughness': 0.18, 'Anisotropic': 0.75})
nt = metal.node_tree
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
at = nt.nodes.new('ShaderNodeMath'); at.operation = 'ARCTAN2'; nt.links.new(sep.outputs['Y'], at.inputs[0]); nt.links.new(sep.outputs['X'], at.inputs[1])
mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = 40; nt.links.new(at.outputs[0], mu.inputs[0])
si = nt.nodes.new('ShaderNodeMath'); si.operation = 'SINE'; nt.links.new(mu.outputs[0], si.inputs[0])
bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.0; bu.inputs['Distance'].default_value = 0.004
nt.links.new(si.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs['Normal'], bm.inputs['Normal'])
metal_strie = metal.copy(); metal_strie.node_tree.nodes['Bump'].inputs['Strength'].default_value = 0.8
joint, _ = principled('Joint', **{'Base Color': (0.02, 0.02, 0.022, 1), 'Roughness': 0.5})
encre, _ = principled('Impression', **{'Base Color': (0.95, 0.95, 0.95, 1), 'Roughness': 0.35, 'Coat Weight': 0.3})

# ---------------------------------------------------------------- Géométrie
def revolution(nom, pts, mat, epaisseur=0.0, seg=160, lisse=True):
    me = bpy.data.meshes.new(nom); b = bmesh.new()
    vs = [b.verts.new((r, 0, z)) for r, z in pts]
    for a, c in zip(vs, vs[1:]): b.edges.new((a, c))
    b.to_mesh(me); b.free()
    ob = bpy.data.objects.new(nom, me); sc.collection.objects.link(ob)
    s = ob.modifiers.new('Révolution', 'SCREW'); s.steps = s.render_steps = seg; s.use_merge_vertices = True; s.use_smooth_shade = True; s.use_normal_calculate = True
    if epaisseur:
        so = ob.modifiers.new('Épaisseur', 'SOLIDIFY'); so.thickness = epaisseur; so.offset = -1; so.use_even_offset = True; so.use_quality_normals = True
    if lisse:
        sub = ob.modifiers.new('Lissage', 'SUBSURF'); sub.levels = 1; sub.render_levels = 2
    ob.data.materials.append(mat)
    return ob

corps = revolution('Verre', [P(x, y) for x, y in prof], verre, epaisseur=EP / 100)

def profil_eau(f):
    """Eau remplie à la fraction f : surface plate + ménisque qui remonte contre la paroi, en contact franc avec le verre."""
    yl = FOND - f * (FOND - HAUT)
    rin = lambda y: max(0.0, rayon_a(y) - 60 - EP + 0.15)   # 0,15 : pas de lame d'air entre l'eau et le verre
    pts = []
    rw = rin(yl)
    for k in range(13):
        r = rw * k / 12
        men = 1.1 * math.exp(-(rw - r) / 1.3) if rw > 3 else 0
        pts.append((60 + r, yl - men))
    n = 40
    for k in range(1, n + 1):
        y = yl + (FOND - yl) * k / n
        pts.append((60 + rin(y), y))
    pts.append((60, FOND))
    return [P(x, y) for x, y in pts]

# Gouttes de condensation sur la paroi extérieure, sous le niveau de l'eau (nœuds de géométrie)
peau = revolution('Peau', [P(x, y) for x, y in prof if y >= 100], goutte, lisse=False)
ng = bpy.data.node_groups.new('Condensation', 'GeometryNodeTree')
ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
N_ = ng.nodes; L_ = ng.links
gi = N_.new('NodeGroupInput'); go = N_.new('NodeGroupOutput')
dist = N_.new('GeometryNodeDistributePointsOnFaces'); dist.distribute_method = 'POISSON'
dist.inputs['Distance Min'].default_value = 0.06; dist.inputs['Density Max'].default_value = 420; dist.inputs['Seed'].default_value = 7
pos = N_.new('GeometryNodeInputPosition'); sz = N_.new('ShaderNodeSeparateXYZ'); L_.new(pos.outputs[0], sz.inputs[0])
cmp = N_.new('ShaderNodeMath'); cmp.operation = 'LESS_THAN'; L_.new(sz.outputs['Z'], cmp.inputs[0]); niv_n = N_.new('ShaderNodeValue'); L_.new(niv_n.outputs[0], cmp.inputs[1])
L_.new(gi.outputs['Geometry'], dist.inputs['Mesh']); L_.new(cmp.outputs[0], dist.inputs['Selection'])
sph = N_.new('GeometryNodeMeshUVSphere'); sph.inputs['Segments'].default_value = 12; sph.inputs['Rings'].default_value = 8; sph.inputs['Radius'].default_value = 0.011
rnd = N_.new('FunctionNodeRandomValue'); rnd.data_type = 'FLOAT'; rnd.inputs['Min'].default_value = 0.25; rnd.inputs['Max'].default_value = 1.0
pw = N_.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 3.0; L_.new(rnd.outputs['Value'], pw.inputs[0])
cz = N_.new('ShaderNodeMath'); cz.operation = 'MULTIPLY'; cz.inputs[1].default_value = 0.42; L_.new(pw.outputs[0], cz.inputs[0])
cxyz = N_.new('ShaderNodeCombineXYZ'); L_.new(pw.outputs[0], cxyz.inputs['X']); L_.new(pw.outputs[0], cxyz.inputs['Y']); L_.new(cz.outputs[0], cxyz.inputs['Z'])
inst = N_.new('GeometryNodeInstanceOnPoints')
L_.new(dist.outputs['Points'], inst.inputs['Points']); L_.new(sph.outputs['Mesh'], inst.inputs['Instance'])
L_.new(dist.outputs['Rotation'], inst.inputs['Rotation']); L_.new(cxyz.outputs[0], inst.inputs['Scale'])
real = N_.new('GeometryNodeRealizeInstances'); L_.new(inst.outputs[0], real.inputs[0])
sm = N_.new('GeometryNodeSetShadeSmooth'); L_.new(real.outputs[0], sm.inputs['Geometry'])
L_.new(sm.outputs[0], go.inputs['Geometry'])
gm = peau.modifiers.new('Condensation', 'NODES'); gm.node_group = ng
def gouttes_niveau(f):
    zl = P(0, FOND - f * (FOND - HAUT))[1] - 0.04
    niv_n.outputs[0].default_value = zl if f > 0.02 else -10.0
    peau.data.update()

eau_ob = None
def placer_eau(f):
    global eau_ob
    if eau_ob: bpy.data.objects.remove(eau_ob, do_unlink=True); eau_ob = None
    if f > 0.001: eau_ob = revolution('Eau', profil_eau(f), eau, lisse=False)
    gouttes_niveau(f)

# Bouchon, bague, anse
def cylindre(nom, x0, y0, x1, y1, mat, bev=0.01):
    bpy.ops.mesh.primitive_cylinder_add(vertices=160, radius=(x1 - x0) / 200.0, depth=(y1 - y0) / 100.0, location=(0, 0, (250 - (y0 + y1) / 2) / 100.0))
    ob = bpy.context.object; ob.name = nom
    b = ob.modifiers.new('Biseau', 'BEVEL'); b.width = bev; b.segments = 5; b.limit_method = 'ANGLE'
    bpy.ops.object.shade_smooth(); ob.data.materials.append(mat)
    return ob
cylindre('Bouchon', 39, 29, 81, 52, metal_strie, bev=0.014)
cylindre('Bague', 43, 51, 77, 61, joint, bev=0.004)
cu = bpy.data.curves.new('Anse', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.03; cu.bevel_resolution = 8; cu.resolution_u = 24
sp = cu.splines.new('BEZIER'); pts = [(46, 31), (46, 16), (60, 6), (74, 16), (74, 31)]
sp.bezier_points.add(len(pts) - 1)
for bp, (x, y) in zip(sp.bezier_points, pts):
    X, Z = P(x, y); bp.co = (X, 0, Z); bp.handle_left_type = bp.handle_right_type = 'AUTO'
an = bpy.data.objects.new('Anse', cu); sc.collection.objects.link(an); cu.materials.append(metal)

# Inscriptions imprimées sur la face avant
fnt = None
for f in ('C:/Windows/Fonts/ariblk.ttf', 'C:/Windows/Fonts/arialbd.ttf'):
    if os.path.exists(f): fnt = bpy.data.fonts.load(f); break
def etiquette(txt):
    tx = bpy.data.curves.new('Etiquette', 'FONT'); tx.body = txt; tx.align_x = 'CENTER'; tx.align_y = 'CENTER'; tx.space_character = 0.92
    tx.size = 0.40 if len(txt) <= 2 else 0.28; tx.extrude = 0.0012
    if fnt: tx.font = fnt
    to = bpy.data.objects.new('Etiquette ' + txt, tx); sc.collection.objects.link(to)
    to.location = (0, -0.6, (250 - 150) / 100.0); to.rotation_euler = (math.radians(90), 0, 0)
    for o in bpy.context.selected_objects: o.select_set(False)
    bpy.context.view_layer.objects.active = to; to.select_set(True)
    bpy.ops.object.convert(target='MESH'); to = bpy.context.object
    rm = to.modifiers.new('Plaquage', 'SHRINKWRAP'); rm.target = corps; rm.wrap_method = 'PROJECT'; rm.use_project_y = True
    rm.use_negative_direction = rm.use_positive_direction = True; rm.offset = 0.0006
    to.data.materials.append(encre); to.hide_render = True
    return to
CAPACITES = ['1,5L', '2L', '2,5L', '3L', '3,5L', '4L']
etiquettes = {t: etiquette(t) for t in CAPACITES}

# Lumières : deux boîtes verticales (liserés sur les bords du verre), une douche au-dessus pour le bouchon
def boite(nom, loc, rot, taille, force, couleur=(1, 1, 1)):
    l = bpy.data.lights.new(nom, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = taille; l.energy = force; l.color = couleur
    o = bpy.data.objects.new(nom, l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
    return o
boite('Boîte gauche', (-2.2, -0.9, 1.3), (90, 0, -68), (0.5, 3.0), 380)
boite('Boîte droite', (2.2, -0.5, 1.3), (90, 0, 78), (0.35, 3.0), 260, (0.88, 0.93, 1.0))
boite('Douche', (0, -0.4, 3.6), (6, 0, 0), (1.0, 0.8), 120)

# Caméra en perspective, un peu au-dessus (on voit la surface de l'eau en ellipse), cadrage 120 × 250
cam = bpy.data.cameras.new('Caméra'); cam.lens = 70; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 24
cam.dof.use_dof = True; cam.dof.aperture_fstop = 5.6
co = bpy.data.objects.new('Caméra', cam); sc.collection.objects.link(co); sc.camera = co
cible = bpy.data.objects.new('Visée', None); sc.collection.objects.link(cible); cible.location = (0, 0, 1.24)
el_, dist_ = math.radians(8), 7.55
co.location = (0, -dist_ * math.cos(el_), 1.24 + dist_ * math.sin(el_))
tr = co.constraints.new('TRACK_TO'); tr.target = cible; tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'
cam.dof.focus_object = cible

# ---------------------------------------------------------------- Rendus
def rendre(nom):
    sc.render.filepath = os.path.join(SORTIE, nom + '.png'); bpy.ops.render.render(write_still=True); print('Rendu écrit :', sc.render.filepath)
niveaux = [0.5] if TEST else [k / (NIV - 1) for k in range(NIV)]
for k, f in enumerate(niveaux):
    placer_eau(f)
    rendre('test' if TEST else 'gourde-%02d' % k)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SORTIE, 'gourde.blend'))
if not TEST:
    placer_eau(0.0); peau.hide_render = True
    autres = [o for o in sc.objects if o.type in ('MESH', 'CURVE') and o not in etiquettes.values()]
    for o in autres: o.is_holdout = True
    for t, e in etiquettes.items():
        for e2 in etiquettes.values(): e2.hide_render = e2 is not e
        rendre('gourde-etiquette-' + t.replace(',', '-').lower())
