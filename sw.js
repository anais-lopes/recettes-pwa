// Service worker : garde l'INTERFACE sur l'appareil pour qu'elle s'ouvre sans réseau.
// Les recettes et les photos sont dans IndexedDB (voir app.js).
// IMPORTANT : à chaque modification d'un fichier du dépôt, augmente ce numéro.
const VERSION = 'v49';

const PREFIXE = 'mes-recettes-';
const CACHE = PREFIXE + VERSION;
const CACHE_POLICES = PREFIXE + 'polices';
const FEUILLE_POLICES = 'https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,600&family=Young+Serif&display=swap';

// Adresses relatives : fonctionne dans un sous-dossier de GitHub Pages.
const FICHIERS = [
  './', './index.html', './style.css', './app.js', './manifest.webmanifest',
  './logo.png', './favicon-32.png', './apple-touch-icon.png',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './maquette.js', './theme.css', './theme.js', './gestion.js', './ajout.js',  './favori.js', 'PhotoRecette.js', './rubrique.js', './horsligne.js'
];

// Les polices sont mises de côté dès l'installation (sans bloquer si elles échouent).
async function garderPolices() {
  try {
    const cache = await caches.open(CACHE_POLICES);
    const reponse = await fetch(FEUILLE_POLICES, { mode: 'cors' });
    if (!reponse.ok) return;
    await cache.put(FEUILLE_POLICES, reponse.clone());
    const adresses = (await reponse.text()).match(/https:\/\/fonts\.gstatic\.com\/[^)'"]+/g) || [];
    await Promise.all(adresses.map((a) => cache.add(a).catch(() => {})));
  } catch (e) {
    console.warn('Polices non gardées : ' + e.message);
  }
}

self.addEventListener('install', (evenement) => {
  evenement.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })));
    await garderPolices();
  })());
});

self.addEventListener('activate', (evenement) => {
  evenement.waitUntil((async () => {
    const noms = await caches.keys();
    // On ne touche qu'aux caches de cette appli.
    await Promise.all(noms
      .filter((n) => n.startsWith(PREFIXE) && n !== CACHE && n !== CACHE_POLICES)
      .map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

// La page demande d'activer la nouvelle version (bouton « Mettre à jour »).
self.addEventListener('message', (evenement) => {
  if (evenement.data === 'activer') self.skipWaiting();
});

self.addEventListener('fetch', (evenement) => {
  const demande = evenement.request;
  if (demande.method !== 'GET') return; // les demandes à la source passent directement
  const adresse = new URL(demande.url);

  if (adresse.hostname === 'fonts.googleapis.com' || adresse.hostname === 'fonts.gstatic.com') {
    evenement.respondWith((async () => {
      const cache = await caches.open(CACHE_POLICES);
      const gardee = await cache.match(demande, { ignoreVary: true });
      if (gardee) return gardee;
      const reponse = await fetch(demande);
      if (reponse.ok) cache.put(demande, reponse.clone());
      return reponse;
    })());
    return;
  }

  if (adresse.origin !== self.location.origin) return;
  evenement.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const gardee = await cache.match(demande, { ignoreSearch: true });
    if (gardee) return gardee;
    try {
      return await fetch(demande);
    } catch (e) {
      if (demande.mode === 'navigate') return cache.match('./index.html');
      throw e;
    }
  })());
});
