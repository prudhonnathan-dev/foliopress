/**
 * FolioPress — Exports de révision en 1 clic :
 * 1. Export Anki (.tsv UTF-8, Recto gras ou texte à trou Cloze {{c1::...}}, Verso FR + nuance + source, Tags propres)
 * 2. Export Fiche Markdown (.md)
 * 3. Export PDF natif BOOX via feuille d'impression dédiée (@media print)
 * 4. Sauvegarde / Restauration JSON complète de la base IndexedDB
 */

import { CATEGORIES, escapeHtml, formatDateFr, getExportableSettings, highlightExpressionInSentenceHtml } from './state.js';
import { dumpDatabase } from './db.js';

/**
 * Déclenche un téléchargement de fichier texte UTF-8 côté client.
 */
function triggerDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Nettoie une chaîne en tag Anki valide (minuscules, sans espaces ni accents).
 */
function sanitizeAnkiTag(raw) {
  return String(raw || 'presse')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'presse';
}

/**
 * Nettoie une cellule TSV pour garantir 1 seule ligne sans tabulations parasites.
 */
function sanitizeTsvCell(str) {
  return String(str ?? '')
    .replace(/\t/g, ' ')
    .replace(/\r?\n/g, '<br>')
    .trim();
}

/**
 * Remplace l'expression cible par un texte à trou Anki {{c1::...}} dans la phrase.
 */
function buildClozeSentenceHtml(sentence, expression) {
  const safeSentence = escapeHtml(sentence || '');
  const cleanExpr = String(expression || '').trim();
  if (!cleanExpr) return safeSentence;

  const escapedRegex = escapeHtml(cleanExpr).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(${escapedRegex})`, 'i');
  if (pattern.test(safeSentence)) {
    return safeSentence.replace(pattern, '{{c1::$1}}');
  }
  return `${safeSentence}<br>{{c1::${escapeHtml(cleanExpr)}}}`;
}

/**
 * 1. Génère et télécharge un fichier Anki (.tsv UTF-8 prêt à importer).
 */
export function exportAnkiTsv(annotations, options = {}) {
  const {
    mode = 'bold',              // 'bold' | 'cloze'
    useCanonical = true,
    includeHeaders = true,
    filenamePrefix = 'foliopress-anki'
  } = options;

  const lines = [];
  if (includeHeaders) {
    lines.push('#separator:tab');
    lines.push('#html:true');
    lines.push('#tags column:3');
  }

  for (const ann of annotations) {
    const exprDisplay = (useCanonical && ann.canonicalForm) ? ann.canonicalForm : ann.expression;

    // Colonne 1 : Recto
    let frontHtml;
    if (mode === 'cloze') {
      const clozeSentence = buildClozeSentenceHtml(ann.sentence, ann.expression);
      const hintLine = (useCanonical && ann.canonicalForm && ann.canonicalForm.toLowerCase() !== ann.expression.toLowerCase())
        ? `<br><small><i>(${escapeHtml(ann.canonicalForm)})</i></small>`
        : '';
      frontHtml = `${clozeSentence}${hintLine}`;
    } else {
      const sentenceBold = highlightExpressionInSentenceHtml(ann.sentence, ann.expression);
      const subExpr = (useCanonical && ann.canonicalForm && ann.canonicalForm.toLowerCase() !== ann.expression.toLowerCase())
        ? ` <small>(dans le texte : ${escapeHtml(ann.expression)})</small>`
        : '';
      frontHtml = `<b>${escapeHtml(exprDisplay)}</b>${subExpr}<br><br>${sentenceBold}`;
    }

    // Colonne 2 : Verso
    const backParts = [`<b>${escapeHtml(ann.translationFr || '')}</b>`];
    if (ann.canonicalForm && mode === 'cloze') {
      backParts.push(`Forme canonique : <code>${escapeHtml(ann.canonicalForm)}</code>`);
    }
    if (ann.nuance) {
      backParts.push(`<i>${escapeHtml(ann.nuance)}</i>`);
    }
    const sourceLine = [ann.source, ann.articleTitle].filter(Boolean).join(' — ');
    if (sourceLine) {
      backParts.push(`<small>${escapeHtml(sourceLine)}</small>`);
    }
    const backHtml = backParts.join('<br>');

    // Colonne 3 : Tags (catégorie + nom du journal nettoyé)
    const catTag = CATEGORIES[ann.category]?.tag || 'vocabulaire';
    const sourceTag = sanitizeAnkiTag(ann.source);
    const tags = `foliopress ${catTag} ${sourceTag}`;

    lines.push([
      sanitizeTsvCell(frontHtml),
      sanitizeTsvCell(backHtml),
      sanitizeTsvCell(tags)
    ].join('\t'));
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const suffix = mode === 'cloze' ? 'cloze' : 'recto-verso';
  triggerDownload(
    `${filenamePrefix}-${suffix}-${stamp}.tsv`,
    `\uFEFF${lines.join('\n')}\n`,
    'text/tab-separated-values;charset=utf-8'
  );
}

/**
 * Met en gras l'expression dans une phrase au format Markdown.
 */
function boldExpressionMarkdown(sentence, expression) {
  const s = String(sentence || '').replace(/\|/g, '\\|').trim();
  const expr = String(expression || '').trim();
  if (!expr) return s;
  const escaped = expr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return s.replace(new RegExp(`(${escaped})`, 'i'), '**$1**');
}

/**
 * 2. Génère et télécharge une fiche de révision Markdown (.md).
 */
export function exportMarkdownSheet(annotations, meta = {}) {
  const title = meta.title || 'Fiche de révision — Presse anglophone (EN → FR)';
  const today = formatDateFr(Date.now());

  const lines = [
    `# ${title}`,
    '',
    `- **Date d'export** : ${today}`,
    `- **Nombre d'expressions** : ${annotations.length}`,
    ...(meta.source ? [`- **Journal / Source** : ${meta.source}`] : []),
    '',
    '| Expression (EN) | Forme canonique | Traduction contextuelle (FR) | Phrase d’exemple | Catégorie |',
    '| :--- | :--- | :--- | :--- | :--- |'
  ];

  for (const ann of annotations) {
    const catLabel = CATEGORIES[ann.category]?.label || 'Vocabulaire';
    const expr = String(ann.expression || '').replace(/\|/g, '\\|');
    const canonical = String(ann.canonicalForm || ann.expression || '').replace(/\|/g, '\\|');
    const fr = [ann.translationFr, ann.nuance ? `*(${ann.nuance})*` : '']
      .filter(Boolean)
      .join(' ')
      .replace(/\|/g, '\\|');
    const sentence = boldExpressionMarkdown(ann.sentence, ann.expression);

    lines.push(`| **${expr}** | \`${canonical}\` | ${fr} | ${sentence} | ${catLabel} |`);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    `foliopress-fiche-${stamp}.md`,
    `${lines.join('\n')}\n`,
    'text/markdown;charset=utf-8'
  );
}

