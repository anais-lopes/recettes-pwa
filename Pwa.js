// ---------- API de lecture pour la PWA (lecture seule) ----------
// À ajouter comme nouveau fichier du projet Apps Script.
// IMPORTANT : supprime l'ancienne fonction doGet de Code.js (celle-ci la remplace).

function jeton_() {
  return PropertiesService.getScriptProperties().getProperty('PWA_TOKEN') || '';
}

// À LANCER UNE FOIS depuis l'éditeur : crée le jeton secret et l'affiche dans le journal d'exécution.
function creerJetonPwa() {
  const jeton = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('PWA_TOKEN', jeton);
  Logger.log('Jeton à copier dans les réglages de la PWA (garde-le secret) : ' + jeton);
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.api) return json_(apiPwa_(p));
  // L'appli habituelle ne s'ouvre, sur ce déploiement public, qu'avec ?cle=<jeton>.
  if (p.cle && p.cle === jeton_()) {
    return HtmlService.createTemplateFromFile('Index')
      .evaluate()
      .setTitle('Mes recettes')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return HtmlService.createHtmlOutput('Accès refusé.');
}

function json_(objet) {
  return ContentService.createTextOutput(JSON.stringify(objet)).setMimeType(ContentService.MimeType.JSON);
}

function apiPwa_(p) {
  if (!jeton_() || p.jeton !== jeton_()) return { erreur: 'jeton' };
  try {
    if (p.api === 'liste') {
      const d = listerRecettes();
      return { rubriques: d.rubriques, recettes: d.recettes, smiley: d.smiley };
    }
    if (p.api === 'recettes') return { recettes: lireLot_(p.ids) };
    if (p.api === 'photo') return { photos: lirePhotos_(p.ids) };
    return { erreur: 'demande inconnue' };
  } catch (e) {
    return { erreur: e.message };
  }
}

// Les identifiants que l'application a le droit de lire (fichiers et raccourcis de ses dossiers).
function idsValides_() {
  const ids = new Set();
  elementsDesDossiers_(Object.keys(lireDossiers_().parId)).forEach((f) => {
    ids.add(f.mimeType === TYPE_RACCOURCI ? f.shortcutDetails.targetId : f.id);
  });
  return ids;
}

function listeIds_(texte, max) {
  return String(texte || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, max);
}

function lireLot_(texte) {
  const valides = idsValides_();
  return listeIds_(texte, 10).filter((id) => valides.has(id)).map((id) => {
    try {
      const r = lireRecette(id, DriveApp.getFileById(id).getName().replace(/\.docx?$/i, ''));
      delete r.journal;
      return r;
    } catch (e) {
      return { id: id, erreur: e.message };
    }
  });
}

function lirePhotos_(texte) {
  const valides = idsValides_();
  const photos = {};
  listeIds_(texte, 3).filter((id) => valides.has(id)).forEach((id) => {
    try {
      photos[id] = lirePhoto(id);
    } catch (e) {
      photos[id] = '';
    }
  });
  return photos;
}
