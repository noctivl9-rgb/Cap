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
SEXE = os.environ.get('CAP_SEXE', 'h')
macro = {'gender': 1.0, 'age': 0.45, 'muscle': 0.78, 'weight': 0.5, 'proportions': 0.7, 'height': 0.55, 'cupsize': 0.5, 'firmness': 0.5,
         'race': {'asian': 0.33, 'caucasian': 0.34, 'african': 0.33}}
if SEXE == 'f':  # femme sportive
    macro.update({'gender': 0.0, 'muscle': 0.62, 'height': 0.5, 'cupsize': 0.45, 'firmness': 0.6})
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
def lisse(p):  # 0 → 1 → 0 sur une répétition, départ et arrivée doux, petit temps d'arrêt aux deux bouts
    p = min(1.0, max(0.0, (p % 1.0 - 0.03) / 0.94))
    return (1 - math.cos(2 * math.pi * p)) / 2

EX = {}
def exo(f):
    EX[f.__name__] = f; return f

# Mains : orientation (doigts, paume) et poing fermé autour de la barre.
# Repère de l'os de la main (vérifié) : Y = vers les doigts, Z = normale de la paume ; les doigts se plient en tournant autour de leur X.
# Vraie normale de la paume dans le repère de l'os (mesurée sur la ligne des jointures index → auriculaire) :
# elle est inclinée d'environ 37° par rapport à Z, d'où les mains « en griffe » si on prend Z tel quel.
def _paume_locale(c):
    h = OS['hand_' + c]; inv = h.matrix_local.to_3x3().inverted()
    d = inv @ (OS['pinky_01_' + c].head_local - OS['index_01_' + c].head_local)
    n = Vector((0, 1, 0)).cross(d).normalized()
    return n if n.z > 0 else -n
PAUME = {c: _paume_locale(c) for c in 'lr'}
def repere(cote, doigts, paume):  # rotation de l'os de la main pour des doigts et une paume voulus (monde)
    y = Vector(doigts).normalized(); z = Vector(paume); z = (z - z.dot(y) * y).normalized(); x = y.cross(z)
    F = Matrix((x, y, z)).transposed()
    el = Vector((0, 1, 0)); nl = PAUME[cote]; xl = el.cross(nl); E = Matrix((xl, el, nl)).transposed()
    return F @ E.inverted()
def main(cote, doigts, paume):
    pb = P.bones['hand_' + cote]
    y = Vector(doigts).normalized(); z = Vector(paume); z = (z - z.dot(y) * y).normalized(); x = y.cross(z)
    m = repere(cote, doigts, paume).to_4x4(); m.translation = pb.head.copy()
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
def pouce_plat(ouv=42):  # main posée à plat : le pouce s'écarte sur le côté, dans le plan de la paume (pas de « griffe »)
    for c in 'lr':
        h = P.bones['hand_' + c].matrix.to_3x3(); y = Vector(h.col[1]).normalized()
        n = (h @ PAUME[c]).normalized()
        t = P.bones['index_01_' + c].head - P.bones['pinky_01_' + c].head; t = (t - t.dot(y) * y - t.dot(n) * n).normalized()
        a = math.radians(ouv); d = (y * math.cos(a) + t * math.sin(a) + n * 0.1).normalized()
        for k in ('01', '02', '03'):
            pb = P.bones['thumb_%s_%s' % (k, c)]; cur = (pb.tail - pb.head).normalized(); hd = pb.head.copy()
            pb.matrix = Matrix.Translation(hd) @ cur.rotation_difference(d).to_matrix().to_4x4() @ Matrix.Translation(-hd) @ pb.matrix; maj()
            d = (d + n * 0.06).normalized()
        if os.environ.get('CAP_DBGP'): print('DBGP', c, 'n', tuple(round(v, 2) for v in n), 'y', tuple(round(v, 2) for v in y), 't', tuple(round(v, 2) for v in t), 'pouce', tuple(round(v, 3) for v in P.bones['thumb_03_' + c].tail), 'index', tuple(round(v, 3) for v in P.bones['index_03_' + c].tail), 'poignet', tuple(round(v, 3) for v in P.bones['hand_' + c].head))
# Centre du poing fermé (doigts enroulés autour d'une barre), mesuré sur la main elle-même, dans le repère de l'os :
# c'est là que doit passer la barre ou la poignée.
def _prise_locale(c):
    remise(); doigts(78, 35); hb = P.bones['hand_' + c]; inv = hb.matrix.to_3x3().inverted(); pts = []
    for f in ('index', 'middle', 'ring', 'pinky'):
        pts += [P.bones['%s_%s_%s' % (f, k, c)].head for k in ('01', '02', '03')] + [P.bones['%s_03_%s' % (f, c)].tail]
    cen = sum(pts, Vector()) / len(pts); r = inv @ (cen - hb.head); remise(); return r
