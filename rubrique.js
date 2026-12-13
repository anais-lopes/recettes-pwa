// ===== Renommer une rubrique (PWA) : bouton sur la page d'une rubrique. Il faut une connexion. =====
// Chargé APRÈS app.js, maquette.js et gestion.js.
(function () {
  Object.assign(source, {
    renommerRubrique(ancien, nouveau) { return this.demander('renommerrubrique', { ancien: ancien, nouveau: nouveau }); }
  });

  let occupe = false;
  const bouton = creerBouton('bouton doux', '✎ Renommer la rubrique', renommer);
  bouton.id = 'mq-renommer';
  document.querySelector('.mq-actions-filtres').append(bouton);

  const modifiable = () => {
    if ($('recherche').value.trim() || !RUBRIQUES.includes(selection)) return false;
    const t = simplifier(selection).trim();
    return !estATester(selection) && t !== 'autre' && t !== 'zz gato';
  };
  const maj = () => { bouton.hidden = !modifiable(); };

  async function renommer() {
    if (occupe || !modifiable()) return;
    if (!navigator.onLine || !configure()) return alert('Renommer une rubrique demande une connexion.');
    const ancien = selection;
    const saisie = prompt('Nouveau nom de la rubrique (un numéro au début sert à l’ordre) :', ancien);
    if (saisie === null) return;
    const nouveau = saisie.trim();
    if (!nouveau || nouveau === ancien) return;
    occupe = true;
    bouton.disabled = true;
    try {
      await source.renommerRubrique(ancien, nouveau);
      if (preferences.epinglees) {
        preferences.epinglees = preferences.epinglees.map((n) => (n === ancien ? nouveau : n));
        sauverPreferences();
      }
      const liste = await source.liste();
      await ecrire('divers', 'liste', liste);
      appliquerListe(liste);
      selection = RUBRIQUES.includes(nouveau) ? nouveau : 'Toutes';
      dessinerAccueil();
    } catch (e) {
      alert('Rubrique non renommée : ' + e.message);
    } finally {
      occupe = false;
      bouton.disabled = false;
    }
  }

  const accueilAvant = dessinerAccueil;
  dessinerAccueil = function () { accueilAvant(); maj(); };
  const cartesAvant = dessinerCartes;
  dessinerCartes = function () { cartesAvant(); maj(); };
  maj();
})();
