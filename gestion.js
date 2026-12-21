'use strict';
// ===== Modifier / Supprimer une recette (PWA) =====
// Chargé APRÈS app.js et maquette.js, AVANT ajout.js, favori.js et PhotoRecette.js.
// Crée le bouton « Modifier / Supprimer ▾ » dans la barre de la page recette,
// l'écran de modification et la suppression. Il faut une connexion et un accès en écriture.
(function () {
  Object.assign(source, {
    preparer(id) { return this.demander('preparer', { id: id }); },
    modifier(donnees) { return this.demander('modifier', { donnees: donnees }); },
    supprimer(id) { return this.demander('supprimer', { id: id }); }
  });

  let occupe = false;
  let modif = null; // { recette, empreinte, initial }
  const enLigne = () => navigator.onLine && configure();

  async function actualiserListe() {
    const liste = await source.liste();
    await ecrire('divers', 'liste', liste);
    appliquerListe(liste);
    await nettoyer();
  }

  // ---------- Bouton et menu dans la barre de la page recette ----------
  const zone = creer('div', 'zone-gestion');
  const declencheur = creerBouton('bouton principal', 'Modifier / Supprimer ▾', () => {
    menu.hidden = !menu.hidden;
    declencheur.setAttribute('aria-expanded', String(!menu.hidden));
  });
  declencheur.id = 'btn-gestion';
  declencheur.setAttribute('aria-expanded', 'false');

  const menu = creer('div', 'menu');
  menu.id = 'menu-gestion';
  menu.hidden = true;
  const fermerMenuGestion = () => {
    menu.hidden = true;
    declencheur.setAttribute('aria-expanded', 'false');
  };
  const btnModifier = creerBouton('', 'Modifier (texte, rubriques, note)', () => { fermerMenuGestion(); ouvrirModification(); });
  const btnSupprimer = creerBouton('danger', 'Supprimer la recette…', () => { fermerMenuGestion(); supprimer(); });
  menu.append(btnModifier, creer('hr'), btnSupprimer);
  zone.append(declencheur, menu);

  // Le bouton « Exporter » et la zone de gestion vont ensemble, à droite de la barre.
  const exporter = $('btn-exporter');
  const groupe = creer('div', 'groupe');
  exporter.before(groupe);
  groupe.append(exporter, zone);

  document.addEventListener('click', (e) => { if (!e.target.closest('.zone-gestion')) fermerMenuGestion(); });

  // ---------- Écran « Modifier la recette » ----------
  const ecran = creer('main');
  ecran.id = 'ecran-modif';
  ecran.hidden = true;
  const panneau = creer('div', 'panneau');
  const msg = creer('p', 'message');
  msg.setAttribute('role', 'status');
  msg.hidden = true;
  const message = (texte) => { msg.textContent = texte || ''; msg.hidden = !texte; };

  const mTitre = creer('input');
  mTitre.type = 'text';
  mTitre.maxLength = 150;
  const mRubriques = creer('div', 'cases');
  const mTexte = creer('textarea');
  mTexte.rows = 22;
  const mNote = creer('textarea');
  mNote.rows = 4;
  mNote.maxLength = 2000;
  mNote.placeholder = 'Ex. : sucre réduit à 80 g, encore meilleur.';

  const avec = (libelle, element) => {
    const e = creer('label', '', libelle + ' ');
    e.append(element);
    return e;
  };
  const fieldset = creer('fieldset');
  fieldset.append(creer('legend', '', 'Rubriques (au moins une)'), mRubriques);

  const formulaire = creer('div');
  formulaire.hidden = true;
  formulaire.append(
    avec('Titre', mTitre),
    fieldset,
    avec('Texte de la recette (une ligne par paragraphe du fichier Word)', mTexte),
    creer('p', 'aide', 'Garde les lignes « Ingrédients : » et « Préparation : ». Le signe ↵ représente un retour à la ligne à l’intérieur d’un paragraphe, et ⇥ une tabulation.'),
    avec('Ma note (facultatif)', mNote)
  );

  const btnAnnuler = creerBouton('bouton doux', 'Annuler', annuler);
  const btnEnregistrer = creerBouton('bouton principal', 'Enregistrer les modifications', enregistrer);
  btnEnregistrer.hidden = true;
  const pied = creer('div', 'barre fin');
  pied.append(btnAnnuler, btnEnregistrer);

  panneau.append(creer('h1', '', 'Modifier la recette'), msg, formulaire, pied);
  ecran.append(panneau);
  document.body.append(ecran);
  if (!ECRANS.includes('modif')) ECRANS.push('modif');

  function dessinerCases(cochees) {
    mRubriques.replaceChildren(...RUBRIQUES.map((nom) => {
      const etiquette = creer('label', 'case');
      const coche = creer('input');
      coche.type = 'checkbox';
      coche.value = nom;
      coche.checked = cochees.includes(nom);
      etiquette.append(coche, creer('span', '', nom));
      return etiquette;
    }));
  }
  const rubriquesCochees = () => [...mRubriques.querySelectorAll('input:checked')].map((c) => c.value);
  const etatFormulaire = () => JSON.stringify([mTitre.value, rubriquesCochees(), mTexte.value, mNote.value]);

  function bloquer(valeur) {
    occupe = valeur;
    btnEnregistrer.disabled = valeur;
    btnAnnuler.disabled = valeur;
  }

  async function ouvrirModification() {
    if (occupe || !recetteCourante) return;
    if (!configure()) return alert('Enregistre d’abord l’accès dans les paramètres.');
    const recette = recetteCourante;
    modif = null;
    formulaire.hidden = true;
    btnEnregistrer.hidden = true;
    message('Lecture du fichier…');
    afficherEcran('modif');
    bloquer(true);
    try {
      const contenu = await source.preparer(recette.id);
      mTitre.value = decouperNom(recette.nom).sous ? recette.nom : recette.nom;
      dessinerCases(recette.rubriques);
      mTexte.value = contenu.texte;
      mNote.value = contenu.note || '';
      modif = { recette: recette, empreinte: contenu.empreinte, initial: etatFormulaire() };
      formulaire.hidden = false;
      btnEnregistrer.hidden = false;
      message();
    } catch (e) {
      message('Lecture impossible : ' + e.message);
    } finally {
      bloquer(false);
    }
  }

  async function enregistrer() {
    if (occupe || !modif) return;
    const recette = modif.recette;
    const rubriques = rubriquesCochees();
    if (!mTitre.value.trim()) return message('Le titre est obligatoire.');
    if (!rubriques.length) return message('Choisis au moins une rubrique.');
    if (!configure()) return message('Enregistre d’abord l’accès dans les paramètres.');
    window.scrollTo(0, 0);
    message(navigator.onLine ? 'Enregistrement dans Drive…' : 'Enregistrement sur l’appareil…');
    bloquer(true);
    try {
      await source.modifier({
        id: recette.id, titre: mTitre.value, rubriques: rubriques,
        texte: mTexte.value, note: mNote.value, empreinte: modif.empreinte
      });
    } catch (e) {
      bloquer(false); // le texte saisi reste dans le formulaire
      return message('Échec : ' + e.message);
    }
    modif = null;
    await actualiserListe().catch((e) => console.warn(e));
    bloquer(false);
    message();
    const maj = RECETTES.find((r) => r.id === recette.id);
    if (maj) ouvrirRecette(maj);
    else { dessinerAccueil(); afficherEcran('accueil'); }
  }

  function annuler() {
    if (occupe) return;
    if (modif && etatFormulaire() !== modif.initial && !confirm('Abandonner les modifications ?')) return;
    modif = null;
    message();
    afficherEcran('recette');
  }

  // ---------- Suppression ----------
  async function supprimer() {
    if (occupe || !recetteCourante) return;
    if (!enLigne()) return alert('Supprimer une recette demande une connexion.');
    const recette = recetteCourante;
    if (!confirm('Supprimer « ' + recette.nom + ' » ?\n\nLe fichier et ses raccourcis iront dans la corbeille de Drive, où ils restent récupérables 30 jours.')) return;
    occupe = true;
    declencheur.disabled = true;
    try {
      await source.supprimer(recette.id);
      preferences.historique = preferences.historique.filter((id) => id !== recette.id);
      sauverPreferences();
      recetteCourante = null;
      await actualiserListe().catch((e) => console.warn(e));
      choisir('Toutes');
      afficherEcran('accueil');
    } catch (e) {
      alert('Suppression impossible : ' + e.message);
    } finally {
      occupe = false;
      declencheur.disabled = false;
    }
  }

  // Le menu se referme quand on ouvre une autre recette.
  const ouvrirRecetteAvant = ouvrirRecette;
  ouvrirRecette = function (recette) {
    fermerMenuGestion();
    return ouvrirRecetteAvant(recette);
  };
})();