PRISE = {c: _prise_locale(c) for c in 'lr'}
def poignet(cote, barre, doigts_, paume):  # où mettre le poignet pour que la barre passe au centre du poing
    return Vector(barre) - repere(cote, doigts_, paume) @ PRISE[cote]
MAIN_L = 0.102   # du poignet au creux des doigts (là où passe la barre, doigts enroulés par-dessus)

def chercher(f, zcible, a, b):  # recherche dichotomique d'un réglage qui place l'épaule à la bonne hauteur
    for _ in range(22):
        m = (a + b) / 2
        if (f(m) - zcible) * (f(a) - zcible) <= 0: b = m
        else: a = m
    return (a + b) / 2


# ---- outils communs aux nouveaux exercices
PREF = ('Barre', 'Montant', 'Disque', 'Banc', 'Halt')
L_HA = (OS['upperarm_l'].tail_local - OS['upperarm_l'].head_local).length
L_AV = (OS['lowerarm_l'].tail_local - OS['lowerarm_l'].head_local).length
CHEV = OS['foot_l'].head_local.z
def _mesures():  # épaisseur du dos et de la poitrine, pour poser le corps sur un banc ou au sol
    dg = bpy.context.evaluated_depsgraph_get(); ev = corps.evaluated_get(dg); m2 = ev.to_mesh()
    zs = OS['upperarm_l'].head_local.z
    dos = max(v.co.y for v in m2.vertices if 0.75 < v.co.z < zs - 0.03 and abs(v.co.x) < 0.16)
    poit = min(v.co.y for v in m2.vertices if zs - 0.22 < v.co.z < zs - 0.06 and abs(v.co.x) < 0.14)
    ev.to_mesh_clear(); return dos, poit
DOS_Y, POIT_Y = _mesures()
def boite(nom, dims, loc, mat=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.name = nom; o.scale = dims
    o.data.materials.append(mat or mb); return o
def barre_disques(long=1.75):
    l = [(cylindre('Barre', 0.016, long, (0, 0, 0), (0, math.radians(90), 0)), 0)]
    for x, r, ep in ((0.56, 0.225, 0.06), (-0.56, 0.225, 0.06), (0.49, 0.18, 0.05), (-0.49, 0.18, 0.05)):
        l.append((cylindre('Disque', r, ep, (0, 0, 0), (0, math.radians(90), 0)), x))
    return l
def placer(lst, pos):
    for o, dx in lst: o.location = Vector(pos) + Vector((dx, 0, 0))
def halteres():
    h = {}
    for c in 'lr':
        h[c] = [(cylindre('Halt%s_m' % c, 0.015, 0.16, (0, 0, 0)), Matrix.Identity(4))]
        for s_ in (1, -1):
            h[c].append((cylindre('Halt%s_d' % c, 0.05, 0.034, (0, 0, 0)), Matrix.Translation((s_ * 0.092, 0, 0))))
    return h
def tenir(h):  # l'haltère suit la paume, poignée en travers de la main
    axe = Matrix.Rotation(math.radians(90), 4, 'Y')
    for c, morceaux in h.items():
        m = rig.matrix_world @ P.bones['hand_' + c].matrix
        y = m.col[1].to_3d().normalized(); z = (m.to_3x3() @ PAUME[c]).normalized()
        x = P.bones['index_01_' + c].head - P.bones['pinky_01_' + c].head; x = (x - x.dot(y) * y - x.dot(z) * z).normalized(); z = x.cross(y)
        if z.dot(m.to_3x3() @ PAUME[c]) < 0: z = -z
        jo = sum((P.bones[f + '_01_' + c].head for f in ('index', 'middle', 'ring', 'pinky')), Vector()) / 4
        R = Matrix((x, y, z)).transposed().to_4x4(); R.translation = m.translation + m.to_3x3() @ PRISE[c]
        for o, dec in morceaux: o.matrix_world = R @ dec @ axe
    maj()
def pied(cote, deg=0):  # pied à plat (orientation de repos), ou pointe en bas de deg degrés
    pb = P.bones['foot_' + cote]; h = pb.head.copy()
    m = OS['foot_' + cote].matrix_local.copy(); m.translation = Vector((0, 0, 0))
    pb.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, 'X') @ m; maj()
def sur_le_dos(z, y=-0.9):  # allongé sur le dos, tête vers +Y, dos à la hauteur z
    remise(); pivoter('Root', 'X', -90, (0, 0, 0)); deplacer('Root', (0, y, z + DOS_Y))
