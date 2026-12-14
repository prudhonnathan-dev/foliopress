/**
 * FolioPress — Moteur du Kiosque d'actualités en direct (Auto-Refresh Multi-Sources).
 * Actualise automatiquement à chaque ouverture (et sur demande en 1 clic) les derniers
 * articles de The Guardian, BBC News, NPR, France 24, Al Jazeera, The Conversation,
 * Deutsche Welle, Ars Technica, CNBC et The Economist via le proxy CORS personnel.
 */

import {
  findArticleByUrl,
  getAllFeeds,
  getAllLiveItems,
  replaceLiveItems,
  saveArticle
} from './db.js';
import { extractArticleFromHtml, fetchArticleFromUrl, fetchRssFeed } from './readability.js';
import { createId, loadSettings, saveSettings } from './state.js';
import { tokenizeArticle } from './tokenizer.js';

const AUTO_REFRESH_INTERVAL_MS = 10 * 60 * 1000; // Auto-actualisation max toutes les 10 min

/**
 * Calcule un identifiant stable pour un article RSS (déduplication par URL/titre).
 */
function buildLiveItemId(item) {
  const base = String(item.link || `${item.source}::${item.title}`).trim().toLowerCase();
  let h = 2166136261;
  for (let i = 0; i < base.length; i += 1) {
    h ^= base.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `live_${(h >>> 0).toString(36)}`;
}

/**
 * Normalise le nom principal d'un journal (ex. "The Guardian — World" -> "The Guardian").
 */
export function normalizeOutletName(feedName, itemSource = '') {
  const raw = String(feedName || itemSource || 'Presse').trim();
  const dashIdx = raw.indexOf('—');
  if (dashIdx > 0) {
    return raw.slice(0, dashIdx).trim();
  }
  return raw;
}

/**
 * Vérifie s'il est opportun de lancer une actualisation automatique au démarrage.
 */
export function shouldAutoRefreshNews(settings) {
  if (!navigator.onLine) return false;
  if (settings.autoRefreshNews === false) return false;
  const elapsed = Date.now() - (Number(settings.lastNewsRefreshAt) || 0);
  return elapsed > AUTO_REFRESH_INTERVAL_MS;
}

/**
 * Récupère en parallèle les derniers articles de tous les flux RSS actifs,
 * les fusionne intelligemment (variété multi-journaux + tri chronologique),
 * et les met en cache hors-ligne dans IndexedDB (`liveItems`).
 */
export async function refreshLiveNews({ force = false, onProgress = () => {} } = {}) {
  const settings = loadSettings();
  if (!navigator.onLine) {
    return {
      items: await getAllLiveItems(),
      refreshed: false,
      feedsOk: 0,
      feedsTotal: 0,
      error: 'Hors connexion : affichage des dernières actualités en cache.'
    };
  }

  const existing = await getAllLiveItems();
  if (!force && existing.length > 0 && !shouldAutoRefreshNews(settings)) {
    return {
      items: existing,
      refreshed: false,
      feedsOk: 0,
      feedsTotal: 0
    };
  }

  const allFeeds = await getAllFeeds();
  const activeFeeds = allFeeds.filter((f) => f.enabled !== false);
  if (activeFeeds.length === 0) {
    return { items: existing, refreshed: false, feedsOk: 0, feedsTotal: 0 };
  }

  // Conserver d'éventuelles traductions FR de titres déjà calculées
  const prevFrMap = new Map(
    existing.map((it) => [it.id, { titleFr: it.titleFr || '', excerptFr: it.excerptFr || '' }])
  );

  onProgress(`Actualisation de ${activeFeeds.length} sources anglophones…`);

  const proxyUrl = settings.corsProxyUrl || '';
  const settled = await Promise.allSettled(
    activeFeeds.map(async (feed) => {
      const items = await fetchRssFeed(feed, proxyUrl);
      return { feed, items };
    })
  );

  const seenKeys = new Set();
  const merged = [];
  let feedsOk = 0;
  const now = Date.now();

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    feedsOk += 1;
    const { feed, items } = res.value;
    const outlet = normalizeOutletName(feed.name);

    // Prendre les 4 articles les plus récents par flux pour une une riche et équilibrée
    for (const raw of items.slice(0, 4)) {
      const id = buildLiveItemId(raw);
      const titleKey = String(raw.title || '').trim().toLowerCase();
      if (!titleKey || seenKeys.has(id) || seenKeys.has(titleKey)) continue;
      seenKeys.add(id);
      seenKeys.add(titleKey);

      const prevFr = prevFrMap.get(id);
      merged.push({
        id,
        title: raw.title,
        titleFr: prevFr?.titleFr || '',
        excerpt: raw.excerpt || '',
        excerptFr: prevFr?.excerptFr || '',
        link: raw.link || '',
        source: outlet,
        section: feed.category || 'Actualités',
        feedName: feed.name,
        publishedAt: raw.publishedAt || now - 3600 * 1000,
        fetchedAt: now,
        embeddedHtml: raw.embeddedHtml || ''
      });
    }
  }

  // Tri chronologique décroissant (les plus frais en premier)
  merged.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));

  // Limiter proprement aux 48 articles les plus récents pour garder l'affichage rapide sur e-ink
  const trimmed = merged.slice(0, 48);

  if (trimmed.length > 0) {
    await replaceLiveItems(trimmed);
    saveSettings({ lastNewsRefreshAt: now });
  }

  return {
    items: trimmed.length > 0 ? trimmed : existing,
    refreshed: trimmed.length > 0,
    feedsOk,
    feedsTotal: activeFeeds.length
  };
}

