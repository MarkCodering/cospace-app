// The written contract of the simulation: the shape of the state, the actions,
// what the engine sends to the interface, and the shape of a system module.
// There is no code here: only JSDoc types that the rest of shared/game/ and
// the client import with `import('./types.js').GameState`.
//
// Units, everywhere: money is plain dollars (numbers), time is whole weeks
// since the start of the career (week 0 = Y1 Q1 W1), percentages run 0..100
// unless a field says "fraction" (0..1). The state is plain JSON: no classes,
// no undefined, no NaN, no dates.

// =============================================================== fixed ids ===
// The lists themselves are exported from constants.js under the names in brackets.

/** @typedef {'create' | 'play' | 'ended'} Mode  [MODES] */
/** @typedef {'vision' | 'hustle' | 'charisma' | 'tech' | 'grit'} Stat  [STATS] */
/** @typedef {'eng' | 'design' | 'sales' | 'marketing' | 'ops' | 'research'} Role  [ROLES] */
/** @typedef {'consumer' | 'saas' | 'fintech' | 'hardware' | 'bio' | 'climate' | 'ai'} Industry  [INDUSTRIES] */
/** @typedef {'free' | 'freemium' | 'subscription' | 'usage' | 'enterprise' | 'onetime'} PricingModel  [PRICING_MODELS] */
/** @typedef {'billboards' | 'social' | 'influencers' | 'sales' | 'partnerships' | 'popups'} Channel  [CHANNELS] */
/** @typedef {'chase' | 'okafor' | 'rex' | 'kovac' | 'omnicorp'} RivalId  [RIVALS] */
/** @typedef {'bea' | 'dex' | 'imani' | 'celeste' | 'liftoff' | 'priya' | 'brock' | 'hale' | 'marguerite' | 'henrik'} InvestorId  (data/investors.js) */
/** @typedef {'crestview' | 'oakline' | 'paloverde' | 'sandridge' | 'somarket' | 'spire' | 'mission' | 'garage'} DistrictId  [DISTRICTS] */
/** @typedef {'industry' | 'employer' | 'public'} RepTrack  [REP_TRACKS] */
/** @typedef {'priceWar' | 'talentPoach' | 'featureRace' | 'prBattle' | 'investorLockout' | 'partnershipBlock' | 'hostileAcquisition' | 'patentFight'} ConflictType  [CONFLICT_TYPES] */
/** @typedef {'golden' | 'gilded' | 'open' | 'second' | 'walkaway' | 'bankrupt' | 'ousted'} EndingId  [ENDINGS] */
/** @typedef {'boom' | 'bubble' | 'crash' | 'recovery'} EconomyPhase  [ECONOMY_PHASES] */
/** @typedef {'none' | 'preseed' | 'seed' | 'A' | 'B' | 'C' | 'growth' | 'public'} RoundId  [ROUNDS], in order */
/** @typedef {'pitch' | 'negotiate' | 'recruit' | 'court' | 'board' | 'demo'} DuelKind  [DUEL_KINDS] */
/** @typedef {'fail' | 'pass' | 'strong' | 'legendary'} Grade  [GRADES]: conviction < 50, >= 50, >= 75, >= 100 */
/** @typedef {'growth' | 'revenue' | 'pmf' | 'hype' | 'team' | 'vision'} Taste  what an opponent or investor cares about */
/** @typedef {'speed' | 'balanced' | 'quality'} Tradeoff  [TRADEOFFS] */
/** @typedef {'mvp' | 'feature' | 'polish' | 'bugfix' | 'product2'} BuildKind  [BUILD_KINDS] */
/** @typedef {'chirper' | 'hackathon' | 'keynote'} LaunchVenue  [LAUNCH_VENUES] */
/** @typedef {'techcrunchy' | 'chirper' | 'nova' | 'system'} NewsSource  [NEWS_SOURCES] */
/** @typedef {'good' | 'bad' | 'warn' | 'info' | 'neutral'} Tone  [TONES] */
/** @typedef {'event' | 'story' | 'stage' | 'board' | 'offer' | 'ending' | 'burnout' | 'insolvency' | 'result'} ModalType  [MODAL_TYPES] */
/** @typedef {'toast' | 'news' | 'modal' | 'modalClosed' | 'duel' | 'sound' | 'celebrate' | 'world' | 'mission' | 'save' | 'p2p'} OutboxKind  [OUTBOX_KINDS] */
/** @typedef {'audits' | 'transparency' | 'stagedRelease'} LabPolicy  [LAB_POLICIES] */
/** @typedef {'finish' | 'pause' | 'open' | 'walkaway'} LabFinalChoice  [LAB_FINAL_CHOICES] */
/** @typedef {'ray' | 'bridge' | 'personal' | 'layoffs' | 'sell'} RescueOption  [RESCUE_OPTIONS] */
/** @typedef {'fix' | 'fine' | 'apologise' | 'layLow'} ScrutinyResponse  [SCRUTINY_RESPONSES] */
/**
 * The seven stages [STAGES], numbered 1..7: Garage, Pre-seed, Seed, Series A–C, Unicorn, Titan, Singularity contender.
 * @typedef {'garage' | 'preseed' | 'seed' | 'series' | 'unicorn' | 'titan' | 'singularity'} StageId
 */
/**
 * Scrutiny levels 0..5 [SCRUTINY_LEVELS]: Clean (from 0), Noticed (15), Under review (35), Investigated (55), Subpoenaed (72), Crackdown (88).
 * @typedef {'clean' | 'noticed' | 'review' | 'investigated' | 'subpoenaed' | 'crackdown'} ScrutinyLevelId
 */
