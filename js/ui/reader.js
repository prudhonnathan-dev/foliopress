/**
 * FolioPress — Vue Lecture Paginée (Zéro Scroll) & Sélection intelligente Tap-to-Select.
 * - Pagination DOM réelle sans ligne coupée
 * - Tap 1 mot / Tap 2e mot dans la même phrase pour étendre (phrasal verbs, idiomes)
 * - Bandeau inférieur fixe (hauteur constante, zéro clignotement)
 * - Navigation : bords gauche/droite, boutons Précédent/Suivant, clavier/boutons volume BOOX
 * - Mode hors-ligne : mise en file d'attente locale et traduction différée en 1 clic.
 */

import {
  deleteAnnotation,
  deleteQueueItem,
  getAnnotationsByArticle,
  getArticle,
  getQueueItemsByArticle,
  saveAnnotation,
  saveQueueItem,
  updateArticleProgress
} from '../db.js';
import { findPageIndexForWord, paginateArticle, renderPageItemElement } from '../paginator.js';
import {
  CATEGORIES,
  MARGIN_PRESETS,
  createId,
  escapeHtml,
  getSourceTintClass,
  loadSettings,
  saveSettings
} from '../state.js';
import { extractExpressionByRange } from '../tokenizer.js';
import { translateExpression } from '../translator.js';

let activeSession = null;
let keyHandler = null;
let resizeHandler = null;
let resizeTimer = null;

/**
 * Libère proprement les écouteurs globaux en quittant la vue lecture.
 */
export function unmountReaderView() {
  if (keyHandler) {
    window.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler);
    window.removeEventListener('orientationchange', resizeHandler);
    resizeHandler = null;
  }
  if (resizeTimer) {
    clearTimeout(resizeTimer);
    resizeTimer = null;
  }
  activeSession = null;
}

/**
 * Monte la vue lecture pour un article donné.
 */
export async function renderReaderView(container, articleId, ctx) {
  unmountReaderView();

  const article = await getArticle(articleId);
  if (!article) {
    ctx.showStatus('Article introuvable dans la bibliothèque locale.', 'error');
    ctx.navigate('library');
    return;
  }

  const [annotations, queueItems] = await Promise.all([
    getAnnotationsByArticle(article.id),
    getQueueItemsByArticle(article.id)
  ]);

  const settings = loadSettings();

  activeSession = {
    container,
    ctx,
    article,
    annotations,
    queueItems,
    pages: [],
    currentPageIndex: 0,
    anchorWordIndex: article.lastWordIndex || 0,
    typoOpen: false,
    selection: null, // { start, end, anchor, sentenceIndex, expression, sentence, category, status, result, savedId, queuedId, error }
    requestSeq: 0,
    defaultCategory: settings.defaultCategory || 'vocab'
  };

  buildReaderShell();
  repaginateKeepingPosition(article.lastWordIndex || 0);
  bindGlobalReaderEvents();
}

/**
 * Construit la structure statique de la vue lecture (topbar, scène zéro-scroll, bandeau fixe).
 */
