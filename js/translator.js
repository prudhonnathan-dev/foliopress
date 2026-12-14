/**
 * FolioPress — Moteur de traduction EN → FR (100 % côté client) :
 * 1. Expressions & mots dans leur contexte (Gemini, OpenAI-compatible, ou mode gratuit fiable Google Translate + secours MyMemory)
 * 2. Traduction de phrases complètes en français (bouton Phrase FR dans le lecteur)
 * 3. Traduction de paragraphes / articles entiers en français (Mode Bilingue EN+FR et Mode FR)
 * 4. Traduction rapide par lots des titres d'actualité (Kiosque en direct)
 * 5. Cache local IndexedDB & traitement automatique de la file hors-ligne.
 */

import {
  getCachedTranslation,
  setCachedTranslation,
  getAllQueueItems,
  deleteQueueItem,
  saveQueueItem,
  saveAnnotation
} from './db.js';
import { lookupPressExpression } from './idioms.js';
import { createId } from './state.js';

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
 * Heuristique légère de forme canonique anglaise (utilisée hors IA).
 */
export function guessCanonicalForm(expression) {
  const clean = String(expression || '').trim();
  if (!clean) return '';

  const parts = clean.split(/\s+/);
  const firstLower = parts[0].toLowerCase().replace(/[’']s$/, '');

  if (IRREGULAR_VERBS[firstLower]) {
    if (parts.length > 1) {
      return `${IRREGULAR_VERBS[firstLower]} ${parts.slice(1).join(' ').toLowerCase()}`;
    }
    return IRREGULAR_VERBS[firstLower];
  }

  if (parts.length > 1) {
    if (/ed$/.test(firstLower) && firstLower.length > 4) {
      const stem = firstLower.endsWith('ied')
        ? `${firstLower.slice(0, -3)}y`
        : firstLower.slice(0, -2);
      return `to ${stem} ${parts.slice(1).join(' ').toLowerCase()}`;
    }
    return clean.toLowerCase();
  }

  const word = firstLower;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length > 5) return `to ${word.slice(0, -3)}`;
  if (word.endsWith('ed') && word.length > 4) {
    const base = word.endsWith('ied') ? `${word.slice(0, -3)}y` : word.slice(0, -2);
    return `to ${base}`;
  }
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && word.length > 3) {
    return word.slice(0, -1);
  }
  return word;
}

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
  if (settings.provider === 'mymemory') {
    return 'mymemory';
  }
  return 'free';
}

/* ==========================================================================
   FOURNISSEURS IA (Gemini & OpenAI-compatible)
   ========================================================================== */

async function callGeminiExpression(expression, sentence, settings) {
  const apiKey = String(settings.geminiApiKey || '').trim();
  const model = String(settings.geminiModel || 'gemini-2.5-flash').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: PRESS_SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: `Expression anglaise : "${expression}"\nPhrase d'article : "${sentence}"` }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Erreur Gemini (${res.status}) : ${errBody.slice(0, 120) || res.statusText}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Réponse Gemini vide.');

  return {
    ...parseStructuredJson(text, expression),
    provider: 'gemini',
    providerLabel: `Gemini (${model})`,
    isFallback: false
  };
}

async function callOpenAIExpression(expression, sentence, settings) {
  const apiKey = String(settings.openaiApiKey || '').trim();
  const endpoint = String(settings.openaiEndpoint || 'https://api.openai.com/v1/chat/completions').trim();
  const model = String(settings.openaiModel || 'gpt-4o-mini').trim();
  const userPrompt = `Expression anglaise : "${expression}"\nPhrase d'article : "${sentence}"`;

  const makeReq = (withJsonFormat) => fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      ...(withJsonFormat ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: PRESS_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  let res = await makeReq(true);
  if (res.status === 400) res = await makeReq(false);

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Erreur API OpenAI (${res.status}) : ${errBody.slice(0, 120) || res.statusText}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Réponse API OpenAI vide.');

  return {
    ...parseStructuredJson(text, expression),
    provider: 'openai',
    providerLabel: `API IA (${model})`,
    isFallback: false
  };
}

/* ==========================================================================
   FOURNISSEURS GRATUITS SANS CLÉ (Google Translate direct CORS + Repli MyMemory)
   ========================================================================== */

/**
 * Appel direct à l'endpoint public Google Translate (supporte CORS `ACAO: *` depuis le navigateur).
 * Renvoie la traduction principale et les variantes dictionnaire (`dt=bd`) si disponibles.
 */
async function callGoogleTranslateFree(text) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=fr&dt=t&dt=bd&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Google Translate HTTP ${res.status}`);
  }

  const data = await res.json();
  const segments = Array.isArray(data?.[0]) ? data[0] : [];
  const mainTranslation = segments.map((seg) => (seg && seg[0] ? seg[0] : '')).join('').trim();
  if (!mainTranslation) {
    throw new Error('Réponse de traduction vide.');
  }

  // Extraire éventuellement la nature grammaticale et 2 synonymes depuis dt=bd
  let nuance = '';
  if (Array.isArray(data?.[1]) && data[1].length > 0) {
    const firstDict = data[1][0];
    const posMap = {
      noun: 'Nom',
      verb: 'Verbe',
      adjective: 'Adjectif',
      adverb: 'Adverbe',
      preposition: 'Préposition',
      conjunction: 'Conjonction',
      pronoun: 'Pronom'
    };
    const pos = posMap[String(firstDict?.[0] || '').toLowerCase()] || '';
    const alts = Array.isArray(firstDict?.[1])
      ? firstDict[1]
          .filter((w) => w && w.toLowerCase() !== mainTranslation.toLowerCase())
          .slice(0, 2)
      : [];
    const parts = [];
    if (pos) parts.push(pos);
    if (alts.length) parts.push(`aussi : ${alts.join(', ')}`);
    nuance = parts.join(' · ');
  }

  return { text: mainTranslation, nuance };
}

/**
 * Repli gratuit secondaire : MyMemory (en|fr).
 */
async function callMyMemoryFree(text) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|fr`;
  const res = await fetch(url, { method: 'GET' });
  if (res.status === 429) {
    throw new Error('Quota public MyMemory atteint (429).');
  }
  if (!res.ok) {
    throw new Error(`Erreur MyMemory (${res.status}).`);
  }

  const data = await res.json();
  const rawTrans = String(data?.responseData?.translatedText || '').trim();
  if (!rawTrans) throw new Error('Traduction MyMemory indisponible.');
  return { text: rawTrans, nuance: '' };
}

