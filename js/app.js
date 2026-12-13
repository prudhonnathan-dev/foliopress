/**
 * FolioPress — Point d'entrée principal & Orchestrateur de navigation.
 * Initialise IndexedDB (avec exemples au 1er lancement), applique le thème E-Ink,
 * enregistre le Service Worker PWA, surveille la connectivité réseau et pilote les 5 vues.
 */

import {
  getAllAnnotations,
  getAllArticles,
  getAllFeeds,
  getAllQueueItems,
  openDB,
  saveAnnotation,
  saveArticle,
  saveFeed
} from './db.js';
import { buildInitialSamples } from './samples.js';
import { applyVisualSettings, loadSettings, saveSettings } from './state.js';
import { processOfflineQueue } from './translator.js';
import { renderImporterView } from './ui/importer.js';
import { renderLibraryView } from './ui/library.js';
import { renderReaderView, unmountReaderView } from './ui/reader.js';
import { renderSettingsView } from './ui/settings.js';
import { renderVocabularyView, setVocabularyFilter } from './ui/vocabulary.js';

const SEED_FLAG_KEY = 'foliopress_catalog_v2';

const appState = {
  currentView: 'library',
  currentArticleId: null,
  processingQueue: false
};

const views = {
  library: () => document.getElementById('view-library'),
  reader: () => document.getElementById('view-reader'),
  importer: () => document.getElementById('view-importer'),
  vocabulary: () => document.getElementById('view-vocabulary'),
  settings: () => document.getElementById('view-settings')
};

/**
 * Affiche un message d'état statique (zéro animation) dans la barre globale.
 */
function showStatus(message, tone = 'info') {
  const bar = document.getElementById('status-bar');
  const msgEl = document.getElementById('status-bar-message');
  if (!bar || !msgEl) return;

  bar.classList.remove('is-error', 'is-success');
  if (tone === 'error') bar.classList.add('is-error');
  if (tone === 'success') bar.classList.add('is-success');

  msgEl.textContent = message;
  bar.hidden = false;
}

function hideStatus() {
  const bar = document.getElementById('status-bar');
  if (bar) bar.hidden = true;
}

/**
 * Met à jour les compteurs globaux (onglet Vocabulaire + bandeau file hors-ligne).
 */
async function refreshGlobalCounters() {
  const [annotations, queueItems] = await Promise.all([
    getAllAnnotations(),
    getAllQueueItems()
  ]);

  const vocabCountEl = document.getElementById('nav-vocab-count');
  if (vocabCountEl) vocabCountEl.textContent = String(annotations.length);

  const queueBanner = document.getElementById('global-queue-banner');
  const queueText = document.getElementById('global-queue-text');
  const queueBtn = document.getElementById('global-process-queue-btn');

  if (queueBanner && queueText && queueBtn) {
    if (queueItems.length > 0 && appState.currentView !== 'reader') {
      queueBanner.hidden = false;
      queueText.textContent = navigator.onLine
        ? `${queueItems.length} expression${queueItems.length > 1 ? 's' : ''} en file d’attente prête${queueItems.length > 1 ? 's' : ''} à être traduite${queueItems.length > 1 ? 's' : ''}.`
        : `${queueItems.length} expression${queueItems.length > 1 ? 's' : ''} enregistrée${queueItems.length > 1 ? 's' : ''} hors-ligne (en attente de réseau).`;
      queueBtn.textContent = appState.processingQueue
        ? 'Traduction en cours…'
        : `Traduire toute la file (${queueItems.length})`;
      queueBtn.disabled = !navigator.onLine || appState.processingQueue;
    } else {
      queueBanner.hidden = true;
    }
  }
}

/**
 * Met à jour l'indicateur réseau (En ligne / Hors-ligne) dans l'en-tête.
 */
function updateNetworkIndicator() {
  const pill = document.getElementById('network-pill');
  if (!pill) return;

  if (navigator.onLine) {
    pill.textContent = 'En ligne';
    pill.classList.remove('status-offline');
    pill.classList.add('status-online');
  } else {
    pill.textContent = 'Hors-ligne';
    pill.classList.remove('status-online');
    pill.classList.add('status-offline');
  }
  refreshGlobalCounters();
}

/**
 * Traite toute la file d'attente hors-ligne en affichant un avancement texte statique.
 */
async function runOfflineQueue() {
  if (appState.processingQueue) return;
  if (!navigator.onLine) {
    showStatus('Tablette hors connexion : reconnectez-vous pour traduire la file.', 'error');
    return;
  }

  appState.processingQueue = true;
  await refreshGlobalCounters();

  const settings = loadSettings();
  const report = await processOfflineQueue(settings, ({ current, total, expression }) => {
    showStatus(`Traduction de la file : ${current} / ${total} — « ${expression} »…`, 'info');
    const qBtn = document.getElementById('global-process-queue-btn');
    if (qBtn) qBtn.textContent = `Traduction ${current} / ${total}…`;
  });

  appState.processingQueue = false;
  await refreshGlobalCounters();

  if (report.total === 0) {
    showStatus('La file d’attente est déjà vide.', 'info');
  } else if (report.failed === 0) {
    showStatus(`${report.succeeded} expression${report.succeeded > 1 ? 's' : ''} traduite${report.succeeded > 1 ? 's' : ''} et ajoutée${report.succeeded > 1 ? 's' : ''} au glossaire.`, 'success');
  } else {
    showStatus(`${report.succeeded} traduite(s), ${report.failed} encore en attente (erreur réseau ou API).`, 'error');
  }
}

/**
 * Contexte partagé passé à toutes les vues.
 */
