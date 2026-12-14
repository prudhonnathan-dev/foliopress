/**
 * FolioPress — Détecteur & Lexique intégré d'idiomes, phrasal verbs et tournures journalistiques EN → FR.
 * - Repère automatiquement les phrasal verbs, expressions idiomatiques (catégorie 'idiom')
 *   et connecteurs / tournures de presse (catégorie 'discourse') dans tout article anglophone
 *   (y compris les articles en direct de The Guardian, BBC News, NPR, etc.)
 * - Gère les formes conjuguées des verbes anglais (ex. "kept up with", "reining in", "doubled down on")
 * - Fournit une traduction française idiomatique immédiate (même hors-ligne !) lorsqu'une expression correspond.
 */

// Formes conjuguées courantes pour les verbes de phrasal verbs / idiomes de presse
const VERB_FORMS = {
  back: ['back', 'backs', 'backed', 'backing'],
  batten: ['batten', 'battens', 'battened', 'battening'],
  bear: ['bear', 'bears', 'bore', 'borne', 'bearing'],
  brace: ['brace', 'braces', 'braced', 'bracing'],
  break: ['break', 'breaks', 'broke', 'broken', 'breaking'],
  bridge: ['bridge', 'bridges', 'bridged', 'bridging'],
  bring: ['bring', 'brings', 'brought', 'bringing'],
  brush: ['brush', 'brushes', 'brushed', 'brushing'],
  buy: ['buy', 'buys', 'bought', 'buying'],
  call: ['call', 'calls', 'called', 'calling'],
  carry: ['carry', 'carries', 'carried', 'carrying'],
  catch: ['catch', 'catches', 'caught', 'catching'],
  choke: ['choke', 'chokes', 'choked', 'choking'],
  clamp: ['clamp', 'clamps', 'clamped', 'clamping'],
  come: ['come', 'comes', 'came', 'coming'],
  count: ['count', 'counts', 'counted', 'counting'],
  crack: ['crack', 'cracks', 'cracked', 'cracking'],
  cut: ['cut', 'cuts', 'cutting'],
  deal: ['deal', 'deals', 'dealt', 'dealing'],
  double: ['double', 'doubles', 'doubled', 'doubling'],
  draw: ['draw', 'draws', 'drew', 'drawn', 'drawing'],
  drift: ['drift', 'drifts', 'drifted', 'drifting'],
  drive: ['drive', 'drives', 'drove', 'driven', 'driving'],
  dust: ['dust', 'dusts', 'dusted', 'dusting'],
  eat: ['eat', 'eats', 'ate', 'eaten', 'eating'],
  end: ['end', 'ends', 'ended', 'ending'],
  face: ['face', 'faces', 'faced', 'facing'],
  fade: ['fade', 'fades', 'faded', 'fading'],
  fall: ['fall', 'falls', 'fell', 'fallen', 'falling'],
  fight: ['fight', 'fights', 'fought', 'fighting'],
  figure: ['figure', 'figures', 'figured', 'figuring'],
  find: ['find', 'finds', 'found', 'finding'],
  fire: ['fire', 'fires', 'fired', 'firing'],
  foot: ['foot', 'foots', 'footed', 'footing'],
  get: ['get', 'gets', 'got', 'gotten', 'getting'],
  give: ['give', 'gives', 'gave', 'given', 'giving'],
  go: ['go', 'goes', 'went', 'gone', 'going'],
  hand: ['hand', 'hands', 'handed', 'handing'],
  hinge: ['hinge', 'hinges', 'hinged', 'hinging'],
  hold: ['hold', 'holds', 'held', 'holding'],
  hollow: ['hollow', 'hollows', 'hollowed', 'hollowing'],
  hook: ['hook', 'hooks', 'hooked', 'hooking'],
  iron: ['iron', 'irons', 'ironed', 'ironing'],
  keep: ['keep', 'keeps', 'kept', 'keeping'],
  know: ['know', 'knows', 'knew', 'known', 'knowing'],
  lay: ['lay', 'lays', 'laid', 'laying'],
  lead: ['lead', 'leads', 'led', 'leading'],
  lock: ['lock', 'locks', 'locked', 'locking'],
  look: ['look', 'looks', 'looked', 'looking'],
  make: ['make', 'makes', 'made', 'making'],
  pan: ['pan', 'pans', 'panned', 'panning'],
  pave: ['pave', 'paves', 'paved', 'paving'],
  pay: ['pay', 'pays', 'paid', 'paying'],
  phase: ['phase', 'phases', 'phased', 'phasing'],
  pick: ['pick', 'picks', 'picked', 'picking'],
  pile: ['pile', 'piles', 'piled', 'piling'],
  play: ['play', 'plays', 'played', 'playing'],
  point: ['point', 'points', 'pointed', 'pointing'],
  power: ['power', 'powers', 'powered', 'powering'],
  price: ['price', 'prices', 'priced', 'pricing'],
  pull: ['pull', 'pulls', 'pulled', 'pulling'],
  push: ['push', 'pushes', 'pushed', 'pushing'],
  put: ['put', 'puts', 'putting'],
  rein: ['rein', 'reins', 'reined', 'reining'],
  rely: ['rely', 'relies', 'relied', 'relying'],
  roll: ['roll', 'rolls', 'rolled', 'rolling'],
  rule: ['rule', 'rules', 'ruled', 'ruling'],
  run: ['run', 'runs', 'ran', 'running'],
  scale: ['scale', 'scales', 'scaled', 'scaling'],
  set: ['set', 'sets', 'setting'],
  shed: ['shed', 'sheds', 'shedding'],
  shore: ['shore', 'shores', 'shored', 'shoring'],
  show: ['show', 'shows', 'showed', 'shown', 'showing'],
  slow: ['slow', 'slows', 'slowed', 'slowing'],
  sort: ['sort', 'sorts', 'sorted', 'sorting'],
  speak: ['speak', 'speaks', 'spoke', 'spoken', 'speaking'],
  spill: ['spill', 'spills', 'spilled', 'spilt', 'spilling'],
  spring: ['spring', 'springs', 'sprang', 'sprung', 'springing'],
  stage: ['stage', 'stages', 'staged', 'staging'],
  stand: ['stand', 'stands', 'stood', 'standing'],
  stem: ['stem', 'stems', 'stemmed', 'stemming'],
  step: ['step', 'steps', 'stepped', 'stepping'],
  stick: ['stick', 'sticks', 'stuck', 'sticking'],
  strip: ['strip', 'strips', 'stripped', 'stripping'],
  sum: ['sum', 'sums', 'summed', 'summing'],
  swear: ['swear', 'swears', 'swore', 'sworn', 'swearing'],
  sweep: ['sweep', 'sweeps', 'swept', 'sweeping'],
  switch: ['switch', 'switches', 'switched', 'switching'],
  take: ['take', 'takes', 'took', 'taken', 'taking'],
  tamp: ['tamp', 'tamps', 'tamped', 'tamping'],
  tear: ['tear', 'tears', 'tore', 'torn', 'tearing'],
  turn: ['turn', 'turns', 'turned', 'turning'],
  walk: ['walk', 'walks', 'walked', 'walking'],
  ward: ['ward', 'wards', 'warded', 'warding'],
  wear: ['wear', 'wears', 'wore', 'worn', 'wearing'],
  weather: ['weather', 'weathers', 'weathered', 'weathering'],
  weigh: ['weigh', 'weighs', 'weighed', 'weighing'],
  wind: ['wind', 'winds', 'wound', 'winding'],
  wipe: ['wipe', 'wipes', 'wiped', 'wiped', 'wiping'],
  work: ['work', 'works', 'worked', 'working'],
  wrap: ['wrap', 'wraps', 'wrapped', 'wrapping']
};

