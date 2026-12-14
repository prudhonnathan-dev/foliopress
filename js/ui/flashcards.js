/**
 * FolioPress — Onglet Flashcards intégré, spécialement conçu pour E-Ink BOOX.
 * - Révision instantanée (zéro animation 3D) de tout le vocabulaire, idiomes et tournures enregistrés
 * - 3 modes de révision : EN → FR, Texte à trou, FR → EN
 * - Filtres par statut (À réviser / Toutes / Maîtrisées), catégorie et article
 * - Suivi de maîtrise espacé (système Leitner léger persisté dans IndexedDB sur chaque carte)
 * - Raccourcis clavier / boutons BOOX : Espace/Entrée (réponse), 1/← (À revoir), 2 (Moyen), 3/→ (Maîtrisé).
 */

import { getAllAnnotations, getAllArticles, saveAnnotation } from '../db.js';
import {
  CATEGORIES,
  escapeHtml,
  getSourceTintClass,
  highlightExpressionInSentenceHtml
} from '../state.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const BOX_INTERVAL_DAYS = [0, 1, 2, 5, 12, 30];

const fcState = {
  scope: 'due',           // 'due' | 'all' | 'mastered'
  category: 'all',        // 'all' | 'vocab' | 'idiom' | 'discourse'
  articleId: 'all',
  studyMode: 'en_fr',     // 'en_fr' | 'cloze' | 'fr_en'
  deckIds: [],
  currentIndex: 0,
  revealed: false,
  sessionDone: false,
  sessionStats: { again: 0, medium: 0, good: 0 },
  filterSignature: ''
};

let fcKeyHandler = null;

export function unmountFlashcardsView() {
  if (fcKeyHandler) {
    window.removeEventListener('keydown', fcKeyHandler);
    fcKeyHandler = null;
  }
}

export function setFlashcardsFilter(partial) {
  Object.assign(fcState, partial);
  fcState.filterSignature = '';
  fcState.revealed = false;
  fcState.sessionDone = false;
  fcState.currentIndex = 0;
  fcState.sessionStats = { again: 0, medium: 0, good: 0 };
}

function isCardMastered(ann) {
  return (ann.reviewBox || 0) >= 3;
}

export function isCardDue(ann, now = Date.now()) {
  if (!ann.nextReviewAt) return true;
  return ann.nextReviewAt <= now;
}

function getMasteryBadgeHtml(ann) {
  const box = ann.reviewBox || 0;
  if (box >= 3) return '<span class="badge badge-discourse">Maîtrisée</span>';
  if (box >= 1) return '<span class="badge badge-idiom">En cours</span>';
  return '<span class="badge badge-plain">Nouvelle</span>';
}