const ctx = {
  navigate,
  openReader,
  openVocabulary,
  showStatus,
  hideStatus,
  refreshGlobalCounters,
  runOfflineQueue
};

/**
 * Bascule instantanément vers la vue demandée.
 */
async function navigate(viewName) {
  if (!views[viewName]) return;

  if (appState.currentView !== viewName) {
    hideStatus();
  }

  if (appState.currentView === 'reader' && viewName !== 'reader') {
    unmountReaderView();
  }

  appState.currentView = viewName;

  const shell = document.getElementById('app');
  if (shell) {
    shell.classList.toggle('is-reading', viewName === 'reader');
  }

  // Mettre à jour les onglets de navigation
  document.querySelectorAll('.nav-pill[data-view]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === viewName);
  });

  // Masquer toutes les vues puis afficher la vue active
  for (const [name, getEl] of Object.entries(views)) {
    const el = getEl();
    if (!el) continue;
    const active = name === viewName;
    el.hidden = !active;
    el.classList.toggle('is-active', active);
  }

  const targetEl = views[viewName]();
  if (viewName === 'library') {
    await renderLibraryView(targetEl, ctx);
  } else if (viewName === 'importer') {
    await renderImporterView(targetEl, ctx);
  } else if (viewName === 'vocabulary') {
    await renderVocabularyView(targetEl, ctx);
  } else if (viewName === 'settings') {
    await renderSettingsView(targetEl, ctx);
  }

  await refreshGlobalCounters();
  if (viewName !== 'reader') {
    window.scrollTo(0, 0);
  }
}

/**
 * Ouvre un article dans la vue lecture paginée.
 */
async function openReader(articleId) {
  appState.currentArticleId = articleId;
  hideStatus();
  await navigate('reader');
  await renderReaderView(views.reader(), articleId, ctx);
}

/**
 * Ouvre la vue Vocabulaire (optionnellement filtrée sur un article précis pour le bilan).
 */
async function openVocabulary(filter = { articleId: 'all' }) {
  setVocabularyFilter({
    articleId: filter.articleId || 'all',
    source: 'all',
    category: 'all',
    search: ''
  });
  await navigate('vocabulary');
}

/**
 * Charge le catalogue d'articles, annotations et flux RSS de façon additive et non destructive
 * (n'écrase jamais les articles déjà lus/modifiés par l'utilisateur).
 */
async function seedInitialDataIfNeeded() {
  const alreadySeeded = localStorage.getItem(SEED_FLAG_KEY);
  const [articles, annotations, feeds] = await Promise.all([
    getAllArticles(),
    getAllAnnotations(),
    getAllFeeds()
  ]);

  if (alreadySeeded && articles.length > 0 && feeds.length > 0) {
    return;
  }

  const samples = buildInitialSamples();
  const existingArticleIds = new Set(articles.map((a) => a.id));
  const existingAnnIds = new Set(annotations.map((a) => a.id));
  const existingFeedIds = new Set(feeds.map((f) => f.id));

  for (const art of samples.articles) {
    if (!existingArticleIds.has(art.id)) {
      await saveArticle(art);
    }
  }
  for (const ann of samples.annotations) {
    if (!existingAnnIds.has(ann.id)) {
      await saveAnnotation(ann);
    }
  }
  for (const feed of samples.feeds) {
    if (!existingFeedIds.has(feed.id)) {
      await saveFeed(feed);
    }
  }

  localStorage.setItem(SEED_FLAG_KEY, '1');
}

/**
 * Enregistre le Service Worker PWA (compatible GitHub Pages et localhost).
 */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return;
  }
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {
    // Silencieux si environnement sans SW
  });
}

/**
 * Initialisation complète au chargement du DOM.
 */
async function bootstrap() {
  applyVisualSettings(loadSettings());
  await openDB();
  await seedInitialDataIfNeeded();

  // Navigation barre principale
  document.getElementById('brand-home-btn').onclick = () => navigate('library');
  document.querySelectorAll('.nav-pill[data-view]').forEach((btn) => {
    btn.onclick = () => {
      if (btn.dataset.view === 'vocabulary') {
        openVocabulary({ articleId: 'all' });
      } else {
        navigate(btn.dataset.view);
      }
    };
  });

  // Commutateur rapide Couleur Kaleido 3 / Noir & Blanc pur
  document.getElementById('quick-theme-btn').onclick = () => {
    const current = loadSettings();
    const nextTheme = current.theme === 'bw' ? 'color' : 'bw';
    saveSettings({ theme: nextTheme });
    if (appState.currentView === 'settings') {
      renderSettingsView(views.settings(), ctx);
    }
  };

  // Fermeture barre de statut & bouton global de la file hors-ligne
  document.getElementById('status-bar-close').onclick = hideStatus;
  document.getElementById('global-process-queue-btn').onclick = async () => {
    await runOfflineQueue();
    if (appState.currentView === 'library') {
      await renderLibraryView(views.library(), ctx);
    } else if (appState.currentView === 'vocabulary') {
      await renderVocabularyView(views.vocabulary(), ctx);
    }
  };

  // Surveillance connectivité réseau (BOOX Wi-Fi ON/OFF)
  window.addEventListener('online', () => {
    updateNetworkIndicator();
    showStatus('Connexion rétablie. Vous pouvez traduire votre file d’attente en 1 clic.', 'success');
  });
  window.addEventListener('offline', () => {
    updateNetworkIndicator();
    showStatus('Mode hors-ligne actif : lecture et mise en file d’attente disponibles.', 'info');
  });

  updateNetworkIndicator();
  registerServiceWorker();
  await navigate('library');
}

bootstrap().catch((err) => {
  showStatus(`Erreur d’initialisation : ${err.message}`, 'error');
});
