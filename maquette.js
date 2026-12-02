// ===== Style « maquette » : menu latéral, accueil, Voir tout, minuteur, mode cuisine =====
// Chargé EN DERNIER. Le même code sert à l'appli Apps Script et à la PWA.
(function () {
  const PWA = typeof RECETTES !== 'undefined';
  const PAR_PAGE = 60;
  let limite = PAR_PAGE;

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
    favoris: '<path d="M12 20S3 14.5 3 8.5C3 5.5 5.3 4 7.5 4c2 0 3.5 1.2 4.5 2.8C13 5.200 14.500 4 16.500 4 18.700 4 21 5.500 21 8.500 21 14.500 12 20 12 20z"/>',
    historique: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
    ajouter: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    utile: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    reglages: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100"/>',
    rubrique: '<path d="M4 4v6a3 3 0 006 0V4M7 4v16M17 4c-2 2-3 5-3 8h3v8"/>'
  };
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
    choisir(rubrique);
    afficherEcran('accueil');
  }

  menuLateral.append(
    entree('accueil', 'Accueil', () => allerA('Toutes')),
    entree('recherche', 'Recherche', () => { allerA('Tout'); $('recherche').focus(); }),
    entree('favoris', 'Favoris', () => allerA('Favoris')),
    entree('historique', 'Historique', () => allerA('Historique'))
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
    }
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

  const bonjour = creer('div', 'mq-bonjour');
  bonjour.append(creer('h2', '', 'Bonjour !'), creer('p', '', 'Quelle recette te fait envie aujourd’hui ?'));
  corps.insertBefore(bonjour, bulle);
  bulle.after($('ovales'));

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

  // Tout ce qui reste de l'ancienne barre (titre et logo éventuel) va en haut du menu.
  if (entete) {
    const liens = entete.querySelector('.barre-liens');
    if (liens) liens.classList.add('mq-cache');
    menuLateral.prepend(entete);
  }

  // Les tuiles : « Mes favoris » puis tes rubriques favorites.
  dessinerOvales = function () {
    const tuiles = ['Favoris', ...favorites(), 'Historique'].map((nom) => {
      const tuile = creerBouton('tuile', '', () => allerA(nom));
      const source = typeof IMAGES !== 'undefined' && nom !== 'Favoris' && nom !== 'Historique' ? IMAGES[cleImage(nom)] : '';
      if (source) {
        const image = creer('img', 'icone-rubrique');
        image.src = source;
        image.alt = '';
        tuile.append(image);
      } else tuile.append(dessin(nom === 'Favoris' ? 'favoris' : nom === 'Historique' ? 'historique' : 'rubrique', 'mq-icone'));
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
            : selection === 'Historique' ? 'historique' : 'recherche';
    } else if (visible('ajout')) actif = 'ajouter';
    else if (visible('utile')) actif = 'utile';
    else if (visible('reglages')) actif = 'reglages';
    menuLateral.querySelectorAll('[data-entree]').forEach((b) => b.classList.toggle('mq-actif', b.dataset.entree === actif));
  }

  function habiller() {
    document.body.dataset.vue = vue();
    const titre = texteCherche() ? 'Résultats de la recherche'
      : selection === 'Toutes' ? 'Dernières recettes consultées'
        : selection === 'Tout' ? 'Toutes les recettes' : selection;
    if ($('titre-liste').textContent !== titre) $('titre-liste').textContent = titre;

    puces.replaceChildren(...['Tout', 'Favoris', ...RUBRIQUES].map((nom) => {
      const active = !texteCherche() && selection === nom;
      const puce = creerBouton('mq-puce' + (active ? ' actif' : ''), nom === 'Tout' ? 'Toutes' : nom, () => allerA(nom));
      puce.setAttribute('aria-pressed', String(active));
      return puce;
    }));
    const estRubrique = !texteCherche() && RUBRIQUES.includes(selection);
    const dejaFavorite = favorites().includes(selection);
    const complet = favorites().length >= 4;
    epingler.hidden = !estRubrique || dejaFavorite;
    epingler.disabled = complet;
    epingler.textContent = complet ? '4 rubriques favorites maximum' : '☆ Mettre sur l’accueil';
    $('btn-retirer').hidden = !estRubrique || !dejaFavorite;

    if (barreTri) barreTri.hidden = vue() === 'accueil' || vue() === 'historique';
    plus.hidden = !(selection === 'Tout' && !texteCherche() && toutesLesRecettes().length > limite);
    if (toutesLesRecettes().length) {
      $('vide').textContent = vue() === 'accueil' || vue() === 'historique'
        ? 'Les recettes que tu ouvres apparaîtront ici.' : 'Aucune recette à afficher.';
    }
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
  // La note et les dates restent en haut, sous le nom.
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

  const cuisiner = creerBouton('bouton principal', '▶ Commencer à cuisiner', ouvrirCuisine);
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
    cTemps.textContent = temps ? '⏱ ' + temps : '';
  }

  // ---------- 5. Mode cuisine ----------
  const cuisine = creer('dialog');
  cuisine.id = 'mq-cuisine';
  const cTete = creer('div', 'mq-c-tete');
  const fermer = creerBouton('mq-c-fermer', '×', () => cuisine.close());
  fermer.setAttribute('aria-label', 'Quitter le mode cuisine');
  const cTitre = creer('h2');
  const cTemps = creer('span', 'mq-c-temps');
  cTete.append(fermer, cTitre, cTemps);
  const cCorps = creer('div', 'mq-c-corps');
  const cGauche = creer('section', 'mq-c-ing');
  const repli = creer('details');
  repli.open = true;
  const cIngredients = creer('ul');
  repli.append(creer('summary', '', 'Ingrédients'), cIngredients);
  cGauche.append(repli);
  const cDroite = creer('section');
  const cEnTete = creer('div', 'mq-c-titre');
  const cCompteur = creer('span');
  cEnTete.append(creer('h2', '', 'Étapes'), cCompteur);
  const cEtapes = creer('div');
  cDroite.append(cEnTete, cEtapes);
  cCorps.append(cGauche, cDroite);
  const cPied = creer('div', 'mq-c-pied');
  cuisine.append(cTete, cCorps, cPied);
  document.body.append(cuisine);

  const cochees = new Map(); // étapes cochées, gardées tant que l'appli reste ouverte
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
    const cle = recetteCourante.id + '|' + JSON.stringify(contenu.etapes);
    if (!cochees.has(cle)) cochees.set(cle, new Set());
    const faites = cochees.get(cle);
    cTitre.textContent = $('nom-recette').textContent;
    cIngredients.replaceChildren(...contenu.ingredients.map((t) => creer('li', '', t)));
    const boutons = contenu.etapes.map((t, i) => {
      const bouton = creerBouton('mq-c-etape', '', () => {
        if (faites.has(i)) faites.delete(i);
        else faites.add(i);
        majEtapes();
      });
      bouton.append(creer('span', '', t));
      return bouton;
    });
    function majEtapes() {
      const courante = boutons.findIndex((b, i) => !faites.has(i));
      boutons.forEach((b, i) => {
        b.setAttribute('aria-pressed', String(faites.has(i)));
        b.classList.toggle('courante', i === courante);
      });
    cCompteur.textContent = (courante === -1 ? boutons.length : courante + 1) + ' / ' + boutons.length;    }
    cEtapes.replaceChildren(...boutons);
    majEtapes();
    minuteurBouton.classList.add('mq-cache');
    cPied.append(panneau);
    panneau.append(listeMinuteurs);
    cuisine.showModal();
    suivreMinuteurs();
    garderEcranAllume();
  }

  cuisine.addEventListener('close', () => {
    minuteurBouton.classList.remove('mq-cache');
    panneau.append(minuteurBouton);
    colPhoto.append(panneau); // le minuteur revient sous la photo
    if (verrouEcran) verrouEcran.release().catch(() => {});
    verrouEcran = null;
  });

  setInterval(suivreMinuteurs, 500);

  // ---------- Premier affichage ----------
  const messageDepart = $('vide').textContent;
  montrerOnglet(0);
  dessinerAccueil();
  if (!toutesLesRecettes().length) $('vide').textContent = messageDepart;
})();