function buildReaderShell() {
  const { container, article, annotations } = activeSession;
  const tint = getSourceTintClass(article.source);

  container.innerHTML = `
    <div class="reader-root">
      <header class="reader-topbar">
        <div class="reader-topbar-left">
          <button type="button" class="btn btn-sm" id="reader-back-btn">← Bibliothèque</button>
        </div>

        <div class="reader-topbar-center">
          <span class="source-pill ${tint}">${escapeHtml(article.source || 'Presse')}</span>
          <span class="reader-topbar-title">${escapeHtml(article.title)}</span>
        </div>

        <div class="reader-topbar-right">
          <button type="button" class="btn btn-accent-yellow btn-sm" id="reader-vocab-btn">
            Vocab. (<span id="reader-vocab-count">${annotations.length}</span>)
          </button>
          <button type="button" class="btn btn-sm" id="reader-typo-btn" aria-expanded="false">
            Aa
          </button>
        </div>
      </header>

      <div id="reader-typo-drawer" class="reader-typo-drawer" hidden></div>

      <div id="reader-stage" class="reader-stage">
        <button type="button" class="reader-edge-zone reader-edge-prev" id="edge-prev-btn" aria-label="Page précédente"></button>
        <div id="reader-page" class="reader-page" role="article"></div>
        <button type="button" class="reader-edge-zone reader-edge-next" id="edge-next-btn" aria-label="Page suivante"></button>
      </div>

      <footer class="reader-dock">
        <div id="dock-translation-panel" class="dock-translation-panel"></div>

        <div class="dock-nav-bar">
          <button type="button" class="btn btn-sm" id="reader-prev-btn">← Précédent</button>

          <div class="dock-page-center">
            <span id="reader-page-label" class="dock-page-label">Page 1 / 1</span>
            <div class="reader-progress-track" aria-hidden="true">
              <div id="reader-progress-fill" class="reader-progress-fill" style="width: 0%;"></div>
            </div>
          </div>

          <button type="button" class="btn btn-sm" id="reader-next-btn">Suivant →</button>
        </div>
      </footer>
    </div>
  `;

  // Liaison des contrôles principaux
  container.querySelector('#reader-back-btn').onclick = () => {
    activeSession.ctx.navigate('library');
  };

  container.querySelector('#reader-vocab-btn').onclick = () => {
    activeSession.ctx.openVocabulary({ articleId: activeSession.article.id });
  };

  container.querySelector('#reader-typo-btn').onclick = () => {
    activeSession.typoOpen = !activeSession.typoOpen;
    renderTypoDrawer();
  };

  container.querySelector('#edge-prev-btn').onclick = () => goToPage(activeSession.currentPageIndex - 1);
  container.querySelector('#edge-next-btn').onclick = () => goToPage(activeSession.currentPageIndex + 1);
  container.querySelector('#reader-prev-btn').onclick = () => goToPage(activeSession.currentPageIndex - 1);
  container.querySelector('#reader-next-btn').onclick = () => goToPage(activeSession.currentPageIndex + 1);

  // Délégation des taps sur la page (Tap-to-Select sur un mot ou navigation bord gauche/droit)
  const pageEl = container.querySelector('#reader-page');
  pageEl.onclick = (event) => {
    // Fermer le tiroir typographie si ouvert au clic sur la page
    if (activeSession.typoOpen) {
      activeSession.typoOpen = false;
      renderTypoDrawer();
      return;
    }

    // Actions de la carte de fin d'article
    const actionBtn = event.target.closest('[data-action]');
    if (actionBtn) {
      handleEndCardAction(actionBtn.dataset.action);
      return;
    }

    // Tap sur un mot cliquable
    const wordEl = event.target.closest('.w[data-wi]');
    if (wordEl) {
      const wi = Number(wordEl.dataset.wi);
      const si = Number(wordEl.dataset.si);
      handleWordTap(wi, si);
      return;
    }

    // Tap sur zone libre de la page : tiers gauche -> Précédent, tiers droit -> Suivant
    const rect = pageEl.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.3) {
      goToPage(activeSession.currentPageIndex - 1);
    } else if (relX > 0.7) {
      goToPage(activeSession.currentPageIndex + 1);
    }
  };
}

/**
 * Gère les boutons de la carte de fin d'article.
 */
async function handleEndCardAction(action) {
  if (!activeSession) return;
  const { article, ctx } = activeSession;

  if (action === 'open-summary') {
    await updateArticleProgress(article.id, { status: 'read', progressPct: 100 });
    ctx.openVocabulary({ articleId: article.id });
    return;
  }

  if (action === 'mark-read-back') {
    await updateArticleProgress(article.id, { status: 'read', progressPct: 100 });
    ctx.showStatus('Article marqué comme lu.', 'success');
    ctx.navigate('library');
  }
}

/**
 * Recalcule toute la pagination en préservant la position de lecture (mot ancre).
 */
function repaginateKeepingPosition(overrideWordIndex = null) {
  if (!activeSession) return;
  const stageEl = activeSession.container.querySelector('#reader-stage');
  if (!stageEl) return;

  const currentPage = activeSession.pages[activeSession.currentPageIndex];
  const anchor =
    overrideWordIndex !== null
      ? overrideWordIndex
      : (currentPage?.startWordIndex ?? activeSession.anchorWordIndex ?? 0);

  activeSession.pages = paginateArticle(
    activeSession.article,
    stageEl,
    activeSession.annotations.length
  );

  const targetPageIndex = findPageIndexForWord(activeSession.pages, anchor);
  goToPage(targetPageIndex, { persist: false });
}

