// ===== Style « maquette » : menu latéral, accueil, Voir tout, minuteur, mode cuisine =====
// Chargé APRÈS app.js, AVANT gestion.js, ajout.js et favori.js.
// Un numéro au début du nom d'une rubrique (« 2 - Plats ») sert à l'ordre : on le cache à l'affichage.
const sansNumero = (nom) => String(nom).replace(/^\s*\d+(?:\s*[-–—.):]\s*|\s+)/, '').trim() || String(nom);
(function () {
  const PWA = typeof RECETTES !== 'undefined';
  const PAR_PAGE = 60;
  let limite = PAR_PAGE;
  let sonnait = false;

  // ---------- Les différences entre les deux applis ----------
  const toutesLesRecettes = () => (PWA ? RECETTES : ouvertes);
  const idsConsultees = () => (PWA ? preferences.historique : historique);
  const favorites = () => (typeof epinglees === 'function' ? epinglees() : epinglees);
  function fixerFavorites(liste) {
    if (PWA) {
      preferences.epinglees = liste;
      sauverPreferences();
    } else {
      epinglees = liste;
      sauver();
    }
  }
  const contenuLu = () => (PWA ? contenuCourant : (recetteCourante && recetteCourante.lue ? recetteCourante : null));
  const consultees = () => {
    const parId = new Map(toutesLesRecettes().map((r) => [r.id, r]));
    return idsConsultees().map((id) => parId.get(id)).filter(Boolean);
  };
  const texteCherche = () => $('recherche').value.trim();
  const visible = (nom) => Boolean($('ecran-' + nom)) && !$('ecran-' + nom).hidden;

  // ---------- Dessins (fixes : aucun texte de recette ne passe par innerHTML) ----------
  const DESSINS = {
    accueil: '<path d="M3 11l9-8 9 8M5 10v11h5v-6h4v6h5V10"/>',
    recherche: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
    favoris: '<path d="M12 20S3 14.5 3 8.5C3 5.5 5.3 4 7.5 4c2 0 3.5 1.2 4.5 2.8C13 5.2 14.5 4 16.5 4 18.7 4 21 5.5 21 8.5 21 14.5 12 20 12 20z"/>',
    historique: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
    ajouter: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    atester: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9"/>',
    utile: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    reglages: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    rubrique: '<path d="M4 4v6a3 3 0 006 0V4M7 4v16M17 4c-2 2-3 5-3 8h3v8"/>',
    chrono: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 3h5M12 3v3"/>'  };
  function dessin(cle, classe) {
    const cadre = creer('span');
    cadre.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + DESSINS[cle] + '</svg>';
    const svg = cadre.firstChild;
    if (classe) svg.setAttribute('class', classe);
    return svg;
  }

  document.body.classList.add('mq');

  // ---------- 1. Menu latéral ----------
  const menuLateral = creer('nav');
  menuLateral.id = 'mq-menu';
  menuLateral.setAttribute('aria-label', 'Menu principal');
  const entete = document.querySelector('#ecran-accueil .barre-haut');
  const ancienAccueil = $('btn-accueil');
  const zoneAncienMenu = $('btn-menu').closest('.zone-menu');
  const minuteurBouton = $('btn-minuteur');

  function entree(cle, nom, action) {
    const bouton = creerBouton('', '', action);
    bouton.append(dessin(cle), creer('span', '', nom));
    bouton.dataset.entree = cle;
    return bouton;
  }

  // Évite de perdre une modification en cours en touchant le menu.
  function peutQuitter() {
    if (!PWA && typeof gestionOccupee !== 'undefined' && gestionOccupee) return false;
    if (visible('modif') && !confirm('Quitter la modification sans enregistrer ?')) return false;
    if (visible('ajout') && typeof abandonnerLecture === 'function') abandonnerLecture();
    return true;
  }

  function allerA(rubrique) {
    limite = PAR_PAGE;
    delete document.body.dataset.filtres; // les autres rubriques ne restent pas ouvertes
    choisir(rubrique);
    afficherEcran('accueil');
  }

  menuLateral.append(
    entree('accueil', 'Accueil', () => allerA('Toutes')),
    entree('favoris', 'Favoris', () => allerA('Favoris')),
    entree('historique', 'Historique', () => allerA('Historique')),
    entree('atester', 'À tester', () => {
      const rubrique = RUBRIQUES.find(estATester);
      if (rubrique) allerA(rubrique);
      else alert('Aucune rubrique « À tester » pour le moment.');
    })
  );

  // Tes boutons existants sont déplacés : ils gardent leur action.
  [['btn-ajouter', 'ajouter', 'Ajouter'], ['btn-utile', 'utile', 'Utile'], ['btn-reglages', 'reglages', 'Réglages']]
    .forEach(([id, cle, nom]) => {
      const bouton = $(id);
      if (!bouton) return;
      bouton.className = '';
      bouton.replaceChildren(dessin(cle), creer('span', '', nom));
      bouton.dataset.entree = cle;
      menuLateral.append(bouton);
    });
  menuLateral.addEventListener('click', (e) => {
    if (e.target.closest('button') && !peutQuitter()) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    // Chaque entrée du menu repart avec une recherche vide.
    if (e.target.closest('button')) $('recherche').value = '';
    // Chaque entrée du menu repart sans les rubriques ; le bouton filtre peut les rouvrir.
    delete document.body.dataset.filtres;
  }, true);
  document.body.append(menuLateral);
  // ---------- 2. Accueil ----------
  const bulle = $('recherche').closest('.bulle-recherche');
  const corps = bulle.parentElement;
  $('recherche').placeholder = 'Rechercher une recette…';
  // Les anciens titres « Rubriques » et le menu déroulant disparaissent de l'accueil.
  Array.from(corps.querySelectorAll('.titre-orne')).forEach((t) => {
    if (!t.contains($('titre-liste'))) t.classList.add('mq-cache');
  });
  zoneAncienMenu.classList.add('mq-cache');
  ancienAccueil.classList.add('mq-cache');

  bulle.after($('ovales'));

  // ---------- Barre du haut, commune à tous les onglets : flèche retour + recherche ----------
  const tete = creer('div');
  tete.id = 'mq-tete';
  const retourTete = creerBouton('bouton contour mq-icone-bouton mq-retour-tete', '←', () => {
    if (visible('accueil')) { // page d'une rubrique, favoris, historique…
      $('recherche').value = '';
      allerA('Toutes');
      return;
    }
    // Utile, Minuteur, Paramètres : même effet que leur ancien bouton « Retour ».
    const ecran = ECRANS.find(visible);
    const ancien = ecran && document.querySelector('#ecran-' + ecran + ' .retour');
    if (ancien) ancien.click();
  });
  retourTete.setAttribute('aria-label', 'Retour');
  tete.append(retourTete, bulle);
  $('ecran-accueil').before(tete);

  // Taper dans la recherche depuis un autre onglet affiche les résultats.
  $('recherche').addEventListener('input', () => {
    if (visible('accueil')) return;
    if ((visible('ajout') && !confirm('Quitter l’ajout de recette sans enregistrer ?')) || !peutQuitter()) {
      $('recherche').value = '';
      return;
    }
    afficherEcran('accueil');
    dessinerAccueil();
  });

  const enteteListe = creer('div', 'mq-entete-liste');
  const voirTout = creerBouton('mq-lien', 'Voir tout →', () => allerA('Tout'));
  voirTout.id = 'mq-voir-tout';
  enteteListe.append($('titre-liste').closest('.titre-orne'), voirTout);

  const filtres = creer('div');
  filtres.id = 'mq-filtres';
  const puces = creer('div', 'mq-puces');
  const plusRubriques = creerBouton('mq-lien', 'Toutes les rubriques ▾', () => {
    const ouvert = puces.classList.toggle('ouvert');
    plusRubriques.textContent = ouvert ? 'Réduire les rubriques ▴' : 'Toutes les rubriques ▾';
  });
  const epingler = creerBouton('bouton doux', '', () => {
    fixerFavorites([...favorites(), selection]);
    dessinerAccueil();
  });
  epingler.id = 'mq-epingler';
  const actionsFiltres = creer('div', 'mq-actions-filtres');
  actionsFiltres.append(plusRubriques, epingler, $('btn-retirer'));
  filtres.append(puces, actionsFiltres);

  const barreTri = document.querySelector('.barre-tri');
  $('ovales').after(filtres, enteteListe);
  if (barreTri) enteteListe.after(barreTri);

  const plus = creerBouton('bouton contour', 'Afficher plus de recettes', () => {
    limite += PAR_PAGE;
    dessinerCartes();
  });
  plus.id = 'mq-plus';
  $('vide').after(plus);
  if ($('btn-photos')) plus.after($('btn-photos'));

  // Tout ce qui reste de l'ancienne barre (titre et logo) va en haut du menu.
  if (entete) {
    const liens = entete.querySelector('.barre-liens');
    if (liens) liens.classList.add('mq-cache');
    menuLateral.prepend(entete);
  }

  // Les tuiles : « Mes favoris », tes rubriques favorites, « Historique ».
  dessinerOvales = function () {
    const tuiles = ['Favoris', ...favorites(), 'Historique'].map((nom) => {
      const tuile = creerBouton('tuile', '', () => allerA(nom));
      const special = nom === 'Favoris' || nom === 'Historique';
      const src = typeof IMAGES !== 'undefined' && !special ? IMAGES[cleImage(nom)] : '';
      if (src) {
        const image = creer('img', 'icone-rubrique');
        image.src = src;
        image.alt = '';
        tuile.append(image);
      } else {
        tuile.append(dessin(nom === 'Favoris' ? 'favoris' : nom === 'Historique' ? 'historique' : 'rubrique', 'mq-icone'));
      }
      tuile.append(creer('span', '', nom === 'Favoris' ? 'Mes favoris' : nom));
      return tuile;
    });
    $('ovales').replaceChildren(...tuiles);
  };

  const recettesAfficheesBase = recettesAffichees;
  recettesAffichees = function () {
    if (!texteCherche()) {
      if (selection === 'Toutes') return consultees().slice(0, 12);
      if (selection === 'Historique') return consultees();
      if (selection === 'Tout') return trier(toutesLesRecettes()).slice(0, limite);
    }
    return recettesAfficheesBase();
  };

  const vue = () => (texteCherche() ? 'liste'
    : selection === 'Toutes' ? 'accueil'
      : selection === 'Historique' ? 'historique' : 'liste');

  function marquerMenu() {
    let actif = '';
    if (visible('accueil')) {
      actif = texteCherche() || selection === 'Tout' ? 'recherche'
        : selection === 'Toutes' ? 'accueil'
          : selection === 'Favoris' ? 'favoris'
            : selection === 'Historique' ? 'historique'
              : estATester(selection) ? 'atester' : 'recherche';
    } else if (visible('ajout')) actif = 'ajouter';
    else if (visible('utile')) actif = 'utile';
    else if (visible('reglages')) actif = 'reglages';
    menuLateral.querySelectorAll('[data-entree]').forEach((b) => b.classList.toggle('mq-actif', b.dataset.entree === actif));
  }

  function habiller() {
    document.body.dataset.vue = vue();
    // Toute page autre que l'accueil lui-même : pas de barre latérale, flèche retour.
    document.body.dataset.plein = String(selection !== 'Toutes');
    document.body.dataset.sansRubriques = String(Boolean(texteCherche()) || selection === 'Tout' || selection === 'Favoris');
    const titre = texteCherche() ? 'Résultats de la recherche'
      : selection === 'Toutes' ? 'Dernières recettes consultées'
      : selection === 'Tout' ? 'Toutes les recettes' : sansNumero(selection);    if ($('titre-liste').textContent !== titre) $('titre-liste').textContent = titre;
    puces.replaceChildren(...['Tout', 'Favoris', ...RUBRIQUES].map((nom) => {
      const active = !texteCherche() && selection === nom;
      const puce = creerBouton('mq-puce' + (active ? ' actif' : ''), nom === 'Tout' ? 'Toutes' : sansNumero(nom), () => allerA(nom));
      puce.setAttribute('aria-pressed', String(active));
      return puce;
    }));
    const estRubrique = !texteCherche() && RUBRIQUES.includes(selection);
    const dejaFavorite = favorites().includes(selection);
    const complet = favorites().length >= 4;
    epingler.hidden = !estRubrique || dejaFavorite;
    epingler.disabled = complet;
    epingler.textContent = '☆ Mettre sur l’accueil';
    $('btn-retirer').hidden = !estRubrique || !dejaFavorite;

    if (barreTri) barreTri.hidden = vue() === 'accueil' || vue() === 'historique';
    plus.hidden = !(selection === 'Tout' && !texteCherche() && toutesLesRecettes().length > limite);
    if (toutesLesRecettes().length) {
      $('vide').textContent = vue() === 'accueil' || vue() === 'historique'
        ? 'Les recettes que tu ouvres apparaîtront ici.' : 'Aucune recette à afficher.';
    }
    // Accueil : les dernières recettes consultées ne s'affichent plus (elles sont dans « Historique »).
    if (vue() === 'accueil' && toutesLesRecettes().length) $('vide').hidden = true;
    marquerMenu();
  }

  const dessinerCartesBase = dessinerCartes;
  dessinerCartes = function () {
    dessinerCartesBase();
    habiller();
  };
  const dessinerAccueilBase = dessinerAccueil;
  dessinerAccueil = function () {
    dessinerAccueilBase();
    habiller();
  };
  $('recherche').addEventListener('input', habiller);

  // ---------- 3. Page recette ----------
  const page = $('ecran-recette');
  const fiche = creer('div', 'mq-fiche');
  const colTexte = creer('div', 'mq-col-texte');
  const colPhoto = creer('div', 'mq-col-photo');
  const haut = creer('div', 'mq-haut');
  const sectionIngredients = $('liste-ingredients').closest('.ingredients');
  const sectionPreparation = $('liste-etapes').parentElement;
  sectionPreparation.classList.add('mq-preparation');
  const anciennesColonnes = page.querySelector('.colonnes');
  const cadrePhoto = $('photo-recette').parentElement;
  // Infos (durée, personnes), dates et note restent en haut, sous le nom.
  haut.append(page.querySelector('.entete-recette'), $('infos'), $('dates'), $('bloc-note'));

  const onglets = creer('div', 'mq-onglets');
  onglets.setAttribute('role', 'tablist');
  const boutonsOnglets = ['Ingrédients', 'Préparation'].map((nom, i) => {
    const bouton = creerBouton('', nom, () => montrerOnglet(i));
    bouton.setAttribute('role', 'tab');
    onglets.append(bouton);
    return bouton;
  });
  function montrerOnglet(i) {
    boutonsOnglets.forEach((b, j) => b.setAttribute('aria-selected', String(i === j)));
    sectionIngredients.hidden = i !== 0;
    sectionPreparation.hidden = i !== 1;
  }
  // Chargement ou erreur de lecture : visible quel que soit l'onglet.
  const etatLecture = $('message-recette') || creer('p', 'message');
  if (!$('message-recette')) etatLecture.hidden = true;
  colTexte.append(haut, onglets, etatLecture, sectionIngredients, sectionPreparation);

  const cuisiner = creerBouton('bouton principal', 'Commencer à cuisiner', ouvrirCuisine);
  cuisiner.id = 'mq-cuisiner';

  // ---------- 4. Minuteur dans la recette ----------
  const panneau = creer('div', 'mq-minuteur');
  const saisie = creer('div', 'mq-minuteur-saisie');
  const minutes = creer('input');
  minutes.type = 'text';
  minutes.inputMode = 'numeric';
  minutes.value = '10';
  minutes.setAttribute('aria-label', 'Durée du minuteur en minutes');
  const lancer = creerBouton('bouton principal', 'Démarrer', () => {
    const n = Number(minutes.value.trim().replace(',', '.'));
    if (!(n > 0 && n <= 99 * 60)) return alert('Entre une durée en minutes (ex. 10 ou 1,5).');
    audioPret();
    const nom = recetteCourante ? recetteCourante.nom.slice(0, 40) : 'Minuteur';
    creerInstrument('minuteur', nom, Math.round(n * 60000), $('mn-liste'));
    actionPrincipale(instruments[instruments.length - 1]);
    suivreMinuteurs();
  });
  saisie.append(creer('strong', '', 'Minuteur'), minutes, creer('span', '', 'min'), lancer);
  panneau.append(saisie);

  const listeMinuteurs = $('mn-liste');
  const placeOrigine = document.createComment('liste des minuteurs');
  listeMinuteurs.before(placeOrigine);
  minuteurBouton.className = 'bouton contour';

  colPhoto.append(cadrePhoto, cuisiner, panneau);
  fiche.append(colTexte, colPhoto);
  anciennesColonnes.before(fiche);
  anciennesColonnes.classList.add('mq-cache');
  page.querySelectorAll('.retour').forEach((b) => { b.textContent = '← Retour'; });

  function placerMinuteurs(dansPanneau) {
    if (dansPanneau) {
      panneau.append(listeMinuteurs, minuteurBouton);
    } else placeOrigine.after(listeMinuteurs);
  }
  placerMinuteurs(true);

  // Depuis l'écran détaillé, « Retour » ramène à la recette d'où l'on vient.
  let retourVers = null;
  minuteurBouton.addEventListener('click', () => { retourVers = recetteCourante; }, true);
  $('ecran-minuteur').querySelectorAll('.retour').forEach((b) => b.addEventListener('click', () => {
    const recette = retourVers;
    retourVers = null;
    if (!recette) return;
    setTimeout(() => {
      recetteCourante = recette;
      afficherEcran('recette');
    }, 0);
  }));

  const afficherEcranBase = afficherEcran;
  afficherEcran = function (nom) {
    afficherEcranBase(nom);
    if (nom === 'recette') placerMinuteurs(true);
    if (nom === 'minuteur') placerMinuteurs(false);
    marquerMenu();
    suivreMinuteurs();
  };

  const ouvrirRecetteBase = ouvrirRecette;
  ouvrirRecette = function (recette) {
    montrerOnglet(0);
    return ouvrirRecetteBase(recette);
  };

  // Apps Script écrit « Chargement… » et les erreurs parmi les étapes : on les remonte.
  if (!PWA) {
    const dessinerContenuAvant = dessinerContenu;
    dessinerContenu = function (recette, texte) {
      dessinerContenuAvant(recette, texte);
      etatLecture.textContent = texte || '';
      etatLecture.hidden = !texte;
      if (texte) $('liste-etapes').lastElementChild.remove();
    };
  }

  // Rappel flottant : seulement quand un minuteur tourne et qu'on a quitté la recette.
  const alerte = creerBouton('', '', () => {
    if (!peutQuitter()) return;
    retourVers = null;
    afficherEcran('minuteur');
  });
  alerte.id = 'mq-alerte';
  alerte.hidden = true;
  document.body.append(alerte);

  function suivreMinuteurs() {
    const actifs = instruments.filter((i) => i.genre === 'minuteur' && i.etat !== 'arret');
    const sonne = instruments.some((i) => i.etat === 'sonne');
    const reste = (i) => Math.max(0, i.duree - ecoule(i));
    const prochain = actifs.slice().sort((a, b) => reste(a) - reste(b))[0];
    const temps = prochain ? texteDuree(Math.ceil(reste(prochain) / 1000) * 1000) : '';
    alerte.hidden = !(prochain || sonne) || visible('recette') || visible('minuteur');
    alerte.textContent = sonne ? '⏰ Le minuteur sonne' : '⏱ ' + temps;
    alerte.classList.toggle('sonne', sonne);
    cTemps.textContent = temps;
    cChrono.classList.toggle('sonne', sonne);
    // Quand un minuteur se met à sonner, la bande s'ouvre pour pouvoir l'arrêter.
    if (sonne && !sonnait && cuisine.open) bandeMinuteur(true);
    sonnait = sonne;
  }

  const cuisine = creer('dialog');
  cuisine.id = 'mq-cuisine';
  const cTete = creer('div', 'mq-c-tete');
  const fermer = creerBouton('mq-c-fermer', '×', () => cuisine.close());
  fermer.setAttribute('aria-label', 'Quitter le mode cuisine');
  const cTitre = creer('h2');
  // Une case vide à gauche garde le titre centré, la croix est à droite.
  cTete.append(creer('span'), cTitre, fermer);
  const cCorps = creer('div', 'mq-c-corps');
  const cGauche = creer('section', 'mq-c-ing');
  const repli = creer('details');
  repli.open = true;
  const cIngredients = creer('ul');
  repli.append(creer('summary', '', 'Ingrédients'), cIngredients);
  cGauche.append(repli);
  const cDroite = creer('section');
  const cEnTete = creer('div', 'mq-c-titre');
  cEnTete.append(creer('h2', '', 'Étapes'));
  const cEtapes = creer('div');
  cDroite.append(cEnTete, cEtapes);
  cCorps.append(cGauche, cDroite);

  // Minuteur : la bande reste fermée ; une petite icône chrono en bas à gauche l'ouvre.
  const cPied = creer('div', 'mq-c-pied');
  const cBarre = creer('div', 'mq-c-barre');
  const cTemps = creer('span', 'mq-c-temps');
  const cChrono = creerBouton('mq-c-chrono', '', () => bandeMinuteur(!cPied.classList.contains('ouvert')));
  cChrono.setAttribute('aria-label', 'Minuteur');
  cChrono.setAttribute('aria-expanded', 'false');
  cChrono.append(dessin('chrono'), cTemps);
  cBarre.append(cChrono);
  cuisine.append(cTete, cCorps, cPied, cBarre);
  document.body.append(cuisine);

  function bandeMinuteur(ouverte) {
    cPied.classList.toggle('ouvert', ouverte);
    cChrono.setAttribute('aria-expanded', String(ouverte));
  }

  let verrouEcran = null;

  // Empêche l'écran de s'éteindre, si l'appareil et le navigateur le permettent.
  async function garderEcranAllume() {
    try {
      if (navigator.wakeLock && cuisine.open) {
        const verrou = await navigator.wakeLock.request('screen');
        if (cuisine.open) verrouEcran = verrou;
        else verrou.release();
      }
    } catch (e) {
      console.warn('Écran non maintenu allumé : ' + e.message);
    }
  }

  function ouvrirCuisine() {
    const contenu = contenuLu();
    if (!contenu) return alert('Attends que la recette soit entièrement chargée.');
    cTitre.textContent = $('nom-recette').textContent;
    cIngredients.replaceChildren(...contenu.ingredients.map((t) => creer('li', '', t)));
    // Étapes simplement numérotées, sans case à cocher.
    cEtapes.replaceChildren(...contenu.etapes.map((t, i) => {
      const etape = creer('div', 'mq-c-etape');
      etape.append(creer('span', 'mq-c-num', String(i + 1)), creer('span', '', t));
      return etape;
    }));
    bandeMinuteur(false);
    minuteurBouton.classList.add('mq-cache');
    cPied.append(panneau);
    panneau.append(listeMinuteurs);
    cuisine.showModal();
    suivreMinuteurs();
    garderEcranAllume();
  }

  cuisine.addEventListener('close', () => {
    bandeMinuteur(false);
    minuteurBouton.classList.remove('mq-cache');
    panneau.append(minuteurBouton);
    colPhoto.append(panneau); // le minuteur revient sous la photo
    if (verrouEcran) verrouEcran.release().catch(() => {});
    verrouEcran = null;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && cuisine.open) garderEcranAllume();
  });

  setInterval(suivreMinuteurs, 500);

  // ---------- Premier affichage ----------
  const messageDepart = $('vide').textContent;
  montrerOnglet(0);
  dessinerAccueil();
  if (!toutesLesRecettes().length) $('vide').textContent = messageDepart;
})();

