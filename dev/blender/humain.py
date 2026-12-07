# Cap — humain MakeHuman (extension MPFB, CC0/GPL) animé sur les exercices, rendu en images pour l'appli.
# Lancer (Blender caché, ressources utilisateur à part pour ne pas toucher au Blender habituel) :
#   set BLENDER_USER_RESOURCES=...\cap-studio\blender-user
#   blender -b -P dev/blender/humain.py -- <dossier_sortie> <exercice|tous> [taille_px] [images]
# Chaque exercice = une répétition complète (départ → effort → retour) en N images, fond transparent.
import bpy, sys, math, os
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'humain-out'
QUOI = argv[1] if len(argv) > 1 else 'repos'
PX = int(argv[2]) if len(argv) > 2 else 512
NB = int(argv[3]) if len(argv) > 3 else 24
os.makedirs(OUT, exist_ok=True)

import addon_utils
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService

# Scène vide
bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
sc = bpy.context.scene

# Homme sportif, proportions moyennes
macro = {'gender': 1.0, 'age': 0.45, 'muscle': 0.78, 'weight': 0.5, 'proportions': 0.7, 'height': 0.55, 'cupsize': 0.5, 'firmness': 0.5,
         'race': {'asian': 0.33, 'caucasian': 0.34, 'african': 0.33}}
corps = HumanService.create_human(macro_detail_dict=macro)
rig = HumanService.add_builtin_rig(corps, 'game_engine')
corps.name = 'Humain'
# Lissage
sub = corps.modifiers.new('Lisse', 'SUBSURF'); sub.levels = 1; sub.render_levels = 2
for p in corps.data.polygons: p.use_smooth = True

# Matière : bleu profond brillant (mannequin)
m = bpy.data.materials.new('Bleu'); m.use_nodes = True
b = m.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.035, 0.07, 0.95, 1)
b.inputs['Roughness'].default_value = 0.38
b.inputs['Coat Weight'].default_value = 0.6
b.inputs['Coat Roughness'].default_value = 0.12
b.inputs['Specular IOR Level'].default_value = 0.6
corps.data.materials.clear(); corps.data.materials.append(m)
mb = bpy.data.materials.new('BarreBleue'); mb.use_nodes = True
bb = mb.node_tree.nodes['Principled BSDF']
bb.inputs['Base Color'].default_value = (0.02, 0.05, 0.8, 1); bb.inputs['Roughness'].default_value = 0.3; bb.inputs['Metallic'].default_value = 0.4

# Lumières studio
def lum(nom, typ, e, loc, rot, taille=2.0, coul=(1, 1, 1)):
    d = bpy.data.lights.new(nom, typ); d.energy = e; d.color = coul
    if typ == 'AREA': d.size = taille
    o = bpy.data.objects.new(nom, d); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = Euler([math.radians(a) for a in rot]); return o
