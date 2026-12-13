/**
 * FolioPress — Moteur de traduction contextuelle EN → FR (100 % côté client).
 * - Fournisseurs IA : Google Gemini API & Endpoint compatible OpenAI (clé dans localStorage)
 * - Prompt système strictement calibré presse anglophone → français, sortie JSON structurée
 * - Secours gratuit sans clé : API MyMemory (en|fr) avec avertissement explicite + lemmatisation locale
 * - Cache local IndexedDB + traitement automatique de la file hors-ligne au retour réseau.
 */

import {
  getCachedTranslation,
  setCachedTranslation,
  getAllQueueItems,
  deleteQueueItem,
  saveQueueItem,
  saveAnnotation
} from './db.js';
import { createId } from './state.js';

// Prompt système strictement optimisé pour la presse anglophone → français
const PRESS_SYSTEM_PROMPT = [
  'Tu es un traducteur éditorial senior spécialisé dans la presse anglophone (The Economist, Financial Times, The Guardian, NYT, BBC) vers le français.',
  'On te fournit une expression anglaise sélectionnée et la phrase journalistique exacte d’où elle est tirée.',
  'Réponds UNIQUEMENT par un objet JSON valide (sans markdown ni texte autour) avec exactement ces 3 clés :',
  '{',
  '  "traduction_fr": "Traduction française précise, naturelle et idiomatique DANS CE CONTEXTE EXACT (concise : 1 à 7 mots max).",',
  '  "forme_canonique": "Forme de dictionnaire anglaise (verbe à l’infinitif précédé de \'to \', ex. \'to rein in\' ; nom au singulier ; expression figée sous forme canonique).",',
  '  "nuance": "Très courte note utile en français (max 12 mots) si pertinent : registre journalistique/soutenu/familier, faux ami, usage UK/US ou préposition associée. Sinon chaîne vide."',
  '}'
].join('\n');

// Table légère des verbes irréguliers fréquents dans la presse pour le secours sans clé
const IRREGULAR_VERBS = {
  began: 'to begin', begun: 'to begin',
  broke: 'to break', broken: 'to break',
  brought: 'to bring', built: 'to build',
  caught: 'to catch', chose: 'to choose', chosen: 'to choose',
  came: 'to come', dealt: 'to deal',
  drew: 'to draw', drawn: 'to draw',
  drove: 'to drive', driven: 'to drive',
  fell: 'to fall', fallen: 'to fall',
  felt: 'to feel', fought: 'to fight',
  found: 'to find', fled: 'to flee',
  grew: 'to grow', grown: 'to grow',
  held: 'to hold', kept: 'to keep',
  knew: 'to know', known: 'to know',
  laid: 'to lay', led: 'to lead',
  left: 'to leave', lent: 'to lend',
  lost: 'to lose', made: 'to make',
  meant: 'to mean', met: 'to meet',
  paid: 'to pay', ran: 'to run',
  rose: 'to rise', risen: 'to rise',
  said: 'to say', saw: 'to see', seen: 'to see',
  sought: 'to seek', sold: 'to sell', sent: 'to send',
  shook: 'to shake', shaken: 'to shake',
  shown: 'to show', showed: 'to show',
  spent: 'to spend', spoke: 'to speak', spoken: 'to speak',
  stood: 'to stand', struck: 'to strike',
  swept: 'to sweep', took: 'to take', taken: 'to take',
  taught: 'to teach', told: 'to tell',
  thought: 'to think', threw: 'to throw', thrown: 'to throw',
  understood: 'to understand', won: 'to win',
  withdrew: 'to withdraw', withdrawn: 'to withdraw',
  wrote: 'to write', written: 'to write'
};

/**
 * Empreinte simple et rapide pour indexer le cache de traduction par phrase.
 */
