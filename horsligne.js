'use strict';
// ===== Hors ligne : modifications et favoris gardés sur l'appareil, envoyés au retour du réseau =====
// Chargé EN DERNIER (après rubrique.js).
(function () {
  let attente = []; // { type: 'modifier' | 'favori', id, donnees | valeur, v, erreur }
  let envoi = null; // envoi en cours
  const trouver = (type, id) => attente.find((a) => a.type === type && a.id === id);
  const garder = () => ecrire('divers', 'attente', attente);
  const lignesDe = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');

  // ---------- Affichage des changements pas encore envoyés ----------
  function superposer() {
    attente.forEach((a) => {
      const r = RECETTES.find((x) => x.id === a.id);
      if (!r) return;
      if (a.type === 'favori') r.favori = a.valeur;
      else {
        r.nom = a.donnees.titre.trim();
        r.rubriques = a.donnees.rubriques;
      }
    });
  }

  const appliquerListeAvant = appliquerListe;
  appliquerListe = function (liste) {
    appliquerListeAvant(liste);
    superposer();
  };

  // Même découpage que decouperRecette dans Code.gs.
  function decouperRecette(texte, nom) {
    const recette = { personnes: '', temps: '', ingredients: [], etapes: [] };
    const avant = [];
    const lignes = texte.replace(/\u00a0/g, ' ')
      .split(/[\r\n\u000b\u2028]+/)
      .map((l) => l.trim())
      .filter(Boolean);
  
    // Un titre de section : « Ingrédients : … », « Préparation : », « Réalisation », « Étapes »…
    // Il peut être suivi de texte sur la même ligne (« Ingrédients : Il vous faut pour 10… »).
    const entete = /^(ingr[eé]dients?|pr[eé]paration|r[eé]alisation|[eé]tapes?|recette|m[eé]thode)\b\s*(?:\([^)]*\))?\s*([:：])?\s*(.*)$/i;
    // Une phrase d'action au milieu des ingrédients (« Préchauffer le four à 200°. ») devient une étape.
    const instruction = /^\p{Lu}\p{L}*er\s.+\.$/u;
  
    let partie = null;   // 'ingredients' ou 'etapes'
    let trouve = false;  // au moins un titre de section reconnu
  
    lignes.forEach((ligne, i) => {
      if (i === 0 && nom && ligne.toLowerCase() === nom.toLowerCase()) return; // le titre du document
  
      const m = ligne.match(entete);
      // Sans « : », on n'accepte que les lignes courtes, pour ne pas confondre avec une phrase.
      if (m && (m[2] || ligne.length <= 40)) {
        trouve = true;
        partie = /^ingr/i.test(m[1]) ? 'ingredients' : 'etapes';
        const reste = m[3].trim();
        if (partie === 'ingredients' && reste) {
          recette.personnes = reste.replace(/^il (vous )?faut\s*/i, '').replace(/^./, (c) => c.toUpperCase());
        } else if (reste) {
          recette.etapes.push(reste);
        }
        return;
      }
  
      if (!partie) {
        if (/^pour /i.test(ligne)) recette.personnes = ligne;
        else if (/^(temps|dur[eé]e)/i.test(ligne)) recette.temps = ligne.replace(/^\S+\s*:?\s*/, '');
        else if (!trouve) avant.push(ligne);
        return;
      }
  
      const propre = ligne.replace(/^(\d+[.)]|[-•*–])\s+/, ''); // retire « 1. » ou « - »
      if (partie === 'ingredients' && instruction.test(propre)) recette.etapes.push(propre);
      else recette[partie].push(propre);
    });
  
    // Aucun titre reconnu : tout va dans les étapes, pour ne rien perdre.
    if (!trouve) recette.etapes = avant;
    return recette;
  }

  const dessinerContenuAvant = dessinerContenu;
  dessinerContenu = function (contenu) {
    const a = recetteCourante && trouver('modifier', recetteCourante.id);
    if (!a) return dessinerContenuAvant(contenu);
    const d = a.donnees;
    return dessinerContenuAvant(Object.assign({}, contenu, decouperRecette(d.texte, d.titre), { note: d.note }));
  };

  const bandeau = creer('div', 'bandeau');
  bandeau.setAttribute('role', 'status');
  bandeau.hidden = true;
  $('bandeau-maj').after(bandeau);

  function dessinerBandeau() {
    bandeau.hidden = !attente.length;
    bandeau.replaceChildren();
    if (!attente.length) return;
    bandeau.append(creer('span', '', attente.length + ' changement(s) en attente d’envoi vers Drive.'));
    attente.filter((a) => a.erreur).forEach((a) => {
      const r = RECETTES.find((x) => x.id === a.id);
      bandeau.append(
        creer('span', '', '« ' + (r ? r.nom : 'Recette') + ' » : ' + a.erreur),
        creerBouton('bouton doux', 'Abandonner ce changement', () => abandonner(a))
      );
    });
  }

  async function abandonner(a) {
    if (!confirm('Abandonner ce changement ? Il sera perdu.')) return;
    attente = attente.filter((x) => x !== a);
    await garder();
    const liste = await lire('divers', 'liste');
    if (liste) appliquerListe(liste);
    dessinerBandeau();
    recetteCourante = null;
    dessinerAccueil();
    afficherEcran('accueil');
    synchroniser();
  }

  // ---------- Envoi ----------
  // Le serveur a-t-il déjà ce contenu ? (réponse perdue lors d'un envoi précédent)
  async function dejaEnvoye(d) {
    const s = await source.demander('preparer', { id: d.id });
    return lignesDe(s.texte) === lignesDe(d.texte) && (s.note || '') === d.note.trim();
  }

  async function envoyerUn(a) {
    const v = a.v;
    if (a.type === 'favori') {
      const reponse = await source.demander('favori', { id: a.id, valeur: a.valeur });
      if (reponse && reponse.avertissement) alert(reponse.avertissement);
    } else {
      try {
        await source.demander('modifier', { donnees: a.donnees });
      } catch (e) {
        if (e.code !== 'erreur' || !(await dejaEnvoye(a.donnees))) throw e;
      }
      // Modifiée de nouveau pendant l'envoi : la suite part de la version que Drive vient de recevoir.
      if (a.v !== v) a.donnees.empreinte = (await source.demander('preparer', { id: a.id })).empreinte;
    }
    if (a.v === v) attente = attente.filter((x) => x !== a);
  }

  function envoyer() {
    if (envoi) return envoi;
    envoi = (async () => {
      await pret;
      const refuses = new Set();
      let a;
      while (navigator.onLine && configure() && (a = attente.find((x) => !refuses.has(x)))) {
        try {
          await envoyerUn(a);
          delete a.erreur;
        } catch (e) {
          console.warn(e);
          if (e.code === 'reseau') break; // on réessaiera
          a.erreur = e.message;
          refuses.add(a);
        }
        await garder();
        dessinerBandeau();
      }
    })().finally(() => { envoi = null; dessinerBandeau(); });
    return envoi;
  }

  async function ajouter(nouveau) {
    await pret;
    const a = trouver(nouveau.type, nouveau.id);
    if (a) {
      // On garde l'empreinte d'origine, sauf si le serveur en a donné une plus récente.
      Object.assign(a, nouveau, { v: a.v + 1 });
      delete a.erreur;
    } else {
      attente.push(Object.assign(nouveau, { v: 1 }));
    }
    await garder();
    superposer();
    dessinerBandeau();
    await envoyer();
  }

  // ---------- Ce que voient les écrans « Modifier » et « Favori » ----------
  Object.assign(source, {
    async preparer(id) {
      await pret;
      const a = trouver('modifier', id);
      if (a) {
        const d = a.donnees;
        let empreinte = d.empreinte;
        // Refusée parce que Drive a changé : on peut choisir d'enregistrer quand même.
        if (a.erreur && navigator.onLine) {
          const s = await this.demander('preparer', { id: id });
          if (s.empreinte !== empreinte && confirm('Le fichier a aussi changé dans Drive. Remplacer son texte par ta version au prochain enregistrement ? (Drive garde une copie de sauvegarde.)')) {
            empreinte = s.empreinte;
          }
        }
        return { texte: d.texte, note: d.note, empreinte: empreinte };
      }
      if (navigator.onLine) {
        try {
          return await this.demander('preparer', { id: id });
        } catch (e) {
          if (e.code !== 'reseau') throw e;
        }
      }
      const garde = await lire('textes', id);
      const edition = garde && garde.data.edition;
      if (!edition || edition.erreur) throw new Error('Cette recette n’est pas prête pour le hors ligne. Synchronise une fois avec du réseau (fichiers .docx uniquement).');
      return { texte: edition.texte, empreinte: edition.empreinte, note: garde.data.note || '' };
    },
    modifier(donnees) { return ajouter({ type: 'modifier', id: donnees.id, donnees: donnees }); },
    async favori(id, valeur) {
      await ajouter({ type: 'favori', id: id, valeur: valeur });
      return {};
    }
  });

  // Toujours envoyer nos changements AVANT de retélécharger depuis Drive.
  const synchroniserAvant = synchroniser;
  synchroniser = async function () {
    await envoyer();
    return synchroniserAvant();
  };

  const viderAvant = viderAppareil;
  viderAppareil = async function () {
    if (attente.length && !confirm('Des changements ne sont pas encore envoyés et seront perdus. Continuer ?')) return;
    attente = [];
    await garder();
    dessinerBandeau();
    return viderAvant();
  };

  // ---------- Cadenas : les recettes qu'on ne peut pas modifier ----------
  const PAS_PRETE = 'Pas encore prête hors ligne : synchronise avec du réseau.';
  let blocages = new Map(); // id → { raison, definitif }
  let tour = 0;

  // « definitif » : bloquée même avec du réseau. Sinon, seulement hors ligne.
  const blocage = (id) => {
    const b = blocages.get(id);
    return b && (b.definitif || !navigator.onLine) && !trouver('modifier', id) ? b : null;
  };

  function cadenas() {
    const e = creer('span', 'cadenas');
    e.setAttribute('role', 'img');
    e.setAttribute('aria-label', 'Non modifiable');
    // Dessin fixe : aucun texte de recette ne passe par innerHTML.
    e.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
    return e;
  }

  function marquerCartes() {
    document.querySelectorAll('.carte[data-id]').forEach((carte) => {
      const titre = carte.querySelector('.titre-carte');
      if (!titre) return;
      const present = titre.querySelector('.cadenas');
      if (!blocage(carte.dataset.id)) { if (present) present.remove(); }
      else if (!present) titre.append(cadenas());
    });
  }

  const raisonModif = creer('p', 'aide raison-blocage');
  const boutonModif = document.querySelector('#menu-gestion button:not(.danger)');
  boutonModif.after(raisonModif);
  function marquerBouton() {
    const b = recetteCourante && blocage(recetteCourante.id);
    boutonModif.disabled = Boolean(b);
    raisonModif.hidden = !b;
    raisonModif.textContent = b ? b.raison : '';
  }

  const section = creer('section', 'outil');
  section.hidden = true;
  document.querySelector('#ecran-reglages .panneau').append(section);
  function dessinerListe() {
    const bloquees = RECETTES.filter((r) => blocages.has(r.id) && blocages.get(r.id).definitif).sort(parNomAZ);
    const enAttente = [...blocages.values()].filter((b) => !b.definitif).length;
    section.hidden = !bloquees.length && !enAttente;
    section.replaceChildren(creer('h2', '', 'Recettes non modifiables'));
    if (enAttente) section.append(creer('p', 'aide', enAttente + ' recette(s) pas encore prête(s) hors ligne : synchronise avec du réseau.'));
    bloquees.forEach((r) => {
      const ligne = creerBouton('ligne-bloquee', '', () => ouvrirRecette(r));
      ligne.append(creer('span', '', r.nom), creer('span', 'aide', blocages.get(r.id).raison));
      section.append(ligne);
    });
  }

  const marquer = () => { marquerCartes(); marquerBouton(); };

  async function verifier() {
    const numero = ++tour;
    const trouves = new Map();
    for (const r of [...RECETTES]) {
      const garde = await lire('textes', r.id);
      const edition = garde && garde.data.edition;
      if (edition && edition.erreur) trouves.set(r.id, { raison: edition.erreur, definitif: true });
      else if (!edition) trouves.set(r.id, { raison: PAS_PRETE, definitif: false });
    }
    if (numero !== tour) return;
    blocages = trouves;
    marquer();
    dessinerListe();
  }
  const revoir = () => verifier().catch((e) => console.warn(e));

  const dessinerCartesAvant = dessinerCartes;
  dessinerCartes = function () {
    dessinerCartesAvant();
    marquerCartes();
    // La liste a changé (synchronisation, premier affichage) : on revérifie.
    revoir();
  };
  const ouvrirRecetteAvant = ouvrirRecette;
  ouvrirRecette = function (recette) {
    const suite = ouvrirRecetteAvant(recette);
    marquerBouton();
    Promise.resolve(suite).then(revoir);
    return suite;
  };
  $('btn-gestion').addEventListener('click', marquerBouton);
  window.addEventListener('online', marquer);
  window.addEventListener('offline', marquer);

  const pret = lire('divers', 'attente').then((gardees) => {
    attente = gardees || [];
    superposer();
    dessinerBandeau();
    if (attente.length) dessinerAccueil();
    revoir();
  }).catch((e) => console.warn(e));
})();
