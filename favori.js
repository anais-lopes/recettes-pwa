'use strict';
// ===== Favori (PWA) : bouton ☆ / ★ sur la page recette =====
// Chargé APRÈS app.js, maquette.js, gestion.js et ajout.js. Il faut une connexion.
(function () {
  Object.assign(source, {
    favori(id, valeur) { return this.demander('favori', { id: id, valeur: valeur }); }
  });

  let occupe = false;

  const bouton = creerBouton('bouton contour', '☆ Favori', basculer);
  bouton.setAttribute('aria-pressed', 'false');
  $('btn-exporter').before(bouton);

  // Reflète l'état de la recette ouverte : bouton et smiley.
  function dessiner() {
    const favori = Boolean(recetteCourante && recetteCourante.favori);
    bouton.textContent = (favori ? '★' : '☆') + ' Favori';
    bouton.setAttribute('aria-pressed', String(favori));
    $('smiley').hidden = !favori;
  }

  // Garde le choix dans la liste enregistrée sur l'appareil (lecture hors ligne).
  async function memoriser(id, valeur) {
    const liste = await lire('divers', 'liste');
    if (!liste) return;
    const r = liste.recettes.find((x) => x.id === id);
    if (r) r.favori = valeur;
    await ecrire('divers', 'liste', liste);
  }

  async function basculer() {
    if (occupe || !recetteCourante) return;
    if (!navigator.onLine || !configure()) return alert('Changer un favori demande une connexion.');
    const recette = recetteCourante;
    const valeur = !recette.favori;
    occupe = true;
    bouton.disabled = true;
    recette.favori = valeur;   // affichage immédiat
    dessiner();
    try {
      const reponse = await source.favori(recette.id, valeur);
      await memoriser(recette.id, valeur).catch((e) => console.warn(e));
      if (reponse && reponse.avertissement) alert(reponse.avertissement);
    } catch (e) {
      recette.favori = !valeur; // retour en arrière
      if (recetteCourante === recette) dessiner();
      alert('Favori non enregistré : ' + e.message);
    } finally {
      occupe = false;
      bouton.disabled = false;
    }
  }

  const ouvrirRecetteAvant = ouvrirRecette;
  ouvrirRecette = function (recette) {
    const suite = ouvrirRecetteAvant(recette);
    dessiner();
    return suite;
  };
})();
