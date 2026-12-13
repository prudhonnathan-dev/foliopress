/**
 * FolioPress — Données initiales de démonstration et flux RSS anglophones par défaut.
 * Permet de tester immédiatement la pagination, le Tap-to-Select, les phrasal verbs,
 * les surlignages Kaleido 3 / N&B et les exports dès le premier lancement hors-ligne.
 */

import { tokenizeArticle } from './tokenizer.js';

export const DEFAULT_RSS_FEEDS = [
  {
    id: 'feed_guardian_world',
    name: 'The Guardian — World',
    url: 'https://www.theguardian.com/world/rss',
    category: 'International',
    enabled: true
  },
  {
    id: 'feed_guardian_business',
    name: 'The Guardian — Business',
    url: 'https://www.theguardian.com/uk/business/rss',
    category: 'Économie',
    enabled: true
  },
  {
    id: 'feed_bbc_world',
    name: 'BBC News — World',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    category: 'International',
    enabled: true
  },
  {
    id: 'feed_bbc_business',
    name: 'BBC News — Business',
    url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    category: 'Économie',
    enabled: true
  },
  {
    id: 'feed_npr_world',
    name: 'NPR — World News',
    url: 'https://feeds.npr.org/1004/rss.xml',
    category: 'International (US)',
    enabled: true
  },
  {
    id: 'feed_economist_leaders',
    name: 'The Economist — Leaders',
    url: 'https://www.economist.com/leaders/rss.xml',
    category: 'Analyse',
    enabled: true
  }
];

const SAMPLE_ARTICLE_1_TEXT = `Across Europe, grid operators are scrambling to keep up with an unprecedented surge in electricity demand. For more than a decade, energy policy focused primarily on building wind turbines and solar farms. Yet even as clean generation soared, the high-voltage cables required to ferry power from windy northern coasts to industrial heartlands fell badly behind schedule.

Now governments are having to face up to a stark engineering bottleneck. In Britain and Germany alike, renewable developers routinely wait up to seven years before their projects can hook up to the national grid. Meanwhile, energy-hungry data centres and heat pumps are piling fresh strain onto ageing substations that were built in the post-war era.

## Why permitting slowed everything down

On paper, Europe’s long-term ambition looks watertight. Brussels wants renewables to supply nearly half of the bloc’s energy by the end of the decade. In practice, however, local opposition and labyrinthine planning rules have repeatedly held up new transmission lines. Landowners balk at steel pylons crossing scenic valleys, while burying cables underground can triple upfront costs.

> “Generating clean electricity is only half the battle; unless you can move electrons reliably across borders, consumers end up footing the bill twice,” argues Dr. Hannah Mercer, an energy economist in London.

When bottlenecks occur, grid managers must pay wind farms in Scotland or northern Germany to switch off, and simultaneously fire up gas-fired power stations farther south. Those curtailment payments have ballooned into billions of euros a year—a costly paradox that undermines public backing for the energy transition.

## A pragmatic shift in policy

Belatedly, policymakers are beginning to cut through red tape. Several ministries have designated cross-border interconnectors as projects of overriding public interest, trimming appeal windows and offering direct bill rebates to communities living near new lines. At the same time, utilities are rolling out dynamic line-rating sensors that squeeze extra capacity out of existing wires on breezy days.

Nevertheless, engineers caution against expecting an overnight fix. Transformers and specialised switchgear remain in tight global supply, and manufacturers are reluctant to expand factory floors without binding multi-year orders. If Europe wishes to rein in power prices and shore up industrial competitiveness, steady grid investment will have to outlast the electoral cycle.`;

const SAMPLE_ARTICLE_2_TEXT = `In the quiet reading rooms of university libraries from Oxford to Boston, a subtle comeback is under way. After a decade in which digital subscriptions seemed poised to sweep aside print altogether, a growing cohort of younger readers is deliberately turning back to long-form journalism on paper and e-ink tablets.

The appeal is not mere nostalgia. Many subscribers say they feel worn out by the relentless churn of push alerts, autoplay videos and algorithmic feeds that fracture attention into ten-second bursts. By contrast, a finite edition—whether stapled newsprint or a paginated digital folio—offers a clear beginning, a middle and, crucially, an end.

## The economics of calmer reading

For publishers, this shift comes at a pivotal moment. Advertising revenue tied to viral clicks has proved fickle, and search traffic has become harder to count on. As a result, flagship newspapers are doubling down on loyal paying readers who linger over weekend essays rather than skimming headlines on social media.

Several broadsheets have redesigned their digital editions to curb distractions, stripping away flashing sidebars and bundling weekly features into curated packages. Early figures suggest that subscribers who adopt a slower reading habit are far less likely to cancel when renewal notices land in their inbox.

## Learning a language at human speed

Educators note an unexpected side effect: calm, paginated reading is remarkably effective for mastering foreign-language nuance. When readers are not tempted to scroll endlessly, they pause to weigh idioms, notice how journalists hedge claims, and absorb collocations in their natural habitat. In an era of frictionless skimming, slowing down may turn out to be the sharpest competitive edge of all.`;