/**
 * Affiche instantanément une page précise et applique surlignages + progression.
 */
function goToPage(index, { persist = true } = {}) {
  if (!activeSession || !activeSession.pages.length) return;

  const clamped = Math.max(0, Math.min(activeSession.pages.length - 1, index));
  activeSession.currentPageIndex = clamped;

  const page = activeSession.pages[clamped];
  if (page.startWordIndex !== null) {
    activeSession.anchorWordIndex = page.startWordIndex;
  }

  // Rendu instantané du contenu de la page
  const pageEl = activeSession.container.querySelector('#reader-page');
  pageEl.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const item of page.items) {
    frag.appendChild(renderPageItemElement(item));
  }
  pageEl.appendChild(frag);

  // Mettre à jour le compteur vocabulaire sur la carte fin d'article si présente
  const endVocabEl = pageEl.querySelector('[data-end-vocab-count]');
  if (endVocabEl) {
    endVocabEl.textContent = String(activeSession.annotations.length);
  }

  applyHighlightsAndSelection();
  updatePaginationBar();
  renderDockPanel();

  if (persist) {
    persistReadingProgress();
  }
}

/**
 * Met à jour le numéro de page, la barre statique et l'état des boutons Précédent / Suivant.
 */
function updatePaginationBar() {
  if (!activeSession) return;
  const { container, currentPageIndex, pages } = activeSession;
  const total = pages.length;
  const current = currentPageIndex + 1;
  const pct = total <= 1 ? 100 : Math.round((current / total) * 100);

  const labelEl = container.querySelector('#reader-page-label');
  const fillEl = container.querySelector('#reader-progress-fill');
  const prevBtn = container.querySelector('#reader-prev-btn');
  const nextBtn = container.querySelector('#reader-next-btn');

  if (labelEl) labelEl.textContent = `Page ${current} / ${total}`;
  if (fillEl) fillEl.style.width = `${pct}%`;
  if (prevBtn) prevBtn.disabled = currentPageIndex <= 0;
  if (nextBtn) nextBtn.disabled = currentPageIndex >= total - 1;
}

/**
 * Enregistre la position de lecture et le statut dans IndexedDB.
 */
async function persistReadingProgress() {
  if (!activeSession) return;
  const { article, currentPageIndex, pages, anchorWordIndex } = activeSession;
  const total = Math.max(1, pages.length);
  const progressPct = total === 1
    ? 100
    : Math.min(100, Math.round(((currentPageIndex + 1) / total) * 100));

  let status = article.status || 'unread';
  if (currentPageIndex >= total - 1) {
    status = 'read';
  } else if (currentPageIndex > 0 || status === 'unread') {
    status = 'reading';
  }

  article.status = status;
  article.progressPct = progressPct;
  article.lastWordIndex = anchorWordIndex;

  await updateArticleProgress(article.id, {
    status,
    progressPct,
    lastWordIndex: anchorWordIndex
  });
}

/**
 * Applique instantanément les surlignages sauvegardés, les éléments en file d'attente
 * et la sélection active sur les mots et séparateurs de la page visible.
 */
