/* Cap — photo guidée du visage puis comparaison avant / maintenant.
 * Prise façon Face ID : caméra frontale dans un ovale, anneau de traits qui se remplit quand la tête tourne, puis photo de face
 * (recadrage portrait 3:4). Sans caméra : l'appareil photo du téléphone via un fichier.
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

  // ---------------------------------------------------------------- Prise guidée, façon Face ID
  // Un anneau de traits autour de l'ovale se remplit dans la direction où la tête tourne.
  // Mouvement mesuré pour de vrai : centre des pixels « peau » dans l'ovale (image réduite), comparé à la position de départ.
  // Si la caméra ne voit pas assez de peau (lumière, fond), l'anneau avance doucement tout seul pour ne pas bloquer.
  function prendre(apres) {
    const { h, icon, toast } = U();
    const scr = ecran('vz-prise', 'Photo du visage');
    let flux = null, fini = false, raf = 0;
    const video = h('video', { class: 'vz-video', autoplay: true, playsinline: true, muted: true });
    video.muted = true; video.setAttribute('playsinline', '');
    const anneau = h('canvas', { class: 'vz-anneau', 'aria-hidden': 'true' });
    const ovale = h('div', { class: 'vz-ovale' }, video, h('div', { class: 'vz-vide' }, icon('person')));
    const titre = h('h2', { class: 'vz-t' }, 'Tourne ta tête');
    const sous = h('p', { class: 'vz-s', 'aria-live': 'polite' }, 'Tourne lentement la tête tout autour');
    const fichier = h('input', { type: 'file', accept: 'image/*', capture: 'user', class: 'sr' });
    const importer = h('button', { class: 'ui-btn gris vz-import press', type: 'button', onclick: () => fichier.click() }, icon('image'), 'Importer une photo');
    const fermer = () => { fini = true; cancelAnimationFrame(raf); if (flux) flux.getTracks().forEach(t => t.stop()); fermerEcran(scr); };
    const recommencer = () => { etat.fait.fill(0); etat.base = null; etat.fin = 0; titre.textContent = 'Tourne ta tête'; sous.textContent = 'Tourne lentement la tête tout autour'; };
    scr.append(h('header', { class: 'vz-barre' }, h('button', { class: 'ui-rond press', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icon('close')), h('span'), h('button', { class: 'ui-rond press', type: 'button', 'aria-label': 'Recommencer', onclick: recommencer, html: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' })),
      h('div', { class: 'vz-centre' }, titre, sous, h('div', { class: 'vz-cadre' }, anneau, ovale)),
      h('div', { class: 'vz-bas' }, importer, fichier), h('p', { class: 'vz-note' }, 'Tourne la tête en cercle pour capturer tous les angles. Photo privée, sur cet appareil.'));

    async function garder(blob) {
      try {
        await P().enregistrer(blob, 'visage');
        if (window.CapSon) window.CapSon.jouer('valider');
        fermer(); toast('Photo du visage enregistrée');
        setTimeout(() => (apres || comparer)(), 380);
      } catch (e) { toast('La photo n’a pas pu être enregistrée.'); }
    }
    fichier.addEventListener('change', () => { const f = fichier.files && fichier.files[0]; if (!f) return; const pb = P().verifierFichier(f); if (pb) { toast(pb); return; } garder(f); });

    const N = 96, etat = { fait: new Float32Array(N), base: null, fin: 0, dernierMvt: performance.now(), cap: false };
    const petit = document.createElement('canvas'); petit.width = 48; petit.height = 64; const pc = petit.getContext('2d', { willReadFrequently: true });
    function mesurer() { // centre de la peau dans l'ovale, en coordonnées « miroir » (comme l'écran)
      const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return null;
      const H = Math.min(vh, vw * 4 / 3), W = H * 3 / 4;
      pc.drawImage(video, (vw - W) / 2, (vh - H) / 2, W, H, 0, 0, 48, 64);
      const d = pc.getImageData(0, 0, 48, 64).data; let sx = 0, sy = 0, n = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 48; x++) {
        const i = (y * 48 + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2], cb = 128 - 0.169 * r - 0.331 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.419 * g - 0.081 * b;
        if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173) { sx += x; sy += y; n++; }
      }
      return n > 120 ? { x: 1 - sx / n / 48, y: sy / n / 64 } : null;
    }
    function dessinerAnneau(now) {
      const r = anneau.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * dpr), Hh = Math.round(r.height * dpr);
      if (anneau.width !== W) { anneau.width = W; anneau.height = Hh; }
      const c = anneau.getContext('2d'); c.clearRect(0, 0, W, Hh);
      const cx = W / 2, cy = Hh / 2, rx = W * 0.405, ry = Hh * 0.43;
      for (let i = 0; i < N; i++) {
        const a = i / N * Math.PI * 2 - Math.PI / 2, f = etat.fait[i], co = Math.cos(a), si = Math.sin(a);
        const nx = co / rx, ny = si / ry, nl = Math.hypot(nx, ny), ux = nx / nl, uy = ny / nl; // normale à l'ellipse
        const x0 = cx + co * rx, y0 = cy + si * ry, L = (7 + 9 * f) * dpr;
        c.strokeStyle = f > 0.05 ? 'hsl(' + (205 + 15 * Math.sin(a * 2 + now / 900)) + ',100%,' + (52 + 10 * f) + '%)' : 'rgba(235,235,245,.28)';
        c.lineWidth = 2.6 * dpr; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x0 + ux * 3 * dpr, y0 + uy * 3 * dpr); c.lineTo(x0 + ux * (3 * dpr + L), y0 + uy * (3 * dpr + L)); c.stroke();
      }
    }
    function capturer() {
      if (etat.cap) return; etat.cap = true;
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw) { toast('Caméra indisponible'); return; }
      const H = Math.min(vh, vw * 4 / 3), W = H * 3 / 4, c = document.createElement('canvas');
      c.width = Math.round(W); c.height = Math.round(H);
      c.getContext('2d').drawImage(video, (vw - W) / 2, (vh - H) / 2, W, H, 0, 0, c.width, c.height);
      scr.classList.add('vz-flash');
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
      c.toBlob(b => { if (b) garder(new File([b], 'visage.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.9);
    }
    function boucle(now) {
      raf = 0; if (fini) return;
      if (flux && video.videoWidth && !etat.cap) {
        const m = mesurer();
        if (m && !etat.base) etat.base = m;
        let dir = null;
        if (m && etat.base) { const dx = m.x - etat.base.x, dy = m.y - etat.base.y, mag = Math.hypot(dx, dy); if (mag > 0.035) dir = Math.atan2(dy, dx); }
        if (dir !== null) {
          etat.dernierMvt = now;
          const k = ((dir + Math.PI / 2) / (Math.PI * 2) * N + N) % N;
          for (let i = 0; i < N; i++) { const dd = Math.min(Math.abs(i - k), N - Math.abs(i - k)); if (dd < 7) etat.fait[i] = Math.min(1, etat.fait[i] + 0.12 * (1 - dd / 7)); }
        } else if (now - etat.dernierMvt > 3500) { // pas de mouvement mesurable : on avance doucement
          const i = etat.fait.findIndex(v => v < 1); if (i >= 0) etat.fait[i] = Math.min(1, etat.fait[i] + 0.25);
        }
        const tot = etat.fait.reduce((a, v) => a + v, 0) / N;
        if (tot > 0.93 && !etat.fin) { etat.fin = now; etat.fait.fill(1); titre.textContent = 'Parfait'; sous.textContent = 'Regarde l’objectif, ne bouge plus'; try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {} }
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
        .then(s => { if (fini) { s.getTracks().forEach(t => t.stop()); return; } flux = s; video.srcObject = s; scr.classList.add('vz-live'); etat.dernierMvt = performance.now(); })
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
