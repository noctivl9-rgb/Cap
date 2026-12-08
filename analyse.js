/* Cap — écran d'analyse d'un repas en photo, relevé image par image sur la vidéo de référence (393 pt de large) :
 * photo dans un carré arrondi avec un reflet qui passe, titre, sous-titre qui suit l'étape en cours (fondu flou),
 * carte de 6 lignes : pastille à gauche (icône, puis roue qui tourne, puis coche), libellé, état à droite (rond vide, « … », coche bleue).
 * Les étapes avancent au rythme de l'attente réelle ; la dernière reste en cours tant que la réponse n'est pas arrivée,
 * puis tout se coche quand le résultat est là (jamais de faux « terminé »).
 * CapAnalyse.lancer({ image, titre, etapes, onAnnuler }) → { terminer(): Promise, fermer() }
 * etapes : libellés, ou [libellé, icône] avec icône parmi loupe, eclair, goutte, etoile, fleches, barres, visage, peau, regle, corps */
(function () {
  'use strict';
  const S = (d, extra) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (extra || '') + '>' + d + '</svg>';
  const ICONES = {
    loupe: S('<circle cx="10.5" cy="10.5" r="5.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15 15l4.5 4.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'),
    eclair: S('<path d="M13.4 2.8L6 13.2h5.2l-1.4 8 7.6-10.6h-5.3z" fill="currentColor"/>'),
    goutte: S('<path d="M12 3.2c3.3 4.1 5.6 7.4 5.6 10.4a5.6 5.6 0 01-11.2 0c0-3 2.3-6.3 5.6-10.4z" fill="currentColor"/>'),
    etoile: S('<path d="M10.5 4.5c.6 3.6 2.4 5.4 6 6-3.6.6-5.4 2.4-6 6-.6-3.6-2.4-5.4-6-6 3.6-.6 5.4-2.4 6-6z" fill="currentColor"/><path d="M17.6 3c.25 1.5 1 2.25 2.4 2.5-1.4.25-2.15 1-2.4 2.5-.25-1.5-1-2.25-2.4-2.5 1.4-.25 2.15-1 2.4-2.5z" fill="currentColor"/>'),
    fleches: S('<path d="M5 8.5h13M14.5 5l3.5 3.5-3.5 3.5M19 15.5H6M9.5 12L6 15.5 9.5 19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>'),
    barres: S('<rect x="4" y="11" width="4.2" height="8" rx="1" fill="currentColor"/><rect x="9.9" y="7.5" width="4.2" height="11.5" rx="1" fill="currentColor"/><rect x="15.8" y="5" width="4.2" height="14" rx="1" fill="currentColor"/>'),
    visage: S('<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="9.4" cy="10.6" r="1.2" fill="currentColor"/><circle cx="14.6" cy="10.6" r="1.2" fill="currentColor"/><path d="M9 14.6c1.6 1.4 4.4 1.4 6 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
    peau: S('<circle cx="8" cy="9" r="3.2" fill="currentColor"/><circle cx="15.5" cy="8" r="2.4" fill="currentColor" opacity=".7"/><circle cx="14" cy="15.5" r="3.4" fill="currentColor" opacity=".85"/>'),
    regle: S('<rect x="3.5" y="8" width="17" height="8" rx="1.6" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M7.5 8v3.4M11 8v2.2M14.5 8v3.4M18 8v2.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'),
    corps: S('<circle cx="12" cy="5.6" r="2.6" fill="currentColor"/><path d="M7 9.6h10l-2.6 3.6v7.6h-2.1v-4.6h-.6v4.6H9.6v-7.6z" fill="currentColor"/>')
  };
  const ETAPES = [['Repérage des aliments', 'loupe'], ['Calcul des calories', 'eclair'], ['Analyse des lipides', 'goutte'], ['Analyse des protéines', 'etoile'], ['Équilibre des macros', 'fleches'], ['Vérification des totaux', 'barres']];
  const COCHE = S('<path d="M6.2 12.4l3.9 3.9 7.7-8.4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>');
  // Roue d'attente à 8 rayons, comme celle d'iOS
  const ROUE = S(Array.from({ length: 8 }, (_, i) => '<path d="M12 3.6v3.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity="' + (0.25 + i * 0.107).toFixed(2) + '" transform="rotate(' + (i * 45) + ' 12 12)"/>').join(''), ' class="an2-roue"');
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function lancer(o) {
    o = o || {};
    const h = window.CapUI.h;
    const etapes = (o.etapes || ETAPES).map(e => Array.isArray(e) ? e : [e, null]);
    const scr = h('div', { class: 'an2', role: 'dialog', 'aria-modal': 'true', 'aria-label': o.titre || 'Analyse du repas' });
    const sous = h('div', { class: 'an2-s', 'aria-live': 'polite' });
    const lignes = etapes.map(([t, ic]) => h('li', { class: 'an2-l' },
      h('span', { class: 'an2-ic' }, h('span', { class: 'an2-ic-repos', html: ICONES[ic] || '<i class="an2-point"></i>' }), h('span', { class: 'an2-ic-roue', html: ROUE }), h('span', { class: 'an2-ic-ok', html: COCHE })),
      h('span', { class: 'an2-t' }, t),
      h('span', { class: 'an2-etat' }, h('i', { class: 'an2-rond' }), h('i', { class: 'an2-pts' }, '…'), h('i', { class: 'an2-fait', html: COCHE }))));
    const photo = o.image ? h('div', { class: 'an2-photo' }, h('img', { src: o.image, alt: '' }), h('i', { class: 'an2-reflet' })) : null;
    const corps = h('div', { class: 'an2-corps' }, photo, h('h2', { class: 'an2-t1' }, o.titre || 'Analyse du repas'), sous, h('ol', { class: 'an2-liste' }, lignes));
    scr.append(h('i', { class: 'an2-halo', 'aria-hidden': 'true' }),
      h('button', { class: 'an2-x', type: 'button', 'aria-label': 'Annuler l’analyse', onclick: () => { fermer(); if (o.onAnnuler) o.onAnnuler(); }, html: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' }),
      corps);
    if (!photo) scr.classList.add('sans-photo');
    document.body.appendChild(scr);

    // Sous-titre : l'ancien part dans un flou pendant que le nouveau arrive
    const dire = (t) => {
      const vieux = sous.querySelector('span:not(.part)');
      if (vieux && vieux.textContent === t) return;
      if (vieux) { vieux.classList.add('part'); setTimeout(() => vieux.remove(), 420); }
      sous.append(h('span', null, t));
    };
    let i = 0, minu = null, fini = false;
    const etat = (k, e) => { const li = lignes[k]; if (!li) return; li.classList.remove('cours', 'ok'); if (e) li.classList.add(e); };
    const cocher = k => { etat(k, 'ok'); try { if (navigator.vibrate) navigator.vibrate(4); } catch (e) { /* sans vibreur */ } };
    etat(0, 'cours'); dire(etapes[0][0]);
    const suivant = () => {
      if (fini || i >= etapes.length - 1) return; // la dernière étape attend le vrai résultat
      cocher(i); i++; etat(i, 'cours'); dire(etapes[i][0]);
      minu = setTimeout(suivant, 900 + Math.random() * 700);
    };
    minu = setTimeout(suivant, 1000);
    function fermer() { fini = true; clearTimeout(minu); scr.classList.add('sort'); setTimeout(() => scr.remove(), 320); }
    return {
      fermer,
      terminer() {
        fini = true; clearTimeout(minu);
        return new Promise(ok => {
          let k = i;
          const vite = reduit() ? 0 : 260;
          const pas = () => {
            cocher(k); k++;
            if (k < etapes.length) { etat(k, 'cours'); dire(etapes[k][0]); setTimeout(pas, vite); }
            else { dire('Analyse prête'); setTimeout(() => { fermer(); setTimeout(ok, 200); }, reduit() ? 200 : 750); }
          };
          pas();
        });
      }
    };
  }
  window.CapAnalyse = { lancer, ICONES };
})();