// ===== Retouches « maquette tablette » : à garder tout à la fin =====
(function () {
  const svg = (contenu) => {
    const c = document.createElement('span');
    c.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + contenu + '</svg>';
    return c.firstChild;
  };

  // ---------- Barre de la recette : flèche et icône de partage ----------
  document.querySelectorAll('#ecran-recette .retour').forEach((b) => {
    b.textContent = '←';
    b.setAttribute('aria-label', 'Retour');
    b.classList.add('mq-icone-bouton');
  });
  const exporter = $('btn-exporter');
  exporter.className = 'bouton contour mq-icone-bouton';
  exporter.setAttribute('aria-label', 'Exporter (PDF / image)');
  exporter.replaceChildren(svg('<path d="M12 3v12M8 7l4-4 4 4M5 12v8h14v-8"/>'));

  // ---------- Bouton « Rechercher » dans la barre de recherche ----------
  // Lance la recherche sans clavier physique : ferme le clavier de l'écran
  // et fait défiler jusqu'aux résultats. La touche Entrée fait la même chose.
  const bulle = $('recherche').closest('.bulle-recherche');
  const champRecherche = $('recherche');
  const boutonChercher = document.createElement('button');
  boutonChercher.type = 'button';
  boutonChercher.className = 'mq-chercher-btn';
  boutonChercher.textContent = 'Rechercher';
  function lancerRecherche() {
    if (!champRecherche.value.trim()) { champRecherche.focus(); return; }
    champRecherche.blur(); // ferme le clavier de l'iPad
    dessinerAccueil();
    const resultats = $('titre-liste').closest('.mq-entete-liste') || $('cartes');
    if (resultats) resultats.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  boutonChercher.addEventListener('click', lancerRecherche);
  champRecherche.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); lancerRecherche(); }
  });
  bulle.append(boutonChercher);

  // // ---------- « Idée du jour » ----------
  // const entete = $('mq-voir-tout').parentElement;
  // const idee = document.createElement('section');
  // idee.className = 'mq-idee';
  // const titreIdee = document.createElement('h2');
  // titreIdee.textContent = 'Idée du jour ✨';
  // const carteIdee = creerBouton('mq-idee-carte', '', () => {});
  // idee.append(titreIdee, carteIdee);
  // entete.before(idee);

  // let tour = 0;
  // async function majIdee() {
  //   const numero = ++tour;
  //   const accueil = selection === 'Toutes' && !$('recherche').value.trim();
  //   const liste = [...RECETTES].sort((a, b) => (a.id < b.id ? -1 : 1));
  //   idee.hidden = !accueil || !liste.length;
  //   if (idee.hidden) return;
  //   const r = liste[Math.floor(Date.now() / 86400000) % liste.length]; // change chaque jour
  //   const [photo, texte] = await Promise.all([
  //     lire('photos', r.id).catch(() => null),
  //     lire('textes', r.id).catch(() => null)
  //   ]);
  //   if (numero !== tour) return;
  //   const cle = [r.id, photo && photo.src ? 1 : 0, texte ? 1 : 0].join('|');
  //   if (carteIdee.dataset.cle === cle) return;
  //   carteIdee.dataset.cle = cle;
  //   carteIdee.onclick = () => ouvrirRecette(r);

  //   const corps = creer('span', 'mq-idee-corps');
  //   corps.append(creer('span', 'titre-carte', decouperNom(r.nom).nom));
  //   const infos = creer('span', 'infos-carte');
  //   if (texte && texte.data.temps) infos.append(creerInfo('horloge', texte.data.temps));
  //   if (texte && texte.data.personnes) infos.append(creerInfo('personne', texte.data.personnes));
  //   corps.append(infos);
  //   const image = creer('span', 'mq-idee-photo');
  //   if (photo && photo.src) mettreImage(image, photo.src);
  //   carteIdee.replaceChildren(corps, image, creer('span', 'mq-idee-fleche', '›'));
  // }

  // const dessinerCartesAvant = dessinerCartes;
  // dessinerCartes = function () {
  //   dessinerCartesAvant();
  //   majIdee();
  // };
  // majIdee();

  // ---------- Mode cuisine : Pause et « Arrêter le minuteur » ----------
  const pied = document.querySelector('.mq-c-pied');
  const actifs = () => instruments.find((i) => i.genre === 'minuteur' && i.etat !== 'arret');
  const actions = creer('div', 'mq-c-actions');
  const pause = creerBouton('bouton contour', '❚❚ Pause', () => {
    const i = actifs();
    if (i && (i.etat === 'marche' || i.etat === 'pause')) actionPrincipale(i);
  });
  const arreter = creerBouton('bouton principal', '■ Arrêter le minuteur', () => {
    const i = actifs();
    if (!i) return;
    remettre(i);
    apres(i);
  });
  actions.append(pause, arreter);
  pied.prepend(actions);
  setInterval(() => {
    const i = actifs();
    pause.textContent = i && i.etat === 'pause' ? '▶ Reprendre' : '❚❚ Pause';
  }, 400);

  // ---------- « Paramètres » avec une roue dentée ----------
  const lienReglages = document.querySelector('#mq-menu [data-entree="reglages"]');
  if (lienReglages) {
    lienReglages.querySelector('svg').replaceWith(svg('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>'));
    lienReglages.querySelector('span').textContent = 'Paramètres';
    document.querySelector('#ecran-reglages h1').textContent = 'Paramètres';
    const renommer = () => {
      const texte = $('vide').textContent;
      if (texte.includes('« Réglages »')) $('vide').textContent = texte.replace('« Réglages »', '« Paramètres »');
    };
    new MutationObserver(renommer).observe($('vide'), { childList: true });
    renommer();
  }
})();

