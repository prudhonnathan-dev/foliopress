/**
 * FolioPress — Tokeniseur calibré pour la presse anglophone.
 * - Parse le texte brut ou Markdown en blocs sémantiques (h2, h3, blockquote, li, p)
 * - Découpe en mots individuels cliquables en préservant apostrophes (don't, Britain's),
 *   traits d'union (long-term, state-of-the-art), sigles (U.S., U.K.) et décimaux (3.5)
 * - Identifie précisément les phrases anglaises sans couper sur les abréviations courantes.
 */

// Abréviations journalistiques anglaises ne terminant pas une phrase
const NO_BREAK_ABBREVS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sen', 'rep', 'gov', 'pres', 'gen',
  'col', 'lt', 'sgt', 'capt', 'maj', 'rev', 'hon', 'st', 'jr', 'sr',
  'vs', 'etc', 'no', 'nos', 'inc', 'ltd', 'corp', 'co', 'plc', 'est',
  'jan', 'feb', 'mar', 'apr', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  'fig', 'vol', 'pp', 'al', 'approx', 'dept', 'ed', 'ft', 'lb', 'oz', 'sq'
]);

// Expression régulière des mots anglais (sigles avec points, nombres décimaux, mots composés / contractions)
const WORD_REGEX = /(?:[A-Za-z]\.){2,}|[0-9]+(?:[.,][0-9]+)+|[A-Za-zÀ-ÖØ-öø-ÿ0-9]+(?:['’\-‑][A-Za-zÀ-ÖØ-öø-ÿ0-9]+)*/g;

/**
 * Nettoie la syntaxe Markdown en ligne pour un texte de lecture pur et stable.
 */
function stripInlineMarkdown(line) {
  return line
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:!?)]|$)/g, '$1$2')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|[.,;:!?)]|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Détecte automatiquement un titre pertinent si l'utilisateur a laissé le champ vide.
 */
export function detectTitleFromText(rawText) {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length) return 'Article sans titre';

  const first = lines[0];
  if (/^#{1,3}\s+/.test(first)) {
    return stripInlineMarkdown(first.replace(/^#{1,3}\s+/, '')).slice(0, 140);
  }

  // Si la première ligne est courte et ne finit pas comme un paragraphe multi-phrases
  if (first.length <= 130 && !/[.!?]\s+[A-Z]/.test(first)) {
    return stripInlineMarkdown(first).slice(0, 140);
  }

  // Sinon, prendre les 10 premiers mots
  const words = stripInlineMarkdown(first).split(/\s+/).slice(0, 10).join(' ');
  return `${words}…`;
}

/**
 * Découpe un texte brut/Markdown en blocs structurés.
 */
function parseRawToBlocks(rawText, articleTitle = '') {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const rawLines = normalized.split('\n');
  const blocks = [];
  let paraBuffer = [];

  const flushPara = () => {
    if (!paraBuffer.length) return;
    const joined = stripInlineMarkdown(paraBuffer.join(' '));
    if (joined) {
      // Éviter de dupliquer la ligne de titre auto-détectée déjà affichée en <h1>
      if (
        blocks.length === 0 &&
        articleTitle &&
        joined.toLowerCase() === articleTitle.trim().toLowerCase()
      ) {
        paraBuffer = [];
        return;
      }
      blocks.push({ type: 'p', text: joined });
    }
    paraBuffer = [];
  };

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i].trim();

    if (!line) {
      flushPara();
      continue;
    }

    // Ligne horizontale Markdown ignorée
    if (/^([-*_]){3,}$/.test(line)) {
      flushPara();
      continue;
    }

    // Titres Markdown (#, ##, ###)
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushPara();
      const level = headingMatch[1].length;
      const text = stripInlineMarkdown(headingMatch[2]);
      // Éviter de dupliquer le H1 exact déjà affiché dans l'en-tête d'article
      if (
        blocks.length === 0 &&
        level === 1 &&
        articleTitle &&
        text.toLowerCase() === articleTitle.trim().toLowerCase()
      ) {
        continue;
      }
      blocks.push({ type: level <= 2 ? 'h2' : 'h3', text });
      continue;
    }

    // Citation (> ...)
    if (/^>\s?/.test(line)) {
      flushPara();
      const quoteLines = [line.replace(/^>\s?/, '')];
      while (i + 1 < rawLines.length && /^>\s?/.test(rawLines[i + 1].trim())) {
        i += 1;
        quoteLines.push(rawLines[i].trim().replace(/^>\s?/, ''));
      }
      const text = stripInlineMarkdown(quoteLines.join(' '));
      if (text) blocks.push({ type: 'blockquote', text });
      continue;
    }

    // Élément de liste (- ou * ou •)
    if (/^[-*•]\s+/.test(line)) {
      flushPara();
      const text = stripInlineMarkdown(line.replace(/^[-*•]\s+/, ''));
      if (text) blocks.push({ type: 'li', text });
      continue;
    }

    paraBuffer.push(line);
  }

  flushPara();
  return blocks;
}

