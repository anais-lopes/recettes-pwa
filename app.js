'use strict';
// ============================================================
//  Mes recettes : appli hors ligne (phase 1, lecture seule)
//  Aucun secret ici : l'adresse et le jeton sont saisis dans Réglages
//  et restent uniquement sur l'appareil.
// ============================================================

// ---------- 1. Petits outils ----------
const $ = (id) => document.getElementById(id);

// textContent affiche le texte sans jamais l'exécuter.
function creer(balise, classe, texte) {
  const element = document.createElement(balise);
  if (classe) element.className = classe;
  if (texte !== undefined && texte !== '') element.textContent = texte;
  return element;
}

function creerBouton(classe, texte, action) {
  const bouton = creer('button', classe, texte);
  bouton.type = 'button';
  bouton.addEventListener('click', action);
  return bouton;
}

// « Gâteaux » et « gateaux » donnent la même chose.
const simplifier = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
const cleImage = (nom) => simplifier(nom).replace(/[^a-z0-9]/g, '');
const estATester = (nom) => cleImage(nom).includes('atester');

// ---------- 2. Stockage sur l'appareil (IndexedDB) ----------
const MAGASINS = ['divers', 'textes', 'photos'];
let promesseBase = null;

function ouvrirBase() {
  if (!promesseBase) {
    promesseBase = new Promise((resoudre, rejeter) => {
      const demande = indexedDB.open('mes-recettes-pwa', 1);
      demande.onupgradeneeded = () => MAGASINS.forEach((m) => demande.result.createObjectStore(m));
      demande.onsuccess = () => resoudre(demande.result);
      demande.onerror = () => rejeter(demande.error);
    });
  }
  return promesseBase;
}
// Lien d'activation : …/#a=<adresse de la source>&j=<jeton>
async function appliquerLienActivation() {
  const params = new URLSearchParams(location.hash.slice(1));
  const adresse = (params.get('a') || '').trim();
  const jeton = (params.get('j') || '').trim();
  if (!adresse || !jeton || !/^https:\/\/\S+$/.test(adresse)) return;
  reglages = Object.assign(reglages, { adresse: adresse, jeton: jeton });
  await ecrire('divers', 'reglages', reglages);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // Dans l'application installée, on retire le jeton de la barre d'adresse.
  // Dans Safari, on le garde : c'est lui qui peut suivre l'ajout à l'écran d'accueil.
  const installee = window.navigator.standalone === true ||
    Boolean(window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (installee) history.replaceState(null, '', location.pathname + location.search);
}
// Exécute une opération et attend qu'elle soit réellement enregistrée.
async function operation(magasin, mode, action) {
  const base = await ouvrirBase();
  return new Promise((resoudre, rejeter) => {
    const transaction = base.transaction(magasin, mode);
    const demande = action(transaction.objectStore(magasin));
    transaction.oncomplete = () => resoudre(demande ? demande.result : undefined);
    transaction.onerror = () => rejeter(transaction.error);
    transaction.onabort = () => rejeter(transaction.error || new Error('Enregistrement interrompu'));
  });
}

const lire = (magasin, cle) => operation(magasin, 'readonly', (s) => s.get(cle));
const ecrire = (magasin, cle, valeur) => operation(magasin, 'readwrite', (s) => s.put(valeur, cle));
const effacer = (magasin, cle) => operation(magasin, 'readwrite', (s) => s.delete(cle));
const vider = (magasin) => operation(magasin, 'readwrite', (s) => s.clear());
const clesDe = (magasin) => operation(magasin, 'readonly', (s) => s.getAllKeys());

// ---------- 3. SOURCE DE DONNÉES ----------
// C'est la SEULE partie qui sait d'où viennent les recettes.
// Phase 3 : le serveur du NAS répondra aux mêmes demandes, seule l'adresse changera.
class ErreurSource extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

const source = {
  async demander(action, parametres) {
    const controle = new AbortController();
    const delai = setTimeout(() => controle.abort(), 120000);
    let reponse;
    try {
      reponse = await fetch(reglages.adresse, {
        method: 'POST',
        // « text/plain » évite une vérification préalable que Apps Script ne gère pas.
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ jeton: reglages.jeton, action: action }, parametres)),
        credentials: 'omit',
        redirect: 'follow',
        signal: controle.signal
      });
    } catch (e) {
      throw new ErreurSource('La source ne répond pas (réseau, adresse ou accès du déploiement).', 'reseau');
    } finally {
      clearTimeout(delai);
    }
    let corps;
    try {
      corps = await reponse.json();
    } catch (e) {
      throw new ErreurSource('Réponse illisible : vérifie l’adresse (elle finit par /exec) et l’accès « Tout le monde ».', 'adresse');
    }
    if (!corps.ok) throw new ErreurSource(corps.erreur || 'Erreur de la source.', corps.code);
    return corps.donnees;
  },
  liste() { return this.demander('liste'); },
  textes(ids) { return this.demander('textes', { ids: ids }); },
  photo(id) { return this.demander('photo', { id: id }); },
  images() { return this.demander('images'); }
};

// ---------- 4. État ----------
const MAX_EPINGLEES = 4;
const TAILLE_PHOTO = 600;
const TAILLE_LOT = 12;

let reglages = { adresse: '', jeton: '', photos: 'toutes' };
let preferences = { epinglees: null, historique: [] };
let RECETTES = [];
let RUBRIQUES = [];
let SMILEY = '';
let IMAGES = {};
let selection = 'Toutes';
let recetteCourante = null;
let contenuCourant = null;
let photoCourante = '';

const configure = () => Boolean(reglages.adresse && reglages.jeton);

function sauverPreferences() {
  ecrire('divers', 'preferences', preferences).catch((e) => console.warn(e));
}

function epinglees() {
  const liste = preferences.epinglees ||
    RUBRIQUES.filter((n) => ['plats', 'desserts'].includes(cleImage(n)) || estATester(n));
  return liste.filter((n) => RUBRIQUES.includes(n)).slice(0, MAX_EPINGLEES);
}

function appliquerListe(liste) {
  RUBRIQUES = liste.rubriques || [];
  RECETTES = liste.recettes || [];
  SMILEY = liste.smiley || '';
  const etat = liste.etat || {};
  // La première fois, on reprend les choix de ton appli actuelle.
  if (!preferences.initialise && RECETTES.length) {
    if (Array.isArray(etat.epinglees)) preferences.epinglees = etat.epinglees;
    preferences.historique = etat.historique || [];
    preferences.initialise = true;
    sauverPreferences();
  }
  if (recetteCourante) recetteCourante = RECETTES.find((r) => r.id === recetteCourante.id) || recetteCourante;
}

// ---------- 5. Écrans ----------
const ECRANS = ['accueil', 'recette', 'utile', 'minuteur', 'reglages'];

function afficherEcran(nom) {
  ECRANS.forEach((e) => { $('ecran-' + e).hidden = (e !== nom); });
  window.scrollTo(0, 0);
}

function creerSmiley(classe) {
  if (!SMILEY) return creer('span', classe, '🙂');
  const image = creer('img', classe);
  image.src = SMILEY;
  image.alt = 'Recette favorite';
  return image;
}

// « SOUS RUBRIQUE - Nom détaillé » : séparé pour l'affichage seulement.
function decouperNom(complet) {
  const m = complet.match(/^(.*?\S)(?:\s+[-–—]\s*|\s*[-–—]\s+)(\S.*)$/);
  return m ? { sous: m[1], nom: m[2] } : { sous: '', nom: complet };
}

// ---------- 6. Accueil ----------
// Tri des rubriques, des favoris et de la recherche (comme dans ton appli Apps Script).
// « Dernières recettes consultées » n'est pas concernée.
const parNomAZ = (a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true, sensitivity: 'base' });
const comparerDates = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const dateAjout = (r) => r.ajout || '';
const dateModif = (r) => r.modif || dateAjout(r);
const rangConsultation = (r) => {
  const i = preferences.historique.indexOf(r.id);
  return i === -1 ? 1e9 : i;
};

