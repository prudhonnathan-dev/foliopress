/**
 * FolioPress — Vue Vocabulaire, Bilan de fin de lecture & Exports 1 clic.
 * - Tableau structuré : Expression (EN) | Traduction (FR) | Phrase d'exemple (en gras) | Catégorie
 * - Filtrage global par article, journal/source, catégorie ou recherche texte
 * - Édition inline ancrée et suppression directe sans pop-up clignotante
 * - File hors-ligne visible et traitable en 1 clic
 * - Exports 1 clic : Anki (.tsv gras ou Cloze {{c1::...}}), PDF natif BOOX, Markdown (.md).
 */

import {
  deleteAnnotation,
  deleteQueueItem,
  getAllAnnotations,
  getAllArticles,
  getAllQueueItems,
  saveAnnotation
} from '../db.js';
import {
  exportAnkiTsv,
  exportMarkdownSheet,
  printReviewPdf
} from '../exporter.js';
import {
  CATEGORIES,
  escapeHtml,
  highlightExpressionInSentenceHtml,
  loadSettings,
  saveSettings
} from '../state.js';

const uiState = {
  articleId: 'all',
  source: 'all',
  category: 'all',
  search: '',
  editingId: null
};

export function setVocabularyFilter(partial) {
  Object.assign(uiState, partial);
  uiState.editingId = null;
}