/**
 * Catalogue éditorial presse anglophone -> français.
 * Clé `verb`: si définie, le 1er mot du motif accepte toutes les formes conjuguées du verbe.
 */
const PRESS_LEXICON = [
  // === IDIOMES & PHRASAL VERBS (catégorie 'idiom') ===
  { pattern: 'keep up with', verb: 'keep', canonical: 'to keep up with', fr: 'suivre le rythme de', nuance: 'Phrasal verb très courant en presse économique', category: 'idiom' },
  { pattern: 'face up to', verb: 'face', canonical: 'to face up to', fr: 'faire face à / affronter', nuance: 'Phrasal verb (réalité ou problème difficile)', category: 'idiom' },
  { pattern: 'hook up to', verb: 'hook', canonical: 'to hook up to', fr: 'raccorder à / connecter à', nuance: 'Phrasal verb technique et infrastructures', category: 'idiom' },
  { pattern: 'hold up', verb: 'hold', canonical: 'to hold up', fr: 'retarder / bloquer (ou résister)', nuance: 'Phrasal verb polyvalent en presse', category: 'idiom' },
  { pattern: 'hold on to', verb: 'hold', canonical: 'to hold on to', fr: 'conserver / garder', nuance: 'Phrasal verb (talents, parts de marché)', category: 'idiom' },
  { pattern: 'foot the bill', verb: 'foot', canonical: 'to foot the bill', fr: 'payer la facture / régler l’addition', nuance: 'Expression idiomatique courante en économie', category: 'idiom' },
  { pattern: 'switch off', verb: 'switch', canonical: 'to switch off', fr: 'couper / mettre à l’arrêt', nuance: 'Phrasal verb (électricité, attention)', category: 'idiom' },
  { pattern: 'fire up', verb: 'fire', canonical: 'to fire up', fr: 'mettre en marche / relancer', nuance: 'Phrasal verb (centrales, moteurs, enthousiasme)', category: 'idiom' },
  { pattern: 'cut through red tape', verb: 'cut', canonical: 'to cut through red tape', fr: 'sabrer la bureaucratie', nuance: 'Expression journalistique (lourdeurs administratives)', category: 'idiom' },
  { pattern: 'cut back on', verb: 'cut', canonical: 'to cut back on', fr: 'réduire / sabrer dans', nuance: 'Phrasal verb (dépenses, vols, émissions)', category: 'idiom' },
  { pattern: 'roll out', verb: 'roll', canonical: 'to roll out', fr: 'déployer / lancer progressivement', nuance: 'Phrasal verb tech & politique publique', category: 'idiom' },
  { pattern: 'rein in', verb: 'rein', canonical: 'to rein in', fr: 'maîtriser / juguler / freiner', nuance: 'Phrasal verb classique (inflation, prix, dépenses)', category: 'idiom' },
  { pattern: 'shore up', verb: 'shore', canonical: 'to shore up', fr: 'consolider / soutenir / étayer', nuance: 'Phrasal verb économique et politique', category: 'idiom' },
  { pattern: 'sweep aside', verb: 'sweep', canonical: 'to sweep aside', fr: 'balayer d’un revers de main', nuance: 'Phrasal verb éditorial', category: 'idiom' },
  { pattern: 'turn back to', verb: 'turn', canonical: 'to turn back to', fr: 'revenir vers', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'turn out to be', verb: 'turn', canonical: 'to turn out to be', fr: 'se révéler être', nuance: 'Tournure verbale idiomatique très fréquente', category: 'idiom' },
  { pattern: 'turn out', verb: 'turn', canonical: 'to turn out', fr: 's’avérer / se solder par', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'turn the tide', verb: 'turn', canonical: 'to turn the tide', fr: 'inverser la tendance', nuance: 'Idiome journalistique courant', category: 'idiom' },
  { pattern: 'turn down', verb: 'turn', canonical: 'to turn down', fr: 'refuser / rejeter', nuance: 'Phrasal verb (offre, demande)', category: 'idiom' },
  { pattern: 'wear out', verb: 'wear', canonical: 'to wear out', fr: 'épuiser / user', nuance: 'Phrasal verb (fatigue ou usure mécanique)', category: 'idiom' },
  { pattern: 'wear thin', verb: 'wear', canonical: 'to wear thin', fr: 's’émousser / montrer ses limites', nuance: 'Expression idiomatique (patience, argument)', category: 'idiom' },
  { pattern: 'wear down', verb: 'wear', canonical: 'to wear down', fr: 'user / fragiliser progressivement', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'count on', verb: 'count', canonical: 'to count on', fr: 'compter sur / se fier à', nuance: 'Phrasal verb courant', category: 'idiom' },
  { pattern: 'double down on', verb: 'double', canonical: 'to double down on', fr: 'miser encore davantage sur', nuance: 'Phrasal verb très fréquent en presse', category: 'idiom' },
  { pattern: 'strip away', verb: 'strip', canonical: 'to strip away', fr: 'supprimer / dépouiller de', nuance: 'Phrasal verb éditorial', category: 'idiom' },
  { pattern: 'slow down', verb: 'slow', canonical: 'to slow down', fr: 'ralentir', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'walk a tightrope', verb: 'walk', canonical: 'to walk a tightrope', fr: 'marcher sur la corde raide', nuance: 'Idiome (équilibre économique ou diplomatique)', category: 'idiom' },
  { pattern: 'choke off', verb: 'choke', canonical: 'to choke off', fr: 'étouffer / brider', nuance: 'Phrasal verb économique (croissance, crédit)', category: 'idiom' },
  { pattern: 'get ahead of', verb: 'get', canonical: 'to get ahead of', fr: 'devancer / anticiper trop vite', nuance: 'Phrasal verb (marchés, calendrier)', category: 'idiom' },
  { pattern: 'get hold of', verb: 'get', canonical: 'to get hold of', fr: 'se procurer / mettre la main sur', nuance: 'Locution verbale courante', category: 'idiom' },
  { pattern: 'get away with', verb: 'get', canonical: 'to get away with', fr: 's’en tirer sans sanction', nuance: 'Phrasal verb journalistique', category: 'idiom' },
  { pattern: 'price in', verb: 'price', canonical: 'to price in', fr: 'intégrer dans les cours / anticiper', nuance: 'Jargon des marchés financiers (FT / Economist)', category: 'idiom' },
  { pattern: 'step in', verb: 'step', canonical: 'to step in', fr: 'intervenir', nuance: 'Phrasal verb (État, banque centrale, médiateur)', category: 'idiom' },
  { pattern: 'tamp down', verb: 'tamp', canonical: 'to tamp down', fr: 'calmer / tempérer / contenir', nuance: 'Phrasal verb prisé en presse financière', category: 'idiom' },
  { pattern: 'eat into', verb: 'eat', canonical: 'to eat into', fr: 'grignoter / entamer', nuance: 'Phrasal verb (marges, budgets, pouvoir d’achat)', category: 'idiom' },
  { pattern: 'take stock of', verb: 'take', canonical: 'to take stock of', fr: 'faire le bilan de / évaluer', nuance: 'Expression idiomatique soutenue', category: 'idiom' },
  { pattern: 'take into account', verb: 'take', canonical: 'to take into account', fr: 'prendre en compte', nuance: 'Locution verbale fréquente', category: 'idiom' },
  { pattern: 'take on a life of its own', verb: 'take', canonical: 'to take on a life of its own', fr: 'prendre une ampleur autonome', nuance: 'Expression idiomatique', category: 'idiom' },
  { pattern: 'take over', verb: 'take', canonical: 'to take over', fr: 'reprendre / racheter / prendre le relais', nuance: 'Phrasal verb (entreprises, fonctions)', category: 'idiom' },
  { pattern: 'take on', verb: 'take', canonical: 'to take on', fr: 'affronter / assumer / embaucher', nuance: 'Phrasal verb selon le contexte', category: 'idiom' },
  { pattern: 'pull off', verb: 'pull', canonical: 'to pull off', fr: 'réussir un tour de force / mener à bien', nuance: 'Phrasal verb (atterrissage en douceur, accord)', category: 'idiom' },
  { pattern: 'pull together', verb: 'pull', canonical: 'to pull together', fr: 'unir ses forces / coopérer', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'pick up the slack', verb: 'pick', canonical: 'to pick up the slack', fr: 'prendre le relais / combler le déficit', nuance: 'Idiome économique courant', category: 'idiom' },
  { pattern: 'pick up', verb: 'pick', canonical: 'to pick up', fr: 'reprendre / s’accélérer / capter', nuance: 'Phrasal verb économique', category: 'idiom' },
  { pattern: 'pay off', verb: 'pay', canonical: 'to pay off', fr: 'porter ses fruits / être rentable', nuance: 'Phrasal verb (investissement, pari)', category: 'idiom' },
  { pattern: 'tear up', verb: 'tear', canonical: 'to tear up', fr: 'déchirer / remettre à plat / démanteler', nuance: 'Phrasal verb (accord, règlement, équipement)', category: 'idiom' },
  { pattern: 'wipe out', verb: 'wipe', canonical: 'to wipe out', fr: 'anéantir / effacer / engloutir', nuance: 'Phrasal verb (marges, récoltes, emplois)', category: 'idiom' },
  { pattern: 'come down to', verb: 'come', canonical: 'to come down to', fr: 'se résumer à / tenir essentiellement à', nuance: 'Phrasal verb analytique très fréquent', category: 'idiom' },
  { pattern: 'come up with', verb: 'come', canonical: 'to come up with', fr: 'trouver / proposer / élaborer', nuance: 'Phrasal verb (plan, solution)', category: 'idiom' },
  { pattern: 'come to terms with', verb: 'come', canonical: 'to come to terms with', fr: 'accepter / se résoudre à', nuance: 'Expression idiomatique', category: 'idiom' },
  { pattern: 'phase out', verb: 'phase', canonical: 'to phase out', fr: 'supprimer progressivement', nuance: 'Phrasal verb (énergies fossiles, technologies)', category: 'idiom' },
  { pattern: 'hollow out', verb: 'hollow', canonical: 'to hollow out', fr: 'vider de sa substance / fragiliser', nuance: 'Phrasal verb économique (industrie, classe moyenne)', category: 'idiom' },
  { pattern: 'fade away', verb: 'fade', canonical: 'to fade away', fr: 'disparaître peu à peu / s’effacer', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'stage a comeback', verb: 'stage', canonical: 'to stage a comeback', fr: 'faire un retour remarqué', nuance: 'Collocation journalistique', category: 'idiom' },
  { pattern: 'catch on', verb: 'catch', canonical: 'to catch on', fr: 'prendre / devenir populaire', nuance: 'Phrasal verb (tendance, mode, innovation)', category: 'idiom' },
  { pattern: 'buy up', verb: 'buy', canonical: 'to buy up', fr: 'racheter massivement', nuance: 'Phrasal verb commercial', category: 'idiom' },
  { pattern: 'give up on', verb: 'give', canonical: 'to give up on', fr: 'abandonner / renoncer à', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'give up', verb: 'give', canonical: 'to give up', fr: 'renoncer / abandonner', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'give way to', verb: 'give', canonical: 'to give way to', fr: 'céder la place à', nuance: 'Locution verbale journalistique', category: 'idiom' },
  { pattern: 'iron out', verb: 'iron', canonical: 'to iron out', fr: 'aplanir / régler les détails de', nuance: 'Phrasal verb (obstacles, différends)', category: 'idiom' },
  { pattern: 'draw up', verb: 'draw', canonical: 'to draw up', fr: 'élaborer / rédiger (un plan, texte)', nuance: 'Phrasal verb politique et juridique', category: 'idiom' },
  { pattern: 'draw on', verb: 'draw', canonical: 'to draw on', fr: 'puiser dans / s’appuyer sur', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'break apart', verb: 'break', canonical: 'to break apart', fr: 'se disloquer / éclater', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'break down', verb: 'break', canonical: 'to break down', fr: 'tomber en panne / échouer / ventiler', nuance: 'Phrasal verb (négociations, chiffres)', category: 'idiom' },
  { pattern: 'break out', verb: 'break', canonical: 'to break out', fr: 'éclater (conflit, crise, épidémie)', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'spring up', verb: 'spring', canonical: 'to spring up', fr: 'surgir / pousser comme des champignons', nuance: 'Phrasal verb (usines, commerces)', category: 'idiom' },
  { pattern: 'rely on', verb: 'rely', canonical: 'to rely on', fr: 'dépendre de / s’appuyer sur', nuance: 'Phrasal verb courant', category: 'idiom' },
  { pattern: 'hinge on', verb: 'hinge', canonical: 'to hinge on', fr: 'dépendre entièrement de / reposer sur', nuance: 'Phrasal verb journalistique soutenu', category: 'idiom' },
  { pattern: 'drive up', verb: 'drive', canonical: 'to drive up', fr: 'faire grimper / pousser à la hausse', nuance: 'Phrasal verb économique (prix, coûts)', category: 'idiom' },
  { pattern: 'ward off', verb: 'ward', canonical: 'to ward off', fr: 'écarter / repousser / conjurer', nuance: 'Phrasal verb (menace, ennui, crise)', category: 'idiom' },
  { pattern: 'power down', verb: 'power', canonical: 'to power down', fr: 'se mettre en veille / s’éteindre', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'click into place', verb: 'click', canonical: 'to click into place', fr: 's’emboîter / devenir soudain clair', nuance: 'Expression idiomatique', category: 'idiom' },
  { pattern: 'swear off', verb: 'swear', canonical: 'to swear off', fr: 'renoncer définitivement à', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'set the stage for', verb: 'set', canonical: 'to set the stage for', fr: 'préparer le terrain pour', nuance: 'Expression idiomatique journalistique', category: 'idiom' },
  { pattern: 'set out', verb: 'set', canonical: 'to set out', fr: 'exposer / présenter / entreprendre', nuance: 'Phrasal verb (plan, réforme)', category: 'idiom' },
  { pattern: 'set up', verb: 'set', canonical: 'to set up', fr: 'mettre en place / créer', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'brace for', verb: 'brace', canonical: 'to brace for', fr: 'se préparer à affronter (un choc)', nuance: 'Phrasal verb d’actualité', category: 'idiom' },
  { pattern: 'stem from', verb: 'stem', canonical: 'to stem from', fr: 'découler de / provenir de', nuance: 'Phrasal verb analytique', category: 'idiom' },
  { pattern: 'dust off', verb: 'dust', canonical: 'to dust off', fr: 'dépoussiérer / ressortir du placard', nuance: 'Phrasal verb figuré', category: 'idiom' },
  { pattern: 'scale up', verb: 'scale', canonical: 'to scale up', fr: 'déployer à grande échelle', nuance: 'Phrasal verb industrie & tech', category: 'idiom' },
  { pattern: 'pan out', verb: 'pan', canonical: 'to pan out', fr: 'se concrétiser / tourner (bien ou mal)', nuance: 'Phrasal verb courant en presse', category: 'idiom' },
  { pattern: 'carry out', verb: 'carry', canonical: 'to carry out', fr: 'mener / réaliser / effectuer', nuance: 'Phrasal verb (étude, essais, attaque)', category: 'idiom' },
  { pattern: 'bear out', verb: 'bear', canonical: 'to bear out', fr: 'confirmer / corroborer', nuance: 'Phrasal verb soutenu (données, hypothèse)', category: 'idiom' },
  { pattern: 'pave the way for', verb: 'pave', canonical: 'to pave the way for', fr: 'ouvrir la voie à', nuance: 'Expression journalistique classique', category: 'idiom' },
  { pattern: 'lock away', verb: 'lock', canonical: 'to lock away', fr: 'séquestrer / stocker durablement', nuance: 'Phrasal verb (carbone, capitaux)', category: 'idiom' },
  { pattern: 'point out', verb: 'point', canonical: 'to point out', fr: 'souligner / faire remarquer', nuance: 'Phrasal verb omniprésent dans la presse', category: 'idiom' },
  { pattern: 'run out', verb: 'run', canonical: 'to run out', fr: 'arriver à expiration / s’épuiser', nuance: 'Phrasal verb (garantie, stocks, temps)', category: 'idiom' },
  { pattern: 'push back against', verb: 'push', canonical: 'to push back against', fr: 'résister à / s’opposer à', nuance: 'Phrasal verb politique et sociétal', category: 'idiom' },
  { pattern: 'weather the storm', verb: 'weather', canonical: 'to weather the storm', fr: 'traverser la tempête / tenir bon', nuance: 'Idiome maritime courant en économie', category: 'idiom' },
  { pattern: 'batten down the hatches', verb: 'batten', canonical: 'to batten down the hatches', fr: 'se préparer au gros temps / serrer les rangs', nuance: 'Idiome maritime', category: 'idiom' },
  { pattern: 'know the ropes', verb: 'know', canonical: 'to know the ropes', fr: 'connaître les ficelles du métier', nuance: 'Idiome d’origine nautique', category: 'idiom' },
  { pattern: 'hand down', verb: 'hand', canonical: 'to hand down', fr: 'transmettre (ou prononcer un verdict)', nuance: 'Phrasal verb culturel ou juridique', category: 'idiom' },
  { pattern: 'crack down on', verb: 'crack', canonical: 'to crack down on', fr: 'réprimer sévèrement / sévir contre', nuance: 'Phrasal verb politique & justice', category: 'idiom' },
  { pattern: 'clamp down on', verb: 'clamp', canonical: 'to clamp down on', fr: 'durcir le ton / restreindre fermement', nuance: 'Phrasal verb réglementaire', category: 'idiom' },
  { pattern: 'back down', verb: 'back', canonical: 'to back down', fr: 'faire marche arrière / céder', nuance: 'Phrasal verb politique', category: 'idiom' },
  { pattern: 'rule out', verb: 'rule', canonical: 'to rule out', fr: 'exclure / écarter (une option)', nuance: 'Phrasal verb incontournable en presse', category: 'idiom' },
  { pattern: 'brush aside', verb: 'brush', canonical: 'to brush aside', fr: 'écarter / balayer (une critique)', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'play down', verb: 'play', canonical: 'to play down', fr: 'minimiser / relativiser', nuance: 'Phrasal verb diplomatique et politique', category: 'idiom' },
  { pattern: 'shed light on', verb: 'shed', canonical: 'to shed light on', fr: 'éclairer / faire la lumière sur', nuance: 'Expression journalistique', category: 'idiom' },
  { pattern: 'spill over', verb: 'spill', canonical: 'to spill over', fr: 'déborder / se propager à', nuance: 'Phrasal verb géopolitique et financier', category: 'idiom' },
  { pattern: 'fall short of', verb: 'fall', canonical: 'to fall short of', fr: 'ne pas atteindre / rester en deçà de', nuance: 'Phrasal verb (objectifs, attentes)', category: 'idiom' },
  { pattern: 'call off', verb: 'call', canonical: 'to call off', fr: 'annuler (grève, rencontre, accord)', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'bring down', verb: 'bring', canonical: 'to bring down', fr: 'faire baisser / faire tomber', nuance: 'Phrasal verb (inflation, gouvernement)', category: 'idiom' },
  { pattern: 'bring about', verb: 'bring', canonical: 'to bring about', fr: 'provoquer / entraîner', nuance: 'Phrasal verb soutenu', category: 'idiom' },
  { pattern: 'lay off', verb: 'lay', canonical: 'to lay off', fr: 'licencier (plan social)', nuance: 'Phrasal verb économique', category: 'idiom' },
  { pattern: 'put forward', verb: 'put', canonical: 'to put forward', fr: 'avancer / soumettre (une proposition)', nuance: 'Phrasal verb politique', category: 'idiom' },
  { pattern: 'put off', verb: 'put', canonical: 'to put off', fr: 'reporter / décourager', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'figure out', verb: 'figure', canonical: 'to figure out', fr: 'comprendre / trouver comment', nuance: 'Phrasal verb courant', category: 'idiom' },
  { pattern: 'find out', verb: 'find', canonical: 'to find out', fr: 'découvrir / apprendre', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'look into', verb: 'look', canonical: 'to look into', fr: 'enquêter sur / examiner', nuance: 'Phrasal verb (enquête, dossier)', category: 'idiom' },
  { pattern: 'speak out', verb: 'speak', canonical: 'to speak out', fr: 'prendre publiquement position / dénoncer', nuance: 'Phrasal verb d’actualité', category: 'idiom' },
  { pattern: 'stand out', verb: 'stand', canonical: 'to stand out', fr: 'se démarquer / ressortir', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'stick to', verb: 'stick', canonical: 'to stick to', fr: 's’en tenir à / respecter', nuance: 'Phrasal verb (cap, règle, budget)', category: 'idiom' },
  { pattern: 'sort out', verb: 'sort', canonical: 'to sort out', fr: 'régler / démêler', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'work out', verb: 'work', canonical: 'to work out', fr: 'élaborer / aboutir / calculer', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'wrap up', verb: 'wrap', canonical: 'to wrap up', fr: 'boucler / conclure', nuance: 'Phrasal verb', category: 'idiom' },
  { pattern: 'end up', verb: 'end', canonical: 'to end up', fr: 'finir par', nuance: 'Phrasal verb très fréquent', category: 'idiom' },
  { pattern: 'deal with', verb: 'deal', canonical: 'to deal with', fr: 'gérer / traiter / faire face à', nuance: 'Phrasal verb incontournable', category: 'idiom' },
  { pattern: 'go ahead', verb: 'go', canonical: 'to go ahead', fr: 'aller de l’avant / avoir lieu', nuance: 'Phrasal verb (projet, vote)', category: 'idiom' },
  { pattern: 'even keel', canonical: 'on an even keel', fr: 'équilibre stable / cap régulier', nuance: 'Métaphore nautique (stabilité)', category: 'idiom' },
  { pattern: 'above board', canonical: 'above board', fr: 'transparent / réglo / en règle', nuance: 'Idiome (affaires, transactions)', category: 'idiom' },
  { pattern: 'taken aback', canonical: 'to be taken aback', fr: 'pris de court / stupéfait', nuance: 'Idiome courant en presse', category: 'idiom' },
  { pattern: 'at odds with', canonical: 'at odds with', fr: 'en contradiction avec / en désaccord avec', nuance: 'Locution idiomatique soutenue', category: 'idiom' },
  { pattern: 'on the brink of', canonical: 'on the brink of', fr: 'au bord de (la crise, l’effondrement)', nuance: 'Expression journalistique forte', category: 'idiom' },
  { pattern: 'behind schedule', canonical: 'behind schedule', fr: 'en retard sur le calendrier', nuance: 'Collocation projets & économie', category: 'idiom' },
  { pattern: 'under way', canonical: 'under way', fr: 'en cours / engagé', nuance: 'Locution très fréquente (UK: under way)', category: 'idiom' },
  { pattern: 'at stake', canonical: 'at stake', fr: 'en jeu', nuance: 'Expression journalistique classique', category: 'idiom' },
  { pattern: 'from scratch', canonical: 'from scratch', fr: 'à partir de zéro / de toutes pièces', nuance: 'Expression idiomatique', category: 'idiom' },
  { pattern: 'from thin air', canonical: 'out of thin air', fr: 'à partir de rien / ex nihilo', nuance: 'Expression idiomatique', category: 'idiom' },
  { pattern: 'at short notice', canonical: 'at short notice', fr: 'à très bref délai / au dernier moment', nuance: 'Expression idiomatique UK', category: 'idiom' },
  { pattern: 'across the board', canonical: 'across the board', fr: 'généralisé / sur toute la ligne', nuance: 'Expression économique fréquente', category: 'idiom' },
  { pattern: 'in the long run', canonical: 'in the long run', fr: 'à long terme / à la longue', nuance: 'Expression courante', category: 'idiom' },
  { pattern: 'in the pipeline', canonical: 'in the pipeline', fr: 'dans les tuyaux / en préparation', nuance: 'Expression économique', category: 'idiom' },
  { pattern: 'off the table', canonical: 'off the table', fr: 'écarté des discussions / exclu', nuance: 'Expression diplomatique et négociations', category: 'idiom' },
  { pattern: 'on track', canonical: 'on track', fr: 'en bonne voie / dans les temps', nuance: 'Collocation économique', category: 'idiom' },
  { pattern: 'soft landing', canonical: 'soft landing', fr: 'atterrissage en douceur', nuance: 'Terme économique (ralentissement sans récession)', category: 'idiom' },
  { pattern: 'heavy lifting', canonical: 'heavy lifting', fr: 'le gros du travail / l’effort principal', nuance: 'Métaphore journalistique fréquente', category: 'idiom' },

  // === TOURNURES & CONNECTEURS JOURNALISTIQUES (catégorie 'discourse') ===
  { pattern: 'in the wake of', canonical: 'in the wake of', fr: 'dans le sillage de / à la suite de', nuance: 'Tournure journalistique incontournable', category: 'discourse' },
  { pattern: 'by the same token', canonical: 'by the same token', fr: 'de la même manière / par là même', nuance: 'Connecteur argumentatif soutenu', category: 'discourse' },
  { pattern: 'for all its appeal', canonical: 'for all (something)', fr: 'malgré tout son attrait', nuance: 'Tournure concessive élégante', category: 'discourse' },
  { pattern: 'in the meantime', canonical: 'in the meantime', fr: 'en attendant / entre-temps', nuance: 'Connecteur temporel', category: 'discourse' },
  { pattern: 'at the same time', canonical: 'at the same time', fr: 'en même temps / parallèlement', nuance: 'Connecteur de nuance', category: 'discourse' },
  { pattern: 'at the heart of', canonical: 'at the heart of', fr: 'au cœur de', nuance: 'Tournure éditoriale', category: 'discourse' },
  { pattern: 'on the other hand', canonical: 'on the other hand', fr: 'd’un autre côté / en revanche', nuance: 'Connecteur d’opposition', category: 'discourse' },
  { pattern: 'on the surface', canonical: 'on the surface', fr: 'en apparence / à première vue', nuance: 'Tournure d’annonce de nuance', category: 'discourse' },
  { pattern: 'as a result', canonical: 'as a result', fr: 'en conséquence / par conséquent', nuance: 'Connecteur de conséquence', category: 'discourse' },
  { pattern: 'as it stands', canonical: 'as it stands', fr: 'en l’état actuel des choses', nuance: 'Tournure analytique de presse', category: 'discourse' },
  { pattern: 'by no means', canonical: 'by no means', fr: 'nullement / en aucune façon', nuance: 'Tournure emphatique soutenue', category: 'discourse' },
  { pattern: 'by and large', canonical: 'by and large', fr: 'dans l’ensemble / grosso modo', nuance: 'Locution de synthèse', category: 'discourse' },
  { pattern: 'by contrast', canonical: 'by contrast', fr: 'à l’inverse / par contraste', nuance: 'Connecteur d’opposition soutenu', category: 'discourse' },
  { pattern: 'in practice', canonical: 'in practice', fr: 'dans les faits / en pratique', nuance: 'Souvent opposé à « on paper »', category: 'discourse' },
  { pattern: 'on paper', canonical: 'on paper', fr: 'sur le papier / en théorie', nuance: 'Souvent suivi de « in practice »', category: 'discourse' },
  { pattern: 'in short', canonical: 'in short', fr: 'en somme / en bref', nuance: 'Connecteur de conclusion', category: 'discourse' },
  { pattern: 'all in all', canonical: 'all in all', fr: 'tout compte fait / au bout du compte', nuance: 'Connecteur de bilan', category: 'discourse' },
  { pattern: 'even so', canonical: 'even so', fr: 'malgré tout / quand bien même', nuance: 'Connecteur concessif concis', category: 'discourse' },
  { pattern: 'far from', canonical: 'far from', fr: 'loin de', nuance: 'Tournure d’opposition fréquente', category: 'discourse' },
  { pattern: 'rather than', canonical: 'rather than', fr: 'plutôt que', nuance: 'Connecteur de contraste', category: 'discourse' },
  { pattern: 'in spite of', canonical: 'in spite of', fr: 'en dépit de / malgré', nuance: 'Connecteur concessif', category: 'discourse' },
  { pattern: 'for now', canonical: 'for now', fr: 'pour l’heure / pour l’instant', nuance: 'Marqueur temporel de presse', category: 'discourse' },
  { pattern: 'in turn', canonical: 'in turn', fr: 'à son tour / par ricochet', nuance: 'Connecteur d’enchaînement causal', category: 'discourse' },
  { pattern: 'to that end', canonical: 'to that end', fr: 'à cette fin / dans ce but', nuance: 'Tournure formelle', category: 'discourse' },
  { pattern: 'nevertheless', canonical: 'nevertheless', fr: 'néanmoins / toutefois', nuance: 'Connecteur d’opposition soutenu', category: 'discourse' },
  { pattern: 'nonetheless', canonical: 'nonetheless', fr: 'néanmoins / malgré cela', nuance: 'Connecteur d’opposition soutenu', category: 'discourse' },
  { pattern: 'consequently', canonical: 'consequently', fr: 'par conséquent', nuance: 'Connecteur logique de conséquence', category: 'discourse' },
  { pattern: 'meanwhile', canonical: 'meanwhile', fr: 'pendant ce temps / parallèlement', nuance: 'Connecteur de transition journalistique', category: 'discourse' },
  { pattern: 'paradoxically', canonical: 'paradoxically', fr: 'paradoxalement', nuance: 'Marqueur d’opposition analytique', category: 'discourse' },
  { pattern: 'unsurprisingly', canonical: 'unsurprisingly', fr: 'sans surprise', nuance: 'Adverbe éditorial fréquent', category: 'discourse' },
  { pattern: 'belatedly', canonical: 'belatedly', fr: 'tardivement / sur le tard', nuance: 'Adverbe éditorial (The Economist / FT)', category: 'discourse' },
  { pattern: 'arguably', canonical: 'arguably', fr: 'sans doute / on peut soutenir que', nuance: 'Adverbe de prudence journalistique', category: 'discourse' },
  { pattern: 'ostensibly', canonical: 'ostensibly', fr: 'en apparence / officiellement', nuance: 'Adverbe soutenu (nuance sceptique)', category: 'discourse' },
  { pattern: 'albeit', canonical: 'albeit', fr: 'bien que / quoique', nuance: 'Conjonction concessive soutenue', category: 'discourse' },
  { pattern: 'whereas', canonical: 'whereas', fr: 'tandis que / alors que', nuance: 'Connecteur d’opposition', category: 'discourse' },
  { pattern: 'furthermore', canonical: 'furthermore', fr: 'en outre / de plus', nuance: 'Connecteur d’addition soutenu', category: 'discourse' },
  { pattern: 'moreover', canonical: 'moreover', fr: 'de surcroît / par ailleurs', nuance: 'Connecteur d’addition soutenu', category: 'discourse' },
  { pattern: 'crucially', canonical: 'crucially', fr: 'fait déterminant / surtout', nuance: 'Adverbe d’insistance éditoriale', category: 'discourse' },
  { pattern: 'notably', canonical: 'notably', fr: 'notamment', nuance: 'Adverbe d’illustration', category: 'discourse' }
];

