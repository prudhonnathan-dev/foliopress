/**
 * FolioPress — Vue Lecture Paginée (Zéro Scroll), Mode Bilingue EN/FR,
 * Détection automatique d'idiomes / phrasal verbs / tournures & Tap-to-Select.
 * - Bascule instantanée EN | EN+FR | FR
 * - Repère automatiquement les idiomes, phrasal verbs et tournures journalistiques dans tout article
 * - Tap sur un repère -> sélectionne toute l'expression et affiche sa traduction idiomatique + catégorie
 * - Changer Vocab. / Idiome / Tournure colore instantanément la sélection dans l'article + boutons ← / → pour étendre.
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
import { detectPressExpressions } from '../idioms.js';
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
import {
  translateBatchToFrench,
  translateExpression,
  translateParagraphToFrench
} from '../translator.js';

let activeSession = null;
let keyHandler = null;
let resizeHandler = null;
let resizeTimer = null;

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
 * Construit un index rapide wordIndex -> sentenceIndex pour l'extension ← / → dans la même phrase.
 */
function buildWordSentenceMap(article) {
  const map = new Map();
  for (const block of (article.blocks || [])) {
    for (const tok of (block.tokens || [])) {
      if (tok.kind === 'word') {
        map.set(tok.wi, tok.si);
      }
    }
  }
  return map;
}

export async function renderReaderView(container, articleId, ctx, options = {}) {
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
  const initialLangMode = options.langMode || 'en';
  const suggestedExpressions = detectPressExpressions(article);

  activeSession = {
    container,
    ctx,
    article,
    annotations,
    queueItems,
    suggestedExpressions,
    wordSentenceMap: buildWordSentenceMap(article),
    pages: [],
    currentPageIndex: 0,
    anchorWordIndex: article.lastWordIndex || 0,
    langMode: initialLangMode,
    showPressHints: settings.showPressHints !== false,
    translatingArticle: false,
    articleTranslateStatus: '',
    typoOpen: false,
    selection: null,
    requestSeq: 0,
    defaultCategory: settings.defaultCategory || 'vocab'
  };

  buildReaderShell();
  repaginateKeepingPosition(article.lastWordIndex || 0);
  bindGlobalReaderEvents();

  if (initialLangMode !== 'en') {
    await ensureArticleFrenchTranslations();
  }
}

function buildReaderShell() {
  const { container, article, annotations, langMode } = activeSession;
  const tint = getSourceTintClass(article.source);

  container.innerHTML = `
    <div class="reader-root">
      <header class="reader-topbar">
        <div class="reader-topbar-left">
          <button type="button" class="btn btn-sm" id="reader-back-btn">← Retour</button>
        </div>

        <div class="reader-topbar-center">
          <span class="source-pill ${tint}">${escapeHtml(article.source || 'Presse')}</span>
          <span class="reader-topbar-title">${escapeHtml(article.title)}</span>
        </div>

        <div class="reader-topbar-right">
          <div class="lang-seg" role="group" aria-label="Mode de langue de lecture">
            <button type="button" class="lang-seg-btn ${langMode === 'en' ? 'is-active' : ''}" data-lang-mode="en" title="Anglais original">EN</button>
            <button type="button" class="lang-seg-btn ${langMode === 'bilingual' ? 'is-active' : ''}" data-lang-mode="bilingual" title="Bilingue Anglais + Français">EN+FR</button>
            <button type="button" class="lang-seg-btn ${langMode === 'fr' ? 'is-active' : ''}" data-lang-mode="fr" title="Traduction française">FR</button>
          </div>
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
          <button type="button" class="btn btn-sm" id="reader-prev-btn">← Préc.</button>

          <div class="dock-page-center">
            <span id="reader-page-label" class="dock-page-label">Page 1 / 1</span>
            <div class="reader-progress-track" aria-hidden="true">
              <div id="reader-progress-fill" class="reader-progress-fill" style="width: 0%;"></div>
            </div>
          </div>

          <button type="button" class="btn btn-sm" id="reader-next-btn">Suiv. →</button>
        </div>
      </footer>
    </div>
  `;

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

  container.querySelectorAll('[data-lang-mode]').forEach((btn) => {
    btn.onclick = () => switchLangMode(btn.dataset.langMode);
  });

  container.querySelector('#edge-prev-btn').onclick = () => goToPage(activeSession.currentPageIndex - 1);
  container.querySelector('#edge-next-btn').onclick = () => goToPage(activeSession.currentPageIndex + 1);
  container.querySelector('#reader-prev-btn').onclick = () => goToPage(activeSession.currentPageIndex - 1);
  container.querySelector('#reader-next-btn').onclick = () => goToPage(activeSession.currentPageIndex + 1);

  const pageEl = container.querySelector('#reader-page');
  pageEl.onclick = (event) => {
    if (activeSession.typoOpen) {
      activeSession.typoOpen = false;
      renderTypoDrawer();
      return;
    }

    const actionBtn = event.target.closest('[data-action]');
    if (actionBtn) {
      handleEndCardAction(actionBtn.dataset.action);
      return;
    }

    const wordEl = event.target.closest('.w[data-wi]');
    if (wordEl) {
      const wi = Number(wordEl.dataset.wi);
      const si = Number(wordEl.dataset.si);
      handleWordTap(wi, si);
      return;
    }

    const rect = pageEl.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.28) {
      goToPage(activeSession.currentPageIndex - 1);
    } else if (relX > 0.72) {
      goToPage(activeSession.currentPageIndex + 1);
    }
  };
}

