/**
 * FolioPress — Moteur de pagination DOM réelle (Zéro Scroll, Zéro ligne coupée).
 * Mesure précisément la hauteur disponible entre l'en-tête et le bandeau inférieur fixe,
 * découpe chaque paragraphe au mot exact sur les frontières d'espaces, et conserve la
 * position de lecture exacte lors des changements de police, marges ou orientation.
 */

import { escapeHtml, formatDateFr, getSourceTintClass } from './state.js';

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
      // Séparateur mixte (ex. ", " ou ". ") : attacher la ponctuation au cluster précédent, puis espace
      const match = tok.text.match(/^(\S+)(\s+)([\s\S]*)$/);
      if (match) {
        if (match[1]) {
          current.push({ ...tok, text: match[1] });
        }
        if (current.length) {
          clusters.push({ tokens: current, isSpace: false });
          current = [];
        }
        clusters.push({ tokens: [{ ...tok, text: match[2] }], isSpace: true });
        if (match[3]) {
          current.push({ ...tok, text: match[3] });
        }
      } else {
        // Commence par un espace (ex. " —")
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
 * Construit le nœud DOM d'un élément de page (en-tête, bloc texte ou carte de fin).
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

    header.innerHTML = `
      <div class="reader-header-meta">
        <span class="source-pill ${tint}">${escapeHtml(item.source || 'Presse anglophone')}</span>
        ${item.status === 'read' ? '<span class="badge badge-discourse">Lu</span>' : ''}
      </div>
      <h1 class="reader-h1">${escapeHtml(item.title)}</h1>
      ${metaParts.length ? `<p class="reader-byline">${metaParts.join(' · ')}</p>` : ''}
    `;
    return header;
  }

  if (item.type === 'end-card') {
    const card = document.createElement('aside');
    card.className = 'reader-end-card';
    card.innerHTML = `
      <h2 class="reader-end-card-title">Fin de l'article</h2>
      <p class="reader-end-card-sub">
        Vous avez atteint la dernière page. Consultez votre bilan contextuel ou exportez vos expressions vers Anki / PDF.
      </p>
      <div class="reader-end-actions">
        <button type="button" class="btn btn-primary" data-action="open-summary">
          Voir le bilan &amp; exporter (<span data-end-vocab-count>${item.annotationCount ?? 0}</span>)
        </button>
        <button type="button" class="btn" data-action="mark-read-back">
          Marquer comme lu &amp; Bibliothèque
        </button>
      </div>
    `;
    return card;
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
 * Paginateur principal : découpe un article en pages fixes exactement ajustées
 * à la hauteur disponible de `stageEl` sans jamais couper une ligne en deux.
 */
export function paginateArticle(article, stageEl, annotationCount = 0) {
  const stageRect = stageEl.getBoundingClientRect();
  const stageWidth = Math.max(280, Math.floor(stageRect.width));
  const stageHeight = Math.max(180, Math.floor(stageRect.height));

  // Créer un conteneur de mesure invisible reproduisant exactement .reader-page
  const sandbox = document.createElement('div');
  sandbox.className = 'paginator-sandbox';
  sandbox.style.width = `${Math.min(stageWidth, 860)}px`;
  document.body.appendChild(sandbox);

  const computed = window.getComputedStyle(sandbox);
  const padTop = parseFloat(computed.paddingTop) || 0;
  const padBottom = parseFloat(computed.paddingBottom) || 0;
  const lineHeightPx = parseFloat(computed.lineHeight) || 34;

  // Marge de sécurité de 4px pour garantir qu'aucune hampe (g, y, p) ou soulignement N&B ne soit rogné
  const maxHeight = Math.max(120, stageHeight - 4);
  const contentMaxBottomOffset = maxHeight - padBottom;

  // Liste ordonnée des éléments à paginer (en-tête + blocs texte + carte fin d'article)
  const queue = [
    {
      type: 'article-header',
      title: article.title,
      source: article.source,
      author: article.author,
      createdAt: article.createdAt,
      wordCount: article.wordCount,
      status: article.status
    },
    ...(article.blocks || []).map((b) => ({
      type: b.type,
      blockIndex: b.blockIndex,
      tokens: b.tokens,
      continuedBefore: false,
      continuedAfter: false
    })),
    {
      type: 'end-card',
      annotationCount
    }
  ];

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
  const MAX_ITERATIONS = 10000;

  while (cursor < queue.length && guardCounter < MAX_ITERATIONS) {
    guardCounter += 1;
    const item = queue[cursor];
    const el = renderPageItemElement(item);
    sandbox.appendChild(el);

    const fitsCompletely = sandbox.scrollHeight <= maxHeight;

    if (fitsCompletely) {
      // Éviter un sous-titre orphelin tout en bas de page sans au moins 2 lignes en dessous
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

    // L'élément déborde la hauteur autorisée
    const isSplittable =
      item.tokens &&
      item.tokens.length > 1 &&
      (item.type === 'p' || item.type === 'blockquote' || item.type === 'li');

    if (!isSplittable) {
      if (currentItems.length > 0) {
        // Reporter l'élément entier sur la page suivante
        sandbox.removeChild(el);
        finalizePage();
        continue;
      }
      // Seul élément sur une page vide (ex. titre très long) : on le garde pour éviter toute boucle
      currentItems.push(item);
      cursor += 1;
      finalizePage();
      continue;
    }

    // Découpage précis ligne-à-ligne sur les grappes insécables (mot + ponctuation)
    const clusters = buildBreakableClusters(item.tokens);
    sandbox.removeChild(el);

    // Mesurer avec des spans de cluster pour identifier instantanément la coupure exacte
    const probeEl = document.createElement(item.type === 'blockquote' ? 'blockquote' : 'p');
    probeEl.className = `reader-block reader-block-${item.type} is-continued-after`;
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

    // Trouver le dernier cluster non-espace dont le bas reste strictement sous allowedBottom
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

    // Aucune ligne de ce paragraphe ne tient sur la page actuelle
    if (splitClusterCount === 0) {
      if (currentItems.length > 0) {
        finalizePage();
        continue;
      }
      // Page vide : forcer au moins la première grappe pour avancer coûte que coûte
      splitClusterCount = 1;
    }

    // Vérification stricte de la hauteur réelle du fragment retenu (pas de dépassement subpixel)
    let headTokens = [];
    while (splitClusterCount > 0) {
      // Retirer les espaces de fin de tête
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

    // Construire la suite du paragraphe (en sautant les espaces initiaux)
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
      // Remplacer l'élément courant par sa suite pour la page suivante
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

  // Sécurité : au moins 1 page même sur article vide
  if (pages.length === 0) {
    pages.push({
      pageIndex: 0,
      items: [queue[0]],
      startWordIndex: 0,
      endWordIndex: 0
    });
  }

  // Note : padTop est utilisé implicitement par sandbox.scrollHeight
  void padTop;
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