// ===== Page recette : titre pleine largeur, photo + infos + ingrédients à gauche, (note) + préparation à droite, minuteur en bulle =====
(function () {
  const fiche = document.querySelector('.mq-fiche');
  const colTexte = fiche.querySelector('.mq-col-texte');   // devient la colonne de droite
  const colPhoto = fiche.querySelector('.mq-col-photo');   // devient la colonne de gauche
  const haut = colTexte.querySelector('.mq-haut');
  const onglets = fiche.querySelector('.mq-onglets');
  const ingredients = $('liste-ingredients').closest('.ingredients');
  const preparation = $('liste-etapes').parentElement;
  const note = $('bloc-note');
  const etat = $('message-recette');
  const panneau = fiche.querySelector('.mq-minuteur');
  const cuisiner = $('mq-cuisiner');
  const carte = $('photo-recette').parentElement;

  onglets.remove(); // plus d'onglets : tout est visible

  // En-tête sur toute la largeur : titre, dates, message de chargement.
  haut.classList.add('mq-entete-fiche');
  haut.append(etat);

  // Nombre de personnes, temps… : sous la photo.
  carte.append($('infos'));

  // Bouton « Start » : sur la ligne du titre « Préparation », presque collé au cadre des étapes.
  cuisiner.textContent = 'Start';
  cuisiner.setAttribute('aria-label', 'Commencer à cuisiner');
  const titrePreparation = preparation.querySelector('h2');
  const tetePreparation = creer('div', 'mq-prep-tete');
  tetePreparation.append(titrePreparation, cuisiner);
  preparation.prepend(tetePreparation);

  // Gauche : photo, infos, ingrédients, minuteur.
  panneau.before(ingredients);
  // Droite : la note (si elle existe) juste au-dessus de la préparation.
  colTexte.replaceChildren(note, preparation);
  fiche.prepend(colPhoto);
  fiche.prepend(haut);

  const montrerTout = () => {
    ingredients.hidden = false;
    preparation.hidden = false;
  };
  montrerTout();

  const ouvrirRecetteAvant = ouvrirRecette;
  ouvrirRecette = function (recette) {
    const suite = ouvrirRecetteAvant(recette);
    montrerTout();
    return suite;
  };

  // ---------- Minuteur : bulle ronde en bas à gauche + bandeau ----------
  const bulle = creerBouton('', '', () => bandeau(!panneau.classList.contains('ouvert-fiche')));
  bulle.id = 'mq-fab-minuteur';
  bulle.setAttribute('aria-label', 'Minuteur');
  bulle.setAttribute('aria-expanded', 'false');
  const icone = creer('span', 'mq-fab-icone');
  // Dessin fixe : aucun texte de recette ne passe par innerHTML.
  icone.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5M12 2.5v3.5"/></svg>';
  const tempsBulle = creer('span', 'mq-fab-temps');
  bulle.append(icone, tempsBulle);
  document.body.append(bulle);

  function bandeau(ouvert) {
    panneau.classList.toggle('ouvert-fiche', ouvert);
    bulle.classList.toggle('ouvert', ouvert);
    bulle.setAttribute('aria-expanded', String(ouvert));
  }

  // Le temps restant s'affiche sur la bulle tant qu'un minuteur tourne.
  setInterval(() => {
    const actifs = instruments.filter((i) => i.genre === 'minuteur' && i.etat !== 'arret');
    const sonne = instruments.some((i) => i.etat === 'sonne');
    const reste = (i) => Math.max(0, i.duree - ecoule(i));
    const prochain = actifs.slice().sort((a, b) => reste(a) - reste(b))[0];
    tempsBulle.textContent = sonne ? 'Terminé' : prochain ? texteDuree(Math.ceil(reste(prochain) / 1000) * 1000) : '';
    bulle.classList.toggle('actif', Boolean(tempsBulle.textContent));
    bulle.classList.toggle('sonne', sonne);
  }, 500);

  // Le bandeau se ferme en changeant d'écran, en ouvrant le mode cuisine, ou avec Échap.
  const afficherEcranAvant = afficherEcran;
  afficherEcran = function (nom) {
    afficherEcranAvant(nom);
    if (nom !== 'recette') bandeau(false);
  };
  cuisiner.addEventListener('click', () => bandeau(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panneau.classList.contains('ouvert-fiche')) bandeau(false);
  });
})();

