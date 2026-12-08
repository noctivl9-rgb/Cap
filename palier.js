/* Cap — écran « palier franchi », relevé image par image sur la vidéo de référence (393 pt de large) :
 * petite carte (ancienne valeur) au centre, puis elle monte en tournant, prend la nouvelle valeur et lâche des rayons de
 * lumière ; ensuite le grand titre chromé sur un fond de pixels, une ligne espacée, deux lignes de texte et « Continuer ».
 * Toucher la grande carte rejoue l'animation.
 * CapPalier.ouvrir({ etiquette, avant, apres, titre, grand, sous, texte: [l1, l2], bouton, onFin }) → { fermer }
 * Les valeurs viennent toujours d'un vrai calcul de Cap (jamais inventées). */
(function () {
  'use strict';
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  // Pastille en pixels : un disque bleu et une flèche qui monte (13 × 13)
  const PIX = ['....ddddd....', '..ddbbbbbdd..', '.dbbbbwbbbbd.', '.dbbbwwwbbbd.', 'dbbbwwwwwbbbd', 'dbbbbwwwbbbbd', 'dbbbbwwwbbbbd',
    'dbbbbwwwbbbbd', 'dlbbbwwwbbbbd', '.dlbbbbbbbbd.', '.dllbbbbbbbd.', '..ddlllbbdd..', '....ddddd....'];
  const COUL = { d: '#123a8f', b: '#2f72f2', l: '#78b0ff', w: '#eaf2ff' };
  const PASTILLE = '<svg viewBox="0 0 13 13" shape-rendering="crispEdges" aria-hidden="true">' +
    PIX.map((r, y) => [...r].map((c, x) => COUL[c] ? '<rect x="' + x + '" y="' + y + '" width="1.02" height="1.02" fill="' + COUL[c] + '"/>' : '').join('')).join('') + '</svg>';
  // Rayons : traits fins qui partent du centre de la carte
  function rayons() {
    let s = '<svg viewBox="-450 -450 900 900" aria-hidden="true"><defs><linearGradient id="pl-r" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".55" stop-color="#b9a8ff" stop-opacity=".7"/><stop offset="1" stop-color="#7b6cf0" stop-opacity="0"/></linearGradient></defs>';
    for (let i = 0; i < 54; i++) {
      const a = (i / 54) * 360 + (Math.random() - .5) * 6, r0 = 70 + Math.random() * 40, l = 90 + Math.random() * 300, w = (0.6 + Math.random() * 1.1).toFixed(2);
      s += '<rect x="' + r0.toFixed(0) + '" y="' + (-w / 2) + '" width="' + l.toFixed(0) + '" height="' + w + '" rx=".5" fill="url(#pl-r)" transform="rotate(' + a.toFixed(1) + ')" opacity="' + (0.45 + Math.random() * 0.55).toFixed(2) + '"/>';
    }
    return s + '</svg>';
  }
  // Fond de pixels derrière le titre
  function pixels(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 393, H = cv.clientHeight || 190, T = 13;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    for (let y = 0; y < H; y += T) for (let x = (W / 2) % T - T; x < W; x += T) {
      const dx = (x + T / 2 - W / 2) / (W * .48), dy = (y + T / 2 - H / 2) / (H * .55), d = Math.sqrt(dx * dx + dy * dy);
      const a = Math.max(0, 1 - d) * Math.random() * 0.24;
      if (a < 0.012) continue;
      c.fillStyle = 'rgba(120,110,200,' + a.toFixed(3) + ')'; c.fillRect(x, y, T - 1, T - 1);
    }
  }

  function ouvrir(o) {
    o = o || {};
    const scr = el('div', 'pl'); scr.setAttribute('role', 'dialog'); scr.setAttribute('aria-modal', 'true'); scr.setAttribute('aria-label', (o.titre || 'Palier') + ' ' + (o.grand || ''));
    const x = el('button', 'pl-x'); x.type = 'button'; x.setAttribute('aria-label', 'Fermer');
    x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    const fantome = el('i', 'pl-fantome'); fantome.setAttribute('aria-hidden', 'true');
    const halo = el('i', 'pl-halo'); halo.setAttribute('aria-hidden', 'true');
    const ray = el('div', 'pl-rayons'); ray.setAttribute('aria-hidden', 'true');
    const carte = el('button', 'pl-carte'); carte.type = 'button'; carte.setAttribute('aria-label', 'Rejouer l’animation');
    const num = el('b', 'pl-num', o.avant != null ? String(o.avant) : '–');
    const face = el('span', 'pl-face'); const pas = el('span', 'pl-pix'); pas.innerHTML = PASTILLE;
    face.append(pas, el('span', 'pl-eti', o.etiquette || 'NIVEAU'), num);
    carte.append(face);
    const indice = el('p', 'pl-indice', 'Touche pour révéler');
    const fond = el('canvas', 'pl-fond'); fond.setAttribute('aria-hidden', 'true');
    const t1 = el('p', 'pl-t1', o.titre || 'NIVEAU'), t2 = el('h2', 'pl-t2', o.grand || '');
    const sous = el('p', 'pl-sous', o.sous || ''), txt = el('p', 'pl-txt');
    (o.texte || []).forEach((l, k) => { if (k) txt.append(el('br')); txt.append(document.createTextNode(l)); });
    const bloc = el('div', 'pl-bloc'); bloc.append(fond, t1, t2, sous, txt);
    const btn = el('button', 'pl-btn', o.bouton || 'Continuer'); btn.type = 'button';
    scr.append(fantome, ray, halo, carte, indice, bloc, btn, x);
    document.body.appendChild(scr);
    requestAnimationFrame(() => {
      pixels(fond);
      // Un long mot (« Intermédiaire ») rapetisse jusqu'à tenir sur une ligne
      for (let f = 54; t2.scrollWidth > t2.clientWidth + 1 && f > 30; f -= 2) { t2.style.fontSize = (f - 2) + 'px'; t2.style.lineHeight = '54px'; }
    });

    let minuteurs = [], fini = false;
    const plus = (f, ms) => minuteurs.push(setTimeout(f, ms));
    const etat = (e) => { scr.classList.remove('petit', 'vole', 'grand'); scr.classList.add(e); };
    // Petite carte au centre, ancienne valeur
    function petit(texte) {
      minuteurs.forEach(clearTimeout); minuteurs = [];
      carte.getAnimations && carte.getAnimations().forEach(a => a.cancel());
      num.textContent = o.avant != null ? String(o.avant) : '–'; indice.textContent = texte;
      scr.classList.remove('montre', 'pret'); ray.innerHTML = ''; etat('petit');
    }
    // La carte monte en tournant, change de valeur, lâche ses rayons ; puis le texte, puis le bouton
    function reveler() {
      if (reduit()) { num.textContent = String(o.apres); etat('grand'); scr.classList.add('montre', 'pret'); return; }
      etat('vole');
      const dy = getComputedStyle(scr).getPropertyValue('--pl-dy').trim() || '201px';
      const a = carte.animate([
        { transform: 'translateY(' + dy + ') scale(.709) rotateY(0deg) rotate(0deg)' },
        { offset: .42, transform: 'translateY(calc(' + dy + ' * .35)) scale(.9) rotateY(90deg) rotate(-6deg)' },
        { offset: .72, transform: 'translateY(-10px) scale(1.06) rotateY(0deg) rotate(10deg)' },
        { offset: .88, transform: 'translateY(2px) scale(.99) rotateY(0deg) rotate(-2deg)' },
        { transform: 'none' }
      ], { duration: 980, easing: 'cubic-bezier(.3,.7,.3,1)' });
      plus(() => { num.textContent = String(o.apres); }, 410);
      plus(() => { ray.innerHTML = rayons(); etat('grand'); try { if (navigator.vibrate) navigator.vibrate([12, 30, 18]); } catch (e) { /* sans vibreur */ } }, 640);
      plus(() => scr.classList.add('montre'), 1050);
      plus(() => scr.classList.add('pret'), 2300);
      return a;
    }
    const fermer = () => { if (fini) return; fini = true; minuteurs.forEach(clearTimeout); scr.classList.add('sort'); setTimeout(() => scr.remove(), 380); };
    carte.addEventListener('click', () => {
      if (scr.classList.contains('petit')) reveler();
      else if (scr.classList.contains('grand')) { petit('Touche pour rejouer'); }
    });
    btn.addEventListener('click', () => { fermer(); if (o.onFin) o.onFin(); });
    x.addEventListener('click', () => { fermer(); if (o.onFin) o.onFin(); });
    const esc = e => { if (!scr.isConnected) { document.removeEventListener('keydown', esc); return; } if (e.key === 'Escape') { fermer(); if (o.onFin) o.onFin(); } };
    document.addEventListener('keydown', esc);
    petit('Touche pour révéler');
    if (reduit()) reveler(); else plus(reveler, 900);
    return { fermer };
  }
  window.CapPalier = { ouvrir };
})();
