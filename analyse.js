/* Cap — écran d'analyse d'un repas en photo : la photo dans une carte, puis les étapes qui se cochent une à une.
 * Les étapes avancent au rythme de l'attente réelle ; la dernière tourne tant que la réponse n'est pas arrivée,
 * puis tout se coche d'un coup quand le résultat est là (jamais de faux « terminé »).
 * CapAnalyse.lancer({ image, titre, etapes, onAnnuler }) → { terminer(): Promise, fermer() } */
(function () {
  'use strict';
  const ETAPES = ['Repérage des aliments', 'Estimation des quantités', 'Calcul des calories', 'Protéines, glucides, lipides', 'Vérification des totaux'];
  const CHECK = '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function lancer(o) {
    const h = window.CapUI.h, etapes = o.etapes || ETAPES;
    const scr = h('div', { class: 'an2', role: 'dialog', 'aria-modal': 'true', 'aria-label': o.titre || 'Analyse du repas' });
    const sous = h('p', { class: 'an2-s', 'aria-live': 'polite' }, etapes[0] + '…');
    const lignes = etapes.map((t, i) => h('li', { class: 'an2-l' + (i === 0 ? ' cours' : '') }, h('span', { class: 'an2-ic', html: CHECK }), h('span', { class: 'an2-t' }, t), h('span', { class: 'an2-etat' })));
    const photo = o.image ? h('div', { class: 'an2-photo' }, h('img', { src: o.image, alt: '' }), h('i', { class: 'an2-balai' })) : null;
    scr.append(h('button', { class: 'an2-x press', type: 'button', 'aria-label': 'Annuler l’analyse', onclick: () => { fermer(); if (o.onAnnuler) o.onAnnuler(); }, html: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' }),
      h('div', { class: 'an2-corps' }, photo, h('h2', { class: 'an2-t1' }, o.titre || 'Analyse du repas'), sous, h('ol', { class: 'an2-liste' }, lignes)));
    document.body.appendChild(scr);
    let i = 0, minu = null, fini = false;
    const cocher = k => { const li = lignes[k]; if (!li) return; li.classList.remove('cours'); li.classList.add('ok'); try { if (navigator.vibrate) navigator.vibrate(4); } catch (e) {} };
    const suivant = () => {
      if (fini || i >= etapes.length - 1) return; // la dernière étape attend le vrai résultat
      cocher(i); i++; lignes[i].classList.add('cours'); sous.textContent = etapes[i] + '…';
      minu = setTimeout(suivant, 1300 + Math.random() * 900);
    };
    minu = setTimeout(suivant, 1200);
    function fermer() { fini = true; clearTimeout(minu); scr.classList.add('sort'); setTimeout(() => scr.remove(), 320); }
    return {
      fermer,
      terminer() {
        fini = true; clearTimeout(minu);
        return new Promise(ok => {
          let k = i;
          const pas = () => { cocher(k); k++; if (k < etapes.length) { lignes[k].classList.add('cours'); setTimeout(pas, 140); } else { sous.textContent = 'Terminé'; setTimeout(() => { fermer(); setTimeout(ok, 200); }, 420); } };
          pas();
        });
      }
    };
  }
  window.CapAnalyse = { lancer };
})();