function updateLangSwitchButtons() {
  if (!activeSession) return;
  activeSession.container.querySelectorAll('[data-lang-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.langMode === activeSession.langMode);
    btn.disabled = activeSession.translatingArticle;
  });
}

async function switchLangMode(nextMode) {
  if (!activeSession || activeSession.translatingArticle) return;
  if (activeSession.langMode === nextMode) return;

  activeSession.langMode = nextMode;
  saveSettings({ readerLangMode: nextMode });
  updateLangSwitchButtons();

  if (nextMode === 'en') {
    repaginateKeepingPosition();
    return;
  }

  const blocks = activeSession.article.blocks || [];
  const existingMap = activeSession.article.translationsFr || {};
  const hasAll = blocks.every((b) => Boolean(existingMap[b.blockIndex]));

  if (hasAll && activeSession.article.titleFr) {
    repaginateKeepingPosition();
    return;
  }

  await ensureArticleFrenchTranslations();
}

async function ensureArticleFrenchTranslations() {
  if (!activeSession || activeSession.translatingArticle) return;

  const { article } = activeSession;
  const blocks = article.blocks || [];
  const existingMap = { ...(article.translationsFr || {}) };

  const textsToTranslate = [];
  const keys = [];

  if (!article.titleFr) {
    textsToTranslate.push(article.title);
    keys.push('__TITLE__');
  }

  for (const b of blocks) {
    if (!existingMap[b.blockIndex]) {
      const plain = (b.tokens || []).map((t) => t.text).join('').replace(/\s+/g, ' ').trim();
      if (plain) {
        textsToTranslate.push(plain);
        keys.push(b.blockIndex);
      }
    }
  }

  if (textsToTranslate.length === 0) {
    repaginateKeepingPosition();
    return;
  }

  activeSession.translatingArticle = true;
  activeSession.articleTranslateStatus = `Traduction française de l’article : 0 / ${textsToTranslate.length}…`;
  updateLangSwitchButtons();
  renderDockPanel();

  try {
    const settings = loadSettings();
    const translatedList = await translateBatchToFrench(textsToTranslate, settings, ({ done, total }) => {
      if (!activeSession) return;
      activeSession.articleTranslateStatus = `Traduction française de l’article : ${done} / ${total}…`;
      renderDockPanel();
    });

    if (!activeSession) return;

    let titleFr = article.titleFr || '';
    for (let i = 0; i < keys.length; i += 1) {
      const tr = translatedList[i];
      if (!tr) continue;
      if (keys[i] === '__TITLE__') {
        titleFr = tr;
      } else {
        existingMap[keys[i]] = tr;
      }
    }

    article.titleFr = titleFr;
    article.translationsFr = existingMap;
    await updateArticleProgress(article.id, { titleFr, translationsFr: existingMap });

    activeSession.translatingArticle = false;
    activeSession.articleTranslateStatus = '';
    updateLangSwitchButtons();
    repaginateKeepingPosition();
  } catch (err) {
    if (!activeSession) return;
    activeSession.translatingArticle = false;
    activeSession.articleTranslateStatus = err.message || 'Traduction française indisponible hors-ligne.';
    if (Object.keys(existingMap).length === 0) {
      activeSession.langMode = 'en';
    }
    updateLangSwitchButtons();
    repaginateKeepingPosition();
  }
}