/**
 * Trouve les indices de mots exacts d'une sous-chaîne dans un article tokenisé
 * afin de poser proprement les annotations d'exemple initiales.
 */
function findRangeForPhrase(blocks, targetPhrase) {
  const words = [];
  for (const block of blocks) {
    for (const tok of block.tokens) {
      if (tok.kind === 'word') words.push(tok);
    }
  }
  const targetParts = targetPhrase.toLowerCase().split(/\s+/);
  for (let i = 0; i <= words.length - targetParts.length; i += 1) {
    let ok = true;
    for (let j = 0; j < targetParts.length; j += 1) {
      if (words[i + j].text.toLowerCase() !== targetParts[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return {
        startWordIndex: words[i].wi,
        endWordIndex: words[i + targetParts.length - 1].wi,
        sentenceIndex: words[i].si
      };
    }
  }
  return null;
}

/**
 * Construit les articles et annotations de démonstration prêts à insérer dans IndexedDB.
 */
export function buildInitialSamples() {
  const now = Date.now();

  const title1 = 'Europe’s Power Grids Race to Keep Up With the Green Transition';
  const tok1 = tokenizeArticle(SAMPLE_ARTICLE_1_TEXT, title1);
  const article1 = {
    id: 'sample_article_economist_grid',
    title: title1,
    source: 'The Economist',
    author: 'Energy & Infrastructure Desk',
    url: '',
    rawText: SAMPLE_ARTICLE_1_TEXT,
    blocks: tok1.blocks,
    sentences: tok1.sentences,
    wordCount: tok1.wordCount,
    status: 'reading',
    lastWordIndex: 0,
    progressPct: 18,
    createdAt: now - 3600 * 1000 * 5,
    updatedAt: now - 3600 * 1000 * 1,
    isSample: true
  };

  const title2 = 'Why a New Generation of Readers Is Embracing Slow Journalism';
  const tok2 = tokenizeArticle(SAMPLE_ARTICLE_2_TEXT, title2);
  const article2 = {
    id: 'sample_article_guardian_slow_reading',
    title: title2,
    source: 'The Guardian',
    author: 'Media & Culture',
    url: '',
    rawText: SAMPLE_ARTICLE_2_TEXT,
    blocks: tok2.blocks,
    sentences: tok2.sentences,
    wordCount: tok2.wordCount,
    status: 'unread',
    lastWordIndex: 0,
    progressPct: 0,
    createdAt: now - 3600 * 1000 * 24,
    updatedAt: now - 3600 * 1000 * 24,
    isSample: true
  };

  const sampleAnnsSpec = [
    {
      id: 'sample_ann_1',
      phrase: 'keep up with',
      canonicalForm: 'to keep up with',
      translationFr: 'suivre le rythme de',
      nuance: 'Phrasal verb courant en presse économique',
      category: 'idiom'
    },
    {
      id: 'sample_ann_2',
      phrase: 'bottleneck',
      canonicalForm: 'bottleneck',
      translationFr: 'goulet d’étranglement',
      nuance: 'Métaphore industrielle et logistique',
      category: 'vocab'
    },
    {
      id: 'sample_ann_3',
      phrase: 'In practice, however',
      phraseLookup: 'In practice',
      canonicalForm: 'in practice',
      translationFr: 'dans les faits / en pratique',
      nuance: 'Connecteur journalistique d’opposition (souvent face à « on paper »)',
      category: 'discourse'
    },
    {
      id: 'sample_ann_4',
      phrase: 'rein in',
      canonicalForm: 'to rein in',
      translationFr: 'maîtriser / juguler',
      nuance: 'Phrasal verb très fréquent pour les prix ou l’inflation',
      category: 'idiom'
    }
  ];

  const annotations = [];
  for (const spec of sampleAnnsSpec) {
    const range = findRangeForPhrase(article1.blocks, spec.phraseLookup || spec.phrase);
    if (!range) continue;
    annotations.push({
      id: spec.id,
      articleId: article1.id,
      articleTitle: article1.title,
      source: article1.source,
      expression: spec.phraseLookup || spec.phrase,
      canonicalForm: spec.canonicalForm,
      translationFr: spec.translationFr,
      nuance: spec.nuance,
      sentence: article1.sentences[range.sentenceIndex] || '',
      startWordIndex: range.startWordIndex,
      endWordIndex: range.endWordIndex,
      sentenceIndex: range.sentenceIndex,
      category: spec.category,
      createdAt: now - 1800 * 1000
    });
  }

  return {
    articles: [article1, article2],
    annotations,
    feeds: DEFAULT_RSS_FEEDS
  };
}