def bras_bas():
    for c, s_, M, C in (('l', 1, MG, CG), ('r', -1, MD, CD)):
        sh = tete('upperarm_' + c)
        M.location = sh + Vector((s_ * 0.07, 0.02, -LONG_BRAS * 0.96)); C.location = sh + Vector((s_ * 0.3, 0.8, -0.3))
    maj(); main('l', (0.05, 0.02, -1), (-1, 0, 0)); main('r', (-0.05, 0.02, -1), (1, 0, 0)); doigts(18, 10)
def epaules_levees(deg):  # la clavicule monte quand le bras passe au-dessus de l'épaule (évite l'épaule écrasée)
    if abs(deg) < 0.01: return
    pivoter('clavicle_l', 'Y', -deg); pivoter('clavicle_r', 'Y', deg)
def genoux_devant(dx=0.55):
    for e, n in ((GG, 'calf_l'), (GD, 'calf_r')):
        e.location = tete(n) + Vector((dx if n.endswith('l') else -dx, -1.0, 0))
def jambes_pliees(hanche_y):  # couché sur le dos, pieds à plat au sol, genoux vers le haut
    for c, s_, E, G in (('l', 1, PG, GG), ('r', -1, PD, GD)):
        E.location = (s_ * 0.17, hanche_y - 0.42, CHEV)
        G.location = tete('calf_' + c) + Vector((s_ * 0.15, -0.3, 1.0))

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
    maj(); main('l', (0.12, -1, 0), (0, 0, -1)); main('r', (-0.12, -1, 0), (0, 0, -1)); doigts(4, 0, 6); pouce_plat()

@exo
def tractions(p, prep=False):
    if prep:
        bras_ik()
        remise(); deplacer('Root', (0, 0, 0.2)); epaules_levees(14); sh = tete('upperarm_l')   # position basse, bras tendus
        off = repere('l', (0.05, 0.12, 1), (0, -1, 0)) @ PRISE['l']; dx, dy = 0.37 - off.x - sh.x, -0.17 - off.y - sh.y
        tractions.barre = sh.z + math.sqrt(max(0.0, (LONG_BRAS * 0.975) ** 2 - dx * dx - dy * dy)) + off.z; remise()
        cylindre('Barre', 0.016, 1.7, (0, -0.17, tractions.barre), (0, math.radians(90), 0))
        for x in (0.85, -0.85):
            cylindre('Montant', 0.022, tractions.barre + 0.3, (x, -0.17, (tractions.barre + 0.3) / 2))
        viser((0, 0, 1.55), az=30, el=4); cam_d.ortho_scale = 2.75; return
    k = lisse(p)
    remise(); deplacer('Root', (0, -0.02 * k, 0.2 + 0.37 * k)); epaules_levees(14 - 6 * k)
    pivoter('spine_01', 'X', -8 * k)      # poitrine vers la barre, la tête passe derrière
    bz = tractions.barre
    # poignet sous la barre, la barre passe dans la paume (prise pronation, paumes vers l'avant)
    MG.location = poignet('l', (0.37, -0.17, bz), (0.05, 0.12, 1), (0, -1, 0)); MD.location = poignet('r', (-0.37, -0.17, bz), (-0.05, 0.12, 1), (0, -1, 0))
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
        e.location = tete(n) + Vector((0.55 if n.endswith('l') else -0.55, -1.0, 0))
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
        e.location = tete(n) + Vector((0.55 if n.endswith('l') else -0.55, -1.0, 0))
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    y = -0.105 - 0.05 * (1 - k); gx = 0.25
    # bras tendus : le poignet pend sous l'épaule, la barre est dans la paume
    off = repere('l', (0, 0.1, -1), (0, 1, 0)) @ PRISE['l']; wx, wy = gx - off.x, y - off.y
    dz = math.sqrt(max(0.0, (LONG_BRAS * 0.985) ** 2 - (wx - sg.x) ** 2 - (wy - sg.y) ** 2))
    bz = max(0.225, sg.z - dz + off.z)
    MG.location = poignet('l', (gx, y, bz), (0, 0.1, -1), (0, 1, 0)); MD.location = poignet('r', (-gx, y, bz), (0, 0.1, -1), (0, 1, 0))
    for o in [souleve_terre.barre] + souleve_terre.disques:
        o.location.y = y; o.location.z = bz
    CG.location = sg + Vector((0.6, 0.4, -0.3)); CD.location = sd + Vector((-0.6, 0.4, -0.3))
    maj(); main('l', (0, 0.1, -1), (0, 1, 0)); main('r', (0, 0.1, -1), (0, 1, 0)); doigts(78, 35)