function applyHighlightsAndSelection() {
  if (!activeSession) return;
  const pageEl = activeSession.container.querySelector('#reader-page');
  if (!pageEl) return;

  const { annotations, queueItems, selection } = activeSession;

  // Nettoyer les classes existantes sur la page courante
  pageEl.querySelectorAll('.w, .sep').forEach((el) => {
    el.classList.remove(
      'hl-vocab', 'hl-idiom', 'hl-discourse', 'hl-queued',
      'hl-discourse-start', 'hl-discourse-end', 'is-selected'
    );
  });

  // Fonction utilitaire pour marquer une plage [start..end] dans le DOM de la page
  const markRange = (start, end, className, isDiscourse = false) => {
    const blocks = pageEl.querySelectorAll('.reader-block');
    for (const block of blocks) {
      const children = Array.from(block.children);
      let inside = false;
      for (const child of children) {
        if (child.classList.contains('w')) {
          const wi = Number(child.dataset.wi);
          if (wi >= start && wi <= end) {
            child.classList.add(className);
            if (isDiscourse && wi === start) child.classList.add('hl-discourse-start');
            if (isDiscourse && wi === end) child.classList.add('hl-discourse-end');
            inside = wi < end;
          } else {
            inside = false;
          }
        } else if (inside && child.classList.contains('sep')) {
          child.classList.add(className);
        }
      }
    }
  };

  for (const ann of annotations) {
    const cat = ann.category || 'vocab';
    markRange(ann.startWordIndex, ann.endWordIndex, `hl-${cat}`, cat === 'discourse');
  }

  for (const q of queueItems) {
    markRange(q.startWordIndex, q.endWordIndex, 'hl-queued', false);
  }

  if (selection) {
    markRange(selection.start, selection.end, 'is-selected', false);
  }

  const vocabCountEl = activeSession.container.querySelector('#reader-vocab-count');
  if (vocabCountEl) vocabCountEl.textContent = String(annotations.length);

  const endVocabEl = pageEl.querySelector('[data-end-vocab-count]');
  if (endVocabEl) endVocabEl.textContent = String(annotations.length);
}

/**
 * Cherche si une plage [start, end] correspond déjà à une annotation sauvegardée.
 */
function findMatchingAnnotation(start, end) {
  return activeSession.annotations.find(
    (ann) => ann.startWordIndex === start && ann.endWordIndex === end
  ) || null;
}

/**
 * Cherche si un mot seul appartient à une annotation multi-mots déjà sauvegardée
 * (pratique : 1 tap sur un mot déjà surligné rouvre directement l'annotation entière !).
 */
function findAnnotationContainingWord(wi) {
  return activeSession.annotations.find(
    (ann) => wi >= ann.startWordIndex && wi <= ann.endWordIndex
  ) || null;
}

/**
 * Cherche si une plage est déjà en file d'attente hors-ligne.
 */
function findMatchingQueueItem(start, end) {
  return activeSession.queueItems.find(
    (q) => q.startWordIndex === start && q.endWordIndex === end
  ) || null;
}

/**
 * Mécanique Tap-to-Select :
 * - 1 tap sur un mot : sélectionne le mot et lance la traduction contextuelle EN -> FR
 * - 2e tap dans la même phrase : étend la sélection à toute l'expression entre A et B
 * - Tap sur un mot déjà sélectionné : annule la sélection.
 */
