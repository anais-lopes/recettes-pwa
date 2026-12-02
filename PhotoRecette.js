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
  // Un cadre blanc reste fixe au centre ; on déplace, zoome et dézoome la photo derrière lui.
  // Ce qui est dans le cadre est enregistré. Si la photo est dézoomée, le reste du cadre est blanc.
  const RATIOS = [['3 : 2', 3 / 2], ['4 : 3', 4 / 3], ['Carré', 1], ['16 : 9', 16 / 9]];
  const ZOOM_MIN = 0.3;
  const ZOOM_MAX = 6;

  const fenetre = creer('dialog');
  fenetre.id = 'fenetre-recadrage';
  const cadre = creer('div'); // la scène où l'on déplace la photo
  cadre.id = 'cadre-recadrage';
  const fond = creer('div'); // fond blanc, de la taille du cadre
  fond.id = 'fond-recadrage';
  const affichee = creer('img');
  affichee.id = 'image-recadrage';
  affichee.alt = '';
  affichee.draggable = false;
  const guide = creer('div'); // le cadre lui-même, avec ses repères en tiers
  guide.id = 'guide-recadrage';
  cadre.append(fond, affichee, guide);

  const rangeeRatios = creer('div', 'groupe');
  rangeeRatios.setAttribute('role', 'group');
  rangeeRatios.setAttribute('aria-label', 'Forme du cadre');
  const boutonsRatios = RATIOS.map(([nom, valeur]) => {
    const bouton = creerBouton('bouton doux', nom, () => choisirRatio(valeur));
    rangeeRatios.append(bouton);
    return { bouton: bouton, valeur: valeur };
  });

  const zoom = creer('input');
  zoom.id = 'zoom-recadrage';
  zoom.type = 'range';
  zoom.min = String(ZOOM_MIN);
  zoom.max = String(ZOOM_MAX);
  zoom.step = '0.01';
  zoom.value = '1';
  zoom.setAttribute('aria-label', 'Zoom');
  const moins = creerBouton('bouton contour mq-icone-bouton', '−', () => zoomerAuCentre(1 / 1.2));
  moins.setAttribute('aria-label', 'Dézoomer');
  const plus = creerBouton('bouton contour mq-icone-bouton', '+', () => zoomerAuCentre(1.2));
  plus.setAttribute('aria-label', 'Zoomer');
  const ligneZoom = creer('div', 'ligne-zoom');
  ligneZoom.append(moins, zoom, plus, creerBouton('bouton doux', 'Recentrer', () => { if (recadrage) recentrer(); }));

  const pied = creer('div', 'barre fin');
  pied.append(
    creerBouton('bouton doux', 'Annuler', () => fenetre.close()),
    creerBouton('bouton principal', 'Valider', valider)
  );
  fenetre.append(
    creer('h2', '', 'Recadrer la photo'),
    creer('p', 'aide', 'Glisse la photo pour la déplacer. Pince, molette ou curseur pour zoomer et dézoomer. Ce qui est dans le cadre sera gardé.'),
    rangeeRatios, cadre, ligneZoom, pied
  );
  document.body.append(fenetre);

  // { image, resoudre, sw, sh (scène), fx, fy, fw, fh (cadre), ratio, base, z, x, y (photo) }
  let recadrage = null;
  const doigts = new Map();
  let geste = null;

  const borner = (v, mini, maxi) => Math.min(maxi, Math.max(mini, v));
  const echelle = () => recadrage.base * recadrage.z;

  // Calcule le cadre : le plus grand possible, de la forme choisie, centré dans la scène.
  function calculerCadre() {
    const e = recadrage;
    const marge = 18;
    const libreL = Math.max(40, e.sw - 2 * marge);
    const libreH = Math.max(40, e.sh - 2 * marge);
    e.fw = Math.min(libreL, libreH * e.ratio);
    e.fh = e.fw / e.ratio;
    e.fx = (e.sw - e.fw) / 2;
    e.fy = (e.sh - e.fh) / 2;
    e.base = Math.max(e.fw / e.image.width, e.fh / e.image.height); // à zoom 1, la photo remplit le cadre
    [fond, guide].forEach((el) => {
      el.style.left = e.fx + 'px';
      el.style.top = e.fy + 'px';
      el.style.width = e.fw + 'px';
      el.style.height = e.fh + 'px';
    });
    boutonsRatios.forEach((r) => {
      r.bouton.classList.toggle('actif', r.valeur === e.ratio);
      r.bouton.setAttribute('aria-pressed', String(r.valeur === e.ratio));
    });
  }

  function placer() {
    const e = recadrage;
    const s = echelle();
    const l = e.image.width * s;
    const h = e.image.height * s;
    // Le centre de la photo reste toujours dans le cadre : on ne peut pas la perdre.
    e.x = borner(e.x + l / 2, e.fx, e.fx + e.fw) - l / 2;
    e.y = borner(e.y + h / 2, e.fy, e.fy + e.fh) - h / 2;
    affichee.style.transform = 'translate(' + e.x + 'px,' + e.y + 'px) scale(' + s + ')';
    zoom.value = String(e.z);
  }

  function recentrer() {
    const e = recadrage;
    e.z = 1;
    const s = e.base;
    e.x = e.fx + (e.fw - e.image.width * s) / 2;
    e.y = e.fy + (e.fh - e.image.height * s) / 2;
    placer();
  }

  // Change le zoom en gardant fixe le point (px, py) de la scène.
  function zoomerVers(nouveau, px, py) {
    const e = recadrage;
    if (!e) return;
    const z = borner(nouveau, ZOOM_MIN, ZOOM_MAX);
    const k = z / e.z;
    e.x = px - (px - e.x) * k;
    e.y = py - (py - e.y) * k;
    e.z = z;
    placer();
  }
  function zoomerAuCentre(facteur) {
    if (!recadrage) return;
    zoomerVers(recadrage.z * facteur, recadrage.fx + recadrage.fw / 2, recadrage.fy + recadrage.fh / 2);
  }

  function choisirRatio(valeur) {
    if (!recadrage) return;
    recadrage.ratio = valeur;
    calculerCadre();
    recentrer();
  }

  function mesurer() {
    const e = recadrage;
    e.sw = cadre.clientWidth || 600;
    e.sh = cadre.clientHeight || 400;
  }

  // Renvoie { src, largeur, hauteur } (JPEG recadré), ou null si annulé.
  function recadrer(src) {
    return new Promise((resoudre, rejeter) => {
      const image = new Image();
      image.onload = () => {
        fenetre.showModal();
        recadrage = { image: image, resoudre: resoudre, ratio: RATIOS[0][1], z: 1, x: 0, y: 0 };
        doigts.clear();
        geste = null;
        affichee.src = src;
        affichee.style.width = image.width + 'px';
        affichee.style.height = image.height + 'px';
        mesurer();
        calculerCadre();
        recentrer();
      };
      image.onerror = () => rejeter(new Error('Cette image ne peut pas être lue.'));
      image.src = src;
    });
  }

  function valider() {
    const e = recadrage;
    if (!e) return;
    const s = echelle();
    const largeur = Math.max(1, Math.round(Math.min(TAILLE_ENVOI, e.fw / s)));
    const hauteur = Math.max(1, Math.round(largeur / e.ratio));
    const k = largeur / e.fw; // pixels enregistrés par pixel de la scène
    const toile = document.createElement('canvas');
    toile.width = largeur;
    toile.height = hauteur;
    const d = toile.getContext('2d');
    d.fillStyle = '#fff';
    d.fillRect(0, 0, largeur, hauteur);
    d.imageSmoothingQuality = 'high';
    d.drawImage(e.image, (e.x - e.fx) * k, (e.y - e.fy) * k, e.image.width * s * k, e.image.height * s * k);
    recadrage = null;
    fenetre.close();
    e.resoudre({ src: toile.toDataURL('image/jpeg', 0.85), largeur: largeur, hauteur: hauteur });
  }

  // Fermeture (Annuler ou Échap) sans validation : on renvoie null.
  fenetre.addEventListener('close', () => {
    doigts.clear();
    geste = null;
    if (!recadrage) return;
    const e = recadrage;
    recadrage = null;
    e.resoudre(null);
  });
  window.addEventListener('resize', () => {
    if (!recadrage || !fenetre.open) return;
    mesurer();
    calculerCadre();
    recentrer();
  });
  zoom.addEventListener('input', () => { if (recadrage) zoomerAuCentre(Number(zoom.value) / recadrage.z); });

  // Un doigt (ou la souris) déplace la photo ; deux doigts pincent pour zoomer.
  const local = (x, y) => {
    const r = cadre.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  function demarrerGeste() {
    const e = recadrage;
    const pts = Array.from(doigts.values());
    if (!e || !pts.length) { geste = null; return; }
    if (pts.length === 1) {
      geste = { type: 'deplacer', px: pts[0].x, py: pts[0].y, x: e.x, y: e.y };
    } else {
      const [a, b] = pts;
      const m = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      geste = { type: 'pincer', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: e.z, x: e.x, y: e.y, mx: m.x, my: m.y };
    }
  }
  cadre.addEventListener('pointerdown', (ev) => {
    if (!recadrage) return;
    cadre.setPointerCapture(ev.pointerId);
    doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    demarrerGeste();
  });
  cadre.addEventListener('pointermove', (ev) => {
    if (!recadrage || !geste || !doigts.has(ev.pointerId)) return;
    doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const e = recadrage;
    if (geste.type === 'deplacer') {
      e.x = geste.x + ev.clientX - geste.px;
      e.y = geste.y + ev.clientY - geste.py;
      placer();
    } else {
      const [a, b] = Array.from(doigts.values());
      const z = borner(geste.z * (Math.hypot(a.x - b.x, a.y - b.y) / geste.d), ZOOM_MIN, ZOOM_MAX);
      const k = z / geste.z;
      const m = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      e.z = z;
      e.x = m.x - (geste.mx - geste.x) * k;
      e.y = m.y - (geste.my - geste.y) * k;
      placer();
    }
  });
  ['pointerup', 'pointercancel'].forEach((nom) => cadre.addEventListener(nom, (ev) => {
    doigts.delete(ev.pointerId);
    demarrerGeste();
  }));
  // Molette ou pincement du pavé tactile : zoom autour du pointeur.
  cadre.addEventListener('wheel', (ev) => {
    if (!recadrage) return;
    ev.preventDefault();
    const p = local(ev.clientX, ev.clientY);
    zoomerVers(recadrage.z * Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)), p.x, p.y);
  }, { passive: false });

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
