/**
 * FolioPress — Vue Paramètres.
 * - Mode Couleur Kaleido 3 / Noir & Blanc pur (aperçu instantané)
 * - Auto-actualisation du kiosque d'actualités & Titres en français
 * - Moteur de traduction EN → FR (Gratuit direct, Gemini, OpenAI-compatible, MyMemory)
 * - Proxy CORS personnel pré-configuré + Sauvegarde/Restauration JSON.
 */

import { restoreDatabase, saveAnnotation, saveArticle, saveFeed } from '../db.js';
import { exportDatabaseJson } from '../exporter.js';
import { buildInitialSamples } from '../samples.js';
import { CATEGORIES, MARGIN_PRESETS, escapeHtml, loadSettings, saveSettings } from '../state.js';
import { resolveActiveProvider, translateExpression } from '../translator.js';

let testResultHtml = '';

export async function renderSettingsView(container, ctx) {
  const settings = loadSettings();
  const effectiveProvider = resolveActiveProvider(settings);

  const providerBadgeLabel =
    effectiveProvider === 'gemini' ? 'Gemini actif'
      : effectiveProvider === 'openai' ? 'OpenAI actif'
        : effectiveProvider === 'mymemory' ? 'Secours MyMemory'
          : 'Gratuit EN→FR actif';

  container.innerHTML = `
    <div class="section-head">
      <div>
        <span class="kicker-pill">Configuration locale &amp; BOOX E-Ink</span>
        <h1 class="section-title">Paramètres</h1>
      </div>
    </div>

    <div class="settings-grid">
      <!-- 1. Affichage E-Ink & Kiosque -->
      <section class="settings-card">
        <div class="settings-card-head">
          <h2 class="settings-card-title">Affichage E-Ink &amp; Kiosque</h2>
          <span class="badge ${settings.theme === 'bw' ? 'badge-plain' : 'badge-vocab'}">
            ${settings.theme === 'bw' ? 'Noir & Blanc pur' : 'Couleur Kaleido 3'}
          </span>
        </div>

        <div class="field-group">
          <span class="field-label">Mode d’affichage de la tablette</span>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="button" class="btn ${settings.theme === 'color' ? 'btn-primary' : ''}" id="set-theme-color">
              Couleur Kaleido 3
            </button>
            <button type="button" class="btn ${settings.theme === 'bw' ? 'btn-primary' : ''}" id="set-theme-bw">
              Noir &amp; Blanc pur
            </button>
          </div>
          <span class="field-hint">
            En mode Noir &amp; Blanc pur, les surlignages deviennent des soulignements pleins, tiretés ou encadrés nets à contraste maximal.
          </span>
        </div>

        <div style="padding:12px 14px; border:1.5px solid #000; border-radius:10px; font-family:var(--font-reader); font-size:1.02rem; line-height:1.7;">
          Aperçu :
          <span class="w hl-vocab">bottleneck</span>,
          <span class="w hl-idiom">keep up with</span>,
          <span class="w hl-discourse hl-discourse-start hl-discourse-end">In practice</span>.
        </div>

        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap:10px;">
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label" for="set-fontsize">Police (${settings.fontSize}px)</label>
            <select id="set-fontsize" class="select">
              ${Array.from({ length: 15 }, (_, i) => 16 + i).map((sz) => `
                <option value="${sz}" ${settings.fontSize === sz ? 'selected' : ''}>${sz} px</option>
              `).join('')}
            </select>
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label" for="set-margins">Marges</label>
            <select id="set-margins" class="select">
              ${Object.values(MARGIN_PRESETS).map((m) => `
                <option value="${m.id}" ${settings.marginPreset === m.id ? 'selected' : ''}>${escapeHtml(m.label)}</option>
              `).join('')}
            </select>
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label" for="set-def-cat">Catégorie défaut</label>
            <select id="set-def-cat" class="select">
              ${Object.values(CATEGORIES).map((c) => `
                <option value="${c.id}" ${settings.defaultCategory === c.id ? 'selected' : ''}>${escapeHtml(c.shortLabel)}</option>
              `).join('')}
            </select>
          </div>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap; padding-top:8px; border-top:1.5px solid #000;">
          <label class="toggle-chip">
            <input type="checkbox" id="set-autorefresh" ${settings.autoRefreshNews !== false ? 'checked' : ''}>
            <span>Actualiser automatiquement les journaux à chaque ouverture</span>
          </label>
          <label class="toggle-chip">
            <input type="checkbox" id="set-fr-headlines" ${settings.showFrenchHeadlines ? 'checked' : ''}>
            <span>Afficher les titres traduits en français dans le Kiosque</span>
          </label>
        </div>
      </section>

      <!-- 2. Moteur de traduction EN -> FR -->
      <section class="settings-card">
        <div class="settings-card-head">
          <h2 class="settings-card-title">Traduction EN → FR</h2>
          <span class="badge ${effectiveProvider === 'gemini' || effectiveProvider === 'openai' ? 'badge-discourse' : 'badge-idiom'}">
            ${escapeHtml(providerBadgeLabel)}
          </span>
        </div>

        ${effectiveProvider === 'free' ? `
          <div class="callout-box is-green">
            <strong>Traduction gratuite sans clé active :</strong> fonctionne immédiatement pour les mots, les phrases, les titres et le mode bilingue EN+FR. Vous pouvez aussi ajouter une clé Gemini ou OpenAI ci-dessous pour des nuances éditoriales encore plus poussées.
          </div>
        ` : effectiveProvider === 'mymemory' ? `
          <div class="callout-box">
            <strong>Secours MyMemory actif :</strong> quota anonyme limité. Revenez au mode « Gratuit direct » ou ajoutez une clé Gemini/OpenAI pour un confort optimal.
          </div>
        ` : `
          <div class="callout-box is-green">
            <strong>Traduction IA contextuelle active :</strong> prompt presse EN → FR structuré en JSON (traduction dans la phrase, forme canonique et nuance). Clé stockée uniquement dans <code>localStorage</code>.
          </div>
        `}

        <form id="translator-settings-form">
          <div class="field-group">
            <label class="field-label" for="set-provider">Fournisseur de traduction</label>
            <select id="set-provider" class="select">
              <option value="free" ${settings.provider === 'free' ? 'selected' : ''}>Gratuit direct EN → FR (sans clé, recommandé)</option>
              <option value="gemini" ${settings.provider === 'gemini' ? 'selected' : ''}>Google Gemini API (traduction IA contextuelle)</option>
              <option value="openai" ${settings.provider === 'openai' ? 'selected' : ''}>Endpoint compatible OpenAI (OpenAI, Groq, Mistral…)</option>
              <option value="mymemory" ${settings.provider === 'mymemory' ? 'selected' : ''}>Secours MyMemory (en|fr)</option>
            </select>
          </div>

          ${settings.provider === 'gemini' ? `
            <div class="field-group">
              <label class="field-label" for="set-gemini-key">Clé API Gemini (stockée uniquement en localStorage)</label>
              <input type="password" id="set-gemini-key" class="input" autocomplete="off" placeholder="AIza…" value="${escapeHtml(settings.geminiApiKey)}">
            </div>
            <div class="field-group">
              <label class="field-label" for="set-gemini-model">Modèle Gemini</label>
              <input type="text" id="set-gemini-model" class="input" value="${escapeHtml(settings.geminiModel)}">
            </div>
          ` : ''}

          ${settings.provider === 'openai' ? `
            <div class="field-group">
              <label class="field-label" for="set-openai-endpoint">URL de l’endpoint Chat Completions</label>
              <input type="url" id="set-openai-endpoint" class="input" value="${escapeHtml(settings.openaiEndpoint)}">
            </div>
            <div class="field-group">
              <label class="field-label" for="set-openai-key">Clé API (Bearer token)</label>
              <input type="password" id="set-openai-key" class="input" autocomplete="off" placeholder="sk-…" value="${escapeHtml(settings.openaiApiKey)}">
            </div>
            <div class="field-group">
              <label class="field-label" for="set-openai-model">Modèle</label>
              <input type="text" id="set-openai-model" class="input" value="${escapeHtml(settings.openaiModel)}">
            </div>
          ` : ''}

          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">Enregistrer</button>
            <button type="button" class="btn btn-accent-blue" id="test-translator-btn">Tester EN → FR</button>
          </div>
        </form>

        ${testResultHtml}
      </section>

      <!-- 3. Proxy CORS personnel -->
      <section class="settings-card">
        <div class="settings-card-head">
          <h2 class="settings-card-title">Proxy CORS (Kiosque RSS &amp; URL)</h2>
          <span class="badge badge-discourse">Déployé</span>
        </div>

        <form id="proxy-settings-form">
          <div class="field-group">
            <label class="field-label" for="set-cors-proxy">URL du Cloudflare Worker</label>
            <input type="url" id="set-cors-proxy" class="input" placeholder="https://mon-proxy.workers.dev/?url=" value="${escapeHtml(settings.corsProxyUrl)}">
            <span class="field-hint">
              Votre proxy personnel est pré-configuré pour charger en direct les flux de The Guardian, BBC News, NPR, France 24, Al Jazeera, DW, The Conversation, Ars Technica et CNBC.
            </span>
          </div>
          <button type="submit" class="btn btn-primary">Enregistrer le proxy</button>
        </form>
      </section>

      <!-- 4. Sauvegarde & Restauration JSON -->
      <section class="settings-card">
        <div class="settings-card-head">
          <h2 class="settings-card-title">Sauvegarde &amp; Transfert JSON</h2>
          <span class="badge badge-vocab">100 % local</span>
        </div>

        <p class="field-hint" style="margin:0;">
          Exportez toute votre base locale (articles, positions de lecture, annotations, traductions FR en cache, flux RSS) sans jamais inclure vos clés API.
        </p>

        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="backup-export-btn">
            Télécharger la sauvegarde (.json)
          </button>
        </div>

        <div style="padding-top:12px; border-top:1.5px solid #000;">
          <div class="field-group">
            <label class="field-label" for="restore-mode-select">Mode de restauration</label>
            <select id="restore-mode-select" class="select">
              <option value="merge">Fusionner avec les données existantes (recommandé)</option>
              <option value="replace">Remplacer toute la base actuelle</option>
            </select>
          </div>
          <input type="file" id="backup-import-input" accept=".json,application/json" hidden>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="button" class="btn btn-accent-yellow" id="backup-import-btn">
              Restaurer (.json)
            </button>
            <button type="button" class="btn" id="restore-samples-btn">
              Recharger le catalogue initial
            </button>
          </div>
        </div>
      </section>
    </div>
  `;

  container.querySelector('#set-theme-color').onclick = () => {
    saveSettings({ theme: 'color' });
    renderSettingsView(container, ctx);
  };

  container.querySelector('#set-theme-bw').onclick = () => {
    saveSettings({ theme: 'bw' });
    renderSettingsView(container, ctx);
  };

  container.querySelector('#set-fontsize').onchange = (e) => {
    saveSettings({ fontSize: Number(e.target.value) });
    renderSettingsView(container, ctx);
  };

  container.querySelector('#set-margins').onchange = (e) => {
    saveSettings({ marginPreset: e.target.value });
    renderSettingsView(container, ctx);
  };

  container.querySelector('#set-def-cat').onchange = (e) => {
    saveSettings({ defaultCategory: e.target.value });
    renderSettingsView(container, ctx);
  };

  container.querySelector('#set-autorefresh').onchange = (e) => {
    saveSettings({ autoRefreshNews: e.target.checked });
  };

  container.querySelector('#set-fr-headlines').onchange = (e) => {
    saveSettings({ showFrenchHeadlines: e.target.checked });
  };

  const providerSelect = container.querySelector('#set-provider');
  providerSelect.onchange = () => {
    saveSettings({
      provider: providerSelect.value,
      explicitMyMemory: providerSelect.value === 'mymemory'
    });
    testResultHtml = '';
    renderSettingsView(container, ctx);
  };

  const readTranslatorForm = () => {
    const patch = {
      provider: providerSelect.value,
      explicitMyMemory: providerSelect.value === 'mymemory'
    };
    const gk = container.querySelector('#set-gemini-key');
    const gm = container.querySelector('#set-gemini-model');
    const oe = container.querySelector('#set-openai-endpoint');
    const ok = container.querySelector('#set-openai-key');
    const om = container.querySelector('#set-openai-model');

    if (gk) patch.geminiApiKey = gk.value.trim();
    if (gm) patch.geminiModel = gm.value.trim() || 'gemini-2.5-flash';
    if (oe) patch.openaiEndpoint = oe.value.trim() || 'https://api.openai.com/v1/chat/completions';
    if (ok) patch.openaiApiKey = ok.value.trim();
    if (om) patch.openaiModel = om.value.trim() || 'gpt-4o-mini';
    return saveSettings(patch);
  };

  container.querySelector('#translator-settings-form').onsubmit = (e) => {
    e.preventDefault();
    readTranslatorForm();
    ctx.showStatus('Moteur de traduction enregistré.', 'success');
    renderSettingsView(container, ctx);
  };

  container.querySelector('#test-translator-btn').onclick = async () => {
    const current = readTranslatorForm();
    testResultHtml = '<div class="callout-box">[ Test en cours sur « rein in »… ]</div>';
    renderSettingsView(container, ctx);

    const res = await translateExpression({
      expression: 'rein in',
      sentence: 'Central banks struggled to rein in persistent inflation without triggering a downturn.',
      settings: current,
      skipCache: true
    });

    if (res.error || res.offline) {
      testResultHtml = `<div class="callout-box is-coral"><strong>Échec du test :</strong> ${escapeHtml(res.error || 'Hors connexion')}</div>`;
    } else {
      testResultHtml = `
        <div class="callout-box is-green">
          <strong>Test réussi (${escapeHtml(res.providerLabel)}) :</strong><br>
          « rein in » → <strong>${escapeHtml(res.traduction_fr)}</strong>
          (forme canonique : <code>${escapeHtml(res.forme_canonique)}</code>)
          ${res.nuance ? `<br><small>${escapeHtml(res.nuance)}</small>` : ''}
        </div>
      `;
    }
    renderSettingsView(container, ctx);
  };

  container.querySelector('#proxy-settings-form').onsubmit = (e) => {
    e.preventDefault();
    const proxyVal = container.querySelector('#set-cors-proxy').value.trim();
    saveSettings({ corsProxyUrl: proxyVal, explicitEmptyProxy: !proxyVal });
    ctx.showStatus(proxyVal ? 'Proxy CORS personnel enregistré.' : 'Proxy CORS vidé.', 'success');
    renderSettingsView(container, ctx);
  };

  container.querySelector('#backup-export-btn').onclick = async () => {
    await exportDatabaseJson(loadSettings());
    ctx.showStatus('Sauvegarde JSON téléchargée.', 'success');
  };

  const importInput = container.querySelector('#backup-import-input');
  container.querySelector('#backup-import-btn').onclick = () => importInput.click();
  importInput.onchange = async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || (!Array.isArray(parsed.articles) && !Array.isArray(parsed.annotations))) {
        throw new Error('Format de sauvegarde FolioPress non reconnu.');
      }
      const mode = container.querySelector('#restore-mode-select').value;
      await restoreDatabase(parsed, mode);
      if (parsed.settings && typeof parsed.settings === 'object') {
        const { geminiApiKey, openaiApiKey, ...safe } = parsed.settings;
        void geminiApiKey;
        void openaiApiKey;
        saveSettings(safe);
      }
      await ctx.refreshGlobalCounters();
      ctx.showStatus(
        `Restauration réussie : ${(parsed.articles || []).length} articles, ${(parsed.annotations || []).length} annotations.`,
        'success'
      );
      renderSettingsView(container, ctx);
    } catch (err) {
      ctx.showStatus(`Erreur de restauration : ${err.message}`, 'error');
    } finally {
      importInput.value = '';
    }
  };

  container.querySelector('#restore-samples-btn').onclick = async () => {
    const samples = buildInitialSamples();
    for (const art of samples.articles) await saveArticle(art);
    for (const ann of samples.annotations) await saveAnnotation(ann);
    for (const feed of samples.feeds) await saveFeed(feed);
    await ctx.refreshGlobalCounters();
    ctx.showStatus('Catalogue initial et 16 flux RSS rechargés.', 'success');
  };
}