function quickHash(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Heuristique légère de forme canonique anglaise (utilisée pour le secours MyMemory).
 */
export function guessCanonicalForm(expression) {
  const clean = String(expression || '').trim();
  if (!clean) return '';

  const parts = clean.split(/\s+/);
  const firstLower = parts[0].toLowerCase().replace(/[’']s$/, '');

  // Phrasal verb probable (2-3 mots dont le premier est un verbe irrégulier ou en -ed/-ing)
  if (IRREGULAR_VERBS[firstLower]) {
    if (parts.length > 1) {
      return `${IRREGULAR_VERBS[firstLower]} ${parts.slice(1).join(' ').toLowerCase()}`;
    }
    return IRREGULAR_VERBS[firstLower];
  }

  if (parts.length > 1) {
    // Forme multi-mots : normaliser simplement en minuscules
    if (/ed$/.test(firstLower) && firstLower.length > 4) {
      const stem = firstLower.endsWith('ied')
        ? `${firstLower.slice(0, -3)}y`
        : firstLower.slice(0, -2);
      return `to ${stem} ${parts.slice(1).join(' ').toLowerCase()}`;
    }
    return clean.toLowerCase();
  }

  // Mot unique
  const word = firstLower;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length > 5) {
    const base = word.slice(0, -3);
    return `to ${base}`;
  }
  if (word.endsWith('ed') && word.length > 4) {
    const base = word.endsWith('ied') ? `${word.slice(0, -3)}y` : word.slice(0, -2);
    return `to ${base}`;
  }
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && word.length > 3) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Parse robustement le JSON renvoyé par un LLM (tolère d'éventuels blocs ```json).
 */
function parseStructuredJson(rawText, fallbackExpression) {
  const trimmed = String(rawText || '').trim();
  let candidate = trimmed;

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    candidate = fenceMatch[1].trim();
  } else {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidate = trimmed.slice(firstBrace, lastBrace + 1);
    }
  }

  const parsed = JSON.parse(candidate);
  const traduction_fr = String(parsed.traduction_fr || parsed.translation || '').trim();
  const forme_canonique = String(parsed.forme_canonique || parsed.canonical || fallbackExpression).trim();
  const nuance = String(parsed.nuance || parsed.note || '').trim();

  if (!traduction_fr) {
    throw new Error('Réponse JSON incomplète : champ traduction_fr manquant.');
  }

  return { traduction_fr, forme_canonique, nuance };
}

/**
 * Détermine le fournisseur effectivement actif selon les clés API renseignées.
 */
export function resolveActiveProvider(settings) {
  if (settings.provider === 'gemini' && String(settings.geminiApiKey || '').trim()) {
    return 'gemini';
  }
  if (settings.provider === 'openai' && String(settings.openaiApiKey || '').trim()) {
    return 'openai';
  }
  return 'mymemory';
}

/**
 * Appel Google Gemini API (JSON natif).
 */
async function callGemini(expression, sentence, settings) {
  const apiKey = String(settings.geminiApiKey || '').trim();
  const model = String(settings.geminiModel || 'gemini-2.5-flash').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const userPrompt = `Expression anglaise : "${expression}"\nPhrase d'article : "${sentence}"`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: PRESS_SYSTEM_PROMPT }]
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Erreur Gemini (${res.status}) : ${errBody.slice(0, 140) || res.statusText}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Réponse Gemini vide.');
  }

  return {
    ...parseStructuredJson(text, expression),
    provider: 'gemini',
    providerLabel: `Gemini (${model})`,
    isFallback: false
  };
}

/**
 * Appel Endpoint compatible OpenAI (OpenAI, Mistral, Groq, OpenRouter, serveur local...).
 */
