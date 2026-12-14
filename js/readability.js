/**
 * FolioPress — Extracteur de contenu HTML (type Readability) & Parseur RSS 2.0 / Atom 1.0.
 * Permet d'importer proprement des fichiers .html locaux, des URLs d'articles anglophones
 * et des flux RSS/Atom via un proxy CORS personnel (ex. Cloudflare Worker) ou en accès direct.
 */

const KNOWN_SOURCES = {
  'theguardian.com': 'The Guardian',
  'bbc.co.uk': 'BBC News',
  'bbc.com': 'BBC News',
  'economist.com': 'The Economist',
  'ft.com': 'Financial Times',
  'nytimes.com': 'The New York Times',
  'reuters.com': 'Reuters',
  'npr.org': 'NPR',
  'theatlantic.com': 'The Atlantic',
  'washingtonpost.com': 'The Washington Post',
  'wsj.com': 'The Wall Street Journal',
  'bloomberg.com': 'Bloomberg',
  'apnews.com': 'Associated Press',
  'newyorker.com': 'The New Yorker',
  'politico.com': 'Politico',
  'politico.eu': 'Politico Europe',
  'france24.com': 'France 24',
  'aljazeera.com': 'Al Jazeera',
  'theconversation.com': 'The Conversation',
  'dw.com': 'Deutsche Welle',
  'arstechnica.com': 'Ars Technica',
  'cnbc.com': 'CNBC'
};

const NEGATIVE_PATTERN = /comment|meta|footer|footnote|header|menu|nav|breadcrumb|share|social|newsletter|subscribe|promo|advert|ad-|ads-|banner|cookie|popup|modal|paywall|sidebar|related|recommend|trending|outbrain|taboola|sponsor|most-viewed|more-on/i;
const POSITIVE_PATTERN = /article|body|content|entry|main|page|post|story|text|prose|editorial/i;

// Phrases parasites récurrentes des grands sites d'actualité (Guardian, BBC, NPR, etc.)
const BOILERPLATE_LINE_RE = /^(sign up (to|for) |skip past newsletter|after newsletter promotion|explore more on these topics|reuse this content|related topics|more on this story|top stories|elsewhere on the bbc|follow bbc news|watch:|listen:|most viewed|advertisement|subscribe to |get our free |read more:|share this article|copyright ©|all rights reserved|photograph:|image source,|image caption,)/i;

/**
 * Construit l'URL finale en appliquant le proxy CORS configuré s'il existe.
 * Accepte soit un modèle contenant `{url}` soit un préfixe (ex. `https://mon-worker.workers.dev/?url=`).
 */
export function buildProxiedUrl(targetUrl, proxyTemplate = '') {
  const cleanProxy = String(proxyTemplate || '').trim();
  if (!cleanProxy) return targetUrl;

  if (cleanProxy.includes('{url}')) {
    return cleanProxy.replace('{url}', encodeURIComponent(targetUrl));
  }
  return `${cleanProxy}${encodeURIComponent(targetUrl)}`;
}

/**
 * Déduit un nom de journal propre depuis une URL.
 */
export function inferSourceFromUrl(urlString) {
  try {
    const host = new URL(urlString).hostname.replace(/^www\./, '').toLowerCase();
    for (const [domain, label] of Object.entries(KNOWN_SOURCES)) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        return label;
      }
    }
    const base = host.split('.')[0] || 'Presse';
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return 'Presse anglophone';
  }
}

/**
 * Nettoie un titre HTML des suffixes de site redondants (ex. " | The Guardian").
 */
function cleanHeadline(rawTitle, sourceName = '') {
  let title = String(rawTitle || '').replace(/\s+/g, ' ').trim();
  if (!title) return '';
  if (sourceName) {
    const escaped = sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    title = title.replace(new RegExp(`\\s*[|\\-–—:]\\s*${escaped}\\s*$`, 'i'), '');
  }
  title = title.replace(/\s*[|–—]\s*(The Guardian|BBC News|The Economist|Financial Times|NPR|Reuters|The New York Times).*$/i, '');
  return title.trim();
}

/**
 * Extrait un article propre (titre, source, auteur, texte Markdown structuré)
 * depuis un document HTML brut, selon une heuristique de densité inspirée de Readability.
 */