@exo
def squat_barre(p, prep=False):
    if prep:
        bras_ik(); jambes_ik(); pieds_fixes(); squat_barre.b = barre_disques(1.9)
        viser((0, 0, 0.85), az=52, el=9); cam_d.ortho_scale = 2.4; return
    k = lisse(p)
    remise(); deplacer('pelvis', (0, 0.17 * k, -0.43 * k)); pivoter('pelvis', 'X', 34 * k); pivoter('neck_01', 'X', -16 * k)
    pieds_fixes(); genoux_devant(); pied('l'); pied('r')
    n3, s3 = tete('neck_01'), tete('spine_03'); u = (n3 - s3).normalized(); b = Vector((0, u.z, -u.y))
    barre = n3 + b * 0.115 - u * 0.10; placer(squat_barre.b, barre)
    MG.location = poignet('l', barre + Vector((0.40, 0, 0)), u + Vector((0.04, 0, 0)), b); MD.location = poignet('r', barre + Vector((-0.40, 0, 0)), u + Vector((-0.04, 0, 0)), b)
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    CG.location = sg + Vector((0.3, 0.6, -0.9)); CD.location = sd + Vector((-0.3, 0.6, -0.9))
    maj(); main('l', u + Vector((0.04, 0, 0)), b); main('r', u + Vector((-0.04, 0, 0)), b); doigts(78, 35)

@exo
def developpe_couche(p, prep=False):
    BANC = 0.44
    if prep:
        bras_ik(); jambes_ik()
        boite('Banc', (0.3, 1.2, 0.08), (0, 0.6, BANC - 0.04)); boite('BancPied', (0.09, 0.9, BANC - 0.08), (0, 0.6, (BANC - 0.08) / 2))
        developpe_couche.b = barre_disques(1.9)
        viser((0, -0.1, 0.55), az=72, el=10); cam_d.ortho_scale = 2.5; return
    k = lisse(p)   # 0 bras tendus → 1 barre sur la poitrine
    sur_le_dos(BANC, -0.55)
    pivoter('neck_01', 'X', -6)
    sg, sd = tete('upperarm_l'), tete('upperarm_r'); y0 = (sg.y + sd.y) / 2
    haut = sg.z + LONG_BRAS * 0.97 + MAIN_L; bas = BANC + (DOS_Y - POIT_Y) + 0.03
    barre = Vector((0, y0 - 0.02 - 0.10 * k, haut + (bas - haut) * k)); placer(developpe_couche.b, barre)
    MG.location = poignet('l', barre + Vector((0.40, 0, 0)), (0.04, 0.15, 1), (0, -1, 0)); MD.location = poignet('r', barre + Vector((-0.40, 0, 0)), (-0.04, 0.15, 1), (0, -1, 0))
    CG.location = sg + Vector((0.8, 0.05, -0.6)); CD.location = sd + Vector((-0.8, 0.05, -0.6))
    jambes_pliees(tete('thigh_l').y - 0.12)
    maj(); main('l', (0.04, 0.15, 1), (0, -1, 0)); main('r', (-0.04, 0.15, 1), (0, -1, 0)); doigts(78, 35); pied('l'); pied('r')

@exo
def developpe_militaire(p, prep=False):
    if prep:
        bras_ik(); developpe_militaire.b = barre_disques(1.75)
        viser((0, 0, 1.2), az=40, el=6); cam_d.ortho_scale = 2.6; return
    k = lisse(p)   # 0 barre sur les épaules → 1 bras tendus
    remise(); epaules_levees(16 * k); pivoter('neck_01', 'X', -12 * math.sin(math.pi * k))
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    zb, zt = sg.z + 0.0, sg.z + LONG_BRAS * 0.97 + MAIN_L
    yb, yt = sg.y - 0.17, sg.y + 0.0
    barre = Vector((0, yb + (yt - yb) * k ** 3, zb + (zt - zb) * k)); placer(developpe_militaire.b, barre)
    MG.location = poignet('l', barre + Vector((0.26, 0, 0)), (0.05, 0.12, 1), (0, -1, 0)); MD.location = poignet('r', barre + Vector((-0.26, 0, 0)), (-0.05, 0.12, 1), (0, -1, 0))
    CG.location = sg + Vector((0.4, -0.5, -0.6)); CD.location = sd + Vector((-0.4, -0.5, -0.6))
    maj(); main('l', (0.05, 0.12, 1), (0, -1, 0)); main('r', (-0.05, 0.12, 1), (0, -1, 0)); doigts(78, 35)