/**
 * Télécharge le texte intégral d'une actualité en direct (via Readability + repli HTML embarqué),
 * l'enregistre dans la Bibliothèque locale (IndexedDB) et retourne l'article prêt à lire.
 */
export async function importLiveItemToLibrary(liveItem) {
  // Si déjà présent dans la bibliothèque locale, le réouvrir directement !
  if (liveItem.link) {
    const existing = await findArticleByUrl(liveItem.link);
    if (existing) {
      return { article: existing, alreadyExisted: true };
    }
  }

  const settings = loadSettings();
  let extracted = null;

  // 1. Tenter l'extraction complète depuis la page web du journal
  if (liveItem.link && navigator.onLine) {
    try {
      extracted = await fetchArticleFromUrl(liveItem.link, settings.corsProxyUrl || '');
      if (extracted) {
        extracted.source = liveItem.source || extracted.source;
        if (!extracted.title || extracted.title === 'Article importé') {
          extracted.title = liveItem.title;
        }
      }
    } catch {
      extracted = null;
    }
  }

  // 2. Repli propre sur le contenu HTML/texte déjà embarqué dans le flux RSS
  if ((!extracted || !extracted.rawText || extracted.rawText.length < 120) && liveItem.embeddedHtml) {
    const fromEmbedded = extractArticleFromHtml(liveItem.embeddedHtml, liveItem.link || '');
    if (fromEmbedded.rawText && fromEmbedded.rawText.length >= 60) {
      extracted = {
        title: liveItem.title,
        source: liveItem.source,
        author: fromEmbedded.author || liveItem.section || '',
        url: liveItem.link || '',
        rawText: fromEmbedded.rawText
      };
    }
  }

  // 3. Repli ultime sur l'extrait RSS si le journal impose un paywall strict (ex. The Economist)
  if ((!extracted || !extracted.rawText) && liveItem.excerpt && liveItem.excerpt.length >= 40) {
    extracted = {
      title: liveItem.title,
      source: liveItem.source,
      author: `${liveItem.section || 'Presse'} (Extrait RSS — accès paywall sur le site source)`,
      url: liveItem.link || '',
      rawText: liveItem.excerpt
    };
  }

  if (!extracted || !extracted.rawText) {
    throw new Error('Impossible de récupérer le texte complet de cet article.');
  }

  const tokenized = tokenizeArticle(extracted.rawText, extracted.title);
  const saved = await saveArticle({
    id: createId('art'),
    title: extracted.title,
    titleFr: liveItem.titleFr || '',
    source: extracted.source || liveItem.source || 'Presse anglophone',
    author: extracted.author || '',
    url: extracted.url || liveItem.link || '',
    rawText: extracted.rawText,
    blocks: tokenized.blocks,
    sentences: tokenized.sentences,
    wordCount: tokenized.wordCount,
    status: 'unread',
    lastWordIndex: 0,
    progressPct: 0,
    isSample: false,
    fromLiveKiosk: true
  });

  return { article: saved, alreadyExisted: false };
}
