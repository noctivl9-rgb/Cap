/* Cap — scanner du corps : une photo en pied (caméra ou galerie) → ton avatar 3D.
 * Ce qui est vraiment calculé, et d'où :
 *  - la teinte de peau : pixels de peau repérés dans la zone du visage de la photo (moyenne, valeurs aberrantes écartées) ;
 *  - la corpulence : ton IMC (taille, poids) et ton tour de taille s'il est noté ;
 *  - le muscle : ton dernier test de niveau (ou ton niveau déclaré).
 * Rien n'est deviné en secret : l'écran final montre ces sources, et deux réglages permettent d'ajuster.
 * La photo n'est pas gardée : seules la teinte et les deux réglages sont enregistrés (profil.avatar).
 * CapScan.ouvrir() */
(function () {
  'use strict';
  const U = () => window.CapUI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---- calculs
  function formeDepuisProfil(p) {
    let corpulence = 0, muscle = 0, sources = [];
    if (p.taille && p.poids) {
      const imc = p.poids / Math.pow(p.taille / 100, 2);
      corpulence = clamp((imc - 22.5) / 7.5, -1, 1); sources.push('IMC ' + imc.toFixed(1).replace('.', ','));
      if (p.tour) { const r = p.tour / p.taille; corpulence = clamp(corpulence * 0.5 + (r - 0.47) / 0.12 * 0.5, -1, 1); sources.push('tour de taille ' + p.tour + ' cm'); }
    }
    const niv = (p.testNiveau && p.testNiveau.global) || p.niveau;
    if (niv) { muscle = { debutant: -0.25, intermediaire: 0.3, avance: 0.75 }[niv] || 0; sources.push((p.testNiveau ? 'test de niveau' : 'niveau déclaré') + ' : ' + ({ debutant: 'débutant', intermediaire: 'intermédiaire', avance: 'avancé' })[niv]); }
    return { corpulence: Math.round(corpulence * 100) / 100, muscle, sources };
  }
  // Teinte de peau : zone du visage (haut-centre du cadre en pied), pixels « peau » en YCbCr
  function teinte(img, zone) {
    const c = document.createElement('canvas'), w = 120, h = Math.round(120 * img.height / img.width);
    c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const z = zone || [0.36, 0.04, 0.64, 0.22], d = x.getImageData(Math.round(z[0] * w), Math.round(z[1] * h), Math.round((z[2] - z[0]) * w), Math.round((z[3] - z[1]) * h)).data;
    const px = [];
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], y = 0.299 * r + 0.587 * g + 0.114 * b, cb = 128 - 0.169 * r - 0.331 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.419 * g - 0.081 * b;
      if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && y > 35 && y < 245) px.push([r, g, b, y]);
    }
    if (px.length < 25) return null;
    px.sort((a, b) => a[3] - b[3]); const m = px.slice(Math.floor(px.length * 0.15), Math.ceil(px.length * 0.85)); // on écarte ombres et reflets
    const moy = [0, 1, 2].map(k => m.reduce((s, q) => s + q[k], 0) / m.length);
    return moy.map(v => Math.round(Math.pow(v / 255, 2.0) * 1000) / 1000); // vers une couleur « linéaire » pour l'éclairage 3D
  }

  // ---- écran
  function ouvrir() {
    const ui = U(), h = ui.h, icon = ui.icon, p = ui.S.profil || {};
    const scr = h('div', { class: 'sc3', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Scanner du corps' });
    let flux = null, fini = false, hum = null;
    const fermer = () => { fini = true; if (flux) flux.getTracks().forEach(t => t.stop()); if (hum) hum.arreter(); document.removeEventListener('keydown', esc); scr.classList.add('sort'); setTimeout(() => scr.remove(), 360); };
    const esc = e => { if (e.key === 'Escape') fermer(); };
    const barre = h('header', { class: 'sc3-haut' }, h('button', { class: 'ui-rond press', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icon('close')), h('span'), h('span', { style: 'width:40px' }));
    const corps = h('div', { class: 'sc3-corps' }), bas = h('div', { class: 'sc3-bas' });
    scr.append(barre, corps, bas); document.body.appendChild(scr); document.addEventListener('keydown', esc);
    const fichier = h('input', { type: 'file', accept: 'image/*', class: 'sr' }); scr.appendChild(fichier);
    const vue = (kids, boutons) => { corps.textContent = ''; bas.textContent = ''; ui.add(corps, kids); ui.add(bas, boutons); };
    const av3d = (o) => { const N = window.CapNiveau; hum = N ? N.humain('squat', Object.assign({ auto: false }, o || {})) : null; return hum ? h('div', { class: 'sc3-avatar' }, hum.el) : null; };

    // 1. accueil
    function accueil() {
      vue([av3d(), h('h1', { class: 'sc3-t' }, 'Scanne ton corps'), h('p', { class: 'sc3-s' }, 'Une photo de toi en pied, de face. Cap en tire ta teinte de peau, puis construit ton avatar avec ta taille, ton poids et ton niveau.'),
        h('ul', { class: 'sc3-pts' }, h('li', null, icon('person'), 'Vêtements près du corps, bras un peu écartés'), h('li', null, icon('sun'), 'Bonne lumière, fond uni si possible'), h('li', null, icon('lock'), 'La photo n’est pas gardée'))],
        [h('button', { class: 'ui-btn press', type: 'button', onclick: camera }, 'Utiliser la caméra'), h('button', { class: 'ui-lien', type: 'button', onclick: () => fichier.click() }, 'Choisir une photo')]);
    }
    // 2. caméra arrière avec silhouette guide, déclenchement après 5 s (le temps de reculer)
    function camera() {
      const ok = navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext;
      if (!ok) { fichier.setAttribute('capture', 'environment'); fichier.click(); return; }
      const video = h('video', { class: 'sc3-video', autoplay: true, playsinline: true, muted: true }); video.muted = true;
      const guide = h('div', { class: 'sc3-guide', html: '<svg viewBox="0 0 100 220" aria-hidden="true"><path d="M50 8c8 0 13 6 13 14s-5 15-13 15-13-7-13-15 5-14 13-14zM33 44c5-3 11-4 17-4s12 1 17 4l12 8c4 3 6 8 7 13l5 40c1 4-2 7-6 7s-6-3-7-7l-4-32v35l1 30-2 64c0 5-4 8-8 8s-8-3-8-8l-3-58h-2l-3 58c0 5-4 8-8 8s-8-3-8-8l-2-64 1-30V73l-4 32c-1 4-3 7-7 7s-7-3-6-7l5-40c1-5 3-10 7-13z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3"/></svg>' });
      const compte = h('b', { class: 'sc3-compte', 'aria-live': 'assertive' });
      const info = h('p', { class: 'sc3-info' }, 'Pose le téléphone, recule : tout ton corps dans la silhouette');
      vue([h('div', { class: 'sc3-cam' }, video, guide, compte), info], [h('button', { class: 'ui-btn press', type: 'button', onclick: () => declencher() }, 'Prendre dans 5 secondes'), h('button', { class: 'ui-lien', type: 'button', onclick: () => fichier.click() }, 'Choisir une photo')]);
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false })
        .then(s => { if (fini) { s.getTracks().forEach(t => t.stop()); return; } flux = s; video.srcObject = s; })
        .catch(() => { info.textContent = 'Caméra non autorisée : choisis une photo à la place.'; });
      function declencher() {
        if (!flux) { fichier.click(); return; }
        let n = 5; compte.textContent = n; const iv = setInterval(() => {
          n--; if (fini) { clearInterval(iv); return; }
          if (n > 0) { compte.textContent = n; ui.vib && ui.vib(6); return; }
          clearInterval(iv); compte.textContent = '';
          const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
          flux.getTracks().forEach(t => t.stop()); flux = null;
          const im = new Image(); im.onload = () => analyser(im, c.toDataURL('image/jpeg', 0.85)); im.src = c.toDataURL('image/jpeg', 0.85);
        }, 1000);
      }
    }
    fichier.addEventListener('change', () => {
      const f = fichier.files && fichier.files[0]; if (!f) return;
      const url = URL.createObjectURL(f), im = new Image(); im.onload = () => analyser(im, url); im.onerror = () => ui.toast('Image illisible'); im.src = url;
    });
    // 3. analyse (étapes réelles), puis résultat
    function analyser(im, url) {
      if (flux) { flux.getTracks().forEach(t => t.stop()); flux = null; }
      const anim = window.CapAnalyse ? window.CapAnalyse.lancer({ image: url, titre: 'Scan du corps', etapes: [['Repérage du visage', 'visage'], ['Teinte de peau', 'peau'], ['Proportions (taille, poids)', 'regle'], ['Construction de ton avatar', 'corps']] }) : null;
      setTimeout(() => {
        const peau = teinte(im), forme = formeDepuisProfil(p);
        const fin = () => resultat(url, peau, forme);
        if (anim) anim.terminer().then(fin); else fin();
      }, 2600);
    }
    function resultat(url, peau, forme) {
      if (hum) hum.arreter();
      const reg = { corpulence: forme.corpulence, muscle: forme.muscle };
      let maPeau = !!peau;
      const zone = av3d({ peau: maPeau ? peau : null, forme: reg, auto: true, vitesse: 0.6 });
      const curseur = (cle, nom, g, d) => {
        const r = h('input', { type: 'range', min: -100, max: 100, value: Math.round(reg[cle] * 100), class: 'sc3-range', 'aria-label': nom });
        r.addEventListener('input', () => { reg[cle] = r.value / 100; if (hum && hum.forme) hum.forme(reg); });
        return h('label', { class: 'sc3-reg' }, h('span', null, h('b', null, nom), h('small', null, g + ' · ' + d)), r);
      };
      const choixPeau = peau ? h('div', { class: 'ui-seg', role: 'group', 'aria-label': 'Couleur de l’avatar' },
        ...[['Ma peau', true], ['Bleu', false]].map(([t, v]) => { const b = h('button', { type: 'button', class: v === maPeau ? 'on' : '', onclick: () => { maPeau = v; if (hum && hum.peau) hum.peau(v ? peau : null); [...b.parentNode.children].forEach(x => x.classList.toggle('on', x === b)); } }, t); return b; })) : null;
      vue([h('div', { class: 'sc3-duo' }, h('img', { class: 'sc3-photo', src: url, alt: 'Ta photo' }), zone),
        h('h1', { class: 'sc3-t' }, 'Ton avatar'),
        h('p', { class: 'sc3-s' }, (peau ? 'Teinte prise sur ton visage. ' : 'Visage non trouvé sur la photo : avatar en bleu. ') + (forme.sources.length ? 'Forme calculée avec : ' + forme.sources.join(', ') + '.' : 'Note ta taille et ton poids pour une forme plus juste.')),
        choixPeau, curseur('corpulence', 'Corpulence', 'mince', 'fort'), curseur('muscle', 'Muscle', 'fin', 'musclé')],
        [h('button', { class: 'ui-btn press', type: 'button', onclick: async () => {
          try { await ui.saveProfil({ avatar: { peau: maPeau ? peau : null, corpulence: reg.corpulence, muscle: reg.muscle, sexe: p.sexe === 'F' ? 'f' : 'h', date: new Date().toISOString() } }); ui.toast('Avatar enregistré'); } catch (e) { ui.toast('Échec, réessaie'); return; }
          fermer();
        } }, 'Garder cet avatar'), h('button', { class: 'ui-lien', type: 'button', onclick: accueil }, 'Refaire le scan')]);
    }
    accueil();
  }
  window.CapScan = { ouvrir, teinte, formeDepuisProfil };
})();
