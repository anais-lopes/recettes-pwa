// Thème : Auto (suit l'appareil), Clair, Sombre.
// Chargé dans le <head> pour s'appliquer avant l'affichage (pas d'éclair blanc).
(function () {
  const CLE = 'modeTheme';
  const MODES = ['auto', 'clair', 'sombre'];
  const LIBELLES = { auto: '◐ Thème : Auto', clair: '☀ Thème : Clair', sombre: '☾ Thème : Sombre' };
  const racine = document.documentElement;
  const systeme = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  // Couleur de la barre d'état : celle de index.html en clair, brun foncé en sombre.
  let meta = document.querySelector('meta[name="theme-color"]');
  const couleurs = { dark: '#17110D', light: (meta && meta.getAttribute('content')) || '#FAF2EA' };

  function lire() {
    try {
      const valeur = localStorage.getItem(CLE);
      return MODES.indexOf(valeur) !== -1 ? valeur : 'auto';
    } catch (e) {
      return 'auto'; // stockage refusé : on suit l'appareil
    }
  }

  let mode = lire();
  let bouton = null;

  function appliquer() {
    const sombre = mode === 'sombre' || (mode === 'auto' && Boolean(systeme && systeme.matches));
    const theme = sombre ? 'dark' : 'light';
    racine.setAttribute('data-theme', theme);
    racine.setAttribute('data-mode', mode);
    if (!meta && document.head) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    if (meta) meta.setAttribute('content', couleurs[theme]);
    if (bouton) {
      bouton.textContent = LIBELLES[mode];
      bouton.setAttribute('aria-label', 'Changer de thème (actuel : ' + mode + ')');
    }
  }

  appliquer();

  if (systeme) {
    const suivre = () => { if (mode === 'auto') appliquer(); };
    if (systeme.addEventListener) systeme.addEventListener('change', suivre);
    else if (systeme.addListener) systeme.addListener(suivre);
  }

  function suivant() {
    mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
    try {
      localStorage.setItem(CLE, mode);
    } catch (e) {
      console.warn('Thème non gardé : ' + e.message);
    }
    appliquer();
  }

  // Placé dans le menu latéral (maquette.js), sinon à défaut en bulle flottante.
  function placerBouton() {
    bouton = document.getElementById('btn-theme');
    if (!bouton) {
      bouton = document.createElement('button');
      bouton.id = 'btn-theme';
      bouton.type = 'button';
      const menu = document.getElementById('mq-menu');
      const liens = document.querySelector('.barre-liens');
      if (menu) {
        menu.appendChild(bouton);
      } else if (liens) {
        bouton.className = 'lien-nav';
        liens.appendChild(bouton);
      } else {
        bouton.className = 'bouton contour theme-flottant';
        document.body.appendChild(bouton);
      }
    }
    bouton.addEventListener('click', suivant);
    appliquer();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', placerBouton);
  else placerBouton();
})();
