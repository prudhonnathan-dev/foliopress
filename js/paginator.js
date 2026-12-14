/**
 * FolioPress — Moteur de pagination DOM réelle (Zéro Scroll, Zéro ligne coupée).
 * Supporte 3 modes d'affichage paginés :
 * - 'en'        : Lecture originale anglaise (mots cliquables Tap-to-Select)
 * - 'bilingual' : Lecture bilingue EN + FR paragraphe par paragraphe (mots anglais toujours cliquables)
 * - 'fr'        : Lecture intégrale en français (même pagination zéro-scroll).
 */

import { escapeHtml, formatDateFr, getSourceTintClass } from './state.js';

/**
 * Découpe un texte français simple en tokens mot/espace pour la pagination exacte ligne-à-ligne.
 */
function tokenizePlainFrench(text) {
  const parts = String(text || '').split(/(\s+)/).filter(Boolean);
  return parts.map((chunk) => ({
    kind: /^\s+$/.test(chunk) ? 'sep' : 'frword',
    text: chunk
  }));
}

/**
 * Regroupe les tokens d'un bloc en grappes insécables (mot + ponctuation collée)
 * séparées uniquement sur les espaces, afin de ne jamais isoler un signe de ponctuation.
 */
function buildBreakableClusters(tokens) {
  const clusters = [];
  let current = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.kind === 'sep' && /^\s+$/.test(tok.text)) {
      if (current.length) {
        clusters.push({ tokens: current, isSpace: false });
        current = [];
      }
      clusters.push({ tokens: [tok], isSpace: true });
    } else if (tok.kind === 'sep' && /\s/.test(tok.text)) {
      const match = tok.text.match(/^(\S+)(\s+)([\s\S]*)$/);
      if (match) {
        if (match[1]) current.push({ ...tok, text: match[1] });
        if (current.length) {
          clusters.push({ tokens: current, isSpace: false });
          current = [];
        }
        clusters.push({ tokens: [{ ...tok, text: match[2] }], isSpace: true });
        if (match[3]) current.push({ ...tok, text: match[3] });
      } else {
        const leadMatch = tok.text.match(/^(\s+)([\s\S]+)$/);
        if (leadMatch) {
          if (current.length) {
            clusters.push({ tokens: current, isSpace: false });
            current = [];
          }
          clusters.push({ tokens: [{ ...tok, text: leadMatch[1] }], isSpace: true });
          current.push({ ...tok, text: leadMatch[2] });
        } else {
          current.push(tok);
        }
      }
    } else {
      current.push(tok);
    }
  }

  if (current.length) {
    clusters.push({ tokens: current, isSpace: false });
  }

  return clusters;
}

/**
 * Construit le nœud DOM d'un élément de page (en-tête, bloc anglais, bloc français ou carte fin).
 */
