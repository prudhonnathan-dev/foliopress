/**
 * FolioPress — Vue Importer (3 méthodes d'import d'articles anglophones).
 * 1. Coller un texte / Markdown (détection auto du titre si vide, raccourcis journaux)
 * 2. Importer un fichier local (.txt, .md, .html avec nettoyage automatique)
 * 3. Importer via URL (extracteur Readability + proxy CORS) ou Flux RSS personnalisables.
 */

import { deleteFeed, getAllFeeds, saveArticle, saveFeed } from '../db.js';
import {
  extractArticleFromHtml,
  fetchArticleFromUrl,
  fetchRssFeed
} from '../readability.js';
import { createId, escapeHtml, formatDateFr, getSourceTintClass, loadSettings } from '../state.js';
import { detectTitleFromText, tokenizeArticle } from '../tokenizer.js';

const PRESS_PRESETS = [
  'The Economist',
  'The Guardian',
  'Financial Times',
  'BBC News',
  'The New York Times',
  'Reuters',
  'The Atlantic',
  'NPR'
];

const uiState = {
  tab: 'paste',              // 'paste' | 'file' | 'url_rss'
  pasteTitle: '',
  pasteSource: 'The Economist',
  pasteAuthor: '',
  pasteBody: '',
  fileDraft: null,           // { title, source, author, rawText, filename }
  urlInput: '',
  busyMessage: '',
  activeFeedId: null,
  rssItems: [],
  rssError: '',
  newFeedName: '',
  newFeedUrl: ''
};

/**
 * Enregistre un article nettoyé et tokenisé dans IndexedDB puis ouvre la lecture.
 */
async function persistAndOpenArticle({ title, source, author = '', url = '', rawText }, ctx) {
  const cleanText = String(rawText || '').trim();
  if (cleanText.length < 30) {
    ctx.showStatus('Le corps de l’article est trop court pour être importé.', 'error');
    return null;
  }

  const finalTitle = String(title || '').trim() || detectTitleFromText(cleanText);
  const finalSource = String(source || '').trim() || 'Presse anglophone';
  const tokenized = tokenizeArticle(cleanText, finalTitle);

  const saved = await saveArticle({
    id: createId('art'),
    title: finalTitle,
    source: finalSource,
    author: String(author || '').trim(),
    url: String(url || '').trim(),
    rawText: cleanText,
    blocks: tokenized.blocks,
    sentences: tokenized.sentences,
    wordCount: tokenized.wordCount,
    status: 'unread',
    lastWordIndex: 0,
    progressPct: 0,
    isSample: false
  });

  await ctx.refreshGlobalCounters();
  ctx.showStatus(`Article « ${saved.title} » importé (${saved.wordCount} mots).`, 'success');
  ctx.openReader(saved.id);
  return saved;
}