async function handleWordTap(wi, si) {
  if (!activeSession) return;
  const prev = activeSession.selection;

  let start = wi;
  let end = wi;
  let anchor = wi;

  if (prev && prev.sentenceIndex === si) {
    // Tap sur un mot déjà dans la sélection active -> annule la sélection
    if (wi >= prev.start && wi <= prev.end) {
      clearSelection();
      return;
    }
    // Tap sur un second mot dans la même phrase -> étend l'expression de A à B
    anchor = prev.anchor;
    start = Math.min(anchor, wi);
    end = Math.max(anchor, wi);
  } else {
    // Nouvelle sélection : si le mot tapé fait déjà partie d'une expression sauvegardée,
    // sélectionner l'expression sauvegardée complète pour pouvoir la consulter/supprimer d'un coup
    const existingSpan = findAnnotationContainingWord(wi);
    if (existingSpan && existingSpan.sentenceIndex === si) {
      start = existingSpan.startWordIndex;
      end = existingSpan.endWordIndex;
      anchor = wi;
    }
  }

  const expression = extractExpressionByRange(activeSession.article.blocks, start, end);
  const sentence = activeSession.article.sentences[si] || expression;

  const existingAnn = findMatchingAnnotation(start, end);
  const existingQueue = findMatchingQueueItem(start, end);

  if (existingAnn) {
    activeSession.selection = {
      start,
      end,
      anchor,
      sentenceIndex: si,
      expression: existingAnn.expression,
      sentence: existingAnn.sentence,
      category: existingAnn.category || 'vocab',
      status: 'ready',
      savedId: existingAnn.id,
      queuedId: null,
      result: {
        traduction_fr: existingAnn.translationFr,
        forme_canonique: existingAnn.canonicalForm,
        nuance: existingAnn.nuance,
        providerLabel: 'Sauvegardée',
        isFallback: false
      },
      error: ''
    };
    applyHighlightsAndSelection();
    renderDockPanel();
    return;
  }

  if (existingQueue) {
    activeSession.selection = {
      start,
      end,
      anchor,
      sentenceIndex: si,
      expression: existingQueue.expression,
      sentence: existingQueue.sentence,
      category: existingQueue.category || 'vocab',
      status: 'queued',
      savedId: null,
      queuedId: existingQueue.id,
      result: null,
      error: ''
    };
    applyHighlightsAndSelection();
    renderDockPanel();
    return;
  }

  // Lancer la traduction contextuelle EN -> FR
  const reqId = ++activeSession.requestSeq;
  activeSession.selection = {
    start,
    end,
    anchor,
    sentenceIndex: si,
    expression,
    sentence,
    category: activeSession.defaultCategory,
    status: 'loading',
    savedId: null,
    queuedId: null,
    result: null,
    error: ''
  };

  applyHighlightsAndSelection();
  renderDockPanel();

  const settings = loadSettings();
  const res = await translateExpression({ expression, sentence, settings });

  // Ignorer si l'utilisateur a entre-temps tapé ailleurs ou quitté la lecture
  if (!activeSession || activeSession.requestSeq !== reqId || !activeSession.selection) {
    return;
  }

  if (res.offline) {
    activeSession.selection.status = 'offline';
    activeSession.selection.error = res.error || 'Hors connexion : mettez l’expression en file d’attente.';
  } else if (res.error) {
    activeSession.selection.status = 'error';
    activeSession.selection.error = res.error;
  } else {
    activeSession.selection.status = 'ready';
    activeSession.selection.result = res;
  }

  renderDockPanel();
}

/**
 * Annule la sélection active et remet le bandeau au repos.
 */
function clearSelection() {
  if (!activeSession) return;
  activeSession.requestSeq += 1;
  activeSession.selection = null;
  applyHighlightsAndSelection();
  renderDockPanel();
}

/**
 * Rendu du bandeau inférieur fixe de traduction (hauteur strictement constante).
 */
