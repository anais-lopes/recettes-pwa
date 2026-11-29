'use strict';
// Mes recettes (PWA, lecture seule). Toute la partie « source de données » est dans l'objet Source :
// pour passer au NAS plus tard, il suffira de changer l'adresse dans les réglages (ou ce seul objet).

const $ = (id) => document.getElementById(id);
function el(balise, classe, texte) {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte) e.textContent = texte;
  return e;
}
const reglage = (cle, defaut) => localStorage.getItem(cle) || defaut || '';

// ---------- Base locale (IndexedDB) : recettes, photos, infos générales ----------
const base = new Promise((ok, ko) => {
  const r = indexedDB.open('recettes-pwa', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('recettes', { keyPath: 'id' });
    r.result.createObjectStore('photos');
    r.result.createObjectStore('meta');
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
const tx = (magasin, mode, action) => base.then((db) => new Promise((ok, ko) => {
  const t = db.transaction(magasin, mode);
  const demande = action(t.objectStore(magasin));
  t.oncomplete = () => ok(demande ? demande.result : undefined);
  t.onerror = () => ko(t.error);
}));
const lire = (m, cle) => tx(m, 'readonly', (o) => o.get(cle));
const tout = (m) => tx(m, 'readonly', (o) => o.getAll());
const ecrire = (m, valeur, cle) => tx(m, 'readwrite', (o) => o.put(valeur, cle));
const effacer = (m, cle) => tx(m, 'readwrite', (o) => o.delete(cle));
const vider = (m) => tx(m, 'readwrite', (o) => o.clear());
const ecrireLot = (m, valeurs) => tx(m, 'readwrite', (o) => { valeurs.forEach((v) => o.put(v)); });

// ---------- Source de données (Apps Script aujourd'hui, NAS demain) ----------
const Source = {
  async appeler(params) {
    const q = new URLSearchParams(Object.assign({}, params, { jeton: reglage('jeton') }));
    const reponse = await fetch(reglage('url') + '?' + q);
    const donnees = await reponse.json();
    if (donnees.erreur) throw new Error(donnees.erreur === 'jeton' ? 'jeton refusé' : donnees.erreur);
    return donnees;
  },
  liste() { return this.appeler({ api: 'liste' }); },
  recettes(ids) { return this.appeler({ api: 'recettes', ids: ids.join(',') }); },
  photos(ids) { return this.appeler({ api: 'photo', ids: ids.join(',') }); }
};

// ---------- État ----------
let recettes = [];
let rubriques = [];
let smiley = '';
let selection = 'Toutes';
let enSync = false;

function etat(texte) {
  $('etat').textContent = texte || '';
  $('etat').hidden = !texte;
}

// ---------- Photos : réduites à 600 px avant d'être gardées ----------
function reduire(src, max) {
  return new Promise((ok) => {
    const image = new Image();
    image.onload = () => {
      const echelle = Math.min(1, max / Math.max(image.width, image.height));
      const toile = document.createElement('canvas');
      toile.width = Math.round(image.width * echelle);
      toile.height = Math.round(image.height * echelle);
      const d = toile.getContext('2d');
      d.fillStyle = '#fff';
      d.fillRect(0, 0, toile.width, toile.height);
      d.drawImage(image, 0, 0, toile.width, toile.height);
      ok(toile.toDataURL('image/jpeg', 0.8));
    };
    image.onerror = () => ok('');
    image.src = src;
  });
}

// ---------- Synchronisation (reprenable : chaque lot est enregistré avant le suivant) ----------
const LOT_TEXTE = 8;
const LOT_PHOTOS = 2;

async function synchroniser() {
  if (enSync) return;
  if (!reglage('url') || !reglage('jeton')) return etat('Ouvre les réglages pour indiquer l’adresse et le jeton.');
  if (!navigator.onLine) return etat('Pas de connexion : la synchronisation reprendra à la prochaine ouverture en ligne.');
  enSync = true;
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    etat('Récupération de la liste des recettes…');
    const liste = await Source.liste();
    rubriques = liste.rubriques;
    smiley = liste.smiley || '';
    await ecrire('meta', { rubriques: rubriques, smiley: smiley }, 'infos');

    const locales = new Map(recettes.map((r) => [r.id, r]));
    const vides = { personnes: '', temps: '', ingredients: [], etapes: [], note: '', versionLue: null };
    const nouvelles = liste.recettes.map((r) => Object.assign({}, vides, locales.get(r.id), r));
    const presentes = new Set(nouvelles.map((r) => r.id));
    for (const r of recettes) {
      if (!presentes.has(r.id)) { await effacer('recettes', r.id); await effacer('photos', r.id); }
    }
    await ecrireLot('recettes', nouvelles);
    recettes = nouvelles;
    dessinerRubriques();
    majAffichage();

    // 1. Le texte (rapide)
    const parId = new Map(recettes.map((r) => [r.id, r]));
    const aLire = recettes.filter((r) => r.versionLue !== r.modif);
    for (let i = 0; i < aLire.length; i += LOT_TEXTE) {
      etat('Recettes : ' + i + ' / ' + aLire.length);
      const reponse = await Source.recettes(aLire.slice(i, i + LOT_TEXTE).map((r) => r.id));
      const faits = [];
      reponse.recettes.filter((x) => !x.erreur).forEach((x) => {
        const r = parId.get(x.id);
        if (!r) return;
        Object.assign(r, { personnes: x.personnes, temps: x.temps, ingredients: x.ingredients, etapes: x.etapes, note: x.note || '', versionLue: r.modif });
        faits.push(r);
      });
      await ecrireLot('recettes', faits);
      majAffichage();
    }

    // 2. Les photos (plus lent), selon le réglage
    const mode = reglage('photos', 'toutes');
    if (mode !== 'aucune') {
      const manquantes = [];
      for (const r of recettes) {
        if (mode === 'favoris' && !r.favori) continue;
        const p = await lire('photos', r.id);
        if (!p || p.version !== r.modif) manquantes.push(r);
      }
      for (let i = 0; i < manquantes.length; i += LOT_PHOTOS) {
        etat('Photos : ' + i + ' / ' + manquantes.length);
        const lot = manquantes.slice(i, i + LOT_PHOTOS);
        const reponse = await Source.photos(lot.map((r) => r.id));
        for (const r of lot) {
          const src = reponse.photos[r.id];
          await ecrire('photos', { version: r.modif, src: src ? await reduire(src, 600) : '' }, r.id);
        }
        majAffichage();
      }
    }
    localStorage.setItem('derniere', new Date().toISOString());
    etat('');
  } catch (erreur) {
    etat('Synchronisation interrompue : ' + erreur.message + '. Elle reprendra là où elle s’est arrêtée.');
  }
  enSync = false;
  majAffichage();
}

// ---------- Accueil ----------
function dessinerRubriques() {
  const noms = ['Toutes', 'Favoris'].concat(rubriques);
  $('rubriques').replaceChildren(...noms.map((nom) => {
    const bouton = el('button', 'etiquette' + (nom === selection ? ' actif' : ''), nom);
    bouton.type = 'button';
    bouton.addEventListener('click', () => {
      selection = nom;
      $('recherche').value = '';
      dessinerRubriques();
      majAffichage();
    });
    return bouton;
  }));
}

function visibles() {
  const texte = $('recherche').value.trim().toLowerCase();
  let liste = recettes;
  if (texte) liste = liste.filter((r) => r.nom.toLowerCase().includes(texte));
  else if (selection === 'Favoris') liste = liste.filter((r) => r.favori);
  else if (selection !== 'Toutes') liste = liste.filter((r) => r.rubriques.includes(selection));
  const recentes = !texte && selection === 'Toutes';
  liste = [...liste].sort(recentes
    ? (a, b) => (b.modif || '').localeCompare(a.modif || '')
    : (a, b) => a.nom.localeCompare(b.nom, 'fr'));
  return recentes ? liste.slice(0, 24) : texte ? liste.slice(0, 60) : liste;
}

function carte(r) {
  const bouton = el('button', 'carte');
  bouton.type = 'button';
  const cadre = el('div', 'photo');
  lire('photos', r.id).then((p) => {
    if (!p || !p.src) return;
    const image = el('img');
    image.src = p.src;
    image.alt = '';
    cadre.prepend(image);
  });
  if (r.favori && smiley) {
    const mini = el('img', 'mini');
    mini.src = smiley;
    mini.alt = 'Favori';
    cadre.append(mini);
  }
  const corps = el('div', 'corps');
  corps.append(el('span', 'titre', r.nom));
  const infos = [r.temps, r.personnes].filter(Boolean).join(' · ');
  if (infos) corps.append(el('span', 'infos', infos));
  bouton.append(cadre, corps);
  bouton.addEventListener('click', () => { location.hash = 'r=' + encodeURIComponent(r.id); });
  return bouton;
}

function majAffichage() {
  const liste = visibles();
  $('cartes').replaceChildren(...liste.map(carte));
  $('vide').hidden = liste.length > 0;
}

// ---------- Page recette ----------
function dessinerRecette(r) {
  $('nom').textContent = r.nom;
  $('etiquettes').replaceChildren(...r.rubriques.map((n) => el('span', 'etiquette', n)));
  const infos = [r.personnes, r.temps && 'Préparation : ' + r.temps].filter(Boolean).join(' · ');
  $('infos').textContent = infos;
  $('infos').hidden = !infos;
  $('bloc-note').hidden = !r.note;
  $('note').textContent = r.note || '';
  $('ingredients').replaceChildren(...r.ingredients.map((t) => el('li', '', t)));
  const etapes = r.etapes.map((t) => { const li = el('li'); li.append(el('span', '', t)); return li; });
  if (r.versionLue !== r.modif) {
    const li = el('li');
    li.append(el('span', '', 'Le contenu de cette recette n’est pas encore téléchargé : lance une synchronisation.'));
    etapes.push(li);
  }
  $('etapes').replaceChildren(...etapes);
  $('photo').replaceChildren();
  lire('photos', r.id).then((p) => {
    if (!p || !p.src) return;
    const image = el('img');
    image.src = p.src;
    image.alt = '';
    $('photo').prepend(image);
  });
  window.scrollTo(0, 0);
}

function route() {
  const m = location.hash.match(/^#r=(.+)$/);
  const r = m && recettes.find((x) => x.id === decodeURIComponent(m[1]));
  $('accueil').hidden = Boolean(r);
  $('recette').hidden = !r;
  if (r) dessinerRecette(r);
}
window.addEventListener('hashchange', route);
$('retour').addEventListener('click', () => { location.hash = ''; });
$('recherche').addEventListener('input', majAffichage);

// ---------- Réglages ----------
function infoReglages() {
  const derniere = reglage('derniere');
  let texte = derniere ? 'Dernière synchronisation : ' + new Date(derniere).toLocaleString('fr-FR') + '. ' : 'Jamais synchronisée. ';
  texte += recettes.length + ' recettes sur cet appareil.';
  $('r-info').textContent = texte;
  if (navigator.storage && navigator.storage.estimate) {
    navigator.storage.estimate().then((e) => { $('r-info').textContent = texte + ' Espace utilisé : ' + Math.round((e.usage || 0) / 1e6) + ' Mo.'; });
  }
}
$('btn-reglages').addEventListener('click', () => {
  $('r-url').value = reglage('url');
  $('r-jeton').value = reglage('jeton');
  $('r-photos').value = reglage('photos', 'toutes');
  infoReglages();
  $('reglages').showModal();
});
$('r-sync').addEventListener('click', () => {
  localStorage.setItem('url', $('r-url').value.trim());
  localStorage.setItem('jeton', $('r-jeton').value.trim());
  localStorage.setItem('photos', $('r-photos').value);
  $('reglages').close();
  synchroniser();
});
$('r-vider').addEventListener('click', async () => { await vider('photos'); majAffichage(); infoReglages(); });
$('r-fermer').addEventListener('click', () => $('reglages').close());

// ---------- Démarrage ----------
(async function demarrer() {
  recettes = await tout('recettes');
  const infos = await lire('meta', 'infos');
  if (infos) { rubriques = infos.rubriques || []; smiley = infos.smiley || ''; }
  dessinerRubriques();
  majAffichage();
  route();
  if (reglage('url') && reglage('jeton')) synchroniser();
  else etat('Bienvenue. Ouvre les réglages pour indiquer l’adresse et le jeton, puis lance la synchronisation.');
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