/** @typedef {'remote' | 'hours' | 'equity' | 'mission'} CultureKey  [CULTURE] remote: remote/hybrid/office · hours: chill/normal/crunch · equity: stingy/standard/generous · mission: money/product/world */
/** @typedef {'preseed' | 'seed' | 'A' | 'B' | 'C' | 'growth'} RaiseRound  the rounds an investor can lead */
/** @typedef {'sleep' | 'gym' | 'eat' | 'hack' | 'sell' | 'dinner' | 'hangout' | 'drive'} FounderActivity  (data/lifestyle.js ACTIVITIES) */
/** @typedef {'dropout' | 'hustler' | 'designer' | 'bigtech' | 'athlete'} Background  (data/lifestyle.js BACKGROUNDS) */
/** @typedef {'economy' | 'founder' | 'product' | 'market' | 'team' | 'finance' | 'funding' | 'rivals' | 'scrutiny' | 'lab' | 'events' | 'story' | 'news' | 'venues'} SystemId  in tick order (registry.js) */
/**
 * @typedef {'home' | 'hq' | 'cafe' | 'cowork' | 'vc' | 'angel' | 'accelerator' | 'bank' | 'exchange' | 'law' | 'corporate' | 'university' | 'lab'
 *   | 'factory' | 'datacenter' | 'port' | 'media' | 'arena' | 'court' | 'cityhall' | 'rival' | 'megacorp' | 'landmark' | 'shop' | 'leisure' | 'site'} VenueType  [VENUE_TYPES]
 */
/** @typedef {'desk' | 'board' | 'bed' | 'gym' | 'kitchen' | 'car' | 'door' | 'ray' | 'sam' | 'nova'} HomeSpot  [HOME_SPOTS]: where in the garage an activity lives */
/**
 * Every venue in the city (data/venues.js). The seven HQs, in stage order: home, hacker-house,
 * the-hive, somarket-office, spire-building, crestview-campus, singularity-site.
 * @typedef {'home' | 'beacon-tower' | 'dots-diner' | 'ramen-bar' | 'gym' | 'car-dealer' | 'hacker-house' | 'founders-green' | 'mission-cafe'
 *   | 'angel-loft' | 'mission-cowork' | 'accelerator' | 'the-hive' | 'somarket-office' | 'demo-dome' | 'techcrunchy' | 'somarket-cafe'
 *   | 'unicorn-tower' | 'chase-hq' | 'kovac-hq' | 'the-spire' | 'exchange' | 'bank' | 'law-firm' | 'corp-conglomerate' | 'corp-insurance'
 *   | 'spire-building' | 'rooftop-bar' | 'hale-capital' | 'podcast-capital' | 'seed-fund' | 'growth-fund' | 'sovereign-fund' | 'city-hall'
 *   | 'court' | 'university' | 'the-switchbacks' | 'okafor-lab' | 'research-institute' | 'faculty-club' | 'gallery' | 'realtor' | 'omnicorp'
 *   | 'crestview-campus' | 'rex-hq' | 'golden-span-view' | 'partner-plaza' | 'sea-lion-pier' | 'ferry-hall' | 'singularity-site' | 'factory'
 *   | 'biolab' | 'datacenter' | 'port'} VenueId
 */
/**
 * Story missions of the starter set (data/missions.js; the story builder may add more).
 * @typedef {'mvp' | 'first-users' | 'sam' | 'launch' | 'ramen' | 'move-out' | 'first-hire' | 'first-cheque' | 'seed' | 'demo-day' | 'first-rival'
 *   | 'pmf' | 'poach-season' | 'seven-weeks' | 'unicorn' | 'boardroom-coup' | 'the-bell' | 'titan' | 'build-lab' | 'compute-wars' | 'final-choice'} MissionId
 */
/** @typedef {'layoffs' | 'unsafeRelease'} MoralChoiceId  answered with 'cut'/'keep' and 'ship'/'wait' */

// ================================================================== values ===

/** @typedef {{ s: number, n: number }} RngCursor  `s`: 32-bit state, `n`: numbers drawn so far (rng.js) */
/** @typedef {Record<Stat, number>} StatBlock */
/** @typedef {Record<Role, number>} RoleBlock */

/**
 * A named person: a key employee, a candidate, Sam.
 * @typedef {object} Person
 * @property {string} id  'sam' for the co-founder, otherwise generated ('p12')
 * @property {string} name
 * @property {Role} role
 * @property {string} title  e.g. 'Staff Engineer', 'VP Sales'
 * @property {boolean} exec  executives lift their whole department and need stage 4
 * @property {boolean} [fixed]  cannot be fired or poached (Sam)
 * @property {RoleBlock} skills  1..10 per role
 * @property {number} salary  dollars per year
 * @property {number} equity  fraction of the company promised
 * @property {string[]} traits  ids of data/people.js TRAITS
 * @property {number} loyalty  0..100
 * @property {number} morale  0..100
 * @property {number} portrait  1..12, which face to draw
 * @property {string} from  where they came from: 'story' | 'jobBoard' | 'scout' | 'event' | a rival id
 * @property {number} week  week they appeared (candidates) or joined (key people)
 */

// =================================================================== state ===

/**
 * The whole game: one mutable, JSON-serialisable object. Created by `createGame`, changed only
 * by `act` and `tick`. Each slice has one owning system (named in brackets); other systems read
 * it through that system's readers and change it through its mutators.
 *
 * @typedef {object} GameState
 * @property {number} v  save version (SAVE_VERSION)
 * @property {number} seed  the career's seed (32-bit)
 * @property {number} citySeed  shared by everyone in the same city; drives the economy
 * @property {RngCursor} rng  the career's random stream [engine]
 * @property {number} week  weeks played, 0..TOTAL_WEEKS (480) [engine]
 * @property {Mode} mode  'create' until the company exists, 'ended' after an ending [engine/story]
 * @property {number} ngPlus  how many times New Game+ was started, 0..99
 * @property {number} difficulty  1 + 0.25 per New Game+ (rivals and costs scale with it)
 * @property {boolean} sandbox  free play: cash never runs out, and the snapshot says so
 * @property {FounderState} founder  [founder]
 * @property {CompanyState | null} company  null in 'create' mode
 * @property {EconomyState} economy  [economy]
 * @property {RivalState[]} rivals  [rivals] one per RIVALS id, in that order
 * @property {ConflictState[]} conflicts  [rivals]
 * @property {Record<InvestorId, InvestorState>} investors  [funding]
 * @property {Offer[]} offers  [funding] open term sheets, acquisition offers, p2p offers (at most CAPS.offers)
 * @property {EventsState} events  [events; `pending` is written through kit.raise / kit.dismiss and the engine]
 * @property {StoryState} story  [story]
 * @property {RichRow[]} richList  [engine] recomputed every week (selectors.computeRichList): the top CAPS.richList plus the player
 * @property {NewsItem[]} news  [news] newest first, at most CAPS.news
 * @property {LocationState} location  [venues]
 * @property {DuelState | null} duel  [duel.js] the conversation in progress
 * @property {EndingState | null} ending  [story] set once, by story.endGame
 * @property {{ peers: Peer[] }} city  [engine] other human founders in this city; transient, dropped on load
 * @property {number} ids  counter behind kit.id()
 * @property {{ type: string, data: object }[]} happenings  the bus; empty between calls
 * @property {OutboxItem[]} outbox  what the interface should show; emptied by drainOutbox, dropped on load
 * @property {{ w: number, a?: string, fault?: string, msg?: string }[]} log  the last CAPS.log entries: accepted action types (`a`) with
 *   their week, and faults a system threw while `config.strict` was off (`fault`: 'system.phase', `msg`)
 */

