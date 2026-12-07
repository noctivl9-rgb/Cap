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

  // Clavier + cases ; mode « ouvrir » (vérifie) ou « choisir » (deux saisies identiques)
  function ecran(mode, fini) {
    const scr = mk('div', 'vr'); scr.setAttribute('role', 'dialog'); scr.setAttribute('aria-modal', 'true'); scr.setAttribute('aria-label', mode === 'ouvrir' ? 'Code privé' : 'Choisir un code');
    const avatar = mk('div', 'vr-avatar');
    const prenom = (((window.CapUI || {}).S || {}).profil || {}).prenom || '';
    avatar.textContent = prenom ? prenom.trim().charAt(0).toUpperCase() : '';
    try { const P = window.CapPhotos, l = P && P.liste ? P.liste().filter(p => p.categorie === 'visage') : []; if (l.length) { const im = P.img(l[0]); im.alt = ''; avatar.textContent = ''; avatar.appendChild(im); } } catch (e) { /* pas encore chargé */ }
    const titre = mk('p', 'vr-t', mode === 'ouvrir' ? 'Entre ton code' : 'Choisis un code à 6 chiffres');
    const cases = mk('div', 'vr-cases'); const cs = [];
    for (let i = 0; i < N; i++) { const c = mk('span', 'vr-case'); cases.appendChild(c); cs.push(c); }
    const clavier = mk('div', 'vr-clavier');
    let saisie = '', premier = null, bloqueJusqua = 0, erreurs = 0;
    const majCases = () => cs.forEach((c, i) => { c.textContent = i < saisie.length ? (mode === 'ouvrir' ? '' : saisie[i]) : ''; c.classList.toggle('plein', i < saisie.length); c.classList.toggle('cur', i === saisie.length); });
    async function complet() {
      const v = saisie; saisie = '';
      if (mode === 'ouvrir') {
        const st = lire();
        if (st && await empreinte(st.sel, v) === st.empreinte) { vib(8); scr.classList.add('sort'); setTimeout(() => { scr.remove(); fini(true); }, 320); return; }
        erreurs++; vib([30, 40, 30]); cases.classList.remove('secoue'); void cases.offsetWidth; cases.classList.add('secoue');
        if (erreurs >= 5) { bloqueJusqua = Date.now() + 30e3; erreurs = 0; titre.textContent = 'Trop d’essais : attends 30 secondes'; setTimeout(() => { titre.textContent = 'Entre ton code'; }, 30e3); }
        else titre.textContent = 'Code incorrect';
      } else if (premier === null) { premier = v; titre.textContent = 'Confirme ton code'; }
      else if (premier === v) {
        const sel = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(CLE, JSON.stringify({ sel, empreinte: await empreinte(sel, v), depuis: new Date().toISOString() }));
        vib(10); scr.classList.add('sort'); setTimeout(() => { scr.remove(); fini(true); }, 320); return;
      } else { premier = null; vib([30, 40, 30]); cases.classList.add('secoue'); titre.textContent = 'Les deux codes diffèrent. Recommence'; }
      setTimeout(majCases, 280);
    }
    const appui = k => {
      if (Date.now() < bloqueJusqua) return;
      if (k === 'x') { saisie = saisie.slice(0, -1); majCases(); return; }
      if (saisie.length >= N) return;
      saisie += k; vib(3); majCases(); cases.classList.remove('secoue');
      if (saisie.length === N) setTimeout(complet, 120);
    };
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'x'].forEach(k => {
      if (!k) { clavier.appendChild(mk('span')); return; }
      const b = mk('button', 'vr-touche' + (k === 'x' ? ' eff' : '')); b.type = 'button';
      if (k === 'x') { b.setAttribute('aria-label', 'Effacer'); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 5h11v14H9l-6-7z M13 9.5l5 5M18 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>'; }
      else b.textContent = k;
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('app'); appui(k); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, () => b.classList.remove('app')));
      b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); appui(k); } });
      clavier.appendChild(b);
    });
    const clavierPhysique = e => { if (!scr.isConnected) { document.removeEventListener('keydown', clavierPhysique); return; } if (/^\d$/.test(e.key)) appui(e.key); else if (e.key === 'Backspace') appui('x'); else if (e.key === 'Escape' && mode !== 'ouvrir') { scr.remove(); fini(false); } };
    document.addEventListener('keydown', clavierPhysique);
    const haut = mk('div', 'vr-haut'); haut.append(avatar, titre, cases);
    scr.append(haut, clavier);
    if (mode !== 'ouvrir') { const an = mk('button', 'vr-annuler', 'Annuler'); an.type = 'button'; an.addEventListener('click', () => { scr.remove(); fini(false); }); scr.appendChild(an); }
    majCases();
    document.body.appendChild(scr);
    return scr;
  }

  let ouvert = false, cache = 0;
  function verrouiller() { if (!actif() || ouvert) return; ouvert = true; ecran('ouvrir', () => { ouvert = false; }); }
  function choisir(apres) { ecran('choisir', ok => { if (apres) apres(ok); }); }
  function retirer(apres) { if (!actif()) { if (apres) apres(true); return; } ecran('ouvrir', ok => { if (ok) localStorage.removeItem(CLE); if (apres) apres(ok); }); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) cache = Date.now(); else if (cache && Date.now() - cache > DELAI_FOND) verrouiller(); });
  if (actif()) { if (document.body) verrouiller(); else document.addEventListener('DOMContentLoaded', verrouiller); }
  window.CapVerrou = { actif, choisir, retirer, verrouiller };
})();