@exo
def rowing(p, prep=False):
    if prep:
        bras_ik(); jambes_ik(); pieds_fixes(); rowing.b = barre_disques(1.75)
        viser((0, -0.1, 0.8), az=70, el=8); cam_d.ortho_scale = 2.3; return
    k = lisse(p)   # 0 bras tendus → 1 barre au ventre
    remise(); deplacer('pelvis', (0, 0.13, -0.11)); pivoter('pelvis', 'X', 50); pivoter('neck_01', 'X', -32)
    pieds_fixes(); genoux_devant(); pied('l'); pied('r')
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    s2, s3 = tete('spine_02'), tete('spine_03'); u = (s3 - s2).normalized(); n = Vector((0, -u.z, u.y))
    gx = 0.25; off = repere('l', (0, 0.1, -1), (0, 1, 0)) @ PRISE['l']
    dz = math.sqrt(max(0.0, (LONG_BRAS * 0.985) ** 2 - (gx - off.x - sg.x) ** 2 - off.y ** 2))
    bas = Vector((0, sg.y + off.y, sg.z - dz + off.z)); bt = s2 + n * 0.16; haut = Vector((0, bt.y, bt.z))
    b_ = bas.lerp(haut, k); placer(rowing.b, b_)
    MG.location = poignet('l', b_ + Vector((gx, 0, 0)), (0, 0.1, -1), (0, 1, 0)); MD.location = poignet('r', b_ + Vector((-gx, 0, 0)), (0, 0.1, -1), (0, 1, 0))
    CG.location = sg + Vector((0.35, 0.7, 0.5)); CD.location = sd + Vector((-0.35, 0.7, 0.5))
    maj(); main('l', (0, 0.1, -1), (0, 1, 0)); main('r', (0, 0.1, -1), (0, 1, 0)); doigts(78, 35)

@exo
def fentes(p, prep=False):
    if prep:
        bras_ik(); jambes_ik()
        viser((0, 0, 0.75), az=62, el=8); cam_d.ortho_scale = 2.3; return
    k = lisse(p)
    remise(); deplacer('pelvis', (0, 0.02, -0.03 - 0.40 * k))
    PG.location = OS['foot_l'].head_local + Vector((0, -0.42, 0)); PD.location = OS['foot_r'].head_local + Vector((0, 0.40, 0.05 + 0.03 * k))
    GG.location = tete('calf_l') + Vector((0.1, -1, 0)); GD.location = tete('calf_r') + Vector((-0.1, -1, -0.3))
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    for c, s_, M, C, sh in (('l', 1, MG, CG, sg), ('r', -1, MD, CD, sd)):
        hj = tete('thigh_' + c); M.location = Vector((s_ * 0.21, hj.y + 0.01, hj.z + 0.13)); C.location = sh + Vector((s_ * 0.7, 0.5, -0.2))
    maj(); pied('l'); pied('r', 42)
    main('l', (0, -1, -0.6), (-1, 0, 0)); main('r', (0, -1, -0.6), (1, 0, 0)); doigts(14, 10)

@exo
def curl(p, prep=False):
    if prep:
        bras_ik(); curl.h = halteres()
        viser((0, 0, 1.1), az=35, el=6); cam_d.ortho_scale = 2.4; return
    k = lisse(p)
    remise(); ds = {}
    for c, s_, M, C in (('l', 1, MG, CG), ('r', -1, MD, CD)):
        sh = tete('upperarm_' + c); E = sh + Vector((s_ * 0.035, 0.03, -L_HA * 0.99))
        th = math.radians(8 + 130 * k); d = Vector((0, -math.sin(th), -math.cos(th))); ds[c] = (d, Vector((0, -math.cos(th), math.sin(th))))
        M.location = E + d * L_AV * 0.985; C.location = E + Vector((s_ * 0.1, 0.6, -0.1))
    maj()
    for c in 'lr': main(c, ds[c][0], ds[c][1])
    doigts(80, 40); tenir(curl.h)

@exo
def extension_triceps(p, prep=False):
    if prep:
        bras_ik(); extension_triceps.h = halteres()
        viser((0, 0, 1.35), az=40, el=6); cam_d.ortho_scale = 2.6; return
    k = lisse(p)   # 0 bras tendus au-dessus de la tête → 1 haltères derrière la tête
    remise(); epaules_levees(20); ds = {}
    for c, s_, M, C in (('l', 1, MG, CG), ('r', -1, MD, CD)):
        sh = tete('upperarm_' + c); E = sh + Vector((s_ * 0.02, -0.04, L_HA * 0.97))
        ph = math.radians(6 + 112 * k); d = Vector((0, math.sin(ph), math.cos(ph))); ds[c] = d
        M.location = E + d * L_AV * 0.985; C.location = E + Vector((s_ * 0.1, -0.8, 0.1))
    maj(); main('l', ds['l'], (-1, 0, 0)); main('r', ds['r'], (1, 0, 0)); doigts(80, 40); tenir(extension_triceps.h)