// ===== Menu latéral masqué sur la page recette =====
(function () {
  const afficherEcranAvant = afficherEcran;
  afficherEcran = function (nom) {
    afficherEcranAvant(nom);
    document.body.dataset.ecran = nom; // le CSS s'en sert pour cacher le menu
  };
})();

// ===== Accueil : toutes les rubriques avec une icône ; thème dans les Paramètres ; roue dentée =====
(function () {
  // ---------- Icônes des rubriques ----------
  // Une image du dossier d'images (nom du fichier = nom de la rubrique) passe avant ces emojis.
  const EMOJIS = [
    [/a tester/, '🧪'], [/aperitif|apero/, '🥂'],
    [/entree|salade/, '🥗'], [/soupe|potage|veloute|bouillon/, '🍲'],
    [/pizza/, '🍕'], [/quiche|tarte|tourte/, '🥧'], [/pate|nouille|lasagne|spaghetti/, '🍝'],
    [/burger/, '🍔'], [/sandwich|wrap/, '🥪'], [/crepe|gaufre|pancake/, '🥞'],
    [/cookie|biscuit|sable/, '🍪'], [/anniversaire/, '🎂'], [/gateau|cake|muffin|cupcake|patisserie/, '🍰'],
    [/glace|sorbet/, '🍨'], [/chocolat/, '🍫'], [/dessert|creme|flan|mousse|entremet/, '🍮'],
    [/confiture|miel|compote/, '🍯'], [/pain|brioche|levain/, '🍞'], [/viennoiserie|petit dej|brunch/, '🥐'],
    [/volaille|poulet|dinde|canard/, '🍗'], [/viande|boeuf|porc|veau|agneau|grill|barbecue/, '🥩'],
    [/crevette|huitre|crustace|coquillage|mer/, '🦐'], [/poisson/, '🐟'],
    [/gratin|fromage|raclette|fondue/, '🧀'], [/legume/, '🥕'], [/riz|risotto/, '🍚'], [/asiat|japon|sushi|chinois|thai/, '🍣'], [/mexic|tacos/, '🌮'],
    [/oeuf|omelette/, '🥚'], [/sauce|condiment|marinade/, '🧂'],
    [/boisson|cocktail|jus|smoothie|limonade/, '🍹'],
    [/noel|fete|reveillon/, '🎄'], [/fruit|pomme/, '🍎'], [/plat|mijote|tajine|cocotte/, '🥘'],
    [/autre|divers/, '🍽️']
  ];
  const emojiPour = (nom) => {
    const t = simplifier(nom);
    const trouve = EMOJIS.find(([motif]) => motif.test(t));
    return trouve ? trouve[1] : '🍴';
  };

  // ---------- Tuiles : « Mes favoris » puis toutes les rubriques ----------
  function tuile(nom, libelle, visuel) {
    const t = creerBouton('tuile tuile-rub', '', () => {
      choisir(nom);
      afficherEcran('accueil');
    });
    t.title = sansNumero(libelle);
    t.append(visuel, creer('span', 'tuile-nom', sansNumero(libelle)));
    const gout = goutRubrique(nom);
    if (gout) t.dataset.gout = gout; // couleur : sucré ou salé
    return t;
  }

  // ---------- Sucré ou salé, d'après le nom de la rubrique ----------
  // « Mes favoris », « À tester », « Divers », boissons… : ni l'un ni l'autre (couleur neutre).
  const SUCRE = /dessert|gateau|cake|muffin|cupcake|patisserie|cookie|biscuit|sable|glace|sorbet|chocolat|creme|flan patissier|flan|mousse|entremet|confitures|miel|compote|crepe|gaufre|pancake|viennoiserie|brioche|fruit/;
  const NEUTRE = /favori|a tester|autre|divers|boisson|alcool|cocktail|jus|smoothie|limonade|cafe|the\b|petit dej|brunch|noel|fete|reveillon/;
  // Rubriques salées confirmées : elles passent avant tout le reste.
  const SALE = /blini|croque|entree|crudite|legume|accompagnement|pizza|fougasse|chausson|souffle|bouchee|terrine|rillettes|pate|cake.*chausson.*roule.*souffle/;
  function goutRubrique(nom) {
    const t = simplifier(nom);
    // Confitures et tartes / flans pâtissiers : toujours dans « Sucré ».
    if (/confiture|tartes?.*flans?|flans?.*patissier/.test(t)) return 'sucre';
    if (SALE.test(t)) return 'sale';
    if (NEUTRE.test(t)) return 'neutre'.slice(0, 0);
    return SUCRE.test(t) ? 'sucre' : 'sale';
  }

  // Pas de tuile sur l'accueil : « À tester » est dans le menu latéral, « Z-autres » est retirée.
  const masquee = (nom) => estATester(nom) || /^(z+[\s._-]*)?autres?\b/.test(simplifier(sansNumero(nom)).trim());

  // Icônes choisies pour certaines rubriques (elles remplacent l'image ou l'emoji par défaut).
  const GATEAU_CHOCOLAT = '<svg viewBox="0 0 48 48" width="1em" height="1em" aria-hidden="true">'
    + '<ellipse cx="24" cy="40" rx="22" ry="5" fill="#D9DEE4"/><ellipse cx="24" cy="39" rx="19" ry="3.6" fill="#F4F6F8"/>'
    + '<path d="M6 22 30 13l12 9v14L6 39z" fill="#7A4326"/>'
    + '<path d="M6 28.5 42 27v3.2L6 32.2z" fill="#C98B5E"/>'
    + '<path d="M42 22v14l-4 .4V22.4z" fill="#5E311B"/>'
    + '<path d="M6 22 30 13l12 9-36 1.600z" fill="#4A2414"/>'
    + '<path d="M6 22.6 42 21v4c-2 0-2 3.5-4.500 3.500s-2-3-4.500-3-2 5-5 5-2-4.500-5-4.500-2.500 3-5 3-2.500-3-5-2.800-2 4-4.500 4S6 27 6 26z" fill="#4A2414"/>'
    + '<circle cx="28" cy="13.500" r="4.600" fill="#D93A49"/><circle cx="26.500" cy="12" r="1.300" fill="#F5919B"/>'
    + '<path d="M28 9.500c0-3 2-4.500 4.500-5" stroke="#4E7A34" stroke-width="1.600" fill="none" stroke-linecap="round"/></svg>';

  // Dessins fixes pour les rubriques ci-dessous (aucun texte de recette ne passe par innerHTML).
  const dessinRub = (contenu) => {
    const s = creer('span', 'tuile-emoji tuile-dessin');
    s.innerHTML = '<svg viewBox="0 0 48 48" width="1em" height="1em" aria-hidden="true">' + contenu + '</svg>';
    return s;
  };
  // Légumes : une carotte et un brocoli.
  const LEGUMES = '<g transform="rotate(-28 15 28)">'
    + '<path d="M15 12c4 0 6 3 5.5 8L17 42c-.4 2-3.6 2-4 0L9.5 20C9 15 11 12 15 12z" fill="#F08A2E"/>'
    + '<path d="M11 22h4M12 29h4M13 36h3" stroke="#C8631A" stroke-width="1.6" stroke-linecap="round"/>'
    + '<path d="M15 12c-3-3-3-6-1-9M15 12c0-4 1-7 3-9M15 12c3-2 6-3 8-2" stroke="#4C9438" stroke-width="2.4" stroke-linecap="round" fill="none"/></g>'
    + '<path d="M30 30h8l1.5 13a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z" fill="#A5CC74"/>'
    + '<circle cx="27" cy="26" r="6.5" fill="#3F7D2E"/><circle cx="41" cy="26" r="6.5" fill="#3F7D2E"/>'
    + '<circle cx="34" cy="20" r="8" fill="#4C9438"/><circle cx="31" cy="28" r="5.5" fill="#4C9438"/><circle cx="38" cy="28" r="5.5" fill="#3F7D2E"/>';

  // Pains du monde : une baguette et une boule entaillée.
  const PAINS = '<g transform="translate(2 -4) rotate(-35 24 24)"><rect x="1" y="16" width="46" height="14" rx="7" fill="#D9A25B"/>'
    + '<path d="M11 18l3.5 10M20 18l3.5 10M29 18l3.5 10M38 18l3 10" stroke="#A8692B" stroke-width="2.2" stroke-linecap="round" fill="none"/></g>'
    + '<ellipse cx="31" cy="34" rx="14" ry="10.5" fill="#E3AE63" stroke="#B9782F" stroke-width="1.5"/>'
    + '<path d="M22 28c3 3 3 7 1 10M30 26c3 3 3 8 1 12M38 28c3 3 3 6 1 9" stroke="#A8692B" stroke-width="2.2" stroke-linecap="round" fill="none"/>';

  // Confitures : pot avec tissu, ficelle et étiquette fraise.
  const CONFITURE = '<path d="M12 19h24v2c3 2 4 5 4 8v11a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5V29c0-3 1-6 4-8z" fill="#B3263E"/>'
    + '<path d="M12 19h24v2c3 2 4 5 4 8v11a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5V29c0-3 1-6 4-8z" fill="none" stroke="#E7C9CF" stroke-width="1.5"/>'
    + '<path d="M8 7h32l4 12H4z" fill="#F6E7E0"/>'
    + '<circle cx="12" cy="13" r="1.6" fill="#D95A6A"/><circle cx="20" cy="11" r="1.6" fill="#D95A6A"/><circle cx="28" cy="13" r="1.6" fill="#D95A6A"/>'
    + '<circle cx="36" cy="11" r="1.6" fill="#D95A6A"/><circle cx="16" cy="16" r="1.6" fill="#D95A6A"/><circle cx="24" cy="16" r="1.6" fill="#D95A6A"/><circle cx="32" cy="16" r="1.6" fill="#D95A6A"/>'
    + '<path d="M6 19.5h36" stroke="#8A5A2B" stroke-width="2" stroke-linecap="round"/>'
    + '<rect x="14" y="27" width="20" height="13" rx="2" fill="#FBF3E9"/>'
    + '<path d="M24 38c-4-2-5-5-4-7h8c1 2 0 5-4 7z" fill="#D93A49"/><path d="M22 30.5l2 1.5 2-1.5" stroke="#4C9438" stroke-width="1.5" fill="none" stroke-linecap="round"/>';

  const CUPCAKE = '<path d="M12 27h24l-3 15a2 2 0 0 1-2 2H17a2 2 0 0 1-2-2z" fill="#E0A458"/>'
    + '<path d="M19 28l1 15M24 28v16M29 28l-1 15" stroke="#B9782F" stroke-width="1.5" fill="none"/>'
    + '<path d="M9 28c-1-6 3-9 7-9 0-5 4-8 8-8s8 3 8 8c4 0 8 3 7 9z" fill="#F29BB5"/>'
    + '<circle cx="24" cy="8" r="3.5" fill="#D93A49"/>';

  // Rillettes : une tartine et un petit pot de rillettes.
  const RILLETTES = '<path d="M5 14c0-4 5-6 9-5 4-1 9 1 9 5 0 2-1 3-2 4v15H7V18c-1-1-2-2-2-4z" fill="#E3AE63" stroke="#B9782F" stroke-width="1.5"/>'
    + '<path d="M9 16h12v9H9z" fill="#C98A78"/><path d="M11 19h4M16 22h4M11 23h2" stroke="#E8B9A5" stroke-width="1.5" stroke-linecap="round"/>'
    + '<path d="M18 29h26l-2.5 12a3.5 3.5 0 0 1-3.4 2.8H24a3.5 3.5 0 0 1-3.4-2.8z" fill="#F4F6F8" stroke="#C5CCD3" stroke-width="1.2"/>'
    + '<path d="M19.2 34.5h23.600l-.7 3.500H19.900z" fill="#5B7FA6"/>'
    + '<ellipse cx="31" cy="29" rx="13" ry="3.8" fill="#D9DEE4"/>'
    + '<ellipse cx="31" cy="28.5" rx="11" ry="2.9" fill="#C98A78"/>'
    + '<path d="M24 28l3-.8M30 29l4-.6M35 27.8l3 .4" stroke="#E8B9A5" stroke-width="1.2" stroke-linecap="round"/>';

  function iconeChoisie(nom) {
    const t = simplifier(nom);

    // Icônes personnalisées : elles passent avant les images du dossier IMAGES.
    if (t.includes('legume')) return dessinRub(LEGUMES);
    if (t.includes('pain') && t.includes('monde')) return dessinRub(PAINS);
    if (t.includes('confiture')) return dessinRub(CONFITURE);
    if (t.includes('individuel')) return dessinRub(CUPCAKE);

    // Rubriques salées composées.
    if (/bouchees?|terrines?|rillettes/.test(t)) return dessinRub(RILLETTES);
    if (/cake.*biscuit.*chausson.*roules?.*souffles?/.test(t)) {
      return creer('span', 'tuile-emoji', '🥧');
    }

    if (/chausson/.test(t)) return creer('span', 'tuile-emoji', '🥟');
    if (/(gateau|cake).*chocolat/.test(t)) {
      const span = creer('span', 'tuile-emoji tuile-dessin');
      span.innerHTML = GATEAU_CHOCOLAT;
      return span;
    }
    return null;
  }
  dessinerOvales = function () {
    const tuiles = RUBRIQUES.filter((nom) => !masquee(nom)).map((nom) => {
      const src = typeof IMAGES !== 'undefined' ? IMAGES[cleImage(nom)] : '';
      let visuel = iconeChoisie(nom);
      if (visuel) return tuile(nom, nom, visuel);
      if (src) {
        visuel = creer('img', 'icone-rubrique');
        visuel.src = src;
        visuel.alt = '';
      } else {
        visuel = creer('span', 'tuile-emoji', emojiPour(nom));
      }
      return tuile(nom, nom, visuel);
    });
    // Deux colonnes « Salé » | « Sucré », puis en bas les autres rubriques (boissons…).
    const groupe = (g) => tuiles.filter((t) => (t.dataset.gout || '') === g);
    const boite = (classe, ...enfants) => {
      const b = creer('div', classe);
      b.append(...enfants);
      return b;
    };
    const colonne = (gout, texte) => {
      const titre = creer('div', 'ovales-titre', texte);
      titre.dataset.gout = gout;
      return boite('ovales-colonne', titre, boite('ovales-grille', ...groupe(gout)));
    };
    $('ovales').replaceChildren(
      boite('ovales-colonnes', colonne('sale', 'Salé'), colonne('sucre', 'Sucré')),
      boite('ovales-grille ovales-mixtes', ...groupe(''))
    );
  };

  // ---------- Roue dentée pour « Paramètres » ----------
  const lien = document.querySelector('#mq-menu [data-entree="reglages"]');
  if (lien && lien.querySelector('svg')) {
    const cadre = document.createElement('span');
    cadre.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    lien.querySelector('svg').replaceWith(cadre.firstChild);
  }

  // ---------- Thème : un bouton dans les Paramètres ----------
  // theme.js réutilise un bouton #btn-theme déjà présent : il ne le met donc plus dans le menu.
  const panneau = document.querySelector('#ecran-reglages .panneau');
  if (panneau && !document.getElementById('btn-theme')) {
    const section = document.createElement('section');
    section.className = 'outil';
    const titre = document.createElement('h2');
    titre.textContent = 'Apparence';
    const bouton = document.createElement('button');
    bouton.id = 'btn-theme';
    bouton.type = 'button';
    bouton.className = 'bouton contour';
    const aide = document.createElement('p');
    aide.className = 'aide';
    aide.textContent = 'Auto suit le réglage de ton appareil. Touche le bouton pour passer à Clair, puis à Sombre.';
    section.append(titre, bouton, aide);
    panneau.querySelector('h1').after(section);
  }

  dessinerAccueil();
})();


// ===== Retour de la page recette : on retrouve la liste à la même place =====
(function () {
  let place = null; // { y, selection, recherche } au moment où on ouvre la recette
  const ouvrirAvant = ouvrirRecette;
  ouvrirRecette = function (recette) {
    const depuisLaListe = !$('ecran-accueil').hidden;
    place = depuisLaListe ? { y: window.scrollY, selection: selection, recherche: $('recherche').value } : null;
    return ouvrirAvant(recette);
  };
  document.querySelectorAll('#ecran-recette .retour').forEach((b) => b.addEventListener('click', () => {
    const p = place;
    if (!p || p.selection !== selection || p.recherche !== $('recherche').value) return;
    const revenir = () => window.scrollTo(0, p.y);
    setTimeout(revenir, 0); // après le redessin de la liste
    setTimeout(revenir, 150); // au cas où la mise en page bouge encore
  }));
})();