/**
 * @typedef {object} FounderState  [founder]
 * @property {string} name
 * @property {string} color  '#rrggbb'
 * @property {Background} background
 * @property {StatBlock} stats  levels 1..10 (1..6 at creation, CREATE.statPoints in total)
 * @property {StatBlock} xp  progress to the next level of each stat
 * @property {number} energy  0..max (selectors.energy); the weekly budget for activities
 * @property {number} stress  0..100; at 100 the founder burns out
 * @property {number} burnoutWeeks  weeks of forced rest left
 * @property {number} awayWeeks  weeks left on a getaway
 * @property {number} rests  restful activities taken this week (limited)
 * @property {number} salary  dollars per year, paid weekly by the company
 * @property {number} cash  the founder's own money, never negative
 * @property {{ id: string, kind: 'home' | 'car' | 'collection', name: string, value: number }[]} assets  bought things and their resale value
 * @property {string} home  id of data/lifestyle.js HOMES
 * @property {string} car  id of data/lifestyle.js CARS
 * @property {{ sam: number, ray: number, friends: number }} relationships  0..100
 * @property {{ sam: number, ray: number, friends: number }} neglect  weeks since each was last seen
 * @property {{ id: string, name: string, amount: number, week: number, returns: number | null, peer?: string }[]} angel  personal angel bets
 * @property {number} philanthropy  dollars given away in this career
 * @property {number} companies  companies founded so far (carried through restarts)
 * @property {Record<string, boolean>} flags  story and event flags ('soldData', …)
 */

/**
 * @typedef {object} CompanyState
 * @property {string} name
 * @property {Industry} industry
 * @property {string} tagline
 * @property {string} color  '#rrggbb'
 * @property {{ glyph: string, shape: string }} logo  shape: one of CREATE.logoShapes
 * @property {number} foundedWeek
 * @property {number} stage  1..7 [finance]
 * @property {RoundId} round  the last round closed [funding]
 * @property {VenueId} hq  [finance]
 * @property {VenueId[]} hqs  every HQ held so far, in order [finance]
 * @property {number} cash  dollars; may go below zero (insolvency) [finance]
 * @property {CompanyStats} stats  peaks and counters, written through kit.bump / kit.peak
 * @property {ProductState} product  [product]
 * @property {{ name: string, pitch: string, quality: number, launched: boolean }[]} products  further product lines [product]
 * @property {MarketState} market  [market]
 * @property {TeamState} team  [team]
 * @property {{ capacity: number, facilities: { id: string, kind: string, venueId: VenueId }[] }} ops  [finance] customers the
 *   business can serve (it only binds industries that make physical things)
 * @property {FinanceState} fin  [finance]
 * @property {{ name: RoundId, postMoney: number, week: number } | null} lastRound  [funding]
 * @property {number} raisedTotal  dollars raised from investors so far [funding]
 * @property {{ founder: number, cofounder: number, employees: number, investors: { id: string, name: string, pct: number }[] }} cap  [funding]
 *   fractions that sum to 1; investor ids are InvestorIds or 'public', 'bridge', 'secondary', a peer id
 * @property {BoardState} board  [funding]
 * @property {PublicState | null} public  [funding] set by the IPO
 * @property {ScrutinyState} scrutiny  [scrutiny]
 * @property {Record<RepTrack, number>} rep  0..100 each [scrutiny]
 * @property {LabState | null} lab  [lab] null until ground is broken
 * @property {number} [lastSecondaryWeek]  [funding]
 */

/**
 * @typedef {object} CompanyStats
 * @property {number} weeksAlive
 * @property {number} peakValuation
 * @property {number} peakMrr
 * @property {number} peakCustomers
 * @property {number} peakTeam
 * @property {number} peakNetWorth
 * @property {number} layoffs
 * @property {number} crashes
 * @property {number} dealsWon
 * @property {number} duels
 */

/**
 * @typedef {object} ProductState  [product]
 * @property {string} name
 * @property {string} pitch  one sentence made from the idea
 * @property {{ problem: string, segment: string, solution: string }} idea  `segment` is a segment id of the industry
 * @property {boolean} built  the MVP exists
 * @property {boolean} launched
 * @property {number | null} launchWeek
 * @property {number} quality  0..100
 * @property {number} bugs  0..100
 * @property {Record<string, number>} features  feature id -> level shipped (1..3)
 * @property {BuildItem[]} queue  built front to back
 * @property {Tradeoff} tradeoff
 * @property {Record<string, boolean>} insights  feature ids whose customer desire is known
 * @property {number} pmf  product-market fit 0..100, recomputed every week
 */

/** @typedef {{ id: string, kind: BuildKind, need: number, done: number, feature?: string, level?: number }} BuildItem  `need`/`done` in build points */