function buildClozeSentence(sentence, expression) {
  const safeSentence = escapeHtml(sentence || '');
  const cleanExpr = String(expression || '').trim();
  if (!cleanExpr) return safeSentence;

  const escapedRegex = escapeHtml(cleanExpr).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(${escapedRegex})`, 'i');
  if (pattern.test(safeSentence)) {
    return safeSentence.replace(pattern, '<span class="fc-cloze-blank">[ ________ ]</span>');
  }
  return `${safeSentence} <span class="fc-cloze-blank">[ ________ ]</span>`;
}

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getCategoryBandClass(catId) {
  if (catId === 'idiom') return 'fc-band-idiom';
  if (catId === 'discourse') return 'fc-band-discourse';
  return 'fc-band-vocab';
}

export async function renderFlashcardsView(container, ctx) {
  unmountFlashcardsView();

  const [articles, annotations] = await Promise.all([
    getAllArticles(),
    getAllAnnotations()
  ]);

  const now = Date.now();
  const annById = new Map(annotations.map((a) => [a.id, a]));

  if (fcState.articleId !== 'all' && !articles.some((a) => a.id === fcState.articleId)) {
    fcState.articleId = 'all';
  }

  // Compteurs globaux sur le filtre article + catégorie courant
  const basePool = annotations.filter((ann) => {
    if (fcState.articleId !== 'all' && ann.articleId !== fcState.articleId) return false;
    if (fcState.category !== 'all' && ann.category !== fcState.category) return false;
    return true;
  });

  const dueList = basePool.filter((a) => isCardDue(a, now));
  const masteredList = basePool.filter((a) => isCardMastered(a));

  const filteredPool =
    fcState.scope === 'due' ? dueList
      : fcState.scope === 'mastered' ? masteredList
        : basePool;

  // Reconstruire le paquet si les filtres ont changé ou si le paquet n'a pas encore été initialisé
  const sig = `${fcState.scope}|${fcState.category}|${fcState.articleId}`;
  if (fcState.filterSignature !== sig) {
    fcState.filterSignature = sig;
    fcState.deckIds = filteredPool.map((a) => a.id);
    fcState.currentIndex = 0;
    fcState.revealed = false;
    fcState.sessionDone = false;
    fcState.sessionStats = { again: 0, medium: 0, good: 0 };
  } else {
    // Retirer les cartes supprimées entre-temps
    fcState.deckIds = fcState.deckIds.filter((id) => annById.has(id));
  }

  const totalInSession = fcState.deckIds.length;
  const currentCardId = !fcState.sessionDone ? fcState.deckIds[fcState.currentIndex] : null;
  const currentCard = currentCardId ? annById.get(currentCardId) || null : null;

  // Rendu de la carte centrale ou de l'écran de fin de session
  let stageHtml = '';

  if (annotations.length === 0) {
    stageHtml = `
      <div class="empty-state">
        <h3>Votre paquet de Flashcards est encore vide</h3>
        <p>Ouvrez un article dans le Kiosque, touchez un mot, un idiome ou une tournure, puis cliquez sur <strong>« + Sauver »</strong> : il apparaîtra ici instantanément.</p>
        <button type="button" class="btn btn-primary" id="fc-goto-kiosk">Aller lire un article →</button>
      </div>
    `;
  } else if (totalInSession === 0) {
    stageHtml = `
      <div class="card card-green" style="text-align:center; padding:32px 20px;">
        <span class="kicker-pill">Tout est à jour</span>
        <h2 style="margin:12px 0 8px; font-size:1.5rem;">
          ${fcState.scope === 'due' ? 'Aucune carte en attente de révision !' : 'Aucune carte ne correspond à ce filtre.'}
        </h2>
        <p class="field-hint" style="max-width:520px; margin:0 auto 18px;">
          ${fcState.scope === 'due' && basePool.length > 0
            ? `Toutes vos ${basePool.length} cartes de cette sélection ont déjà été révisées. Vous pouvez les parcourir à nouveau en mode « Toutes ».`
            : 'Ajustez le filtre d’article ou de catégorie, ou sauvegardez de nouvelles expressions en lisant.'}
        </p>
        <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
          ${basePool.length > 0 ? '<button type="button" class="btn btn-primary" id="fc-review-all-btn">Réviser toutes les cartes (' + basePool.length + ')</button>' : ''}
          <button type="button" class="btn" id="fc-goto-kiosk">Retour au Kiosque</button>
        </div>
      </div>
    `;
  } else if (fcState.sessionDone || !currentCard) {
    const { again, medium, good } = fcState.sessionStats;
    const reviewedTotal = again + medium + good;
    stageHtml = `
      <div class="card fc-summary-card">
        <span class="kicker-pill">Session terminée</span>
        <h2 style="margin:10px 0 6px; font-size:1.55rem;">Bravo ! ${reviewedTotal} révision${reviewedTotal > 1 ? 's' : ''} effectuée${reviewedTotal > 1 ? 's' : ''}</h2>
        <p class="field-hint" style="margin:0 0 18px;">
          Votre progression est sauvegardée localement sur votre tablette. Les cartes maîtrisées reviendront automatiquement plus tard.
        </p>

        <div class="fc-summary-grid">
          <div class="stat-tile card-green">
            <span class="stat-tile-label">Maîtrisées</span>
            <span class="stat-tile-value">${good}</span>
          </div>
          <div class="stat-tile card-yellow">
            <span class="stat-tile-label">Moyennes</span>
            <span class="stat-tile-value">${medium}</span>
          </div>
          <div class="stat-tile card-coral">
            <span class="stat-tile-label">À revoir</span>
            <span class="stat-tile-value">${again}</span>
          </div>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:20px;">
          <button type="button" class="btn btn-primary" id="fc-restart-shuffle">Mélanger &amp; recommencer</button>
          <button type="button" class="btn btn-accent-blue" id="fc-review-all-btn">Voir toutes les cartes (${basePool.length})</button>
          <button type="button" class="btn" id="fc-goto-kiosk">Retour au Kiosque</button>
        </div>
      </div>
    `;
  } else {
    const cat = CATEGORIES[currentCard.category] || CATEGORIES.vocab;
    const bandClass = getCategoryBandClass(cat.id);
    const showCanonical =
      currentCard.canonicalForm &&
      currentCard.canonicalForm.toLowerCase() !== String(currentCard.expression || '').toLowerCase();
    const sentenceBold = highlightExpressionInSentenceHtml(currentCard.sentence, currentCard.expression);
    const sentenceCloze = buildClozeSentence(currentCard.sentence, currentCard.expression);
    const progressPct = Math.round(((fcState.currentIndex + 1) / totalInSession) * 100);

    // Contenu Recto selon le mode de révision choisi
    let frontHtml = '';
    if (fcState.studyMode === 'cloze') {
      frontHtml = `
        <div class="fc-prompt-label">Complétez l’expression anglaise manquante</div>
        <div class="fc-cloze-sentence">${sentenceCloze}</div>
        <div class="fc-clue-box">
          <strong>Indice (FR) :</strong> ${escapeHtml(currentCard.translationFr || '—')}
          ${currentCard.nuance ? ` · <span>${escapeHtml(currentCard.nuance)}</span>` : ''}
        </div>
      `;
    } else if (fcState.studyMode === 'fr_en') {
      frontHtml = `
        <div class="fc-prompt-label">Retrouvez l’expression anglaise</div>
        <div class="fc-main-term">${escapeHtml(currentCard.translationFr || '—')}</div>
        ${currentCard.nuance ? `<div class="fc-nuance-pill">${escapeHtml(currentCard.nuance)}</div>` : ''}
      `;
    } else {
      frontHtml = `
        <div class="fc-prompt-label">Quelle est la traduction contextuelle en français ?</div>
        <div class="fc-main-term fc-term-serif">${escapeHtml(currentCard.expression)}</div>
        ${showCanonical ? `<div class="fc-canonical-tag">${escapeHtml(currentCard.canonicalForm)}</div>` : ''}
        ${currentCard.sentence ? `<blockquote class="fc-context-quote">${sentenceBold}</blockquote>` : ''}
      `;
    }

    // Contenu Verso (affiché instantanément sans animation)
    const backHtml = fcState.revealed
      ? `
        <div class="fc-answer-divider"></div>
        <div class="fc-back-block">
          ${fcState.studyMode === 'en_fr' ? `
            <div class="fc-answer-main">${escapeHtml(currentCard.translationFr || '—')}</div>
            ${currentCard.nuance ? `<div class="fc-answer-nuance">${escapeHtml(currentCard.nuance)}</div>` : ''}
          ` : `
            <div class="fc-answer-main fc-term-serif">${escapeHtml(currentCard.expression)}</div>
            ${showCanonical ? `<div class="fc-canonical-tag" style="margin-top:6px;">${escapeHtml(currentCard.canonicalForm)}</div>` : ''}
            ${currentCard.sentence ? `<blockquote class="fc-context-quote" style="margin-top:12px;">${sentenceBold}</blockquote>` : ''}
            ${currentCard.nuance ? `<div class="fc-answer-nuance">${escapeHtml(currentCard.nuance)}</div>` : ''}
          `}
          <div class="fc-source-caption">
            ${escapeHtml([currentCard.source, currentCard.articleTitle].filter(Boolean).join(' — '))}
          </div>
        </div>
      `
      : '';

    stageHtml = `
      <div class="fc-progress-wrap">
        <span class="fc-progress-label">Carte ${fcState.currentIndex + 1} / ${totalInSession}</span>
        <div class="progress-track" style="flex:1 1 auto;">
          <div class="progress-fill" style="width: ${progressPct}%;"></div>
        </div>
        <button type="button" class="btn btn-sm" id="fc-shuffle-btn">Mélanger</button>
      </div>

      <article class="fc-card" id="fc-active-card">
        <div class="fc-card-head ${bandClass}">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-${escapeHtml(cat.id)}">${escapeHtml(cat.label)}</span>
            ${currentCard.source ? `<span class="source-pill ${getSourceTintClass(currentCard.source)}">${escapeHtml(currentCard.source)}</span>` : ''}
          </div>
          ${getMasteryBadgeHtml(currentCard)}
        </div>

        <div class="fc-card-body">
          ${frontHtml}
          ${backHtml}
        </div>

        <div class="fc-card-footer">
          ${!fcState.revealed ? `
            <button type="button" class="btn btn-primary fc-reveal-btn" id="fc-reveal-btn">
              Afficher la réponse
            </button>
          ` : `
            <div class="fc-rating-grid" role="group" aria-label="Évaluer votre mémorisation">
              <button type="button" class="btn btn-accent-coral fc-rate-btn" data-fc-rate="again">
                <span>À revoir</span>
                <small>Rejouer vite</small>
              </button>
              <button type="button" class="btn btn-accent-yellow fc-rate-btn" data-fc-rate="medium">
                <span>Moyen</span>
                <small>Demain</small>
              </button>
              <button type="button" class="btn btn-accent-green fc-rate-btn" data-fc-rate="good">
                <span>Maîtrisé ✓</span>
                <small>${(() => { const d = BOX_INTERVAL_DAYS[Math.min(5, (currentCard.reviewBox || 0) + 1)]; return `+${d} jour${d > 1 ? 's' : ''}`; })()}</small>
              </button>
            </div>
          `}
        </div>
      </article>
    `;
  }

  container.innerHTML = `
    <div class="section-head" style="margin-bottom:12px;">
      <div>
        <h1 class="section-title" style="margin:0; font-size:1.55rem;">Flashcards Vocabulaire</h1>
      </div>
      <div class="kiosk-head-actions">
        <button type="button" class="btn btn-sm btn-accent-yellow" id="fc-goto-vocab">
          Glossaire (${annotations.length})
        </button>
      </div>
    </div>

    <!-- Barre de contrôle du paquet & sens de révision -->
    <section class="fc-controls-bar">
      <div class="filter-pills" role="group" aria-label="Filtrer par état de révision">
        <button type="button" class="filter-pill ${fcState.scope === 'due' ? 'is-active' : ''}" data-fc-scope="due">
          À réviser (${dueList.length})
        </button>
        <button type="button" class="filter-pill ${fcState.scope === 'all' ? 'is-active' : ''}" data-fc-scope="all">
          Toutes (${basePool.length})
        </button>
        <button type="button" class="filter-pill ${fcState.scope === 'mastered' ? 'is-active' : ''}" data-fc-scope="mastered">
          Maîtrisées (${masteredList.length})
        </button>
      </div>

      <div class="fc-mode-switch" role="group" aria-label="Sens des flashcards">
        <button type="button" class="fc-mode-btn ${fcState.studyMode === 'en_fr' ? 'is-active' : ''}" data-fc-mode="en_fr">EN → FR</button>
        <button type="button" class="fc-mode-btn ${fcState.studyMode === 'cloze' ? 'is-active' : ''}" data-fc-mode="cloze">Texte à trou</button>
        <button type="button" class="fc-mode-btn ${fcState.studyMode === 'fr_en' ? 'is-active' : ''}" data-fc-mode="fr_en">FR → EN</button>
      </div>
    </section>

    <div class="fc-subfilters">
      <div class="filter-pills" role="group" aria-label="Filtrer par catégorie">
        <button type="button" class="filter-pill ${fcState.category === 'all' ? 'is-active' : ''}" data-fc-cat="all">Toutes cat.</button>
        ${Object.values(CATEGORIES).map((c) => `
          <button type="button" class="filter-pill ${fcState.category === c.id ? 'is-active' : ''}" data-fc-cat="${c.id}">
            ${escapeHtml(c.shortLabel)}
          </button>
        `).join('')}
      </div>

      <select id="fc-article-select" class="select" style="max-width:340px;" aria-label="Filtrer par article">
        <option value="all">Tous les articles (${articles.length})</option>
        ${articles.map((a) => `
          <option value="${escapeHtml(a.id)}" ${fcState.articleId === a.id ? 'selected' : ''}>
            ${escapeHtml(a.title)}
          </option>
        `).join('')}
      </select>
    </div>

    <div class="fc-stage">
      ${stageHtml}
    </div>
  `;

  // Fonction de notation & passage à la carte suivante
  const rateCurrentCard = async (rating) => {
    if (!currentCard || !fcState.revealed) return;
    const prevBox = currentCard.reviewBox || 0;
    const nowTs = Date.now();
    let nextBox = prevBox;
    let nextReviewAt = nowTs;

    if (rating === 'again') {
      nextBox = 0;
      nextReviewAt = nowTs;
      fcState.sessionStats.again += 1;
      // Réinsérer la carte 2 positions plus loin dans cette session pour consolidation immédiate
      const insertAt = Math.min(fcState.deckIds.length, fcState.currentIndex + 3);
      fcState.deckIds.splice(insertAt, 0, currentCard.id);
    } else if (rating === 'medium') {
      nextBox = Math.max(1, prevBox);
      nextReviewAt = nowTs + BOX_INTERVAL_DAYS[1] * DAY_MS;
      fcState.sessionStats.medium += 1;
    } else {
      nextBox = Math.min(5, prevBox + 1);
      nextReviewAt = nowTs + BOX_INTERVAL_DAYS[nextBox] * DAY_MS;
      fcState.sessionStats.good += 1;
    }

    await saveAnnotation({
      ...currentCard,
      reviewBox: nextBox,
      reviewCount: (currentCard.reviewCount || 0) + 1,
      lastReviewedAt: nowTs,
      nextReviewAt
    });

    await ctx.refreshGlobalCounters();

    fcState.revealed = false;
    fcState.currentIndex += 1;
    if (fcState.currentIndex >= fcState.deckIds.length) {
      fcState.sessionDone = true;
    }
    renderFlashcardsView(container, ctx);
  };

  // --- Événements ---
  container.onclick = async (event) => {
    if (event.target.closest('#fc-goto-kiosk')) {
      ctx.navigate('library');
      return;
    }
    if (event.target.closest('#fc-goto-vocab')) {
      ctx.openVocabulary({ articleId: fcState.articleId });
      return;
    }

    const scopeBtn = event.target.closest('[data-fc-scope]');
    if (scopeBtn) {
      fcState.scope = scopeBtn.dataset.fcScope;
      fcState.filterSignature = '';
      renderFlashcardsView(container, ctx);
      return;
    }

    const modeBtn = event.target.closest('[data-fc-mode]');
    if (modeBtn) {
      fcState.studyMode = modeBtn.dataset.fcMode;
      fcState.revealed = false;
      renderFlashcardsView(container, ctx);
      return;
    }

    const catBtn = event.target.closest('[data-fc-cat]');
    if (catBtn) {
      fcState.category = catBtn.dataset.fcCat;
      fcState.filterSignature = '';
      renderFlashcardsView(container, ctx);
      return;
    }

    if (event.target.closest('#fc-review-all-btn')) {
      fcState.scope = 'all';
      fcState.filterSignature = '';
      renderFlashcardsView(container, ctx);
      return;
    }

    if (event.target.closest('#fc-shuffle-btn') || event.target.closest('#fc-restart-shuffle')) {
      fcState.deckIds = shuffleArray(filteredPool.map((a) => a.id));
      fcState.currentIndex = 0;
      fcState.revealed = false;
      fcState.sessionDone = false;
      fcState.sessionStats = { again: 0, medium: 0, good: 0 };
      renderFlashcardsView(container, ctx);
      return;
    }

    if (event.target.closest('#fc-reveal-btn')) {
      fcState.revealed = true;
      renderFlashcardsView(container, ctx);
      return;
    }

    // Tap directement sur le corps de la carte avant révélation -> affiche la réponse
    if (!fcState.revealed && event.target.closest('.fc-card-body')) {
      fcState.revealed = true;
      renderFlashcardsView(container, ctx);
      return;
    }

    const rateBtn = event.target.closest('[data-fc-rate]');
    if (rateBtn) {
      await rateCurrentCard(rateBtn.dataset.fcRate);
    }
  };

  const artSelect = container.querySelector('#fc-article-select');
  if (artSelect) {
    artSelect.onchange = (e) => {
      fcState.articleId = e.target.value;
      fcState.filterSignature = '';
      renderFlashcardsView(container, ctx);
    };
  }

  // Raccourcis clavier / boutons de page BOOX
  fcKeyHandler = (event) => {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!currentCard || fcState.sessionDone) return;

    if (!fcState.revealed && (event.key === ' ' || event.key === 'Enter')) {
      event.preventDefault();
      fcState.revealed = true;
      renderFlashcardsView(container, ctx);
    } else if (fcState.revealed) {
      if (event.key === '1' || event.key === 'ArrowLeft') {
        event.preventDefault();
        rateCurrentCard('again');
      } else if (event.key === '2') {
        event.preventDefault();
        rateCurrentCard('medium');
      } else if (event.key === '3' || event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault();
        rateCurrentCard('good');
      }
    }
  };
  window.addEventListener('keydown', fcKeyHandler);
}
