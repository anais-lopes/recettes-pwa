'use strict';
// ===== Modifier / supprimer une recette (PWA) =====
// Chargé APRÈS app.js, maquette.js et retouches.js. Il crée lui-même ses éléments
// (menu, écran de modification, fenêtre de suppression) : index.html n'a pas à changer.
// Rien n'est modifié hors ligne : il faut une connexion.
(function () {
  // ---------- Nouvelles demandes à la source ----------
  Object.assign(source, {
    suggerer(message) { return this.demander('suggerer', { message: message }); },
    preparer(id) { return this.demander('preparer', { id: id }); },
    modifier(donnees) { return this.demander('modifier', { donnees: donnees }); },
    supprimer(id) { return this.demander('supprimer', { id: id }); }
  });

  let occupe = false;
  let modif = null;          // { recette, empreinte, initial }
  let recetteASupprimer = null;

  const enLigne = () => navigator.onLine && configure();
  const message = (el, texte) => { el.textContent = texte || ''; el.hidden = !texte; };

  // Recharge la liste depuis la source (après une modification ou une suppression).
  async function actualiserListe() {
    const liste = await source.liste();
    await ecrire('divers', 'liste', liste);
    appliquerListe(liste);
    await nettoyer();
  }

  // ---------- Cases de rubriques ----------
  function dessinerCases(conteneur, cochees) {
    conteneur.replaceChildren(...RUBRIQUES.map((nom) => {
      const etiquette = creer('label', 'case');
      const coche = creer('input');
      coche.type = 'checkbox';
      coche.value = nom;
      coche.checked = cochees.includes(nom);
      etiquette.append(coche, creer('span', '', nom));
      return etiquette;
    }));
  }
  const cochees = (conteneur) => [...conteneur.querySelectorAll('input:checked')].map((c) => c.value);

  // ---------- Menu « Modifier / Supprimer » sur la page recette ----------
  const barre = document.querySelector('#ecran-recette > .barre');
  const zone = creer('div', 'zone-gestion');
  const menu = creer('div', 'menu');
  menu.hidden = true;
  const btnGestion = creerBouton('bouton principal', 'Modifier / Supprimer ▾', () => {
    menu.hidden = !menu.hidden;
    btnGestion.setAttribute('aria-expanded', String(!menu.hidden));
  });
  btnGestion.setAttribute('aria-expanded', 'false');
  const fermerMenu_ = () => {
    menu.hidden = true;
    btnGestion.setAttribute('aria-expanded', 'false');
  };
  menu.append(
    creerBouton('', 'Modifier (texte, rubriques, note)', () => { fermerMenu_(); ouvrirModification(); }),
    creer('hr'),
    creerBouton('danger', 'Supprimer la recette…', () => { fermerMenu_(); ouvrirSuppression(); })
  );
  zone.append(btnGestion, menu);
  const groupe = creer('div', 'groupe');
  barre.append(groupe);
  groupe.append($('btn-exporter'), zone);
  document.addEventListener('click', (e) => { if (!e.target.closest('.zone-gestion')) fermerMenu_(); });

  // ---------- Écran « Modifier la recette » ----------
  const ecran = creer('main');
  ecran.id = 'ecran-modif';
  ecran.hidden = true;
  const panneau = creer('div', 'panneau');
  const messageModif = creer('p', 'message');
  messageModif.setAttribute('role', 'status');
  messageModif.hidden = true;
  const formulaire = creer('div');
  formulaire.hidden = true;

  const champTitre = creer('input');
  champTitre.type = 'text';
  champTitre.maxLength = 150;
  const etiqTitre = creer('label', '', 'Titre');
  etiqTitre.append(champTitre);

  const casesM = creer('div', 'cases');
  const fieldset = creer('fieldset');
  fieldset.append(creer('legend', '', 'Rubriques (au moins une)'), casesM);

  const champTexte = creer('textarea');
  champTexte.rows = 20;
  const etiqTexte = creer('label', '', 'Texte de la recette (une ligne par paragraphe du fichier Word)');
  etiqTexte.append(champTexte);
  const aide = creer('p', 'aide', 'Garde les lignes « Ingrédients : » et « Préparation : ». Le signe ↵ représente un retour à la ligne dans un paragraphe, et ⇥ une tabulation.');

  const champNote = creer('textarea');
  champNote.rows = 4;
  champNote.maxLength = 2000;
  champNote.placeholder = 'Ex. : sucre réduit à 80 g, encore meilleur.';
  const etiqNote = creer('label', '', 'Ma note (facultatif)');
  etiqNote.append(champNote);

  formulaire.append(etiqTitre, fieldset, etiqTexte, aide, etiqNote);

  const btnAnnuler = creerBouton('bouton doux', 'Annuler', annulerModification);
  const btnEnregistrer = creerBouton('bouton principal', 'Enregistrer les modifications', enregistrerModification);
  btnEnregistrer.hidden = true;
  const pied = creer('div', 'barre fin');
  pied.append(btnAnnuler, btnEnregistrer);

  panneau.append(creer('h1', '', 'Modifier la recette'), messageModif, formulaire, pied);
  ecran.append(panneau);
  document.body.append(ecran);
  if (!ECRANS.includes('modif')) ECRANS.push('modif');

  const etatFormulaire = () => JSON.stringify([champTitre.value, cochees(casesM), champTexte.value, champNote.value]);
  const bloquer = (valeur) => { btnAnnuler.disabled = valeur; btnEnregistrer.disabled = valeur; };

  async function ouvrirModification() {
    if (occupe || !recetteCourante) return;
    if (!enLigne()) return alert('Modifier une recette demande une connexion.');
    const recette = recetteCourante;
    modif = null;
    formulaire.hidden = true;
    btnEnregistrer.hidden = true;
    message(messageModif, 'Lecture du fichier…');
    afficherEcran('modif');
    occupe = true;
    try {
      const contenu = await source.preparer(recette.id);
      champTitre.value = recette.nom;
      dessinerCases(casesM, recette.rubriques);
      champTexte.value = contenu.texte;
      champNote.value = contenu.note || '';
      modif = { recette: recette, empreinte: contenu.empreinte, initial: etatFormulaire() };
      formulaire.hidden = false;
      btnEnregistrer.hidden = false;
      message(messageModif);
    } catch (e) {
      message(messageModif, 'Modification impossible : ' + e.message);
    } finally {
      occupe = false;
    }
  }

  function annulerModification() {
    if (occupe) return;
    if (modif && etatFormulaire() !== modif.initial && !confirm('Abandonner les modifications ?')) return;
    const recette = modif ? modif.recette : recetteCourante;
    modif = null;
    if (recette) ouvrirRecette(recette);
    else { dessinerAccueil(); afficherEcran('accueil'); }
  }

  async function enregistrerModification() {
    if (!modif || occupe) return;
    const choix = cochees(casesM);
    if (!champTitre.value.trim()) return message(messageModif, 'Le titre est obligatoire.');
    if (!choix.length) return message(messageModif, 'Choisis au moins une rubrique.');
    if (!enLigne()) return message(messageModif, 'Pas de connexion : réessaie plus tard (ton texte reste ici).');
    occupe = true;
    bloquer(true);
    message(messageModif, 'Enregistrement dans Drive…');
    window.scrollTo(0, 0);
    const id = modif.recette.id;
    try {
      await source.modifier({
        id: id, titre: champTitre.value, rubriques: choix,
        texte: champTexte.value, note: champNote.value, empreinte: modif.empreinte
      });
    } catch (e) {
      occupe = false;
      bloquer(false);
      message(messageModif, 'Échec : ' + e.message);
      return;
    }
    // Enregistré : on met à jour l'appareil, puis on rouvre la recette.
    modif = null;
    await effacer('textes', id).catch(() => {}); // sera relu sur la source
    await actualiserListe().catch((e) => console.warn(e));
    occupe = false;
    bloquer(false);
    message(messageModif);
    const maj = RECETTES.find((r) => r.id === id);
    if (maj) ouvrirRecette(maj);
    else { dessinerAccueil(); afficherEcran('accueil'); }
  }

  // ---------- Fenêtre de suppression ----------
  const fenetre = creer('dialog');
  fenetre.id = 'fenetre-supprimer';
  const nomSuppr = creer('strong');
  const messageSuppr = creer('p', 'message');
  messageSuppr.setAttribute('role', 'status');
  messageSuppr.hidden = true;
  const btnGarder = creerBouton('bouton principal', 'Garder la recette', () => fenetre.close());
  btnGarder.autofocus = true;
  const btnConfirmer = creerBouton('bouton danger-plein', 'Mettre à la corbeille', confirmerSuppression);
  const piedSuppr = creer('div', 'barre fin');
  piedSuppr.append(btnGarder, btnConfirmer);
  const p1 = creer('p');
  p1.append(nomSuppr);
  fenetre.append(
    creer('h2', '', 'Supprimer cette recette ?'), p1,
    creer('p', '', 'Le fichier et ses raccourcis iront dans la corbeille de Drive, où ils restent récupérables 30 jours.'),
    messageSuppr, piedSuppr
  );
  document.body.append(fenetre);
  // Échap ne ferme pas la fenêtre pendant l'envoi.
  fenetre.addEventListener('cancel', (e) => { if (occupe) e.preventDefault(); });

  function ouvrirSuppression() {
    if (occupe || !recetteCourante) return;
    if (!enLigne()) return alert('Supprimer une recette demande une connexion.');
    recetteASupprimer = recetteCourante;
    nomSuppr.textContent = recetteASupprimer.nom;
    message(messageSuppr);
    fenetre.showModal();
    btnGarder.focus();
  }

  async function confirmerSuppression() {
    const recette = recetteASupprimer;
    if (!recette || occupe) return;
    if (!enLigne()) return message(messageSuppr, 'Pas de connexion.');
    occupe = true;
    btnGarder.disabled = true;
    btnConfirmer.disabled = true;
    message(messageSuppr, 'Suppression…');
    try {
      await source.supprimer(recette.id);
    } catch (e) {
      occupe = false;
      btnGarder.disabled = false;
      btnConfirmer.disabled = false;
      message(messageSuppr, 'Échec : ' + e.message);
      return;
    }
    // Nettoyage immédiat sur l'appareil.
    const id = recette.id;
    RECETTES = RECETTES.filter((r) => r.id !== id);
    preferences.historique = preferences.historique.filter((x) => x !== id);
    sauverPreferences();
    await effacer('textes', id).catch(() => {});
    await effacer('photos', id).catch(() => {});
    try {
      const liste = await lire('divers', 'liste');
      if (liste) {
        liste.recettes = liste.recettes.filter((r) => r.id !== id);
        await ecrire('divers', 'liste', liste);
      }
    } catch (e) {
      console.warn(e);
    }
    recetteASupprimer = null;
    recetteCourante = null;
    occupe = false;
    btnGarder.disabled = false;
    btnConfirmer.disabled = false;
    fenetre.close();
    dessinerAccueil();
    afficherEcran('accueil');
    actualiserListe().then(() => dessinerAccueil()).catch((e) => console.warn(e));
  }

  // ---------- Suggestions : bouton rond en bas à droite + fenêtre de message ----------
  const MAX_SUGGESTION = 2000;
  let envoiSuggestion = false;

  const btnSuggestion = creer('button');
  btnSuggestion.id = 'btn-suggestion';
  btnSuggestion.type = 'button';
  btnSuggestion.setAttribute('aria-label', 'Envoyer une suggestion');
  // Dessin fixe : aucun texte de recette ne passe par innerHTML.
  btnSuggestion.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
  document.body.append(btnSuggestion);

  const fenetreSugg = creer('dialog');
  fenetreSugg.id = 'fenetre-suggestion';
  const champSugg = creer('textarea');
  champSugg.rows = 6;
  champSugg.maxLength = MAX_SUGGESTION;
  champSugg.placeholder = 'Une idée, un bug, une recette à ajouter…';
  const etiqSugg = creer('label', '', 'Ton message');
  etiqSugg.append(champSugg);
  const messageSugg = creer('p', 'message');
  messageSugg.setAttribute('role', 'status');
  messageSugg.hidden = true;
  const btnAnnulerSugg = creerBouton('bouton doux', 'Fermer', () => fenetreSugg.close());
  const btnEnvoyerSugg = creerBouton('bouton principal', 'Envoyer', envoyerSuggestion);
  const piedSugg = creer('div', 'barre fin');
  piedSugg.append(btnAnnulerSugg, btnEnvoyerSugg);
  fenetreSugg.append(creer('h2', '', 'Une suggestion ?'), etiqSugg, messageSugg, piedSugg);
  document.body.append(fenetreSugg);

  btnSuggestion.addEventListener('click', () => {
    message(messageSugg);
    fenetreSugg.showModal();
    champSugg.focus();
  });
  // Échap ne ferme pas la fenêtre pendant l'envoi.
  fenetreSugg.addEventListener('cancel', (e) => { if (envoiSuggestion) e.preventDefault(); });
  fenetreSugg.addEventListener('close', () => message(messageSugg));

  async function envoyerSuggestion() {
    if (envoiSuggestion) return;
    const texte = champSugg.value.trim();
    if (!texte) return message(messageSugg, 'Écris d’abord ton message.');
    if (!enLigne()) return message(messageSugg, 'Pas de connexion : ton message reste ici, réessaie plus tard.');
    envoiSuggestion = true;
    btnEnvoyerSugg.disabled = true;
    btnAnnulerSugg.disabled = true;
    message(messageSugg, 'Envoi…');
    try {
      await source.suggerer(texte);
      champSugg.value = '';
      message(messageSugg, 'Merci ! Ton message est envoyé.');
      setTimeout(() => { if (fenetreSugg.open) fenetreSugg.close(); }, 1500);
    } catch (e) {
      message(messageSugg, 'Échec : ' + e.message);
    } finally {
      envoiSuggestion = false;
      btnEnvoyerSugg.disabled = false;
      btnAnnulerSugg.disabled = false;
    }
  }
})();