async function callOpenAICompatible(expression, sentence, settings) {
  const apiKey = String(settings.openaiApiKey || '').trim();
  const endpoint = String(settings.openaiEndpoint || 'https://api.openai.com/v1/chat/completions').trim();
  const model = String(settings.openaiModel || 'gpt-4o-mini').trim();
  const userPrompt = `Expression anglaise : "${expression}"\nPhrase d'article : "${sentence}"`;

  const makeRequest = (useResponseFormat) => fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      ...(useResponseFormat ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: PRESS_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  let res = await makeRequest(true);
  // Certains endpoints compatibles n'acceptent pas response_format : nouvel essai simple
  if (res.status === 400) {
    res = await makeRequest(false);
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Erreur API OpenAI (${res.status}) : ${errBody.slice(0, 140) || res.statusText}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('Réponse API OpenAI vide.');
  }

  return {
    ...parseStructuredJson(text, expression),
    provider: 'openai',
    providerLabel: `API IA (${model})`,
    isFallback: false
  };
}

/**
 * Secours gratuit sans clé API : MyMemory (en|fr).
 */
async function callMyMemory(expression) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(expression)}&langpair=en|fr`;
  const res = await fetch(url, { method: 'GET' });
  if (res.status === 429) {
    throw new Error('Quota public MyMemory atteint (429). Mettez en file ou ajoutez une clé Gemini/OpenAI dans Paramètres.');
  }
  if (!res.ok) {
    throw new Error(`Erreur MyMemory (${res.status}).`);
  }

  const data = await res.json();
  const rawTrans = String(data?.responseData?.translatedText || '').trim();
  if (!rawTrans) {
    throw new Error('Traduction MyMemory indisponible.');
  }

  return {
    traduction_fr: rawTrans,
    forme_canonique: guessCanonicalForm(expression),
    nuance: 'Mode secours sans clé (hors contexte) — ajoutez une clé IA dans Paramètres',
    provider: 'mymemory',
    providerLabel: 'Secours MyMemory',
    isFallback: true
  };
}

/**
 * Traduit une expression anglaise dans son contexte phrastique vers le français.
 * Utilise le cache local IndexedDB si disponible, même hors-ligne.
 */
export async function translateExpression({ expression, sentence, settings, skipCache = false }) {
  const cleanExpr = String(expression || '').trim();
  const cleanSentence = String(sentence || '').trim();
  const activeProvider = resolveActiveProvider(settings);
  const cacheKey = `${activeProvider}::${cleanExpr.toLowerCase()}::${quickHash(cleanSentence)}`;

  // 1. Vérifier d'abord le cache local (instantané et disponible hors-ligne)
  if (!skipCache) {
    try {
      const cached = await getCachedTranslation(cacheKey);
      if (cached && cached.traduction_fr) {
        return {
          traduction_fr: cached.traduction_fr,
          forme_canonique: cached.forme_canonique || cleanExpr,
          nuance: cached.nuance || '',
          provider: cached.provider || activeProvider,
          providerLabel: cached.providerLabel || activeProvider,
          isFallback: Boolean(cached.isFallback),
          fromCache: true
        };
      }
    } catch {
      // Ignorer une erreur de lecture cache et continuer vers le réseau
    }
  }

  // 2. Hors-ligne avéré -> signaler pour basculer sur "Mettre en file d'attente"
  if (!navigator.onLine) {
    return {
      offline: true,
      error: 'Tablette hors connexion : mettez cette expression en file d’attente.'
    };
  }

  // 3. Appel au fournisseur actif
  try {
    let result;
    if (activeProvider === 'gemini') {
      result = await callGemini(cleanExpr, cleanSentence, settings);
    } else if (activeProvider === 'openai') {
      result = await callOpenAICompatible(cleanExpr, cleanSentence, settings);
    } else {
      result = await callMyMemory(cleanExpr);
    }

    // Mémoriser dans le cache local IndexedDB
    try {
      await setCachedTranslation({
        key: cacheKey,
        ...result
      });
    } catch {
      // Cache optionnel
    }

    return result;
  } catch (err) {
    const isNetworkError =
      err instanceof TypeError ||
      /Failed to fetch|NetworkError|Load failed/i.test(String(err?.message || ''));

    return {
      offline: isNetworkError || !navigator.onLine,
      error: err?.message || 'Erreur lors de la traduction.'
    };
  }
}

/**
 * Traite automatiquement toute la file hors-ligne dès le retour de la connexion.
 * Convertit chaque élément traduit en annotation persistée dans l'article correspondant.
 */
export async function processOfflineQueue(settings, onProgress = () => {}) {
  const items = await getAllQueueItems();
  const total = items.length;
  let succeeded = 0;
  let failed = 0;

  if (total === 0) {
    return { total: 0, succeeded: 0, failed: 0 };
  }

  for (let i = 0; i < total; i += 1) {
    const item = items[i];
    onProgress({ current: i + 1, total, expression: item.expression });

    const res = await translateExpression({
      expression: item.expression,
      sentence: item.sentence,
      settings
    });

    if (res && !res.error && !res.offline && res.traduction_fr) {
      await saveAnnotation({
        id: createId('ann'),
        articleId: item.articleId,
        articleTitle: item.articleTitle,
        source: item.source,
        expression: item.expression,
        canonicalForm: res.forme_canonique || item.expression,
        translationFr: res.traduction_fr,
        nuance: res.nuance || '',
        sentence: item.sentence,
        startWordIndex: item.startWordIndex,
        endWordIndex: item.endWordIndex,
        sentenceIndex: item.sentenceIndex,
        category: item.category || 'vocab',
        createdAt: item.createdAt || Date.now()
      });
      await deleteQueueItem(item.id);
      succeeded += 1;
    } else {
      await saveQueueItem({
        ...item,
        status: 'error',
        lastError: res?.error || 'Échec de traduction'
      });
      failed += 1;
      // Si la connexion vient de retomber, interrompre proprement la boucle
      if (!navigator.onLine) break;
    }

    // Courte pause entre requêtes pour respecter les quotas API gratuits
    if (i < total - 1) {
      await new Promise((r) => setTimeout(r, 260));
    }
  }

  return { total, succeeded, failed };
}