export function extractArticleFromHtml(htmlString, sourceUrl = '') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(htmlString || ''), 'text/html');

  // 1. Métadonnées avant nettoyage
  const ogSite = doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || '';
  const source = ogSite.trim() || (sourceUrl ? inferSourceFromUrl(sourceUrl) : 'Article HTML');

  const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
  const twitterTitle = doc.querySelector('meta[name="twitter:title"]')?.getAttribute('content') || '';
  const h1Text = doc.querySelector('article h1, main h1, h1')?.textContent || '';
  const docTitle = doc.querySelector('title')?.textContent || '';
  const title = cleanHeadline(h1Text || ogTitle || twitterTitle || docTitle, source) || 'Article importé';

  const rawAuthorCandidates = [
    doc.querySelector('meta[name="author"]')?.getAttribute('content'),
    doc.querySelector('[rel="author"]')?.textContent,
    doc.querySelector('meta[property="article:author"]')?.getAttribute('content')
  ];
  const author = rawAuthorCandidates
    .map((v) => String(v || '').replace(/\s+/g, ' ').trim())
    .find((v) => v && !/^https?:\/\//i.test(v)) || '';

  // 2. Suppression des balises non éditoriales
  const junkSelectors = [
    'script', 'style', 'noscript', 'iframe', 'svg', 'canvas', 'template',
    'nav', 'footer', 'aside', 'form', 'button', 'input', 'select', 'textarea',
    '[role="navigation"]', '[role="banner"]', '[role="complementary"]',
    '[role="contentinfo"]', '[aria-hidden="true"]'
  ];
  doc.querySelectorAll(junkSelectors.join(',')).forEach((node) => node.remove());

  // Supprimer les conteneurs parasites évidents (sans toucher au conteneur principal positif)
  doc.querySelectorAll('div, section, ul, header').forEach((el) => {
    const marker = `${el.className || ''} ${el.id || ''}`;
    if (NEGATIVE_PATTERN.test(marker) && !POSITIVE_PATTERN.test(marker)) {
      // Conserver si l'élément contient vraiment beaucoup de paragraphes longs
      const longParas = Array.from(el.querySelectorAll('p')).filter((p) => (p.textContent || '').trim().length > 80);
      if (longParas.length < 3) {
        el.remove();
      }
    }
  });

  // 3. Scoring des candidats pour localiser le corps éditorial
  const candidates = Array.from(doc.querySelectorAll('article, main, [role="main"], section, div'));
  let bestNode = doc.body;
  let bestScore = -Infinity;

  for (const node of candidates) {
    const paragraphs = Array.from(node.querySelectorAll('p'));
    if (paragraphs.length === 0) continue;

    let textLen = 0;
    let commaCount = 0;
    let validParaCount = 0;

    for (const p of paragraphs) {
      const txt = (p.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt.length >= 35) {
        textLen += txt.length;
        commaCount += (txt.match(/,/g) || []).length;
        validParaCount += 1;
      }
    }

    if (validParaCount === 0) continue;

    // Calcul de la densité de liens (les menus/listes d'articles ont une forte densité de liens)
    const linkLen = Array.from(node.querySelectorAll('a'))
      .reduce((sum, a) => sum + (a.textContent || '').trim().length, 0);
    const totalLen = Math.max(1, (node.textContent || '').trim().length);
    const linkDensity = linkLen / totalLen;

    let score = textLen * 0.1 + validParaCount * 22 + commaCount * 4;
    if (node.tagName === 'ARTICLE') score += 90;
    if (node.tagName === 'MAIN' || node.getAttribute('role') === 'main') score += 60;

    const marker = `${node.className || ''} ${node.id || ''}`;
    if (POSITIVE_PATTERN.test(marker)) score += 45;
    if (NEGATIVE_PATTERN.test(marker)) score -= 60;

    // Pénaliser la forte densité de liens et les conteneurs trop vastes (englobant toute la page)
    score *= Math.max(0.15, 1 - linkDensity);
    if (node.querySelectorAll('article').length > 1) score *= 0.4;

    if (score > bestScore) {
      bestScore = score;
      bestNode = node;
    }
  }

  // 4. Sérialisation propre en Markdown léger (titres, citations, listes, paragraphes)
  const outputLines = [];
  const seen = new Set();
  const contentNodes = bestNode
    ? bestNode.querySelectorAll('h2, h3, p, blockquote, li')
    : [];

  for (const el of contentNodes) {
    // Éviter les doublons (ex. <p> à l'intérieur d'un <blockquote> ou <li>)
    if (el.tagName === 'P' && el.closest('blockquote, li')) continue;

    const clean = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    if (clean.toLowerCase() === title.toLowerCase()) continue;
    if (BOILERPLATE_LINE_RE.test(clean)) continue;

    // Ignorer les petits parasites de fin de page ("Sign up", "Share", etc.)
    if (el.tagName === 'P' && clean.length < 25 && !/[.!?]$/.test(clean)) continue;
    if (el.tagName === 'LI' && clean.length < 18) continue;

    const dedupKey = clean.toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    if (el.tagName === 'H2') {
      outputLines.push(`## ${clean}`);
    } else if (el.tagName === 'H3') {
      outputLines.push(`### ${clean}`);
    } else if (el.tagName === 'BLOCKQUOTE') {
      outputLines.push(`> ${clean}`);
    } else if (el.tagName === 'LI') {
      outputLines.push(`- ${clean}`);
    } else {
      outputLines.push(clean);
    }
  }

  // Repli si la structure ne contient presque pas de balises <p>
  let rawText = outputLines.join('\n\n').trim();
  if (rawText.length < 120 && doc.body) {
    rawText = (doc.body.textContent || '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  return {
    title,
    source: source.trim(),
    author: author.replace(/\s+/g, ' ').trim(),
    url: sourceUrl,
    rawText
  };
}

/**
 * Télécharge et extrait un article anglophone depuis une URL (via proxy CORS si configuré).
 */
export async function fetchArticleFromUrl(targetUrl, corsProxyUrl = '') {
  const url = String(targetUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('Veuillez saisir une URL valide commençant par http:// ou https://');
  }

  const fetchUrl = buildProxiedUrl(url, corsProxyUrl);
  let response;

  try {
    response = await fetch(fetchUrl, {
      method: 'GET',
      headers: { Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8' }
    });
  } catch {
    throw new Error(
      corsProxyUrl
        ? 'Échec réseau via le proxy CORS. Vérifiez l’URL de votre proxy dans Paramètres ou votre connexion.'
        : 'Blocage CORS du site distant. Configurez votre proxy CORS personnel (ex. Cloudflare Worker) dans Paramètres, ou collez l’article directement.'
    );
  }

  if (!response.ok) {
    throw new Error(`Le serveur a répondu avec le code HTTP ${response.status}.`);
  }

  const html = await response.text();
  const extracted = extractArticleFromHtml(html, url);
  if (!extracted.rawText || extracted.rawText.length < 80) {
    throw new Error('Aucun contenu d’article exploitable n’a été détecté (possible paywall ou page dynamique).');
  }

  return extracted;
}

/**
 * Parse un flux RSS 2.0 ou Atom 1.0 en liste d'articles normalisés.
 */
export function parseFeedXml(xmlString, feedName = '', feedUrl = '') {
  const parser = new DOMParser();
  const xml = parser.parseFromString(String(xmlString || ''), 'text/xml');

  if (xml.querySelector('parsererror')) {
    throw new Error('Le flux reçu n’est pas un document XML RSS/Atom valide.');
  }

  const rssItems = Array.from(xml.querySelectorAll('item'));
  const atomEntries = Array.from(xml.querySelectorAll('entry'));
  const nodes = rssItems.length ? rssItems : atomEntries;
  const isAtom = !rssItems.length && atomEntries.length > 0;

  const fallbackSource =
    feedName ||
    xml.querySelector('channel > title, feed > title')?.textContent?.trim() ||
    inferSourceFromUrl(feedUrl);

  return nodes.slice(0, 25).map((node) => {
    const title = (node.querySelector('title')?.textContent || 'Sans titre')
      .replace(/\s+/g, ' ')
      .trim();

    let link = '';
    if (isAtom) {
      const altLink = node.querySelector('link[rel="alternate"]') || node.querySelector('link');
      link = altLink?.getAttribute('href') || altLink?.textContent || '';
    } else {
      link = node.querySelector('link')?.textContent || '';
    }
    link = link.trim();

    const dateRaw =
      node.querySelector('pubDate, published, updated')?.textContent?.trim() || '';

    // Contenu complet embarqué si disponible (<content:encoded> ou <content>)
    const contentEncoded =
      node.getElementsByTagNameNS('*', 'encoded')[0]?.textContent ||
      node.querySelector('content')?.textContent ||
      '';
    const description =
      node.querySelector('description, summary')?.textContent || '';

    const htmlBody = contentEncoded.length > description.length ? contentEncoded : description;
    const excerptDoc = new DOMParser().parseFromString(description || contentEncoded || '', 'text/html');
    const excerpt = (excerptDoc.body?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 220);

    return {
      title,
      link,
      source: fallbackSource,
      publishedAt: dateRaw ? Date.parse(dateRaw) || null : null,
      excerpt,
      embeddedHtml: htmlBody
    };
  });
}

/**
 * Récupère et parse un flux RSS/Atom distant (via proxy CORS si configuré).
 */
export async function fetchRssFeed(feed, corsProxyUrl = '') {
  const fetchUrl = buildProxiedUrl(feed.url, corsProxyUrl);
  let response;

  try {
    response = await fetch(fetchUrl, {
      method: 'GET',
      headers: { Accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml,*/*;q=0.8' }
    });
  } catch {
    throw new Error(
      corsProxyUrl
        ? `Impossible de joindre le flux « ${feed.name} » via votre proxy CORS.`
        : `Le flux « ${feed.name} » bloque les requêtes directes (CORS). Ajoutez votre proxy Cloudflare Worker dans Paramètres pour activer tous les flux RSS.`
    );
  }

  if (!response.ok) {
    throw new Error(`Erreur HTTP ${response.status} lors du chargement de « ${feed.name} ».`);
  }

  const xmlText = await response.text();
  return parseFeedXml(xmlText, feed.name, feed.url);
}
