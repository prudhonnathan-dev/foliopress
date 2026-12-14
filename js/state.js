/**
 * FolioPress — Gestion de l'état, des préférences (localStorage) et utilitaires UI.
 * Les clés API personnelles sont stockées exclusivement dans localStorage (jamais exportées par défaut).
 */

const SETTINGS_KEY = 'foliopress_settings_v1';

export const CATEGORIES = {
  vocab: {
    id: 'vocab',
    label: 'Vocabulaire',
    shortLabel: 'Vocab.',
    tag: 'vocabulaire',
    description: 'Vocabulaire général',
    bwHint: 'Souligné plein'
  },
  idiom: {
    id: 'idiom',
    label: 'Idiome / Phrasal',
    shortLabel: 'Idiome',
    tag: 'idiome_phrasal',
    description: 'Phrasal verb ou expression idiomatique',
    bwHint: 'Souligné tireté'
  },
  discourse: {
    id: 'discourse',
    label: 'Tournure / Lien',
    shortLabel: 'Tournure',
    tag: 'tournure_presse',
    description: 'Connecteur ou tournure journalistique',
    bwHint: 'Encadré net'
  }
};

export const MARGIN_PRESETS = {
  narrow: { id: 'narrow', label: 'Étroites', px: 28 },
  medium: { id: 'medium', label: 'Moyennes', px: 52 },
  wide: { id: 'wide', label: 'Larges', px: 88 }
};

export const DEFAULT_SETTINGS = {
  theme: 'color',               // 'color' (Kaleido 3) | 'bw' (Noir & Blanc pur)
  fontSize: 21,                 // 16 .. 30 px
  lineHeight: 1.65,             // 1.4 .. 2.0
  marginPreset: 'medium',       // 'narrow' | 'medium' | 'wide'
  defaultCategory: 'vocab',     // 'vocab' | 'idiom' | 'discourse'

  // Mode d'affichage de la traduction française dans le lecteur ('en' | 'bilingual' | 'fr')
  readerLangMode: 'en',

  // Kiosque en direct : actualisation automatique & affichage des titres en français
  autoRefreshNews: true,
  lastNewsRefreshAt: 0,
  showFrenchHeadlines: false,

  // Moteur de traduction EN -> FR (100 % côté client)
  // 'auto' utilise Google Translate gratuit (rapide, sans clé) avec repli MyMemory,
  // ou Gemini / OpenAI dès qu'une clé est configurée.
  provider: 'free',             // 'gemini' | 'openai' | 'free' | 'mymemory'
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiApiKey: '',
  openaiEndpoint: 'https://api.openai.com/v1/chat/completions',
  openaiModel: 'gpt-4o-mini',

  // Proxy CORS personnel pré-configuré (Cloudflare Worker déployé)
  corsProxyUrl: 'https://foliopress-cors-proxy.klebermeal.workers.dev/?url=',

  // Options d'export Anki mémorisées
  ankiMode: 'bold',             // 'bold' | 'cloze'
  ankiUseCanonical: true,
  ankiIncludeHeaders: true
};

/**
 * Charge les réglages fusionnés avec les valeurs par défaut.
 */
export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_SETTINGS, ...parsed };
    // Migrer silencieusement l'ancien défaut 'mymemory' sans clé vers le mode 'free' plus fiable
    if (merged.provider === 'mymemory' && !parsed.explicitMyMemory) {
      merged.provider = 'free';
    }
    // Assurer que les sessions déjà ouvertes avant le déploiement du Worker récupèrent le proxy
    if (!String(merged.corsProxyUrl || '').trim() && !parsed.explicitEmptyProxy) {
      merged.corsProxyUrl = DEFAULT_SETTINGS.corsProxyUrl;
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Sauvegarde les réglages dans localStorage et applique immédiatement thème + typographie.
 */
export function saveSettings(partial) {
  const merged = { ...loadSettings(), ...partial };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  } catch {
    // Stockage plein ou restreint : l'état mémoire continue de fonctionner
  }
  applyVisualSettings(merged);
  return merged;
}

/**
 * Retourne une copie des réglages sans clés API secrètes (pour sauvegarde JSON).
 */
export function getExportableSettings(settings) {
  const { geminiApiKey, openaiApiKey, ...safe } = settings;
  return safe;
}

/**
 * Applique instantanément (sans transition) le thème et les variables CSS de lecture.
 */
export function applyVisualSettings(settings) {
  const root = document.documentElement;
  root.setAttribute('data-theme', settings.theme === 'bw' ? 'bw' : 'color');

  const fontSize = Math.min(30, Math.max(16, Number(settings.fontSize) || 21));
  const lineHeight = Math.min(2.0, Math.max(1.4, Number(settings.lineHeight) || 1.65));
  const marginObj = MARGIN_PRESETS[settings.marginPreset] || MARGIN_PRESETS.medium;

  const isCompactViewport = window.innerWidth < 680;
  const effectiveMargin = isCompactViewport ? Math.min(marginObj.px, 24) : marginObj.px;

  root.style.setProperty('--reader-font-size', `${fontSize}px`);
  root.style.setProperty('--reader-line-height', String(lineHeight));
  root.style.setProperty('--reader-margin-x', `${effectiveMargin}px`);

  const quickBtn = document.getElementById('quick-theme-btn');
  if (quickBtn) {
    quickBtn.textContent = settings.theme === 'bw' ? 'N&B' : 'Couleur';
  }
}

/**
 * Génère un identifiant unique robuste côté client.
 */
export function createId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Échappe les caractères spéciaux HTML pour prévenir toute injection.
 */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Retourne une classe de teinte Kaleido 3 stable pour un nom de journal.
 */
export function getSourceTintClass(sourceName) {
  const clean = String(sourceName || 'Presse').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
  }
  return `source-tint-${Math.abs(hash) % 6}`;
}

/**
 * Formate une date ISO/timestamp en français concis (ex. "14 déc. 2026").
 */
export function formatDateFr(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

/**
 * Formate une date relative concise pour les actualités en direct (ex. "Il y a 2 h", "Aujourd’hui 08:40").
 */
export function formatRelativeTimeFr(value) {
  if (!value) return 'Récent';
  const ts = typeof value === 'number' ? value : Date.parse(value);
  if (Number.isNaN(ts)) return 'Récent';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 2) return 'À l’instant';
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `Il y a ${diffHours} h`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) return 'Hier';
  if (diffDays < 7) return `Il y a ${diffDays} j`;
  return formatDateFr(ts);
}

/**
 * Met en gras l'expression cible dans une phrase anglaise (renvoie du HTML échappé).
 */
export function highlightExpressionInSentenceHtml(sentence, expression) {
  const safeSentence = escapeHtml(sentence || '');
  const cleanExpr = String(expression || '').trim();
  if (!cleanExpr) return safeSentence;

  const escapedRegex = escapeHtml(cleanExpr).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(${escapedRegex})`, 'i');
  return safeSentence.replace(pattern, '<strong>$1</strong>');
}