export function renderPageItemElement(item) {
  if (item.type === 'article-header') {
    const header = document.createElement('header');
    header.className = 'reader-article-header';
    const tint = getSourceTintClass(item.source);
    const metaParts = [];
    if (item.author) metaParts.push(escapeHtml(item.author));
    if (item.createdAt) metaParts.push(formatDateFr(item.createdAt));
    if (item.wordCount) metaParts.push(`${item.wordCount} mots`);

    const isFrOnly = item.langMode === 'fr' && item.titleFr;
    const isBilingual = item.langMode === 'bilingual' && item.titleFr;

    header.innerHTML = `
      <div class="reader-header-meta">
        <span class="source-pill ${tint}">${escapeHtml(item.source || 'Presse anglophone')}</span>
        ${item.langMode === 'bilingual' ? '<span class="badge badge-idiom">Bilingue EN + FR</span>' : ''}
        ${item.langMode === 'fr' ? '<span class="badge badge-vocab">Traduction FR</span>' : ''}
        ${item.status === 'read' ? '<span class="badge badge-discourse">Lu</span>' : ''}
      </div>
      <h1 class="reader-h1">${escapeHtml(isFrOnly ? item.titleFr : item.title)}</h1>
      ${isBilingual ? `<p class="reader-h1-fr">${escapeHtml(item.titleFr)}</p>` : ''}
      ${isFrOnly ? `<p class="reader-h1-orig">${escapeHtml(item.title)}</p>` : ''}
      ${metaParts.length ? `<p class="reader-byline">${metaParts.join(' · ')}</p>` : ''}
    `;
    return header;
  }

  if (item.type === 'end-card') {
    const card = document.createElement('aside');
    card.className = 'reader-end-card';
    card.innerHTML = `
      <h2 class="reader-end-card-title">Fin de l’article</h2>
      <p class="reader-end-card-sub">
        Vous avez atteint la dernière page. Révisez vos mots, idiomes et tournures en Flashcards ou consultez votre bilan.
      </p>
      <div class="reader-end-actions">
        <button type="button" class="btn btn-primary" data-action="open-flashcards">
          Réviser en Flashcards (<span data-end-vocab-count>${item.annotationCount ?? 0}</span>)
        </button>
        <button type="button" class="btn btn-accent-yellow" data-action="open-summary">
          Voir le bilan &amp; PDF
        </button>
        <button type="button" class="btn" data-action="mark-read-back">
          Marquer lu &amp; Retour
        </button>
      </div>
    `;
    return card;
  }

  if (item.type === 'fr-block') {
    const el = document.createElement('p');
    el.className = `reader-block reader-block-fr reader-block-fr-${item.originalType || 'p'}`;
    if (item.continuedAfter) el.classList.add('is-continued-after');
    if (item.continuedBefore) el.classList.add('is-continued-before');
    if (item.isFrOnly) el.classList.add('is-fr-only');

    el.textContent = item.tokens.map((t) => t.text).join('');
    return el;
  }

  const tagMap = {
    h2: 'h2',
    h3: 'h3',
    blockquote: 'blockquote',
    li: 'p',
    p: 'p'
  };
  const el = document.createElement(tagMap[item.type] || 'p');
  el.className = `reader-block reader-block-${item.type || 'p'}`;
  if (item.continuedAfter) el.classList.add('is-continued-after');
  if (item.continuedBefore) el.classList.add('is-continued-before');
  if (item.hasFrFollowing) el.classList.add('has-fr-following');

  const frag = document.createDocumentFragment();
  for (const tok of item.tokens) {
    const span = document.createElement('span');
    if (tok.kind === 'word') {
      span.className = 'w';
      span.dataset.wi = String(tok.wi);
      span.dataset.si = String(tok.si);
    } else {
      span.className = 'sep';
      if (tok.si !== undefined) span.dataset.si = String(tok.si);
    }
    span.textContent = tok.text;
    frag.appendChild(span);
  }
  el.appendChild(frag);
  return el;
}

/**
 * Calcule les bornes [startWordIndex, endWordIndex] d'une page finalisée.
 */
function computeWordBounds(items) {
  let startWordIndex = null;
  let endWordIndex = null;

  for (const item of items) {
    if (item.anchorStartWordIndex != null) {
      if (startWordIndex === null) startWordIndex = item.anchorStartWordIndex;
      endWordIndex = item.anchorEndWordIndex ?? item.anchorStartWordIndex;
    }
    if (!item.tokens) continue;
    for (const tok of item.tokens) {
      if (tok.kind === 'word') {
        if (startWordIndex === null) startWordIndex = tok.wi;
        endWordIndex = tok.wi;
      }
    }
  }
  return { startWordIndex, endWordIndex };
}

/**
 * Calcule le premier et dernier wordIndex d'un bloc anglais pour préserver la position
 * même lors du basculement EN <-> Bilingue <-> FR.
 */
function getBlockWordRange(block) {
  let first = null;
  let last = null;
  for (const tok of block.tokens || []) {
    if (tok.kind === 'word') {
      if (first === null) first = tok.wi;
      last = tok.wi;
    }
  }
  return { first, last };
}

/**
 * Paginateur principal : découpe un article en pages fixes exactement ajustées
 * à la hauteur disponible de `stageEl` sans jamais couper une ligne en deux.
 */