/**
 * 3. Prépare la feuille d'impression dédiée (#print-sheet) et lance l'impression PDF native BOOX.
 */
export function printReviewPdf(annotations, meta = {}) {
  const sheet = document.getElementById('print-sheet');
  if (!sheet) return;

  const title = meta.title || 'Fiche de révision — Presse anglophone (EN → FR)';
  const today = formatDateFr(Date.now());

  const rowsHtml = annotations.map((ann) => {
    const cat = CATEGORIES[ann.category] || CATEGORIES.vocab;
    const showCanonical = ann.canonicalForm && ann.canonicalForm.toLowerCase() !== String(ann.expression || '').toLowerCase();
    const sentenceHtml = highlightExpressionInSentenceHtml(ann.sentence, ann.expression);

    return `
      <tr>
        <td style="width: 21%;">
          <div class="print-expr">${escapeHtml(ann.expression)}</div>
          ${showCanonical ? `<div class="print-canonical">${escapeHtml(ann.canonicalForm)}</div>` : ''}
        </td>
        <td style="width: 24%;">
          <div class="print-fr">${escapeHtml(ann.translationFr || '')}</div>
          ${ann.nuance ? `<div class="print-nuance">${escapeHtml(ann.nuance)}</div>` : ''}
        </td>
        <td style="width: 41%;">
          <div class="print-sentence">${sentenceHtml}</div>
          <div class="print-source">${escapeHtml([ann.source, ann.articleTitle].filter(Boolean).join(' — '))}</div>
        </td>
        <td style="width: 14%;">
          <span class="print-cat print-cat-${escapeHtml(cat.id)}">${escapeHtml(cat.shortLabel)}</span>
        </td>
      </tr>
    `;
  }).join('');

  sheet.innerHTML = `
    <div class="print-header">
      <div>
        <div class="print-brand">FolioPress · Fiche de révision EN → FR</div>
        <h1 class="print-title">${escapeHtml(title)}</h1>
      </div>
      <div class="print-meta">
        <div>${escapeHtml(today)}</div>
        <div><strong>${annotations.length}</strong> expression${annotations.length > 1 ? 's' : ''}</div>
      </div>
    </div>

    <table class="print-table">
      <thead>
        <tr>
          <th>Expression (EN)</th>
          <th>Traduction (FR)</th>
          <th>Phrase d’exemple</th>
          <th>Catégorie</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="print-footer">
      <span>Généré localement par FolioPress (E-Ink Reader)</span>
      <span>${escapeHtml(meta.source || 'Glossaire multi-sources')}</span>
    </div>
  `;

  window.print();
}

/**
 * 4. Exporte l'intégralité de la base IndexedDB + préférences non-secrètes en fichier JSON.
 */
export async function exportDatabaseJson(settings) {
  const dump = await dumpDatabase();
  const payload = {
    app: 'FolioPress',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: getExportableSettings(settings),
    ...dump
  };

  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    `foliopress-sauvegarde-${stamp}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}
