'use strict';
// ===== Favori (PWA) : bouton ☆ / ★ sur la page recette =====
// Chargé APRÈS app.js, maquette.js, gestion.js et ajout.js. Il faut une connexion.
// Le bouton reste toujours cliquable : l'affichage change tout de suite, et le serveur
// reçoit une seule demande à la fois, avec toujours le DERNIER état voulu.
(function () {
  Object.assign(source, {
    favori(id, valeur) { return this.demander('favori', { id: id, valeur: valeur }); }
  });

  // Par recette : { voulu : état demandé, confirme : dernier état connu du serveur, enCours : demande partie }
  const etats = new Map();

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

  // Envoie au serveur jusqu'à ce que son état corresponde à l'état voulu.
  async function envoyer(id) {
    const e = etats.get(id);
    if (e.enCours) return; // la boucle en cours enverra aussi le dernier état voulu
    e.enCours = true;
    try {
      while (e.voulu !== e.confirme) {
        const valeur = e.voulu;
        try {
          const reponse = await source.favori(id, valeur);
          e.confirme = valeur;
          await memoriser(id, valeur).catch((err) => console.warn(err));
          if (reponse && reponse.avertissement) alert(reponse.avertissement);
        } catch (erreur) {
          // Échec : on revient à l'état connu du serveur.
          e.voulu = e.confirme;
          const r = RECETTES.find((x) => x.id === id);
          if (r) r.favori = e.confirme;
          if (recetteCourante && recetteCourante.id === id) {
            recetteCourante.favori = e.confirme;
            dessiner();
          }
          alert('Favori non enregistré : ' + erreur.message);
          break;
        }
      }
    } finally {
      e.enCours = false;
    }
  }

  function basculer() {
    if (!recetteCourante) return;
    if (!navigator.onLine || !configure()) return alert('Changer un favori demande une connexion.');
    const recette = recetteCourante;
    let e = etats.get(recette.id);
    if (!e) {
      e = { voulu: Boolean(recette.favori), confirme: Boolean(recette.favori), enCours: false };
      etats.set(recette.id, e);
    }
    // Sans demande en cours, l'état affiché est la référence.
    if (!e.enCours) e.confirme = Boolean(recette.favori);
    e.voulu = !recette.favori;
    recette.favori = e.voulu; // affichage immédiat
    dessiner();
    envoyer(recette.id);
  }

  const ouvrirRecetteAvant = ouvrirRecette;
  ouvrirRecette = function (recette) {
    const suite = ouvrirRecetteAvant(recette);
    dessiner();
    return suite;
  };
})();