@exo
def elevations_laterales(p, prep=False):
    if prep:
        bras_ik(); elevations_laterales.h = halteres()
        viser((0, 0, 1.15), az=20, el=6); cam_d.ortho_scale = 2.5; return
    k = lisse(p)
    remise(); epaules_levees(6 * k); a = math.radians(12 + 76 * k); dd = {}
    for c, s_, M, C in (('l', 1, MG, CG), ('r', -1, MD, CD)):
        sh = tete('upperarm_' + c); dirb = Vector((s_ * math.sin(a), -0.12, -math.cos(a))).normalized()
        dd[c] = (dirb, Vector((-s_ * math.cos(a), 0, -math.sin(a))))
        M.location = sh + dirb * LONG_BRAS * 0.975; C.location = sh + Vector((s_ * 0.2, 0.8, -0.3))
    maj()
    for c in 'lr': main(c, dd[c][0], dd[c][1])
    doigts(80, 40); tenir(elevations_laterales.h)

@exo
def pont_fessier(p, prep=False):
    if prep:
        bras_ik(); jambes_ik()
        viser((0, -0.4, 0.3), az=74, el=10); cam_d.ortho_scale = 2.2; return
    k = lisse(p)
    sur_le_dos(0.0)
    hy = tete('thigh_l').y; sg, sd = tete('upperarm_l'), tete('upperarm_r')
    mains = [(sg.x + 0.22, sg.y - 0.47), (sd.x - 0.22, sd.y - 0.47)]
    c = Vector((0, tete('neck_01').y, 0.0))
    pivoter('Root', 'X', -27 * k, c); pivoter('neck_01', 'X', 27 * k)
    jambes_pliees(hy)
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    MG.location = (mains[0][0], mains[0][1], 0.032); MD.location = (mains[1][0], mains[1][1], 0.032)
    CG.location = sg + Vector((0.6, -0.2, 0.5)); CD.location = sd + Vector((-0.6, -0.2, 0.5))
    maj(); main('l', (0.3, -1, 0), (0, 0, -1)); main('r', (-0.3, -1, 0), (0, 0, -1)); doigts(4, 0, 6); pouce_plat(); pied('l'); pied('r')

@exo
def crunch(p, prep=False):
    if prep:
        bras_ik(); jambes_ik()
        viser((0, -0.4, 0.3), az=74, el=10); cam_d.ortho_scale = 2.2; return
    k = lisse(p)
    sur_le_dos(0.0)
    hy = tete('thigh_l').y
    pivoter('spine_02', 'X', 13 * k); pivoter('spine_03', 'X', 15 * k); pivoter('neck_01', 'X', 12 * k)
    jambes_pliees(hy)
    hd = P.bones['head']; up = (hd.tail - hd.head).normalized(); oreille = hd.head + up * 0.07
    sg, sd = tete('upperarm_l'), tete('upperarm_r')
    MG.location = oreille + Vector((0.13, 0, 0)) - up * 0.08; MD.location = oreille + Vector((-0.13, 0, 0)) - up * 0.08
    CG.location = sg + Vector((0.9, 0, 0.2)); CD.location = sd + Vector((-0.9, 0, 0.2))
    maj(); main('l', up, (-1, 0, 0)); main('r', up, (1, 0, 0)); doigts(20, 10); pied('l'); pied('r')

@exo
def gainage(p, prep=False):
    def poser(inc):
        remise(); pivoter('Root', 'X', 90 - inc, (0, -0.21, 0.0)); return tete('upperarm_l').z
    if prep:
        bras_ik(); gainage.inc = chercher(poser, L_HA + 0.06, -5, 40)
        viser((0, -0.8, 0.25), az=68, el=12); cam_d.ortho_scale = 2.25; return
    poser(gainage.inc + 0.9 * math.sin(2 * math.pi * p))
    pivoter('neck_01', 'X', -6)
    for c, s_, M, C in (('l', 1, MG, CG), ('r', -1, MD, CD)):
        sh = tete('upperarm_' + c)
        M.location = Vector((sh.x - s_ * 0.02, sh.y - L_AV * 0.97, 0.045)); C.location = sh + Vector((s_ * 0.05, 0.2, -1))
    maj(); main('l', (0.12, -1, 0), (0, 0, -1)); main('r', (-0.12, -1, 0), (0, 0, -1)); doigts(4, 0, 6); pouce_plat()

@exo
def mollets(p, prep=False):
    if prep:
        bras_ik(); jambes_ik()
        viser((0, 0, 0.8), az=50, el=6); cam_d.ortho_scale = 2.3; return
    k = lisse(p); h = 0.075 * k
    remise(); deplacer('pelvis', (0, -0.012 * k, h))
    for c, E in (('l', PG), ('r', PD)): E.location = OS['foot_' + c].head_local + Vector((0, -0.018 * k, h))
    genoux_devant(0.1)
    maj(); a = math.degrees(math.asin(min(1, h / 0.15)))
    pied('l', a); pied('r', a); bras_bas()

