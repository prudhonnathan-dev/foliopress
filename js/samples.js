/**
 * FolioPress — Bibliothèque initiale complète de presse anglophone & flux RSS.
 * Contient 12 articles complets de style presse anglophone internationale
 * (The Economist, The Guardian, Financial Times, BBC News, The New York Times,
 * The Atlantic, Reuters), 18 annotations contextuelles EN → FR et 10 flux RSS publics.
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
    id: 'feed_guardian_science',
    name: 'The Guardian — Science',
    url: 'https://www.theguardian.com/science/rss',
    category: 'Science',
    enabled: true
  },
  {
    id: 'feed_guardian_longread',
    name: 'The Guardian — Long Read',
    url: 'https://www.theguardian.com/news/series/the-long-read/rss',
    category: 'Grand format',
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
    id: 'feed_bbc_tech',
    name: 'BBC News — Technology',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    category: 'Tech',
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
    id: 'feed_npr_business',
    name: 'NPR — Business',
    url: 'https://feeds.npr.org/1006/rss.xml',
    category: 'Économie (US)',
    enabled: true
  },
  {
    id: 'feed_france24_en',
    name: 'France 24 — English',
    url: 'https://www.france24.com/en/rss',
    category: 'Europe & Monde',
    enabled: true
  },
  {
    id: 'feed_aljazeera_en',
    name: 'Al Jazeera — English',
    url: 'https://www.aljazeera.com/xml/rss/all.xml',
    category: 'International',
    enabled: true
  },
  {
    id: 'feed_conversation_uk',
    name: 'The Conversation — UK',
    url: 'https://theconversation.com/uk/articles.atom',
    category: 'Analyses',
    enabled: true
  },
  {
    id: 'feed_dw_world',
    name: 'Deutsche Welle — World',
    url: 'https://rss.dw.com/xml/rss-en-world',
    category: 'Europe & Monde',
    enabled: true
  },
  {
    id: 'feed_arstechnica',
    name: 'Ars Technica',
    url: 'https://feeds.arstechnica.com/arstechnica/index',
    category: 'Tech & Science',
    enabled: true
  },
  {
    id: 'feed_cnbc_world',
    name: 'CNBC — World Economy',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100727362',
    category: 'Finance',
    enabled: true
  },
  {
    id: 'feed_economist_leaders',
    name: 'The Economist — Leaders',
    url: 'https://www.economist.com/leaders/rss.xml',
    category: 'Éditoriaux',
    enabled: true
  }
];

const ARTICLE_SPECS = [
  {
    id: 'sample_article_economist_grid',
    title: 'Europe’s Power Grids Race to Keep Up With the Green Transition',
    source: 'The Economist',
    author: 'Energy & Infrastructure Desk',
    status: 'reading',
    progressPct: 18,
    hoursAgo: 5,
    text: `Across Europe, grid operators are scrambling to keep up with an unprecedented surge in electricity demand. For more than a decade, energy policy focused primarily on building wind turbines and solar farms. Yet even as clean generation soared, the high-voltage cables required to ferry power from windy northern coasts to industrial heartlands fell badly behind schedule.

Now governments are having to face up to a stark engineering bottleneck. In Britain and Germany alike, renewable developers routinely wait up to seven years before their projects can hook up to the national grid. Meanwhile, energy-hungry data centres and heat pumps are piling fresh strain onto ageing substations that were built in the post-war era.

## Why permitting slowed everything down

On paper, Europe’s long-term ambition looks watertight. Brussels wants renewables to supply nearly half of the bloc’s energy by the end of the decade. In practice, however, local opposition and labyrinthine planning rules have repeatedly held up new transmission lines. Landowners balk at steel pylons crossing scenic valleys, while burying cables underground can triple upfront costs.

> “Generating clean electricity is only half the battle; unless you can move electrons reliably across borders, consumers end up footing the bill twice,” argues Dr. Hannah Mercer, an energy economist in London.

When bottlenecks occur, grid managers must pay wind farms in Scotland or northern Germany to switch off, and simultaneously fire up gas-fired power stations farther south. Those curtailment payments have ballooned into billions of euros a year—a costly paradox that undermines public backing for the energy transition.

## A pragmatic shift in policy

Belatedly, policymakers are beginning to cut through red tape. Several ministries have designated cross-border interconnectors as projects of overriding public interest, trimming appeal windows and offering direct bill rebates to communities living near new lines. At the same time, utilities are rolling out dynamic line-rating sensors that squeeze extra capacity out of existing wires on breezy days.

Nevertheless, engineers caution against expecting an overnight fix. Transformers and specialised switchgear remain in tight global supply, and manufacturers are reluctant to expand factory floors without binding multi-year orders. If Europe wishes to rein in power prices and shore up industrial competitiveness, steady grid investment will have to outlast the electoral cycle.`
  },
  {
    id: 'sample_article_guardian_slow_reading',
    title: 'Why a New Generation of Readers Is Embracing Slow Journalism',
    source: 'The Guardian',
    author: 'Media & Culture',
    status: 'unread',
    progressPct: 0,
    hoursAgo: 12,
    text: `In the quiet reading rooms of university libraries from Oxford to Boston, a subtle comeback is under way. After a decade in which digital subscriptions seemed poised to sweep aside print altogether, a growing cohort of younger readers is deliberately turning back to long-form journalism on paper and e-ink tablets.

The appeal is not mere nostalgia. Many subscribers say they feel worn out by the relentless churn of push alerts, autoplay videos and algorithmic feeds that fracture attention into ten-second bursts. By contrast, a finite edition—whether stapled newsprint or a paginated digital folio—offers a clear beginning, a middle and, crucially, an end.

## The economics of calmer reading

For publishers, this shift comes at a pivotal moment. Advertising revenue tied to viral clicks has proved fickle, and search traffic has become harder to count on. As a result, flagship newspapers are doubling down on loyal paying readers who linger over weekend essays rather than skimming headlines on social media.

Several broadsheets have redesigned their digital editions to curb distractions, stripping away flashing sidebars and bundling weekly features into curated packages. Early figures suggest that subscribers who adopt a slower reading habit are far less likely to cancel when renewal notices land in their inbox.

## Learning a language at human speed

Educators note an unexpected side effect: calm, paginated reading is remarkably effective for mastering foreign-language nuance. When readers are not tempted to scroll endlessly, they pause to weigh idioms, notice how journalists hedge claims, and absorb collocations in their natural habitat. In an era of frictionless skimming, slowing down may turn out to be the sharpest competitive edge of all.`
  },
  {
    id: 'sample_article_ft_central_banks',
    title: 'Central Banks Walk a Tightrope as Sticky Services Inflation Refuses to Budge',
    source: 'Financial Times',
    author: 'Markets & Monetary Policy',
    status: 'unread',
    progressPct: 0,
    hoursAgo: 18,
    text: `For much of the past two years, central bankers in Frankfurt, London and Washington hoped that cooling goods prices would do the heavy lifting in taming inflation. Supply-chain snarls eased, shipping rates fell back to pre-pandemic norms, and energy costs retreated from their historic peaks. Yet the final stretch back to the coveted two per cent target has proved stubbornly elusive.

At the heart of the dilemma lies services inflation—everything from restaurant meals and hotel rooms to car insurance and legal fees. Unlike imported electronics, domestic services are driven largely by wages, which have continued to climb as employers compete to hold on to skilled staff. Consequently, rate-setters find themselves walking a tightrope between choking off fragile growth and letting price expectations drift upward.

## Reading between the lines of monetary guidance

Investors, eager for cheaper borrowing costs, have repeatedly tried to get ahead of policymakers, pricing in rapid rate cuts at the slightest hint of softer economic data. Each time, senior officials have stepped in to tamp down market exuberance, warning that premature easing could backfire and force an even harsher tightening cycle later on.

> “Cutting rates too early is far more costly than waiting an extra quarter to be sure the disinflation trend is entrenched,” noted one senior Frankfurt economist this week.

By the same token, keeping borrowing costs elevated for too long carries clear risks. Small businesses refinancing commercial loans face a steep jump in interest payments, while heavily indebted governments see debt-servicing costs eat into budgets meant for schools, hospitals and transport.

## Looking ahead to the next quarter

For now, most monetary committees have opted for a data-dependent stance, preferring to take stock of wage settlements and quarterly productivity figures before committing to a fixed timetable. Whether Western economies pull off a textbook soft landing or slip into prolonged stagnation will depend less on headline energy swings than on whether productivity gains finally pick up the slack.`
  },
  {
    id: 'sample_article_bbc_factory_ai',
    title: 'How Small European Manufacturers Are Putting AI to Work on the Factory Floor',
    source: 'BBC News',
    author: 'Technology & Industry',
    status: 'unread',
    progressPct: 0,
    hoursAgo: 26,
    text: `When people hear about artificial intelligence, they tend to picture vast data centres run by Silicon Valley giants or chatbots drafting emails in gleaming city offices. Yet some of the most pragmatic deployments are unfolding far away from the hype, inside family-owned workshops in northern Italy, southern Germany and the English Midlands.

At a precision-engineering plant outside Stuttgart, high-speed cameras mounted above milling machines now scan thousands of metal turbine blades every shift. Trained on a modest archive of past defects, a compact vision model flags microscopic cracks in fractions of a second—catching flaws that tired human eyes might easily miss at the end of a long day.

## Practical tools over grand promises

Small manufacturers rarely have the spare cash to gamble on experimental software. For them, every new tool has to pay off within twelve to eighteen months. Rather than tearing up decades-old machinery, factory managers are retrofitting legacy presses with cheap vibration and temperature sensors that feed data into lightweight predictive-maintenance dashboards.

When a bearing begins to wear down, the system alerts technicians days before an unplanned breakdown can bring an entire production line to a halt. In an industry where a single hour of downtime can wipe out a week’s profit margin, avoiding sudden stoppages matters far more than flashy automation demos.

## Bridging the skills gap on the shop floor

Even so, rolling out smart software comes down to trust as much as hardware. Veteran machinists initially worried that algorithmic monitoring was a thinly veiled attempt to phase out their expertise. Plant directors who succeeded took pains to involve operators from day one, framing the software as an assistant that handles repetitive inspection while leaving complex calibration to human judgment.

In the meantime, regional technical colleges are updating apprenticeships so young engineers learn to read sensor diagnostics alongside traditional metallurgy. Far from hollowing out European manufacturing, targeted AI may help mid-sized firms stay nimble in the face of fierce global competition.`
  },
  {
    id: 'sample_article_nyt_night_trains',
    title: 'Inside the Quiet Reinvention of Europe’s Overnight Sleeper Trains',
    source: 'The New York Times',
    author: 'European Transport Desk',
    status: 'reading',
    progressPct: 45,
    hoursAgo: 32,
    text: `Shortly after nine o’clock on a crisp autumn evening, Platform 4 at Vienna’s main station hums with an almost cinematic anticipation. Families haul canvas duffels past sleek navy-blue carriages bound for Paris, Amsterdam and Zurich. A decade ago, rail executives dismissed overnight sleeper trains as a quaint relic destined to fade away in the era of budget airlines. Today, they are staging an unmistakable comeback.

The revival owes much to shifting climate sensibilities, particularly among travellers eager to cut back on short-haul flights without sacrificing an entire working day to daytime rail connections. Boarding after dinner and waking up in the heart of another European capital—with no airport security queues or baggage drop-offs—has begun to catch on far beyond railway enthusiasts.

## Modern cabins replace cramped couchettes

Austria’s national operator, ÖBB, led the charge by buying up discarded rolling stock from neighbours who had given up on night services, then commissioning brand-new trains designed around privacy. Gone are the draughty six-berth compartments where strangers awkwardly jostled for elbow room. In their place sit compact solo mini-cabins—part Japanese capsule hotel, part Scandinavian ferry berth—complete with wireless charging, reading lamps and lockable sliding doors.

> “Passengers do not want a museum piece on wheels; they want a reliable night’s sleep and a decent cup of coffee before a nine-o’clock meeting,” explained a senior product designer involved in the refit.

## The stubborn obstacles on the tracks

For all its appeal, expanding cross-border sleeper networks remains a logistical headache. Europe’s railways are still stitched together from incompatible national signalling systems, varying electrical voltages and rigid track-access charges that penalise trains crossing three frontiers in a single night. Adding to the friction, overnight engineering works frequently force operators to reroute trains at short notice, throwing timetables off balance.

Start-up operators have also struggled to get hold of spare carriages, as manufacturers face multi-year backlogs. Still, governments are gradually starting to iron out cross-border red tape and lower night-time track fees. If national networks manage to pull together, Europe’s night trains could move from niche novelty back into the mainstream of continental travel.`
  },
  {
    id: 'sample_article_economist_supply_chains',
    title: 'Why Global Supply Chains Are Proving Harder to Unwind Than Politicians Claimed',
    source: 'The Economist',
    author: 'Global Trade & Geopolitics',
    status: 'unread',
    progressPct: 0,
    hoursAgo: 44,
    text: `In speeches from Washington to Brussels, “resilience” has become the watchword of economic statecraft. In the wake of pandemic lockdowns and rising geopolitical tensions, Western leaders vowed to bring critical manufacturing home—or at least shift it to friendly nations, a strategy swiftly dubbed “friend-shoring”. Billions in subsidies were drawn up to coax semiconductor foundries, battery makers and pharmaceutical suppliers closer to domestic markets.

Yet trade data tell a far messier story. While direct bilateral shipments between the United States and China have indeed dipped across several high-tariff categories, overall supply networks have not so much broken apart as lengthened. Factories have sprung up across Mexico, Vietnam, Poland and Morocco, assembling finished products that still rely heavily on intermediate components, refined minerals and industrial tooling sourced from East Asia.

## The hidden depth of industrial ecosystems

Building a modern factory is rarely just a matter of pouring concrete and signing tax breaks. Competitive manufacturing hinges on dense clusters of specialised subcontractors—mould makers, chemical coaters, precision fastener workshops—located within a two-hour drive of one another. Recreating such ecosystems from scratch takes decades, not a single legislative term.

Multinational chief executives are by no means blind to geopolitical risk. Most have adopted a “China plus one” playbook, diversifying final assembly across two or three continents so a single port closure or tariff hike cannot paralyse deliveries. However, completely severing ties with established Asian suppliers would drive up consumer prices sharply and leave firms exposed to shortages of specialised inputs.

## A world of trade detours, not full retreat

Consequently, globalisation is not dying; it is mutating into a more intricate, costlier web of connector economies. Countries that maintain open trade agreements with both major blocs are reaping a windfall in foreign investment and logistics jobs. Policymakers hoping for a clean, swift decoupling are learning a humbling lesson: supply chains built over forty years of relentless specialisation do not unwind overnight.`
  },
  {
    id: 'sample_article_atlantic_boredom',
    title: 'The Case for Boredom in an Age of Perpetual Entertainment',
    source: 'The Atlantic',
    author: 'Ideas & Psychology',
    status: 'unread',
    progressPct: 0,
    hoursAgo: 56,
    text: `Think back to the last time you stood in a bakery queue, rode a commuter bus or waited for a kettle to boil without reaching for your phone. For most adults today, even a thirty-second lull triggers an automatic reflex to unlock a glass screen and fill the silence with headlines, messages or short-form clips. Without quite noticing, we have engineered everyday boredom almost entirely out of existence.

On the surface, banishing dull moments sounds like an obvious triumph of convenience. Why stare out of a rain-streaked train window when the entire library of human knowledge—and an endless stream of witty commentary—sits in your coat pocket? Yet cognitive scientists warn that warding off every flicker of restlessness may come at a steep creative and emotional cost.

## What happens when the mind is allowed to wander

Neuroimaging studies show that when external stimulation drops away, the brain does not simply power down. Instead, it shifts into the “default mode network”, a constellation of regions involved in autobiographical memory, long-term planning and unexpected associative leaps. It is precisely during unscripted mental drift—in the shower, on a solitary walk, or gazing blankly at a ceiling—that stubborn work problems suddenly click into place.

By constantly plugging every spare gap with curated novelty, we deprive the mind of the fallow time needed to digest what we have already read and experienced. Paradoxically, the relentless pursuit of stimulation can wear thin remarkably fast, leaving people feeling simultaneously overstimulated and vaguely unfulfilled.

## Reclaiming small pockets of quiet

Reintroducing healthy boredom does not require retreating to a remote cabin or swearing off modern technology altogether. Psychologists suggest far humbler experiments: leaving your phone in another room during morning coffee, taking a twenty-minute walk without podcasts, or reading a single long article from start to finish without checking notifications.

At first, the quiet can feel strangely uncomfortable—an itch to check what you might be missing. Yet once that initial restlessness subsides, mental space opens up again, setting the stage for deeper focus, original thought and a calmer sense of time.`
  },
  {
    id: 'sample_article_reuters_med_crops',
    title: 'How Drought-Resistant Crops Are Reshaping Mediterranean Farming',
    source: 'Reuters',
    author: 'Environment & Agriculture',
    status: 'unread',
    progressPct: 0,
    hoursAgo: 70,
    text: `Across Andalusia, Sicily and southern France, farmers are bracing for a future in which scorching summers and erratic spring rainfall are no longer rare anomalies but the baseline reality. Reservoirs that once brimmed through June have repeatedly dropped to alarming lows, prompting regional authorities to impose strict irrigation quotas on orchards and vegetable growers.

Faced with water bills that threaten to wipe out slim harvests, agricultural cooperatives are rethinking crops that have anchored rural landscapes for generations. In parts of southern Spain, water-intensive avocado and citrus groves are gradually giving way to hardy alternatives such as pistachios, carob trees and drought-tolerant ancient wheat varieties that can thrive on a fraction of the moisture.

## Reviving forgotten seeds with modern science

Agronomists say the transition stems from a blend of old wisdom and genomic research. Seed banks across the Mediterranean are dusting off centuries-old landraces—local barley, chickpea and durum wheat strains bred by generations of farmers to survive parched hills—and cross-breeding them with high-yield modern lines.

> “We do not need to invent desert farming from thin air; many of the traits we need are already sitting inside heritage seeds adapted to this very soil,” said Dr. Sofia Conti, a crop geneticist in Bologna.

Alongside hardier seeds, growers are scaling up precision drip irrigation guided by soil-moisture probes and satellite imagery. Rather than flooding fields on a fixed weekly schedule, automated valves deliver exact droplets directly to root zones at dusk, cutting evaporation losses by up to forty per cent.

## Financing a slow agricultural pivot

Even when the agronomy pans out, switching crops carries heavy financial risk. A newly planted pistachio or almond orchard can take five to seven years before bearing a full commercial harvest, leaving smallholders squeezed in the interim. European farm ministers are now under pressure to tie agricultural subsidies more tightly to water stewardship and transition loans—recognising that safeguarding southern Europe’s food security will depend on helping farmers adapt before soils reach the brink of exhaustion.`
  },
  {
    id: 'sample_article_guardian_circadian',
    title: 'Why Circadian Medicine Is Changing How Doctors Time Everyday Treatments',
    source: 'The Guardian',
    author: 'Science & Health',
    status: 'unread',
    progressPct: 0,
    hoursAgo: 84,
    text: `Most patients know how much of a prescribed medicine to take and whether to swallow it with food. Far fewer are ever told what time of day might make the drug work best. Yet a rapidly maturing branch of clinical science—known as circadian medicine—is demonstrating that the human body’s internal twenty-four-hour clock can dramatically alter how treatments are absorbed, metabolised and tolerated.

Almost every organ in the body, from the liver and heart to immune cells patrolling the bloodstream, follows a rhythmic molecular cycle synchronised by daylight. Blood pressure rises sharply shortly before we wake, liver enzymes fluctuate across the afternoon, and tissue-repair mechanisms peak overnight. Treating a patient without taking those biological tides into account is a little like launching a boat without checking the harbour timetable.

## Timing as a free multiplier for existing drugs

Clinical trials carried out over the past decade are starting to bear out what chronobiologists long suspected. In several studies, vaccines administered in the morning generated stronger antibody responses in older adults than identical doses given late in the afternoon. Similarly, researchers investigating cancer therapies have found that aligning certain infusions with periods when healthy cells are dividing more slowly can reduce severe side effects without blunting the attack on tumours.

Even routine hospital design is coming under fresh scrutiny. Bright fluorescent wards kept lit around the clock, paired with noisy overnight check-ins, sit directly at odds with patients’ circadian rhythms—disrupting sleep and potentially slowing post-operative recovery. A handful of European clinics have begun installing tunable lighting that mimics natural dawn and dusk while clustering non-urgent observations during waking hours.

## Moving carefully from lab to clinic

Nonetheless, physicians caution against rigid one-size-fits-all schedules. Shift workers, teenagers and older adults often have very different internal clocks—meaning that “eight in the morning” on a wall clock does not correspond to the same biological hour for everyone. Wearable sensors and simple blood-based biomarkers may soon pave the way for personalised timing guidelines, turning the clock itself into one of medicine’s quietest and most affordable tools.`
  },
  {
    id: 'sample_article_ft_timber_towers',
    title: 'Timber Skyscrapers: Can Engineered Wood Reshape the Modern Skyline?',
    source: 'Financial Times',
    author: 'Architecture & Cities',
    status: 'unread',
    progressPct: 0,
    hoursAgo: 96,
    text: `Steel and reinforced concrete defined the twentieth-century skyline, enabling architects to raise offices and apartment towers dozens of storeys into the clouds. Yet both materials carry an enormous environmental shadow: cement and steel production together account for well over a tenth of global carbon emissions. Now a wave of structural engineers from Stockholm to Vancouver is testing an unlikely rival—mass timber.

Rather than relying on raw logs, modern timber construction uses cross-laminated panels: thick layers of sustainably harvested softwood glued together with their grains alternating at right angles. The resulting slabs are remarkably light, dimensionally stable and strong enough to rival concrete floors, while locking away carbon absorbed during the trees’ decades of growth.

## Faster builds, quieter neighbourhoods

On tight urban plots, engineered wood offers tangible practical advantages. Prefabricated panels arrive on site numbered like giant flat-pack furniture, allowing cranes to hoist an entire floor into place in a matter of days with far fewer lorry deliveries and a fraction of the jackhammer noise. Because a timber frame weighs roughly a fifth as much as a comparable concrete structure, developers can also add extra storeys atop existing heritage buildings without overloading old foundations.

Unsurprisingly, high-rise wood still draws understandable scepticism from insurers and municipal fire marshals. Engineers point out that dense mass timber behaves very differently from thin domestic framing: in a blaze, the outer layer chars slowly into a protective crust that insulates the structural core underneath, often maintaining load-bearing strength more predictably than exposed steel, which buckles at high temperatures.

## Counting the real cost of going green

As it stands, engineered timber rarely beats conventional concrete on upfront sticker price, especially when specialised fire testing and higher insurance premiums are factored in. Forestry watchdogs also warn that a sudden global boom must not outstrip responsible replanting. Even so, as cities tighten carbon rules on new developments, hybrid towers combining concrete cores with warm, exposed timber floors look poised to shift from architectural showcase to everyday urban standard.`
  },
  {
    id: 'sample_article_nyt_repair_cafes',
    title: 'The Rise of the Repair Café: Why Consumers Are Fighting Back Against Disposable Tech',
    source: 'The New York Times',
    author: 'Consumer Tech & Society',
    status: 'reading',
    progressPct: 35,
    hoursAgo: 110,
    text: `On the first Saturday of every month, a community hall in Bristol transforms into an improvised clinic for ailing household gadgets. Around long trestle tables strewn with precision screwdrivers, soldering irons and multimeters, retired electricians and software engineers peer inside stubborn toasters, silent espresso machines and laptops whose hinges have snapped just months after the warranty ran out.

What began fifteen years ago as a modest neighbourhood experiment in Amsterdam has blossomed into a worldwide network of more than three thousand volunteer-run “Repair Cafés”. Visitors bring broken items free of charge, sit beside a fixer and learn how to diagnose a blown thermal fuse or replace a worn-out battery—pushing back against a throwaway culture that treats everyday appliances as sealed, disposable black boxes.

## Why fixing things became so difficult

For decades, household electronics came with printed circuit diagrams tucked inside the casing and standard Phillips screws on the back panel. Over the past twenty years, however, the drive for slimmer designs and cheaper assembly gave way to glued glass screens, proprietary star-shaped fasteners and software locks that refuse to recognise third-party spare parts. When a minor component fails, consumers are frequently quoted a repair bill that approaches the price of a brand-new model.

> “Half the appliances that land on my table are not truly broken—they just need a two-pound capacitor and twenty minutes of patient troubleshooting,” said Martin O’Neill, a volunteer technician in Bristol.

## Right-to-repair laws begin to turn the tide

Grassroots frustration has steadily filtered into legislation. Across the European Union and several U.S. states, new right-to-repair rules are obliging manufacturers to stock spare parts for up to a decade, publish repair manuals and display durability ratings at the point of sale. Smartphone makers, once fiercely resistant, have begun launching self-repair kits and modular battery designs.

In short, fixing a kettle or laptop is no longer viewed merely as an eccentric hobby for tinkerers. For households squeezed by living costs—and increasingly uneasy about mountains of electronic waste—repair has become both an act of quiet pragmatism and a way to reclaim genuine ownership over the objects they buy.`
  },
  {
    id: 'sample_article_bbc_maritime_slang',
    title: 'How Sea Shanties and Maritime Slang Quietly Shaped Everyday English',
    source: 'BBC News',
    author: 'Culture & Language',
    status: 'read',
    progressPct: 100,
    hoursAgo: 140,
    text: `You do not need to have ever set foot on a tall ship to speak like an eighteenth-century sailor. Open any English newspaper or sit through a corporate board meeting, and nautical idioms drift past every few minutes. Executives promise to “weather the storm”, politicians scramble to “batten down the hatches”, and cautious analysts advise investors to “know the ropes” before committing capital.

Linguists estimate that hundreds of everyday English expressions stem from the centuries when maritime trade formed the lifeblood of Britain and its ports. Life aboard wooden sailing vessels demanded instant clarity: a misunderstood order during a gale could cost lives. As a result, sailors forged a crisp, vivid vocabulary built around rigging, winds and navigation that proved remarkably durable once carried ashore.

## Hidden meanings behind familiar idioms

Many phrases have drifted so far from the sea that modern speakers rarely guess their origins. To be “taken aback”—now meaning startled or caught off guard—originally described a sudden shift in wind that slammed a ship’s square sails backward against the mast, halting the vessel dead in the water. Similarly, “by and large” combined two sailing terms: sailing “by” the wind (close into the breeze) and sailing “large” (with the wind behind the beam), meaning a vessel handled well under all conditions.

Even workplace slang carries salty footprints. Giving someone “leeway” comes from the sideways drift of a hull pushed downwind, while a deal that is “above board” evokes pirates or smugglers keeping their crew in plain sight on the open deck rather than hiding armed men below.

## Why seafaring metaphors endure

Language historians note that sea metaphors took on a life of their own because they capture uncertainty, teamwork and sudden danger better than almost any landlocked equivalent. Whether steering a company through turbulent markets or keeping an even keel during a stressful week, English speakers continue to draw on an idiom handed down across generations of mariners. All in all, the sea may feel distant from modern city life, yet its echoes remain woven into every conversation.`
  }
];

const SAMPLE_ANNOTATIONS_SPEC = [
  // Article 1 — The Economist (Grid)
  {
    id: 'sample_ann_1',
    articleId: 'sample_article_economist_grid',
    phrase: 'keep up with',
    canonicalForm: 'to keep up with',
    translationFr: 'suivre le rythme de',
    nuance: 'Phrasal verb courant en presse économique',
    category: 'idiom'
  },
  {
    id: 'sample_ann_2',
    articleId: 'sample_article_economist_grid',
    phrase: 'bottleneck',
    canonicalForm: 'bottleneck',
    translationFr: 'goulet d’étranglement',
    nuance: 'Métaphore industrielle et logistique',
    category: 'vocab'
  },
  {
    id: 'sample_ann_3',
    articleId: 'sample_article_economist_grid',
    phrase: 'In practice',
    canonicalForm: 'in practice',
    translationFr: 'dans les faits / en pratique',
    nuance: 'Connecteur journalistique d’opposition (face à « on paper »)',
    category: 'discourse'
  },
  {
    id: 'sample_ann_4',
    articleId: 'sample_article_economist_grid',
    phrase: 'rein in',
    canonicalForm: 'to rein in',
    translationFr: 'maîtriser / juguler',
    nuance: 'Phrasal verb très fréquent pour les prix ou l’inflation',
    category: 'idiom'
  },
  {
    id: 'sample_ann_5',
    articleId: 'sample_article_economist_grid',
    phrase: 'cut through red tape',
    canonicalForm: 'to cut through red tape',
    translationFr: 'sabrer la bureaucratie',
    nuance: 'Expression journalistique courante (lourdeurs administratives)',
    category: 'idiom'
  },

  // Article 2 — The Guardian (Slow journalism)
  {
    id: 'sample_ann_6',
    articleId: 'sample_article_guardian_slow_reading',
    phrase: 'doubling down on',
    canonicalForm: 'to double down on',
    translationFr: 'miser encore davantage sur',
    nuance: 'Phrasal verb très fréquent en presse économique/médias',
    category: 'idiom'
  },
  {
    id: 'sample_ann_7',
    articleId: 'sample_article_guardian_slow_reading',
    phrase: 'By contrast',
    canonicalForm: 'by contrast',
    translationFr: 'à l’inverse / par contraste',
    nuance: 'Connecteur logique d’opposition soutenu',
    category: 'discourse'
  },
  {
    id: 'sample_ann_8',
    articleId: 'sample_article_guardian_slow_reading',
    phrase: 'fickle',
    canonicalForm: 'fickle',
    translationFr: 'versatile / capricieux',
    nuance: 'Registre journalistique (marchés, audiences, revenus)',
    category: 'vocab'
  },

  // Article 3 — Financial Times (Central banks)
  {
    id: 'sample_ann_9',
    articleId: 'sample_article_ft_central_banks',
    phrase: 'walking a tightrope',
    canonicalForm: 'to walk a tightrope',
    translationFr: 'marcher sur la corde raide',
    nuance: 'Expression idiomatique (équilibre politique ou économique délicat)',
    category: 'idiom'
  },
  {
    id: 'sample_ann_10',
    articleId: 'sample_article_ft_central_banks',
    phrase: 'tamp down',
    canonicalForm: 'to tamp down',
    translationFr: 'calmer / tempérer',
    nuance: 'Phrasal verb prisé en presse financière (attentes, tensions)',
    category: 'idiom'
  },
  {
    id: 'sample_ann_11',
    articleId: 'sample_article_ft_central_banks',
    phrase: 'By the same token',
    canonicalForm: 'by the same token',
    translationFr: 'de la même manière / par là même',
    nuance: 'Tournure argumentative soutenue',
    category: 'discourse'
  },

  // Article 5 — NYT (Night trains)
  {
    id: 'sample_ann_12',
    articleId: 'sample_article_nyt_night_trains',
    phrase: 'catch on',
    canonicalForm: 'to catch on',
    translationFr: 'prendre / devenir populaire',
    nuance: 'Phrasal verb courant (tendance, innovation)',
    category: 'idiom'
  },
  {
    id: 'sample_ann_13',
    articleId: 'sample_article_nyt_night_trains',
    phrase: 'For all its appeal',
    canonicalForm: 'for all (something)',
    translationFr: 'malgré tout son attrait',
    nuance: 'Tournure concessive élégante en presse anglophone',
    category: 'discourse'
  },
  {
    id: 'sample_ann_14',
    articleId: 'sample_article_nyt_night_trains',
    phrase: 'iron out',
    canonicalForm: 'to iron out',
    translationFr: 'aplanir / régler les détails de',
    nuance: 'Phrasal verb (difficultés, obstacles administratifs)',
    category: 'idiom'
  },

  // Article 11 — NYT (Repair cafés)
  {
    id: 'sample_ann_15',
    articleId: 'sample_article_nyt_repair_cafes',
    phrase: 'gave way to',
    canonicalForm: 'to give way to',
    translationFr: 'céder la place à',
    nuance: 'Locution verbale journalistique très fréquente',
    category: 'idiom'
  },
  {
    id: 'sample_ann_16',
    articleId: 'sample_article_nyt_repair_cafes',
    phrase: 'In short',
    canonicalForm: 'in short',
    translationFr: 'en somme / en bref',
    nuance: 'Connecteur de synthèse en conclusion d’article',
    category: 'discourse'
  },

  // Article 12 — BBC (Maritime slang)
  {
    id: 'sample_ann_17',
    articleId: 'sample_article_bbc_maritime_slang',
    phrase: 'weather the storm',
    canonicalForm: 'to weather the storm',
    translationFr: 'traverser la tempête / tenir bon',
    nuance: 'Idiome d’origine maritime très courant en économie',
    category: 'idiom'
  },
  {
    id: 'sample_ann_18',
    articleId: 'sample_article_bbc_maritime_slang',
    phrase: 'even keel',
    canonicalForm: 'on an even keel',
    translationFr: 'équilibre stable / cap régulier',
    nuance: 'Métaphore nautique (stabilité émotionnelle ou financière)',
    category: 'vocab'
  }
];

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
 * Construit le catalogue complet d'articles, annotations et flux RSS prêts à insérer dans IndexedDB.
 */