export function paginateArticle(article, stageEl, annotationCount = 0, options = {}) {
  const {
    langMode = 'en',          // 'en' | 'bilingual' | 'fr'
    translationsFr = {},      // { [blockIndex]: "Texte traduit en français" }
    titleFr = ''
  } = options;

  const stageRect = stageEl.getBoundingClientRect();
  const stageWidth = Math.max(280, Math.floor(stageRect.width));
  const stageHeight = Math.max(180, Math.floor(stageRect.height));

  const sandbox = document.createElement('div');
  sandbox.className = 'paginator-sandbox';
  sandbox.style.width = `${Math.min(stageWidth, 860)}px`;
  document.body.appendChild(sandbox);

  const computed = window.getComputedStyle(sandbox);
  const padBottom = parseFloat(computed.paddingBottom) || 0;
  const lineHeightPx = parseFloat(computed.lineHeight) || 34;

  const maxHeight = Math.max(120, stageHeight - 6);
  const contentMaxBottomOffset = maxHeight - padBottom;

  // Construction de la file des blocs selon le mode de langue (EN / Bilingue / FR)
  const queue = [
    {
      type: 'article-header',
      title: article.title,
      titleFr: titleFr || article.titleFr || '',
      source: article.source,
      author: article.author,
      createdAt: article.createdAt,
      wordCount: article.wordCount,
      status: article.status,
      langMode
    }
  ];

  for (const b of (article.blocks || [])) {
    const frText = translationsFr[b.blockIndex] || '';
    const { first, last } = getBlockWordRange(b);

    if (langMode === 'fr' && frText) {
      queue.push({
        type: 'fr-block',
        blockIndex: b.blockIndex,
        originalType: b.type,
        tokens: tokenizePlainFrench(frText),
        isFrOnly: true,
        anchorStartWordIndex: first,
        anchorEndWordIndex: last,
        continuedBefore: false,
        continuedAfter: false
      });
    } else {
      const hasFrFollowing = langMode === 'bilingual' && Boolean(frText);
      queue.push({
        type: b.type,
        blockIndex: b.blockIndex,
        tokens: b.tokens,
        hasFrFollowing,
        continuedBefore: false,
        continuedAfter: false
      });
      if (hasFrFollowing) {
        queue.push({
          type: 'fr-block',
          blockIndex: b.blockIndex,
          originalType: b.type,
          tokens: tokenizePlainFrench(frText),
          isFrOnly: false,
          anchorStartWordIndex: first,
          anchorEndWordIndex: last,
          continuedBefore: false,
          continuedAfter: false
        });
      }
    }
  }

  queue.push({
    type: 'end-card',
    annotationCount
  });

  const pages = [];
  let currentItems = [];

  const finalizePage = () => {
    if (!currentItems.length) return;
    const { startWordIndex, endWordIndex } = computeWordBounds(currentItems);
    pages.push({
      pageIndex: pages.length,
      items: currentItems,
      startWordIndex,
      endWordIndex
    });
    currentItems = [];
    sandbox.innerHTML = '';
  };

  let cursor = 0;
  let guardCounter = 0;
  const MAX_ITERATIONS = 14000;

  while (cursor < queue.length && guardCounter < MAX_ITERATIONS) {
    guardCounter += 1;
    const item = queue[cursor];
    const el = renderPageItemElement(item);
    sandbox.appendChild(el);

    const fitsCompletely = sandbox.scrollHeight <= maxHeight;

    if (fitsCompletely) {
      if (
        (item.type === 'h2' || item.type === 'h3') &&
        currentItems.length > 0 &&
        sandbox.scrollHeight > maxHeight - lineHeightPx * 2.1
      ) {
        sandbox.removeChild(el);
        finalizePage();
        continue;
      }

      currentItems.push(item);
      cursor += 1;
      continue;
    }

    const isSplittable =
      item.tokens &&
      item.tokens.length > 1 &&
      (item.type === 'p' || item.type === 'blockquote' || item.type === 'li' || item.type === 'fr-block');

    if (!isSplittable) {
      if (currentItems.length > 0) {
        sandbox.removeChild(el);
        finalizePage();
        continue;
      }
      currentItems.push(item);
      cursor += 1;
      finalizePage();
      continue;
    }

    const clusters = buildBreakableClusters(item.tokens);
    sandbox.removeChild(el);

    const probeEl = document.createElement(item.type === 'blockquote' ? 'blockquote' : 'p');
    if (item.type === 'fr-block') {
      probeEl.className = `reader-block reader-block-fr reader-block-fr-${item.originalType || 'p'} is-continued-after`;
      if (item.isFrOnly) probeEl.classList.add('is-fr-only');
    } else {
      probeEl.className = `reader-block reader-block-${item.type} is-continued-after`;
    }
    if (item.continuedBefore) probeEl.classList.add('is-continued-before');

    const clusterSpans = clusters.map((cluster) => {
      const wrap = document.createElement('span');
      wrap.textContent = cluster.tokens.map((t) => t.text).join('');
      probeEl.appendChild(wrap);
      return wrap;
    });

    sandbox.appendChild(probeEl);
    const sandboxTop = sandbox.getBoundingClientRect().top;
    const allowedBottom = sandboxTop + contentMaxBottomOffset;

    let splitClusterCount = 0;
    for (let ci = 0; ci < clusterSpans.length; ci += 1) {
      if (clusters[ci].isSpace) continue;
      const rect = clusterSpans[ci].getBoundingClientRect();
      if (rect.height > 0 && rect.bottom <= allowedBottom) {
        splitClusterCount = ci + 1;
      } else if (rect.bottom > allowedBottom) {
        break;
      }
    }

    sandbox.removeChild(probeEl);

    if (splitClusterCount === 0) {
      if (currentItems.length > 0) {
        finalizePage();
        continue;
      }
      splitClusterCount = 1;
    }

    let headTokens = [];
    while (splitClusterCount > 0) {
      while (splitClusterCount > 0 && clusters[splitClusterCount - 1].isSpace) {
        splitClusterCount -= 1;
      }
      if (splitClusterCount === 0) break;

      headTokens = clusters.slice(0, splitClusterCount).flatMap((c) => c.tokens);
      const testHead = {
        ...item,
        tokens: headTokens,
        continuedAfter: true
      };
      const testEl = renderPageItemElement(testHead);
      sandbox.appendChild(testEl);
      const ok = sandbox.scrollHeight <= maxHeight;
      sandbox.removeChild(testEl);

      if (ok || (currentItems.length === 0 && splitClusterCount === 1)) {
        break;
      }
      splitClusterCount -= 1;
    }

    if (splitClusterCount === 0) {
      if (currentItems.length > 0) {
        finalizePage();
        continue;
      }
      splitClusterCount = 1;
      headTokens = clusters[0].tokens;
    }

    let tailStart = splitClusterCount;
    while (tailStart < clusters.length && clusters[tailStart].isSpace) {
      tailStart += 1;
    }
    const tailTokens = clusters.slice(tailStart).flatMap((c) => c.tokens);

    currentItems.push({
      ...item,
      tokens: headTokens,
      continuedAfter: tailTokens.length > 0
    });
    finalizePage();

    if (tailTokens.length > 0) {
      queue[cursor] = {
        ...item,
        tokens: tailTokens,
        continuedBefore: true,
        continuedAfter: false
      };
    } else {
      cursor += 1;
    }
  }

  finalizePage();
  document.body.removeChild(sandbox);

  if (pages.length === 0) {
    pages.push({
      pageIndex: 0,
      items: [queue[0]],
      startWordIndex: 0,
      endWordIndex: 0
    });
  }

  return pages;
}

/**
 * Retrouve l'indice de page correspondant à un mot ancre (conservation de la position de lecture).
 */
export function findPageIndexForWord(pages, targetWordIndex) {
  if (!pages.length || targetWordIndex == null || targetWordIndex <= 0) return 0;

  for (let i = 0; i < pages.length; i += 1) {
    const p = pages[i];
    if (p.startWordIndex !== null && p.endWordIndex !== null) {
      if (targetWordIndex >= p.startWordIndex && targetWordIndex <= p.endWordIndex) {
        return i;
      }
      if (p.startWordIndex > targetWordIndex) {
        return Math.max(0, i - 1);
      }
    }
  }
  return pages.length - 1;
}
