# Cap — gourde rendue avec Blender (Cycles), script réutilisable.
# Lance : blender -b -P dev/blender/gourde.py -- <dossier_sortie> [echantillons]
# Produit gourde-noire.png (360 × 750, repère de gourde.js : viewBox 120 × 250, rendu ×3, caméra orthographique) :
# bouteille fine en verre noir brillant, épaule ronde, bouchon transparent strié avec anse, gouttes de condensation.
# L'eau et l'inscription (« 2L ») sont calculées en direct dans l'appli par le shader de gourde.js, par-dessus ce rendu.
# Éclairage : HDRI « studio » fournie avec Blender (CC0) + boîtes à lumière verticales (reflets en bandes sur le verre).
import bpy, bmesh, math, sys, os

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SORTIE = os.path.abspath(argv[0] if argv else 'rendu')
ECH = int(argv[1]) if len(argv) > 1 else 256
os.makedirs(SORTIE, exist_ok=True)

def P(x, y): return ((x - 60) / 100.0, (250 - y) / 100.0)   # SVG (x, y vers le bas) → Blender (X, Z)
def bezier(p0, p1, p2, p3, n):
    return [tuple((1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d for a, b, c, d in zip(p0, p1, p2, p3)) for t in (i / n for i in range(1, n + 1))]
def quad(p0, p1, p2, n):
    return [tuple((1-t)**2*a + 2*(1-t)*t*b + t*t*c for a, b, c in zip(p0, p1, p2)) for t in (i / n for i in range(1, n + 1))]

# Profil extérieur (côté droit) : goulot, épaule ronde, corps droit, fond arrondi — CORPS de gourde.js est ce profil rentré de 1,5
prof = [(77, 34), (77, 42)]
prof += bezier((77, 42), (77, 55), (98, 52), (98, 74), 26)
prof += [(98, 74 + k * 154 / 14) for k in range(1, 15)]
prof += quad((98, 228), (98, 238), (88, 238), 10)
prof += [(88 - k * 28 / 7, 238) for k in range(1, 8)]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; cy = sc.cycles
sc.render.engine = 'CYCLES'; cy.samples = ECH; cy.use_denoising = True
cy.max_bounces = 24; cy.transmission_bounces = 24; cy.glossy_bounces = 10; cy.transparent_max_bounces = 24
sc.render.film_transparent = True; cy.film_transparent_glass = True
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 360, 750, 100
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'CUDA'; pr.get_devices(); ok = False
    for d in pr.devices: d.use = d.type == 'CUDA'; ok = ok or d.use
    cy.device = 'GPU' if ok else 'CPU'
except Exception as e:
    print('GPU indisponible :', e); cy.device = 'CPU'
print('Rendu sur', cy.device)

w = bpy.data.worlds.new('Studio'); sc.world = w
wn = w.node_tree.nodes; wl = w.node_tree.links
env = wn.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(os.path.join(os.path.dirname(bpy.app.binary_path), '%d.%d' % bpy.app.version[:2], 'datafiles', 'studiolights', 'world', 'studio.exr'))
mp = wn.new('ShaderNodeMapping'); tco = wn.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value[2] = math.radians(70)
wl.new(tco.outputs['Generated'], mp.inputs['Vector']); wl.new(mp.outputs[0], env.inputs['Vector'])
wl.new(env.outputs['Color'], wn['Background'].inputs['Color']); wn['Background'].inputs['Strength'].default_value = 0.12

def principled(nom, **k):
    m = bpy.data.materials.new(nom); b = m.node_tree.nodes['Principled BSDF']
    for cle, v in k.items(): b.inputs[cle].default_value = v
    return m, b
noir, _ = principled('Verre noir', **{'Base Color': (0.004, 0.004, 0.005, 1), 'Roughness': 0.03, 'IOR': 1.45, 'Coat Weight': 1.0, 'Coat Roughness': 0.015})
clair, bc = principled('Plastique clair', **{'Base Color': (0.96, 0.97, 0.98, 1), 'Transmission Weight': 1.0, 'Roughness': 0.03, 'IOR': 1.49})
goutte, _ = principled('Gouttes', **{'Base Color': (0.01, 0.01, 0.012, 1), 'Roughness': 0.2, 'IOR': 1.333, 'Coat Weight': 0.6, 'Coat Roughness': 0.08})  # gouttes : simples points de lumière sur le noir
# Stries verticales du bouchon
nt = clair.node_tree
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
at = nt.nodes.new('ShaderNodeMath'); at.operation = 'ARCTAN2'; nt.links.new(sep.outputs['Y'], at.inputs[0]); nt.links.new(sep.outputs['X'], at.inputs[1])
mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = 30; nt.links.new(at.outputs[0], mu.inputs[0])
si = nt.nodes.new('ShaderNodeMath'); si.operation = 'SINE'; nt.links.new(mu.outputs[0], si.inputs[0])
bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.0; bu.inputs['Distance'].default_value = 0.006
nt.links.new(si.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs['Normal'], bc.inputs['Normal'])
clair_strie = clair.copy(); clair_strie.node_tree.nodes['Bump'].inputs['Strength'].default_value = 1.0

def revolution(nom, pts, mat, seg=160, lisse=True):
    me = bpy.data.meshes.new(nom); b = bmesh.new()
    vs = [b.verts.new((r, 0, z)) for r, z in pts]
    for a, c in zip(vs, vs[1:]): b.edges.new((a, c))
    b.to_mesh(me); b.free()
    ob = bpy.data.objects.new(nom, me); sc.collection.objects.link(ob)
    s = ob.modifiers.new('Révolution', 'SCREW'); s.steps = s.render_steps = seg; s.use_merge_vertices = True; s.use_smooth_shade = True; s.use_normal_calculate = True
    if lisse:
        sub = ob.modifiers.new('Lissage', 'SUBSURF'); sub.levels = 1; sub.render_levels = 2
    ob.data.materials.append(mat)
    return ob

corps = revolution('Bouteille', [P(60, 34)] + [P(x, y) for x, y in prof], noir)

# Gouttes de condensation sur tout le corps (nœuds de géométrie), sur une peau à peine plus large que le verre
peau = revolution('Peau', [P(x + 0.25, y) for x, y in prof if 50 <= y <= 232], goutte, lisse=False)
ng = bpy.data.node_groups.new('Condensation', 'GeometryNodeTree')
ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
N_ = ng.nodes; L_ = ng.links
gi = N_.new('NodeGroupInput'); go = N_.new('NodeGroupOutput')
dist = N_.new('GeometryNodeDistributePointsOnFaces'); dist.distribute_method = 'POISSON'
dist.inputs['Distance Min'].default_value = 0.05; dist.inputs['Density Max'].default_value = 380; dist.inputs['Seed'].default_value = 11
L_.new(gi.outputs['Geometry'], dist.inputs['Mesh'])
sph = N_.new('GeometryNodeMeshUVSphere'); sph.inputs['Segments'].default_value = 12; sph.inputs['Rings'].default_value = 8; sph.inputs['Radius'].default_value = 0.0075
rnd = N_.new('FunctionNodeRandomValue'); rnd.data_type = 'FLOAT'; rnd.inputs['Min'].default_value = 0.25; rnd.inputs['Max'].default_value = 1.0
pw = N_.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 3.0; L_.new(rnd.outputs['Value'], pw.inputs[0])
cz = N_.new('ShaderNodeMath'); cz.operation = 'MULTIPLY'; cz.inputs[1].default_value = 0.45; L_.new(pw.outputs[0], cz.inputs[0])
cxyz = N_.new('ShaderNodeCombineXYZ'); L_.new(pw.outputs[0], cxyz.inputs['X']); L_.new(pw.outputs[0], cxyz.inputs['Y']); L_.new(cz.outputs[0], cxyz.inputs['Z'])
inst = N_.new('GeometryNodeInstanceOnPoints')
L_.new(dist.outputs['Points'], inst.inputs['Points']); L_.new(sph.outputs['Mesh'], inst.inputs['Instance'])
L_.new(dist.outputs['Rotation'], inst.inputs['Rotation']); L_.new(cxyz.outputs[0], inst.inputs['Scale'])
real = N_.new('GeometryNodeRealizeInstances'); L_.new(inst.outputs[0], real.inputs[0])
sm = N_.new('GeometryNodeSetShadeSmooth'); L_.new(real.outputs[0], sm.inputs['Geometry'])
L_.new(sm.outputs[0], go.inputs['Geometry'])
peau.modifiers.new('Condensation', 'NODES').node_group = ng

# Bouchon transparent strié + anse en boucle (même plastique)
bpy.ops.mesh.primitive_cylinder_add(vertices=160, radius=0.22, depth=0.21, location=(0, 0, P(0, 26.5)[1]))
bo = bpy.context.object; bo.name = 'Bouchon'
bv = bo.modifiers.new('Biseau', 'BEVEL'); bv.width = 0.02; bv.segments = 5; bv.limit_method = 'ANGLE'
bpy.ops.object.shade_smooth(); bo.data.materials.append(clair_strie)
cu = bpy.data.curves.new('Anse', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.034; cu.bevel_resolution = 10; cu.resolution_u = 24
sp = cu.splines.new('BEZIER'); pts = [(47, 18), (47, 8), (60, 3.5), (73, 8), (73, 18)]
sp.bezier_points.add(len(pts) - 1)
for bp, (x, y) in zip(sp.bezier_points, pts):
    X, Z = P(x, y); bp.co = (X, 0, Z); bp.handle_left_type = bp.handle_right_type = 'AUTO'
an = bpy.data.objects.new('Anse', cu); sc.collection.objects.link(an); cu.materials.append(clair)

def boite(nom, loc, rot, taille, force, couleur=(1, 1, 1)):
    l = bpy.data.lights.new(nom, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = taille; l.energy = force; l.color = couleur
    o = bpy.data.objects.new(nom, l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
    o.visible_transmission = False
    return o
boite('Bande gauche', (-1.6, -1.3, 1.3), (90, 0, -52), (0.3, 2.8), 380)
boite('Bande droite', (1.7, -0.9, 1.3), (90, 0, 58), (0.18, 2.6), 220, (0.88, 0.92, 1.0))
boite('Dessus', (0, -0.3, 3.4), (8, 0, 0), (1.2, 0.6), 180)

cam = bpy.data.cameras.new('Caméra'); cam.type = 'ORTHO'; cam.ortho_scale = 2.5
co = bpy.data.objects.new('Caméra', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0, -6, 1.25); co.rotation_euler = (math.radians(90), 0, 0)

sc.render.filepath = os.path.join(SORTIE, 'gourde-noire.png')
bpy.ops.render.render(write_still=True); print('Rendu écrit :', sc.render.filepath)
