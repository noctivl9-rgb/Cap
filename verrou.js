/* Cap — code privé à 6 chiffres pour ouvrir l'appli sur cet appareil.
 * Le code n'est jamais gardé en clair : seulement son empreinte SHA-256 salée, dans le stockage de cet appareil.
 * Il protège l'écran (quelqu'un qui prend ton téléphone ne voit pas tes données) ; il ne chiffre pas les données.
 * L'appli se reverrouille après 1 minute en arrière-plan. 5 erreurs : attente de 30 s. */
(function () {
  'use strict';
  const CLE = 'cap.verrou', N = 6, DELAI_FOND = 60e3;
  const lire = () => { try { return JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (e) { return null; } };
  const actif = () => { const v = lire(); return !!(v && v.sel && v.empreinte); };
  // SHA-256 : celui du navigateur (https), sinon une version courte en JS (page ouverte en http sur le réseau local)
  function sha256js(bytes) {
    const K = [], H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    let n = 2; for (let c = 0; c < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) K[c++] = (Math.pow(n, 1 / 3) % 1) * 4294967296 | 0; }
    const l = bytes.length, m = new Uint8Array(((l + 9 + 63) >> 6) << 6); m.set(bytes); m[l] = 0x80;
    const dv = new DataView(m.buffer); dv.setUint32(m.length - 4, l * 8);
    const r = (x, k) => (x >>> k) | (x << (32 - k)), W = new Array(64);
    for (let o = 0; o < m.length; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) | 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) { const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0; }
      [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }
  async function empreinte(sel, code) {
    const data = new TextEncoder().encode(sel + ':' + code);
    if (window.crypto && crypto.subtle) { const buf = await crypto.subtle.digest('SHA-256', data); return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join(''); }
    return sha256js(data);
  }
  const vib = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };

  // Écran relevé sur la vidéo de référence : photo ronde, 6 cases (chiffre qui arrive flou, case active cerclée de blanc),
  // pavé rond ; code faux : cases rouges qui tremblent, puis tout s'efface. Mode « ouvrir » (vérifie) ou « choisir » (deux saisies).
  function ecran(mode, fini, fermable) {
    const scr = mk('div', 'vr'); scr.setAttribute('role', 'dialog'); scr.setAttribute('aria-modal', 'true'); scr.setAttribute('aria-label', mode === 'ouvrir' ? 'Code privé' : 'Choisir un code');
    const avatar = mk('div', 'vr-avatar');
    const prenom = (((window.CapUI || {}).S || {}).profil || {}).prenom || '';
    if (prenom.trim()) avatar.textContent = prenom.trim().charAt(0).toUpperCase();
    else avatar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.6" r="4" fill="currentColor"/><path d="M4.5 20.2c.9-4 3.9-6.2 7.5-6.2s6.6 2.2 7.5 6.2z" fill="currentColor"/></svg>';
    try { const P = window.CapPhotos, l = P && P.liste ? P.liste().filter(p => p.categorie === 'visage') : []; if (l.length) { const im = P.img(l[0]); im.alt = ''; avatar.textContent = ''; avatar.appendChild(im); } } catch (e) { /* pas encore chargé */ }
    // Pas de titre en mode « ouvrir », comme sur la vidéo ; une ligne discrète sous les cases pour les consignes et erreurs
    const DEFAUT = mode === 'ouvrir' ? '' : 'Choisis un code à 6 chiffres';
    const titre = mk('p', 'vr-t', DEFAUT); titre.setAttribute('aria-live', 'polite');
    const dire = (t, rouge, muet) => { titre.textContent = t; titre.classList.toggle('rouge', !!rouge); titre.classList.toggle('muet', !!muet); };
    const cases = mk('div', 'vr-cases'); cases.setAttribute('aria-hidden', 'true'); const cs = [];
    for (let i = 0; i < N; i++) { const c = mk('span', 'vr-case'); cases.appendChild(c); cs.push(c); }
    const clavier = mk('div', 'vr-clavier');
    let saisie = '', premier = null, bloqueJusqua = 0, erreurs = 0, occupe = false;
    const majCases = () => cs.forEach((c, i) => {
      const v = i < saisie.length ? saisie[i] : '';
      if (c.textContent !== v) { c.textContent = v; c.classList.remove('neuf'); if (v) { void c.offsetWidth; c.classList.add('neuf'); } }
      c.classList.toggle('cur', i === saisie.length);
    });
    // Code refusé : rouge + tremblement, chiffres qui s'effacent dans un flou, puis cases vides
    const refuser = (t, muet) => {
      occupe = true; vib([30, 40, 30]); dire(t, true, muet);
      cs.forEach(c => c.classList.remove('cur'));
      cases.classList.remove('secoue', 'faux', 'efface'); void cases.offsetWidth; cases.classList.add('faux', 'secoue');
      setTimeout(() => cases.classList.add('efface'), 560);
      setTimeout(() => { cases.classList.remove('faux', 'secoue', 'efface'); saisie = ''; majCases(); occupe = false; }, 900);
    };
    const sortir = (ok) => { scr.classList.add('sort'); setTimeout(() => { scr.remove(); fini(ok); }, 320); };
    async function complet() {
      const v = saisie;
      if (mode === 'ouvrir') {
        const st = lire();
        if (st && await empreinte(st.sel, v) === st.empreinte) { vib(8); sortir(true); return; }
        erreurs++;
        if (erreurs >= 5) { bloqueJusqua = Date.now() + 30e3; erreurs = 0; refuser('Trop d’essais : attends 30 secondes'); setTimeout(() => dire(DEFAUT), 30e3); }
        else refuser('Code incorrect', true); // les cases rouges suffisent à l'écran ; le texte reste lu par VoiceOver
      } else if (premier === null) { premier = v; saisie = ''; setTimeout(() => { majCases(); dire('Confirme ton code'); }, 220); }
      else if (premier === v) {
        const sel = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(CLE, JSON.stringify({ sel, empreinte: await empreinte(sel, v), depuis: new Date().toISOString() }));
        vib(10); sortir(true);
      } else { premier = null; refuser('Les deux codes diffèrent. Recommence'); }
    }
    const appui = k => {
      if (occupe || Date.now() < bloqueJusqua) return;
      if (k === 'x') { saisie = saisie.slice(0, -1); majCases(); return; }
      if (saisie.length >= N) return;
      saisie += k; vib(3); majCases();
      if (titre.classList.contains('rouge') && Date.now() >= bloqueJusqua) dire(premier === null ? DEFAUT : 'Confirme ton code');
      if (saisie.length === N) { occupe = true; setTimeout(() => { occupe = false; complet(); }, 180); }
    };
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'x'].forEach(k => {
      if (!k) { clavier.appendChild(mk('span')); return; }
      const b = mk('button', 'vr-touche' + (k === 'x' ? ' eff' : '')); b.type = 'button';
      if (k === 'x') { b.setAttribute('aria-label', 'Effacer'); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 5.5h10.4a2 2 0 012 2v9a2 2 0 01-2 2H8.6a1.6 1.6 0 01-1.2-.55L2.8 12.6a.9.9 0 010-1.2l4.6-5.35a1.6 1.6 0 011.2-.55z" fill="currentColor"/><path d="M11.4 9.4l5.2 5.2M16.6 9.4l-5.2 5.2" stroke="#1c1c1e" stroke-width="1.9" stroke-linecap="round"/></svg>'; }
      else b.textContent = k;
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('app'); appui(k); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, () => setTimeout(() => b.classList.remove('app'), 90)));
      b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); appui(k); } });
      clavier.appendChild(b);
    });
    const annuler = () => { scr.remove(); fini(false); };
    const clavierPhysique = e => { if (!scr.isConnected) { document.removeEventListener('keydown', clavierPhysique); return; } if (/^\d$/.test(e.key)) appui(e.key); else if (e.key === 'Backspace') appui('x'); else if (e.key === 'Escape' && (mode !== 'ouvrir' || fermable)) annuler(); };
    document.addEventListener('keydown', clavierPhysique);
    scr.append(avatar, cases, titre, clavier);
    if (mode !== 'ouvrir' || fermable) {
      const an = mk('button', 'vr-x'); an.type = 'button'; an.setAttribute('aria-label', 'Annuler');
      an.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      an.addEventListener('click', annuler); scr.appendChild(an);
    }
    majCases();
    document.body.appendChild(scr);
    return scr;
  }

  let ouvert = false, cache = 0;
  function verrouiller() { if (!actif() || ouvert) return; ouvert = true; ecran('ouvrir', () => { ouvert = false; }); }
  function choisir(apres) { ecran('choisir', ok => { if (apres) apres(ok); }); }
  function retirer(apres) { if (!actif()) { if (apres) apres(true); return; } ecran('ouvrir', ok => { if (ok) localStorage.removeItem(CLE); if (apres) apres(ok); }, true); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) cache = Date.now(); else if (cache && Date.now() - cache > DELAI_FOND) verrouiller(); });
  if (actif()) { if (document.body) verrouiller(); else document.addEventListener('DOMContentLoaded', verrouiller); }
  window.CapVerrou = { actif, choisir, retirer, verrouiller };
})();
