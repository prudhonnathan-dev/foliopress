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

  // Moteur de traduction EN -> FR (100 % côté client)
  provider: 'mymemory',         // 'gemini' | 'openai' | 'mymemory'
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
    return { ...DEFAULT_SETTINGS, ...parsed };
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

  // Sur petit écran (< 640px), réduire légèrement les marges pour préserver la lisibilité
  const isCompactViewport = window.innerWidth < 640;
  const effectiveMargin = isCompactViewport ? Math.min(marginObj.px, 28) : marginObj.px;

  root.style.setProperty('--reader-font-size', `${fontSize}px`);
  root.style.setProperty('--reader-line-height', String(lineHeight));
  root.style.setProperty('--reader-margin-x', `${effectiveMargin}px`);

  const quickBtn = document.getElementById('quick-theme-btn');
  if (quickBtn) {
    quickBtn.textContent = settings.theme === 'bw' ? 'N&B pur' : 'Couleur';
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
 * Formate une date ISO/timestamp en français concis (ex. "13 déc. 2026").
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