// ===== Retouches du 1er décembre : à garder tout à la fin =====
(function () {
  // ---------- Page recette en deux colonnes ----------
  // Gauche : titre, notes, préparation.
  // Droite : photo, « Commencer à cuisiner », ingrédients, minuteur.
  const fiche = document.querySelector('.mq-fiche');
  const colTexte = fiche.querySelector('.mq-col-texte');
  const colPhoto = fiche.querySelector('.mq-col-photo');
  const ingredients = $('liste-ingredients').closest('.ingredients');
  const preparation = $('liste-etapes').parentElement;
  const montrerTout = () => {
    ingredients.hidden = false;
    preparation.hidden = false;
  };
  const onglets = fiche.querySelector('.mq-onglets');
  const etat = onglets.nextElementSibling; // message de chargement ou d'erreur
  onglets.remove();
  const panneau = fiche.querySelector('.mq-minuteur');
  $('mq-cuisiner').textContent = 'Commencer à cuisiner'; // sans la flèche
  colTexte.append(etat, preparation);                    // le titre et les notes sont déjà en premier
  colPhoto.append($('mq-cuisiner'), ingredients, panneau); // la photo est déjà en premier
  fiche.classList.add('mq-v2');
  montrerTout();

  const ouvrirRecetteAvant = ouvrirRecette;
  ouvrirRecette = function (recette) {
    const suite = ouvrirRecetteAvant(recette);
    montrerTout();
    return suite;
  };
  // ---------- Menu latéral masqué sur une recette ----------
  const afficherEcranAvant = afficherEcran;
  afficherEcran = function (nom) {
    afficherEcranAvant(nom);
    document.body.dataset.ecran = nom;
  };

  // ---------- Mode cuisine sans cases à cocher ----------
  const cuisine = $('mq-cuisine');
  // Ce clic passe après celui qui remplit le mode cuisine.
  $('mq-cuisiner').addEventListener('click', () => {
    if (!cuisine.open) return;
    const boutons = Array.from(cuisine.querySelectorAll('.mq-c-etape'));
    if (!boutons.length) return;
    const liste = document.createElement('ol');
    liste.className = 'mq-c-liste';
    liste.append(...boutons.map((b) => {
      const ligne = document.createElement('li');
      ligne.textContent = b.textContent;
      return ligne;
    }));
    boutons[0].parentElement.replaceChildren(liste);
  });
  // À la fermeture, le minuteur revient à côté de « Commencer à cuisiner ».
  cuisine.addEventListener('close', () => actions.append(panneau));

  // ---------- « Paramètres » avec une roue dentée (PWA) ----------
  const reglages = document.querySelector('#mq-menu [data-entree="reglages"]');
  if (reglages) {
    const cadre = document.createElement('span');
    cadre.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    reglages.querySelector('svg').replaceWith(cadre.firstChild);
    reglages.querySelector('span').textContent = 'Paramètres';
    document.querySelector('#ecran-reglages h1').textContent = 'Paramètres';
    const renommer = () => {
      const texte = $('vide').textContent;
      if (texte.includes('« Réglages »')) $('vide').textContent = texte.replace('« Réglages »', '« Paramètres »');
    };
    new MutationObserver(renommer).observe($('vide'), { childList: true });
    renommer();
  }
})();