export async function renderVocabularyView(container, ctx) {
  const [articles, annotations, queueItems] = await Promise.all([
    getAllArticles(),
    getAllAnnotations(),
    getAllQueueItems()
  ]);

  const settings = loadSettings();

  // Vérifier que le filtre d'article existe toujours
  if (uiState.articleId !== 'all' && !articles.some((a) => a.id === uiState.articleId)) {
    uiState.articleId = 'all';
  }

  const activeArticle = uiState.articleId !== 'all'
    ? articles.find((a) => a.id === uiState.articleId) || null
    : null;

  // Sources distinctes disponibles
  const uniqueSources = Array.from(
    new Set(annotations.map((a) => a.source).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'fr'));

  // Filtrage multi-critères
  const q = uiState.search.trim().toLowerCase();
  const filtered = annotations.filter((ann) => {
    if (uiState.articleId !== 'all' && ann.articleId !== uiState.articleId) return false;
    if (uiState.source !== 'all' && ann.source !== uiState.source) return false;
    if (uiState.category !== 'all' && ann.category !== uiState.category) return false;
    if (q) {
      const hay = `${ann.expression} ${ann.canonicalForm || ''} ${ann.translationFr} ${ann.nuance || ''} ${ann.sentence || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const editingItem = uiState.editingId
    ? annotations.find((a) => a.id === uiState.editingId) || null
    : null;

  const headingTitle = activeArticle
    ? `Bilan : ${activeArticle.title}`
    : 'Glossaire global EN → FR';

  const exportMeta = {
    title: activeArticle ? `Bilan de lecture — ${activeArticle.title}` : 'Glossaire global — Presse anglophone',
    source: activeArticle ? activeArticle.source : (uiState.source !== 'all' ? uiState.source : '')
  };

  container.innerHTML = `
    <div class="section-head">
      <div>
        <span class="kicker-pill">${activeArticle ? 'Bilan de fin de lecture' : 'Révision & Exports'}</span>
        <h1 class="section-title">${escapeHtml(headingTitle)}</h1>
        <p class="section-subtitle">
          ${filtered.length} expression${filtered.length > 1 ? 's' : ''} affichée${filtered.length > 1 ? 's' : ''} sur ${annotations.length} au total.
        </p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        ${activeArticle ? `
          <button type="button" class="btn" id="vocab-back-article">← Retour à l’article</button>
          <button type="button" class="btn btn-accent-yellow" id="vocab-show-all">Voir tout le glossaire</button>
        ` : ''}
      </div>
    </div>

    <!-- File d'attente hors-ligne (affichée si non vide) -->
    ${queueItems.length ? `
      <section class="card card-coral" style="margin-bottom:20px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:10px;">
          <div>
            <span class="kicker-pill">File d’attente hors-ligne</span>
            <h2 style="margin:6px 0 0; font-size:1.2rem;">${queueItems.length} expression${queueItems.length > 1 ? 's' : ''} en attente de traduction</h2>
          </div>
          <button type="button" class="btn btn-primary" id="vocab-process-queue">
            Traduire toute la file (${queueItems.length})
          </button>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px;">
          ${queueItems.map((item) => `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; background:#FFFFFF; border:1.5px solid #000; border-radius:10px; flex-wrap:wrap;">
              <div style="flex:1 1 280px;">
                <strong>${escapeHtml(item.expression)}</strong>
                <span class="badge badge-${escapeHtml(item.category || 'vocab')}" style="margin-left:6px;">
                  ${escapeHtml(CATEGORIES[item.category]?.shortLabel || 'Vocab.')}
                </span>
                <div class="field-hint" style="margin-top:4px;">${highlightExpressionInSentenceHtml(item.sentence, item.expression)}</div>
                ${item.lastError ? `<div class="field-hint"><strong>Note :</strong> ${escapeHtml(item.lastError)}</div>` : ''}
              </div>
              <button type="button" class="btn btn-sm" data-delete-queue="${escapeHtml(item.id)}">Retirer</button>
            </div>
          `).join('')}
        </div>
      </section>
    ` : ''}

    <!-- Panneau Exports en 1 clic -->
    <section class="export-bento" aria-label="Options et boutons d'export">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <div>
          <span class="kicker-pill">Exports en 1 clic (sélection filtrée)</span>
          <h2 style="margin:6px 0 0; font-size:1.25rem;">Anki, Fiche PDF BOOX &amp; Markdown</h2>
        </div>
      </div>

      <div class="export-options-row" role="group" aria-label="Format Recto Anki">
        <label class="toggle-chip">
          <input type="radio" name="ankiMode" value="bold" ${settings.ankiMode !== 'cloze' ? 'checked' : ''}>
          <span>Anki Recto : Phrase avec mot en <strong>gras</strong></span>
        </label>
        <label class="toggle-chip">
          <input type="radio" name="ankiMode" value="cloze" ${settings.ankiMode === 'cloze' ? 'checked' : ''}>
          <span>Anki Recto : Texte à trou <code>{{c1::...}}</code></span>
        </label>
        <label class="toggle-chip">
          <input type="checkbox" id="anki-use-canonical" ${settings.ankiUseCanonical ? 'checked' : ''}>
          <span>Afficher la forme canonique au recto</span>
        </label>
      </div>

      <div class="export-actions-row">
        <button type="button" class="btn btn-primary" id="export-anki-btn" ${filtered.length === 0 ? 'disabled' : ''}>
          Export Anki (.tsv UTF-8)
        </button>
        <button type="button" class="btn btn-accent-yellow" id="export-pdf-btn" ${filtered.length === 0 ? 'disabled' : ''}>
          Fiche PDF (Imprimer)
        </button>
        <button type="button" class="btn btn-accent-green" id="export-md-btn" ${filtered.length === 0 ? 'disabled' : ''}>
          Fiche Markdown (.md)
        </button>
      </div>
    </section>

    <!-- Filtres du glossaire -->
    <div class="vocab-filters-grid">
      <div>
        <label class="field-label" for="vocab-filter-article">Article</label>
        <select id="vocab-filter-article" class="select">
          <option value="all">Tous les articles (${articles.length})</option>
          ${articles.map((a) => `
            <option value="${escapeHtml(a.id)}" ${uiState.articleId === a.id ? 'selected' : ''}>
              ${escapeHtml(a.title)}
            </option>
          `).join('')}
        </select>
      </div>

      <div>
        <label class="field-label" for="vocab-filter-source">Journal / Source</label>
        <select id="vocab-filter-source" class="select">
          <option value="all">Tous les journaux</option>
          ${uniqueSources.map((s) => `
            <option value="${escapeHtml(s)}" ${uiState.source === s ? 'selected' : ''}>${escapeHtml(s)}</option>
          `).join('')}
        </select>
      </div>

      <div>
        <label class="field-label" for="vocab-filter-cat">Catégorie</label>
        <select id="vocab-filter-cat" class="select">
          <option value="all">Toutes les catégories</option>
          ${Object.values(CATEGORIES).map((c) => `
            <option value="${c.id}" ${uiState.category === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>
          `).join('')}
        </select>
      </div>

      <div>
        <label class="field-label" for="vocab-search">Recherche (EN / FR)</label>
        <input type="search" id="vocab-search" class="input" placeholder="Filtrer un mot ou une traduction…" value="${escapeHtml(uiState.search)}">
      </div>
    </div>

    <!-- Formulaire d'édition inline ancré (sans pop-up clignotante) -->
    ${editingItem ? `
      <form id="vocab-edit-form" class="inline-edit-panel">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <strong style="font-size:1.05rem;">Modifier l’expression « ${escapeHtml(editingItem.expression)} »</strong>
          <button type="button" class="btn btn-sm" id="vocab-edit-cancel">Annuler</button>
        </div>
        <div class="inline-edit-grid">
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label" for="edit-canonical">Forme canonique (EN)</label>
            <input type="text" id="edit-canonical" class="input" value="${escapeHtml(editingItem.canonicalForm || editingItem.expression)}">
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label" for="edit-fr">Traduction (FR)</label>
            <input type="text" id="edit-fr" class="input" value="${escapeHtml(editingItem.translationFr || '')}" required>
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label" for="edit-nuance">Nuance / Note utile</label>
            <input type="text" id="edit-nuance" class="input" value="${escapeHtml(editingItem.nuance || '')}" placeholder="Ex. Registre soutenu, faux ami, UK…">
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label" for="edit-category">Catégorie</label>
            <select id="edit-category" class="select">
              ${Object.values(CATEGORIES).map((c) => `
                <option value="${c.id}" ${editingItem.category === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>
              `).join('')}
            </select>
          </div>
        </div>
        <div style="margin-top:12px; display:flex; gap:10px;">
          <button type="submit" class="btn btn-primary">Enregistrer les modifications</button>
        </div>
      </form>
    ` : ''}

    <!-- Tableau récapitulatif -->
    ${filtered.length ? `
      <div class="vocab-table-wrap">
        <table class="vocab-table">
          <thead>
            <tr>
              <th style="width:20%;">Expression (EN)</th>
              <th style="width:23%;">Traduction contextuelle (FR)</th>
              <th style="width:35%;">Phrase d’exemple</th>
              <th style="width:12%;">Catégorie</th>
              <th style="width:10%;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map((ann) => {
              const cat = CATEGORIES[ann.category] || CATEGORIES.vocab;
              const showCanonical =
                ann.canonicalForm &&
                ann.canonicalForm.toLowerCase() !== String(ann.expression || '').toLowerCase();

              return `
                <tr>
                  <td>
                    <div class="vocab-expr-main">${escapeHtml(ann.expression)}</div>
                    ${showCanonical ? `<div class="vocab-canonical">${escapeHtml(ann.canonicalForm)}</div>` : ''}
                  </td>
                  <td>
                    <div class="vocab-fr-main">${escapeHtml(ann.translationFr || '—')}</div>
                    ${ann.nuance ? `<div class="vocab-nuance">${escapeHtml(ann.nuance)}</div>` : ''}
                  </td>
                  <td>
                    <div class="vocab-sentence">${highlightExpressionInSentenceHtml(ann.sentence, ann.expression)}</div>
                    <div class="vocab-source-meta">${escapeHtml([ann.source, ann.articleTitle].filter(Boolean).join(' · '))}</div>
                  </td>
                  <td>
                    <span class="badge badge-${escapeHtml(cat.id)}">${escapeHtml(cat.shortLabel)}</span>
                  </td>
                  <td>
                    <div class="vocab-row-actions">
                      <button type="button" class="btn btn-sm" data-edit-ann="${escapeHtml(ann.id)}">Modifier</button>
                      <button type="button" class="btn btn-danger btn-sm" data-delete-ann="${escapeHtml(ann.id)}">Suppr.</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    ` : `
      <div class="empty-state">
        <h3>Aucune expression relevée pour cette sélection</h3>
        <p>Ouvrez un article dans la Bibliothèque et touchez un mot ou une expression anglaise pour l’ajouter ici.</p>
        <button type="button" class="btn btn-primary" id="vocab-goto-library">Aller à la Bibliothèque</button>
      </div>
    `}
  `;

  // --- Événements ---
  const backArticleBtn = container.querySelector('#vocab-back-article');
  if (backArticleBtn && activeArticle) {
    backArticleBtn.onclick = () => ctx.openReader(activeArticle.id);
  }

  const showAllBtn = container.querySelector('#vocab-show-all');
  if (showAllBtn) {
    showAllBtn.onclick = () => {
      uiState.articleId = 'all';
      renderVocabularyView(container, ctx);
    };
  }

  const gotoLibBtn = container.querySelector('#vocab-goto-library');
  if (gotoLibBtn) {
    gotoLibBtn.onclick = () => ctx.navigate('library');
  }

  const processQBtn = container.querySelector('#vocab-process-queue');
  if (processQBtn) {
    processQBtn.onclick = async () => {
      await ctx.runOfflineQueue();
      renderVocabularyView(container, ctx);
    };
  }

  container.querySelectorAll('[data-delete-queue]').forEach((btn) => {
    btn.onclick = async () => {
      await deleteQueueItem(btn.dataset.deleteQueue);
      await ctx.refreshGlobalCounters();
      renderVocabularyView(container, ctx);
    };
  });

  // Options Anki
  container.querySelectorAll('input[name="ankiMode"]').forEach((radio) => {
    radio.onchange = () => {
      saveSettings({ ankiMode: radio.value });
    };
  });

  const canonicalCheck = container.querySelector('#anki-use-canonical');
  if (canonicalCheck) {
    canonicalCheck.onchange = () => {
      saveSettings({ ankiUseCanonical: canonicalCheck.checked });
    };
  }

  // Exports 1 clic
  container.querySelector('#export-anki-btn').onclick = () => {
    const s = loadSettings();
    exportAnkiTsv(filtered, {
      mode: s.ankiMode,
      useCanonical: s.ankiUseCanonical,
      includeHeaders: s.ankiIncludeHeaders
    });
    ctx.showStatus(`Fichier Anki (.tsv) généré avec ${filtered.length} cartes.`, 'success');
  };

  container.querySelector('#export-pdf-btn').onclick = () => {
    printReviewPdf(filtered, exportMeta);
  };

  container.querySelector('#export-md-btn').onclick = () => {
    exportMarkdownSheet(filtered, exportMeta);
    ctx.showStatus(`Fiche Markdown (.md) téléchargée (${filtered.length} expressions).`, 'success');
  };

  // Filtres
  container.querySelector('#vocab-filter-article').onchange = (e) => {
    uiState.articleId = e.target.value;
    uiState.editingId = null;
    renderVocabularyView(container, ctx);
  };

  container.querySelector('#vocab-filter-source').onchange = (e) => {
    uiState.source = e.target.value;
    uiState.editingId = null;
    renderVocabularyView(container, ctx);
  };

  container.querySelector('#vocab-filter-cat').onchange = (e) => {
    uiState.category = e.target.value;
    uiState.editingId = null;
    renderVocabularyView(container, ctx);
  };

  const searchInput = container.querySelector('#vocab-search');
  searchInput.oninput = (e) => {
    uiState.search = e.target.value;
    renderVocabularyView(container, ctx);
    const next = container.querySelector('#vocab-search');
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  };

  // Édition & suppression de lignes
  container.querySelectorAll('[data-edit-ann]').forEach((btn) => {
    btn.onclick = () => {
      uiState.editingId = btn.dataset.editAnn;
      renderVocabularyView(container, ctx);
      container.querySelector('#edit-fr')?.focus();
    };
  });

  container.querySelectorAll('[data-delete-ann]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.deleteAnn;
      await deleteAnnotation(id);
      if (uiState.editingId === id) uiState.editingId = null;
      await ctx.refreshGlobalCounters();
      ctx.showStatus('Expression supprimée du glossaire.', 'success');
      renderVocabularyView(container, ctx);
    };
  });

  const editForm = container.querySelector('#vocab-edit-form');
  if (editForm && editingItem) {
    container.querySelector('#vocab-edit-cancel').onclick = () => {
      uiState.editingId = null;
      renderVocabularyView(container, ctx);
    };

    editForm.onsubmit = async (e) => {
      e.preventDefault();
      await saveAnnotation({
        ...editingItem,
        canonicalForm: container.querySelector('#edit-canonical').value.trim() || editingItem.expression,
        translationFr: container.querySelector('#edit-fr').value.trim(),
        nuance: container.querySelector('#edit-nuance').value.trim(),
        category: container.querySelector('#edit-category').value
      });
      uiState.editingId = null;
      ctx.showStatus('Annotation mise à jour.', 'success');
      renderVocabularyView(container, ctx);
    };
  }
}