// [clé, texte du menu, comparaison]. À égalité, on classe de A à Z.
const TRIS = [
  ['consultees', 'Consultées récemment', (a, b) => rangConsultation(a) - rangConsultation(b)],
  ['az', 'Nom : A → Z', parNomAZ],
  ['za', 'Nom : Z → A', (a, b) => parNomAZ(b, a)],
  ['ajout-recent', 'Ajout : plus récentes d’abord', (a, b) => comparerDates(dateAjout(b), dateAjout(a))],
  ['ajout-ancien', 'Ajout : plus anciennes d’abord', (a, b) => comparerDates(dateAjout(a), dateAjout(b))],
  ['modif', 'Modifiées récemment', (a, b) => comparerDates(dateModif(b), dateModif(a))]
];

const triChoisi = () => TRIS.find(([cle]) => cle === preferences.tri) || TRIS[0];

function trier(liste) {
  const comparer = triChoisi()[2];
  return [...liste].sort((a, b) => comparer(a, b) || parNomAZ(a, b));
}

// ---------- Recherche approximative ----------
// Texte comparable : sans accents ni majuscules ; tirets et apostrophes deviennent des espaces.
const normaliserRecherche = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')
  .replace(/[^a-z0-9]+/g, ' ').trim();

// Nombre de fautes entre le mot tapé et le DÉBUT d'un mot du nom (pour trouver aussi en cours de frappe).
// Une faute = une lettre oubliée, ajoutée, remplacée, ou deux lettres voisines inversées.
function fautesDeFrappe(tape, mot) {
  let avant = null;
  let ligne = Array.from({ length: mot.length + 1 }, (x, j) => j);
  for (let i = 1; i <= tape.length; i++) {
    const suivante = [i];
    for (let j = 1; j <= mot.length; j++) {
      let cout = Math.min(ligne[j] + 1, suivante[j - 1] + 1, ligne[j - 1] + (tape[i - 1] === mot[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && tape[i - 1] === mot[j - 2] && tape[i - 2] === mot[j - 1]) cout = Math.min(cout, avant[j - 2] + 1);
      suivante.push(cout);
    }
    avant = ligne;
    ligne = suivante;
  }
  return Math.min(...ligne);
}

// null : le nom ne correspond pas. Sinon, le nombre de fautes (0 = résultat exact).
function scoreRecherche(nom, motsTapes) {
  const texte = normaliserRecherche(nom);
  const motsNom = texte.split(' ');
  let total = 0;
  for (const tape of motsTapes) {
    if (texte.includes(tape)) continue;
    // Mots courts : aucune faute ; de 4 à 7 lettres : 1 ; à partir de 8 lettres : 2.
    const permises = tape.length < 4 ? 0 : tape.length < 8 ? 1 : 2;
    if (!permises) return null;
    const fautes = Math.min(...motsNom.map((mot) => fautesDeFrappe(tape, mot)));
    if (fautes > permises) return null;
    total += fautes;
  }
  return total;
}

// Les résultats exacts d'abord, puis les approchants. À égalité, le tri choisi est conservé.
function rechercherRecettes(liste, motsTapes) {
  return trier(liste)
    .map((recette) => ({ recette: recette, score: scoreRecherche(recette.nom, motsTapes) }))
    .filter((r) => r.score !== null)
    .sort((a, b) => a.score - b.score)
    .slice(0, 60)
    .map((r) => r.recette);
}

function recettesAffichees() {
  const mots = normaliserRecherche($('recherche').value).split(' ').filter(Boolean);
  if (mots.length) return rechercherRecettes(RECETTES, mots);
  if (selection === 'Toutes') {
    return [...RECETTES].sort((a, b) => rangConsultation(a) - rangConsultation(b) || parNomAZ(a, b)).slice(0, 12);
  }
  if (selection === 'Favoris') return trier(RECETTES.filter((r) => r.favori));
  return trier(RECETTES.filter((r) => r.rubriques.includes(selection)));
}

function choisir(rubrique) {
  selection = rubrique;
  $('recherche').value = '';
  fermerMenu();
  dessinerAccueil();
}

function fermerMenu() {
  $('menu').hidden = true;
  $('btn-menu').setAttribute('aria-expanded', 'false');
}

function dessinerOvales() {
  const tuiles = ['Toutes', ...epinglees()].map((nom) => {
    const tuile = creerBouton('tuile' + (nom === selection ? ' actif' : ''), '', () => choisir(nom));
    tuile.setAttribute('aria-pressed', String(nom === selection));
    const src = IMAGES[cleImage(nom)];
    if (src) {
      const image = creer('img', 'icone-rubrique');
      image.src = src;
      image.alt = '';
      tuile.append(image);
    }
    tuile.append(creer('span', '', nom));
    return tuile;
  });
  $('ovales').replaceChildren(...tuiles);
}

function dessinerMenu() {
  const choisies = epinglees();
  const complet = choisies.length >= MAX_EPINGLEES;
  const favoris = creerBouton('favoris', '', () => choisir('Favoris'));
  favoris.append(creer('span', '', 'Favoris'), creerSmiley('mini-smiley'));
  const aide = creer('p', '', complet
    ? '4 rubriques favorites maximum : retires-en une pour en ajouter.'
    : '☆ : ajouter aux rubriques favorites.');
  const lignes = RUBRIQUES.filter((nom) => !choisies.includes(nom)).map((nom) => {
    const ligne = creer('div', 'menu-ligne');
    const etoile = creerBouton('etoile', '☆', (evenement) => {
      evenement.stopPropagation();
      preferences.epinglees = [...choisies, nom];
      sauverPreferences();
      dessinerAccueil();
    });
    etoile.setAttribute('aria-label', 'Ajouter aux rubriques favorites : ' + nom);
    etoile.disabled = complet;
    ligne.append(creerBouton('nom', nom, () => choisir(nom)), etoile);
    return ligne;
  });
  $('menu').replaceChildren(favoris, aide, ...lignes);
}

const ICONES = {
  horloge: '<circle cx="24" cy="26" r="15"/><path d="M24 18v8l5 4M19 6h10"/>',
  personne: '<circle cx="24" cy="16" r="8"/><path d="M9 41c1-10 7-14 15-14s14 4 15 14"/>'
};

// Seuls nos dessins fixes passent par innerHTML, jamais le texte d'une recette.
function creerInfo(icone, texte) {
  const info = creer('span', 'info-carte');
  const dessin = creer('span');
  dessin.innerHTML = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONES[icone] + '</svg>';
  info.append(dessin.firstChild, creer('span', '', texte));
  return info;
}

function mettreImage(cadre, src) {
  const image = creer('img');
  image.src = src;
  image.alt = '';
  cadre.replaceChildren(image);
}

// Les cartes ne lisent leur photo et leurs infos qu'en approchant de l'écran.
async function completerCarte(carte) {
  const id = carte.dataset.id;
  const [photo, texte] = await Promise.all([lire('photos', id), lire('textes', id)]);
  const cadre = carte.querySelector('.photo');
  if (photo && photo.src) mettreImage(cadre, photo.src);
  else cadre.textContent = photo ? 'Pas de photo' : 'Photo non téléchargée';
  const zone = carte.querySelector('.infos-carte');
  zone.replaceChildren();
  if (texte && texte.data.temps) zone.append(creerInfo('horloge', texte.data.temps));
  if (texte && texte.data.personnes) zone.append(creerInfo('personne', texte.data.personnes));
}

const observateur = 'IntersectionObserver' in window
  ? new IntersectionObserver((entrees) => {
      entrees.forEach((entree) => {
        if (!entree.isIntersecting) return;
        observateur.unobserve(entree.target);
        completerCarte(entree.target).catch((e) => console.warn(e));
      });
    }, { rootMargin: '300px' })
  : null;

function dessinerCartes() {
  if (observateur) observateur.disconnect();
  // Le menu est caché sur « Dernières recettes consultées ».
  $('barre-tri').hidden = selection === 'Toutes' && !$('recherche').value.trim();
  const liste = recettesAffichees();
  const cartes = liste.map((recette) => {
    const carte = creerBouton('carte', '', () => ouvrirRecette(recette));
    carte.dataset.id = recette.id;
    const vignette = creer('span', 'vignette');
    vignette.append(creer('div', 'photo'));
    if (recette.favori) {
      const pastille = creer('span', 'pastille-favori');
      pastille.append(creerSmiley('mini-smiley'));
      vignette.append(pastille);
    }
    const corps = creer('span', 'corps-carte');
    const parties = decouperNom(recette.nom);
    if (parties.sous) corps.append(creer('span', 'sous-rubrique', parties.sous));
    corps.append(creer('span', 'titre-carte', parties.nom), creer('span', 'infos-carte'));
    if (recette.rubriques.some(estATester)) corps.append(creer('span', 'etiquette a-tester', 'À tester'));
    carte.append(vignette, corps);
    return carte;
  });
  $('cartes').replaceChildren(...cartes);
  cartes.forEach((carte) => {
    if (observateur) observateur.observe(carte);
    else completerCarte(carte).catch((e) => console.warn(e));
  });
  $('vide').hidden = liste.length > 0;
  $('vide').textContent = RECETTES.length ? 'Aucune recette à afficher.'
    : configure() ? 'Aucune recette sur cet appareil pour le moment.'
      : 'Ouvre « Réglages » pour saisir l’adresse et le jeton.';
}

function dessinerAccueil() {
  dessinerOvales();
  dessinerMenu();
  dessinerCartes();
  const recherche = $('recherche').value.trim();
  $('titre-liste').textContent = recherche ? 'Résultats de la recherche'
    : selection === 'Toutes' ? 'Dernières recettes consultées' : selection;
  $('btn-retirer').hidden = Boolean(recherche) || !epinglees().includes(selection);
  $('btn-accueil').classList.toggle('actif', selection === 'Toutes' && !recherche);
  $('btn-menu').classList.toggle('actif', selection !== 'Toutes' && !epinglees().includes(selection));
}

// ---------- 7. Page recette ----------
const dateLisible = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function creerJournal(texte, journal) {
  const zone = creer('span', 'journal');
  zone.tabIndex = 0;
  zone.setAttribute('role', 'button');
  zone.append(creer('span', '', texte));
  const bulle = creer('span', 'journal-bulle');
  if (!journal.length) bulle.append(creer('span', '', 'Aucune modification enregistrée par l’application.'));
  journal.forEach((entree) => {
    const bloc = creer('div');
    bloc.append(creer('div', 'journal-date', dateLisible(entree.d)));
    entree.c.forEach(([genre, titre, avant, apres]) => {
      const ligne = creer('div');
      if (titre) ligne.append(creer('strong', '', titre + ' : '));
      if (genre === 'm') ligne.append(creer('span', 'journal-avant', avant), creer('span', '', ' → ' + apres));
      else if (genre === 's') ligne.append(creer('span', 'journal-avant', avant), creer('span', '', ' (ligne supprimée)'));
      else ligne.append(creer('span', '', genre === 'a' ? '+ ' + apres : avant));
      bloc.append(ligne);
    });
    bulle.append(bloc);
  });
  zone.append(bulle);
  zone.addEventListener('click', () => zone.classList.toggle('ouvert'));
  return zone;
}

function dessinerContenu(contenu) {
  contenuCourant = contenu;
  const c = contenu || { personnes: '', temps: '', ingredients: [], etapes: [] };
  $('infos').replaceChildren();
  if (c.temps) $('infos').append(creerInfo('horloge', c.temps));
  if (c.personnes) $('infos').append(creerInfo('personne', c.personnes));
  $('infos').hidden = !$('infos').childElementCount;
  $('liste-ingredients').replaceChildren(...c.ingredients.map((t) => creer('li', '', t)));
  $('liste-etapes').replaceChildren(...c.etapes.map((t) => {
    const li = creer('li');
    li.append(creer('span', '', t));
    return li;
  }));
  $('bloc-note').hidden = !c.note;
  $('note-texte').textContent = c.note || '';
  $('dates').replaceChildren();
  if (c.creee) $('dates').append((c.origineCreation === 'word' ? 'Créée le ' : 'Créée ou importée le ') + dateLisible(c.creee));
  if (c.modifiee) $('dates').append(c.creee ? ' · ' : '', creerJournal('Dernière modification le ' + dateLisible(c.modifiee), c.journal || []));
  $('btn-exporter').disabled = !contenu;
}

function message(texte) {
  $('message-recette').textContent = texte;
  $('message-recette').hidden = !texte;
}

async function ouvrirRecette(recette) {
  recetteCourante = recette;
  photoCourante = '';
  preferences.historique = [recette.id, ...preferences.historique.filter((id) => id !== recette.id)].slice(0, 30);
  sauverPreferences();

  const parties = decouperNom(recette.nom);
  $('sous-rubrique-recette').textContent = parties.sous;
  $('nom-recette').textContent = parties.nom;
  const etiquettes = recette.rubriques.map((n) => creer('span', 'etiquette' + (estATester(n) ? ' a-tester' : ''), n));
  $('etiquettes').replaceChildren(...etiquettes);
  $('smiley').replaceChildren(creerSmiley('grand-smiley'));
  $('smiley').hidden = !recette.favori;
  $('photo-recette').textContent = 'Photo du plat';
  dessinerContenu(null);
  message('Chargement…');
  afficherEcran('recette');

  const toujoursLa = () => recetteCourante && recetteCourante.id === recette.id;
  chargerPhotoRecette(recette, toujoursLa).catch((e) => {
    console.warn(e);
    if (toujoursLa()) $('photo-recette').textContent = 'Photo non disponible';
  });

  try {
    const garde = await lire('textes', recette.id);
    if (!toujoursLa()) return;
    if (garde) {
      dessinerContenu(garde.data);
      message('');
    }
    if (garde && garde.v === recette.vTexte) return;
    // Pas encore téléchargée (ou modifiée) : on la demande tout de suite si le réseau est là.
    if (!navigator.onLine || !configure()) {
      if (!garde) message('Cette recette n’est pas encore sur l’appareil. Reconnecte-toi puis synchronise.');
      return;
    }
    const lot = await source.textes([recette.id]);
    const data = lot.recettes[recette.id];
    if (!data) throw new Error(lot.erreurs[recette.id] || 'Lecture impossible.');
    await ecrire('textes', recette.id, { v: recette.vTexte, data: data });
    if (!toujoursLa()) return;
    dessinerContenu(data);
    message('');
  } catch (e) {
    if (!toujoursLa()) return;
    message(contenuCourant ? 'Version gardée sur l’appareil (mise à jour impossible : ' + e.message + ')'
      : 'Impossible de lire cette recette : ' + e.message);
  }
}

async function chargerPhotoRecette(recette, toujoursLa) {
  const montrer = (src) => {
    if (!toujoursLa()) return;
    photoCourante = src;
    if (src) mettreImage($('photo-recette'), src);
    else $('photo-recette').textContent = 'Pas de photo';
  };
  const gardee = await lire('photos', recette.id);
  if (gardee) montrer(gardee.src);
  if (gardee && gardee.v === recette.vPhoto) return;
  if (reglages.photos === 'aucune' || !navigator.onLine || !configure()) {
    if (!gardee && toujoursLa()) $('photo-recette').textContent = 'Photo non téléchargée';
    return;
  }
  const reponse = await source.photo(recette.id);
  const src = reponse.src ? await reduire(reponse.src) : '';
  if (photoVoulue(recette)) await ecrire('photos', recette.id, { v: recette.vPhoto, src: src });
  montrer(src);
}

// ---------- 8. Synchronisation ----------
const sync = { enCours: false, arret: false, relancer: false };

function etatSync(texte) {
  $('etat-sync').textContent = texte;
  $('etat-sync').hidden = !texte;
  $('r-etat').textContent = texte;
}

const photoVoulue = (r) => reglages.photos === 'toutes' || (reglages.photos === 'favoris' && r.favori);

function reduire(src) {
  return new Promise((resoudre, rejeter) => {
    const image = new Image();
    image.onload = () => {
      const echelle = Math.min(1, TAILLE_PHOTO / Math.max(image.width, image.height));
      const toile = document.createElement('canvas');
      toile.width = Math.max(1, Math.round(image.width * echelle));
      toile.height = Math.max(1, Math.round(image.height * echelle));
      const dessin = toile.getContext('2d');
      dessin.fillStyle = '#fff';
      dessin.fillRect(0, 0, toile.width, toile.height);
      dessin.drawImage(image, 0, 0, toile.width, toile.height);
      resoudre(toile.toDataURL('image/jpeg', 0.8));
    };
    image.onerror = () => rejeter(new Error('image illisible'));
    image.src = src;
  });
}

// Ce qui manque ou a changé. Les recettes récentes puis les favorites passent d'abord.
async function aTelecharger(magasin, champ, filtre) {
  const rang = new Map(preferences.historique.map((id, i) => [id, i]));
  const poids = (r) => (rang.has(r.id) ? rang.get(r.id) : r.favori ? 1000 : 2000);
  const manquantes = [];
  for (const r of [...RECETTES].filter(filtre).sort((a, b) => poids(a) - poids(b))) {
    const garde = await lire(magasin, r.id);
    if (!garde || garde.v !== r[champ]) manquantes.push(r);
  }
  return manquantes;
}

// Efface ce qui ne correspond plus à rien (recette supprimée, mode photos réduit).
async function nettoyer() {
  const toutes = new Set(RECETTES.map((r) => r.id));
  const photosVoulues = new Set(RECETTES.filter(photoVoulue).map((r) => r.id));
  for (const id of await clesDe('textes')) if (!toutes.has(id)) await effacer('textes', id);
  for (const id of await clesDe('photos')) if (!photosVoulues.has(id)) await effacer('photos', id);
}

async function syncTextes() {
  let restantes = await aTelecharger('textes', 'vTexte', () => true);
  const total = restantes.length;
  let erreurs = 0;
  while (restantes.length && !sync.arret) {
    etatSync('Textes : ' + (total - restantes.length) + ' / ' + total);
    const lot = restantes.slice(0, TAILLE_LOT);
    const reponse = await source.textes(lot.map((r) => r.id));
    const traitees = new Set();
    for (const r of lot) {
      if (reponse.recettes[r.id]) {
        await ecrire('textes', r.id, { v: r.vTexte, data: reponse.recettes[r.id] });
        traitees.add(r.id);
      } else if (reponse.erreurs[r.id]) {
        console.warn(r.nom + ' : ' + reponse.erreurs[r.id]);
        erreurs++;
        traitees.add(r.id);
      }
    }
    if (!traitees.size) throw new ErreurSource('La source n’avance plus.', 'erreur');
    restantes = restantes.filter((r) => !traitees.has(r.id));
  }
  return erreurs;
}

async function syncPhotos() {
  const file = await aTelecharger('photos', 'vPhoto', photoVoulue);
  const total = file.length;
  let faites = 0;
  let erreurs = 0;
  let suite = 0;      // erreurs d'affilée
  let fatale = null;
  const travailleur = async () => {
    while (file.length && !sync.arret && !fatale) {
      const r = file.shift();
      try {
        const reponse = await source.photo(r.id);
        const src = reponse.src ? await reduire(reponse.src) : '';
        await ecrire('photos', r.id, { v: r.vPhoto, src: src });
        suite = 0;
      } catch (e) {
        console.warn(r.nom + ' : ' + e.message);
        erreurs++;
        suite++;
        if (e.name === 'QuotaExceededError' || e.code === 'reseau' || e.code === 'jeton' || suite >= 8) fatale = e;
      }
      faites++;
      etatSync('Photos : ' + faites + ' / ' + total);
    }
  };
  await Promise.all([travailleur(), travailleur()]);
  if (fatale) throw fatale;
  return erreurs;
}

async function synchroniser() {
  if (sync.enCours) { sync.relancer = true; return; }
  if (!configure()) return;
  if (!navigator.onLine) { etatSync('Hors ligne : recettes de l’appareil.'); return; }
  sync.enCours = true;
  sync.arret = false;
  let verrou = null;
  try {
    // Évite que l'écran s'éteigne pendant un long téléchargement (si l'appareil le permet).
    if (navigator.wakeLock) verrou = await navigator.wakeLock.request('screen').catch(() => null);
    etatSync('Mise à jour de la liste…');
    const liste = await source.liste();
    await ecrire('divers', 'liste', liste);
    appliquerListe(liste);
    await nettoyer();
    const images = await lire('divers', 'images');
    if (!images || images.v !== liste.vImages) {
      const recues = await source.images();
      IMAGES = {};
      Object.keys(recues).forEach((nom) => { IMAGES[cleImage(nom)] = recues[nom]; });
      await ecrire('divers', 'images', { v: liste.vImages, images: IMAGES });
    }
    dessinerAccueil();
    const erreursTextes = await syncTextes();
    dessinerCartes();
    const erreursPhotos = sync.arret ? 0 : await syncPhotos();
    dessinerCartes();
    const erreurs = erreursTextes + erreursPhotos;
    if (sync.arret) {
      etatSync('Synchronisation arrêtée. Elle reprendra où elle en était.');
    } else {
      await ecrire('divers', 'derniere', Date.now());
      etatSync(erreurs ? 'Terminé, ' + erreurs + ' élément(s) en erreur (réessayés la prochaine fois).' : '');
    }
  } catch (e) {
    console.warn(e);
    etatSync(e.name === 'QuotaExceededError'
      ? 'Plus de place sur l’appareil : choisis moins de photos dans Réglages.'
      : 'Synchronisation interrompue : ' + e.message + ' Elle reprendra où elle en était.');
  } finally {
    if (verrou) verrou.release().catch(() => {});
    sync.enCours = false;
    dessinerBilan();
    if (sync.relancer) {
      sync.relancer = false;
      synchroniser();
    }
  }
}


// Lien d'activation : https://…/#a=<adresse de la source>&j=<jeton>
function lireLienActivation(texte) {
  const brut = String(texte || '').trim();
  const params = new URLSearchParams(brut.includes('#') ? brut.slice(brut.indexOf('#') + 1) : brut.replace(/^#/, ''));
  const adresse = params.get('a') || '';
  const jeton = params.get('j') || '';
  return /^https:\/\/\S+$/.test(adresse) && jeton ? { adresse: adresse, jeton: jeton } : null;
}

// Lien ouvert directement : on retire aussitôt le jeton de la barre d'adresse.
async function appliquerLienOuvert() {
  if (!location.hash) return;
  const lien = lireLienActivation(location.hash);
  if (!lien && !/[#&]([aj])=/.test(location.hash)) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (!lien) return;
  if (configure() && (lien.adresse !== reglages.adresse || lien.jeton !== reglages.jeton) &&
      !confirm('Remplacer l’accès actuel par celui de ce lien ?')) return;
  reglages = Object.assign(reglages, lien);
  await ecrire('divers', 'reglages', reglages);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}


// ---------- 9. Réglages ----------
async function dessinerBilan() {
  const [textes, photos, derniere] = await Promise.all([clesDe('textes'), clesDe('photos'), lire('divers', 'derniere')]);
  let texte = RECETTES.length + ' recettes · ' + textes.length + ' textes · ' + photos.length + ' recettes vérifiées pour les photos.';
  if (navigator.storage && navigator.storage.estimate) {
    const espace = await navigator.storage.estimate();
    texte += ' Espace utilisé : ' + ((espace.usage || 0) / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Mo.';
  }
  if (derniere) texte += ' Dernière synchronisation complète : ' + new Date(derniere).toLocaleString('fr-FR') + '.';
  $('r-bilan').textContent = texte;
}

function ouvrirReglages() {
  $('r-adresse').value = reglages.adresse;
  $('r-jeton').value = reglages.jeton;
  $('r-photos').value = reglages.photos;
  $('r-message').hidden = true;
  afficherEcran('reglages');
  dessinerBilan().catch((e) => console.warn(e));
}

function messageReglages(texte) {
  $('r-message').textContent = texte;
  $('r-message').hidden = !texte;
}

async function enregistrerReglages() {
  const adresse = $('r-adresse').value.trim();
  const jeton = $('r-jeton').value.trim();
  if (!/^https:\/\/\S+$/.test(adresse) || !jeton) {
    messageReglages('Saisis une adresse qui commence par https:// et le jeton.');
    return;
  }
  reglages = Object.assign(reglages, { adresse: adresse, jeton: jeton });
  await ecrire('divers', 'reglages', reglages);
  // Demande à l'appareil de ne pas effacer les données de lui-même.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  messageReglages('Réglages enregistrés sur cet appareil.');
  synchroniser();
}

async function changerModePhotos() {
  reglages.photos = $('r-photos').value;
  await ecrire('divers', 'reglages', reglages);
  if (sync.enCours) {
    sync.arret = true;
    sync.relancer = true;
    return;
  }
  await nettoyer();
  await dessinerBilan();
  synchroniser();
}

async function viderAppareil() {
  if (sync.enCours) {
    messageReglages('Appuie d’abord sur « Arrêter », puis attends la fin du téléchargement en cours.');
    return;
  }
  if (!confirm('Effacer les recettes, les photos et le jeton de cet appareil ? Rien n’est supprimé dans Drive.')) return;
  for (const magasin of MAGASINS) await vider(magasin);
  location.reload();
}

// ---------- 10. Utile : conversions et four ----------
// [clé, nom complet, nom court, genre (v = volume, p = poids), valeur en ml ou en g]
const GROUPES_UNITES = [
  ['Volumes', [
    ['ml', 'millilitre (ml)', 'ml', 'v', 1], ['cl', 'centilitre (cl)', 'cl', 'v', 10],
    ['dl', 'décilitre (dl)', 'dl', 'v', 100], ['l', 'litre (l)', 'l', 'v', 1000],
    ['cac', 'cuillère à café (tsp)', 'c. à café', 'v', 5], ['cas', 'cuillère à soupe (tbsp)', 'c. à soupe', 'v', 15],
    ['cup', 'tasse (cup)', 'tasse(s)', 'v', 240], ['floz', 'once liquide (fl oz)', 'fl oz', 'v', 29.5735]
  ]],
  ['Poids', [
    ['g', 'gramme (g)', 'g', 'p', 1], ['kg', 'kilogramme (kg)', 'kg', 'p', 1000],
    ['oz', 'once (oz)', 'oz', 'p', 28.3495], ['lb', 'livre (lb)', 'lb', 'p', 453.592]
  ]]
];
const UNITE = {};
GROUPES_UNITES.forEach(([, liste]) => liste.forEach(([cle, , court, genre, facteur]) => {
  UNITE[cle] = { court: court, genre: genre, facteur: facteur };
}));

// Grammes pour 1 tasse (240 ml).
const INGREDIENTS = [
  ['Farine', 125], ['Sucre', 200], ['Sucre glace', 120], ['Cassonade', 215], ['Beurre', 227],
  ['Miel', 340], ['Lait / eau', 240], ['Huile', 218], ['Crème liquide', 240], ['Cacao en poudre', 90],
  ['Maïzena', 120], ['Poudre d’amandes', 96], ['Riz cru', 190], ['Flocons d’avoine', 90], ['Pépites de chocolat', 170]
];
const THERMOSTATS = [
  [1, 30, 'très doux'], [2, 60, 'très doux'], [3, 90, 'doux'], [4, 120, 'doux'], [5, 150, 'moyen'],
  [6, 180, 'moyen'], [7, 210, 'chaud'], [8, 240, 'chaud'], [9, 270, 'très chaud'], [10, 300, 'très chaud']
];
const EQUIVALENCES = [
  '1 cuillère à café (tsp) = 5 ml', '1 cuillère à soupe (tbsp) = 15 ml = 3 cuillères à café',
  '1 tasse (cup) = 240 ml = 16 cuillères à soupe', '1/2 tasse = 120 ml = 8 cuillères à soupe',
  '1/4 tasse = 60 ml = 4 cuillères à soupe', '1 once liquide (fl oz) ≈ 30 ml', '1 once (oz) ≈ 28 g',
  '1 livre (lb) ≈ 454 g = 16 oz', '1 stick de beurre = 113 g = 1/2 tasse = 8 cuillères à soupe',
  '1 œuf moyen ≈ 50 g (blanc ≈ 30 g, jaune ≈ 20 g)'
];

// Accepte 2, 1,5, 1.5, 1/2 et 1 1/2.
function lireNombre(texte) {
  const t = String(texte).trim().replace(',', '.');
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = t.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  return t === '' ? NaN : Number(t);
}

const formater = (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: x < 1 ? 3 : x < 100 ? 2 : 1 });

function remplirUnites(select, defaut) {
  GROUPES_UNITES.forEach(([groupe, liste]) => {
    const optgroup = creer('optgroup');
    optgroup.label = groupe;
    liste.forEach(([cle, nom]) => {
      const option = creer('option', '', nom);
      option.value = cle;
      optgroup.append(option);
    });
    select.append(optgroup);
  });
  select.value = defaut;
}

function majConversion() {
  const valeur = lireNombre($('u-valeur').value);
  const de = UNITE[$('u-de').value];
  const vers = UNITE[$('u-vers').value];
  $('u-note').textContent = '';
  if (!(valeur >= 0) || !isFinite(valeur)) {
    $('u-resultat').textContent = 'Entrer un nombre (ex. 2, 1,5 ou 1/2).';
    return;
  }
  const base = valeur * de.facteur;
  let resultat;
  if (de.genre === vers.genre) {
    resultat = base / vers.facteur;
  } else {
    const option = $('u-ingredient').selectedOptions[0];
    const parMl = Number(option.value) / 240;
    resultat = (de.genre === 'v' ? base * parMl : base / parMl) / vers.facteur;
    $('u-note').textContent = 'Valeur approximative pour : ' + option.textContent + ' (1 tasse ≈ ' + option.value + ' g).';
  }
  $('u-resultat').textContent = formater(valeur) + ' ' + de.court + ' = ' + formater(resultat) + ' ' + vers.court;
}

const enFahrenheit = (c) => Math.round(c * 9 / 5 + 32);

function majFour() {
  const v = lireNombre($('f4-valeur').value);
  const unite = $('f4-unite').value;
  if (!isFinite(v)) {
    $('f4-resultat').textContent = 'Entrer un nombre.';
    return;
  }
  const c = unite === 'c' ? v : unite === 'f' ? (v - 32) * 5 / 9 : v * 30;
  const th = Math.round(c / 30);
  $('f4-resultat').textContent = Math.round(c) + ' °C · ' + enFahrenheit(c) + ' °F · thermostat ' +
    (th >= 1 && th <= 10 ? (unite === 'th' ? th : '≈ ' + th) : '(hors échelle)');
}

// ---------- Calibre des huîtres ----------
const CALIBRE_HUITRES = [
  { titre: 'Huîtres creuses (poids par huître)', colonnes: ['Calibre', 'Poids'],
    lignes: [['n°5', '30 à 45 g'], ['n°4', '46 à 65 g'], ['n°3', '66 à 85 g'], ['n°2', '86 à 110 g'], ['n°1', '111 à 150 g'], ['n°0', 'plus de 151 g']],
    note: 'Plus le numéro est élevé, plus l’huître est petite.' },
  { titre: 'Huîtres plates (poids de 100 huîtres)', colonnes: ['Calibre', 'Poids'],
    lignes: [['000', '10 à 12 kg'], ['00', '9 à 10 kg'], ['0', '8 kg'], ['1', '7 kg'], ['2', '6 kg'], ['3', '5 kg'], ['4', '4 kg'], ['5', '3 kg'], ['6', '2 kg']] },
  { titre: 'Indice de remplissage (huîtres creuses)', colonnes: ['Appellation', 'Indice'],
    lignes: [['Fines', '6,5 à 10,5 (moins charnues)'], ['Spéciales', 'plus de 10,5 (plus charnues)']],
    note: 'Pousse en claire : affinage en claire, appellation régionale.' }
];

function dessinerHuitres() {
  const zone = $('u-huitres');
  if (!zone) return;
  zone.replaceChildren(...CALIBRE_HUITRES.map((bloc) => {
    const div = creer('div', 'huitres-bloc');
    const table = creer('table');
    const tete = creer('tr');
    bloc.colonnes.forEach((t) => tete.append(creer('th', '', t)));
    table.append(tete);
    bloc.lignes.forEach((valeurs) => {
      const ligne = creer('tr');
      valeurs.forEach((v) => ligne.append(creer('td', '', v)));
      table.append(ligne);
    });
    const cadre = creer('div', 'table-four');
    cadre.append(table);
    div.append(creer('h3', '', bloc.titre), cadre);
    if (bloc.note) div.append(creer('p', 'aide', bloc.note));
    return div;
  }));
}

function preparerUtile() {
  remplirUnites($('u-de'), 'cup');
  remplirUnites($('u-vers'), 'g');
  INGREDIENTS.forEach(([nom, grammes]) => {
    const option = creer('option', '', nom);
    option.value = String(grammes);
    $('u-ingredient').append(option);
  });
  $('u-equiv').replaceChildren(...EQUIVALENCES.map((t) => creer('li', '', t)));
  dessinerHuitres();
  const table = creer('table');
  const tete = creer('tr');
  ['Thermostat', '°C', '°F', 'Chaleur'].forEach((t) => tete.append(creer('th', '', t)));
  table.append(tete);
  THERMOSTATS.forEach(([th, c, nom]) => {
    const ligne = creer('tr');
    [th, c, enFahrenheit(c), nom].forEach((v) => ligne.append(creer('td', '', String(v))));
    table.append(ligne);
  });
  $('f4-table').replaceChildren(table);
  [['u-valeur', 'u-de', 'u-vers', 'u-ingredient'], ['f4-valeur', 'f4-unite']].forEach((ids, i) => {
    ids.forEach((id) => ['input', 'change'].forEach((ev) => $(id).addEventListener(ev, i ? majFour : majConversion)));
  });
  majConversion();
  majFour();
}

// ---------- 11. Minuteurs et chronomètres ----------
const instruments = [];
let intervalleTemps = null;
let intervalleAlarme = null;
let audio = null;

const deuxChiffres = (n) => String(n).padStart(2, '0');
const ecoule = (i) => i.cumul + (i.depart !== null ? Date.now() - i.depart : 0);

function texteDuree(ms, dixiemes) {
  ms = Math.max(0, ms);
  const total = Math.floor(ms / 1000);
  const texte = deuxChiffres(Math.floor(total / 3600)) + ':' + deuxChiffres(Math.floor(total % 3600 / 60)) + ':' + deuxChiffres(total % 60);
  return dixiemes ? texte + ',' + Math.floor(ms % 1000 / 100) : texte;
}

function audioPret() {
  if (!audio) {
    const Contexte = window.AudioContext || window.webkitAudioContext;
    if (!Contexte) return null;
    audio = new Contexte();
  }
  if (audio.state === 'suspended') audio.resume();
  return audio;
}

function sonnerie() {
  const contexte = audioPret();
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!contexte) return;
  const debut = contexte.currentTime;
  [0, 0.28, 0.56].forEach((decalage) => {
    const oscillateur = contexte.createOscillator();
    const volume = contexte.createGain();
    oscillateur.frequency.value = 880;
    volume.gain.setValueAtTime(0.0001, debut + decalage);
    volume.gain.exponentialRampToValueAtTime(0.35, debut + decalage + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, debut + decalage + 0.2);
    oscillateur.connect(volume);
    volume.connect(contexte.destination);
    oscillateur.start(debut + decalage);
    oscillateur.stop(debut + decalage + 0.22);
  });
}

function majInstruments() {
  const sonne = instruments.some((i) => i.etat === 'sonne');
  if (sonne && !intervalleAlarme) {
    sonnerie();
    intervalleAlarme = setInterval(sonnerie, 1800);
  } else if (!sonne && intervalleAlarme) {
    clearInterval(intervalleAlarme);
    intervalleAlarme = null;
  }
  const actifs = instruments.filter((i) => i.etat === 'marche' || i.etat === 'sonne').length;
  $('btn-minuteur').textContent = 'Minuteur / Chrono' + (actifs ? ' (' + actifs + ')' : '');
  $('btn-minuteur').classList.toggle('sonne', sonne);
}

function dessinerInstrument(i) {
  const valeur = ecoule(i);
  if (i.genre === 'minuteur') {
    i.temps.textContent = texteDuree(Math.ceil(Math.max(0, i.duree - valeur) / 1000) * 1000);
    i.cadran.style.setProperty('--progression', Math.min(100, valeur / i.duree * 100) + '%');
  } else {
    i.temps.textContent = texteDuree(valeur, true);
  }
  i.carte.dataset.etat = i.etat;
  i.principal.textContent = { arret: 'Démarrer', marche: 'Pause', pause: 'Reprendre', sonne: 'Arrêter l’alarme' }[i.etat];
  i.raz.disabled = i.etat === 'arret' && valeur === 0;
}

function tic() {
  let termine = false;
  instruments.forEach((i) => {
    if (i.etat === 'marche' && i.genre === 'minuteur' && ecoule(i) >= i.duree) {
      i.cumul = i.duree;
      i.depart = null;
      i.etat = 'sonne';
      termine = true;
      dessinerInstrument(i);
    } else if (i.etat === 'marche') dessinerInstrument(i);
  });
  if (termine) majInstruments();
  if (!instruments.some((i) => i.etat === 'marche')) {
    clearInterval(intervalleTemps);
    intervalleTemps = null;
  }
}

function remettre(i) {
  i.cumul = 0;
  i.depart = null;
  i.etat = 'arret';
}

function apres(i) {
  dessinerInstrument(i);
  majInstruments();
}

function actionPrincipale(i) {
  audioPret();
  if (i.etat === 'arret' || i.etat === 'pause') {
    i.depart = Date.now();
    i.etat = 'marche';
    if (!intervalleTemps) intervalleTemps = setInterval(tic, 100);
  } else if (i.etat === 'marche') {
    i.cumul = ecoule(i);
    i.depart = null;
    i.etat = 'pause';
  } else remettre(i);
  apres(i);
}

function creerInstrument(genre, nom, duree, conteneur) {
  const defaut = genre === 'minuteur' ? 'Minuteur' : 'Chronomètre';
  const i = { genre: genre, nom: nom || defaut, duree: duree, cumul: 0, depart: null, etat: 'arret' };
  i.titre = creer('span', 'instrument-nom', i.nom);
  const renommer = creerBouton('mini-action', '✎', () => {
    const nouveau = prompt('Nom de cet instrument :', i.nom);
    if (nouveau === null) return;
    i.nom = nouveau.trim() || defaut;
    i.titre.textContent = i.nom;
  });
  renommer.setAttribute('aria-label', 'Renommer');
  const supprimer = creerBouton('mini-action', '×', () => {
    instruments.splice(instruments.indexOf(i), 1);
    i.carte.remove();
    majInstruments();
  });
  supprimer.setAttribute('aria-label', 'Supprimer');
  const actions = creer('div', 'instrument-actions');
  actions.append(renommer, supprimer);
  const tete = creer('div', 'instrument-tete');
  tete.append(i.titre, actions);
  i.temps = creer('div', 'instrument-temps');
  let affichage = i.temps;
  if (genre === 'minuteur') {
    i.cadran = creer('div', 'cadran');
    i.cadran.append(i.temps);
    affichage = i.cadran;
  }
  i.principal = creerBouton('bouton principal', '', () => actionPrincipale(i));
  i.raz = creerBouton('bouton doux', 'Remettre à zéro', () => { remettre(i); apres(i); });
  const boutons = creer('div', 'groupe');
  boutons.append(i.principal, i.raz);
  i.carte = creer('div', 'instrument');
  i.carte.append(tete, affichage, boutons);
  conteneur.append(i.carte);
  instruments.push(i);
  apres(i);
}

function ajouterMinuteur() {
  audioPret();
  const valeurs = ['mn-h', 'mn-m', 'mn-s'].map((id) => Number($(id).value.trim() || 0));
  if (!valeurs.every((n) => Number.isInteger(n) && n >= 0)) return alert('Entre des nombres entiers positifs ou nuls.');
  const ms = ((valeurs[0] * 60 + valeurs[1]) * 60 + valeurs[2]) * 1000;
  if (ms <= 0 || ms > 99 * 3600 * 1000) return alert('Entre une durée entre 1 seconde et 99 heures.');
  creerInstrument('minuteur', $('mn-nom').value.trim(), ms, $('mn-liste'));
  $('mn-nom').value = '';
}

// ---------- 12. Export en PDF ou en image (tout sur l'appareil) ----------
let fichierExporte = null;
let numeroExport = 0;

const PAGE_L = 1240;
const PAGE_H = 1754;
const MARGE = 90;
const UTILE = PAGE_L - 2 * MARGE;

const police = (taille, graisse, titre) =>
  (graisse || 400) + ' ' + taille + 'px ' + (titre ? "'Young Serif', Georgia, serif" : "'Newsreader', Georgia, serif");

const chargerImage = (src) => new Promise((resoudre) => {
  const image = new Image();
  image.onload = () => resoudre(image);
  image.onerror = () => resoudre(null);
  image.src = src;
});

function couper(dessin, texte, largeur) {
  const lignes = [];
  let ligne = '';
  String(texte).split(/\s+/).filter(Boolean).forEach((mot) => {
    const essai = ligne ? ligne + ' ' + mot : mot;
    if (dessin.measureText(essai).width <= largeur) { ligne = essai; return; }
    if (ligne) lignes.push(ligne);
    ligne = '';
    Array.from(mot).forEach((lettre) => {
      if (ligne && dessin.measureText(ligne + lettre).width > largeur) {
        lignes.push(ligne);
        ligne = '';
      }
      ligne += lettre;
    });
  });
  if (ligne) lignes.push(ligne);
  return lignes;
}

// La recette devient une suite de blocs : une hauteur et une façon de se dessiner.
function composerBlocs(nom, contenu, photo, avecNote) {
  const mesure = document.createElement('canvas').getContext('2d');
  const blocs = [];
  const espace = (h) => blocs.push({ h: h, espace: true, dessiner: () => {} });
  const ajouter = (texte, o) => {
    mesure.font = police(o.taille, o.graisse, o.titre);
    const retrait = o.retrait || 0;
    couper(mesure, texte, UTILE - retrait).forEach((ligne, i) => {
      blocs.push({
        h: Math.round(o.taille * 1.45),
        garder: o.garder,
        dessiner: (d, y) => {
          d.font = police(o.taille, o.graisse, o.titre);
          d.fillStyle = o.couleur || '#222A20';
          d.fillText(ligne, MARGE + retrait, y);
          if (i === 0 && o.puce) {
            d.fillStyle = '#26402F';
            d.font = police(o.taille, 600);
            d.fillText(o.puce, MARGE, y);
          }
        }
      });
    });
  };
  const section = (titre) => {
    espace(30);
    ajouter(titre, { taille: 40, titre: true, couleur: '#26402F', garder: true });
    espace(8);
    blocs[blocs.length - 1].garder = true;
  };

  ajouter(nom, { taille: 60, titre: true, couleur: '#26402F' });
  const infos = [contenu.personnes, contenu.temps && 'Préparation : ' + contenu.temps].filter(Boolean);
  if (infos.length) ajouter(infos.join(' · '), { taille: 30, graisse: 600 });
  if (photo) {
    const echelle = Math.min(UTILE / photo.width, 620 / photo.height);
    const l = photo.width * echelle;
    const h = photo.height * echelle;
    espace(20);
    blocs.push({ h: h, dessiner: (d, y) => d.drawImage(photo, (PAGE_L - l) / 2, y, l, h) });
  }
  if (avecNote && contenu.note) {
    section('Mes notes');
    contenu.note.split('\n').forEach((t) => ajouter(t, { taille: 32 }));
  }
  if (contenu.ingredients.length) {
    section('Ingrédients');
    contenu.ingredients.forEach((t) => ajouter(t, { taille: 32, retrait: 40, puce: '•' }));
  }
  if (contenu.etapes.length) {
    section('Préparation');
    contenu.etapes.forEach((t, i) => {
      ajouter(t, { taille: 32, retrait: 60, puce: (i + 1) + '.' });
      espace(14);
    });
  }
  return blocs;
}

// Pages A4, sans laisser un titre seul en bas.
function paginer(blocs) {
  const pages = [[]];
  let y = MARGE;
  blocs.forEach((bloc, i) => {
    let besoin = bloc.h;
    for (let j = i; blocs[j] && blocs[j].garder && blocs[j + 1]; j++) besoin += blocs[j + 1].h;
    if (y + besoin > PAGE_H - MARGE && y > MARGE) {
      pages.push([]);
      y = MARGE;
    }
    if (bloc.espace && y === MARGE) return;
    pages[pages.length - 1].push({ bloc: bloc, y: y });
    y += bloc.h;
  });
  return pages.filter((page) => page.length);
}

function dessinerToile(placements, hauteur) {
  const echelle = Math.min(1, Math.sqrt(15000000 / (PAGE_L * hauteur)));
  const toile = document.createElement('canvas');
  toile.width = Math.round(PAGE_L * echelle);
  toile.height = Math.round(hauteur * echelle);
  const d = toile.getContext('2d');
  d.scale(echelle, echelle);
  d.fillStyle = '#FFFFFF';
  d.fillRect(0, 0, PAGE_L, hauteur);
  d.textBaseline = 'top';
  placements.forEach((p) => p.bloc.dessiner(d, p.y));
  return toile;
}

function creerImageLongue(blocs) {
  let y = MARGE;
  const placements = blocs.map((bloc) => {
    const place = { bloc: bloc, y: y };
    y += bloc.h;
    return place;
  });
  return dessinerToile(placements, Math.ceil(y + MARGE));
}

const octetsDe = (dataUrl) => Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));

// Un PDF minimal : chaque page contient une image JPEG en pleine page A4.
function creerPdf(toiles) {
  const encodeur = new TextEncoder();
  const morceaux = [];
  const positions = [];
  let taille = 0;
  const ecrireOctets = (x) => {
    const octets = typeof x === 'string' ? encodeur.encode(x) : x;
    morceaux.push(octets);
    taille += octets.length;
  };
  const objet = (n, entete, flux) => {
    positions[n] = taille;
    ecrireOctets(n + ' 0 obj\n' + entete + '\n');
    if (flux) {
      ecrireOctets('stream\n');
      ecrireOctets(flux);
      ecrireOctets('\nendstream\n');
    }
    ecrireOctets('endobj\n');
  };
  ecrireOctets('%PDF-1.4\n');
  objet(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objet(2, '<< /Type /Pages /Count ' + toiles.length + ' /Kids [' + toiles.map((t, i) => (3 + i * 3) + ' 0 R').join(' ') + '] >>');
  toiles.forEach((toile, i) => {
    const n = 3 + i * 3;
    const jpeg = octetsDe(toile.toDataURL('image/jpeg', 0.9));
    const commandes = 'q 595 0 0 842 0 0 cm /Im Do Q';
    objet(n, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im ' + (n + 2) + ' 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>');
    objet(n + 1, '<< /Length ' + commandes.length + ' >>', commandes);
    objet(n + 2, '<< /Type /XObject /Subtype /Image /Width ' + toile.width + ' /Height ' + toile.height +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>', jpeg);
  });
  const debutTable = taille;
  const total = positions.length;
  ecrireOctets('xref\n0 ' + total + '\n0000000000 65535 f \n');
  for (let n = 1; n < total; n++) ecrireOctets(String(positions[n]).padStart(10, '0') + ' 00000 n \n');
  ecrireOctets('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + debutTable + '\n%%EOF');
  return new Blob(morceaux, { type: 'application/pdf' });
}

const nomFichier = (nom, extension) =>
  (nom.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'recette') + '.' + extension;

function viderExport() {
  numeroExport++;
  fichierExporte = null;
  $('export-resultat').hidden = true;
  $('export-apercu').removeAttribute('src');
  $('export-message').textContent = '';
}

function ouvrirExport() {
  if (!contenuCourant) return;
  viderExport();
  $('export-ligne-note').hidden = !contenuCourant.note;
  $('fenetre-export').showModal();
}

async function preparerExport(format) {
  viderExport();
  const numero = numeroExport;
  const nom = decouperNom(recetteCourante.nom).nom;
  const contenu = contenuCourant;
  $('export-message').textContent = 'Préparation du fichier…';
  try {
    if (document.fonts) {
      await Promise.all([police(32), police(32, 600), police(40, 400, true)].map((p) => document.fonts.load(p))).catch(() => {});
    }
    const photo = photoCourante ? await chargerImage(photoCourante) : null;
    const blocs = composerBlocs(nom, contenu, photo, $('export-note').checked);
    let blob;
    let apercu;
    let detail;
    if (format === 'pdf') {
      const toiles = paginer(blocs).map((page) => dessinerToile(page, PAGE_H));
      blob = creerPdf(toiles);
      apercu = toiles[0].toDataURL('image/jpeg', 0.8);
      detail = 'PDF prêt (' + toiles.length + ' page(s)). Aperçu de la première page.';
    } else {
      apercu = creerImageLongue(blocs).toDataURL('image/png');
      blob = new Blob([octetsDe(apercu)], { type: 'image/png' });
      detail = 'Image prête. Un appui long sur l’aperçu permet aussi de l’enregistrer.';
    }
    if (numero !== numeroExport) return;
    fichierExporte = new File([blob], nomFichier(nom, format === 'pdf' ? 'pdf' : 'png'), { type: blob.type });
    $('export-apercu').src = apercu;
    $('export-apercu').className = format === 'pdf' ? '' : 'image';
    $('export-message').textContent = detail + (photo ? '' : ' Cet export ne contient pas de photo.');
    $('export-partager').hidden = !(navigator.canShare && navigator.canShare({ files: [fichierExporte] }));
    $('export-resultat').hidden = false;
  } catch (e) {
    if (numero === numeroExport) $('export-message').textContent = 'Export impossible : ' + e.message;
  }
}

function partagerExport() {
  if (!fichierExporte) return;
  navigator.share({ files: [fichierExporte] }).catch((e) => {
    if (e.name !== 'AbortError') $('export-message').textContent = 'Partage impossible. Utilise « Télécharger ».';
  });
}

function telechargerExport() {
  if (!fichierExporte) return;
  const adresse = URL.createObjectURL(fichierExporte);
  const lien = creer('a');
  lien.href = adresse;
  lien.download = fichierExporte.name;
  $('fenetre-export').append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 60000);
}

// ---------- 13. Service worker ----------
function installerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const dejaControlee = Boolean(navigator.serviceWorker.controller);
  let recharge = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!dejaControlee || recharge) return;
    recharge = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((inscription) => {
    const proposer = (travailleur) => {
      if (!travailleur || !navigator.serviceWorker.controller) return;
      $('bandeau-maj').hidden = false;
      $('btn-maj').onclick = () => travailleur.postMessage('activer');
    };
    proposer(inscription.waiting);
    inscription.addEventListener('updatefound', () => {
      const nouveau = inscription.installing;
      nouveau.addEventListener('statechange', () => { if (nouveau.state === 'installed') proposer(nouveau); });
    });
  }).catch((e) => console.warn('Mode hors ligne indisponible : ' + e.message));
}

// ---------- 14. Réactions aux clics et démarrage ----------
function brancher() {
  const clic = (id, action) => $(id).addEventListener('click', action);
  clic('btn-accueil', () => choisir('Toutes'));
  clic('btn-menu', () => {
    $('menu').hidden = !$('menu').hidden;
    $('btn-menu').setAttribute('aria-expanded', String(!$('menu').hidden));
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.zone-menu')) fermerMenu(); });
  clic('btn-retirer', () => {
    preferences.epinglees = epinglees().filter((nom) => nom !== selection);
    sauverPreferences();
    choisir('Toutes');
  });
  $('recherche').addEventListener('input', dessinerAccueil);
  $('tri').addEventListener('change', () => {
    preferences.tri = $('tri').value;
    sauverPreferences();
    dessinerCartes();
  });
  clic('r-activer', () => {
    const lien = lireLienActivation($('r-lien').value);
    if (!lien) return messageReglages('Ce lien n’est pas valide : copie-le en entier.');
    $('r-adresse').value = lien.adresse;
    $('r-jeton').value = lien.jeton;
    $('r-lien').value = '';
    enregistrerReglages().catch((e) => messageReglages(e.message));
  });
  clic('btn-utile', () => afficherEcran('utile'));
  clic('btn-minuteur', () => afficherEcran('minuteur'));
  clic('btn-reglages', ouvrirReglages);
  document.querySelectorAll('.retour').forEach((b) => b.addEventListener('click', () => {
    recetteCourante = null;
    dessinerAccueil();
    afficherEcran('accueil');
  }));

  clic('r-enregistrer', () => enregistrerReglages().catch((e) => messageReglages(e.message)));
  $('r-photos').addEventListener('change', () => changerModePhotos().catch((e) => messageReglages(e.message)));
  clic('r-sync', () => {
    if (!configure()) return messageReglages('Enregistre d’abord l’adresse et le jeton.');
    if (!sync.enCours) synchroniser();
  });
  clic('r-arreter', () => { sync.arret = true; sync.relancer = false; });
  clic('r-vider', () => viderAppareil().catch((e) => messageReglages(e.message)));

  clic('mn-ajouter', ajouterMinuteur);
  clic('mn-test', sonnerie);
  clic('ch-ajouter', () => {
    audioPret();
    creerInstrument('chrono', $('ch-nom').value.trim(), 0, $('ch-liste'));
    $('ch-nom').value = '';
  });

  clic('btn-exporter', ouvrirExport);
  clic('export-pdf', () => preparerExport('pdf'));
  clic('export-image', () => preparerExport('image'));
  $('export-note').addEventListener('change', viderExport);
  clic('export-partager', partagerExport);
  clic('export-telecharger', telechargerExport);
  clic('export-fermer', () => $('fenetre-export').close());
  $('fenetre-export').addEventListener('close', viderExport);

  window.addEventListener('online', () => synchroniser());
  window.addEventListener('offline', () => etatSync('Hors ligne : recettes de l’appareil.'));
  // Au retour dans l'appli, nouvelle vérification (au plus une fois toutes les 10 minutes).
  let derniereVerification = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - derniereVerification < 600000) return;
    derniereVerification = Date.now();
    synchroniser();
  });
}

async function demarrer() {
  brancher();
  preparerUtile();
  installerServiceWorker();
  try {
    reglages = Object.assign(reglages, await lire('divers', 'reglages'));
    await appliquerLienActivation();    
    preferences = Object.assign(preferences, await lire('divers', 'preferences'));
    const images = await lire('divers', 'images');
    IMAGES = images ? images.images : {};
    const liste = await lire('divers', 'liste');
    if (liste) appliquerListe(liste);
    $('tri').replaceChildren(...TRIS.map(([cle, nom]) => {
      const option = creer('option', '', nom);
      option.value = cle;
      return option;
    }));
    $('tri').value = triChoisi()[0];
  } catch (e) {
    etatSync('Stockage de l’appareil indisponible (navigation privée ?) : ' + e.message);
    return;
  }
  dessinerAccueil();
  if (!configure()) ouvrirReglages();
  else synchroniser();
}

demarrer();