/**
 * @typedef {object} MarketState  [market]
 * @property {string} segment
 * @property {number} customers  paying customers
 * @property {number} freeUsers
 * @property {number} price  dollars per customer per month
 * @property {PricingModel} pricing
 * @property {number} mrr  dollars per month, recomputed every week (includes deals)
 * @property {Record<Channel, { level: number, spendPerWeek: number, scale: number }>} channels  level 0..3; `scale` is the stage
 *   scale the level was bought at (a channel bought at an earlier stage is "stale": cheaper and smaller)
 * @property {number} hype  0..100, decays
 * @property {number} awareness  0..100, decays slowly
 * @property {{ id: string, name: string, mrr: number, weeksLeft: number }[]} deals  enterprise contracts
 * @property {number} dealWeek  week of the last deal negotiation (cooldown)
 * @property {{ week: number, mrr: number, customers: number }[]} history  one point a week, at most CAPS.history
 */

/**
 * @typedef {object} TeamState  [team]
 * @property {Person[]} key  named people (Sam first, once he has joined)
 * @property {RoleBlock} headcount  anonymous staff per department
 * @property {RoleBlock} avgSkill  1..10 per department
 * @property {number} morale  0..100
 * @property {{ remote: 'remote' | 'hybrid' | 'office', hours: 'chill' | 'normal' | 'crunch', equity: 'stingy' | 'standard' | 'generous', mission: 'money' | 'product' | 'world' }} culture  [CULTURE]
 * @property {Person[]} candidates  the shortlist, at most CAPS.candidates
 * @property {RoleBlock} openRoles  hires an executive is still making (`team/hireBatch { plan: true }`)
 * @property {number} jobBoardWeek
 */

/**
 * @typedef {object} FinanceState  [finance]
 * @property {{ weeksLeft: number, since: number } | null} insolvency  the countdown while cash is below zero
 * @property {boolean} rayLoan  Uncle Ray has already helped
 * @property {number} bridges  bridge loans taken (two at most while private)
 * @property {number} valuation  the cached mark, dollars (read it with selectors.valuation)
 * @property {number} gateTold  the last stage whose gate was announced as ready
 * @property {Ledger} week  the running books of the current week
 * @property {Ledger & { net: number }} ledger  last week's closed books
 * @property {{ week: number, cash: number, valuation: number }[]} history  at most CAPS.history
 */

/**
 * Dollars per category for one week. Income: revenue, funding, income. Costs: the rest.
 * @typedef {Record<'revenue' | 'funding' | 'income' | 'cogs' | 'payroll' | 'rent' | 'marketing' | 'compute' | 'salary' | 'activity' | 'legal' | 'fines' | 'other', number>} Ledger
 */

/**
 * @typedef {object} BoardState  [funding]
 * @property {{ who: 'founder' | 'cofounder' | 'independent' | string, name: string }[]} seats  `who` is otherwise an investor id
 * @property {number} confidence  0..100
 * @property {{ week: number, deadlineWeek: number } | null} coup  a vote has been called; miss the deadline and the ending is 'ousted'
 * @property {number} demoWeek  week of the last demo day (cooldown)
 */

/**
 * @typedef {object} PublicState  [funding]
 * @property {number} sharePrice  dollars
 * @property {number} shares
 * @property {'cautious' | 'steady' | 'bold'} guidance
 * @property {number} ipoWeek
 * @property {number} ipoPrice
 * @property {number} quarterMrr  MRR at the last quarterly report
 */

/**
 * @typedef {object} ScrutinyState  [scrutiny]
 * @property {number} value  0..100
 * @property {number} level  0..5, see SCRUTINY_LEVELS
 * @property {{ id: string, label: string, amount: number, week: number }[]} causes  what it is about, at most CAPS.causes
 * @property {number} layLowWeeks
 * @property {number} apologyWeek
 */

/**
 * @typedef {object} LabState  [lab]
 * @property {boolean} built
 * @property {number} buildWeeksLeft
 * @property {number} capability  0..100; waits at LAB.finalChoiceAt (90) until the final choice is 'finish'
 * @property {number} alignment  0..100; at 100 capability, >= LAB.goldenAlignment gives the golden ending
 * @property {number} compute  units owned
 * @property {number} researchers  kept for the interface (the research department does the work)
 * @property {number} data  the business's data advantage, 1 = none
 * @property {number} budgetPerWeek  dollars
 * @property {number} safetyShare  fraction of the budget spent on safety
 * @property {Record<LabPolicy, boolean>} policies
 * @property {number} incidents
 * @property {number} paused  weeks of pause left
 * @property {number} bought  compute units bought this quarter
 * @property {LabFinalChoice | null} finalChoice
 */

/**
 * @typedef {object} EconomyState  [economy]
 * @property {EconomyPhase} phase
 * @property {EconomyPhase} next
 * @property {number} weeksLeft  in this phase
 * @property {number} index  the market index, 1 = normal
 * @property {{ valuation: number, funding: number, spend: number, salary: number, rent: number }} mult  this week's multipliers
 * @property {Record<DistrictId, number>} rent  local rent pressure per district, 0 = none
 * @property {RngCursor} rng  seeded by the city seed: the same cycle for everyone in the city
 */

/**
 * @typedef {object} RivalState  [rivals]
 * @property {RivalId} id
 * @property {string} name  the company
 * @property {string} founder
 * @property {string} archetype
 * @property {string} color
 * @property {number} stage  1..7
 * @property {number} valuation
 * @property {number} mrr
 * @property {number} share  fraction of the player's market they hold
 * @property {number} cash
 * @property {{ capability: number, alignment: number, slowed: number } | null} lab  their frontier lab once it exists
 * @property {number} relation  -100..100 with the player
 * @property {{ week: number, what: string, type?: string }[]} memory  what the player did to them, at most CAPS.memory
 * @property {boolean} active  in the player's market yet
 * @property {boolean} allied
 * @property {number | null} appearedWeek
 * @property {number} nextMoveWeek
 */

/**
 * @typedef {object} ConflictState  [rivals]
 * @property {string} id
 * @property {ConflictType} type
 * @property {'player' | RivalId} attacker
 * @property {'player' | RivalId} defender
 * @property {number} startedWeek
 * @property {number} weeksLeft
 * @property {number} intensity  0..1
 * @property {string | null} counter  the counter that is working
 * @property {string[]} tried  counters that failed
 * @property {object} data
 */

/** @typedef {{ relation: number, met: boolean, passedUntil: number, lockedOutBy: RivalId | null, lockedUntil?: number }} InvestorState  [funding] relation 0..100 */