async function handleEndCardAction(action) {
  if (!activeSession) return;
  const { article, ctx } = activeSession;

  if (action === 'open-flashcards') {
    await updateArticleProgress(article.id, { status: 'read', progressPct: 100 });
    ctx.openFlashcards({ articleId: article.id });
    return;
  }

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
    activeSession.annotations.length,
    {
      langMode: activeSession.langMode,
      translationsFr: activeSession.article.translationsFr || {},
      titleFr: activeSession.article.titleFr || ''
    }
  );

  const targetPageIndex = findPageIndexForWord(activeSession.pages, anchor);
  goToPage(targetPageIndex, { persist: false });
}

function goToPage(index, { persist = true } = {}) {
  if (!activeSession || !activeSession.pages.length) return;

  const clamped = Math.max(0, Math.min(activeSession.pages.length - 1, index));
  activeSession.currentPageIndex = clamped;

  const page = activeSession.pages[clamped];
  if (page.startWordIndex !== null) {
    activeSession.anchorWordIndex = page.startWordIndex;
  }

  const pageEl = activeSession.container.querySelector('#reader-page');
  pageEl.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const item of page.items) {
    frag.appendChild(renderPageItemElement(item));
  }
  pageEl.appendChild(frag);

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
 * Applique instantanément :
 * 1. Les repères automatiques d'idiomes et de tournures détectés dans l'article
 * 2. Les surlignages sauvegardés (Vocabulaire, Idiome, Tournure) et en file d'attente
 * 3. La sélection active colorée selon la catégorie courante (Vocab / Idiome / Tournure).
 */
function applyHighlightsAndSelection() {
  if (!activeSession) return;
  const pageEl = activeSession.container.querySelector('#reader-page');
  if (!pageEl) return;

  const { annotations, queueItems, suggestedExpressions, showPressHints, selection } = activeSession;

  pageEl.querySelectorAll('.w, .sep').forEach((el) => {
    el.classList.remove(
      'hl-suggest-idiom', 'hl-suggest-discourse',
      'hl-vocab', 'hl-idiom', 'hl-discourse', 'hl-queued',
      'hl-discourse-start', 'hl-discourse-end',
      'is-selected', 'is-selected-vocab', 'is-selected-idiom', 'is-selected-discourse',
      'is-selected-start', 'is-selected-end'
    );
  });

  const markRange = (start, end, classes, { startClass = '', endClass = '' } = {}) => {
    const classList = Array.isArray(classes) ? classes : [classes];
    const blocks = pageEl.querySelectorAll('.reader-block');
    for (const block of blocks) {
      const children = Array.from(block.children);
      let inside = false;
      for (const child of children) {
        if (child.classList.contains('w')) {
          const wi = Number(child.dataset.wi);
          if (wi >= start && wi <= end) {
            child.classList.add(...classList);
            if (startClass && wi === start) child.classList.add(startClass);
            if (endClass && wi === end) child.classList.add(endClass);
            inside = wi < end;
          } else {
            inside = false;
          }
        } else if (inside && child.classList.contains('sep')) {
          child.classList.add(...classList);
        }
      }
    }
  };

  // 1. Repères automatiques (idiomes / tournures détectés)
  if (showPressHints && Array.isArray(suggestedExpressions)) {
    for (const sug of suggestedExpressions) {
      const cls = sug.category === 'discourse' ? 'hl-suggest-discourse' : 'hl-suggest-idiom';
      markRange(sug.startWordIndex, sug.endWordIndex, cls);
    }
  }

  // 2. Annotations sauvegardées (prioritaires sur les repères)
  for (const ann of annotations) {
    const cat = ann.category || 'vocab';
    markRange(ann.startWordIndex, ann.endWordIndex, `hl-${cat}`, {
      startClass: cat === 'discourse' ? 'hl-discourse-start' : '',
      endClass: cat === 'discourse' ? 'hl-discourse-end' : ''
    });
  }

  // 3. File hors-ligne
  for (const q of queueItems) {
    markRange(q.startWordIndex, q.endWordIndex, 'hl-queued');
  }

  // 4. Sélection active colorée selon la catégorie sélectionnée
  if (selection) {
    const selCat = selection.category || 'vocab';
    markRange(selection.start, selection.end, ['is-selected', `is-selected-${selCat}`], {
      startClass: 'is-selected-start',
      endClass: 'is-selected-end'
    });
  }

  const vocabCountEl = activeSession.container.querySelector('#reader-vocab-count');
  if (vocabCountEl) vocabCountEl.textContent = String(annotations.length);

  const endVocabEl = pageEl.querySelector('[data-end-vocab-count]');
  if (endVocabEl) endVocabEl.textContent = String(annotations.length);
}