function renderDockPanel() {
  if (!activeSession) return;
  const panel = activeSession.container.querySelector('#dock-translation-panel');
  if (!panel) return;

  const { selection, queueItems } = activeSession;

  // État repos : aucune expression sélectionnée
  if (!selection) {
    const queueCount = queueItems.length;
    panel.innerHTML = `
      <div class="dock-idle">
        <div class="dock-idle-copy">
          <div class="dock-idle-title">Traduction contextuelle Anglais → Français</div>
          <div class="dock-idle-hint">
            1 tap sur un mot pour traduire · 2e tap dans la même phrase pour étendre (phrasal verbs, idiomes) · Bords gauche/droite pour tourner la page.
          </div>
        </div>
        ${queueCount > 0 ? `
          <button type="button" class="btn btn-accent-coral btn-sm" id="dock-process-queue-btn">
            Traduire la file (${queueCount})
          </button>
        ` : ''}
      </div>
    `;

    const qBtn = panel.querySelector('#dock-process-queue-btn');
    if (qBtn) {
      qBtn.onclick = async () => {
        await activeSession.ctx.runOfflineQueue();
        await reloadSessionAnnotations();
      };
    }
    return;
  }

  // État actif : expression sélectionnée
  const res = selection.result;
  const showCanonical =
    res?.forme_canonique &&
    res.forme_canonique.toLowerCase() !== selection.expression.toLowerCase();

  let translationLine = '';
  let nuanceLine = '';
  let providerTag = '';

  if (selection.status === 'loading') {
    translationLine = 'Traduction contextuelle en cours…';
    nuanceLine = 'Analyse de la phrase journalistique (EN → FR)';
  } else if (selection.status === 'offline') {
    translationLine = 'Hors connexion — traduction différée disponible';
    nuanceLine = selection.error;
    providerTag = 'Hors-ligne';
  } else if (selection.status === 'queued') {
    translationLine = 'En file d’attente hors-ligne';
    nuanceLine = 'L’expression et sa phrase complète seront traduites dès le retour du réseau.';
    providerTag = 'En file';
  } else if (selection.status === 'error') {
    translationLine = 'Traduction impossible pour le moment';
    nuanceLine = selection.error;
    providerTag = 'Erreur';
  } else if (res) {
    translationLine = res.traduction_fr;
    nuanceLine = res.nuance || 'Contexte vérifié sur la phrase complète';
    if (res.isFallback) {
      providerTag = 'Secours MyMemory (sans clé)';
    } else if (res.providerLabel) {
      providerTag = res.providerLabel;
    }
  }

  // Bouton d'action principal selon l'état
  let primaryActionHtml = '';
  if (selection.savedId) {
    primaryActionHtml = `<button type="button" class="btn btn-danger btn-sm" id="dock-delete-btn">Supprimer</button>`;
  } else if (selection.queuedId) {
    primaryActionHtml = `<button type="button" class="btn btn-danger btn-sm" id="dock-unqueue-btn">Retirer file</button>`;
  } else if (selection.status === 'offline' || selection.status === 'error') {
    primaryActionHtml = `<button type="button" class="btn btn-accent-coral btn-sm" id="dock-queue-btn">Mettre en file d’attente</button>`;
  } else if (selection.status === 'ready') {
    primaryActionHtml = `<button type="button" class="btn btn-primary btn-sm" id="dock-save-btn">+ Sauvegarder</button>`;
  } else {
    primaryActionHtml = `<button type="button" class="btn btn-sm" disabled>Patientez…</button>`;
  }

  panel.innerHTML = `
    <div class="dock-active">
      <div class="dock-result-col">
        <div class="dock-expr-row">
          <span class="dock-expr" title="${escapeHtml(selection.expression)}">${escapeHtml(selection.expression)}</span>
          ${showCanonical ? `<span class="dock-canonical">${escapeHtml(res.forme_canonique)}</span>` : ''}
        </div>
        <div class="dock-translation" title="${escapeHtml(translationLine)}">${escapeHtml(translationLine)}</div>
        <div class="dock-nuance-row">
          ${providerTag ? `<span class="dock-provider-tag">${escapeHtml(providerTag)}</span>` : ''}
          <span class="dock-nuance" title="${escapeHtml(nuanceLine)}">${escapeHtml(nuanceLine)}</span>
        </div>
      </div>

      <div class="dock-actions-col">
        <div class="dock-cat-row" role="group" aria-label="Catégorie de surlignage">
          ${Object.values(CATEGORIES).map((cat) => `
            <button
              type="button"
              class="cat-btn ${selection.category === cat.id ? 'is-active' : ''}"
              data-cat="${cat.id}"
              title="${escapeHtml(cat.description)}"
            >${escapeHtml(cat.shortLabel)}</button>
          `).join('')}
        </div>
        <div class="dock-btn-row">
          ${primaryActionHtml}
          <button type="button" class="btn btn-compact" id="dock-close-btn" aria-label="Annuler la sélection">×</button>
        </div>
      </div>
    </div>
  `;

  // Changement de catégorie/couleur
  panel.querySelectorAll('.cat-btn').forEach((btn) => {
    btn.onclick = async () => {
      const nextCat = btn.dataset.cat;
      selection.category = nextCat;
      activeSession.defaultCategory = nextCat;
      saveSettings({ defaultCategory: nextCat });

      // Si déjà sauvegardée, mettre immédiatement à jour la catégorie dans IndexedDB
      if (selection.savedId) {
        const idx = activeSession.annotations.findIndex((a) => a.id === selection.savedId);
        if (idx !== -1) {
          activeSession.annotations[idx] = await saveAnnotation({
            ...activeSession.annotations[idx],
            category: nextCat
          });
          applyHighlightsAndSelection();
        }
      }
      renderDockPanel();
    };
  });

  // Sauvegarder l'annotation
  const saveBtn = panel.querySelector('#dock-save-btn');
  if (saveBtn) {
    saveBtn.onclick = async () => {
      const { article } = activeSession;
      const saved = await saveAnnotation({
        id: createId('ann'),
        articleId: article.id,
        articleTitle: article.title,
        source: article.source,
        expression: selection.expression,
        canonicalForm: selection.result?.forme_canonique || selection.expression,
        translationFr: selection.result?.traduction_fr || '',
        nuance: selection.result?.nuance || '',
        sentence: selection.sentence,
        startWordIndex: selection.start,
        endWordIndex: selection.end,
        sentenceIndex: selection.sentenceIndex,
        category: selection.category
      });

      activeSession.annotations.push(saved);
      selection.savedId = saved.id;
      await activeSession.ctx.refreshGlobalCounters();
      applyHighlightsAndSelection();
      renderDockPanel();
    };
  }

  // Supprimer une annotation déjà sauvegardée
  const delBtn = panel.querySelector('#dock-delete-btn');
  if (delBtn) {
    delBtn.onclick = async () => {
      await deleteAnnotation(selection.savedId);
      activeSession.annotations = activeSession.annotations.filter((a) => a.id !== selection.savedId);
      selection.savedId = null;
      await activeSession.ctx.refreshGlobalCounters();
      applyHighlightsAndSelection();
      renderDockPanel();
    };
  }

  // Mettre en file d'attente hors-ligne
  const queueBtn = panel.querySelector('#dock-queue-btn');
  if (queueBtn) {
    queueBtn.onclick = async () => {
      const { article } = activeSession;
      const queued = await saveQueueItem({
        id: createId('q'),
        articleId: article.id,
        articleTitle: article.title,
        source: article.source,
        expression: selection.expression,
        sentence: selection.sentence,
        startWordIndex: selection.start,
        endWordIndex: selection.end,
        sentenceIndex: selection.sentenceIndex,
        category: selection.category,
        status: 'pending'
      });

      activeSession.queueItems.push(queued);
      selection.queuedId = queued.id;
      selection.status = 'queued';
      await activeSession.ctx.refreshGlobalCounters();
      applyHighlightsAndSelection();
      renderDockPanel();
    };
  }

  // Retirer de la file d'attente
  const unqueueBtn = panel.querySelector('#dock-unqueue-btn');
  if (unqueueBtn) {
    unqueueBtn.onclick = async () => {
      await deleteQueueItem(selection.queuedId);
      activeSession.queueItems = activeSession.queueItems.filter((q) => q.id !== selection.queuedId);
      selection.queuedId = null;
      selection.status = 'offline';
      await activeSession.ctx.refreshGlobalCounters();
      applyHighlightsAndSelection();
      renderDockPanel();
    };
  }

  // Annuler la sélection
  const closeBtn = panel.querySelector('#dock-close-btn');
  if (closeBtn) {
    closeBtn.onclick = clearSelection;
  }
}