/**
 * @typedef {object} Offer  [funding]
 * @property {string} id
 * @property {'termSheet' | 'acquisition' | 'p2pOut'} kind
 * @property {number} expiresWeek
 * @property {InvestorId} [investor]  term sheets: who, and the terms below
 * @property {string} [investorName]
 * @property {Grade} [grade]
 * @property {RoundId} [round]
 * @property {number} [amount]  dollars invested (term sheets, p2p)
 * @property {number} [preMoney]
 * @property {number} [postMoney]
 * @property {number} [dilution]  fraction
 * @property {boolean} [boardSeat]
 * @property {'standard' | 'founderFriendly'} [control]
 * @property {string} [buyer]  acquisitions: a rival id or 'megacorp', with `buyerName` and `price`
 * @property {string} [buyerName]
 * @property {number} [price]
 * @property {string} [to]  p2pOut: the peer id, with `name` and `amount`
 * @property {string} [name]
 */

/**
 * @typedef {object} EventsState  [events]
 * @property {ModalSpec[]} pending  decisions waiting for `event/choose` (any system raises them with kit.raise)
 * @property {{ id: string, kind: 'event', eventId: string, venueId: VenueId, label: string, expiresWeek: number }[]} located  events waiting at a venue
 * @property {Record<string, number>} seen  event id -> times seen
 * @property {Record<string, number>} cooldowns  event id -> first week it may come back
 * @property {number} nextWeek  when the deck deals next
 */

/**
 * @typedef {object} StoryState  [story]
 * @property {number} act  1..5, see ACTS
 * @property {Record<string, { state: 'locked' | 'active' | 'done' | 'failed', objectives: Record<string, boolean>, startedWeek: number | null,
 *   deadlineWeek: number | null, doneWeek?: number }>} missions  by mission id
 * @property {Record<string, string>} choices  story and moral choices made: choice id -> option id
 * @property {{ built: boolean, level: number, warmth: number }} nova  warmth 0..100
 * @property {number} tutorialStep
 * @property {boolean} epilogue  the player keeps roaming after the ending
 * @property {Record<MoralChoiceId, number>} moral  week each moral choice was last asked
 */

/** @typedef {{ id: string, name: string, company: string, netWorth: number, kind: 'npc' | 'rival' | 'peer' | 'you', rank: number }} RichRow */
/** @typedef {{ id: string, week: number, source: NewsSource, text: string, tone: Tone, about?: string }} NewsItem  `about`: 'company' by default, 'city' for ambient colour, otherwise the first part of the headline template's key ('stage', 'round', 'rival', 'lab', …) */
/** @typedef {{ at: VenueId, visited: Record<string, boolean>, last: Record<string, number> }} LocationState  `last`: activity id -> week it was last done (cooldowns) */
/** @typedef {PublicSnapshot & { id: string }} Peer */

/**
 * @typedef {object} EndingState  [story]
 * @property {EndingId} id
 * @property {number} week
 * @property {string} title
 * @property {string} text
 * @property {Tone} tone
 * @property {boolean} win
 * @property {string} winner  who reached the Singularity (or the company's own name)
 * @property {{ weeks: number, stage: number, valuation: number, netWorth: number, peakValuation: number, peakMrr: number, peakCustomers: number,
 *   peakTeam: number, raised: number, philanthropy: number, warmth: number, capability: number, alignment: number, missions: number, companies: number }} stats
 */

// ============================================================ engine calls ===

/**
 * @typedef {object} GameOptions  for createGame
 * @property {number | string} [seed]  default 1
 * @property {number | string} [citySeed]  default: the seed
 * @property {{ name?: string, color?: string }} [founder]
 * @property {number} [ngPlus]
 * @property {boolean} [sandbox]
 * @property {object} [carry]  what the systems' `carry()` kept from the last career (restarts only)
 */

/**
 * @typedef {object} CreateCompanyPayload  the fields of `create/company`
 * @property {Industry} industry
 * @property {string} name  1..CREATE.nameMax characters
 * @property {string} [tagline]  up to CREATE.taglineMax
 * @property {Background} [background]
 * @property {StatBlock} stats  CREATE.statMin..statMax each, CREATE.statPoints in total
 * @property {string} [color]  '#rrggbb'
 * @property {{ glyph?: string, shape?: string }} [logo]
 * @property {{ problem?: string, segment?: string, solution?: string }} [idea]  defaults are drawn from the industry
 * @property {string} [productName]  up to 28 characters; default: made from the idea
 */

/** @typedef {{ night?: boolean }} Env  what the client knows and the simulation does not (the sky). Passed to act, tick, activitiesAt. */
/** @typedef {{ week: number, monthEnd: boolean, quarterEnd: boolean, yearEnd: boolean, env: Env }} TickInfo  the second argument of a system's tick */

/**
 * What `act` returns. A refusal changes nothing and carries a sentence for the player.
 * @typedef {{ ok: true, [extra: string]: any } | { ok: false, error: string }} ActionResult
 */