/**
 * Détermine si un séparateur de ponctuation termine réellement une phrase anglaise.
 */
function isSentenceEndSeparator(sepText, prevWordText, nextWordText) {
  if (!/[.!?]/.test(sepText)) return false;

  // Points d'exclamation ou d'interrogation suivis d'un espace ou fin de bloc
  if (/[!?]/.test(sepText) && (/\s/.test(sepText) || !nextWordText)) {
    return true;
  }

  // Point simple : doit être suivi d'un espace (ou fin de bloc)
  if (!/\s/.test(sepText) && nextWordText) return false;

  // Points de suspension suivis d'une minuscule -> même phrase
  if (/\.{2,}|…/.test(sepText) && nextWordText && /^[a-z]/.test(nextWordText)) {
    return false;
  }

  const prevClean = String(prevWordText || '').replace(/\.+$/g, '').toLowerCase();
  if (NO_BREAK_ABBREVS.has(prevClean)) {
    return false;
  }

  // Initiale unique majuscule (ex. "J. Powell")
  if (/^[A-Z]$/.test(String(prevWordText || ''))) {
    return false;
  }

  // Si le mot suivant commence par une minuscule, la phrase continue
  if (nextWordText && /^[a-z]/.test(nextWordText)) {
    return false;
  }

  return true;
}

/**
 * Tokenise intégralement un article en blocs, phrases et mots indexés.
 * Retourne { blocks, sentences, wordCount }.
 */
export function tokenizeArticle(rawText, articleTitle = '') {
  const rawBlocks = parseRawToBlocks(rawText, articleTitle);
  const blocks = [];
  const sentences = [];

  let wordIndex = 0;
  let sentenceIndex = 0;

  for (let bi = 0; bi < rawBlocks.length; bi += 1) {
    const rawBlock = rawBlocks[bi];
    const text = rawBlock.text;
    const rawParts = [];
    let lastPos = 0;

    WORD_REGEX.lastIndex = 0;
    let match;
    while ((match = WORD_REGEX.exec(text)) !== null) {
      if (match.index > lastPos) {
        rawParts.push({ kind: 'sep', text: text.slice(lastPos, match.index) });
      }
      rawParts.push({ kind: 'word', text: match[0] });
      lastPos = match.index + match[0].length;
    }
    if (lastPos < text.length) {
      rawParts.push({ kind: 'sep', text: text.slice(lastPos) });
    }

    const tokens = [];
    let currentSentenceTokens = [];
    let lastWordText = '';

    const commitSentence = () => {
      const built = currentSentenceTokens.join('').replace(/\s+/g, ' ').trim();
      if (built) {
        sentences[sentenceIndex] = built;
        sentenceIndex += 1;
      }
      currentSentenceTokens = [];
    };

    for (let pi = 0; pi < rawParts.length; pi += 1) {
      const part = rawParts[pi];

      if (part.kind === 'word') {
        const token = {
          kind: 'word',
          text: part.text,
          wi: wordIndex,
          si: sentenceIndex
        };
        tokens.push(token);
        currentSentenceTokens.push(part.text);
        lastWordText = part.text;
        wordIndex += 1;
      } else {
        // Chercher le prochain mot dans le même bloc pour évaluer la fin de phrase
        let nextWordText = '';
        for (let k = pi + 1; k < rawParts.length; k += 1) {
          if (rawParts[k].kind === 'word') {
            nextWordText = rawParts[k].text;
            break;
          }
        }

        const token = {
          kind: 'sep',
          text: part.text,
          si: sentenceIndex
        };
        tokens.push(token);
        currentSentenceTokens.push(part.text);

        if (isSentenceEndSeparator(part.text, lastWordText, nextWordText)) {
          commitSentence();
        }
      }
    }

    commitSentence();

    blocks.push({
      blockIndex: bi,
      type: rawBlock.type,
      tokens
    });
  }

  return {
    blocks,
    sentences,
    wordCount: wordIndex
  };
}

/**
 * Extrait la chaîne exacte couvrant [startWordIndex .. endWordIndex] dans un article tokenisé.
 */
export function extractExpressionByRange(blocks, startWordIndex, endWordIndex) {
  const start = Math.min(startWordIndex, endWordIndex);
  const end = Math.max(startWordIndex, endWordIndex);
  let collecting = false;
  const chunks = [];

  for (const block of blocks) {
    for (const tok of block.tokens) {
      if (tok.kind === 'word' && tok.wi === start) {
        collecting = true;
      }
      if (collecting) {
        chunks.push(tok.text);
      }
      if (tok.kind === 'word' && tok.wi === end) {
        collecting = false;
        return chunks.join('').replace(/\s+/g, ' ').trim();
      }
    }
  }

  return chunks.join('').replace(/\s+/g, ' ').trim();
}