function findMatchingAnnotation(start, end) {
  return activeSession.annotations.find(
    (ann) => ann.startWordIndex === start && ann.endWordIndex === end
  ) || null;
}

function findAnnotationContainingWord(wi) {
  return activeSession.annotations.find(
    (ann) => wi >= ann.startWordIndex && wi <= ann.endWordIndex
  ) || null;
}

function findSuggestedContainingWord(wi) {
  if (!activeSession.showPressHints || !Array.isArray(activeSession.suggestedExpressions)) return null;
  return activeSession.suggestedExpressions.find(
    (sug) => wi >= sug.startWordIndex && wi <= sug.endWordIndex
  ) || null;
}

function findMatchingQueueItem(start, end) {
  return activeSession.queueItems.find(
    (q) => q.startWordIndex === start && q.endWordIndex === end
  ) || null;
}

/**
 * Sélectionne une plage exacte [start..end] dans la phrase `si` et lance sa traduction contextuelle.
 */
async function selectRangeAndTranslate(start, end, anchor, si, forcedCategory = null) {
  if (!activeSession) return;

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
      sentenceFr: '',
      loadingSentenceFr: false,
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
      sentenceFr: '',
      loadingSentenceFr: false,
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

  // Par défaut, si multi-mots non reconnu ailleurs -> suggérer 'idiom', sinon catégorie choisie
  const wordSpanCount = end - start + 1;
  const initialCategory = forcedCategory || (wordSpanCount >= 2 ? 'idiom' : activeSession.defaultCategory);

  const reqId = ++activeSession.requestSeq;
  activeSession.selection = {
    start,
    end,
    anchor,
    sentenceIndex: si,
    expression,
    sentence,
    sentenceFr: '',
    loadingSentenceFr: false,
    category: initialCategory,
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
    // Si le lexique intégré a reconnu un idiome ou une tournure exacte, appliquer automatiquement sa catégorie
    if (res.category && !forcedCategory) {
      activeSession.selection.category = res.category;
      applyHighlightsAndSelection();
    }
  }

  renderDockPanel();
}

async function handleWordTap(wi, si) {
  if (!activeSession) return;
  const prev = activeSession.selection;

  let start = wi;
  let end = wi;
  let anchor = wi;
  let forcedCategory = null;

  if (prev && prev.sentenceIndex === si) {
    if (wi >= prev.start && wi <= prev.end) {
      clearSelection();
      return;
    }
    anchor = prev.anchor;
    start = Math.min(anchor, wi);
    end = Math.max(anchor, wi);
  } else {
    const existingSpan = findAnnotationContainingWord(wi);
    if (existingSpan && existingSpan.sentenceIndex === si) {
      start = existingSpan.startWordIndex;
      end = existingSpan.endWordIndex;
      anchor = wi;
      forcedCategory = existingSpan.category || null;
    } else {
      // Si le mot tapé appartient à un idiome ou une tournure détectés, sélectionner l'expression complète !
      const suggested = findSuggestedContainingWord(wi);
      if (suggested && suggested.sentenceIndex === si) {
        start = suggested.startWordIndex;
        end = suggested.endWordIndex;
        anchor = start;
        forcedCategory = suggested.category;
      }
    }
  }

  await selectRangeAndTranslate(start, end, anchor, si, forcedCategory);
}