/**
 * Every action the engine accepts. Actions are flat: `{ type, ...fields }`.
 *
 * Always available: `city/peers`, `p2p/receive`. In 'create' mode only `create/company`. During
 * a duel only `duel/*`. After the ending only the `game/*` actions, `event/choose` and `travel/arrive`.
 * `debug/*` actions skip those gates and are always accepted: the client decides whether to offer them.
 *
 * @typedef {(
 *   | ({ type: 'create/company' } & CreateCompanyPayload)
 *   | { type: 'event/choose', id: string, choice: string }                    answer a pending modal
 *   | { type: 'duel/move', move: string }                                     one of `state.duel.hand`
 *   | { type: 'duel/abandon' }
 *   | { type: 'city/peers', peers: object[] }                                 untrusted snapshots, each with an `id`
 *   | { type: 'game/newGamePlus' } | { type: 'game/foundAgain' } | { type: 'game/epilogue' }
 *   | { type: 'travel/arrive', to: VenueId }
 *   | { type: 'venue/do', activity: string, option?: string }                 one of `activitiesAt(state, here)`
 *   | { type: 'founder/do', what: FounderActivity }
 *   | { type: 'life/buy', id: string }                                        a home, car or collection id
 *   | { type: 'life/donate', amount: number, cause?: string }
 *   | { type: 'life/angel', amount: number, name?: string }
 *   | { type: 'life/getaway', id: 'fogcoast' | 'vineyard' | 'tahoe' }
 *   | { type: 'product/startBuild', kind: BuildKind, feature?: string }
 *   | { type: 'product/cancelBuild', id: string }
 *   | { type: 'product/setTradeoff', tradeoff: Tradeoff }
 *   | { type: 'product/launch', venue?: LaunchVenue }
 *   | { type: 'market/setPrice', price: number }
 *   | { type: 'market/setPricing', pricing: PricingModel }
 *   | { type: 'market/setChannel', channel: Channel, level: 0 | 1 | 2 | 3 }
 *   | { type: 'team/hire', id: string } | { type: 'team/fire', id: string } | { type: 'team/retain', id: string }
 *   | { type: 'team/hireBatch', role: Role, count: number, plan?: boolean }
 *   | { type: 'team/layoff', fraction: number } | { type: 'team/layoff', role: Role, count: number }
 *   | { type: 'team/setCulture', remote?: string, hours?: string, equity?: string, mission?: string }
 *   | { type: 'team/jobBoard', role?: Role, exec?: boolean }
 *   | { type: 'finance/setSalary', salary: number }
 *   | { type: 'finance/rescue', option: RescueOption, amount?: number }
 *   | { type: 'hq/move', venue: VenueId }
 *   | { type: 'funding/acceptOffer', id: string } | { type: 'funding/declineOffer', id: string } | { type: 'funding/negotiate', id: string }
 *   | { type: 'funding/secondary', pct: number }                              fraction, at most 0.05
 *   | { type: 'funding/ipo' } | { type: 'funding/boardVote' }
 *   | { type: 'funding/guidance', guidance: 'cautious' | 'steady' | 'bold' }
 *   | { type: 'exit/sellCompany', id?: string }
 *   | { type: 'p2p/offer', to: string, amount: number }
 *   | { type: 'p2p/receive', from: string, msg: object }
 *   | { type: 'rival/startMove', rival: RivalId, move: ConflictType }
 *   | { type: 'rival/counter', conflict?: string, counter: string }
 *   | { type: 'rival/ally', rival: RivalId }
 *   | { type: 'scrutiny/respond', option: ScrutinyResponse, cause?: string }
 *   | { type: 'lab/build' }
 *   | { type: 'lab/setBudget', budgetPerWeek?: number, safetyShare?: number }
 *   | { type: 'lab/buyCompute', units: number }
 *   | { type: 'lab/setPolicy', policy: LabPolicy, on: boolean }
 *   | { type: 'lab/finalChoice', choice: LabFinalChoice }
 *   | { type: 'story/choose', id: MoralChoiceId, option: string }
 *   | { type: 'debug/cash', amount: number } | { type: 'debug/personal', amount: number } | { type: 'debug/energy' }
 *   | { type: 'debug/stage', stage: number } | { type: 'debug/lab', capability?: number, alignment?: number, compute?: number }
 *   | { type: 'debug/event', id: string } | { type: 'debug/duel', kind: DuelKind, toughness?: number, patience?: number }
 *   | { type: 'debug/ending', id: EndingId } | { type: 'debug/set', path: string, value: any }
 * )} Action
 */

// ================================================================= outbox ===

/**
 * What the simulation asks the interface to show. Read and emptied with `drainOutbox(state)`.
 * @typedef {(
 *   | { kind: 'toast', text: string, tone: Tone }
 *   | { kind: 'news', item: NewsItem }
 *   | { kind: 'modal', modal: ModalSpec }
 *   | { kind: 'modalClosed', id: string }                                      a pending modal was withdrawn unanswered
 *   | { kind: 'duel', phase: 'start' }                                         read `state.duel`
 *   | { kind: 'duel', phase: 'update', delta: number, text: string }
 *   | { kind: 'duel', phase: 'end', result: DuelResult & { kind: DuelKind, title: string, opponent: string, text: string } }
 *   | { kind: 'sound', id: string }
 *   | { kind: 'celebrate', what: 'stage' | 'round' | 'ipo' | 'launch' | 'choice', [extra: string]: any }
 *   | { kind: 'world', change: 'company' | 'hq' | 'gate' | 'markers' | 'channels' | 'facility' | 'lab', [extra: string]: any }
 *   | { kind: 'mission', id: string, state: 'active' | 'done' | 'failed' }
 *   | { kind: 'save' }                                                         a good moment to save
 *   | { kind: 'p2p', to: string, msg: { kind: 'invest-offer' | 'invest-accept' | 'invest-decline', offerId: string, [extra: string]: any } }
 * )} OutboxItem
 */

/**
 * A modal. Raised with `kit.raise` it waits in `state.events.pending` for `event/choose`; shown
 * with `kit.show` it only informs.
 * @typedef {object} ModalSpec
 * @property {string} id
 * @property {ModalType} type
 * @property {string} title
 * @property {string} body
 * @property {string} [art]  key for the illustration
 * @property {ModalChoice[]} choices
 * @property {string} [handler]  key of the `choiceHandlers` entry that takes the answer
 * @property {object} [data]  plain facts for the handler
 * @property {number} [week]  week it was raised
 * @property {number} [expiresWeek]  from this week the engine answers it with `fallback` (or its last choice)
 * @property {string} [fallback]
 * @property {boolean} [sticky]  never auto-answered to make room
 */

/** @typedef {{ id: string, label: string, hint?: string, tone?: Tone, disabled?: boolean, reason?: string, action?: Action }} ModalChoice  `action`: for the client to dispatch (ending modals) */

// =================================================================== duels ===

