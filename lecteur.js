/* Cap — caméra en direct et lecture des codes-barres alimentaires (EAN-13, EAN-8, UPC-A, UPC-E).
 * Lecture native (BarcodeDetector : Chrome Android) si le navigateur la propose, sinon ZXing
 * (vendor/zxing-0.23.0.min.js, Apache-2.0), hébergé avec l'appli et chargé seulement quand on scanne. */
(function () {
  'use strict';
  const NATIFS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  let zxing = null;

  function chargerZXing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    if (!zxing) zxing = new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = 'vendor/zxing-0.23.0.min.js';
      s.onload = () => (window.ZXing ? ok(window.ZXing) : ko(new Error('zxing')));
      s.onerror = () => { zxing = null; ko(new Error('zxing')); };
      document.head.appendChild(s);
    });
    return zxing;
  }
  async function natifDispo() {
    if (!('BarcodeDetector' in window)) return false;
    try { const f = await window.BarcodeDetector.getSupportedFormats(); return NATIFS.some(x => f.indexOf(x) >= 0); } catch (e) { return false; }
  }
  const tailles = src => [src.videoWidth || src.naturalWidth || src.width || 0, src.videoHeight || src.naturalHeight || src.height || 0];

  // Renvoie une fonction lire(source, { bande }) → code ou null. source : <video>, <img>, ImageBitmap ou <canvas>.
  async function creerLecteur() {
    if (await natifDispo()) {
      const det = new window.BarcodeDetector({ formats: NATIFS });
      return async src => { const r = await det.detect(src); return r.length ? String(r[0].rawValue) : null; };
    }
    const Z = await chargerZXing();
    const hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    const reader = new Z.MultiFormatReader(); reader.setHints(hints);
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    let tour = 0;
    return async (src, o) => {
      const [w, hh] = tailles(src); if (!w || !hh) return null;
      // En direct : une image sur deux, la bande centrale (là où vise le cadre), sinon l'image entière
      const bande = (o && o.bande === false) ? false : (tour++ % 2 === 0);
      const sy = bande ? hh * 0.3 : 0, sh = bande ? hh * 0.4 : hh;
      const k = Math.min(1, 960 / w), cw = Math.round(w * k), ch = Math.max(1, Math.round(sh * k));
      c.width = cw; c.height = ch; g.drawImage(src, 0, sy, w, sh, 0, 0, cw, ch);
      const px = g.getImageData(0, 0, cw, ch).data, lum = new Uint8ClampedArray(cw * ch);
      for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
      try { return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, cw, ch))), hints).getText(); }
      catch (e) { return null; }
      finally { reader.reset(); }
    };
  }

  async function ouvrirCamera(video) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { const e = new Error('cam'); e.code = 'cam_absente'; throw e; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
    catch (e) { const x = new Error('cam'); x.code = e && e.name === 'NotAllowedError' ? 'cam_refusee' : 'cam_absente'; throw x; }
    video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.muted = true;
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* lecture relancée au premier toucher */ }
    return stream;
  }
  function fermerCamera(stream) { if (stream) stream.getTracks().forEach(t => t.stop()); }

  // Analyse la vidéo ~8 fois par seconde jusqu'à trouver un code ; renvoie la fonction d'arrêt.
  function boucle(video, lire, onCode) {
    let stop = false, occupe = false, dernier = 0;
    const tick = async t => {
      if (stop) return;
      if (!occupe && t - dernier > 120 && video.readyState >= 2) {
        occupe = true; dernier = t;
        try { const code = await lire(video); if (code && !stop && /^\d{8,14}$/.test(code)) { stop = true; onCode(code); return; } } catch (e) { /* image suivante */ }
        occupe = false;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return () => { stop = true; };
  }
  // Photo pleine résolution de l'image affichée
  function capturer(video) {
    const [w, hh] = tailles(video), c = document.createElement('canvas');
    c.width = w; c.height = hh; c.getContext('2d').drawImage(video, 0, 0, w, hh);
    return new Promise(ok => c.toBlob(b => ok(b), 'image/jpeg', 0.9));
  }
  const MESSAGES = { cam_refusee: 'Accès à la caméra refusé. Autorise-le dans les réglages du navigateur, ou utilise la galerie.', cam_absente: 'Caméra indisponible sur cet appareil. Utilise la galerie ou tape les chiffres.' };

  window.CapLecteur = { creerLecteur, ouvrirCamera, fermerCamera, boucle, capturer, chargerZXing, message: e => MESSAGES[e && e.code] || MESSAGES.cam_absente };
})();