@exo
def jumping_jacks(p, prep=False):
    if prep:
        bras_ik(); jambes_ik()
        viser((0, 0, 0.95), az=18, el=6); cam_d.ortho_scale = 2.6; return
    k = lisse(p); saut = 0.07 * abs(math.sin(2 * math.pi * p)) ** 1.5
    remise(); deplacer('pelvis', (0, 0, saut - 0.035 * k)); epaules_levees(18 * k)
    for c, s_, E in (('l', 1, PG), ('r', -1, PD)): E.location = OS['foot_' + c].head_local + Vector((s_ * 0.22 * k, 0, saut * 0.9))
    genoux_devant(0.35)
    a = math.radians(12 + 140 * k); dd = {}
    for c, s_, M, C in (('l', 1, MG, CG), ('r', -1, MD, CD)):
        sh = tete('upperarm_' + c); dirb = Vector((s_ * math.sin(a), -0.08, -math.cos(a))).normalized(); dd[c] = dirb
        M.location = sh + dirb * LONG_BRAS * 0.96; C.location = sh + Vector((s_ * 0.2, 1.0, 0))
    maj(); main('l', dd['l'], (0, -1, 0)); main('r', dd['r'], (0, -1, 0)); doigts(10, 6, 4); pied('l'); pied('r')

if QUOI == 'tous' or all(q in EX for q in QUOI.split(',')):
    liste = list(EX) if QUOI == 'tous' else QUOI.split(',')
    IMG = [int(x) for x in os.environ.get('CAP_IMAGES', '').split(',') if x] or list(range(NB))
    for nom in liste:
        for pb in P.bones:
            for c in list(pb.constraints): pb.constraints.remove(c)
        for o in [o for o in sc.objects if o.name.startswith(PREF)]:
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