/**
 * @typedef {object} DuelSpec  the argument of duel.startDuel
 * @property {DuelKind} kind
 * @property {string} [handler]  key in `duelHandlers` (default: the kind)
 * @property {string} [title]
 * @property {VenueId} [venue]
 * @property {{ id?: string, name?: string, role?: string, portrait?: number, tastes?: Partial<Record<Taste, number>>, toughness?: number, patience?: number }} [opponent]
 *   tastes 0..2 (1 = neutral), toughness 1..10, patience = rounds (4..6)
 * @property {string} [stakes]  one line: what is on the table
 * @property {{ strengths?: Partial<Record<Taste, number>>, [extra: string]: any }} [context]  kept for the handler; `strengths` 0.3..1.5 per taste
 */

/** @typedef {{ id: string, label: string, hint: string, stat: Stat, risk: 'safe' | 'bold' | 'shady', taste: Taste }} DuelMove */

/**
 * @typedef {object} DuelState  `state.duel`
 * @property {string} id
 * @property {DuelKind} kind
 * @property {string} handler
 * @property {string} title
 * @property {VenueId | null} venue
 * @property {{ id: string, name: string, role: string, portrait: number, tastes: Record<Taste, number>, toughness: number, patience: number }} opponent
 * @property {string} stakes
 * @property {object} context
 * @property {number} round  1..rounds
 * @property {number} rounds
 * @property {number} conviction  0..100, starts at 12
 * @property {'delighted' | 'warming' | 'neutral' | 'cooling'} mood
 * @property {string} line  what the opponent just said (hints at `ask`)
 * @property {Taste | null} ask  the taste that counts extra this round
 * @property {DuelMove[]} hand  four moves
 * @property {{ move: string, delta: number, text: string } | null} last
 * @property {{ round: number, move: string, delta: number }[]} history
 * @property {number} shady  shady moves played
 * @property {boolean} done
 * @property {Grade | null} grade
 */

/** @typedef {{ grade: Grade, conviction: number, rounds: number, shady: number }} DuelResult  what a duel handler receives */

// =========================================================== venues, activities ===

/**
 * @typedef {object} Venue  data/venues.js
 * @property {VenueId} id
 * @property {string} name
 * @property {VenueType} type
 * @property {DistrictId} district
 * @property {[number, number]} at  world x, z of a junction of the street network
 * @property {number} [hq]  the stage whose headquarters this is
 * @property {boolean} [home]
 * @property {string} [rival]  the rival whose office this is
 * @property {string} blurb
 */

/**
 * One thing the founder can do at a venue, as the interface shows it (selectors.activitiesAt).
 * Done with `{ type: 'venue/do', activity: id, option? }` while standing at the venue; the venues
 * system charges `cost` after a successful run.
 * @typedef {object} ActivityView
 * @property {string} id  'system/name'
 * @property {VenueId} venue
 * @property {string} label
 * @property {string} hint
 * @property {{ energy: number, cash: number }} cost
 * @property {boolean} enabled
 * @property {string} [reason]  why not, when disabled
 * @property {Tone} tone
 * @property {string} [badge]
 * @property {HomeSpot} [spot]  where in the garage it lives
 * @property {{ energy?: number, stress?: number }} [gain]
 * @property {{ id: string, label: string, hint?: string, enabled: boolean, reason?: string }[]} [options]  pick one and pass its id as `option`
 */

/**
 * A venue activity as a system registers it.
 * @typedef {object} VenueActivity
 * @property {string} id  'system/name'
 * @property {(state: GameState, venue: Venue, env: Env) => boolean} where  is it offered here?
 * @property {(state: GameState, venue: Venue, env: Env) => Omit<ActivityView, 'id' | 'venue'>} describe
 * @property {(state: GameState, venue: Venue, payload: { option?: string, [extra: string]: any }, env: Env) => ActionResult} run
 */

// ====================================================== effects, conditions ===

/**
 * One effect of the small language of effects.js (`applyEffects(state, effects, env)`); the keys
 * are those of `effects.EFFECTS`. A function `(state, env) => void` is also accepted.
 * @typedef {(
 *   | { cash: number } | { cashWeeks: number } | { personalCash: number }
 *   | { rep: Partial<Record<RepTrack, number>> } | { scrutiny: number, cause?: string }
 *   | { stat: Partial<StatBlock> } | { xp: Partial<StatBlock> } | { energy: number } | { stress: number }
 *   | { morale: number } | { hype: number } | { awareness: number } | { customers: number } | { customersPct: number }
 *   | { quality: number } | { bugs: number } | { insight: number } | { buildPoints: number }
 *   | { relation: { rival: RivalId | 'any', by: number } } | { relationship: { sam?: number, ray?: number, friends?: number } }
 *   | { flag: string } | { unflag: string } | { choice: Record<string, string> } | { warmth: number } | { confidence: number }
 *   | { investor: { id: InvestorId | 'any', by: number } } | { candidate: { role?: Role, skill?: number, exec?: boolean, from?: string } }
 *   | { angel: { name: string, amount: number } } | { join: 'sam' } | { nova: 'built' } | { lab: { capability?: number, alignment?: number } }
 *   | { layoff: number } | { ending: EndingId } | { mission: string } | { event: string }
 *   | { news: string | { source: NewsSource, text: string, tone?: Tone } } | { toast: string, tone?: Tone } | { happen: [string, object?] }
 *   | { chance: number, then?: Effect[], else?: Effect[] } | { if: Condition, then?: Effect[], else?: Effect[] }
 *   | ((state: GameState, env: Env) => void)
 * )} Effect
 */

/** @typedef {number | string | boolean | { gte?: number, gt?: number, lte?: number, lt?: number, eq?: any, ne?: any }} Rule  a bare number means "at least" */

/**
 * A condition of effects.js (`check(state, condition, env)`): every key must hold. The keys are
 * those of `effects.CONDITIONS`, plus `path` with comparators. `null`, `{}` and `true` always
 * hold; a function `(state, env) => boolean` is also accepted.
 * @typedef {boolean | null | ((state: GameState, env: Env) => boolean) | {
 *   stage?: Rule, week?: Rule, cash?: Rule, personalCash?: Rule, customers?: Rule, mrr?: Rule, pmf?: Rule, hype?: Rule, scrutiny?: Rule,
 *   valuation?: Rule, teamSize?: Rule, morale?: Rule, energy?: Rule, stress?: Rule, runway?: Rule, act?: Rule,
 *   round?: RoundId | { gte?: RoundId, gt?: RoundId, lte?: RoundId, lt?: RoundId },
 *   industry?: Industry | Industry[], phase?: EconomyPhase | EconomyPhase[], flag?: string,
 *   has?: HasKey | HasKey[], at?: VenueId | VenueId[], night?: boolean,
 *   rival?: RivalId | { id: RivalId, relation?: Rule }, mission?: string | { id: string, state?: string }, choice?: Record<string, string>,
 *   all?: Condition[], any?: Condition[], not?: Condition,
 *   path?: string, gte?: number, gt?: number, lte?: number, lt?: number, eq?: any, ne?: any
 * }} Condition
 */
