/**
 * FolioPress — Vue Kiosque en direct & Ma bibliothèque.
 * - Actualise automatiquement les articles de The Guardian, BBC News, NPR,
 *   France 24, Al Jazeera, The Conversation, Deutsche Welle, Ars Technica, CNBC & The Economist
 * - Permet d'afficher les traductions françaises des titres en 1 clic (« Titres FR »)
 * - Design e-ink lumineux anti-ghosting, filtres structurés et cartes aérées.
 */

import {
  deleteArticleCascade,
  getAllAnnotations,
  getAllArticles,
  getAllLiveItems,
  getAllQueueItems,
  updateArticleProgress,
  updateLiveItem
} from '../db.js';
import { importLiveItemToLibrary, refreshLiveNews } from '../newsfeed.js';
import {
  escapeHtml,
  formatDateFr,
  formatRelativeTimeFr,
  getSourceTintClass,
  loadSettings,
  saveSettings
} from '../state.js';
import { translateBatchToFrench } from '../translator.js';

const uiState = {
  mode: 'live',          // 'live' (À la une en direct) | 'library' (Ma bibliothèque locale)
  statusFilter: 'all',   // 'all' | 'reading' | 'unread' | 'read'
  sourceFilter: 'all',
  search: '',
  pendingDeleteId: null,
  refreshingNews: false,
  translatingHeadlines: false,
  importingLiveId: null
};

function getStatusBadge(status) {
  if (status === 'read') return '<span class="badge badge-discourse">Lu</span>';
  if (status === 'reading') return '<span class="badge badge-idiom">En cours</span>';
  return '<span class="badge badge-plain">À lire</span>';
}

/**
 * Permet à app.js de notifier l'état d'actualisation automatique du kiosque.
 */
export function setLibraryRefreshingState(isRefreshing) {
  uiState.refreshingNews = Boolean(isRefreshing);
}

/**
 * Traduit en français par lots les titres des articles visibles et met à jour le DOM sur place
 * (évite tout re-rendu global qui pourrait avaler un clic ou provoquer un flash e-ink).
 */
async function translateVisibleHeadlines(container, items, isLive, ctx) {
  if (uiState.translatingHeadlines) return;
  const missing = items.filter((it) => !it.titleFr && it.title);
  if (missing.length === 0) return;

  if (!navigator.onLine) {
    ctx.showStatus('Connexion requise pour traduire les nouveaux titres en français.', 'error');
    return;
  }

  uiState.translatingHeadlines = true;
  ctx.showStatus(`Traduction française de ${missing.length} titres…`, 'info');

  try {
    const settings = loadSettings();
    const translated = await translateBatchToFrench(
      missing.map((it) => it.title),
      settings
    );

    for (let i = 0; i < missing.length; i += 1) {
      const fr = translated[i];
      if (!fr) continue;
      missing[i].titleFr = fr;
      if (isLive) {
        await updateLiveItem(missing[i]);
      } else {
        await updateArticleProgress(missing[i].id, { titleFr: fr });
      }
      // Mise à jour ciblée sur place sans détruire les boutons ni interrompre les clics
      const slot = container.querySelector(`[data-fr-title-slot="${CSS.escape(missing[i].id)}"]`);
      if (slot) {
        slot.textContent = fr;
        slot.hidden = false;
      }
    }
    ctx.hideStatus();
  } catch (err) {
    ctx.showStatus(err.message || 'Impossible de traduire les titres pour le moment.', 'error');
  } finally {
    uiState.translatingHeadlines = false;
  }
}