# ---------------------------------------------------------------- export pour le moteur 3D de l'appli
# humain-<sexe>.bin : maillage (sans les aides MakeHuman), os, poids, 4 formes (gros, mince, musclé, peu musclé),
# et pour chaque exercice une répétition échantillonnée (rotation + position de chaque os, repère du corps),
# plus les agrès (barres, disques) image par image. humain-<sexe>.json : l'index de tout ça.
if QUOI == 'export':
    import struct, json
    from bl_ext.user_default.mpfb.services.targetservice import TargetService
    from bl_ext.user_default.mpfb.entities.objectproperties import HumanObjectProperties
    F = int(os.environ.get('CAP_F', '48'))
    me = corps.data
    gi = {g.name: g.index for g in corps.vertex_groups}
    corps_g = gi['body']
    garde = [v.index for v in me.vertices if any(g.group == corps_g and g.weight > 0.5 for g in v.groups)]
    nouv = {o: n for n, o in enumerate(garde)}
    tris = []
    me.calc_loop_triangles()
    for t in me.loop_triangles:
        if all(v in nouv for v in t.vertices): tris.append([nouv[v] for v in t.vertices])
    os_noms = [b.name for b in rig.data.bones]; oi = {n: i for i, n in enumerate(os_noms)}
    inf = []
    for o in garde:
        ws = sorted([(g.weight, oi[corps.vertex_groups[g.group].name]) for g in me.vertices[o].groups if corps.vertex_groups[g.group].name in oi and g.weight > 0.001], reverse=True)[:4]
        tot = sum(w for w, _ in ws) or 1
        ws = [(w / tot, j) for w, j in ws] + [(0, 0)] * (4 - len(ws))
        inf.append(ws)
    def forme():  # positions du maillage avec les formes MakeHuman, sans os ni lissage
        etats = [(m, m.show_viewport) for m in corps.modifiers]
        for m, _ in etats: m.show_viewport = False
        dg = bpy.context.evaluated_depsgraph_get(); ev = corps.evaluated_get(dg); m2 = ev.to_mesh()
        pts = [m2.vertices[o].co.copy() for o in garde]; ev.to_mesh_clear()
        for m, v in etats: m.show_viewport = v
        return pts
    base = forme()
    def variante(**k):
        for n, v in k.items(): HumanObjectProperties.set_value(n, v, entity_reference=corps)
        TargetService.reapply_macro_details(corps); maj()
        pts = forme()
        for n in k: HumanObjectProperties.set_value(n, macro[n], entity_reference=corps)
        TargetService.reapply_macro_details(corps); maj()
        return [a - b for a, b in zip(pts, base)]
    formes = {'gros': variante(weight=1.0), 'mince': variante(weight=0.0), 'muscle': variante(muscle=1.0), 'fin': variante(muscle=0.15)}
    # normales lissées du maillage de base
    nor = [Vector((0, 0, 0)) for _ in garde]
    for a, b, c in tris:
        n = (base[b] - base[a]).cross(base[c] - base[a])
        for i in (a, b, c): nor[i] += n
    nor = [n.normalized() if n.length > 0 else Vector((0, 0, 1)) for n in nor]
    repos = []
    for b in rig.data.bones:
        m = b.matrix_local; q = m.to_quaternion(); t = m.translation
        repos.append([q.x, q.y, q.z, q.w, t.x, t.y, t.z])
    clips = {}
    for nom in EX:
        for pb in P.bones:
            for c in list(pb.constraints): pb.constraints.remove(c)
        for o in [o for o in sc.objects if o.name.startswith(PREF)]: bpy.data.objects.remove(o)
        EX[nom](0, prep=True)
        agres = [o for o in sc.objects if o.type == 'MESH' and o.name.startswith(PREF)]
        images, ag = [], []
        for i in range(F):
            EX[nom](i / F); maj()
            fr_ = []
            for pb in P.bones:
                m = pb.matrix; q = m.to_quaternion(); t = m.translation
                fr_.append([q.x, q.y, q.z, q.w, t.x, t.y, t.z])
            images.append(fr_)
            fa = []
            for o in agres:
                l_, q_, _ = o.matrix_world.decompose(); fa.append([l_.x, l_.y, l_.z, q_.w, q_.x, q_.y, q_.z])
            ag.append(fa)
        info = []
        for j, o in enumerate(agres):
            d = o.dimensions; t_ = 'b' if o.name.startswith('Banc') else 'c'
            fr_ = [ag[i][j] for i in range(F)]
            for i in range(1, F):  # quaternions continus d'une image à l'autre
                if sum(a * b for a, b in zip(fr_[i][3:], fr_[i - 1][3:])) < 0: fr_[i] = fr_[i][:3] + [-v for v in fr_[i][3:]]
            e = {'t': t_, 's': [round(v, 4) for v in ([d.x, d.y, d.z] if t_ == 'b' else [d.x / 2, d.y / 2, d.z])]}
            if all(max(abs(a - b) for a, b in zip(f, fr_[0])) < 1e-4 for f in fr_): e['p'] = [round(v, 4) for v in fr_[0]]
            else: e['f'] = [[round(v, 4) for v in f] for f in fr_]
            info.append(e)
        clips[nom] = {'images': images, 'agres': info}
        print('FAIT', nom)
    # écriture binaire (petit-boutiste) : tout quantifié en entiers
    buf = bytearray(); idx = {}
    def bloc(nom, fmt, valeurs):
        while len(buf) % 4: buf.append(0)
        idx[nom] = [len(buf), len(valeurs), fmt]; buf.extend(struct.pack('<%d%s' % (len(valeurs), fmt), *valeurs))
    S_POS = 16384; bloc('pos', 'h', [int(round(c * S_POS)) for v in base for c in v])
    bloc('nor', 'b', [int(round(c * 127)) for v in nor for c in v])
    bloc('os', 'B', [j for ws in inf for _, j in ws])
    bloc('poids', 'B', [int(round(w * 255)) for ws in inf for w, _ in ws])
    bloc('tri', 'H', [i for t in tris for i in t])
    for k, d in formes.items(): bloc('f_' + k, 'h', [int(round(c * S_POS)) for v in d for c in v])
    for nom, c in clips.items():
        bloc('c_' + nom, 'h', [int(round(x * (32767 if j < 4 else 8192))) for fr_ in c['images'] for b in fr_ for j, x in enumerate(b)])
    tete = {'version': 2, 'sexe': SEXE, 'echPos': S_POS, 'echT': 8192, 'nv': len(garde), 'nt': len(tris), 'os': os_noms,
            'parents': [os_noms.index(b.parent.name) if b.parent else -1 for b in rig.data.bones], 'repos': [[round(x, 5) for x in r] for r in repos],
            'blocs': idx, 'formes': list(formes), 'images': F,
            'clips': {n: {'agres': c['agres']} for n, c in clips.items()},
            'licence': 'Maillage et squelette MakeHuman (CC0) via MPFB ; animations Cap.'}
    nomf = os.path.join(OUT, 'humain-' + SEXE)
    open(nomf + '.bin', 'wb').write(bytes(buf))
    json.dump(tete, open(nomf + '.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('EXPORT', len(garde), 'sommets', len(tris), 'triangles', len(buf) // 1024, 'Ko')