/** @typedef {'product' | 'launched' | 'public' | 'lab' | 'duel' | 'gateReady' | 'sam' | 'nova' | 'investors' | 'conflict'} HasKey */

// ================================================================== public ===

/**
 * What other founders in the city see of a company (public.js). Under 1 KB as JSON.
 * @typedef {object} PublicSnapshot
 * @property {number} v  PUBLIC_VERSION
 * @property {string} company
 * @property {string} founder
 * @property {Industry} industry
 * @property {string} color
 * @property {string} glyph
 * @property {string} shape
 * @property {number} stage  1..7
 * @property {number} valuation
 * @property {number} netWorth
 * @property {number} mrr
 * @property {number} week
 * @property {number | null} lab  capability 0..100 once the lab is built
 * @property {EndingId | null} ending
 * @property {string} headline  the latest news about the company, at most 90 characters
 * @property {boolean} sandbox
 */

// ================================================================= systems ===

/**
 * A system module (systems/*.js, registered in registry.js). Everything but `id` is optional.
 * A system owns its slice of the state; others use its exported readers and mutators.
 *
 * @typedef {object} SystemModule
 * @property {SystemId | 'debug'} id
 * @property {object} [TUNING]  every number a balancer may want to change
 * @property {(state: GameState, options: GameOptions) => void} [init]  create the slice in a fresh state (no company yet)
 * @property {(state: GameState, payload: CreateCompanyPayload) => string | null | void} [checkCreate]  a reason to refuse the company, if any
 * @property {(state: GameState, payload: CreateCompanyPayload) => void} [onCompanyCreated]  create the company's part of the slice
 * @property {(state: GameState, t: TickInfo) => void} [tick]  one week; called in registry order
 * @property {(state: GameState, list: { type: string, data: object }[]) => void} [onHappenings]  react to what happened in this act or tick
 * @property {(state: GameState) => void} [migrate]  fill in what an older save lacks (called on every load)
 * @property {(state: GameState, kind: 'ngPlus' | 'again') => object | void} [carry]  what survives a restart, merged into `options.carry`
 * @property {Record<string, (state: GameState, action: Action, env: Env) => ActionResult>} [actions]  by action type
 * @property {Record<string, (state: GameState, duel: DuelState, result: DuelResult, env: Env) => ({ text?: string } | void)>} [duelHandlers]
 *   by `duel.handler`; called once when the duel ends
 * @property {Record<string, (state: GameState, modal: ModalSpec, choiceId: string, env: Env) => ActionResult | void>} [choiceHandlers]
 *   by `modal.handler`; a refusal keeps the modal open
 * @property {VenueActivity[]} [venueActivities]
 */

// ============================================================== happenings ===

/**
 * The bus: `kit.happen(state, type, data)` during an action or a tick; afterwards the engine
 * hands the list to every system's `onHappenings` (news writes headlines from it, story ticks
 * off objectives, founder hands out XP). `data` is plain JSON; fields ending in `Text` are
 * ready-formatted for headline templates.
 *
 * company.created  { name, industry }                 stage.ready      { stage, venue }
 * stage.up         { stage, stageName, venue, hqName } game.ended       { id, title }
 * founder.did      { what, customers? }               founder.levelUp  { stat, level }
 * founder.burnout  { weeks }                          founder.paid     { amount, why }
 * relationship.strained { who }                       angel.invested   { name, amount }
 * angel.resolved   { name, amount, returns }          life.bought      { id, kind, name, price }
 * life.donated     { amount, cause }                  life.getaway     { id, name, weeks }
 * product.built    { product }                        product.shipped  { feature, featureId, level }
 * product.launched { product, venue, score, first }   product.line     { product }
 * product.insight  { featureId, feature, desire }     market.backlash  {}
 * deal.won         { name, mrr, weeks }               team.hired       { id, name, title, role }
 * team.grew        { role, count }                    team.quit        { id, name }
 * team.poached     { id, name, rival? }               team.layoffs     { count }
 * insolvency.started {}                               insolvency.rescued { option? }
 * investor.met     { investor, id }                   pitch.won        { investor, investorId, amount, grade }
 * pitch.lost       { investor, investorId }           round.closed     { investor, investorId, round, amount, amountText, postMoney, postText }
 * company.public   { price, priceText, raised }       company.sold     { buyer, price, priceText, payout }
 * board.voteWon    { grade }                          duel.won / duel.lost { kind, grade, opponent }
 * rival.appeared   { id, rival, rivalFounder }        rival.allied     { id, rival }
 * conflict.started { id, conflictType, conflictName, rival, attackerName, defenderName }
 * conflict.ended   { id, conflictType, conflictName, rival, playerWon, attackerName, defenderName, winnerName }
 * scrutiny.level   { level, levelName, from }         scrutiny.fine    { amount }
 * scrutiny.responded { option }                       scrutiny.cleared {} · scrutiny.story {}
 * lab.started      { weeks }                          lab.built        {}
 * lab.incident     { incidents }                      lab.milestone    { who, rival?, capability, distance }
 * economy.phase    { phase, from, phaseName }         economy.warning  { phase, next }
 * event.started    { event }                          event.chosen     { event, choice }
 * story.act        { act, title }                     story.chose      { choice, option }
 * mission.started / mission.done / mission.failed { id, title }  nova.built {}
 * travel.arrived   { venue, first }                   venue.did        { venue, activity }
 * peer.milestone   { peer, peerFounder, peerCompany, stage, stageName }
 *
 * @typedef {string} HappeningType
 */

export {};
