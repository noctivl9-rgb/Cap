"""Génère la partie automatique de css/sombre.css : pour chaque règle des feuilles de l'appli qui écrit
une couleur claire de fond (ou une couleur de texte sombre) en dur, une règle de même sélecteur avec
sa version sombre. Les feuilles d'origine ne changent pas. Relancer après une modification de CSS :
    python dev/scripts/theme-sombre.py
"""
import io, re, os

RACINE = os.path.join(os.path.dirname(__file__), '..', '..')
FEUILLES = ['base.css', 'components.css', 'screens.css', 'theme.css', 'refonte.css', 'kit.css']
DEBUT, FIN = '/* ==== automatique : début (dev/scripts/theme-sombre.py) ==== */', '/* ==== automatique : fin ==== */'
COUL = re.compile(r'#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b')
PROPS_FOND = ('background', 'background-color')
PROPS_TEXTE = ('color', 'stroke', '-webkit-text-fill-color', 'caret-color')
# boutons clairs (« -go »), interrupteurs, choix cochés argentés : restent clairs comme dans la référence
IGNORE = re.compile(r'-go\b|\.switch|aria-checked')
STATUT = re.compile(r'\.(good|warn|bad|neg|ok|eau|alerte|danger|depasse|lim|calc|estime|corrige|mesure)\b|danger-t|\.lect')
PROPS_BORD = ('border', 'border-color', 'border-top', 'border-bottom', 'border-left', 'border-right', 'outline', 'outline-color')


def rgba(c):
    c = c.strip()
    if c == 'white': return (255, 255, 255, 1.0)
    if c == 'black': return (0, 0, 0, 1.0)
    if c.startswith('#'):
        x = c[1:]
        if len(x) in (3, 4): x = ''.join(ch * 2 for ch in x)
        a = int(x[6:8], 16) / 255 if len(x) == 8 else 1.0
        return (int(x[0:2], 16), int(x[2:4], 16), int(x[4:6], 16), a)
    n = [v.strip() for v in c[c.index('(') + 1:-1].replace('/', ',').split(',')]
    if len(n) < 3 or any('%' in v or 'var' in v for v in n[:3]): return None
    return (float(n[0]), float(n[1]), float(n[2]), float(n[3]) if len(n) > 3 else 1.0)


def lum(r, g, b): return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
def fmt(r, g, b, a): return '#%02x%02x%02x' % (round(r), round(g), round(b)) if a >= 0.999 else 'rgba(%d,%d,%d,%s)' % (round(r), round(g), round(b), ('%.2f' % a).rstrip('0').rstrip('.'))


def fond(c):
    v = rgba(c)
    if not v: return c
    r, g, b, a = v; L = lum(r, g, b)
    if a < 0.3 and L > 0.9: return c                      # voile blanc léger : reste un reflet clair
    if L > 0.9: return fmt(31, 31, 34, a)                # blanc → carte graphite #1f1f22
    if L > 0.75: return fmt(42, 42, 46, a)               # gris clair → surface #2a2a2e
    if L < 0.12 and a < 0.3: return fmt(255, 255, 255, a * 0.9)  # voile noir → voile blanc
    return c


def texte(c):
    v = rgba(c)
    if not v: return c
    r, g, b, a = v; L = lum(r, g, b)
    if L < 0.2: return fmt(255, 255, 255, a if a < 1 else 1)
    if L < 0.45: return fmt(255, 255, 255, 0.78 * a)
    return c


def bord(c):
    v = rgba(c)
    if not v: return c
    r, g, b, a = v; L = lum(r, g, b)
    if L < 0.45 and a < 0.5: return fmt(255, 255, 255, min(0.16, a + 0.04))
    if L > 0.9 and a > 0.5: return fmt(255, 255, 255, 0.12)
    return c


def convertir(prop, val):
    p = prop.strip().lower()
    f = fond if p in PROPS_FOND or p.startswith('background') else texte if p in PROPS_TEXTE else bord if p in PROPS_BORD else None
    if not f or 'var(' in val and not COUL.search(val): return None
    nv = COUL.sub(lambda m: f(m.group(0)), val)
    return nv if nv != val else None


def regles(css):
    """Découpe en (contexte @media ou '', sélecteur, déclarations) ; ignore @keyframes, @font-face, @supports not."""
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    out, i, n = [], 0, len(css)
    def bloc(j):
        prof = 0
        for k in range(j, n):
            if css[k] == '{': prof += 1
            elif css[k] == '}':
                prof -= 1
                if prof == 0: return k
        return n - 1
    while i < n:
        j = css.find('{', i)
        if j < 0: break
        sel = css[i:j].strip()
        k = bloc(j)
        if sel.startswith('@media') or sel.startswith('@supports'):
            for _, s2, d2 in regles(css[j + 1:k]): out.append((sel, s2, d2))
        elif not sel.startswith('@'):
            out.append(('', sel, css[j + 1:k]))
        i = k + 1
    return out


def main():
    lignes = []
    for f in FEUILLES:
        css = io.open(os.path.join(RACINE, 'css', f), encoding='utf-8').read()
        for ctx, sel, decl in regles(css):
            if 'scene' in sel or not sel or IGNORE.search(sel): continue
            statut = STATUT.search(sel)
            nouv = []
            for d in decl.split(';'):
                if ':' not in d: continue
                p, v = d.split(':', 1)
                if p.strip().startswith('--'): continue
                if statut and p.strip().lower() in PROPS_TEXTE: continue   # couleurs d'état : gardées
                nv = convertir(p, v)
                if nv: nouv.append(p.strip() + ':' + nv.strip())
            if nouv:
                r = sel + '{' + ';'.join(nouv) + '}'
                lignes.append(ctx + '{' + r + '}' if ctx else r)
    chemin = os.path.join(RACINE, 'css', 'sombre.css')
    s = io.open(chemin, encoding='utf-8').read()
    gen = DEBUT + '\n' + '\n'.join(lignes) + '\n' + FIN
    s = s[:s.index(DEBUT)] + gen + s[s.index(FIN) + len(FIN):] if DEBUT in s else s.rstrip('\n') + '\n\n' + gen + '\n'
    io.open(chemin, 'w', encoding='utf-8', newline='\n').write(s)
    print(len(lignes), 'règles générées')


main()