/**
 * Recharge les annotations et la file de l'article courant après traitement de la file.
 */
async function reloadSessionAnnotations() {
  if (!activeSession) return;
  const [annotations, queueItems] = await Promise.all([
    getAnnotationsByArticle(activeSession.article.id),
    getQueueItemsByArticle(activeSession.article.id)
  ]);
  activeSession.annotations = annotations;
  activeSession.queueItems = queueItems;
  applyHighlightsAndSelection();
  renderDockPanel();
}

/**
 * Tiroir de réglages typographiques rapides (taille, interligne, marges, mode N&B).
 */
function renderTypoDrawer() {
  if (!activeSession) return;
  const drawer = activeSession.container.querySelector('#reader-typo-drawer');
  const toggleBtn = activeSession.container.querySelector('#reader-typo-btn');
  if (!drawer) return;

  drawer.hidden = !activeSession.typoOpen;
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(activeSession.typoOpen));
  if (!activeSession.typoOpen) return;

  const settings = loadSettings();

  drawer.innerHTML = `
    <div class="typo-row">
      <span class="typo-label">Taille du texte</span>
      <div class="typo-controls">
        <button type="button" class="typo-seg-btn" id="typo-font-dec" aria-label="Réduire la police">A−</button>
        <span class="typo-value">${settings.fontSize}px</span>
        <button type="button" class="typo-seg-btn" id="typo-font-inc" aria-label="Agrandir la police">A+</button>
      </div>
    </div>

    <div class="typo-row">
      <span class="typo-label">Interligne</span>
      <div class="typo-controls">
        <button type="button" class="typo-seg-btn" id="typo-lh-dec" aria-label="Réduire l'interligne">−</button>
        <span class="typo-value">${Number(settings.lineHeight).toFixed(2)}</span>
        <button type="button" class="typo-seg-btn" id="typo-lh-inc" aria-label="Augmenter l'interligne">+</button>
      </div>
    </div>

    <div class="typo-row">
      <span class="typo-label">Marges</span>
      <div class="typo-controls">
        ${Object.values(MARGIN_PRESETS).map((m) => `
          <button
            type="button"
            class="typo-seg-btn ${settings.marginPreset === m.id ? 'is-active' : ''}"
            data-margin-preset="${m.id}"
          >${escapeHtml(m.label)}</button>
        `).join('')}
      </div>
    </div>

    <div class="typo-row">
      <span class="typo-label">Affichage E-Ink</span>
      <div class="typo-controls">
        <button type="button" class="typo-seg-btn ${settings.theme === 'color' ? 'is-active' : ''}" data-theme-mode="color">Kaleido 3</button>
        <button type="button" class="typo-seg-btn ${settings.theme === 'bw' ? 'is-active' : ''}" data-theme-mode="bw">N&amp;B pur</button>
      </div>
    </div>
  `;

  drawer.querySelector('#typo-font-dec').onclick = () => {
    saveSettings({ fontSize: Math.max(16, settings.fontSize - 1) });
    renderTypoDrawer();
    repaginateKeepingPosition();
  };

  drawer.querySelector('#typo-font-inc').onclick = () => {
    saveSettings({ fontSize: Math.min(30, settings.fontSize + 1) });
    renderTypoDrawer();
    repaginateKeepingPosition();
  };

  drawer.querySelector('#typo-lh-dec').onclick = () => {
    const next = Math.max(1.4, Math.round((settings.lineHeight - 0.1) * 100) / 100);
    saveSettings({ lineHeight: next });
    renderTypoDrawer();
    repaginateKeepingPosition();
  };

  drawer.querySelector('#typo-lh-inc').onclick = () => {
    const next = Math.min(2.0, Math.round((settings.lineHeight + 0.1) * 100) / 100);
    saveSettings({ lineHeight: next });
    renderTypoDrawer();
    repaginateKeepingPosition();
  };

  drawer.querySelectorAll('[data-margin-preset]').forEach((btn) => {
    btn.onclick = () => {
      saveSettings({ marginPreset: btn.dataset.marginPreset });
      renderTypoDrawer();
      repaginateKeepingPosition();
    };
  });

  drawer.querySelectorAll('[data-theme-mode]').forEach((btn) => {
    btn.onclick = () => {
      saveSettings({ theme: btn.dataset.themeMode });
      renderTypoDrawer();
    };
  });
}

/**
 * Écoute clavier, boutons volume BOOX et changement d'orientation / redimensionnement.
 */
function bindGlobalReaderEvents() {
  keyHandler = (event) => {
    if (!activeSession) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === 'VolumeDown') {
      event.preventDefault();
      goToPage(activeSession.currentPageIndex + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp' || event.key === 'VolumeUp') {
      event.preventDefault();
      goToPage(activeSession.currentPageIndex - 1);
    } else if (event.key === 'Escape') {
      if (activeSession.typoOpen) {
        activeSession.typoOpen = false;
        renderTypoDrawer();
      } else if (activeSession.selection) {
        clearSelection();
      }
    }
  };

  resizeHandler = () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!activeSession) return;
      // Réappliquer les marges adaptées à la largeur courante puis repaginer
      saveSettings({});
      repaginateKeepingPosition();
    }, 120);
  };

  window.addEventListener('keydown', keyHandler);
  window.addEventListener('resize', resizeHandler);
  window.addEventListener('orientationchange', resizeHandler);
}