// Pré-compiler les entrées triées par nombre de mots décroissant (les expressions longues ont priorité)
const COMPILED_LEXICON = PRESS_LEXICON.map((entry) => {
  const words = entry.pattern.toLowerCase().split(/\s+/);
  const firstWordVariants = entry.verb && VERB_FORMS[entry.verb]
    ? new Set(VERB_FORMS[entry.verb])
    : new Set([words[0]]);
  return {
    ...entry,
    words,
    length: words.length,
    firstWordVariants
  };
}).sort((a, b) => b.length - a.length);

// Index rapide par 1er mot pour des recherches quasi instantanées (< 1ms sur un article entier)
const FIRST_WORD_INDEX = new Map();
for (const entry of COMPILED_LEXICON) {
  for (const variant of entry.firstWordVariants) {
    if (!FIRST_WORD_INDEX.has(variant)) {
      FIRST_WORD_INDEX.set(variant, []);
    }
    FIRST_WORD_INDEX.get(variant).push(entry);
  }
}

/**
 * Normalise un mot anglais (minuscules, apostrophes typographiques).
 */
function normWord(w) {
  return String(w || '').toLowerCase().replace(/’/g, "'").trim();
}

/**
 * Cherche si une expression sélectionnée par l'utilisateur correspond exactement
 * à un idiome, phrasal verb ou connecteur journalistique connu.
 */
