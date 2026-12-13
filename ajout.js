'use strict';
// ===== Ajouter une recette (PWA) : l'écrire, l'importer d'Internet, ou la lire sur une photo =====
// Chargé APRÈS app.js, maquette.js et gestion.js. Il faut une connexion.
(function () {
  Object.assign(source, {
    ajouter(donnees) { return this.demander('ajouter', { donnees: donnees }); },
    importer(url) { return this.demander('importer', { url: url }); },
    lirePhoto(src) { return this.demander('lirephoto', { src: src }); }
  });

  const TAILLE_ENVOI = 1600; // plus grand côté de la photo enregistrée dans le fichier Word
  let occupe = false;
  let brouillonPhoto = null; // { src, largeur, hauteur }
  let sourceImport = '';
  let demande = 0;           // permet d'ignorer la réponse d'une lecture abandonnée

  const enLigne = () => navigator.onLine && configure();

  async function actualiserListe() {
    const liste = await source.liste();
    await ecrire('divers', 'liste', liste);
    appliquerListe(liste);
    await nettoyer();
  }

  // Image (adresse ou data:) -> JPEG réduit.
  function preparerPhoto(src, max, qualite) {
    return new Promise((resoudre, rejeter) => {
      const image = new Image();
      image.onload = () => {
        const echelle = Math.min(1, max / Math.max(image.width, image.height));
        const toile = document.createElement('canvas');
        toile.width = Math.max(1, Math.round(image.width * echelle));
        toile.height = Math.max(1, Math.round(image.height * echelle));
        const d = toile.getContext('2d');
        d.fillStyle = '#fff';
        d.fillRect(0, 0, toile.width, toile.height);
        d.drawImage(image, 0, 0, toile.width, toile.height);
        resoudre({ src: toile.toDataURL('image/jpeg', qualite), largeur: toile.width, hauteur: toile.height });
      };
      image.onerror = () => rejeter(new Error('Cette image ne peut pas être lue.'));
      image.src = src;
    });
  }

  // ---------- Construction de l'écran ----------
  const ecran = creer('main');
  ecran.id = 'ecran-ajout';
  ecran.hidden = true;
  const panneau = creer('div', 'panneau');
  const msg = creer('p', 'message');
  msg.setAttribute('role', 'status');
  msg.hidden = true;
  const message = (texte) => { msg.textContent = texte || ''; msg.hidden = !texte; };

  const champ = (type) => {
    const c = creer('input');
    c.type = type;
    return c;
  };
  const zone = (lignes, placeholder) => {
    const t = creer('textarea');
    t.rows = lignes;
    if (placeholder) t.placeholder = placeholder;
    return t;
  };
  const avec = (libelle, element) => {
    const e = creer('label', '', libelle);
    e.append(element);
    return e;
  };

  // --- Partie 1 : le choix ---
  const partieChoix = creer('div');
  const choix = creer('div', 'mq-choix');
  const carteChoix = (titre, aide, action) => {
    const b = creerBouton('mq-choix-btn', '', action);
    b.append(creer('strong', '', titre), creer('span', '', aide));
    return b;
  };
  choix.append(
    carteChoix('L’écrire moi-même', 'Remplir une page préremplie', () => montrer('ecrire')),
    carteChoix('L’importer d’Internet', 'Coller le lien d’une page', () => montrer('importer')),
    carteChoix('À partir d’une photo', 'Lire le texte d’une recette photographiée', () => montrer('photo'))
  );
  partieChoix.append(creer('h1', '', 'Ajouter une recette'), choix);

  // --- Partie 2 : le formulaire ---
  const partieEcrire = creer('div');
  const fTitre = champ('text');
  fTitre.maxLength = 150;
  const fRubriques = creer('div', 'cases');
  const fieldset = creer('fieldset');
  fieldset.append(creer('legend', '', 'Rubriques (au moins une)'), fRubriques);
  const fPersonnes = champ('text');
  const fTemps = champ('text');
  const deux = creer('div', 'deux');
  deux.append(avec('Nombre de personnes', fPersonnes), avec('Temps', fTemps));
  const fIngredients = zone(8);
  const fPreparation = zone(10);
  const fNote = zone(3, 'Ex. : à refaire avec moins de sucre.');
  fNote.maxLength = 2000;
  const apercu = creer('div', 'photo apercu');
  const btnGalerie = creerBouton('bouton contour', 'Choisir dans la galerie', () => inGalerie.click());
  const btnCamera = creerBouton('bouton contour', 'Prendre une photo', () => inCamera.click());
  const btnRetirer = creerBouton('bouton doux', 'Retirer la photo', () => { brouillonPhoto = null; dessinerApercu(); });
  const groupePhoto = creer('div', 'groupe');
  groupePhoto.append(btnGalerie, btnCamera, btnRetirer);
  const fichierEntree = (capture) => {
    const i = champ('file');
    i.accept = 'image/*';
    if (capture) i.setAttribute('capture', 'environment');
    i.hidden = true;
    return i;
  };
  const inGalerie = fichierEntree(false);
  const inCamera = fichierEntree(true);
  const btnEnregistrer = creerBouton('bouton principal enregistrer', 'Enregistrer', enregistrer);
  partieEcrire.append(
    creer('h1', '', 'Nouvelle recette'), avec('Titre', fTitre), fieldset, deux,
    avec('Ingrédients (un par ligne)', fIngredients), avec('Préparation (une étape par ligne)', fPreparation),
    avec('Note (facultatif)', fNote), apercu, groupePhoto, inGalerie, inCamera, btnEnregistrer
  );

  // --- Partie 3 : import d'Internet ---
  const partieImport = creer('div');
  const fLien = champ('url');
  fLien.placeholder = 'https://';
  const btnRecuperer = creerBouton('bouton principal', 'Récupérer la recette', recupererRecette);
  partieImport.append(creer('h1', '', 'Importer d’Internet'), avec('Lien de la recette', fLien), btnRecuperer);

  // --- Partie 4 : lecture d'une photo ---
  const partiePhoto = creer('div');
  const inRecetteCamera = fichierEntree(true);
  const inRecetteGalerie = fichierEntree(false);
  const btnPhotoCamera = creerBouton('bouton principal', 'Prendre une photo', () => inRecetteCamera.click());
  const btnPhotoGalerie = creerBouton('bouton contour', 'Choisir dans la galerie', () => inRecetteGalerie.click());
  const groupeLecture = creer('div', 'groupe');
  groupeLecture.append(btnPhotoCamera, btnPhotoGalerie);
  partiePhoto.append(
    creer('h1', '', 'À partir d’une photo'),
    creer('p', '', 'Photographie la recette bien à plat, dans le bon sens, avec une image nette et bien éclairée. Une seule photo est lue à la fois.'),
    groupeLecture, inRecetteCamera, inRecetteGalerie
  );

  const parties = { choix: partieChoix, ecrire: partieEcrire, importer: partieImport, photo: partiePhoto };
  const pied = creer('div', 'barre fin');
  pied.append(creerBouton('bouton doux', 'Annuler', annuler));
  panneau.append(msg, partieChoix, partieEcrire, partieImport, partiePhoto, pied);
  ecran.append(panneau);
  document.body.append(ecran);
  if (!ECRANS.includes('ajout')) ECRANS.push('ajout');

  function montrer(nom) {
    Object.keys(parties).forEach((k) => { parties[k].hidden = k !== nom; });
    afficherEcran('ajout');
  }

  // ---------- Formulaire ----------
  function dessinerCases(cochees) {
    fRubriques.replaceChildren(...RUBRIQUES.map((nom) => {
      const etiquette = creer('label', 'case');
      const coche = creer('input');
      coche.type = 'checkbox';
      coche.value = nom;
      coche.checked = cochees.includes(nom);
      etiquette.append(coche, creer('span', '', nom));
      return etiquette;
    }));
  }
  const rubriquesCochees = () => [...fRubriques.querySelectorAll('input:checked')].map((c) => c.value);

  function dessinerApercu() {
    if (brouillonPhoto) {
      const image = creer('img');
      image.src = brouillonPhoto.src;
      image.alt = 'Aperçu de la photo';
      apercu.replaceChildren(image);
    } else {
      apercu.textContent = 'Pas de photo';
    }
    btnRetirer.hidden = !brouillonPhoto;
  }

  function vider() {
    [fTitre, fPersonnes, fTemps, fIngredients, fPreparation, fNote, fLien].forEach((c) => { c.value = ''; });
    brouillonPhoto = null;
    sourceImport = '';
    message();
    dessinerCases([]);
    dessinerApercu();
  }

  function occuper(valeur) {
    occupe = valeur;
    [btnEnregistrer, btnRecuperer, btnPhotoCamera, btnPhotoGalerie].forEach((b) => { b.disabled = valeur; });
    btnEnregistrer.textContent = valeur ? 'Patiente…' : 'Enregistrer';
    btnRecuperer.textContent = valeur ? 'Patiente…' : 'Récupérer la recette';
  }

  function remplir(r) {
    fTitre.value = r.titre || '';
    fPersonnes.value = r.personnes || '';
    fTemps.value = r.temps || '';
    fIngredients.value = (r.ingredients || []).join('\n');
    fPreparation.value = (r.etapes || []).join('\n');
  }

  // ---------- Import d'Internet ----------
  async function recupererRecette() {
    const lien = fLien.value.trim();
    if (occupe) return;
    if (!lien) return message('Colle d’abord un lien.');
    if (!enLigne()) return message('Importer une recette demande une connexion.');
    message();
    occuper(true);
    const numero = ++demande;
    try {
      const r = await source.importer(lien);
      if (numero !== demande) return;
      dessinerCases([]);
      remplir(r);
      sourceImport = r.source || lien;
      brouillonPhoto = r.photo ? await preparerPhoto(r.photo, TAILLE_ENVOI, 0.85).catch(() => null) : null;
      dessinerApercu();
      montrer('ecrire');
      message([r.message, brouillonPhoto ? '' : 'Aucune photo récupérée.', 'Relis, choisis les rubriques, puis enregistre.']
        .filter(Boolean).join(' '));
    } catch (e) {
      if (numero === demande) message('Import impossible : ' + e.message);
    } finally {
      if (numero === demande) occuper(false);
    }
  }

  // ---------- Lecture du texte d'une photo ----------
  async function lireRecettePhoto(fichier) {
    if (occupe) return;
    if (!enLigne()) return message('Lire une photo demande une connexion.');
    const numero = ++demande;
    occuper(true);
    message('Lecture du texte de la photo… Cela peut prendre un moment.');
    const adresse = URL.createObjectURL(fichier);
    try {
      let photo = null;
      // La lecture de texte de Google accepte 2 Mo au maximum.
      for (const max of [1600, 1200, 900]) {
        photo = await preparerPhoto(adresse, max, 0.8);
        if (photo.src.length * 0.75 <= 1.9 * 1024 * 1024) break;
      }
      const r = await source.lirePhoto(photo.src);
      if (numero !== demande) return;
      dessinerCases([]);
      remplir(r);
      brouillonPhoto = null;
      sourceImport = '';
      dessinerApercu();
      montrer('ecrire');
      message((r.complet ? '' : 'Les parties de la recette n’ont pas toutes été reconnues : range le texte dans les bons champs. ') +
        'Relis tout, surtout les quantités, choisis les rubriques, puis enregistre.');
    } catch (e) {
      if (numero === demande) message('Lecture impossible : ' + e.message);
    } finally {
      URL.revokeObjectURL(adresse);
      if (numero === demande) occuper(false);
    }
  }

  // ---------- Enregistrement ----------
  async function enregistrer() {
    if (occupe) return;
    const rubriques = rubriquesCochees();
    if (!fTitre.value.trim()) return message('Le titre est obligatoire.');
    if (!rubriques.length) return message('Choisis au moins une rubrique.');
    if (!enLigne()) return message('Pas de connexion : réessaie plus tard (ton texte reste ici).');
    message('Enregistrement dans Drive…');
    occuper(true);
    let reponse;
    try {
      reponse = await source.ajouter({
        titre: fTitre.value, rubriques: rubriques, personnes: fPersonnes.value, temps: fTemps.value,
        ingredients: fIngredients.value, preparation: fPreparation.value, note: fNote.value,
        source: sourceImport, photo: brouillonPhoto
      });
    } catch (e) {
      occuper(false); // le texte saisi reste dans le formulaire
      message('Enregistrement impossible : ' + e.message);
      return;
    }
    await actualiserListe().catch((e) => console.warn(e));
    occuper(false);
    const id = reponse.recette.id;
    vider();
    if (reponse.avertissement) alert(reponse.avertissement);
    const nouvelle = RECETTES.find((r) => r.id === id);
    if (nouvelle) ouvrirRecette(nouvelle);
    else { dessinerAccueil(); afficherEcran('accueil'); }
  }

  function annuler() {
    if (occupe) return;
    const rempli = [fTitre, fIngredients, fPreparation].some((c) => c.value.trim());
    if (!partieEcrire.hidden && rempli && !confirm('Abandonner cette recette ?')) return;
    vider();
    dessinerAccueil();
    afficherEcran('accueil');
  }

  // Appelée par le menu latéral (maquette.js) quand on quitte l'écran en cours de lecture.
  window.abandonnerLecture = function () {
    demande++;
    occuper(false);
    message();
  };

  // ---------- Fichiers choisis ----------
  [inGalerie, inCamera].forEach((entree) => entree.addEventListener('change', async (e) => {
    const fichier = e.target.files[0];
    e.target.value = '';
    if (!fichier) return;
    const adresse = URL.createObjectURL(fichier);
    try {
      brouillonPhoto = await preparerPhoto(adresse, TAILLE_ENVOI, 0.85);
      dessinerApercu();
    } catch (erreur) {
      message(erreur.message);
    } finally {
      URL.revokeObjectURL(adresse);
    }
  }));
  [inRecetteCamera, inRecetteGalerie].forEach((entree) => entree.addEventListener('change', (e) => {
    const fichier = e.target.files[0];
    e.target.value = '';
    if (fichier) lireRecettePhoto(fichier);
  }));

  // ---------- Bouton dans le menu latéral (visible sur l'accueil seulement, voir style.css) ----------
  const menuLateral = $('mq-menu');
  const bouton = creerBouton('', '', () => {
    if (!enLigne()) return alert('Ajouter une recette demande une connexion.');
    vider();
    montrer('choix');
  });
  bouton.dataset.entree = 'ajouter';
  bouton.setAttribute('aria-label', 'Ajouter une recette');
  bouton.append(creer('span', 'mq-ajouter-long', '+ Ajouter une recette'), creer('span', 'mq-ajouter-court', '+ Ajouter'));
  menuLateral.querySelector('[data-entree="historique"]').after(bouton);

  dessinerCases([]);
  dessinerApercu();
})();