export async function renderLibraryView(container, ctx) {
  const [articles, annotations, queueItems, liveItems] = await Promise.all([
    getAllArticles(),
    getAllAnnotations(),
    getAllQueueItems(),
    getAllLiveItems()
  ]);

  const settings = loadSettings();
  const showFrTitles = Boolean(settings.showFrenchHeadlines);

  // Basculer sur Ma bibliothèque si le cache en direct est vide hors connexion
  if (uiState.mode === 'live' && liveItems.length === 0 && !uiState.refreshingNews && !navigator.onLine) {
    uiState.mode = 'library';
  }

  const annCountMap = new Map();
  for (const ann of annotations) {
    annCountMap.set(ann.articleId, (annCountMap.get(ann.articleId) || 0) + 1);
  }

  const savedUrlSet = new Set(articles.map((a) => a.url).filter(Boolean));
  const readCount = articles.filter((a) => a.status === 'read').length;
  const inProgressCount = articles.filter((a) => a.status === 'reading').length;

  // Article vedette « Reprendre la lecture » (carte lumineuse anti-ghosting)
  const featured =
    articles.find((a) => a.status === 'reading') ||
    articles[0] ||
    null;

  const featuredHtml = featured
    ? `
      <article class="resume-card">
        <div class="resume-card-banner">
          <span class="kicker-pill">${featured.status === 'reading' ? 'En cours de lecture' : 'Dernier article enregistré'}</span>
          <span class="source-pill ${getSourceTintClass(featured.source)}">${escapeHtml(featured.source || 'Presse')}</span>
        </div>
        <div class="resume-card-body">
          <div>
            <h2 class="resume-title">${escapeHtml(featured.title)}</h2>
            ${showFrTitles && featured.titleFr ? `<p class="article-card-title-fr">${escapeHtml(featured.titleFr)}</p>` : ''}
            <div class="resume-meta" style="margin-top:6px;">
              <span>${featured.wordCount || 0} mots</span>
              <span>·</span>
              <span><strong>${annCountMap.get(featured.id) || 0}</strong> expressions</span>
              <span>·</span>
              <span>Progression ${featured.progressPct || 0}%</span>
            </div>
          </div>

          <div>
            <div class="article-progress-row" style="margin-bottom: 12px;">
              <div class="progress-track">
                <div class="progress-fill" style="width: ${Math.min(100, Math.max(0, featured.progressPct || 0))}%;"></div>
              </div>
              <span class="article-progress-pct">${featured.progressPct || 0}%</span>
            </div>
            <div class="resume-footer">
              <button type="button" class="btn btn-primary" data-open-article="${escapeHtml(featured.id)}">
                ${featured.progressPct > 0 ? 'Reprendre la lecture →' : 'Ouvrir l’article →'}
              </button>
              <button type="button" class="btn btn-accent-blue" data-open-article-fr="${escapeHtml(featured.id)}">
                Lire en bilingue EN+FR
              </button>
              <button type="button" class="btn" data-open-article-vocab="${escapeHtml(featured.id)}">
                Bilan (${annCountMap.get(featured.id) || 0})
              </button>
            </div>
          </div>
        </div>
      </article>
    `
    : `
      <article class="resume-card">
        <div class="resume-card-banner">
          <span class="kicker-pill">Prêt à lire</span>
        </div>
        <div class="resume-card-body">
          <h2 class="resume-title">Importez ou ouvrez une actualité en direct</h2>
          <div class="resume-footer">
            <button type="button" class="btn btn-primary" data-goto-view="importer">+ Importer un article</button>
          </div>
        </div>
      </article>
    `;

  // Construire la liste active (À la une en direct vs Ma bibliothèque)
  const q = uiState.search.trim().toLowerCase();
  const isLiveMode = uiState.mode === 'live';

  const sourceListBase = isLiveMode ? liveItems : articles;
  const uniqueSources = Array.from(
    new Set(sourceListBase.map((item) => item.source).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'fr'));

  if (uiState.sourceFilter !== 'all' && !uniqueSources.includes(uiState.sourceFilter)) {
    uiState.sourceFilter = 'all';
  }

  const visibleItems = sourceListBase.filter((item) => {
    if (!isLiveMode && uiState.statusFilter !== 'all' && item.status !== uiState.statusFilter) {
      return false;
    }
    if (uiState.sourceFilter !== 'all' && item.source !== uiState.sourceFilter) {
      return false;
    }
    if (q) {
      const hay = `${item.title || ''} ${item.titleFr || ''} ${item.source || ''} ${item.excerpt || ''} ${item.author || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Rendu des cartes
  let cardsHtml = '';
  if (isLiveMode) {
    if (uiState.refreshingNews && liveItems.length === 0) {
      cardsHtml = `
        <div class="empty-state">
          <h3>Actualisation des journaux anglophones en cours…</h3>
          <p>Récupération en direct depuis The Guardian, BBC News, NPR, France 24, Al Jazeera, The Conversation, Deutsche Welle, Ars Technica et CNBC.</p>
        </div>
      `;
    } else if (visibleItems.length === 0) {
      cardsHtml = `
        <div class="empty-state">
          <h3>Aucune actualité trouvée pour ce filtre</h3>
          <p>Actualisez le kiosque en direct ou basculez vers « Ma bibliothèque » pour lire vos articles hors-ligne.</p>
          <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="empty-refresh-live">↻ Actualiser les actus</button>
            <button type="button" class="btn" data-kiosk-mode="library">Voir Ma bibliothèque (${articles.length})</button>
          </div>
        </div>
      `;
    } else {
      cardsHtml = visibleItems.map((item) => {
        const tint = getSourceTintClass(item.source);
        const alreadySaved = item.link && savedUrlSet.has(item.link);
        const isBusy = uiState.importingLiveId === item.id;

        return `
          <article class="article-card">
            <div>
              <div class="article-card-top">
                <span class="source-pill ${tint}">${escapeHtml(item.source)}</span>
                <span class="badge badge-plain">${escapeHtml(formatRelativeTimeFr(item.publishedAt))}</span>
              </div>
              <h3 class="article-card-title">${escapeHtml(item.title)}</h3>
              ${showFrTitles ? `<p class="article-card-title-fr" data-fr-title-slot="${escapeHtml(item.id)}" ${item.titleFr ? '' : 'hidden'}>${escapeHtml(item.titleFr || '')}</p>` : ''}
              ${item.excerpt ? `<p class="article-card-excerpt">${escapeHtml(item.excerpt)}</p>` : ''}
              <div class="article-card-meta">
                <span>${escapeHtml(item.section || 'Actualités')}</span>
                ${alreadySaved ? '<span>·</span><span><strong>Déjà en bibliothèque</strong></span>' : ''}
              </div>
            </div>

            <div class="article-card-actions">
              <div class="article-card-actions-left">
                <button type="button" class="btn btn-primary btn-sm" data-live-read="${escapeHtml(item.id)}" ${isBusy ? 'disabled' : ''}>
                  ${isBusy ? 'Chargement…' : 'Lire →'}
                </button>
                <button type="button" class="btn btn-accent-blue btn-sm" data-live-read-fr="${escapeHtml(item.id)}" ${isBusy ? 'disabled' : ''}>
                  EN+FR
                </button>
              </div>
              <button type="button" class="btn btn-sm ${alreadySaved ? 'btn-accent-green' : ''}" data-live-save="${escapeHtml(item.id)}" ${isBusy || alreadySaved ? 'disabled' : ''}>
                ${alreadySaved ? '✓ Sauvé' : '+ Hors-ligne'}
              </button>
            </div>
          </article>
        `;
      }).join('');
    }
  } else {
    cardsHtml = visibleItems.length
      ? visibleItems.map((article) => {
          const annCount = annCountMap.get(article.id) || 0;
          const pct = Math.min(100, Math.max(0, article.progressPct || 0));
          const tint = getSourceTintClass(article.source);
          const isConfirming = uiState.pendingDeleteId === article.id;

          return `
            <article class="article-card" data-article-id="${escapeHtml(article.id)}">
              <div>
                <div class="article-card-top">
                  <span class="source-pill ${tint}">${escapeHtml(article.source || 'Presse anglophone')}</span>
                  ${getStatusBadge(article.status)}
                </div>
                <h3 class="article-card-title">${escapeHtml(article.title)}</h3>
                ${showFrTitles ? `<p class="article-card-title-fr" data-fr-title-slot="${escapeHtml(article.id)}" ${article.titleFr ? '' : 'hidden'}>${escapeHtml(article.titleFr || '')}</p>` : ''}
                <div class="article-card-meta">
                  <span>${escapeHtml(formatDateFr(article.createdAt))}</span>
                  <span>·</span>
                  <span>${article.wordCount || 0} mots</span>
                  <span>·</span>
                  <span><strong>${annCount}</strong> expr.</span>
                  ${article.translationsFr && Object.keys(article.translationsFr).length > 0 ? '<span>·</span><span><strong>FR prêt</strong></span>' : ''}
                </div>
              </div>

              <div>
                ${pct > 0 ? `
                  <div class="article-progress-row" style="margin-bottom: 12px;">
                    <div class="progress-track">
                      <div class="progress-fill" style="width: ${pct}%;"></div>
                    </div>
                    <span class="article-progress-pct">${pct}%</span>
                  </div>
                ` : ''}

                ${isConfirming ? `
                  <div class="confirm-delete-row">
                    <span>Supprimer cet article et ses ${annCount} notes ?</span>
                    <div style="display:flex; gap:6px;">
                      <button type="button" class="btn btn-primary btn-sm" data-confirm-delete="${escapeHtml(article.id)}">Confirmer</button>
                      <button type="button" class="btn btn-sm" data-cancel-delete>Annuler</button>
                    </div>
                  </div>
                ` : `
                  <div class="article-card-actions">
                    <div class="article-card-actions-left">
                      <button type="button" class="btn btn-primary btn-sm" data-open-article="${escapeHtml(article.id)}">
                        ${pct > 0 && article.status !== 'read' ? 'Continuer' : 'Lire'}
                      </button>
                      <button type="button" class="btn btn-accent-blue btn-sm" data-open-article-fr="${escapeHtml(article.id)}">
                        EN+FR
                      </button>
                      <button type="button" class="btn btn-accent-yellow btn-sm" data-open-article-vocab="${escapeHtml(article.id)}">
                        Bilan (${annCount})
                      </button>
                    </div>
                    <button type="button" class="btn btn-ghost btn-compact" data-ask-delete="${escapeHtml(article.id)}" title="Supprimer cet article" aria-label="Supprimer ${escapeHtml(article.title)}">
                      ✕
                    </button>
                  </div>
                `}
              </div>
            </article>
          `;
        }).join('')
      : `
        <div class="empty-state">
          <h3>Aucun article dans cette sélection</h3>
          <p>Modifiez vos filtres, importez un texte ou ouvrez une actualité en direct.</p>
          <button type="button" class="btn btn-primary" data-kiosk-mode="live">Voir À la une (En direct)</button>
        </div>
      `;
  }

  const lastSyncLabel = settings.lastNewsRefreshAt
    ? `Mis à jour ${formatRelativeTimeFr(settings.lastNewsRefreshAt).toLowerCase()}`
    : 'Non synchronisé';

  container.innerHTML = `
    <div class="section-head">
      <div>
        <span class="kicker-pill">Presse anglophone en direct &amp; hors-ligne</span>
        <h1 class="section-title">Kiosque &amp; Bibliothèque</h1>
      </div>
      <div class="kiosk-head-actions">
        <button type="button" class="btn btn-accent-green" id="kiosk-refresh-btn" ${uiState.refreshingNews ? 'disabled' : ''}>
          ${uiState.refreshingNews ? 'Actualisation…' : '↻ Actualiser les actus'}
        </button>
        <button type="button" class="btn ${showFrTitles ? 'btn-primary' : 'btn-accent-blue'}" id="kiosk-fr-titles-btn">
          ${showFrTitles ? '✓ Titres FR actifs' : 'Trad. titres FR'}
        </button>
        <button type="button" class="btn" data-goto-view="importer">
          + Importer
        </button>
      </div>
    </div>

    <div class="bento-hero">
      ${featuredHtml}

      <div class="stats-bento-grid">
        <button type="button" class="stat-tile card-yellow" data-kiosk-mode="live">
          <span class="stat-tile-label">À la une (En direct)</span>
          <span class="stat-tile-value">${liveItems.length}</span>
          <span class="stat-tile-sub">${escapeHtml(lastSyncLabel)}</span>
        </button>

        <button type="button" class="stat-tile card-blue" data-goto-view="flashcards">
          <span class="stat-tile-label">Flashcards EN → FR</span>
          <span class="stat-tile-value">${annotations.length}</span>
          <span class="stat-tile-sub">Réviser mon vocabulaire →</span>
        </button>

        <button type="button" class="stat-tile card-green" data-kiosk-mode="library">
          <span class="stat-tile-label">Bibliothèque locale</span>
          <span class="stat-tile-value">${articles.length}</span>
          <span class="stat-tile-sub">${inProgressCount} en cours · ${readCount} lu${readCount > 1 ? 's' : ''}</span>
        </button>

        <div class="stat-tile card-coral">
          <span class="stat-tile-label">File hors-ligne</span>
          <span class="stat-tile-value">${queueItems.length}</span>
          <span class="stat-tile-sub">
            ${queueItems.length > 0
              ? '<button type="button" class="btn btn-primary btn-sm" id="lib-process-queue">Traduire (' + queueItems.length + ')</button>'
              : 'Aucune attente'}
          </span>
        </div>
      </div>
    </div>

    <!-- Barre de bascule À la une / Ma bibliothèque -->
    <div class="kiosk-mode-bar">
      <div class="kiosk-tabs" role="tablist" aria-label="Source d'articles">
        <button type="button" class="kiosk-tab-btn ${isLiveMode ? 'is-active' : ''}" data-kiosk-mode="live">
          À la une · En direct (${liveItems.length})
        </button>
        <button type="button" class="kiosk-tab-btn ${!isLiveMode ? 'is-active' : ''}" data-kiosk-mode="library">
          Ma bibliothèque (${articles.length})
        </button>
      </div>
      <div class="kiosk-sync-meta">
        <span>${isLiveMode ? 'The Guardian, BBC News, NPR, France 24, Al Jazeera, DW, Ars Technica…' : 'Articles sauvegardés 100 % hors-ligne sur votre BOOX'}</span>
      </div>
    </div>

    <!-- Barre de filtres structurée -->
    <div class="toolbar-panel">
      <div class="toolbar-top-row">
        ${isLiveMode ? `
          <div class="filter-pills" role="group" aria-label="Filtrer par journal en direct">
            <button type="button" class="filter-pill ${uiState.sourceFilter === 'all' ? 'is-active' : ''}" data-live-source="all">
              Tous (${liveItems.length})
            </button>
            ${uniqueSources.map((src) => `
              <button type="button" class="filter-pill ${uiState.sourceFilter === src ? 'is-active' : ''}" data-live-source="${escapeHtml(src)}">
                ${escapeHtml(src)}
              </button>
            `).join('')}
          </div>
        ` : `
          <div class="filter-pills" role="group" aria-label="Filtrer par statut">
            ${[
              ['all', `Tous (${articles.length})`],
              ['reading', `En cours (${inProgressCount})`],
              ['unread', `À lire (${articles.filter((a) => a.status === 'unread').length})`],
              ['read', `Lus (${readCount})`]
            ].map(([val, label]) => `
              <button type="button" class="filter-pill ${uiState.statusFilter === val ? 'is-active' : ''}" data-lib-filter="${val}">
                ${label}
              </button>
            `).join('')}
          </div>
        `}

        <div class="toolbar-inputs">
          <select id="library-source-select" class="select" aria-label="Filtrer par journal">
            <option value="all">Tous les journaux (${uniqueSources.length})</option>
            ${uniqueSources.map((src) => `
              <option value="${escapeHtml(src)}" ${uiState.sourceFilter === src ? 'selected' : ''}>${escapeHtml(src)}</option>
            `).join('')}
          </select>

          <input
            type="search"
            id="library-search-input"
            class="input"
            placeholder="Rechercher un titre ou sujet…"
            value="${escapeHtml(uiState.search)}"
            aria-label="Rechercher un article"
          >
        </div>
      </div>
    </div>

    <div class="article-list">
      ${cardsHtml}
    </div>
  `;

  // --- Délégation des interactions ---
  container.onclick = async (event) => {
    // Actualisation manuelle en direct
    if (event.target.closest('#kiosk-refresh-btn') || event.target.closest('#empty-refresh-live')) {
      uiState.refreshingNews = true;
      renderLibraryView(container, ctx);
      const report = await refreshLiveNews({ force: true });
      uiState.refreshingNews = false;
      if (report.error) {
        ctx.showStatus(report.error, 'error');
      } else {
        ctx.showStatus(
          `${report.items.length} articles actualisés depuis ${report.feedsOk} / ${report.feedsTotal} flux de presse anglophone.`,
          'success'
        );
      }
      renderLibraryView(container, ctx);
      return;
    }

    // Basculer traduction française des titres
    if (event.target.closest('#kiosk-fr-titles-btn')) {
      const nextVal = !loadSettings().showFrenchHeadlines;
      saveSettings({ showFrenchHeadlines: nextVal });
      renderLibraryView(container, ctx);
      return;
    }

    // Basculer mode À la une / Ma bibliothèque
    const modeBtn = event.target.closest('[data-kiosk-mode]');
    if (modeBtn) {
      uiState.mode = modeBtn.dataset.kioskMode;
      uiState.sourceFilter = 'all';
      renderLibraryView(container, ctx);
      return;
    }

    // Ouvrir un article de la bibliothèque (EN par défaut)
    const openBtn = event.target.closest('[data-open-article]');
    if (openBtn) {
      ctx.openReader(openBtn.dataset.openArticle, { langMode: 'en' });
      return;
    }

    // Ouvrir un article de la bibliothèque directement en Bilingue EN+FR
    const openFrBtn = event.target.closest('[data-open-article-fr]');
    if (openFrBtn) {
      ctx.openReader(openFrBtn.dataset.openArticleFr, { langMode: 'bilingual' });
      return;
    }

    // Ouvrir un article en direct (télécharge le texte complet via Readability puis ouvre le lecteur)
    const liveReadBtn = event.target.closest('[data-live-read]');
    const liveReadFrBtn = event.target.closest('[data-live-read-fr]');
    if (liveReadBtn || liveReadFrBtn) {
      const targetId = (liveReadBtn || liveReadFrBtn).dataset[liveReadBtn ? 'liveRead' : 'liveReadFr'];
      const langMode = liveReadFrBtn ? 'bilingual' : 'en';
      const item = liveItems.find((x) => x.id === targetId);
      if (!item) return;

      uiState.importingLiveId = targetId;
      ctx.showStatus(`Extraction de l’article complet (${item.source})…`, 'info');
      renderLibraryView(container, ctx);

      try {
        const { article } = await importLiveItemToLibrary(item);
        uiState.importingLiveId = null;
        await ctx.refreshGlobalCounters();
        ctx.openReader(article.id, { langMode });
      } catch (err) {
        uiState.importingLiveId = null;
        ctx.showStatus(err.message || 'Impossible de charger cet article.', 'error');
        renderLibraryView(container, ctx);
      }
      return;
    }

    // Sauvegarder un article en direct pour lecture hors-ligne sans quitter la liste
    const liveSaveBtn = event.target.closest('[data-live-save]');
    if (liveSaveBtn) {
      const targetId = liveSaveBtn.dataset.liveSave;
      const item = liveItems.find((x) => x.id === targetId);
      if (!item) return;

      uiState.importingLiveId = targetId;
      renderLibraryView(container, ctx);

      try {
        const { article } = await importLiveItemToLibrary(item);
        uiState.importingLiveId = null;
        await ctx.refreshGlobalCounters();
        ctx.showStatus(`« ${article.title} » enregistré hors-ligne dans Ma bibliothèque.`, 'success');
      } catch (err) {
        uiState.importingLiveId = null;
        ctx.showStatus(err.message || 'Échec de sauvegarde hors-ligne.', 'error');
      }
      renderLibraryView(container, ctx);
      return;
    }

    const vocabBtn = event.target.closest('[data-open-article-vocab]');
    if (vocabBtn) {
      ctx.openVocabulary({ articleId: vocabBtn.dataset.openArticleVocab });
      return;
    }

    const gotoBtn = event.target.closest('[data-goto-view]');
    if (gotoBtn) {
      ctx.navigate(gotoBtn.dataset.gotoView);
      return;
    }

    const filterBtn = event.target.closest('[data-lib-filter]');
    if (filterBtn) {
      uiState.statusFilter = filterBtn.dataset.libFilter;
      renderLibraryView(container, ctx);
      return;
    }

    const liveSourceBtn = event.target.closest('[data-live-source]');
    if (liveSourceBtn) {
      uiState.sourceFilter = liveSourceBtn.dataset.liveSource;
      renderLibraryView(container, ctx);
      return;
    }

    const askDeleteBtn = event.target.closest('[data-ask-delete]');
    if (askDeleteBtn) {
      uiState.pendingDeleteId = askDeleteBtn.dataset.askDelete;
      renderLibraryView(container, ctx);
      return;
    }

    if (event.target.closest('[data-cancel-delete]')) {
      uiState.pendingDeleteId = null;
      renderLibraryView(container, ctx);
      return;
    }

    const confirmDeleteBtn = event.target.closest('[data-confirm-delete]');
    if (confirmDeleteBtn) {
      const targetId = confirmDeleteBtn.dataset.confirmDelete;
      uiState.pendingDeleteId = null;
      await deleteArticleCascade(targetId);
      await ctx.refreshGlobalCounters();
      ctx.showStatus('Article et annotations associées supprimés.', 'success');
      renderLibraryView(container, ctx);
      return;
    }

    if (event.target.closest('#lib-process-queue')) {
      await ctx.runOfflineQueue();
      renderLibraryView(container, ctx);
    }
  };

  const sourceSelect = container.querySelector('#library-source-select');
  if (sourceSelect) {
    sourceSelect.onchange = (e) => {
      uiState.sourceFilter = e.target.value;
      renderLibraryView(container, ctx);
    };
  }

  const searchInput = container.querySelector('#library-search-input');
  if (searchInput) {
    searchInput.oninput = (e) => {
      uiState.search = e.target.value;
      renderLibraryView(container, ctx);
      const nextInput = container.querySelector('#library-search-input');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
      }
    };
  }

  // Compléter les traductions FR manquantes sur place sans jamais réécrire tout le DOM
  if (showFrTitles && visibleItems.some((it) => !it.titleFr) && navigator.onLine && !uiState.translatingHeadlines) {
    translateVisibleHeadlines(container, visibleItems, isLiveMode, ctx);
  }
}