export function lookupPressExpression(expression) {
  const parts = String(expression || '')
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[.,;:!?()"“”]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return null;
  const candidates = FIRST_WORD_INDEX.get(parts[0]);
  if (!candidates) return null;

  for (const entry of candidates) {
    if (entry.length !== parts.length) continue;
    let ok = true;
    for (let j = 1; j < entry.length; j += 1) {
      if (parts[j] !== entry.words[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return {
        traduction_fr: entry.fr,
        forme_canonique: entry.canonical,
        nuance: entry.nuance,
        category: entry.category,
        provider: 'lexicon',
        providerLabel: entry.category === 'idiom' ? 'Idiome / Phrasal' : 'Tournure presse',
        isFallback: false
      };
    }
  }
  return null;
}

/**
 * Analyse un article tokenisé et repère automatiquement toutes les occurrences
 * d'idiomes, phrasal verbs et tournures journalistiques sans chevauchement.
 * Retourne un tableau trié : [{ startWordIndex, endWordIndex, sentenceIndex, expression, canonicalForm, translationFr, nuance, category }].
 */
export function detectPressExpressions(article) {
  if (!article || !Array.isArray(article.blocks)) return [];

  const flatWords = [];
  for (const block of article.blocks) {
    for (const tok of block.tokens || []) {
      if (tok.kind === 'word') {
        flatWords.push(tok);
      }
    }
  }

  const detected = [];
  const usedWordIndices = new Set();

  for (let i = 0; i < flatWords.length; i += 1) {
    const tok = flatWords[i];
    if (usedWordIndices.has(tok.wi)) continue;

    const first = normWord(tok.text);
    const candidates = FIRST_WORD_INDEX.get(first);
    if (!candidates) continue;

    for (const entry of candidates) {
      if (i + entry.length > flatWords.length) continue;

      let ok = true;
      for (let j = 1; j < entry.length; j += 1) {
        const nextTok = flatWords[i + j];
        // Tous les mots de l'expression doivent appartenir à la même phrase
        if (nextTok.si !== tok.si || usedWordIndices.has(nextTok.wi)) {
          ok = false;
          break;
        }
        if (normWord(nextTok.text) !== entry.words[j]) {
          ok = false;
          break;
        }
      }

      if (ok) {
        const startWi = tok.wi;
        const endWi = flatWords[i + entry.length - 1].wi;
        for (let k = 0; k < entry.length; k += 1) {
          usedWordIndices.add(flatWords[i + k].wi);
        }

        const matchedText = flatWords
          .slice(i, i + entry.length)
          .map((t) => t.text)
          .join(' ');

        detected.push({
          startWordIndex: startWi,
          endWordIndex: endWi,
          sentenceIndex: tok.si,
          expression: matchedText,
          canonicalForm: entry.canonical,
          translationFr: entry.fr,
          nuance: entry.nuance,
          category: entry.category
        });
        break;
      }
    }
  }

  return detected;
}
