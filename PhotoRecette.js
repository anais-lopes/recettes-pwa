'use strict';
// ===== Changer ou recadrer la photo d'une recette (PWA) =====
// Chargé APRÈS app.js, maquette.js et gestion.js. Il faut une connexion et un accès en écriture.
// Ajoute trois entrées dans le menu « Modifier / Supprimer » de la page recette.
(function () {
  Object.assign(source, {
    changerPhoto(id, photo) { return this.demander('changerphoto', { id: id, photo: photo }); }
  });

  const TAILLE_ENVOI = 1600; // plus grand côté de la photo enregistrée dans le fichier Word
  let occupe = false;
  const enLigne = () => navigator.onLine && configure();

  // ---------- Fenêtre de recadrage ----------
  const fenetre = creer('dialog');
  fenetre.id = 'fenetre-recadrage';
  const cadre = creer('div');
  cadre.id = 'cadre-recadrage';
  const affichee = creer('img');
  affichee.id = 'image-recadrage';
  affichee.alt = '';
  affichee.draggable = false;
  cadre.append(affichee);
  const zoom = creer('input');
  zoom.id = 'zoom-recadrage';
  zoom.type = 'range';
  zoom.min = '1';
  zoom.max = '3';
  zoom.step = '0.01';
  zoom.value = '1';
  const etiquetteZoom = creer('label', '', 'Zoom');
  etiquetteZoom.append(zoom);
  const pied = creer('div', 'barre fin');
  pied.append(
    creerBouton('bouton doux', 'Annuler', () => fenetre.close()),
    creerBouton('bouton principal', 'Valider', valider)
  );
  fenetre.append(
    creer('h2', '', 'Recadrer la photo'),
    creer('p', 'aide', 'Glisse l’image pour la recentrer, et utilise le curseur pour zoomer.'),
    cadre, etiquetteZoom, pied
  );
  document.body.append(fenetre);

  let recadrage = null; // { image, resoudre, fw, fh, base, zoom, x, y }
  let glisse = null;

  function placer() {
    const e = recadrage;
    const s = e.base * e.zoom;
    e.x = Math.min(0, Math.max(e.fw - e.image.width * s, e.x));
    e.y = Math.min(0, Math.max(e.fh - e.image.height * s, e.y));
    affichee.style.transform = 'translate(' + e.x + 'px,' + e.y + 'px) scale(' + s + ')';
  }

  // Renvoie { src, largeur, hauteur } (JPEG recadré), ou null si annulé.
  function recadrer(src) {
    return new Promise((resoudre, rejeter) => {
      const image = new Image();
      image.onload = () => {
        fenetre.showModal();
        const fw = cadre.clientWidth;
        const fh = cadre.clientHeight;
        const base = Math.max(fw / image.width, fh / image.height); // l'image remplit le cadre
        recadrage = {
          image: image, resoudre: resoudre, fw: fw, fh: fh, base: base, zoom: 1,
          x: (fw - image.width * base) / 2, y: (fh - image.height * base) / 2
        };
        affichee.src = src;
        affichee.style.width = image.width + 'px';
        affichee.style.height = image.height + 'px';
        zoom.value = '1';
        placer();
      };
      image.onerror = () => rejeter(new Error('Cette image ne peut pas être lue.'));
      image.src = src;
    });
  }

  function valider() {
    const e = recadrage;
    if (!e) return;
    const s = e.base * e.zoom;
    const sw = e.fw / s;
    const sh = e.fh / s;
    const largeur = Math.round(Math.min(TAILLE_ENVOI, sw));
    const hauteur = Math.round(largeur * e.fh / e.fw);
    const toile = document.createElement('canvas');
    toile.width = largeur;
    toile.height = hauteur;
    const d = toile.getContext('2d');
    d.fillStyle = '#fff';
    d.fillRect(0, 0, largeur, hauteur);
    d.drawImage(e.image, -e.x / s, -e.y / s, sw, sh, 0, 0, largeur, hauteur);
    recadrage = null;
    fenetre.close();
    e.resoudre({ src: toile.toDataURL('image/jpeg', 0.85), largeur: largeur, hauteur: hauteur });
  }

  // Fermeture (Annuler ou Échap) sans validation : on renvoie null.
  fenetre.addEventListener('close', () => {
    if (!recadrage) return;
    const e = recadrage;
    recadrage = null;
    e.resoudre(null);
  });
  zoom.addEventListener('input', () => {
    if (!recadrage) return;
    const e = recadrage;
    const avant = e.base * e.zoom;
    const cx = (e.fw / 2 - e.x) / avant; // point au centre du cadre, gardé fixe
    const cy = (e.fh / 2 - e.y) / avant;
    e.zoom = Number(zoom.value);
    const apres = e.base * e.zoom;
    e.x = e.fw / 2 - cx * apres;
    e.y = e.fh / 2 - cy * apres;
    placer();
  });
  cadre.addEventListener('pointerdown', (ev) => {
    if (!recadrage) return;
    glisse = { px: ev.clientX, py: ev.clientY, x: recadrage.x, y: recadrage.y };
    cadre.setPointerCapture(ev.pointerId);
  });
  cadre.addEventListener('pointermove', (ev) => {
    if (!glisse || !recadrage) return;
    recadrage.x = glisse.x + ev.clientX - glisse.px;
    recadrage.y = glisse.y + ev.clientY - glisse.py;
    placer();
  });
  ['pointerup', 'pointercancel'].forEach((nom) => cadre.addEventListener(nom, () => { glisse = null; }));

  // ---------- Envoi au serveur ----------
  async function envoyer(photo, recette) {
    if (occupe || !recette) return;
    if (!enLigne()) return alert('Changer la photo demande une connexion.');
    if (!confirm('Remplacer la photo du plat dans le fichier Word de « ' + recette.nom + ' » ?')) return;
    occupe = true;
    message('Envoi de la photo…');
    try {
      await source.changerPhoto(recette.id, photo);
      // Le fichier a changé : on relit la liste pour obtenir sa nouvelle version.
      const liste = await source.liste();
      await ecrire('divers', 'liste', liste);
      appliquerListe(liste);
      const maj = RECETTES.find((r) => r.id === recette.id);
      const petite = await reduire(photo.src);
      if (maj && photoVoulue(maj)) await ecrire('photos', maj.id, { v: maj.vPhoto, src: petite });
      if (recetteCourante && recetteCourante.id === recette.id) {
        photoCourante = petite;
        mettreImage($('photo-recette'), petite);
      }
      message('');
    } catch (e) {
      message('');
      alert('Photo non modifiée : ' + e.message);
    } finally {
      occupe = false;
    }
  }

  // ---------- Nouvelle photo (galerie ou appareil photo) ----------
  const entree = (capture) => {
    const i = creer('input');
    i.type = 'file';
    i.accept = 'image/*';
    if (capture) i.setAttribute('capture', 'environment');
    i.hidden = true;
    document.body.append(i);
    i.addEventListener('change', async (e) => {
      const fichier = e.target.files[0];
      e.target.value = ''; // permet de rechoisir la même image
      if (!fichier || !recetteCourante) return;
      const recette = recetteCourante;
      const adresse = URL.createObjectURL(fichier);
      try {
        const photo = await recadrer(adresse);
        if (photo) await envoyer(photo, recette);
      } catch (erreur) {
        alert(erreur.message);
      } finally {
        URL.revokeObjectURL(adresse);
      }
    });
    return i;
  };
  const inGalerie = entree(false);
  const inCamera = entree(true);

  // ---------- Recadrer la photo actuelle ----------
  async function recadrerActuelle() {
    if (occupe || !recetteCourante) return;
    if (!enLigne()) return alert('Recadrer la photo demande une connexion.');
    const recette = recetteCourante;
    occupe = true;
    message('Chargement de la photo…');
    let src = '';
    try {
      src = (await source.photo(recette.id)).src; // l'original, pas la version réduite de l'appareil
    } catch (e) {
      occupe = false;
      message('');
      return alert('Photo non chargée : ' + e.message);
    }
    occupe = false;
    message('');
    if (!src) return alert('Cette recette n’a pas de photo à recadrer.');
    try {
      const photo = await recadrer(src);
      if (photo) await envoyer(photo, recette);
    } catch (e) {
      alert(e.message);
    }
  }

  // ---------- Entrées du menu « Modifier / Supprimer » ----------
  const menu = document.querySelector('.zone-gestion .menu');
  const declencheur = document.querySelector('.zone-gestion > button');
  const separateur = menu.querySelector('hr');
  const fermerMenu = () => {
    menu.hidden = true;
    declencheur.setAttribute('aria-expanded', 'false');
  };
  const ajouterEntree = (texte, action) => {
    menu.insertBefore(creerBouton('', texte, () => { fermerMenu(); action(); }), separateur);
  };
  ajouterEntree('Changer la photo (galerie)', () => inGalerie.click());
  ajouterEntree('Prendre une nouvelle photo', () => inCamera.click());
  ajouterEntree('Recadrer la photo', recadrerActuelle);
})();