/**
 * Traduit une expression en mode gratuit sans clé (Google Translate direct + repli MyMemory).
 */
async function callFreeExpression(expression, preferMyMemory = false) {
  if (!preferMyMemory) {
    try {
      const gtx = await callGoogleTranslateFree(expression);
      return {
        traduction_fr: gtx.text,
        forme_canonique: guessCanonicalForm(expression),
        nuance: gtx.nuance || 'Traduction directe gratuite (ajoutez une clé IA pour plus de nuances)',
        provider: 'free',
        providerLabel: 'Gratuit EN→FR',
        isFallback: true
      };
    } catch {
      // Basculer silencieusement sur MyMemory si Google Translate est momentanément indisponible
    }
  }

  const mm = await callMyMemoryFree(expression);
  return {
    traduction_fr: mm.text,
    forme_canonique: guessCanonicalForm(expression),
    nuance: 'Mode secours MyMemory (hors contexte)',
    provider: 'mymemory',
    providerLabel: 'Secours MyMemory',
    isFallback: true
  };
}

/* ==========================================================================
   API PRINCIPALE : EXPRESSION, PHRASE & TEXTES LONGS (BILINGUE / FR)
   ========================================================================== */

/**
 * Traduit une expression anglaise dans son contexte phrastique vers le français.
 */
export async function translateExpression({ expression, sentence, settings, skipCache = false }) {
  const cleanExpr = String(expression || '').trim();
  const cleanSentence = String(sentence || '').trim();
  const activeProvider = resolveActiveProvider(settings);
  const cacheKey = `${activeProvider}::${cleanExpr.toLowerCase()}::${quickHash(cleanSentence)}`;

  // 0. Lexique éditorial intégré (idiomes, phrasal verbs et tournures) : instantané et idiomatique, même hors-ligne
  const lexiconMatch = lookupPressExpression(cleanExpr);
  if (lexiconMatch && (activeProvider === 'free' || activeProvider === 'mymemory' || !navigator.onLine)) {
    return lexiconMatch;
  }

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
      // Continuer vers le réseau
    }
  }

  if (!navigator.onLine) {
    return {
      offline: true,
      error: 'Tablette hors connexion : mettez cette expression en file d’attente.'
    };
  }

  try {
    let result;
    if (activeProvider === 'gemini') {
      result = await callGeminiExpression(cleanExpr, cleanSentence, settings);
    } else if (activeProvider === 'openai') {
      result = await callOpenAIExpression(cleanExpr, cleanSentence, settings);
    } else if (activeProvider === 'mymemory') {
      result = await callFreeExpression(cleanExpr, true);
    } else {
      result = await callFreeExpression(cleanExpr, false);
    }

    try {
      await setCachedTranslation({ key: cacheKey, ...result });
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
 * Traduit une phrase ou un paragraphe anglais entier en français (avec cache IndexedDB).
 * Utilisé pour le bouton « Phrase FR », le mode « Bilingue EN+FR » et le mode « Français ».
 */
export async function translateParagraphToFrench(text, settings) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  const activeProvider = resolveActiveProvider(settings);
  const cacheKey = `para::${activeProvider}::${quickHash(clean)}`;

  try {
    const cached = await getCachedTranslation(cacheKey);
    if (cached && cached.traduction_fr) {
      return cached.traduction_fr;
    }
  } catch {
    // Continuer
  }

  if (!navigator.onLine) {
    throw new Error('Connexion requise pour traduire un nouveau passage en français.');
  }

  let translated = '';

  // Utiliser Gemini / OpenAI si configuré, sinon Google Translate gratuit direct (très fluide sur paragraphes)
  if (activeProvider === 'gemini') {
    try {
      const apiKey = String(settings.geminiApiKey || '').trim();
      const model = String(settings.geminiModel || 'gemini-2.5-flash').trim();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: 'Traduis fidèlement ce passage de presse anglophone en français journalistique naturel et fluide. Réponds uniquement par la traduction française.' }]
          },
          contents: [{ role: 'user', parts: [{ text: clean }] }],
          generationConfig: { temperature: 0.1 }
        })
      });
      if (res.ok) {
        const data = await res.json();
        translated = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      }
    } catch {
      translated = '';
    }
  } else if (activeProvider === 'openai') {
    try {
      const apiKey = String(settings.openaiApiKey || '').trim();
      const endpoint = String(settings.openaiEndpoint || 'https://api.openai.com/v1/chat/completions').trim();
      const model = String(settings.openaiModel || 'gpt-4o-mini').trim();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          messages: [
            { role: 'system', content: 'Traduis fidèlement ce passage de presse anglophone en français journalistique naturel. Réponds uniquement par la traduction.' },
            { role: 'user', content: clean }
          ]
        })
      });
      if (res.ok) {
        const data = await res.json();
        translated = String(data?.choices?.[0]?.message?.content || '').trim();
      }
    } catch {
      translated = '';
    }
  }

  if (!translated) {
    try {
      const gtx = await callGoogleTranslateFree(clean);
      translated = gtx.text;
    } catch {
      const mm = await callMyMemoryFree(clean.slice(0, 480));
      translated = mm.text;
    }
  }

  if (translated) {
    try {
      await setCachedTranslation({ key: cacheKey, traduction_fr: translated });
    } catch {
      // Cache optionnel
    }
  }

  return translated;
}

