/**
 * FolioPress — Vue Bibliothèque.
 * Présente les statistiques Bento Kaleido 3, la carte contrastée « Reprendre la lecture »,
 * les filtres rapides et la liste épurée des articles anglophones locaux.
 */

import { deleteArticleCascade, getAllAnnotations, getAllArticles, getAllQueueItems } from '../db.js';
import { escapeHtml, formatDateFr, getSourceTintClass } from '../state.js';

const uiState = {
  filter: 'all',       // 'all' | 'reading' | 'unread' | 'read'
  source: 'all',
  search: '',
  pendingDeleteId: null
};

function getStatusBadge(status) {
  if (status === 'read') return '<span class="badge badge-discourse">Lu</span>';
  if (status === 'reading') return '<span class="badge badge-idiom">En cours</span>';
  return '<span class="badge badge-plain">À lire</span>';
}

export async function renderLibraryView(container, ctx) {
  const [articles, annotations, queueItems] = await Promise.all([
    getAllArticles(),
    getAllAnnotations(),
    getAllQueueItems()
  ]);

  // Compter les annotations par article
  const annCountMap = new Map();
  for (const ann of annotations) {
    annCountMap.set(ann.articleId, (annCountMap.get(ann.articleId) || 0) + 1);
  }

  const readCount = articles.filter((a) => a.status === 'read').length;
  const inProgressCount = articles.filter((a) => a.status === 'reading').length;

  const uniqueSources = Array.from(
    new Set(articles.map((a) => a.source).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'fr'));
  if (uiState.source !== 'all' && !uniqueSources.includes(uiState.source)) {
    uiState.source = 'all';
  }

  // Article vedette pour « Reprendre la lecture » (en cours prioritaire, sinon le plus récent)
  const featured =
    articles.find((a) => a.status === 'reading') ||
    articles[0] ||
    null;

  // Appliquer les filtres (statut, journal et recherche)
  const q = uiState.search.trim().toLowerCase();
  const filtered = articles.filter((article) => {
    if (uiState.filter !== 'all' && article.status !== uiState.filter) {
      return false;
    }
    if (uiState.source !== 'all' && article.source !== uiState.source) {
      return false;
    }
    if (q) {
      const hay = `${article.title || ''} ${article.source || ''} ${article.author || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const featuredHtml = featured
    ? `
      <article class="card card-inverted resume-card">
        <div>
          <span class="kicker-pill">${featured.status === 'reading' ? 'En cours de lecture' : 'Dernier ajout'}</span>
          <h2 class="resume-title">${escapeHtml(featured.title)}</h2>
          <div class="resume-meta">
            <span>${escapeHtml(featured.source || 'Presse anglophone')}</span>
            <span>·</span>
            <span>${featured.wordCount || 0} mots</span>
            <span>·</span>
            <span>${annCountMap.get(featured.id) || 0} expressions</span>
          </div>
        </div>
        <div>
          <div class="article-progress-row" style="margin-bottom: 14px;">
            <div class="progress-track">
              <div class="progress-fill" style="width: ${Math.min(100, Math.max(0, featured.progressPct || 0))}%;"></div>
            </div>
            <span class="article-progress-pct">${featured.progressPct || 0}%</span>
          </div>
          <div class="resume-footer">
            <button type="button" class="btn btn-on-dark" data-open-article="${escapeHtml(featured.id)}">
              ${featured.progressPct > 0 ? 'Reprendre la lecture →' : 'Ouvrir l’article →'}
            </button>
            <button type="button" class="btn btn-on-dark" data-open-article-vocab="${escapeHtml(featured.id)}">
              Vocabulaire (${annCountMap.get(featured.id) || 0})
            </button>
          </div>
        </div>
      </article>
    `
    : `
      <article class="card card-inverted resume-card">
        <div>
          <span class="kicker-pill">Prêt à lire</span>
          <h2 class="resume-title">Votre bibliothèque anglophone est vide</h2>
          <p class="resume-meta">Collez un article, importez un fichier HTML/Markdown ou récupérez un flux RSS.</p>
        </div>
        <div class="resume-footer">
          <button type="button" class="btn btn-on-dark" data-goto-view="importer">
            + Importer un article
          </button>
        </div>
      </article>
    `;

  const articlesHtml = filtered.length
    ? filtered.map((article) => {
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
              <div class="article-card-meta" style="margin-top: 8px;">
                <span>Ajouté le ${escapeHtml(formatDateFr(article.createdAt))}</span>
                <span>·</span>
                <span>${article.wordCount || 0} mots</span>
                <span>·</span>
                <span><strong>${annCount}</strong> expr.</span>
              </div>
            </div>

            <div>
              <div class="article-progress-row" style="margin-bottom: 12px;">
                <div class="progress-track">
                  <div class="progress-fill" style="width: ${pct}%;"></div>
                </div>
                <span class="article-progress-pct">${pct}%</span>
              </div>

              ${isConfirming ? `
                <div class="confirm-delete-row">
                  <span>Supprimer l’article et ses ${annCount} notes ?</span>
                  <div style="display:flex; gap:6px;">
                    <button type="button" class="btn btn-primary btn-sm" data-confirm-delete="${escapeHtml(article.id)}">Confirmer</button>
                    <button type="button" class="btn btn-sm" data-cancel-delete>Annuler</button>
                  </div>
                </div>
              ` : `
                <div class="article-card-actions">
                  <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary" data-open-article="${escapeHtml(article.id)}">
                      ${pct > 0 && article.status !== 'read' ? 'Continuer' : 'Lire'}
                    </button>
                    <button type="button" class="btn btn-accent-yellow" data-open-article-vocab="${escapeHtml(article.id)}">
                      Bilan (${annCount})
                    </button>
                  </div>
                  <button type="button" class="btn btn-ghost" data-ask-delete="${escapeHtml(article.id)}" aria-label="Supprimer ${escapeHtml(article.title)}">
                    Supprimer
                  </button>
                </div>
              `}
            </div>
          </article>
        `;
      }).join('')
    : `
      <div class="empty-state">
        <h3>Aucun article ne correspond à ce filtre</h3>
        <p>Ajustez la recherche ou importez un nouvel article anglophone.</p>
        <button type="button" class="btn btn-primary" data-goto-view="importer">+ Importer un article</button>
      </div>
    `;

  container.innerHTML = `
    <div class="section-head">
      <div>
        <span class="kicker-pill">Bibliothèque locale hors-ligne</span>
        <h1 class="section-title">Presse anglophone à lire</h1>
      </div>
      <button type="button" class="btn btn-primary" data-goto-view="importer">
        + Nouvel article
      </button>
    </div>

    <div class="bento-hero">
      ${featuredHtml}

      <div class="stats-bento-grid">
        <div class="stat-tile card-yellow">
          <span class="stat-tile-label">Articles locaux</span>
          <span class="stat-tile-value">${articles.length}</span>
          <span class="stat-tile-sub">${inProgressCount} en cours</span>
        </div>

        <button type="button" class="stat-tile card-blue" data-goto-view="vocabulary" style="text-align:left;">
          <span class="stat-tile-label">Vocabulaire relevé</span>
          <span class="stat-tile-value">${annotations.length}</span>
          <span class="stat-tile-sub">Ouvrir le glossaire →</span>
        </button>

        <div class="stat-tile card-green">
          <span class="stat-tile-label">Articles terminés</span>
          <span class="stat-tile-value">${readCount}</span>
          <span class="stat-tile-sub">Prêts à réviser</span>
        </div>

        <div class="stat-tile card-coral">
          <span class="stat-tile-label">File hors-ligne</span>
          <span class="stat-tile-value">${queueItems.length}</span>
          <span class="stat-tile-sub">
            ${queueItems.length > 0
              ? '<button type="button" class="btn btn-primary btn-sm" id="lib-process-queue" style="margin-top:4px;">Traduire (' + queueItems.length + ')</button>'
              : 'Aucune attente'}
          </span>
        </div>
      </div>
    </div>

    <div class="toolbar-row">
      <div class="filter-pills" role="group" aria-label="Filtrer par statut de lecture">
        ${[
          ['all', `Tous (${articles.length})`],
          ['reading', `En cours (${inProgressCount})`],
          ['unread', `À lire (${articles.filter((a) => a.status === 'unread').length})`],
          ['read', `Lus (${readCount})`]
        ].map(([val, label]) => `
          <button type="button" class="filter-pill ${uiState.filter === val ? 'is-active' : ''}" data-lib-filter="${val}">
            ${label}
          </button>
        `).join('')}
      </div>

      <div style="display:flex; align-items:center; gap:8px; flex:1 1 360px; justify-content:flex-end; flex-wrap:wrap;">
        <select id="library-source-select" class="select" style="width:auto; min-width:190px;" aria-label="Filtrer par journal">
          <option value="all">Tous les journaux (${uniqueSources.length})</option>
          ${uniqueSources.map((src) => `
            <option value="${escapeHtml(src)}" ${uiState.source === src ? 'selected' : ''}>${escapeHtml(src)}</option>
          `).join('')}
        </select>

        <div class="search-input-wrap" style="max-width:260px;">
          <input
            type="search"
            id="library-search-input"
            class="input"
            placeholder="Rechercher un titre…"
            value="${escapeHtml(uiState.search)}"
            aria-label="Rechercher dans la bibliothèque"
          >
        </div>
      </div>
    </div>

    <div class="article-list">
      ${articlesHtml}
    </div>
  `;

  // Gestion des événements (délégation propre sans listener accumulé)
  container.onclick = async (event) => {
    const openBtn = event.target.closest('[data-open-article]');
    if (openBtn) {
      ctx.openReader(openBtn.dataset.openArticle);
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
      uiState.filter = filterBtn.dataset.libFilter;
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
      uiState.source = e.target.value;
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
}