export async function renderImporterView(container, ctx) {
  const feeds = await getAllFeeds();
  const settings = loadSettings();

  let tabBodyHtml = '';

  if (uiState.tab === 'paste') {
    tabBodyHtml = `
      <form id="paste-import-form" class="card">
        <div class="field-group">
          <label class="field-label" for="paste-title">Titre de l’article (optionnel — détecté automatiquement si vide)</label>
          <input type="text" id="paste-title" class="input" placeholder="Ex. Britain’s Productivity Puzzle" value="${escapeHtml(uiState.pasteTitle)}">
        </div>

        <div class="field-group">
          <label class="field-label" for="paste-source">Journal / Source</label>
          <div class="source-presets" role="group" aria-label="Raccourcis de journaux anglophones">
            ${PRESS_PRESETS.map((name) => `
              <button type="button" class="preset-chip ${uiState.pasteSource === name ? 'is-active' : ''}" data-source-preset="${escapeHtml(name)}">
                ${escapeHtml(name)}
              </button>
            `).join('')}
          </div>
          <input type="text" id="paste-source" class="input" placeholder="Nom du journal" value="${escapeHtml(uiState.pasteSource)}">
        </div>

        <div class="field-group">
          <label class="field-label" for="paste-body">Corps de l’article en anglais (texte brut ou Markdown)</label>
          <textarea id="paste-body" class="textarea" rows="11" placeholder="Collez ici votre article anglophone… Les titres (#, ##), citations (> ) et paragraphes sont conservés automatiquement.">${escapeHtml(uiState.pasteBody)}</textarea>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button type="submit" class="btn btn-primary">Enregistrer &amp; lire l’article →</button>
          <button type="button" class="btn" id="paste-clear-btn">Effacer le formulaire</button>
        </div>
      </form>
    `;
  } else if (uiState.tab === 'file') {
    const draft = uiState.fileDraft;
    tabBodyHtml = `
      <div class="card">
        <div class="file-drop-box">
          <span class="kicker-pill">Formats acceptés : .txt · .md · .html</span>
          <h2 style="margin:0; font-size:1.25rem;">Importer un fichier enregistré sur votre tablette BOOX</h2>
          <p class="field-hint" style="margin:0; max-width:540px;">
            Les fichiers HTML sauvegardés depuis un navigateur sont nettoyés automatiquement (suppression des menus, scripts et publicités).
          </p>
          <input type="file" id="local-file-input" accept=".txt,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html" hidden>
          <button type="button" class="btn btn-primary" id="trigger-file-picker">
            Choisir un fichier (.txt, .md, .html)
          </button>
        </div>

        ${draft ? `
          <form id="file-draft-form" style="margin-top:20px; padding-top:18px; border-top:1.5px solid #000;">
            <div class="callout-box is-green" style="margin-bottom:14px;">
              Fichier chargé : <strong>${escapeHtml(draft.filename)}</strong> — environ <strong>${draft.rawText.split(/\s+/).filter(Boolean).length}</strong> mots prêts pour la lecture paginée.
            </div>
            <div class="field-group">
              <label class="field-label" for="file-draft-title">Titre détecté</label>
              <input type="text" id="file-draft-title" class="input" value="${escapeHtml(draft.title)}">
            </div>
            <div class="field-group">
              <label class="field-label" for="file-draft-source">Journal / Source</label>
              <input type="text" id="file-draft-source" class="input" value="${escapeHtml(draft.source)}">
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
              <button type="submit" class="btn btn-primary">Importer dans la bibliothèque &amp; lire →</button>
              <button type="button" class="btn" id="file-draft-cancel">Annuler</button>
            </div>
          </form>
        ` : ''}
      </div>
    `;
  } else {
    const proxyConfigured = Boolean(String(settings.corsProxyUrl || '').trim());
    tabBodyHtml = `
      <div class="rss-layout">
        <!-- Import par URL directe -->
        <form id="url-import-form" class="card card-yellow">
          <span class="kicker-pill">Extracteur Readability intégré</span>
          <h2 style="margin:8px 0 6px; font-size:1.3rem;">Importer un article par son URL</h2>
          <p class="field-hint" style="margin:0 0 12px;">
            ${proxyConfigured
              ? `Proxy CORS actif : <code>${escapeHtml(settings.corsProxyUrl)}</code>`
              : 'Aucun proxy CORS configuré : certains journaux bloquent la lecture directe depuis le navigateur. Configurez gratuitement un Cloudflare Worker dans Paramètres.'}
          </p>

          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            <input
              type="url"
              id="url-import-input"
              class="input"
              style="flex: 1 1 320px;"
              placeholder="https://www.theguardian.com/world/..."
              value="${escapeHtml(uiState.urlInput)}"
              required
            >
            <button type="submit" class="btn btn-primary" ${uiState.busyMessage ? 'disabled' : ''}>
              Extraire &amp; lire
            </button>
            ${!proxyConfigured ? '<button type="button" class="btn" data-goto-settings>Configurer le proxy</button>' : ''}
          </div>
          ${uiState.busyMessage ? `<p style="margin:10px 0 0; font-weight:800;">[ ${escapeHtml(uiState.busyMessage)} ]</p>` : ''}
        </form>

        <!-- Gestionnaire de flux RSS -->
        <section class="card">
          <div class="section-head" style="margin-bottom:14px;">
            <div>
              <span class="kicker-pill">Kiosque RSS anglophone</span>
              <h2 style="margin:6px 0 0; font-size:1.35rem;">Vos flux RSS de presse anglaise</h2>
            </div>
          </div>

          <div class="rss-feeds-grid">
            ${feeds.map((feed) => `
              <div class="rss-feed-card ${uiState.activeFeedId === feed.id ? 'card-blue' : ''}">
                <div>
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
                    <span class="source-pill ${getSourceTintClass(feed.name)}">${escapeHtml(feed.category || 'Presse')}</span>
                    <button type="button" class="btn btn-sm" data-delete-feed="${escapeHtml(feed.id)}" aria-label="Supprimer le flux ${escapeHtml(feed.name)}">Suppr.</button>
                  </div>
                  <div style="font-weight:800; font-size:1rem;">${escapeHtml(feed.name)}</div>
                  <div class="rss-feed-url">${escapeHtml(feed.url)}</div>
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-load-feed="${escapeHtml(feed.id)}" ${uiState.busyMessage ? 'disabled' : ''}>
                  Charger les articles
                </button>
              </div>
            `).join('')}
          </div>

          <form id="add-feed-form" style="margin-top:18px; padding-top:16px; border-top:1.5px solid #000;">
            <h3 style="margin:0 0 10px; font-size:1.05rem;">+ Ajouter un flux RSS / Atom personnalisé</h3>
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
              <input type="text" id="new-feed-name" class="input" placeholder="Nom (ex. Financial Times)" value="${escapeHtml(uiState.newFeedName)}" required>
              <input type="url" id="new-feed-url" class="input" placeholder="https://.../rss.xml" value="${escapeHtml(uiState.newFeedUrl)}" required>
              <button type="submit" class="btn btn-accent-green">Ajouter ce flux</button>
            </div>
          </form>

          ${uiState.rssError ? `
            <div class="callout-box is-coral" style="margin-top:16px;">
              <strong>Flux indisponible :</strong> ${escapeHtml(uiState.rssError)}
            </div>
          ` : ''}

          ${uiState.rssItems.length ? `
            <div style="margin-top:20px; padding-top:16px; border-top:2px solid #000;">
              <h3 style="margin:0 0 10px; font-size:1.15rem;">
                Articles récents du flux (${uiState.rssItems.length})
              </h3>
              <div class="rss-items-list">
                ${uiState.rssItems.map((item, idx) => `
                  <article class="rss-item-card">
                    <div class="rss-item-info">
                      <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                        <span class="source-pill ${getSourceTintClass(item.source)}">${escapeHtml(item.source)}</span>
                        ${item.publishedAt ? `<span class="field-hint">${escapeHtml(formatDateFr(item.publishedAt))}</span>` : ''}
                      </div>
                      <h4 class="rss-item-title">${escapeHtml(item.title)}</h4>
                      ${item.excerpt ? `<p class="rss-item-excerpt">${escapeHtml(item.excerpt)}…</p>` : ''}
                    </div>
                    <button type="button" class="btn btn-primary" data-import-rss-index="${idx}" ${uiState.busyMessage ? 'disabled' : ''}>
                      + Importer
                    </button>
                  </article>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </section>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="section-head">
      <div>
        <span class="kicker-pill">Ajout d’articles en anglais</span>
        <h1 class="section-title">Importer de la presse</h1>
      </div>
    </div>

    <div class="subtabs-bar" role="tablist" aria-label="Méthodes d'import">
      <button type="button" class="subtab-btn ${uiState.tab === 'paste' ? 'is-active' : ''}" data-import-tab="paste">
        1. Coller texte / Markdown
      </button>
      <button type="button" class="subtab-btn ${uiState.tab === 'file' ? 'is-active' : ''}" data-import-tab="file">
        2. Fichier local (.txt, .md, .html)
      </button>
      <button type="button" class="subtab-btn ${uiState.tab === 'url_rss' ? 'is-active' : ''}" data-import-tab="url_rss">
        3. URL &amp; Flux RSS
      </button>
    </div>

    ${tabBodyHtml}
  `;

  bindImporterEvents(container, feeds, ctx);
}

function bindImporterEvents(container, feeds, ctx) {
  // Changement de sous-onglet
  container.querySelectorAll('[data-import-tab]').forEach((btn) => {
    btn.onclick = () => {
      uiState.tab = btn.dataset.importTab;
      renderImporterView(container, ctx);
    };
  });

  // --- Onglet 1 : Coller texte / Markdown ---
  const pasteForm = container.querySelector('#paste-import-form');
  if (pasteForm) {
    const titleInput = container.querySelector('#paste-title');
    const sourceInput = container.querySelector('#paste-source');
    const bodyInput = container.querySelector('#paste-body');

    titleInput.oninput = (e) => { uiState.pasteTitle = e.target.value; };
    sourceInput.oninput = (e) => { uiState.pasteSource = e.target.value; };
    bodyInput.oninput = (e) => { uiState.pasteBody = e.target.value; };

    container.querySelectorAll('[data-source-preset]').forEach((chip) => {
      chip.onclick = () => {
        uiState.pasteSource = chip.dataset.sourcePreset;
        sourceInput.value = uiState.pasteSource;
        container.querySelectorAll('[data-source-preset]').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
      };
    });

    container.querySelector('#paste-clear-btn').onclick = () => {
      uiState.pasteTitle = '';
      uiState.pasteBody = '';
      renderImporterView(container, ctx);
    };

    pasteForm.onsubmit = async (e) => {
      e.preventDefault();
      const saved = await persistAndOpenArticle({
        title: titleInput.value,
        source: sourceInput.value,
        rawText: bodyInput.value
      }, ctx);
      if (saved) {
        uiState.pasteTitle = '';
        uiState.pasteBody = '';
      }
    };
  }

  // --- Onglet 2 : Fichier local ---
  const triggerPicker = container.querySelector('#trigger-file-picker');
  const fileInput = container.querySelector('#local-file-input');
  if (triggerPicker && fileInput) {
    triggerPicker.onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const file = fileInput.files?.[0];
      if (!file) return;

      const text = await file.text();
      const isHtml = /\.html?$/i.test(file.name) || /<html|<article|<body/i.test(text.slice(0, 600));

      if (isHtml) {
        const extracted = extractArticleFromHtml(text, '');
        uiState.fileDraft = {
          filename: file.name,
          title: extracted.title,
          source: extracted.source,
          author: extracted.author,
          rawText: extracted.rawText
        };
      } else {
        const cleanedTitle = detectTitleFromText(text) || file.name.replace(/\.(txt|md|markdown)$/i, '');
        uiState.fileDraft = {
          filename: file.name,
          title: cleanedTitle,
          source: 'Fichier local',
          author: '',
          rawText: text.trim()
        };
      }
      renderImporterView(container, ctx);
    };
  }

  const fileDraftForm = container.querySelector('#file-draft-form');
  if (fileDraftForm && uiState.fileDraft) {
    fileDraftForm.onsubmit = async (e) => {
      e.preventDefault();
      const title = container.querySelector('#file-draft-title').value;
      const source = container.querySelector('#file-draft-source').value;
      const draft = uiState.fileDraft;
      const saved = await persistAndOpenArticle({
        title,
        source,
        author: draft.author,
        rawText: draft.rawText
      }, ctx);
      if (saved) {
        uiState.fileDraft = null;
      }
    };

    container.querySelector('#file-draft-cancel').onclick = () => {
      uiState.fileDraft = null;
      renderImporterView(container, ctx);
    };
  }

  // --- Onglet 3 : URL & RSS ---
  const gotoSettingsBtn = container.querySelector('[data-goto-settings]');
  if (gotoSettingsBtn) {
    gotoSettingsBtn.onclick = () => ctx.navigate('settings');
  }

  const urlForm = container.querySelector('#url-import-form');
  if (urlForm) {
    const urlInput = container.querySelector('#url-import-input');
    urlInput.oninput = (e) => { uiState.urlInput = e.target.value; };

    urlForm.onsubmit = async (e) => {
      e.preventDefault();
      const targetUrl = urlInput.value.trim();
      if (!targetUrl) return;

      uiState.busyMessage = 'Extraction Readability de l’article en cours…';
      renderImporterView(container, ctx);

      try {
        const settings = loadSettings();
        const extracted = await fetchArticleFromUrl(targetUrl, settings.corsProxyUrl);
        uiState.busyMessage = '';
        uiState.urlInput = '';
        await persistAndOpenArticle(extracted, ctx);
      } catch (err) {
        uiState.busyMessage = '';
        ctx.showStatus(err.message || 'Impossible d’extraire cette URL.', 'error');
        renderImporterView(container, ctx);
      }
    };
  }

  // Chargement d'un flux RSS
  container.querySelectorAll('[data-load-feed]').forEach((btn) => {
    btn.onclick = async () => {
      const feed = feeds.find((f) => f.id === btn.dataset.loadFeed);
      if (!feed) return;

      uiState.activeFeedId = feed.id;
      uiState.rssError = '';
      uiState.busyMessage = `Chargement du flux ${feed.name}…`;
      renderImporterView(container, ctx);

      try {
        const settings = loadSettings();
        uiState.rssItems = await fetchRssFeed(feed, settings.corsProxyUrl);
        uiState.busyMessage = '';
        if (!uiState.rssItems.length) {
          uiState.rssError = 'Ce flux ne contient aucun article récent.';
        }
      } catch (err) {
        uiState.busyMessage = '';
        uiState.rssItems = [];
        uiState.rssError = err.message || 'Erreur lors du chargement du flux RSS.';
      }
      renderImporterView(container, ctx);
    };
  });

  // Suppression d'un flux RSS
  container.querySelectorAll('[data-delete-feed]').forEach((btn) => {
    btn.onclick = async () => {
      await deleteFeed(btn.dataset.deleteFeed);
      if (uiState.activeFeedId === btn.dataset.deleteFeed) {
        uiState.activeFeedId = null;
        uiState.rssItems = [];
      }
      ctx.showStatus('Flux RSS supprimé.', 'success');
      renderImporterView(container, ctx);
    };
  });

  // Ajout d'un flux RSS personnalisé
  const addFeedForm = container.querySelector('#add-feed-form');
  if (addFeedForm) {
    const nameIn = container.querySelector('#new-feed-name');
    const urlIn = container.querySelector('#new-feed-url');
    nameIn.oninput = (e) => { uiState.newFeedName = e.target.value; };
    urlIn.oninput = (e) => { uiState.newFeedUrl = e.target.value; };

    addFeedForm.onsubmit = async (e) => {
      e.preventDefault();
      const name = nameIn.value.trim();
      const url = urlIn.value.trim();
      if (!name || !/^https?:\/\//i.test(url)) {
        ctx.showStatus('Renseignez un nom et une URL RSS valide (http/https).', 'error');
        return;
      }
      await saveFeed({
        id: createId('feed'),
        name,
        url,
        category: 'Personnalisé',
        enabled: true
      });
      uiState.newFeedName = '';
      uiState.newFeedUrl = '';
      ctx.showStatus(`Flux « ${name} » ajouté.`, 'success');
      renderImporterView(container, ctx);
    };
  }

  // Import en 1 clic d'un article issu d'un flux RSS
  container.querySelectorAll('[data-import-rss-index]').forEach((btn) => {
    btn.onclick = async () => {
      const item = uiState.rssItems[Number(btn.dataset.importRssIndex)];
      if (!item) return;

      uiState.busyMessage = `Téléchargement de « ${item.title.slice(0, 48)}… »`;
      renderImporterView(container, ctx);

      const settings = loadSettings();
      let articleData = null;

      // 1. Tenter l'extraction complète depuis le lien de l'article
      if (item.link) {
        try {
          articleData = await fetchArticleFromUrl(item.link, settings.corsProxyUrl);
          articleData.source = item.source || articleData.source;
          if (!articleData.title) articleData.title = item.title;
        } catch {
          articleData = null;
        }
      }

      // 2. Repli intelligent sur le contenu HTML embarqué du flux RSS (utile en cas de paywall)
      if (!articleData && item.embeddedHtml) {
        const fromFeed = extractArticleFromHtml(item.embeddedHtml, item.link || '');
        if (fromFeed.rawText && fromFeed.rawText.length >= 60) {
          articleData = {
            title: item.title,
            source: item.source,
            author: fromFeed.author,
            url: item.link || '',
            rawText: fromFeed.rawText
          };
        }
      }

      uiState.busyMessage = '';

      if (!articleData) {
        ctx.showStatus(
          'Impossible de récupérer le texte intégral (paywall ou blocage CORS). Essayez de copier-coller l’article.',
          'error'
        );
        renderImporterView(container, ctx);
        return;
      }

      await persistAndOpenArticle(articleData, ctx);
    };
  });
}
