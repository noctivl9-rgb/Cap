/* Cap — interface de l'IA : génération et adaptation du programme, « Pourquoi ? », questions complémentaires,
 * recherche d'activités. Toute génération passe par CapIA (validation par CapContrats). Rien n'est simulé :
 * sans service IA, les boutons l'indiquent et l'explication calculée reste disponible. */
(function () {
  'use strict';
  const U = () => window.CapUI, IA = () => window.CapIA, K = () => window.CapContrats, Mx = () => window.CapMatrice;
  const LIB = { age: 'âge', poids: 'poids', taille: 'taille', tempsLibre: 'temps libre', jours: 'séances', minutes: 'durée', niveau: 'niveau', lieu: 'lieu', materielSport: 'matériel', prioriteSport: 'priorité', contraintes: 'contraintes', zonesDouleur: 'douleurs', heuresProjet: 'heures projet', autreSport: 'autre sport', obstacle: 'frein', objectif: 'objectif', sexe: 'formule', activite: 'activité', complements: 'réponses complémentaires', capital: 'capital', competences: 'compétences', materielPro: 'matériel', experience: 'expérience', aisanceVente: 'démarchage', risque: 'risque', formatPref: 'format', pays: 'pays', ville: 'ville', revenuVise: 'revenu visé' };
  const CHAMPS_BUSINESS = ['age', 'pays', 'ville', 'capital', 'competences', 'materielPro', 'heuresProjet', 'experience', 'aisanceVente', 'risque', 'formatPref', 'revenuVise', 'complements'];
  const val = v => v === null || v === undefined ? '—' : Array.isArray(v) ? (v.join(', ') || '—') : typeof v === 'object' ? Object.keys(v).length + ' réponse(s)' : String(v);
  const sansId = x => { const o = Object.assign({}, x); delete o.id; return o; };
  const fmtDate = iso => { try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); } catch (e) { return iso; } };
  const etat = () => window.CapContrats.statutIA(() => !!(IA() && IA().dispo()));

  // ------------------------------------------------------------ Attente réelle (aucune fausse progression)
  // lu : ce qui est vraiment envoyé à l'IA, affiché ligne par ligne pendant qu'elle travaille
  function attente(titre, texte, lu) {
    const { h, sheet } = U();
    const ac = new AbortController();
    const liste = h('ol', { class: 'ia-lu', 'aria-label': 'Ce que l’IA reçoit' });
    const close = sheet(titre, [h('p', { class: 'sub' }, texte), liste, h('div', { class: 'ia-attente', role: 'status', 'aria-live': 'polite' }, h('i'), h('i'), h('i')), h('p', { class: 'foot muted' }, 'L’IA travaille vraiment : en général 20 secondes à 2 minutes. Rien ne change tant que Cap n’a pas vérifié sa réponse.'), h('button', { class: 'btn secondary', type: 'button', onclick: () => { ac.abort(); close(); } }, 'Annuler')], { focus: false, onClose: () => ac.abort() });
    (lu || []).filter(x => x && x[1]).forEach((x, i) => setTimeout(() => { if (!ac.signal.aborted && liste.isConnected) liste.appendChild(h('li', { class: 'ia-lu-l' }, h('span', null, x[0]), h('b', null, x[1]))); }, 250 + i * 420));
    return { close, signal: ac.signal };
  }
  // Création du programme en plein écran : ta personne en 3D enchaîne les mouvements de ton futur programme pendant
  // que tes réponses (les vraies données envoyées à l'IA) arrivent une à une et se fondent en elle. Aucune fausse
  // progression : la ligne lumineuse tourne tant que l'IA travaille, l'écran se termine quand la réponse est vérifiée.
  function forge(lu, p) {
    const { h } = U(), N = window.CapNiveau, ac = new AbortController();
    const salle = p.lieu === 'salle';
    const exos = salle ? ['squat_barre', 'developpe_couche', 'tractions', 'souleve_terre', 'rowing'] : ['pompes', 'squat', 'fentes', 'pont_fessier', 'curl'];
    const titre = h('h2', { class: 'fg-titre' }, 'Ton programme', h('br'), 'prend forme');
    const sous = h('p', { class: 'fg-sous' }, 'L’IA construit tes séances avec tes réponses.');
    const scene = h('div', { class: 'fg-scene' }, h('div', { class: 'fg-halo', 'aria-hidden': 'true' }), h('div', { class: 'fg-anneau', 'aria-hidden': 'true' }));
    const orbe = h('div', { class: 'nv-orbe', 'aria-hidden': 'true' }); scene.appendChild(orbe);
    const flux = h('div', { class: 'fg-flux', role: 'status', 'aria-live': 'polite' });
    const annuler = h('button', { class: 'fg-annuler', type: 'button' }, 'Annuler');
    const ecran = h('div', { class: 'fg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Création du programme' },
      h('div', { class: 'fg-haut' }, titre, sous), scene, flux,
      h('div', { class: 'fg-bas' }, h('div', { class: 'fg-ligne', 'aria-hidden': 'true' }, h('i')), h('p', { class: 'fg-note' }, 'L’IA travaille vraiment : 20 secondes à 2 minutes. Rien ne change avant que Cap ait vérifié sa réponse.'), annuler));
    document.body.appendChild(ecran);
    let hum = null, k = 0, i = 0;
    if (N && N.humain) { hum = N.humain(exos[0]); hum.el.classList.add('fg-humain', 'entre'); scene.insertBefore(hum.el, orbe); }
    const anneau = scene.querySelector('.fg-anneau');
    const pulse = () => { anneau.classList.remove('pulse'); void anneau.offsetWidth; anneau.classList.add('pulse'); };
    // une réponse apparaît, puis se fond dans la personne ; on reparcourt la liste tant que l'IA travaille
    const items = (lu || []).filter(x => x && x[1]);
    const suivante = () => {
      if (ac.signal.aborted || !ecran.isConnected || !items.length) return;
      const x = items[i++ % items.length];
      const pil = h('div', { class: 'fg-pil' }, h('span', null, x[0]), h('b', null, x[1]));
      flux.textContent = ''; flux.appendChild(pil);
      setTimeout(() => { if (pil.isConnected) { pil.classList.add('absorbe'); setTimeout(pulse, 420); } }, 1250);
    };
    suivante(); const tPil = setInterval(suivante, 1900);
    // la personne enchaîne les mouvements du programme, avec la transition en point de lumière
    const tExo = setInterval(() => {
      if (!hum || !hum.el.isConnected) return;
      k = (k + 1) % exos.length; const hh = hum;
      hh.el.classList.remove('entre'); hh.el.classList.add('part');
      orbe.classList.remove('on'); void orbe.offsetWidth; orbe.classList.add('on');
      setTimeout(() => { if (!hh.el.isConnected) return; hh.changer(exos[k]); hh.el.classList.remove('part'); void hh.el.offsetWidth; hh.el.classList.add('entre'); }, 620);
    }, 4200);
    const nettoyer = () => { clearInterval(tPil); clearInterval(tExo); if (hum) hum.arreter(); };
    const close = () => { nettoyer(); ecran.classList.add('sort'); setTimeout(() => ecran.remove(), 420); };
    annuler.addEventListener('click', () => { ac.abort(); close(); });
    // réponse vérifiée : la lumière remplit l'écran un instant, puis le résultat s'affiche
    const termine = () => new Promise(ok => {
      clearInterval(tPil); clearInterval(tExo); flux.textContent = '';
      titre.textContent = ''; titre.append('Ton programme', h('br'), 'est prêt'); titre.classList.remove('neuf'); void titre.offsetWidth; titre.classList.add('neuf');
      sous.textContent = 'Vérifié par Cap.'; ecran.classList.add('pret'); pulse();
      setTimeout(() => { close(); ok(); }, 1500);
    });
    return { close, termine, signal: ac.signal };
  }
  const OBJ = { perdre: 'Perdre du gras', maintenir: 'Maintenir', prendre: 'Prendre du muscle' };
  const NIVX = { debutant: 'Débutant', intermediaire: 'Intermédiaire', avance: 'Avancé' };
  const MATX = { halteres: 'haltères', elastique: 'élastique', barre: 'barre', traction: 'barre de traction', banc: 'banc', machine: 'machine', poulie: 'poulie' };
  const CONTX = { douleur: 'douleur', sante: 'santé suivie', grossesse: 'grossesse' };
  const luProgramme = (p, d) => [['Objectif', OBJ[p.objectif] || p.objectif], ['Poids', p.poids ? p.poids + ' kg' + (p.cible && p.objectif !== 'maintenir' ? ' → ' + p.cible + ' kg' : '') : null],
    ['Calories', d.phys && d.phys.ok ? Number(d.phys.kcal).toLocaleString('fr-FR') + ' kcal / jour' : null], ['Séances', p.jours ? p.jours + ' × ' + (p.minutes || 45) + ' min' : null], ['Niveau', NIVX[p.niveau] || p.niveau],
    ['Lieu', p.lieu === 'salle' ? 'En salle' : p.lieu === 'maison' ? 'À la maison' + ((p.materielSport || []).filter(m => m !== 'aucun').length ? ' (' + p.materielSport.filter(m => m !== 'aucun').map(m => MATX[m] || m).join(', ') + ')' : '') : null],
    ['Contraintes', (p.contraintes || []).filter(c => c !== 'aucune').map(c => CONTX[c] || c).join(', ') || null], ['Séances faites', (U().S.seances || []).length ? String(U().S.seances.length) : null]];
  function echec(r, fallback) {
    const { h, sheet } = U();
    let texte;
    if (r.indisponible) texte = etat().texte;
    else if (r.refuse) texte = 'L’IA a proposé deux fois une réponse refusée par les vérifications de Cap. Rien n’a été remplacé.';
    else texte = window.CapAI ? window.CapAI.erreur(r.erreur) : 'Le service IA a échoué.';
    const errs = r.refuse && r.validation && r.validation.erreurs ? r.validation.erreurs : [];
    sheet('Génération non effectuée', [h('p', { class: 'sub' }, texte), errs.length ? h('ul', { class: 'calc' }, errs.slice(0, 8).map(e => h('li', { class: 'foot' }, e))) : null, fallback ? h('p', { class: 'foot muted' }, fallback) : null], { focus: false });
  }

  // ------------------------------------------------------------ Programme
  async function genererProgramme(d) {
    const { put, toast, S, dayId } = U(), p = d.p;
    const doc = d.progIA ? d.progIA.doc : null;
    const ctx = { prog: d.progRegles, energie: d.energie, physique: d.phys, tendance: window.CapEngine.tendance(S.pesees), seances: S.seances, precedent: doc ? doc.brut : null, changements: d.progIA ? d.progIA.changements : [], registre: Mx() ? Mx().REGISTRE : [] };
    const w = forge(luProgramme(p, d), p);
    const r = await IA().programme(p, ctx, { signal: w.signal });
    if (w.signal.aborted) return;
    if (!r.ok) { w.close(); echec(r, 'Ton programme actuel reste affiché.'); return; }
    // Information décisive manquante : l'IA pose ses questions AVANT de créer quoi que ce soit
    if (r.attente) { w.close(); avantDeCreer(r, 'Avant de créer ton programme'); return; }
    const id = 'ia' + Date.now().toString(36);
    const base = { date: new Date().toISOString(), origine: 'ia', modele: r.modele, transport: r.transport, entrees: K().entrees(p, K().CHAMPS_PROGRAMME.concat(['complements'])), brut: r.brut, corrections: r.corrections || [], essais: r.essais, questions: r.questions || [], adaptationDe: doc ? doc.id : null };
    try {
      // Adaptation d'un programme existant : proposée, jamais imposée ; le programme actuel reste actif jusqu'à l'accord
      if (doc) await put('programmes', id, Object.assign(base, { actif: false, statut: 'propose' }));
      else await put('programmes', id, Object.assign(base, { actif: true, statut: 'accepte' }));
    } catch (e) { w.close(); toast('Échec de l’enregistrement, réessaie'); return; }
    if (window.CapSon) window.CapSon.jouer('programme');
    await w.termine();
    resultat(r, !!doc);
  }
  function avantDeCreer(r, titre) {
    const { h, sheet } = U();
    sheet(titre, [
      r.analyse || r.analyseProfil ? h('p', { class: 'sub' }, (r.analyse && r.analyse.situation) || r.analyseProfil) : null,
      h('p', { class: 'foot muted' }, 'L’IA estime qu’il lui manque une information qui changerait vraiment sa proposition. Réponds, puis relance : ta réponse sera utilisée et Cap vérifiera qu’elle l’a été.'),
      questionsBloc(r.questions)
    ], { focus: false });
  }
  async function decider(pp, accepter) {
    const { put, toast, S } = U();
    try {
      if (accepter) {
        for (const x of S.programmes.filter(x => x.actif)) await put('programmes', x.id, Object.assign(sansId(x), { actif: false, remplacePar: pp.doc.id }));
        await put('programmes', pp.doc.id, Object.assign(sansId(pp.doc), { actif: true, statut: 'accepte', decideLe: new Date().toISOString() }));
        toast('Ajustements appliqués. L’ancienne version reste dans l’historique.');
      } else {
        await put('programmes', pp.doc.id, Object.assign(sansId(pp.doc), { actif: false, statut: 'refuse', decideLe: new Date().toISOString() }));
        toast('Proposition refusée. Ton programme actuel est conservé.');
      }
    } catch (e) { toast('Échec, réessaie'); }
  }
  // Analyse, objectifs, calendrier et adaptations prévues : ce que l'IA a compris de la personne
  function detailsIndividuels(pg, ouvert) {
    const { h } = U();
    if (!pg.analyse) return null;
    return h('details', { class: 'panel', open: ouvert ? true : null },
      h('summary', { class: 'sub', style: 'font-weight:600' }, 'Analyse de ta situation et objectifs'),
      h('p', { class: 'sub' }, pg.analyse.situation),
      pg.analyse.liens.length ? h('ul', { class: 'calc' }, pg.analyse.liens.map(l => h('li', { class: 'foot' }, (l.entre.length ? l.entre.map(c => LIB[c] || c).join(' + ') + ' : ' : '') + l.consequence))) : null,
      pg.objectifs && pg.objectifs.length ? [h('div', { class: 'cap' }, 'Objectifs'), h('ul', { class: 'calc' }, pg.objectifs.map(o => h('li', { class: 'foot' }, h('b', null, o.objectif), ' · ' + o.echeanceSemaines + ' semaines · mesure : ' + o.mesure + (o.pourquoiRealiste ? ' · ' + o.pourquoiRealiste : ''))))] : null,
      pg.calendrier && pg.calendrier.length ? [h('div', { class: 'cap' }, 'Calendrier'), h('ul', { class: 'calc' }, pg.calendrier.map(c => h('li', { class: 'foot' }, h('b', null, 'Semaines ' + c.semaines + ' : ' + c.focus), ' — ' + c.actions.join(' ; '))))] : null,
      pg.adaptations && pg.adaptations.length ? [h('div', { class: 'cap' }, 'Si tes résultats changent'), h('ul', { class: 'calc' }, pg.adaptations.map(a => h('li', { class: 'foot' }, 'Si ' + a.si + ' : ' + a.alors)))] : null,
      pg.complementsUtilises && pg.complementsUtilises.length ? [h('div', { class: 'cap' }, 'Tes réponses complémentaires'), h('ul', { class: 'calc' }, pg.complementsUtilises.map(c => h('li', { class: 'foot' }, c.effet)))] : null,
      pg.analyse.manques.length ? h('p', { class: 'foot muted' }, 'Limites signalées par l’IA : ' + pg.analyse.manques.join(' ; ')) : null,
      h('p', { class: 'foot muted' }, 'Vérifié par Cap : séances, durée, jours de repos, matériel, zones douloureuses, niveau et rythme des objectifs. Une vérification automatique ne garantit pas l’absence de risque : arrête un exercice qui fait mal.'));
  }
  function resultat(r, propose) {
    const { h, sheet } = U();
    const pg = r.programme;
    sheet(propose ? 'Ajustements proposés et vérifiés' : 'Programme généré et vérifié', [
      propose ? h('p', { class: 'foot' }, 'Ton programme actuel reste actif. Compare et décide dans l’onglet Programme.') : null,
      h('p', { class: 'sub' }, pg.resume || ''),
      h('p', { class: 'foot muted' }, 'Modèle : ' + (r.modele || 'non communiqué') + ' · ' + r.essais.length + ' essai(s) · ' + pg.seances.length + ' séance(s), ' + pg.minutesSemaine + ' min par semaine estimées par Cap.'),
      r.corrections && r.corrections.length ? h('div', { class: 'note' }, h('b', null, 'Corrigé par Cap : '), r.corrections.join(' ')) : null,
      pg.horsBibliotheque ? h('p', { class: 'foot' }, pg.horsBibliotheque + ' exercice(s) hors bibliothèque : vérifiés sur le matériel et les zones, pas sur la technique.') : null,
      r.questions && r.questions.length ? questionsBloc(r.questions) : null
    ], { focus: false });
  }
  function programmePanel(d) {
    const { h } = U(), out = [];
    const pi = d.progIA, dispo = IA() && IA().dispo();
    const btn = (t, f, cls) => h('button', { class: 'btn small' + (cls ? ' ' + cls : ''), type: 'button', disabled: !dispo && /IA/.test(t) ? true : null, onclick: f }, t);
    if (pi && pi.valide) {
      const pg = pi.programme;
      out.push(h('div', { class: 'note tint' }, h('b', null, 'Programme généré par IA et vérifié par Cap'), ' le ' + fmtDate(pg.date) + (pg.modele ? ' (' + pg.modele + ')' : '') + '. ', pg.resume || ''));
      const di = detailsIndividuels(pg, false); if (di) out.push(di);
      if (pi.ancienFormat) out.push(h('p', { class: 'foot muted', style: 'margin:0 4px' }, 'Programme créé avant l’analyse individuelle : il ne contient ni objectifs datés ni calendrier. « Adapter avec l’IA » produit la version complète.'));
      if (pi.changements.length) out.push(h('div', { class: 'alert warn' }, U().icon('alert'), h('div', null, h('h3', null, 'Tes réponses ont changé depuis ce programme'), h('p', null, pi.changements.map(c => (LIB[c.champ] || c.champ) + ' : ' + val(c.avant) + ' → ' + val(c.apres)).join(' · ')), h('p', { class: 'foot muted' }, 'Le programme respecte encore tes contraintes de sécurité actuelles. L’IA peut l’adapter en gardant ce qui fonctionne.'))));
    } else if (pi && !pi.valide) {
      out.push(h('div', { class: 'alert warn' }, U().icon('alert'), h('div', null, h('h3', null, 'Programme IA suspendu'), h('p', null, 'Le programme généré le ' + fmtDate(pi.doc.date) + ' ne respecte plus tes contraintes actuelles : ' + pi.erreurs.slice(0, 2).join(' ') + ' Le programme calculé par les règles est affiché à la place.'))));
    }
    const pp = d.progIAPropose;
    if (pp && pp.valide) {
      const pg = pp.programme;
      out.push(h('div', { class: 'alert info' }, U().icon('info'), h('div', null, h('h3', null, 'Ajustements proposés par l’IA'),
        pg.ajustements.length ? h('ul', { class: 'calc' }, pg.ajustements.map(a => h('li', { class: 'foot' }, h('b', null, a.changement), ' → ' + a.consequence + ' → ' + a.ajustement))) : null,
        pg.progresConserves && pg.progresConserves.length ? h('p', { class: 'foot' }, 'Progrès conservés : ' + pg.progresConserves.join(' ; ')) : null,
        h('p', { class: 'foot muted' }, pg.seances.length + ' séance(s), ' + pg.minutesSemaine + ' min par semaine estimées par Cap.'),
        h('div', { class: 'ia-actions' }, h('button', { class: 'btn small', type: 'button', onclick: () => decider(pp, true) }, 'Appliquer les ajustements'), h('button', { class: 'btn small secondary', type: 'button', onclick: () => decider(pp, false) }, 'Garder mon programme')))));
      const di = detailsIndividuels(pg, true); if (di) out.push(di);
    } else if (pp && !pp.valide) out.push(h('p', { class: 'foot muted', style: 'margin:0 4px' }, 'Une proposition d’ajustement ne respecte plus tes contraintes actuelles : elle n’est pas proposée.'));
    const rang = h('div', { class: 'ia-actions' },
      dispo ? btn(pi ? 'Adapter avec l’IA' : 'Générer mon programme avec l’IA', () => genererProgramme(d), pi && pi.valide && !pi.changements.length ? 'secondary' : '') : null,
      dispo ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => pourquoi(d) }, 'Pourquoi ce programme ?') : null,
      pi && pi.valide ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => revenir(pi) }, 'Revenir au programme calculé') : null,
      dispo ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => demanderQuestions(d) }, 'L’IA a-t-elle des questions ?') : null);
    if (rang.children.length) out.push(rang);
    const n = (U().S.programmes || []).length;
    if (n) out.push(h('p', { class: 'foot muted', style: 'margin:0 4px' }, n + ' version(s) générée(s) conservée(s) dans l’historique.'));
    return out;
  }
  async function revenir(pi) {
    const { put, toast } = U();
    try { await put('programmes', pi.doc.id, Object.assign(sansId(pi.doc), { actif: false })); toast('Programme calculé rétabli. La version IA reste dans l’historique.'); } catch (e) { toast('Échec, réessaie'); }
  }

  // ------------------------------------------------------------ « Pourquoi ? »
  function contextePourquoi(d) {
    const p = d.p, pg = d.prog;
    return {
      reponses: K().entrees(p, K().CHAMPS_PROGRAMME.concat(['complements'])),
      programme: pg && pg.ok ? { origine: pg.origine, resume: pg.resume || null, seances: pg.seances.map(s => ({ nom: s.nom, jour: s.jour, duree: s.duree, justification: s.justification || null, exercices: s.exercices.map(e => e.nom + (e.raison ? ' (' + e.raison + ')' : '')) })) } : null,
      decisionsCap: d.progRegles && d.progRegles.decisions ? d.progRegles.decisions.map(x => ({ decision: x.raison, reponses: x.champs })) : [],
      calculs: K().expliquerSansIA({ energie: d.energie, prog: null, business: null }),
      changementsDepuisLeProgramme: d.progIA ? d.progIA.changements : []
    };
  }
  function pourquoi(d, question) {
    const { h, sheet } = U();
    const zone = h('div', { style: 'display:flex;flex-direction:column;gap:10px' });
    const q = h('textarea', { id: 'pq', rows: '2' }); q.value = question || 'Pourquoi m’as-tu proposé ce programme ?';
    const sansIA = () => { zone.textContent = ''; add(zone, h('p', { class: 'foot muted' }, 'Explication calculée par Cap à partir de tes réponses (sans IA) :'), h('ul', { class: 'calc' }, K().expliquerSansIA({ energie: d.energie, prog: d.progRegles, business: null }).map(l => h('li', { class: 'foot' }, l)))); };
    const add = (el, ...c) => { U().add(el, ...c); return el; };
    const go = async () => {
      if (!(IA() && IA().dispo())) { sansIA(); return; }
      zone.textContent = ''; zone.appendChild(h('div', { class: 'ia-attente', role: 'status' }, h('i'), h('i'), h('i')));
      const r = await IA().pourquoi(q.value.trim(), contextePourquoi(d));
      zone.textContent = '';
      if (!r.ok) { zone.appendChild(h('p', { class: 'sub' }, r.indisponible ? etat().texte : (window.CapAI ? window.CapAI.erreur(r.erreur) : 'Échec.'))); sansIA(); return; }
      add(zone, h('p', { class: 'sub', style: 'white-space:pre-wrap' }, r.reponse), r.citees && r.citees.length ? h('p', { class: 'foot muted' }, 'Réponses utilisées : ' + r.citees.join(' · ')) : null, h('p', { class: 'foot muted' }, 'Réponse rédigée par l’IA à partir des calculs et décisions de Cap. Ce n’est pas un avis médical.'));
    };
    sheet('Pourquoi ce programme ?', [h('label', { class: 'field', for: 'pq' }, 'Ta question', q), h('button', { class: 'btn', type: 'button', onclick: go }, (IA() && IA().dispo()) ? 'Demander à l’IA' : 'Voir l’explication'), zone], { focus: false });
    if (!(IA() && IA().dispo())) sansIA();
  }

  // ------------------------------------------------------------ Questions complémentaires
  async function demanderQuestions(d) {
    const p = d.p;
    const w = attente('Questions de l’IA', 'L’IA cherche les informations qui manquent pour mieux te conseiller.');
    const r = await IA().questions(p, { registre: Mx().REGISTRE, manquantes: Mx().questionsManquantes(p) }, { signal: w.signal });
    if (w.signal.aborted) return;
    w.close();
    if (!r.ok) { echec(r); return; }
    const { h, sheet } = U();
    sheet('L’IA aimerait savoir', r.questions.length ? [questionsBloc(r.questions)] : [h('p', { class: 'sub' }, 'Aucune information importante ne manque pour l’instant.')], { focus: false });
  }
  function questionsBloc(qs) {
    const { h, editStep, saveProfil, toast, S } = U();
    return h('div', { style: 'display:flex;flex-direction:column;gap:14px' }, h('div', { class: 'cap' }, 'Questions complémentaires'), qs.map(q => {
      if (q.champ) return h('div', { class: 'panel' }, h('p', { class: 'sub', style: 'margin:0 0 4px' }, q.texte), h('p', { class: 'foot muted', style: 'margin:0 0 8px' }, 'Pourquoi : ' + q.raison), h('button', { class: 'btn small secondary', type: 'button', onclick: () => editStep(U().STEP_BY_FIELD[q.champ] || q.champ) }, 'Répondre'));
      const inp = q.type === 'choix' && q.options.length ? h('select', { id: 'qc-' + q.id }, q.options.map(o => h('option', { value: o }, o))) : h('input', { id: 'qc-' + q.id, inputmode: q.type === 'nombre' ? 'decimal' : 'text', autocomplete: 'off' });
      const btn = h('button', { class: 'btn small', type: 'button', onclick: async () => {
        const v = String(inp.value || '').trim(); if (!v) { toast('Écris une réponse'); return; }
        const comp = Object.assign({}, (S.profil || {}).complements || {}, { [q.id]: { question: q.texte, reponse: q.type === 'nombre' ? Number(v.replace(',', '.')) : v, raison: q.raison, module: q.module, date: new Date().toISOString() } });
        try { await saveProfil({ complements: comp }); btn.disabled = true; btn.textContent = 'Enregistré'; toast('Réponse enregistrée : elle sera utilisée à la prochaine adaptation'); } catch (e) { toast('Échec, réessaie'); }
      } }, 'Enregistrer');
      return h('div', { class: 'panel field' }, h('label', { for: 'qc-' + q.id }, q.texte), h('small', { class: 'muted' }, 'Pourquoi : ' + q.raison), inp, btn);
    }));
  }
  function complementsSection() {
    const { h, section, S } = U();
    const c = (S.profil || {}).complements || {};
    const ids = Object.keys(c);
    if (!ids.length) return null;
    return section(null, null, h('div', { class: 'cap' }, 'Réponses aux questions de l’IA'), h('div', { class: 'panel flush' }, ids.map(id => h('div', { class: 'cell', style: 'align-items:flex-start' }, h('span', { class: 'lbl' }, c[id].question, h('small', null, 'Ta réponse : ' + c[id].reponse + ' · utilisée pour : ' + c[id].module))))), h('p', { class: 'foot muted', style: 'margin:0 16px' }, 'Ces réponses sont envoyées à l’IA à chaque génération ou adaptation.'));
  }

  // ------------------------------------------------------------ Activités (business)
  async function chercherBusiness(d) {
    const { put, toast } = U(), p = d.p;
    const w = attente('Recherche d’activités', 'L’IA analyse tes compétences, ton capital, ton matériel, ton temps et tes contraintes pour proposer 3 activités, au-delà du catalogue de Cap.');
    const r = await IA().business(p, { reco: d.business, registre: Mx().REGISTRE }, { signal: w.signal });
    if (w.signal.aborted) return;
    w.close();
    if (!r.ok) { echec(r, 'Le classement calculé par Cap reste disponible.'); return; }
    if (r.attente) { avantDeCreer(r, 'Avant de te proposer des activités'); return; }
    try { await put('opportunites', 'op' + Date.now().toString(36), { date: new Date().toISOString(), modele: r.modele, transport: r.transport, mode: r.mode, entrees: K().entrees(p, CHAMPS_BUSINESS), opportunites: r.opportunites, erreurs: r.erreurs || [], essais: r.essais, questions: r.questions || [], analyseProfil: r.analyseProfil || null }); }
    catch (e) { toast('Échec de l’enregistrement, réessaie'); return; }
    if (window.CapSon) window.CapSon.jouer('valider');
    if (r.questions && r.questions.length) U().sheet('L’IA aimerait savoir', [questionsBloc(r.questions)], { focus: false });
  }
  function businessPanel(d) {
    const { h, section, eur, saveProfil, toast, dayId } = U(), B = window.CapBusiness, out = [];
    const dispo = IA() && IA().dispo(), op = d.opIA;
    const btn = h('button', { class: 'btn small', type: 'button', disabled: dispo ? null : true, onclick: () => chercherBusiness(d) }, op ? 'Relancer la recherche IA' : 'Chercher 3 activités avec l’IA');
    if (!op && !dispo) return out;
    if (!op) { out.push(section('Recherche par IA', 'L’IA peut proposer des activités hors du catalogue de Cap. Les chiffres (budget, scénarios, plan) restent calculés par Cap.', btn)); return out; }
    const ch = K().changements(op.entrees, K().entrees(d.p, CHAMPS_BUSINESS));
    const modeTxt = op.mode === 'web' ? 'avec recherche web : faits sourcés' : 'sans recherche web : prix, demande et concurrence sont des estimations du modèle, non vérifiées';
    out.push(section('Propositions de l’IA', 'Générées le ' + fmtDate(op.date) + (op.modele ? ' (' + op.modele + ')' : '') + ', ' + modeTxt + '. Statut et budget recalculés par Cap avec tes réponses actuelles.',
      op.analyseProfil ? h('div', { class: 'note' }, h('b', null, 'Analyse de ton profil : '), op.analyseProfil) : null,
      ch.length ? h('div', { class: 'alert warn' }, U().icon('alert'), h('div', null, h('p', null, 'Tes réponses ont changé depuis cette recherche : ' + ch.map(c => (LIB[c.champ] || c.champ) + ' ' + val(c.avant) + ' → ' + val(c.apres)).join(' · ') + '.'))) : null,
      op.opportunites.map(m0 => {
        const ev = B.evaluer(m0, d.p), choisi = d.p.businessChoisi === 'ia' && d.p.businessIA && d.p.businessIA.id === m0.id;
        const pl = ev.statut === 'compatible' ? B.plan(m0, d.p, []) : null;
        return h('div', { class: 'panel', style: 'display:flex;flex-direction:column;gap:8px;margin-bottom:12px' },
          h('div', { style: 'display:flex;justify-content:space-between;gap:10px;align-items:baseline' }, h('h3', { style: 'margin:0;font-size:17px' }, m0.nom), h('span', { class: 'chip ' + (ev.statut === 'compatible' ? 'good' : 'warn') }, { compatible: 'Compatible', non_financable: 'Non finançable', rejete: 'Écartée' }[ev.statut])),
          h('p', { class: 'sub', style: 'margin:0' }, m0.client + '. ' + m0.probleme), h('p', { class: 'foot', style: 'margin:0' }, 'Offre : ' + m0.offre),
          m0.pourquoiToi ? h('p', { class: 'foot muted', style: 'margin:0' }, 'Pourquoi toi : ' + m0.pourquoiToi) : null,
          m0.tachesIA ? h('p', { class: 'foot muted', style: 'margin:0' }, m0.tachesIA.length + ' tâches de lancement propres à cette activité, placées par Cap dans ton calendrier selon tes ' + (d.p.heuresProjet || 0) + ' h par semaine.') : null,
          ev.raisons.length ? h('p', { class: 'foot', style: 'margin:0;color:var(--warn,#B25000)' }, ev.raisons.join(' ')) : null,
          h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', null, eur(ev.budget)), h('span', null, 'Budget de départ (calcul Cap)')), h('div', { class: 'stat' }, h('b', null, pl ? eur(pl.scenarios.median.mois[5].net) : '—'), h('span', null, 'Net au 6e mois, scénario médian (calcul Cap)'))),
          m0.faits.length ? h('details', null, h('summary', { class: 'foot' }, m0.faits.length + ' fait(s) sourcé(s)'), h('ul', { class: 'calc' }, m0.faits.map(f => h('li', { class: 'foot' }, f.texte + ' — ', h('a', { href: f.source.url, target: '_blank', rel: 'noopener' }, f.source.titre || f.source.url), f.source.date ? ' (' + f.source.date + ')' : '')))) : null,
          m0.hypotheses.length ? h('details', null, h('summary', { class: 'foot' }, m0.hypotheses.length + ' hypothèse(s) non vérifiée(s)'), h('ul', { class: 'calc' }, m0.hypotheses.map(x => h('li', { class: 'foot' }, x)))) : null,
          h('button', { class: 'btn small' + (choisi ? ' secondary' : ''), type: 'button', disabled: choisi || ev.statut !== 'compatible' ? true : null, onclick: async () => { try { await saveProfil({ businessChoisi: 'ia', businessIA: m0, debutProjet: dayId() }); toast('Activité choisie : plan calculé par Cap'); } catch (e) { toast('Échec, réessaie'); } } }, choisi ? 'Activité choisie' : ev.statut === 'compatible' ? 'Choisir cette activité' : 'Non disponible'));
      }), op.erreurs && op.erreurs.length ? h('p', { class: 'foot muted' }, 'Écarté par les vérifications : ' + op.erreurs.join(' ')) : null, btn));
    return out;
  }
  window.CapIAUI = { programmePanel, genererProgramme, pourquoi, demanderQuestions, questionsBloc, complementsSection, businessPanel, chercherBusiness };
})();