export function buildInitialSamples() {
  const now = Date.now();
  const articleMap = new Map();

  const articles = ARTICLE_SPECS.map((spec) => {
    const tok = tokenizeArticle(spec.text, spec.title);
    const ts = now - (spec.hoursAgo || 1) * 3600 * 1000;
    const article = {
      id: spec.id,
      title: spec.title,
      source: spec.source,
      author: spec.author,
      url: '',
      rawText: spec.text,
      blocks: tok.blocks,
      sentences: tok.sentences,
      wordCount: tok.wordCount,
      status: spec.status || 'unread',
      lastWordIndex: 0,
      progressPct: spec.progressPct || 0,
      createdAt: ts,
      updatedAt: ts,
      isSample: true
    };
    articleMap.set(article.id, article);
    return article;
  });

  const annotations = [];
  for (let i = 0; i < SAMPLE_ANNOTATIONS_SPEC.length; i += 1) {
    const spec = SAMPLE_ANNOTATIONS_SPEC[i];
    const art = articleMap.get(spec.articleId);
    if (!art) continue;
    const range = findRangeForPhrase(art.blocks, spec.phrase);
    if (!range) continue;

    annotations.push({
      id: spec.id,
      articleId: art.id,
      articleTitle: art.title,
      source: art.source,
      expression: spec.phrase,
      canonicalForm: spec.canonicalForm,
      translationFr: spec.translationFr,
      nuance: spec.nuance,
      sentence: art.sentences[range.sentenceIndex] || '',
      startWordIndex: range.startWordIndex,
      endWordIndex: range.endWordIndex,
      sentenceIndex: range.sentenceIndex,
      category: spec.category,
      createdAt: now - (i + 1) * 900 * 1000
    });
  }

  return {
    articles,
    annotations,
    feeds: DEFAULT_RSS_FEEDS
  };
}