/**
 * Traduit un lot de courts textes (paragraphes d'un article ou titres d'actualité)
 * en regroupant proprement par paquets pour minimiser les appels réseau et la latence.
 */
export async function translateBatchToFrench(texts, settings, onProgress = () => {}) {
  const results = new Array(texts.length).fill('');
  const pendingIndices = [];
  const activeProvider = resolveActiveProvider(settings);

  // 1. Servir immédiatement tout ce qui est déjà dans le cache IndexedDB
  for (let i = 0; i < texts.length; i += 1) {
    const clean = String(texts[i] || '').replace(/\s+/g, ' ').trim();
    if (!clean) {
      results[i] = '';
      continue;
    }
    const cacheKey = `para::${activeProvider}::${quickHash(clean)}`;
    try {
      const cached = await getCachedTranslation(cacheKey);
      if (cached && cached.traduction_fr) {
        results[i] = cached.traduction_fr;
        continue;
      }
    } catch {
      // Ignorer
    }
    pendingIndices.push(i);
  }

  if (pendingIndices.length === 0) {
    return results;
  }

  if (!navigator.onLine) {
    throw new Error('Connexion Internet requise pour générer les traductions françaises.');
  }

  // 2. Regrouper par paquets d'environ 1200 caractères avec un séparateur sûr
  const SEPARATOR = '\n§§§\n';
  const batches = [];
  let currentBatch = [];
  let currentLen = 0;

  for (const idx of pendingIndices) {
    const clean = String(texts[idx] || '').replace(/\s+/g, ' ').trim();
    if (currentBatch.length > 0 && (currentLen + clean.length > 1200 || currentBatch.length >= 6)) {
      batches.push(currentBatch);
      currentBatch = [];
      currentLen = 0;
    }
    currentBatch.push({ idx, text: clean });
    currentLen += clean.length + SEPARATOR.length;
  }
  if (currentBatch.length) batches.push(currentBatch);

  let doneCount = texts.length - pendingIndices.length;

  for (let b = 0; b < batches.length; b += 1) {
    const batch = batches[b];
    onProgress({ done: doneCount, total: texts.length });

    let batchMapped = false;
    if (batch.length > 1) {
      try {
        const joined = batch.map((item) => item.text).join(SEPARATOR);
        const joinedFr = await translateParagraphToFrench(joined, settings);
        const split = joinedFr.split(/\s*§§§\s*/);
        if (split.length === batch.length) {
          for (let k = 0; k < batch.length; k += 1) {
            const tr = split[k].trim();
            results[batch[k].idx] = tr;
            const cacheKey = `para::${activeProvider}::${quickHash(batch[k].text)}`;
            setCachedTranslation({ key: cacheKey, traduction_fr: tr }).catch(() => {});
          }
          batchMapped = true;
        }
      } catch {
        batchMapped = false;
      }
    }

    // Repli élément par élément si le séparateur a été altéré
    if (!batchMapped) {
      for (const item of batch) {
        try {
          results[item.idx] = await translateParagraphToFrench(item.text, settings);
        } catch {
          results[item.idx] = '';
        }
      }
    }

    doneCount += batch.length;
    onProgress({ done: doneCount, total: texts.length });
  }

  return results;
}

/**
 * Traite automatiquement toute la file hors-ligne dès le retour de la connexion.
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
      if (!navigator.onLine) break;
    }

    if (i < total - 1) {
      await new Promise((r) => setTimeout(r, 220));
    }
  }

  return { total, succeeded, failed };
}
