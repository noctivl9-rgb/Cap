/* Cap — photo guidée du visage puis comparaison avant / maintenant.
 * Prise : caméra frontale dans un ovale (si le navigateur l'autorise, sinon l'appareil photo du téléphone via un fichier),
 * compte à rebours de 3 s pendant que les traits autour de l'ovale s'allument, recadrage portrait 3:4.
 * Comparaison : carte plein écran avec poignée à glisser entre une ancienne photo et la plus récente, et frise des dates.
 * Photos privées, rangées avec les photos de progression (catégorie « visage »), jamais analysées ni envoyées. */
(function () {
  'use strict';
  const U = () => window.CapUI, P = () => window.CapPhotos;
  const N_TRAITS = 64;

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

  // ---------------------------------------------------------------- Prise guidée
  function prendre(apres) {
    const { h, icon, toast } = U();
    const scr = ecran('vz-prise', 'Photo du visage');
    let flux = null, fini = false;
    const video = h('video', { class: 'vz-video', autoplay: true, playsinline: true, muted: true });
    video.muted = true; video.setAttribute('playsinline', '');
    const traits = h('div', { class: 'vz-traits', 'aria-hidden': 'true' });
    for (let i = 0; i < N_TRAITS; i++) traits.appendChild(h('i', { style: '--a:' + (i * 360 / N_TRAITS) + 'deg' }));
    const ovale = h('div', { class: 'vz-ovale' }, video, h('div', { class: 'vz-vide' }, icon('person')));
    const titre = h('h2', { class: 'vz-t' }, 'Place ton visage');
    const sous = h('p', { class: 'vz-s' }, 'Dans l’ovale, de face, même lumière que la dernière fois');
    const compte = h('b', { class: 'vz-compte', 'aria-live': 'assertive' });
    const fichier = h('input', { type: 'file', accept: 'image/*', capture: 'user', class: 'sr' });
    const importer = h('button', { class: 'vz-import press', type: 'button', onclick: () => fichier.click() }, icon('image'), 'Importer une photo');
    const declencheur = h('button', { class: 'vz-declic press', type: 'button', 'aria-label': 'Prendre la photo dans 3 secondes' });
    const fermer = () => { fini = true; if (flux) flux.getTracks().forEach(t => t.stop()); fermerEcran(scr); };
    scr.append(h('header', { class: 'vz-barre' }, h('button', { class: 'vz-rond press', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icon('close')), h('span'), h('span', { style: 'width:40px' })),
      h('div', { class: 'vz-centre' }, titre, sous, h('div', { class: 'vz-cadre' }, traits, ovale, compte)),
      h('div', { class: 'vz-bas' }, declencheur, importer, fichier), h('p', { class: 'vz-note' }, 'Privée · sur cet appareil · jamais analysée'));

    async function garder(blob) {
      try {
        await P().enregistrer(blob, 'visage');
        if (window.CapSon) window.CapSon.jouer('valider');
        fermer(); toast('Photo du visage enregistrée');
        setTimeout(() => (apres || comparer)(), 380);
      } catch (e) { toast('La photo n’a pas pu être enregistrée.'); }
    }
    fichier.addEventListener('change', () => { const f = fichier.files && fichier.files[0]; if (!f) return; const pb = P().verifierFichier(f); if (pb) { toast(pb); return; } garder(f); });

    // Caméra frontale si possible (contexte sécurisé : https ou localhost) ; sinon seul l'import reste
    const cam = navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext;
    if (cam) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
        .then(s => { if (fini) { s.getTracks().forEach(t => t.stop()); return; } flux = s; video.srcObject = s; scr.classList.add('vz-live'); })
        .catch(() => { sous.textContent = 'Caméra non autorisée : importe une photo ou prends-la avec l’appareil photo.'; declencheur.onclick = () => fichier.click(); });
    } else declencheur.onclick = () => fichier.click();

    declencheur.addEventListener('click', () => {
      if (!flux || scr.classList.contains('vz-encours')) return;
      scr.classList.add('vz-encours');
      const tr = [...traits.children], t0 = performance.now(), D = 3000;
      titre.textContent = 'Ne bouge plus'; sous.textContent = 'Regarde l’objectif';
      const pas = now => {
        if (fini) return;
        const k = Math.min(1, (now - t0) / D);
        tr.forEach((x, i) => x.classList.toggle('on', i / N_TRAITS <= k));
        compte.textContent = k < 1 ? String(3 - Math.floor(k * 3)) : '';
        if (k < 1) { requestAnimationFrame(pas); return; }
        // capture : recadrage portrait 3:4 centré sur l'ovale, image non retournée (comme une vraie photo)
        const vw = video.videoWidth, vh = video.videoHeight;
        if (!vw) { toast('Caméra indisponible'); return; }
        const H = Math.min(vh, vw * 4 / 3), W = H * 3 / 4, c = document.createElement('canvas');
        c.width = Math.round(W); c.height = Math.round(H);
        c.getContext('2d').drawImage(video, (vw - W) / 2, (vh - H) / 2, W, H, 0, 0, c.width, c.height);
        scr.classList.add('vz-flash');
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
        c.toBlob(b => { if (b) garder(new File([b], 'visage.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.9);
      };
      requestAnimationFrame(pas);
    });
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
