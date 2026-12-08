/* Cap — import des données de l'app Santé d'Apple.
 * Apple ne laisse pas une appli web lire Santé directement (seules les applis installées depuis l'App Store le peuvent).
 * Ce qui marche : l'export officiel. Santé › photo de profil › « Exporter toutes les données de santé » donne export.zip ;
 * Cap le lit sur l'appareil, sans rien envoyer : pas, énergie active, sommeil, fréquence cardiaque au repos, poids.
 * Lecture en flux (le fichier peut peser des centaines de Mo) : décompression native (DecompressionStream) et
 * découpe ligne à ligne des balises <Record>. Doublons iPhone + montre : on garde, par jour, la source la plus haute.
 * Résultat : moyennes par jour des 365 derniers jours, gardées sur cet appareil (localStorage « cap.sante »). */
(function () {
  'use strict';
  const U = () => window.CapUI;
  const CLE = 'cap.sante', JOURS = 365;
  const TYPES = {
    HKQuantityTypeIdentifierStepCount: 'pas', HKQuantityTypeIdentifierActiveEnergyBurned: 'kcal',
    HKQuantityTypeIdentifierRestingHeartRate: 'fc', HKQuantityTypeIdentifierBodyMass: 'poids', HKCategoryTypeIdentifierSleepAnalysis: 'sommeil'
  };
  const lire = () => { try { return JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (e) { return null; } };

  // ---------------------------------------------------------------- Zip : trouver export.xml et le décompresser en flux
  async function fluxXml(fichier) {
    if (/\.xml$/i.test(fichier.name)) return { flux: fichier.stream(), total: fichier.size };
    const tailleFin = Math.min(fichier.size, 66000 + 22), fin = new DataView(await fichier.slice(fichier.size - tailleFin).arrayBuffer());
    let eocd = -1;
    for (let i = fin.byteLength - 22; i >= 0; i--) if (fin.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('zip');
    let nb = fin.getUint16(eocd + 10, true), tailleCD = fin.getUint32(eocd + 12, true), debutCD = fin.getUint32(eocd + 16, true);
    if (debutCD === 0xffffffff || nb === 0xffff) { // Zip64
      const loc = eocd - 20;
      if (loc >= 0 && fin.getUint32(loc, true) === 0x07064b50) {
        const off64 = Number(fin.getBigUint64(loc + 8, true)), z = new DataView(await fichier.slice(off64, off64 + 56).arrayBuffer());
        nb = Number(z.getBigUint64(32, true)); tailleCD = Number(z.getBigUint64(40, true)); debutCD = Number(z.getBigUint64(48, true));
      }
    }
    const cd = new DataView(await fichier.slice(debutCD, debutCD + tailleCD).arrayBuffer()), dec = new TextDecoder();
    let p = 0;
    for (let k = 0; k < nb && p < cd.byteLength; k++) {
      if (cd.getUint32(p, true) !== 0x02014b50) break;
      const methode = cd.getUint16(p + 10, true), nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
      let taille = cd.getUint32(p + 20, true), brut = cd.getUint32(p + 24, true), local = cd.getUint32(p + 42, true);
      const nom = dec.decode(new Uint8Array(cd.buffer, p + 46, nl));
      if (/(^|\/)export\.xml$/.test(nom)) {
        let q = p + 46 + nl; const qf = q + xl;
        while (q + 4 <= qf) { const id = cd.getUint16(q, true), l = cd.getUint16(q + 2, true); if (id === 1) { let r = q + 4; if (brut === 0xffffffff) { brut = Number(cd.getBigUint64(r, true)); r += 8; } if (taille === 0xffffffff) { taille = Number(cd.getBigUint64(r, true)); r += 8; } if (local === 0xffffffff) local = Number(cd.getBigUint64(r, true)); } q += 4 + l; }
        const lh = new DataView(await fichier.slice(local, local + 30).arrayBuffer());
        const debut = local + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
        const brutFlux = fichier.slice(debut, debut + taille).stream();
        if (methode === 0) return { flux: brutFlux, total: taille };
        if (methode !== 8 || typeof DecompressionStream === 'undefined') throw new Error('decomp');
        return { flux: brutFlux.pipeThrough(new DecompressionStream('deflate-raw')), total: brut };
      }
      p += 46 + nl + xl + cl;
    }
    throw new Error('absent');
  }

  // ---------------------------------------------------------------- Lecture des enregistrements
  async function importer(fichier, progres) {
    const { flux, total } = await fluxXml(fichier);
    const limite = new Date(Date.now() - JOURS * 864e5).toISOString().slice(0, 10);
    const par = {}; // par[jour][mesure][source] = { s: somme, n: nombre, d: dernier }
    const ajouter = (jour, mes, src, v) => { const j = par[jour] || (par[jour] = {}), m = j[mes] || (j[mes] = {}), x = m[src] || (m[src] = { s: 0, n: 0, d: 0 }); x.s += v; x.n++; x.d = v; };
    const attr = (t, k) => { const i = t.indexOf(' ' + k + '="'); if (i < 0) return null; const a = i + k.length + 3; return t.slice(a, t.indexOf('"', a)); };
    const lecteur = flux.pipeThrough(new TextDecoderStream()).getReader();
    let reste = '', lu = 0, nRec = 0;
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done) break;
      lu += value.length; reste += value;
      let i, j = 0;
      while ((i = reste.indexOf('<Record ', j)) >= 0) {
        const f = reste.indexOf('>', i); if (f < 0) break;
        const t = reste.slice(i, f); j = f + 1;
        const typ = attr(t, 'type'), mes = TYPES[typ];
        if (!mes) continue;
        const debut = attr(t, 'startDate') || '', jour = (mes === 'sommeil' ? attr(t, 'endDate') || debut : debut).slice(0, 10);
        if (jour < limite) continue;
        const src = attr(t, 'sourceName') || '?';
        if (mes === 'sommeil') {
          const val = attr(t, 'value') || '';
          if (!/Asleep/.test(val)) continue; // seulement le temps endormi (pas « au lit » ni « éveillé »)
          const d = (Date.parse((attr(t, 'endDate') || '').replace(' ', 'T').replace(' ', '')) - Date.parse(debut.replace(' ', 'T').replace(' ', ''))) / 60000;
          if (d > 0 && d < 1000) ajouter(jour, mes, src, d);
        } else {
          let v = parseFloat(attr(t, 'value')); if (!isFinite(v)) continue;
          const u = attr(t, 'unit');
          if (mes === 'poids' && u === 'lb') v *= 0.45359237;
          if (mes === 'kcal' && u === 'kJ') v /= 4.184;
          ajouter(jour, mes, src, v);
        }
        nRec++;
      }
      reste = reste.slice(j);
      if (reste.length > 2e6) reste = reste.slice(-4000);
      if (progres) progres(Math.min(0.99, lu / (total * 0.98 || 1)), nRec);
    }
    // Agrégat par jour : sommes (pas, kcal, sommeil) → source la plus haute ; fc → moyenne ; poids → dernière valeur
    const jours = {};
    Object.keys(par).forEach(id => {
      const o = {}, j = par[id];
      ['pas', 'kcal', 'sommeil'].forEach(k => { if (j[k]) o[k] = Math.round(Math.max.apply(null, Object.values(j[k]).map(x => x.s))); });
      if (j.fc) { const l = Object.values(j.fc); o.fc = Math.round(l.reduce((a, x) => a + x.s, 0) / l.reduce((a, x) => a + x.n, 0)); }
      if (j.poids) o.poids = Math.round(Object.values(j.poids)[0].d * 10) / 10;
      if (Object.keys(o).length) jours[id] = o;
    });
    const res = { jours, importe: new Date().toISOString(), n: Object.keys(jours).length };
    localStorage.setItem(CLE, JSON.stringify(res));
    return res;
  }

  // Séries pour « Tes progrès »
  function series() {
    const d = lire(); if (!d) return [];
    const ms = id => new Date(id + 'T12:00').getTime(), J = d.jours, ids = Object.keys(J).sort();
    const s = (cle, nom, unite, couleur, dec, f) => ({ cle, nom, unite, couleur, dec, pts: ids.filter(id => J[id][f] > 0).map(id => [ms(id), f === 'sommeil' ? J[id][f] / 60 : J[id][f]]) });
    return [s('pas', 'Pas', 'pas', '#ff6482', 0, 'pas'), s('sommeil', 'Sommeil', 'h', '#bf5af2', 1, 'sommeil'), s('fc', 'FC repos', 'bpm', '#ff453a', 0, 'fc')].filter(x => x.pts.length);
  }

  // ---------------------------------------------------------------- Écran d'accueil, relevé sur la vidéo de référence
  // Icônes Santé ↔ Cap reliées, titre, carte d'illustration (interrupteurs qui ondulent), bouton en verre.
  // La carte n'est qu'une illustration (aria-hidden) : Cap ne lit rien tant que tu n'as pas choisi ton export.
  const COEUR = '<svg viewBox="0 0 24 24"><defs><linearGradient id="st3c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6b8b"/><stop offset="1" stop-color="#ff2d55"/></linearGradient></defs><path d="M12 20.5s-7.5-4.6-7.5-10.1A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1z" fill="url(#st3c)"/></svg>';
  const CHAINE = '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  function accueil(h, suite, fermer) {
    const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const COULEURS = ['#8a86b3', '#8a86b3', '#b38f72', '#7e95ad', '#8b9d99', '#9a86b3', '#7e95ad'], LARG = [129, 107, 141, 95, 123, 112, 134];
    const inters = [];
    const lignes = COULEURS.map((c, k) => { const t = h('i', { class: 'st3-inter on' }); inters.push(t); return h('li', null, h('i', { class: 'st3-pt', style: 'background:' + c }), h('i', { class: 'st3-barre', style: 'width:' + LARG[k] + 'px' }), t); });
    const el = h('div', { class: 'st3' },
      h('button', { class: 'st3-x', type: 'button', 'aria-label': 'Fermer', onclick: fermer, html: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' }),
      h('div', { class: 'st3-logos', 'aria-hidden': 'true' }, h('span', { class: 'st3-app sante', html: COEUR }), h('span', { class: 'st3-chaine', html: CHAINE }), h('span', { class: 'st3-app cap', html: window.CapLogo ? window.CapLogo.mark({ size: 50, mode: 'dark' }) : 'Cap' })),
      h('h2', { class: 'st3-t1' }, 'Analysons tes données'),
      h('p', { class: 'st3-s' }, 'Ton sommeil, ta récupération et tes activités, réunis.'),
      h('div', { class: 'st3-maquette', 'aria-hidden': 'true' }, h('p', { class: 'st3-mt' }, 'Santé'), h('p', { class: 'st3-tout' }, 'Tout activer'), h('i', { class: 'st3-gris' }), h('ul', { class: 'st3-groupe' }, lignes)),
      h('button', { class: 'st3-go', type: 'button', onclick: suite }, 'Analyser mes données'));
    // Les interrupteurs se coupent puis se rallument en vague, de haut en bas
    let t = null;
    const vague = () => {
      if (!el.isConnected) return;
      if (!reduit()) {
        inters.forEach((x, k) => setTimeout(() => x.classList.remove('on'), k * 70));
        inters.forEach((x, k) => setTimeout(() => x.classList.add('on'), 520 + k * 95));
      }
      t = setTimeout(vague, 5000);
    };
    t = setTimeout(vague, 2600);
    el.arreter = () => clearTimeout(t);
    return el;
  }

  // ---------------------------------------------------------------- Écran
  function ouvrir() {
    const { h, icon, toast } = U(), deja = lire();
    const scr = h('div', { class: 'st2', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Données Santé' });
    const fermer = () => { scr.classList.add('sort'); setTimeout(() => scr.remove(), 360); };
    const fichier = h('input', { type: 'file', accept: '.zip,.xml,application/zip,text/xml', class: 'sr' });
    const barre = h('i'), etat = h('p', { class: 'st2-etat', 'aria-live': 'polite' }), jauge = h('div', { class: 'st2-jauge', hidden: true }, barre);
    const bouton = h('button', { class: 'st2-go press', type: 'button', onclick: () => fichier.click() }, deja ? 'Importer un nouvel export' : 'Choisir le fichier export.zip');
    const resume = h('div', { class: 'st2-res' });
    const montrer = d => {
      resume.textContent = '';
      if (!d) return;
      const ids = Object.keys(d.jours).sort().slice(-30), moy = k => { const v = ids.map(i => d.jours[i][k]).filter(x => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const pas = moy('pas'), so = moy('sommeil'), fc = moy('fc'), kc = moy('kcal');
      const t = (c, k, v) => h('div', { class: 'st2-t' }, h('span', null, h('i', { style: 'background:' + c }), k), h('b', null, v));
      resume.append(h('p', { class: 'st2-k' }, 'Moyenne des 30 derniers jours importés'), h('div', { class: 'st2-g' },
        t('#ff6482', 'Pas', pas ? U().fr(Math.round(pas)) : '—'), t('#bf5af2', 'Sommeil', so ? Math.floor(so / 60) + ' h ' + String(Math.round(so % 60)).padStart(2, '0') : '—'),
        t('#ff453a', 'FC au repos', fc ? Math.round(fc) + ' bpm' : '—'), t('#ff9f0a', 'Énergie active', kc ? U().fr(Math.round(kc)) + ' kcal' : '—')),
        h('p', { class: 'st2-pied' }, d.n + ' jours importés le ' + new Date(d.importe).toLocaleDateString('fr-FR') + ' · visibles dans Tes progrès'),
        h('button', { class: 'st2-lien', type: 'button', onclick: () => { localStorage.removeItem(CLE); montrer(null); toast('Données Santé effacées de Cap'); } }, 'Effacer ces données de Cap'));
    };
    fichier.addEventListener('change', async () => {
      const f = fichier.files && fichier.files[0]; if (!f) return;
      bouton.disabled = true; jauge.hidden = false; etat.textContent = 'Lecture de ' + f.name + '…';
      try {
        const d = await importer(f, (k, n) => { barre.style.width = (k * 100).toFixed(1) + '%'; etat.textContent = 'Lecture… ' + Math.round(k * 100) + ' % · ' + U().fr(n) + ' mesures'; });
        barre.style.width = '100%'; etat.textContent = d.n ? 'Terminé : ' + d.n + ' jours de données.' : 'Aucune donnée des 12 derniers mois trouvée dans ce fichier.';
        try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) {}
        montrer(d);
      } catch (e) {
        etat.textContent = e.message === 'absent' ? 'Ce zip ne contient pas export.xml : choisis le fichier exporté par l’app Santé.' : e.message === 'decomp' ? 'Ce navigateur ne sait pas ouvrir ce zip. Ouvre-le dans Fichiers (il se décompresse) puis choisis export.xml.' : 'Fichier illisible. Choisis export.zip ou export.xml.';
      } finally { bouton.disabled = false; fichier.value = ''; }
    });
    const etape = (n, txt) => h('li', null, h('b', null, String(n)), h('span', null, txt));
    const detail = h('div', { class: 'st2-detail' });
    if (!deja) {
      // Premier passage : l'écran d'accueil d'abord, le détail de l'export ensuite
      const acc = accueil(h, () => { acc.arreter(); acc.classList.add('part'); setTimeout(() => { acc.remove(); detail.hidden = false; detail.classList.add('entre'); }, 300); }, fermer);
      detail.hidden = true; scr.classList.add('accueil'); scr.appendChild(acc);
    }
    detail.append(h('header', { class: 'st2-barre' }, h('button', { class: 'st2-rond press', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icon('back')), h('span'), h('span', { style: 'width:40px' })),
      h('div', { class: 'st2-corps' },
        h('div', { class: 'st2-logos', 'aria-hidden': 'true' }, h('span', { class: 'st2-app sante', html: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-7.5-10.1A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1z" fill="#ff2d55"/></svg>' }), h('span', { class: 'st2-lien-i', html: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' }), h('span', { class: 'st2-app cap', html: window.CapLogo ? window.CapLogo.mark({ size: 34, mode: 'dark' }) : 'Cap' })),
        h('h2', { class: 'st2-t1' }, 'Importe tes données Santé'), h('p', { class: 'st2-s' }, 'Pas, sommeil, cœur au repos, énergie active et poids, lus sur ton téléphone. Rien n’est envoyé.'),
        h('ol', { class: 'st2-etapes' }, etape(1, 'Ouvre l’app Santé, touche ta photo en haut à droite.'), etape(2, 'Touche « Exporter toutes les données de santé », puis Exporter.'), etape(3, 'Choisis « Enregistrer dans Fichiers ».'), etape(4, 'Reviens ici et choisis export.zip.')),
        bouton, fichier, jauge, etat, resume,
        h('p', { class: 'st2-pied' }, 'Apple réserve la lecture directe de Santé aux applis de l’App Store : l’export est la seule voie possible pour une appli web. Refais-le quand tu veux mettre à jour.')));
    scr.appendChild(detail);
    document.body.appendChild(scr);
    montrer(deja);
  }
  window.CapSante = { ouvrir, importer, series, lire };
})();