lum('Cle', 'AREA', 450, (2.5, -3.0, 3.2), (55, 0, 40), 2.5)
lum('Contre', 'AREA', 600, (-2.5, 2.5, 2.5), (-60, 0, -135), 1.5, (0.75, 0.85, 1))
lum('Bas', 'AREA', 120, (0, -3, 0.2), (95, 0, 0), 3)
w = bpy.data.worlds.new('Monde'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.01, 0.012, 0.02, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6

sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.render.film_transparent = True
sc.render.resolution_x = PX; sc.render.resolution_y = PX
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
try:
    sc.eevee.taa_render_samples = 32
except Exception:
    pass

cam_d = bpy.data.cameras.new('Cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = 2.4
cam = bpy.data.objects.new('Cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam

def viser(cible, dist=6, az=35, el=12):
    a, e = math.radians(az), math.radians(el)
    cam.location = Vector(cible) + Vector((math.sin(a) * math.cos(e) * dist, -math.cos(a) * math.cos(e) * dist, math.sin(e) * dist))
    cam.rotation_euler = (Vector(cible) - cam.location).to_track_quat('-Z', 'Y').to_euler()

sc.view_settings.view_transform = 'Standard'
from mathutils import Matrix
P = rig.pose
OS = rig.data.bones
def vide(nom):
    o = bpy.data.objects.new(nom, None); sc.collection.objects.link(o); return o
def ik(os_, cible, pole, angle=-90, chaine=2):
    c = P.bones[os_].constraints.new('IK'); c.target = cible; c.chain_count = chaine
    if pole: c.pole_target = pole; c.pole_angle = math.radians(angle)
    return c
def maj():
    bpy.context.view_layer.update()
def tete(nom):  # position actuelle (posée) de la tête d'un os, repère du corps
    return P.bones[nom].head.copy()
def remise():
    for pb in P.bones:
        pb.matrix_basis = Matrix.Identity(4)
    maj()
def pivoter(nom, axe, deg, centre=None):
    pb = P.bones[nom]; c = Vector(centre) if centre is not None else pb.head.copy()
    pb.matrix = Matrix.Translation(c) @ Matrix.Rotation(math.radians(deg), 4, axe) @ Matrix.Translation(-c) @ pb.matrix
    maj()
def deplacer(nom, v):
    pb = P.bones[nom]; pb.matrix = Matrix.Translation(Vector(v)) @ pb.matrix; maj()

def cylindre(nom, r, long, loc, rot=(0, 0, 0), mat=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=r, depth=long, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = nom
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat or mb); return o

# Cibles des mains et des pieds, pôles des coudes et des genoux
MG, MD, PG, PD = vide('MainG'), vide('MainD'), vide('PiedG'), vide('PiedD')
CG, CD, GG, GD = vide('CoudeG'), vide('CoudeD'), vide('GenouG'), vide('GenouD')
LONG_BRAS = (OS['upperarm_l'].tail_local - OS['upperarm_l'].head_local).length + (OS['lowerarm_l'].tail_local - OS['lowerarm_l'].head_local).length
ANG = float(os.environ.get('CAP_POLE', '-90'))

def bras_ik():
    ik('lowerarm_l', MG, CG, ANG); ik('lowerarm_r', MD, CD, ANG)
def jambes_ik():
    ik('calf_l', PG, GG, ANG); ik('calf_r', PD, GD, ANG)
def pieds_fixes():
    for e, n in ((PG, 'foot_l'), (PD, 'foot_r')): e.location = OS[n].head_local
def lisse(p):  # 0 → 1 → 0 sur une répétition, départ et arrivée doux
    return (1 - math.cos(2 * math.pi * p)) / 2

EX = {}
def exo(f):
    EX[f.__name__] = f; return f

# Mains : orientation (doigts, paume) et poing fermé autour de la barre.
# Repère de l'os de la main (vérifié) : Y = vers les doigts, Z = normale de la paume ; les doigts se plient en tournant autour de leur X.
def main(cote, doigts, paume):
    pb = P.bones['hand_' + cote]
    y = Vector(doigts).normalized(); z = Vector(paume); z = (z - z.dot(y) * y).normalized(); x = y.cross(z)
    m = Matrix((x, y, z)).transposed().to_4x4(); m.translation = pb.head.copy()
    pb.matrix = m; maj()
def doigts(deg, pouce=20, ecart=0):
    for c in 'lr':
        for f, e in (('index', -ecart), ('middle', 0), ('ring', ecart * .6), ('pinky', ecart * 1.2)):
            for k, f_ in (('01', .75), ('02', 1.0), ('03', .8)):
                pb = P.bones['%s_%s_%s' % (f, k, c)]; pb.rotation_mode = 'XYZ'
                pb.rotation_euler = (math.radians(deg * f_), 0, math.radians(e if k == '01' else 0) * (1 if c == 'l' else -1))
        for k in ('02', '03'):
            pb = P.bones['thumb_%s_%s' % (k, c)]; pb.rotation_mode = 'XYZ'; pb.rotation_euler = (math.radians(pouce), 0, 0)
    maj()
MAIN_L = 0.085   # du poignet à la paume (là où passe la barre)

def chercher(f, zcible, a, b):  # recherche dichotomique d'un réglage qui place l'épaule à la bonne hauteur
    for _ in range(22):
        m = (a + b) / 2
        if (f(m) - zcible) * (f(a) - zcible) <= 0: b = m
        else: a = m
    return (a + b) / 2

@exo
def pompes(p, prep=False):
    def poser(inc):
        remise(); pivoter('Root', 'X', 90 - inc, (0, -0.21, 0.0)); return tete('upperarm_l').z
    if prep:
        bras_ik()
        pompes.haut = chercher(poser, LONG_BRAS * 0.985 + 0.045, 5, 40)   # bras tendus
        pompes.bas = chercher(poser, 0.25, -4, 30)                        # poitrine presque au sol
        poser(pompes.haut)
        pompes.mains = [(tete('upperarm_l').x + 0.07, tete('upperarm_l').y + 0.03), (tete('upperarm_r').x - 0.07, tete('upperarm_r').y + 0.03)]
        viser((0, -0.8, 0.3), az=68, el=12); cam_d.ortho_scale = 2.25; return
    k = lisse(p)
    poser(pompes.haut + (pompes.bas - pompes.haut) * k)
    pivoter('neck_01', 'X', -8)
    (gx, gy), (dx, dy) = pompes.mains
    MG.location = (gx, gy, 0.045); MD.location = (dx, dy, 0.045)
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    CG.location = sg + Vector((0.45, 0.7, 0.5)); CD.location = sd + Vector((-0.45, 0.7, 0.5))
    maj(); main('l', (0.12, -1, 0), (0, 0, -1)); main('r', (-0.12, -1, 0), (0, 0, -1)); doigts(4, 0, 6)

@exo
def tractions(p, prep=False):
    if prep:
        bras_ik()
        tractions.barre = OS['upperarm_l'].head_local.z + 0.2 + LONG_BRAS * 0.97 + MAIN_L
        cylindre('Barre', 0.016, 1.7, (0, -0.06, tractions.barre), (0, math.radians(90), 0))
        for x in (0.85, -0.85):
            cylindre('Montant', 0.022, tractions.barre + 0.3, (x, -0.06, (tractions.barre + 0.3) / 2))
        viser((0, 0, 1.55), az=30, el=4); cam_d.ortho_scale = 2.75; return
    k = lisse(p)
    remise(); deplacer('Root', (0, -0.02 * k, 0.2 + 0.47 * k))
    pivoter('spine_01', 'X', -6 * k)      # poitrine vers la barre
    bz = tractions.barre
    # poignet sous la barre, la barre passe dans la paume (prise pronation, paumes vers l'avant)
    MG.location = (0.37, -0.06 + 0.035, bz - MAIN_L); MD.location = (-0.37, -0.06 + 0.035, bz - MAIN_L)
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    CG.location = sg + Vector((0.9, 0.25, -0.4)); CD.location = sd + Vector((-0.9, 0.25, -0.4))
    for t, c in (('thigh_l', 'calf_l'), ('thigh_r', 'calf_r')):
        pivoter(t, 'X', -8 - 6 * k); pivoter(c, 'X', 30 + 12 * k)
    maj(); main('l', (0.05, 0.12, 1), (0, -1, 0)); main('r', (-0.05, 0.12, 1), (0, -1, 0)); doigts(78, 35)

@exo
def dips(p, prep=False):
    if prep:
        bras_ik()
        dips.barre = OS['lowerarm_l'].tail_local.z + 0.24 - 0.035
        for x in (0.29, -0.29):
            cylindre('Barre', 0.02, 1.1, (x, -0.05, dips.barre), (math.radians(90), 0, 0))
            for y in (-0.52, 0.42):
                cylindre('Montant', 0.02, dips.barre, (x, y, dips.barre / 2))
        viser((0, -0.05, 1.05), az=62, el=7); cam_d.ortho_scale = 2.45; return
    k = lisse(p)
    remise(); deplacer('Root', (0, 0.07 * k, 0.24 - 0.30 * k))
    pivoter('spine_01', 'X', 6 + 16 * k)
    for t, c in (('thigh_l', 'calf_l'), ('thigh_r', 'calf_r')):
        pivoter(t, 'X', -20 - 6 * k); pivoter(c, 'X', 85)
    # paume posée sur la barre, doigts qui l'enroulent par l'extérieur
    MG.location = (0.29 - 0.035, -0.03, dips.barre + 0.02); MD.location = (-0.29 + 0.035, -0.03, dips.barre + 0.02)
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    CG.location = sg + Vector((0.1, 0.9, -0.2)); CD.location = sd + Vector((-0.1, 0.9, -0.2))
    maj(); main('l', (0.25, -1, -0.2), (0.3, 0, -1)); main('r', (-0.25, -1, -0.2), (-0.3, 0, -1)); doigts(70, 25)

@exo
def squat(p, prep=False):
    if prep:
        bras_ik(); jambes_ik(); pieds_fixes()
        viser((0, -0.1, 0.8), az=62, el=9); cam_d.ortho_scale = 2.2; return
    k = lisse(p)
    remise(); deplacer('pelvis', (0, 0.17 * k, -0.43 * k))
    pivoter('pelvis', 'X', 32 * k)
    pivoter('neck_01', 'X', -14 * k)
    pieds_fixes()
    for e, n in ((GG, 'calf_l'), (GD, 'calf_r')):
        e.location = OS[n].head_local + Vector((0.3 if n.endswith('l') else -0.3, -1.0, 0))
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    MG.location = sg + Vector((-0.08, -LONG_BRAS * 0.95, -0.06 + 0.1 * k)); MD.location = sd + Vector((0.08, -LONG_BRAS * 0.95, -0.06 + 0.1 * k))
    CG.location = sg + Vector((0.6, 0, -0.6)); CD.location = sd + Vector((-0.6, 0, -0.6))
    maj(); main('l', (-0.1, -1, 0), (-1, 0, -0.3)); main('r', (0.1, -1, 0), (1, 0, -0.3)); doigts(12, 5)

@exo
def souleve_terre(p, prep=False):
    if prep:
        bras_ik(); jambes_ik(); pieds_fixes()
        souleve_terre.barre = cylindre('Barre', 0.016, 1.75, (0, -0.1, 0.225), (0, math.radians(90), 0))
        souleve_terre.disques = [cylindre('Disque', r, ep, (x, -0.1, 0.225), (0, math.radians(90), 0)) for x, r, ep in ((0.56, 0.225, 0.06), (-0.56, 0.225, 0.06), (0.49, 0.18, 0.05), (-0.49, 0.18, 0.05))]
        viser((0, -0.1, 0.72), az=62, el=8); cam_d.ortho_scale = 2.3; return
    k = 1 - lisse(p)  # départ en bas, barre au sol
    remise(); deplacer('pelvis', (0, 0.21 * k, -0.40 * k))
    pivoter('pelvis', 'X', 54 * k)
    pivoter('neck_01', 'X', -22 * k)
    pieds_fixes()
    for e, n in ((GG, 'calf_l'), (GD, 'calf_r')):
        e.location = OS[n].head_local + Vector((0.32 if n.endswith('l') else -0.32, -1.0, 0))
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    y = -0.1; gx = 0.25
    # bras tendus : le poignet pend sous l'épaule, la barre est dans la paume
    dz = math.sqrt(max(0.0, (LONG_BRAS * 0.985) ** 2 - (gx - sg.x) ** 2 - (y - 0.035 - sg.y) ** 2))
    zp = max(0.225 + MAIN_L, sg.z - dz)
    MG.location = (gx, y - 0.035, zp); MD.location = (-gx, y - 0.035, zp)
    for o in [souleve_terre.barre] + souleve_terre.disques:
        o.location.z = zp - MAIN_L
    CG.location = sg + Vector((0.6, 0.4, -0.3)); CD.location = sd + Vector((-0.6, 0.4, -0.3))
    maj(); main('l', (0, 0.1, -1), (0, 1, 0)); main('r', (0, 0.1, -1), (0, 1, 0)); doigts(78, 35)

if QUOI in EX or QUOI == 'tous':
    liste = list(EX) if QUOI == 'tous' else [QUOI]
    IMG = [int(x) for x in os.environ.get('CAP_IMAGES', '').split(',') if x] or list(range(NB))
    for nom in liste:
        for pb in P.bones:
            for c in list(pb.constraints): pb.constraints.remove(c)
        for o in [o for o in sc.objects if o.name.startswith(('Barre', 'Montant', 'Disque'))]:
            bpy.data.objects.remove(o)
        EX[nom](0, prep=True)
        if os.environ.get('CAP_CAM'):  # gros plan de contrôle : x,y,z,échelle,az,el
            cx, cy, cz, ech, az, el = [float(v) for v in os.environ['CAP_CAM'].split(',')]
            viser((cx, cy, cz), az=az, el=el); cam_d.ortho_scale = ech
        os.makedirs(os.path.join(OUT, nom), exist_ok=True)
        for i in IMG:
            EX[nom](i / NB)
            maj()
            if os.environ.get('CAP_DEBUG'):
                ev = rig.evaluated_get(bpy.context.evaluated_depsgraph_get()).pose.bones if False else P.bones
                for cote, cible, pole in (('l', MG, CG), ('r', MD, CD)):
                    sh, el, wr = P.bones['upperarm_' + cote].head, P.bones['lowerarm_' + cote].head, P.bones['lowerarm_' + cote].tail
                    mid = (sh + wr) / 2; vp = (pole.location - mid); ve = (el - mid)
                    print('DBG', nom, i, cote, 'epaule', tuple(round(x, 2) for x in sh), 'poignet', tuple(round(x, 2) for x in wr), 'cible', tuple(round(x, 2) for x in cible.location), 'angle coude/pole', round(math.degrees(vp.angle(ve)) if ve.length > 1e-4 else -1, 0))
                print('DBG', nom, i, 'orteil', tuple(round(x, 2) for x in P.bones['ball_l'].tail), 'tete', tuple(round(x, 2) for x in P.bones['head'].tail))
                continue
            sc.render.filepath = os.path.join(OUT, nom, '%02d.png' % i)
            bpy.ops.render.render(write_still=True)
        print('FAIT', nom)
if QUOI == 'repos':
    viser((0, 0, 0.9), az=30, el=8); cam_d.ortho_scale = 2.2
    sc.render.filepath = os.path.join(OUT, 'repos.png')
    bpy.ops.render.render(write_still=True)