/**
 * Étend la sélection active d'un mot vers la gauche ou la droite dans la même phrase
 * (ultra pratique sur tablette tactile pour capturer n'importe quel idiome ou tournure).
 */
async function expandSelectionByOne(direction) {
  if (!activeSession || !activeSession.selection) return;
  const sel = activeSession.selection;
  const nextWi = direction < 0 ? sel.start - 1 : sel.end + 1;
  if (activeSession.wordSentenceMap.get(nextWi) !== sel.sentenceIndex) {
    return;
  }
  const nextStart = direction < 0 ? nextWi : sel.start;
  const nextEnd = direction > 0 ? nextWi : sel.end;
  await selectRangeAndTranslate(nextStart, nextEnd, sel.anchor, sel.sentenceIndex, null);
}

function clearSelection() {
  if (!activeSession) return;
  activeSession.requestSeq += 1;
  activeSession.selection = null;
  applyHighlightsAndSelection();
  renderDockPanel();
}

function renderDockPanel() {
  if (!activeSession) return;
  const panel = activeSession.container.querySelector('#dock-translation-panel');
  if (!panel) return;

  const { selection, queueItems, translatingArticle, articleTranslateStatus, langMode, suggestedExpressions, showPressHints } = activeSession;

  if (translatingArticle) {
    panel.innerHTML = `
      <div class="dock-idle">
        <div class="dock-idle-copy">
          <div class="dock-idle-title">[ ${escapeHtml(articleTranslateStatus || 'Traduction française en cours…')} ]</div>
          <div class="dock-idle-hint">Les paragraphes traduits sont mis en cache localement pour rester lisibles hors-ligne.</div>
        </div>
      </div>
    `;
    return;
  }

  if (!selection) {
    const queueCount = queueItems.length;
    const hintCount = showPressHints ? (suggestedExpressions?.length || 0) : 0;
    const modeHint = langMode === 'fr'
      ? 'Mode Français intégral · Basculez sur « EN » ou « EN+FR » en haut pour annoter et ajouter aux Flashcards.'
      : (hintCount > 0
          ? `${hintCount} idiomes & tournures soulignés dans cet article · 1 tap pour traduire et ajouter aux Flashcards · 2e tap pour étendre.`
          : '1 tap sur un mot pour traduire · 2e tap dans la même phrase pour étendre (idiomes, tournures) · Bouton « EN+FR » en haut.');

    panel.innerHTML = `
      <div class="dock-idle">
        <div class="dock-idle-copy">
          <div class="dock-idle-title">${articleTranslateStatus ? escapeHtml(articleTranslateStatus) : 'Traduction contextuelle EN → FR & Repères presse'}</div>
          <div class="dock-idle-hint">${escapeHtml(modeHint)}</div>
        </div>
        <div style="display:flex; gap:8px; flex-shrink:0; flex-wrap:wrap;">
          ${queueCount > 0 ? `
            <button type="button" class="btn btn-accent-coral btn-sm" id="dock-process-queue-btn">
              Traduire la file (${queueCount})
            </button>
          ` : ''}
          ${langMode === 'en' ? `
            <button type="button" class="btn btn-accent-blue btn-sm" id="dock-quick-bilingual-btn">
              Bilingue EN+FR
            </button>
          ` : ''}
        </div>
      </div>
    `;

    const qBtn = panel.querySelector('#dock-process-queue-btn');
    if (qBtn) {
      qBtn.onclick = async () => {
        await activeSession.ctx.runOfflineQueue();
        await reloadSessionAnnotations();
      };
    }

    const biBtn = panel.querySelector('#dock-quick-bilingual-btn');
    if (biBtn) {
      biBtn.onclick = () => switchLangMode('bilingual');
    }
    return;
  }

  const res = selection.result;
  const showCanonical =
    res?.forme_canonique &&
    res.forme_canonique.toLowerCase() !== selection.expression.toLowerCase();

  const canExpandLeft = activeSession.wordSentenceMap.get(selection.start - 1) === selection.sentenceIndex;
  const canExpandRight = activeSession.wordSentenceMap.get(selection.end + 1) === selection.sentenceIndex;

  let translationLine = '';
  let nuanceLine = '';
  let providerTag = '';

  if (selection.status === 'loading') {
    translationLine = 'Traduction en cours…';
    nuanceLine = 'Analyse de l’expression anglaise (EN → FR)';
  } else if (selection.status === 'offline') {
    translationLine = 'Hors connexion — traduction différée disponible';
    nuanceLine = selection.error;
    providerTag = 'Hors-ligne';
  } else if (selection.status === 'queued') {
    translationLine = 'En file d’attente hors-ligne';
    nuanceLine = 'L’expression et sa phrase complète seront traduites au retour du réseau.';
    providerTag = 'En file';
  } else if (selection.status === 'error') {
    translationLine = 'Traduction indisponible pour le moment';
    nuanceLine = selection.error;
    providerTag = 'Erreur';
  } else if (res) {
    translationLine = res.traduction_fr;
    nuanceLine = selection.sentenceFr
      ? `Phrase FR : « ${selection.sentenceFr} »`
      : (selection.loadingSentenceFr
          ? 'Traduction de la phrase complète en cours…'
          : (res.nuance || 'Touchez « Phrase FR » pour traduire toute la phrase'));
    providerTag = res.providerLabel || '';
  }

  let primaryActionHtml = '';
  if (selection.savedId) {
    primaryActionHtml = `<button type="button" class="btn btn-danger btn-sm" id="dock-delete-btn">Suppr.</button>`;
  } else if (selection.queuedId) {
    primaryActionHtml = `<button type="button" class="btn btn-danger btn-sm" id="dock-unqueue-btn">Retirer</button>`;
  } else if (selection.status === 'offline' || selection.status === 'error') {
    primaryActionHtml = `<button type="button" class="btn btn-accent-coral btn-sm" id="dock-queue-btn">+ File</button>`;
  } else if (selection.status === 'ready') {
    primaryActionHtml = `<button type="button" class="btn btn-primary btn-sm" id="dock-save-btn">+ Sauver</button>`;
  } else {
    primaryActionHtml = `<button type="button" class="btn btn-sm" disabled>…</button>`;
  }

  panel.innerHTML = `
    <div class="dock-active">
      <div class="dock-result-col">
        <div class="dock-expr-row">
          <button type="button" class="dock-expand-btn" id="dock-expand-left" title="Inclure le mot précédent" aria-label="Étendre la sélection à gauche" ${canExpandLeft ? '' : 'disabled'}>←</button>
          <span class="dock-expr">${escapeHtml(selection.expression)}</span>
          <button type="button" class="dock-expand-btn" id="dock-expand-right" title="Inclure le mot suivant" aria-label="Étendre la sélection à droite" ${canExpandRight ? '' : 'disabled'}>→</button>
          ${showCanonical ? `<span class="dock-canonical">${escapeHtml(res.forme_canonique)}</span>` : ''}
          ${providerTag ? `<span class="dock-provider-tag">${escapeHtml(providerTag)}</span>` : ''}
        </div>
        <div class="dock-translation">${escapeHtml(translationLine)}</div>
        <div class="dock-nuance-row">
          <span class="dock-nuance">${escapeHtml(nuanceLine)}</span>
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
            >${selection.category === cat.id ? '✓ ' : ''}${escapeHtml(cat.shortLabel)}</button>
          `).join('')}
        </div>
        <div class="dock-btn-row">
          <button type="button" class="btn btn-accent-blue btn-sm" id="dock-sentence-fr-btn" ${selection.loadingSentenceFr ? 'disabled' : ''}>
            Phrase FR
          </button>
          ${primaryActionHtml}
          <button type="button" class="btn btn-compact" id="dock-close-btn" aria-label="Annuler la sélection">×</button>
        </div>
      </div>
    </div>
  `;

  // Extension rapide d'un mot à gauche / à droite pour capturer facilement idiomes & tournures
  const expLeft = panel.querySelector('#dock-expand-left');
  if (expLeft) expLeft.onclick = () => expandSelectionByOne(-1);

  const expRight = panel.querySelector('#dock-expand-right');
  if (expRight) expRight.onclick = () => expandSelectionByOne(1);

  // Changement de catégorie : met à jour la couleur dans l'article IMMEDIATEMENT + sauvegarde si déjà enregistrée
  panel.querySelectorAll('.cat-btn').forEach((btn) => {
    btn.onclick = async () => {
      const nextCat = btn.dataset.cat;
      selection.category = nextCat;
      activeSession.defaultCategory = nextCat;
      saveSettings({ defaultCategory: nextCat });

      if (selection.savedId) {
        const idx = activeSession.annotations.findIndex((a) => a.id === selection.savedId);
        if (idx !== -1) {
          activeSession.annotations[idx] = await saveAnnotation({
            ...activeSession.annotations[idx],
            category: nextCat
          });
        }
      }
      applyHighlightsAndSelection();
      renderDockPanel();
    };
  });

  const sentenceFrBtn = panel.querySelector('#dock-sentence-fr-btn');
  if (sentenceFrBtn) {
    sentenceFrBtn.onclick = async () => {
      if (!selection || selection.loadingSentenceFr) return;
      selection.loadingSentenceFr = true;
      renderDockPanel();
      try {
        const tr = await translateParagraphToFrench(selection.sentence, loadSettings());
        if (activeSession?.selection === selection) {
          selection.sentenceFr = tr || 'Traduction indisponible.';
        }
      } catch (err) {
        if (activeSession?.selection === selection) {
          selection.sentenceFr = err.message || 'Impossible de traduire la phrase.';
        }
      } finally {
        if (activeSession?.selection === selection) {
          selection.loadingSentenceFr = false;
          renderDockPanel();
        }
      }
    };
  }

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
        category: selection.category,
        reviewBox: 0,
        reviewCount: 0,
        nextReviewAt: 0
      });

      activeSession.annotations.push(saved);
      selection.savedId = saved.id;
      await activeSession.ctx.refreshGlobalCounters();
      applyHighlightsAndSelection();
      renderDockPanel();
    };
  }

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

  const closeBtn = panel.querySelector('#dock-close-btn');
  if (closeBtn) {
    closeBtn.onclick = clearSelection;
  }
}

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
      <span class="typo-label">Repères idiomes &amp; tournures</span>
      <div class="typo-controls">
        <button type="button" class="typo-seg-btn ${activeSession.showPressHints ? 'is-active' : ''}" data-press-hints="on">Actifs</button>
        <button type="button" class="typo-seg-btn ${!activeSession.showPressHints ? 'is-active' : ''}" data-press-hints="off">Masqués</button>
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

  drawer.querySelectorAll('[data-press-hints]').forEach((btn) => {
    btn.onclick = () => {
      const enabled = btn.dataset.pressHints === 'on';
      activeSession.showPressHints = enabled;
      saveSettings({ showPressHints: enabled });
      applyHighlightsAndSelection();
      renderTypoDrawer();
      renderDockPanel();
    };
  });

  drawer.querySelectorAll('[data-theme-mode]').forEach((btn) => {
    btn.onclick = () => {
      saveSettings({ theme: btn.dataset.themeMode });
      renderTypoDrawer();
    };
  });
}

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
      saveSettings({});
      repaginateKeepingPosition();
    }, 120);
  };

  window.addEventListener('keydown', keyHandler);
  window.addEventListener('resize', resizeHandler);
  window.addEventListener('orientationchange', resizeHandler);
}
