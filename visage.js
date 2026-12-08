/* Cap — photo guidée du visage puis comparaison avant / maintenant.
 * Prise : caméra frontale dans un ovale, anneau de traits qui garde les angles vus (le scan ne repart jamais de zéro si le
 * visage sort du cadre), lumière d'écran, puis photo de face (recadrage portrait 3:4). Sans caméra : l'appareil photo via un fichier.
 * Comparaison : carte plein écran avec poignée à glisser entre une ancienne photo et la plus récente, et frise des dates.
 * Photos privées, rangées avec les photos de progression (catégorie « visage »), jamais analysées ni envoyées. */
(function () {
  'use strict';
  const U = () => window.CapUI, P = () => window.CapPhotos;

  function ecran(cls, label) {
    const { h } = U();
    const scr = h('div', { class: 'vz ' + (cls || ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
    document.body.appendChild(scr);
    return scr;
  }
  const fermerEcran = scr => { scr.classList.add('sort'); setTimeout(() => scr.remove(), 360); };

  // ---------------------------------------------------------------- Entrée : comparaison s'il y a déjà des photos, sinon prise
  function ouvrir() {
    if (!P()) return;
    if (!P().consenti()) { P().consentement(ouvrir); return; }
    const l = P().liste().filter(p => p.categorie === 'visage');
    if (l.length >= 1) comparer(); else prendre();
  }

  // ---------------------------------------------------------------- Prise guidée (inspirée de la vidéo de référence, à la manière de Cap)
  // Étapes : « Cadre ton visage » → « C'est bon » (position de départ mesurée) → « Tourne ta tête » → « Parfait » → photo.
  // L'anneau de traits garde en vert les angles déjà vus ; la direction actuelle brille en blanc.
  // Si le visage sort de l'ovale, rien n'est perdu : l'anneau reste tel quel et le scan reprend là où il en était.
  // Mouvement mesuré pour de vrai : centre des pixels « peau » dans l'ovale (image réduite), comparé à la position de départ.
  // Si la caméra ne trouve jamais de peau (lumière, fond), l'anneau avance doucement tout seul pour ne pas bloquer.
  const SVG = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  const IC = {
    lampe: SVG('<circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
    rejouer: SVG('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'),
    x: SVG('<path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
    photo: SVG('<rect x="3" y="5" width="18" height="14" rx="3.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="10" r="1.7" fill="currentColor"/><path d="M4.5 17.5l5-4.6 3.4 3 2.6-2.2 4 3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'),
    cadenas: SVG('<rect x="5" y="10.5" width="14" height="10" rx="2.6" fill="currentColor"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="currentColor" stroke-width="2.2"/>')
  };
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function prendre(apres) {
    const { h, toast } = U();
    const scr = ecran('vz2', 'Photo du visage');
    let flux = null, fini = false, raf = 0;
    const video = h('video', { class: 'vz2-video', autoplay: true, playsinline: true, muted: true });
    video.muted = true; video.setAttribute('playsinline', '');
    const anneau = h('canvas', { class: 'vz2-anneau', 'aria-hidden': 'true' });
    const ovale = h('div', { class: 'vz2-ovale' }, video);
    const titre = h('h2', { class: 'vz2-t' }, 'Cadre ton visage');
    const sous = h('p', { class: 'vz2-s', 'aria-live': 'polite' }, 'Place ton visage dans l’ovale.');
    const pctN = h('b', null, '0 %'), pct = h('p', { class: 'vz2-pct' }, 'Angles capturés', pctN);
    const fichier = h('input', { type: 'file', accept: 'image/*', capture: 'user', class: 'sr' });
    const importer = h('button', { class: 'vz2-import press', type: 'button', onclick: () => fichier.click() }, h('span', { html: IC.photo }), 'Importer une photo');
    const lampe = h('button', { class: 'vz2-rond press', type: 'button', 'aria-label': 'Lumière d’écran', 'aria-pressed': 'false', html: IC.lampe,
      onclick: () => { const on = scr.classList.toggle('lampe'); lampe.setAttribute('aria-pressed', String(on)); } });
    const fermer = () => { fini = true; cancelAnimationFrame(raf); if (flux) flux.getTracks().forEach(t => t.stop()); fermerEcran(scr); };
    scr.append(h('header', { class: 'vz2-barre' }, lampe, h('span', { class: 'esp' }),
        h('button', { class: 'vz2-rond press', type: 'button', 'aria-label': 'Recommencer', html: IC.rejouer, onclick: () => recommencer() }),
        h('button', { class: 'vz2-rond press', type: 'button', 'aria-label': 'Fermer', html: IC.x, onclick: fermer })),
      titre, sous, h('div', { class: 'vz2-cadre' }, anneau, ovale), pct, importer, fichier,
      h('p', { class: 'vz2-note' }, h('span', { html: IC.cadenas }), 'Photo privée, gardée sur cet appareil.'));

    // Titre et sous-titre changent dans un petit fondu flou
    let enCours = null;
    function dire(t, s) {
      if (titre.textContent === t && sous.textContent === s) return;
      clearTimeout(enCours);
      if (reduit()) { titre.textContent = t; sous.textContent = s; return; }
      titre.classList.add('flou'); sous.classList.add('flou');
      enCours = setTimeout(() => { titre.textContent = t; sous.textContent = s; titre.classList.remove('flou'); sous.classList.remove('flou'); }, 160);
    }

    async function garder(blob) {
      try {
        await P().enregistrer(blob, 'visage');
        if (window.CapSon) window.CapSon.jouer('valider');
        fermer(); toast('Photo du visage enregistrée');
        setTimeout(() => (apres || comparer)(), 380);
      } catch (e) { toast('La photo n’a pas pu être enregistrée.'); }
    }
    fichier.addEventListener('change', () => { const f = fichier.files && fichier.files[0]; if (!f) return; const pb = P().verifierFichier(f); if (pb) { toast(pb); return; } garder(f); });

    const N = 72;
    const etat = { fait: new Float32Array(N), eclat: new Float32Array(N), phase: 'cadre', t: performance.now(), base: null, somme: null,
      vuA: 0, perduA: 0, aveugle: false, dernierMvt: performance.now(), fin: 0, cap: false, alpha: 0, pct: -1 };
    function recommencer() {
      etat.fait.fill(0); etat.eclat.fill(0); etat.base = null; etat.somme = null; etat.fin = 0; etat.aveugle = false;
      etat.phase = 'cadre'; etat.t = performance.now(); scr.classList.remove('perdu', 'fini');
      dire('Cadre ton visage', 'Place ton visage dans l’ovale.');
    }
    const petit = document.createElement('canvas'); petit.width = 48; petit.height = 64; const pc = petit.getContext('2d', { willReadFrequently: true });
    function mesurer() { // centre de la peau dans l'ovale, en coordonnées « miroir » (comme l'écran)
      const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return null;
      const H = Math.min(vh, vw * 4 / 3), W = H * 3 / 4;
      pc.drawImage(video, (vw - W) / 2, (vh - H) / 2, W, H, 0, 0, 48, 64);
      const d = pc.getImageData(0, 0, 48, 64).data; let sx = 0, sy = 0, n = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 48; x++) {
        const i = (y * 48 + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2], cb = 128 - 0.169 * r - 0.331 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.419 * g - 0.081 * b;
        if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && r > 45) { sx += x; sy += y; n++; }
      }
      return n > 120 ? { x: 1 - sx / n / 48, y: sy / n / 64 } : null;
    }
    // Anneau : 72 traits autour d'un ovale en forme d'œuf (haut 44 %, bas 56 % de la hauteur, comme la découpe CSS)
    function dessinerAnneau(now) {
      const r = anneau.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * dpr), Hh = Math.round(r.height * dpr);
      if (!W) return;
      if (anneau.width !== W || anneau.height !== Hh) { anneau.width = W; anneau.height = Hh; }
      const c = anneau.getContext('2d'); c.clearRect(0, 0, W, Hh);
      const vise = etat.phase === 'cadre' ? 0 : etat.phase === 'perdu' ? 0.4 : 1;
      etat.alpha += (vise - etat.alpha) * (reduit() ? 1 : 0.12);
      if (etat.alpha < 0.01) return;
      const m = 24 * dpr, oh = Hh - 2 * m, rx = (W - 2 * m) / 2, ryT = oh * 0.44, ryB = oh * 0.56, cx = W / 2, cy = m + ryT;
      const clair = scr.classList.contains('lampe');
      c.globalAlpha = etat.alpha; c.lineCap = 'round'; c.lineWidth = 2.4 * dpr;
      for (let i = 0; i < N; i++) {
        const a = i / N * Math.PI * 2 - Math.PI / 2, co = Math.cos(a), si = Math.sin(a), ry = si < 0 ? ryT : ryB;
        const nx = co / rx, ny = si / ry, nl = Math.hypot(nx, ny), ux = nx / nl, uy = ny / nl; // normale à l'ellipse
        const f = etat.fait[i], e = etat.eclat[i], x0 = cx + co * rx, y0 = cy + si * ry;
        const d0 = 7 * dpr, L = (5 + 4 * f + 6 * e) * dpr;
        if (e > 0.15) c.strokeStyle = clair ? 'rgba(20,20,24,' + (0.5 + e / 2) + ')' : 'rgba(255,255,255,' + (0.55 + e * 0.45) + ')';
        else if (f > 0.05) { const t = (Math.sin(a + now / 1400) + 1) / 2; c.strokeStyle = 'hsl(' + (150 - 70 * t) + ',' + (clair ? '70%,38%' : '85%,' + (52 + 8 * f) + '%') + ')'; }
        else c.strokeStyle = clair ? 'rgba(0,0,0,.16)' : 'rgba(235,235,245,.22)';
        c.beginPath(); c.moveTo(x0 + ux * d0, y0 + uy * d0); c.lineTo(x0 + ux * (d0 + L), y0 + uy * (d0 + L)); c.stroke();
      }
      c.globalAlpha = 1;
    }
    function capturer() {
      if (etat.cap) return; etat.cap = true;
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw) { toast('Caméra indisponible'); return; }
      const H = Math.min(vh, vw * 4 / 3), W = H * 3 / 4, c = document.createElement('canvas');
      c.width = Math.round(W); c.height = Math.round(H);
      c.getContext('2d').drawImage(video, (vw - W) / 2, (vh - H) / 2, W, H, 0, 0, c.width, c.height);
      scr.classList.add('vz-flash');
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* sans vibreur */ }
      c.toBlob(b => { if (b) garder(new File([b], 'visage.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.9);
    }
    const tourner = (s) => { etat.phase = 'tourne'; etat.dernierMvt = performance.now(); scr.classList.remove('perdu'); dire('Tourne ta tête', s || 'Tourne lentement la tête tout autour'); };
    function avancer(m, now) {
      let dir = null;
      if (m && etat.base) { const dx = m.x - etat.base.x, dy = m.y - etat.base.y; if (Math.hypot(dx, dy) > 0.035) dir = Math.atan2(dy, dx); }
      if (dir !== null) {
        etat.dernierMvt = now;
        const k = ((dir + Math.PI / 2) / (Math.PI * 2) * N + N) % N;
        for (let i = 0; i < N; i++) {
          const dd = Math.min(Math.abs(i - k), N - Math.abs(i - k));
          if (dd < 6) { etat.fait[i] = Math.min(1, etat.fait[i] + 0.11 * (1 - dd / 6)); etat.eclat[i] = Math.max(etat.eclat[i], 1 - dd / 6); }
        }
      } else if (now - etat.dernierMvt > 3500) { // pas de mouvement mesurable : on avance doucement
        const i = etat.fait.findIndex(v => v < 1); if (i >= 0) { etat.fait[i] = Math.min(1, etat.fait[i] + 0.25); etat.eclat[i] = 1; }
      }
    }
    function boucle(now) {
      raf = 0; if (fini) return;
      for (let i = 0; i < N; i++) etat.eclat[i] *= 0.9;
      if (flux && video.videoWidth && !etat.cap) {
        const m = mesurer();
        if (m) { if (!etat.vuA) etat.vuA = now; etat.perduA = 0; } else { if (!etat.perduA) etat.perduA = now; etat.vuA = 0; }
        if (etat.phase === 'cadre') {
          if (m && now - etat.vuA > 350) { etat.phase = 'pret'; etat.t = now; etat.somme = { x: 0, y: 0, n: 0 }; dire('C’est bon', 'Ne bouge plus, le scan démarre'); }
          else if (!m && now - etat.t > 7000) { etat.aveugle = true; tourner(); } // la caméra ne trouve pas de visage : on n'empêche pas la photo
        } else if (etat.phase === 'pret') {
          if (m) { etat.somme.x += m.x; etat.somme.y += m.y; etat.somme.n++; }
          if (!m && now - etat.perduA > 500) { etat.phase = 'cadre'; etat.t = now; dire('Cadre ton visage', 'Place ton visage dans l’ovale.'); }
          else if (now - etat.t > 900 && etat.somme.n) { if (!etat.base) etat.base = { x: etat.somme.x / etat.somme.n, y: etat.somme.y / etat.somme.n }; tourner(etat.fait.some(v => v > 0) ? 'On reprend là où tu en étais' : ''); }
        } else if (etat.phase === 'tourne') {
          if (!etat.aveugle && !m && now - etat.perduA > 600) {
            etat.phase = 'perdu'; etat.perteA = now; scr.classList.add('perdu');
            dire('Reviens dans l’ovale', 'Pas d’inquiétude : ta progression est gardée');
          } else avancer(m, now);
        } else if (etat.phase === 'perdu') {
          // Retour rapide : on reprend tout de suite. Longue absence : on remesure la position de départ, sans rien effacer.
          if (m && now - etat.vuA > 250) {
            if (now - etat.perteA > 2800) { etat.base = null; etat.phase = 'pret'; etat.t = now; etat.somme = { x: 0, y: 0, n: 0 }; scr.classList.remove('perdu'); dire('Te revoilà', 'Ne bouge plus une seconde'); }
            else tourner('On reprend là où tu en étais');
          }
        }
        const tot = etat.fait.reduce((a, v) => a + v, 0) / N, p = Math.min(100, Math.round(tot / 0.93 * 100));
        if (p !== etat.pct) { etat.pct = p; pctN.textContent = p + ' %'; }
        if (tot > 0.93 && !etat.fin) { etat.fin = now; etat.phase = 'fin'; etat.fait.fill(1); scr.classList.add('fini'); dire('Parfait', 'Regarde l’objectif, ne bouge plus'); try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* sans vibreur */ } }
        if (etat.fin && now - etat.fin > 1300) {
          const centre = !m || !etat.base || Math.hypot(m.x - etat.base.x, m.y - etat.base.y) < 0.03;
          if (centre || now - etat.fin > 3000) capturer();
        }
      }
      dessinerAnneau(now);
      raf = requestAnimationFrame(boucle);
    }
    // Caméra frontale si possible (contexte sécurisé : https ou localhost) ; sinon l'import, qui ouvre l'appareil photo du téléphone
    const cam = navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext;
    if (cam) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
        .then(s => { if (fini) { s.getTracks().forEach(t => t.stop()); return; } flux = s; video.srcObject = s; scr.classList.add('vz-live'); etat.t = etat.dernierMvt = performance.now(); })
        .catch(() => { sous.textContent = 'Caméra non autorisée : importe une photo ou prends-la avec l’appareil photo.'; });
    } else sous.textContent = 'Caméra indisponible ici : importe une photo ou prends-la avec l’appareil photo.';
    raf = requestAnimationFrame(boucle);
  }

  // ---------------------------------------------------------------- Comparaison avant / maintenant
  function comparer() {
    const { h, icon, fmtD } = U();
    const l = P().liste().filter(p => p.categorie === 'visage').sort((a, b) => a.date.localeCompare(b.date) || String(a.ts || '').localeCompare(String(b.ts || '')));
    const scr = ecran('vz-comp', 'Comparer mon visage');
    const fermer = () => fermerEcran(scr);
    let avant = l[0], apres = l[l.length - 1], pos = 0.5;
    const carte = h('div', { class: 'vz-carte' });
    const imgA = h('div', { class: 'vz-img' }), imgB = h('div', { class: 'vz-img vz-haut' });
    const poignee = h('div', { class: 'vz-poignee', role: 'slider', tabindex: '0', 'aria-label': 'Glisser pour comparer', 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span', { html: '<svg viewBox="0 0 24 24"><path d="M9 6l-6 6 6 6M15 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' }));
    const tagA = h('span', { class: 'vz-tag g' }), tagB = h('span', { class: 'vz-tag d' });
    carte.append(imgA, imgB, poignee, tagA, tagB);
    if (l.length < 2) { poignee.hidden = true; pos = 0; }
    const ecart = h('p', { class: 'vz-ecart' });
    const frise = h('div', { class: 'vz-frise', role: 'listbox', 'aria-label': 'Choisir la photo de départ' });

    function placer() {
      imgB.style.clipPath = 'inset(0 0 0 ' + (pos * 100).toFixed(2) + '%)';
      poignee.style.left = (pos * 100).toFixed(2) + '%'; poignee.setAttribute('aria-valuenow', String(Math.round(pos * 100)));
    }
    function dessiner() {
      imgA.textContent = ''; imgB.textContent = '';
      imgA.appendChild(P().img(avant, 'vz-photo')); imgB.appendChild(P().img(apres, 'vz-photo'));
      tagA.textContent = 'Avant · ' + fmtD(avant.date); tagB.textContent = 'Maintenant · ' + fmtD(apres.date);
      const j = Math.round((new Date(apres.date + 'T12:00') - new Date(avant.date + 'T12:00')) / 864e5);
      ecart.textContent = l.length < 2 ? 'Reprends une photo dans quelques semaines pour voir la différence.' : j > 0 ? j + ' jour' + (j > 1 ? 's' : '') + ' entre les deux photos' : 'Même jour';
      frise.textContent = '';
      l.slice(0, -1).forEach(p => frise.appendChild(h('button', { class: 'vz-vig press' + (p === avant ? ' on' : ''), type: 'button', role: 'option', 'aria-selected': String(p === avant), onclick: () => { avant = p; dessiner(); } }, P().img(p), h('span', null, fmtD(p.date)))));
      placer();
    }
    // glisser la poignée (ou n'importe où sur la carte)
    const glisser = e => { const r = carte.getBoundingClientRect(); pos = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); placer(); };
    carte.addEventListener('pointerdown', e => { carte.setPointerCapture && carte.setPointerCapture(e.pointerId); carte.classList.add('tire'); glisser(e); });
    carte.addEventListener('pointermove', e => { if (carte.classList.contains('tire')) glisser(e); });
    ['pointerup', 'pointercancel'].forEach(t => carte.addEventListener(t, () => carte.classList.remove('tire')));
    poignee.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); pos = Math.max(0, Math.min(1, pos + (e.key === 'ArrowLeft' ? -0.05 : 0.05))); placer(); } });

    scr.append(h('header', { class: 'vz-barre' }, h('button', { class: 'vz-rond press', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icon('back')), h('b', null, 'Ton visage'), h('button', { class: 'vz-rond press', type: 'button', 'aria-label': 'Nouvelle photo', onclick: () => { fermer(); setTimeout(() => prendre(), 360); } }, icon('camera'))),
      h('div', { class: 'vz-corps' }, carte, ecart, l.length > 2 ? h('p', { class: 'vz-k' }, 'Comparer avec') : null, l.length > 2 ? frise : null,
        h('button', { class: 'vz-nouvelle press', type: 'button', onclick: () => { fermer(); setTimeout(() => prendre(), 360); } }, icon('camera'), 'Prendre la photo d’aujourd’hui'),
        h('p', { class: 'vz-note' }, 'Même lumière, même distance, même expression : la comparaison reste honnête. Aucune analyse automatique.')));
    dessiner();
    // petite démonstration de la poignée à l'ouverture
    if (l.length >= 2 && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      const t0 = performance.now();
      const anim = now => { const k = (now - t0) / 1400; if (k >= 1 || carte.classList.contains('tire')) { if (k >= 1) { pos = 0.5; placer(); } return; } pos = 0.5 + Math.sin(k * Math.PI * 2) * 0.22 * (1 - k); placer(); requestAnimationFrame(anim); };
      setTimeout(() => requestAnimationFrame(anim), 450);
    }
  }

  window.CapVisage = { ouvrir, prendre, comparer };
})();
