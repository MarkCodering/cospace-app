// The shapes of the simulation, as JSDoc typedefs. Nothing here runs: the file
// exists so that editors, builders and reviewers have one place that says what
// the state, the actions and the module contract look like. It is kept exactly
// in step with the code: test/types.test.js compares every state slice, the
// action list and the outbox kinds with what is written here.
//
// This file is frozen for the system builders. A system that adds a field to
// a slice it owns, or an action, documents it in its own file and the same
// test reads it there:
//   /** @typedef {{ streak: number, lastWin?: number }} MarketStateExtra */
//   /** `market/boost { channel }`: what it does → `{ result fields }`. */   (above the entry in `actions`)
//
// The state is ONE plain object: numbers, strings, booleans, null, arrays and
// plain objects only. No undefined, NaN, Infinity or -0, no Map, Set, Date,
// class instance or function, so `JSON.stringify(state)` is the save file.
//
// A name in [brackets] after a typedef is the constant in constants.js that
// holds the same list at run time; [system] after a slice is the system that
// owns it (only that system writes there; the others call its functions).

export {};

// ------------------------------------------------------------------- ids ---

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
/** @typedef {'pitch' | 'negotiate' | 'recruit' | 'court' | 'board' | 'demo'} DuelKind  [DUEL_KINDS] plus the keys of any system's `duelKinds` export */
/** @typedef {'quick' | 'standard' | 'boss'} DuelLength  [DUEL_LENGTHS]: 3, 4 and 6 rounds */
/** @typedef {'fail' | 'pass' | 'strong' | 'legendary'} Grade  [GRADES] */
/** @typedef {'growth' | 'revenue' | 'pmf' | 'hype' | 'team' | 'vision'} Taste  what an opponent or investor cares about (duel.js TASTES) */
/** @typedef {'speed' | 'balanced' | 'quality'} Tradeoff  [TRADEOFFS] */
/** @typedef {'mvp' | 'feature' | 'polish' | 'bugfix' | 'product2'} BuildKind  [BUILD_KINDS] */
/** @typedef {'social' | 'hackathon' | 'keynote'} LaunchVenue  [LAUNCH_VENUES] */
/** @typedef {'press' | 'social' | 'nova' | 'system'} NewsSource  [NEWS_SOURCES]; display names come from data/brands.js `sourceName` */
/** @typedef {'good' | 'bad' | 'warn' | 'info' | 'neutral'} Tone  [TONES] */
/** @typedef {'event' | 'story' | 'stage' | 'board' | 'offer' | 'ending' | 'burnout' | 'insolvency' | 'result' | 'quarter'} ModalType  [MODAL_TYPES] */
/** @typedef {'toast' | 'news' | 'modal' | 'modalClosed' | 'duel' | 'sound' | 'celebrate' | 'world' | 'mission' | 'save'} OutboxKind  [OUTBOX_KINDS] */
/**
 * @typedef {'click' | 'open' | 'close' | 'toast' | 'good' | 'bad' | 'cash-in' | 'cash-out' | 'week' | 'news' | 'hire' | 'launch' | 'stage-up'
 *   | 'duel-hit' | 'duel-miss' | 'duel-win' | 'duel-lose' | 'alarm' | 'level-up' | 'ending'} SoundId  [SOUNDS]
 */
/** @typedef {'audits' | 'transparency' | 'stagedRelease'} LabPolicy  [LAB_POLICIES] */
/** @typedef {'finish' | 'pause' | 'open' | 'walkaway'} LabFinalChoice  [LAB_FINAL_CHOICES] */
/** @typedef {'ray' | 'bridge' | 'personal' | 'layoffs' | 'sell'} RescueOption  [RESCUE_OPTIONS] */
/** @typedef {'fix' | 'fine' | 'apologise' | 'layLow'} ScrutinyResponse  [SCRUTINY_RESPONSES] */
/** @typedef {'sandbag' | 'realistic' | 'stretch'} Guidance  [GUIDANCE] */
/** @typedef {'competent' | 'passive' | 'reckless' | 'bootstrap'} Policy  [POLICIES] */
/** @typedef {'drive' | 'auto' | 'cab' | 'rail' | 'skip' | 'walk' | 'return'} TravelMode  [TRAVEL_MODES] */
/** @typedef {'office' | 'factory' | 'warehouse' | 'depot' | 'biolab' | 'power' | 'datacenter' | 'popup'} FacilityKind  [FACILITY_KINDS] */
/** @typedef {'rent' | 'buy'} FacilityMode  [FACILITY_MODES] */
/** @typedef {'customers' | 'churn' | 'pmf' | 'valuation' | 'morale' | 'burn' | 'boardConfidence' | 'capability' | 'alignment' | 'hype' | 'stress'} Metric  [METRICS] */
/**
 * @typedef {'garage' | 'preseed' | 'seed' | 'series' | 'unicorn' | 'titan' | 'singularity'} StageId
 *   [STAGES]: `{ stage: 1..7, id, name, hq (venue id), capacity (null at stage 7), gate, unlocks: string[] }`
 */
/**
 * @typedef {'clean' | 'noticed' | 'review' | 'investigated' | 'subpoenaed' | 'crackdown'} ScrutinyLevelId
 *   [SCRUTINY_LEVELS]: `{ level: 0..5, id, name, min }`
 */
/** @typedef {'remote' | 'hours' | 'equity' | 'mission' | 'vesting'} CultureKey  [CULTURE]: each key lists its three options */
/** @typedef {'preseed' | 'seed' | 'A' | 'B' | 'C' | 'growth'} RaiseRound  the rounds an investor can lead */
/** @typedef {'dropout' | 'hustler' | 'designer' | 'bigtech' | 'athlete'} Background  (data/lifestyle.js BACKGROUNDS) */
/**
 * @typedef {'economy' | 'founder' | 'product' | 'market' | 'team' | 'finance' | 'ops' | 'corp' | 'funding' | 'rivals' | 'scrutiny' | 'lab'
 *   | 'events' | 'story' | 'news' | 'venues'} SystemId  [SYSTEM_IDS], in tick order
 */
/**
 * @typedef {'home' | 'hq' | 'cafe' | 'cowork' | 'vc' | 'angel' | 'accelerator' | 'bank' | 'exchange' | 'law' | 'corporate' | 'university' | 'lab'
 *   | 'factory' | 'datacenter' | 'port' | 'media' | 'arena' | 'court' | 'cityhall' | 'rival' | 'megacorp' | 'landmark' | 'shop' | 'leisure' | 'site'
 *   | 'convention'} VenueType  [VENUE_TYPES]
 */
/** @typedef {'desk' | 'board' | 'bed' | 'gym' | 'kitchen' | 'ray' | 'sam' | 'nova'} HomeSpot  [HOME_SPOTS]; `car` and `door` are client-only spots */
/** @typedef {'work' | 'meet' | 'deal' | 'recruit' | 'rest' | 'life' | 'company' | 'civic' | 'story'} ActivityGroup  [ACTIVITY_GROUPS] */
/**
 * @typedef {'boardroom' | 'missions' | 'product' | 'money' | 'citymap' | 'inbox' | 'settings' | 'team' | 'nova' | 'life' | 'growth' | 'rivals'
 *   | 'news' | 'richlist' | 'ops' | 'corp' | 'lab'} AppId  [APPS]: the phone apps; each has one rule in some system's `apps` export
 */
/**
 * Venue ids (data/venues.js VENUES, 55 of them; frozen). HQ by stage: home, hacker-house,
 * standup-works, somarket-office, spire-building, crestview-campus, singularity-site.
 * @typedef {'home' | 'beacon-tower' | 'dots-diner' | 'ramen-bar' | 'gym' | 'car-dealer' | 'hacker-house' | 'founders-green' | 'mission-cafe'
 *   | 'angel-loft' | 'mission-cowork' | 'accelerator' | 'standup-works' | 'somarket-office' | 'demo-dome' | 'newsroom' | 'convention-center'
 *   | 'somarket-cafe' | 'unicorn-tower' | 'chase-hq' | 'kovac-hq' | 'the-spire' | 'exchange' | 'bank' | 'law-firm' | 'corp-conglomerate'
 *   | 'corp-insurance' | 'spire-building' | 'rooftop-bar' | 'hale-capital' | 'podcast-capital' | 'seed-fund' | 'growth-fund' | 'sovereign-fund'
 *   | 'city-hall' | 'court' | 'university' | 'the-switchbacks' | 'okafor-lab' | 'research-institute' | 'faculty-club' | 'gallery' | 'realtor'
 *   | 'omnicorp' | 'crestview-campus' | 'rex-hq' | 'golden-span-view' | 'partner-plaza' | 'sea-lion-pier' | 'ferry-hall' | 'singularity-site'
 *   | 'factory' | 'biolab' | 'datacenter' | 'port'} VenueId
 */
/**
 * Mission ids of the starter set (data/missions.js; the story builder adds more).
 * @typedef {'mvp' | 'first-users' | 'sam' | 'launch' | 'ramen' | 'move-out' | 'first-hire' | 'first-cheque' | 'seed' | 'demo-day' | 'first-rival'
 *   | 'pmf' | 'poach-season' | 'seven-weeks' | 'unicorn' | 'boardroom-coup' | 'the-bell' | 'titan' | 'build-lab' | 'compute-wars' | 'final-choice'} MissionId
 */
/** @typedef {'layoffs' | 'unsafeRelease'} MoralChoiceId  (data/missions.js MORAL_CHOICES) answered with 'cut' | 'keep' and 'ship' | 'wait' */

// ---------------------------------------------------------- small pieces ---

/** @typedef {{ s: number, n: number }} RngCursor  `s`: 32-bit state, `n`: numbers drawn so far (rng.js) */
/** @typedef {Record<Stat, number>} StatBlock */
/** @typedef {Record<Role, number>} RoleBlock */

/**
 * A named person: a key hire, an executive, a candidate (systems/team.js `makePerson`).
 * @typedef {object} Person
 * @property {string} id
 * @property {string} name
 * @property {Role} role
 * @property {string} title
 * @property {boolean} exec an executive runs a department and can stand in for the founder in duels (`team.execFor`)
 * @property {boolean} [fixed] a story character (Sam): cannot be poached or fired
 * @property {RoleBlock} skills 1..10 per role; `skills[role]` is the one that counts
 * @property {number} salary dollars a year
 * @property {number} equity fraction of the company asked for or held
 * @property {string[]} traits ids of data/people.js TRAITS
 * @property {number} loyalty 0..100
 * @property {number} morale 0..100
 * @property {number} portrait which portrait to draw (1-based)
 * @property {string} from where they came from (a district id, a rival id, 'story', 'jobBoard', …)
 * @property {number} week the week they joined or appeared
 */

// ------------------------------------------------------------- the state ---

/**
 * @typedef {object} GameState
 * @property {number} v save version [SAVE_VERSION]
 * @property {number} seed
 * @property {number} citySeed the economy and everything a whole city shares come from this, never from `rng`
 * @property {RngCursor} rng
 * @property {number} week weeks since the career started (0..TOTAL_WEEKS)
 * @property {Mode} mode `company !== null` whenever mode is 'play'
 * @property {number} ngPlus how many careers were finished before this one (New Game+)
 * @property {number} difficulty 1 + 0.25 per New Game+
 * @property {boolean} sandbox
 * @property {number} headStart the stage the next company starts at (1, or more for a founder who has done this before)
 * @property {FounderState} founder
 * @property {CompanyState | null} company
 * @property {EconomyState} economy
 * @property {RivalState[]} rivals
 * @property {ConflictState[]} conflicts
 * @property {Record<InvestorId, InvestorRelation>} investors
 * @property {Offer[]} offers
 * @property {EventsState} events
 * @property {StoryState} story
 * @property {RichRow[]} richList recomputed every tick, after `create/company` and after `city/peers`
 * @property {NewsItem[]} news newest first, capped [CAPS.news]
 * @property {LocationState} location
 * @property {DuelState | null} duel
 * @property {EndingState | null} ending
 * @property {number} seq counter behind `kit.uid`
 * @property {Peer[]} peers other players in the city (transient: saved empty)
 * @property {Happening[]} happenings queued for delivery (transient: saved empty)
 * @property {OutboxItem[]} outbox messages for the interface (transient: saved empty)
 * @property {LogEntry[]} log the last actions and faults, capped [CAPS.log]
 */

/**
 * @typedef {object} FounderState  [founder]
 * @property {string} name
 * @property {string} color '#rrggbb'
 * @property {Background} background
 * @property {StatBlock} stats 1..10
 * @property {StatBlock} xp
 * @property {number} energy 0..maxEnergy
 * @property {number} stress 0..100
 * @property {number} burnoutWeeks weeks the founder is still out of action
 * @property {number} awayWeeks weeks still away on a getaway
 * @property {number} rests rests taken this week
 * @property {number} salary dollars a year, paid by the company
 * @property {number} cash personal money, never the company's
 * @property {Asset[]} assets things owned that can be sold again: the home, the car, collection pieces
 * @property {string} home id of data/lifestyle.js HOMES
 * @property {string} car id of data/lifestyle.js CARS
 * @property {{ sam: number, ray: number, friends: number }} relationships 0..100
 * @property {{ sam: number, ray: number, friends: number }} neglect weeks since time was spent with each
 * @property {AngelBet[]} angel capped [CAPS.angels]
 * @property {number} philanthropy dollars given away
 * @property {number} companies companies founded before this one
 * @property {Record<string, true | number | string>} flags story and event flags (`founder.setFlag`)
 */
/** @typedef {{ id: string, kind: 'home' | 'car' | 'collection', name: string, value: number }} Asset  `value`: what it would sell for */
/** @typedef {{ id: string, name: string, amount: number, week: number, peer?: string, pct?: number, returns?: number }} AngelBet  `returns`: multiple once resolved */

/**
 * @typedef {object} CompanyState
 * @property {string} name
 * @property {Industry} industry
 * @property {string} tagline
 * @property {string} color '#rrggbb'
 * @property {{ glyph: string, shape: string }} logo shape is one of CREATE.logoShapes
 * @property {number} foundedWeek
 * @property {number} stage 1..7 [finance]
 * @property {RoundId} round the last round closed [funding]
 * @property {VenueId} hq 'home' at stage 1 [finance]
 * @property {VenueId[]} hqs every HQ so far
 * @property {number} cash [finance] change it only with finance.earn / finance.spend
 * @property {CompanyStats} stats shared counters (kit.bump, kit.peak, kit.note)
 * @property {ProductState} product [product]
 * @property {ProductLine[]} products extra product lines [product]
 * @property {MarketState} market [market]
 * @property {TeamState} team [team]
 * @property {FinanceState} fin [finance]
 * @property {OpsState} ops [ops]
 * @property {CorpState} corp [corp]
 * @property {{ name: RoundId, postMoney: number, week: number } | null} lastRound [funding]
 * @property {number} raisedTotal [funding]
 * @property {{ founder: number, cofounder: number, employees: number, investors: { id: string, name: string, pct: number }[] }} cap fractions summing to 1 [funding]
 * @property {BoardState} board [funding]
 * @property {PublicState | null} public set at the IPO [funding]
 * @property {QuarterState} quarter [funding]
 * @property {ScrutinyState} scrutiny [scrutiny]
 * @property {Record<RepTrack, number>} rep 0..100 [scrutiny]
 * @property {LabState | null} lab null until building starts [lab]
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
 * @property {number[]} stageWeeks the week each stage was reached (index = stage − 1)
 * @property {Record<string, number>} gateReached stage → the week its gate was first passed (a gate stays passed)
 * @property {number[]} netWorthAt the founder's net worth every 24 weeks: sample i at week 24 × (i + 1), at most 20
 * @property {Partial<Record<Metric, ExplainNote[]>>} lastTick why the headline numbers moved this week (kit.note)
 */
/** @typedef {{ label: string, delta: number, hint?: string }} ExplainNote */

/**
 * @typedef {object} ProductState  [product]
 * @property {string} name
 * @property {string} pitch
 * @property {{ problem: string, segment: string, solution: string }} idea
 * @property {boolean} built the MVP exists
 * @property {boolean} launched
 * @property {number | null} launchWeek null before the launch
 * @property {number} quality 0..100
 * @property {number} bugs 0..100
 * @property {Record<string, number>} features feature id → level 0..3
 * @property {BuildItem[]} queue
 * @property {Tradeoff} tradeoff
 * @property {Record<string, boolean>} insights feature id → the segment's desire for it is known
 * @property {number} pmf 0..100, recomputed every tick (`product.pmf`, `product.pmfParts`)
 * @property {boolean} desireBuilt a feature the segment really wants is built
 */
/** @typedef {{ id: string, kind: BuildKind, name?: string, need: number, done: number, featureId?: string, level?: number }} BuildItem  `name`, `featureId`, `level`: features only (selectors.productView names every item);  points needed and done */
/** @typedef {{ name: string, pitch: string, quality: number, launched: boolean }} ProductLine  an extra product line (`product.addLine`); each one widens the market (`market.tam`) */

/**
 * @typedef {object} MarketState  [market]
 * @property {string} segment id of one of the industry's segments
 * @property {number} customers paying customers
 * @property {number} freeUsers
 * @property {number} price dollars a month
 * @property {PricingModel} pricing
 * @property {number} mrr dollars a month, as of the last tick (`market.mrr` is the live number)
 * @property {Record<Channel, { level: number, spendPerWeek: number, scale: number, district: DistrictId | null }>} channels level 0..3
 * @property {number} hype 0..100
 * @property {number} awareness 0..100
 * @property {Deal[]} deals signed enterprise contracts (`market.addDeal`)
 * @property {number} pilots signed pilots (one of the three ways through the first gate)
 * @property {number} sells sales by hand this week
 * @property {number} dealWeek the week of the last enterprise deal
 * @property {{ week: number, mrr: number, customers: number }[]} history one row a week, capped [CAPS.history]
 */

/** @typedef {{ id: string, name: string, mrr: number, weeksLeft: number }} Deal  `mrr` dollars a month for `weeksLeft` more weeks */

/**
 * @typedef {object} TeamState  [team]
 * @property {Person[]} key named people on the payroll
 * @property {RoleBlock} headcount anonymous staff per department
 * @property {RoleBlock} avgSkill their average skill
 * @property {number} morale 0..100 (change it with `team.changeMorale`)
 * @property {Record<CultureKey, string>} culture one option of CULTURE per key
 * @property {Person[]} candidates the shortlist, capped [CAPS.candidates]
 * @property {RoleBlock} openRoles hires an executive is making over time
 * @property {number} jobBoardWeek
 */

/**
 * @typedef {object} FinanceState  [finance]
 * @property {{ since: number, weeksLeft: number } | null} insolvency the countdown while cash is below zero (never at stage 1)
 * @property {boolean} rayLoan Uncle Ray has lent his one emergency loan
 * @property {number} bridges bridge rounds taken
 * @property {number} valuation the last mark
 * @property {number} gateTold the stage whose gate was last announced
 * @property {number} rentFreeUntil the week HQ rent starts after a move (instead of a deposit)
 * @property {Ledger} week this week's money by category
 * @property {Ledger & { net: number }} ledger last week's money by category, closed by the tick (`net`: in minus out)
 * @property {{ week: number, cash: number, valuation: number, revenue: number, costs: number, net: number }[]} history one row a week, capped [CAPS.history]
 */
/**
 * @typedef {Record<'revenue' | 'funding' | 'income' | 'cogs' | 'payroll' | 'rent' | 'marketing' | 'compute' | 'salary' | 'activity' | 'legal'
 *   | 'fines' | 'capex' | 'other', number>} Ledger  the three income and eleven cost categories (finance.js INCOME, COSTS)
 */

/** @typedef {{ capacity: number, facilities: Facility[] }} OpsState  [ops] `capacity`: customers the operations can serve; facilities capped [CAPS.facilities] */
/** @typedef {{ id: string, kind: FacilityKind, venue: VenueId, mode: FacilityMode, openedWeek: number, value: number }} Facility  `value`: what it cost when bought (0 when rented) */
/**
 * @typedef {object} CorpState  [corp]
 * @property {{ id: string, name: string, customers: number, price: number, untilWeek: number }[]} targets companies for sale right now
 * @property {{ name: string, price: number, customers: number, week: number }[]} acquisitions
 * @property {Record<string, number>} lobbied issue id → times lobbied
 * @property {string[]} regions regions entered
 * @property {{ feature: string, week: number }[]} patents
 */

/**
 * @typedef {object} BoardState  [funding]
 * @property {{ who: string, name: string }[]} seats `who`: 'founder' | 'cofounder' | an investor id | 'independent'
 * @property {number} confidence 0..100 (change it with `funding.changeConfidence`)
 * @property {{ week: number, deadlineWeek: number, reason: string } | null} coup the vote being called (`funding.startCoup`): `week` it started
 * @property {number} demoWeek the week of the last demo day
 * @property {number} metWeek the week of the last board meeting
 */
/** @typedef {{ sharePrice: number, shares: number, ipoWeek: number, ipoPrice: number }} PublicState  [funding] */
/**
 * @typedef {object} QuarterState  [funding] (from stage 2; a quarter is WEEKS_PER_QUARTER weeks)
 * @property {number} index floor(week / 12)
 * @property {QuarterGoal | null} goal the goal the board holds the company to
 * @property {QuarterGoal[]} goals the three on offer this quarter
 * @property {Guidance} guidance
 * @property {Record<'mrr' | 'customers' | 'cash' | 'morale' | 'valuation' | 'burn' | 'pmf', number> | null} start the marks at the start
 * @property {{ index: number, week: number, goal: string, guidance: Guidance, met: boolean, growth: number, mrr: number, customers: number,
 *   cash: number, morale: number, valuation: number, confidence: number }[]} history graded quarters, capped [CAPS.quarters]
 */
/** @typedef {{ id: string, label: string, metric: string, from: number, to: number }} QuarterGoal  met when the mark moved from `from` to `to` (scaled by the guidance) */

/**
 * @typedef {object} ScrutinyState  [scrutiny] (nothing is added before stage 2)
 * @property {number} value 0..100
 * @property {number} level 0..5, index into SCRUTINY_LEVELS
 * @property {{ id: string, label: string, amount: number, week: number }[]} causes what raised it, capped [CAPS.causes]
 * @property {number} layLowWeeks
 * @property {number} apologyWeek
 */

/**
 * @typedef {object} LabState  [lab]
 * @property {boolean} built
 * @property {number} buildWeeksLeft
 * @property {number} capability 0..100; waits at LAB.finalChoiceAt (90) for the final choice
 * @property {number} alignment 0..100
 * @property {number} compute units
 * @property {number} researchers
 * @property {number} data
 * @property {number} budgetPerWeek dollars
 * @property {number} safetyShare 0..1 of the budget spent on alignment
 * @property {Record<LabPolicy, boolean>} policies
 * @property {number} incidents
 * @property {number} paused weeks of pause left
 * @property {number} bought compute bought this quarter
 * @property {number} pauses pauses taken so far (limited: lab.TUNING.pause.max)
 * @property {LabFinalChoice | null} finalChoice
 */

/**
 * @typedef {object} EconomyState  [economy] a pure function of `citySeed` and the week
 * @property {EconomyPhase} phase
 * @property {EconomyPhase} next
 * @property {number} weeksLeft
 * @property {number} cycle
 * @property {number} index a slow market index, about 1
 * @property {{ valuation: number, funding: number, spend: number, salary: number, rent: number }} mult
 * @property {Record<DistrictId, number>} rent rent multiplier per district
 */

/**
 * @typedef {object} RivalState  [rivals], except `lab` [lab]
 * @property {RivalId} id
 * @property {string} name the company
 * @property {string} founder
 * @property {string} archetype
 * @property {string} color
 * @property {number} stage
 * @property {number} valuation
 * @property {number} mrr
 * @property {number} share 0..1 of the player's market they hold
 * @property {number} cash
 * @property {{ capability: number, alignment: number, slowed: number } | null} lab their AI lab (read with `lab.rivalLabs`, change with `lab.advanceRival`, `lab.slowRival`, `lab.changeRivalAlignment`)
 * @property {number} relation −100..100 with the player
 * @property {{ week: number, what: string, type?: string }[]} memory what the player did to them, capped [CAPS.memory]
 * @property {boolean} active has appeared in the story
 * @property {boolean} allied
 * @property {number | null} appearedWeek
 * @property {number} nextMoveWeek
 * @property {number} lastAttackWeek
 */

/**
 * @typedef {object} ConflictState  [rivals]
 * @property {string} id
 * @property {ConflictType} type
 * @property {'player' | RivalId} attacker
 * @property {'player' | RivalId} defender
 * @property {number} startedWeek
 * @property {number} weeksLeft
 * @property {number} intensity
 * @property {string | null} counter the counter the player chose
 * @property {string[]} tried counters already tried
 * @property {object} data facts the conflict's rules need
 */

/** @typedef {{ relation: number, met: boolean, known: Taste[], passedUntil: number, lockedOutBy: RivalId | null, lockedUntil?: number }} InvestorRelation  [funding] `known`: tastes the founder has learned; `lockedUntil`: the week a lockout ends by itself */

/**
 * @typedef {object} Offer  [funding] a term sheet or an acquisition offer, capped [CAPS.offers]
 * @property {string} id
 * @property {'termSheet' | 'acquisition'} kind
 * @property {number} expiresWeek
 * @property {InvestorId} [investor] term sheet
 * @property {string} [investorName]
 * @property {Grade} [grade] how the pitch went
 * @property {RaiseRound} [round]
 * @property {number} [amount]
 * @property {number} [preMoney]
 * @property {number} [postMoney]
 * @property {number} [dilution] fraction sold
 * @property {boolean} [boardSeat]
 * @property {'founderFriendly' | 'standard'} [control] founder-friendly terms come with no board seat
 * @property {boolean} [negotiated] the terms were pushed once already
 * @property {string} [buyer] acquisition: a rival id or 'acquirer'
 * @property {string} [buyerName]
 * @property {number} [price]
 */

/** @typedef {{ id: string, kind: 'event', eventId: string, venueId: VenueId, label: string, expiresWeek: number }} LocatedMarker */

/**
 * @typedef {object} EventsState  [events]; `pending` is written through kit.raise / kit.dismiss and the engine
 * @property {ModalSpec[]} pending decisions waiting for an answer, capped [CAPS.pending]
 * @property {LocatedMarker[]} located events waiting at a venue (`events.addLocated`), capped [CAPS.located]
 * @property {Record<string, number>} seen event id → times seen
 * @property {Record<string, number>} cooldowns event id → the week it may come again
 * @property {number} nextWeek the week the deck deals next
 * @property {number} lastBlocking the week the last blocking event card was let through
 */

/**
 * @typedef {object} StoryState  [story]
 * @property {number} act 1..5 [ACTS]
 * @property {Record<string, MissionProgress>} missions mission id → progress; every mission of data/missions.js has an entry
 * @property {Record<string, string>} choices moral choice id → the option taken
 * @property {{ built: boolean, level: number, warmth: number, candor: number }} nova warmth and candor run −100..100
 * @property {{ week: number, text: string, type: string }[]} timeline the career in one line per milestone, capped [CAPS.timeline]
 * @property {number} tutorialStep
 * @property {boolean} epilogue the career is over and the founder roams the city
 * @property {Record<string, number>} moral moral choice id → the week it was last put to the founder
 */
/** @typedef {{ state: 'locked' | 'active' | 'done' | 'failed', objectives: Record<string, boolean | number>, startedWeek: number | null, deadlineWeek: number | null, doneWeek?: number }} MissionProgress */

/** @typedef {{ id: string, name: string, company: string, netWorth: number, kind: 'npc' | 'rival' | 'peer' | 'you', rank: number, week?: number, netWorthAt?: number[] }} RichRow  peers have the id `peer:<id>` */
/** @typedef {{ id: string, week: number, source: NewsSource, text: string, tone: Tone, about?: string }} NewsItem */
/**
 * @typedef {object} LocationState  [engine and venues]
 * @property {VenueId} at where the founder is
 * @property {Record<string, boolean>} visited venue id → has been there (the phone only reaches visited places)
 * @property {number} debt fractions of a week owed by trips (`kit.passWeeks`); the engine runs whole weeks
 * @property {Record<string, number>} last activity id → the week it was last done (`venues.mark`, `venues.weeksSince`)
 */
/** @typedef {{ id: string, name: string, biz: PublicSnapshot }} Peer  another player, cleaned by public.js `sanitizePeers` */
/** @typedef {{ type: string, week: number, data: object }} Happening  see kit.happen; listeners read `data` */
/** @typedef {{ a: string } | { fault: string, msg: string }} LogEntry  an action type, or a fault caught outside strict mode */

/**
 * @typedef {object} EndingState  [story]
 * @property {EndingId} id
 * @property {number} week
 * @property {string} title
 * @property {string} text
 * @property {object} stats the numbers of the career (netWorth, rank, peakValuation, stage, weeksLeft, rivalForecast, candor, …)
 * @property {string | null} winner who crossed the line (a rival's company name) or null
 * @property {Tone} tone
 * @property {boolean} win
 * @property {string | null} reason 'timeUp' | 'sold' | … when the ending needs saying how it came about
 */

// ------------------------------------------------------- what callers pass ---

/**
 * @typedef {object} GameOptions  for createGame
 * @property {number | string} [seed]
 * @property {number | string} [citySeed] defaults to the seed; players in one city share it
 * @property {{ name?: string, color?: string }} [founder]
 * @property {boolean} [sandbox]
 * @property {number} [ngPlus]
 * @property {object} [carry] what a restart keeps (state.js `restart`); not for callers
 */

/**
 * @typedef {object} CreateCompanyPayload  the fields of `create/company` next to `type`
 * @property {Industry} industry
 * @property {string} name 1..CREATE.nameMax characters after cleaning
 * @property {string} [tagline] up to CREATE.taglineMax characters
 * @property {string} [color] '#rrggbb'
 * @property {{ glyph: string, shape: string }} [logo] glyph up to 4 characters, shape one of CREATE.logoShapes
 * @property {Background} [background]
 * @property {StatBlock} [stats] CREATE.statPoints points, each CREATE.statMin..CREATE.statMax
 * @property {string} [founderName]
 * @property {{ problem: string, segment: string, solution: string }} [idea] one of `selectors.ideaCards`
 * @property {string} [productName]
 * @property {boolean} [sandbox]
 */

/**
 * What the client knows and the simulation does not. Passed as the third argument of `act`; only
 * `venue/do` and `venue/call` (so: an activity's where/describe/run) and `selectors.activitiesAt`
 * see it. `dev: false` refuses debug actions. The venues system adds `call: true` for `venue/call`.
 * @typedef {{ night?: boolean, guests?: number, dev?: boolean, call?: boolean }} Env
 */
/** @typedef {{ week: number, monthEnd: boolean, quarterStart: boolean, quarterEnd: boolean, yearEnd: boolean }} TickInfo  the second argument of a system's `tick` */

/**
 * `{ ok: true, …extra }` or `{ ok: false, error }` with a sentence a player can read. A refused or
 * faulty action leaves the state exactly as it was. Outside strict mode a fault also carries `fault`.
 * @typedef {{ ok: true, [extra: string]: any } | { ok: false, error: string, fault?: string }} ActionResult
 */

/**
 * Every action, as the flat object given to `act(state, action, env)`. `actionTypes()` lists the
 * types at run time; a system adds one by exporting it in `actions` (types look like `system/verb`).
 *
 * @typedef {(
 *   | ({ type: 'create/company' } & CreateCompanyPayload)                          // only in mode 'create'
 *   | { type: 'event/choose', id: string, choice: string }                          // answer a pending modal (also after the end)
 *   | { type: 'duel/move', move: string, text?: string }                            // → { ended, delta, text, grade?, result? }
 *   | { type: 'duel/abandon' }                                                      // → { grade: 'fail' }
 *   | { type: 'duel/delegate' }                                                     // let the executive named in the duel finish it
 *   | { type: 'travel/arrive', venue: VenueId, by?: TravelMode }                    // → { at, from, by, first, weeks, fare }
 *   | { type: 'city/peers', peers: { id: string, name: string, biz: object }[] }    // always allowed → { kept, dropped }
 *   | { type: 'game/newGamePlus' } | { type: 'game/foundAgain' } | { type: 'game/epilogue' }   // only in mode 'ended'
 *   | { type: 'venue/do', venue: VenueId, activity: string, payload?: { option?: string } }    // → { activity, venue, …the activity's own }
 *   | { type: 'venue/call', venue: VenueId, activity: string, payload?: { option?: string } }  // by phone (stage 3+, visited venues)
 *   | { type: 'life/buy', id: string }
 *   | { type: 'life/donate', amount: number, cause?: string }
 *   | { type: 'life/angel', peer: string, amount?: number } | { type: 'life/angel', amount: number, name?: string }
 *   | { type: 'life/getaway', id: string }
 *   | { type: 'product/startBuild', kind: BuildKind, feature?: string }             // → { id, need }
 *   | { type: 'product/cancelBuild', id: string }
 *   | { type: 'product/setTradeoff', tradeoff: Tradeoff }
 *   | { type: 'product/launch', venue: LaunchVenue }
 *   | { type: 'market/setPrice', price: number }
 *   | { type: 'market/setPricing', pricing: PricingModel }
 *   | { type: 'market/setChannel', channel: Channel, level: number, district?: DistrictId }    // → { channel, level, district, spendPerWeek }
 *   | { type: 'team/hire', id: string } | { type: 'team/fire', id: string } | { type: 'team/retain', id: string }
 *   | { type: 'team/hireBatch', role: Role, count: number, plan?: boolean }
 *   | { type: 'team/layoff', fraction: number } | { type: 'team/layoff', role: Role, count: number }   // → { count }
 *   | ({ type: 'team/setCulture' } & Partial<Record<CultureKey, string>>)
 *   | { type: 'team/jobBoard', role?: Role, exec?: boolean }
 *   | { type: 'finance/setSalary', salary: number }
 *   | { type: 'finance/rescue', option: RescueOption, amount?: number }
 *   | { type: 'ops/open', kind: FacilityKind, venue: VenueId, mode?: FacilityMode } // → { facility, rentPerWeek, price }
 *   | { type: 'ops/close', id: string }                                             // → { back }
 *   | { type: 'corp/acquire', target: string } | { type: 'corp/lobby', issue: string } | { type: 'corp/expand', region: string }
 *   | { type: 'legal/filePatent', feature: string }
 *   | { type: 'funding/acceptOffer', id: string } | { type: 'funding/declineOffer', id: string } | { type: 'funding/negotiate', id: string }
 *   | { type: 'funding/secondary', pct: number }                                    // → { proceeds }
 *   | { type: 'board/setGoal', goal?: string, guidance?: Guidance }
 *   | { type: 'exit/sellCompany', id?: string }
 *   | { type: 'rival/startMove', rival: RivalId, move: ConflictType }               // → { conflict, cost }
 *   | { type: 'rival/counter', conflict?: string, counter: string }                 // → { won, counter }
 *   | { type: 'rival/ally', rival: RivalId }
 *   | { type: 'scrutiny/respond', option: ScrutinyResponse, cause?: string }
 *   | { type: 'lab/setBudget', budgetPerWeek?: number, safetyShare?: number }
 *   | { type: 'lab/buyCompute', units: number }
 *   | { type: 'lab/setPolicy', policy: LabPolicy, on: boolean }
 *   | { type: 'lab/finalChoice', choice: LabFinalChoice }
 *   | { type: 'debug/start', stage?: number, industry?: Industry }                  // debug/*: refused when config.debug is false or env.dev === false
 *   | { type: 'debug/stage', stage: number }
 *   | { type: 'debug/cash', amount: number, personal?: boolean }
 *   | { type: 'debug/set', path: string, value: any }
 *   | { type: 'debug/event', id: string }
 *   | { type: 'debug/duel', kind: DuelKind, handler?: string, length?: DuelLength, toughness?: number }
 *   | { type: 'debug/ending', id: EndingId }
 *   | { type: 'debug/energy' }
 * )} Action
 *
 * There is no `story/choose`, `hq/move`, `p2p/*`, `founder/do`, `funding/ipo`, `funding/boardVote`
 * or `lab/build`: those things are an answer to a modal (`event/choose`) or a venue activity.
 */

/**
 * What the simulation tells the interface (`drainOutbox(state)`).
 *
 * @typedef {(
 *   | { kind: 'toast', text: string, tone: Tone }
 *   | { kind: 'news', item: NewsItem }
 *   | { kind: 'modal', modal: ModalSpec }                    // `modal.pending` says whether it waits for `event/choose`
 *   | { kind: 'modalClosed', id: string, reason: 'answered' | 'expired' | 'crowded' | 'withdrawn', choice?: string | null }  // crowded: the pending list was full (CAPS.pending), the oldest was answered with its fallback
 *   | { kind: 'duel', phase: 'start' }                       // read `state.duel`
 *   | { kind: 'duel', phase: 'update', move: string, delta: number, text: string, hit: boolean }
 *   | { kind: 'duel', phase: 'end', result: DuelResult & { kind: string, handler: string, title: string, opponent: string, opponentId: string, portrait: number, text: string, cancelled?: boolean } }
 *   | { kind: 'sound', id: SoundId }
 *   | { kind: 'celebrate', what: string, [data: string]: any }   // today: 'stage' {stage}, 'launch' {venue}, 'round' {round}, 'ipo', 'choice' {choice}
 *   | { kind: 'world', change: string, [data: string]: any }     // today: 'company' (a restart), 'hq' {venue}, 'gate' {venue}, 'lab' {venue}, 'facility' {venue, kind, closed?}, 'channels' {channel, level, district}, 'markers'
 *   | { kind: 'mission', id: string, state: 'active' | 'done' | 'failed' }
 *   | { kind: 'save' }                                        // a good moment to save
 * )} OutboxItem
 */

// ---------------------------------------------------------------- modals ---

/**
 * A modal. Two kinds arrive on the outbox with this shape:
 * - a DECISION (`kit.raise`): `pending: true`, kept in `state.events.pending` until answered with
 *   `{ type: 'event/choose', id, choice }`; the engine then calls `choiceHandlers[handler](state, modal, choiceId)`.
 *   `blocking: true` holds the clock (one per week is let through; the rest wait as inbox cards);
 *   `blocking: false` is an inbox card that answers itself with `fallback` at `expiresWeek`.
 * - INFORMATION (`kit.show`): `pending: false`, not kept; a choice may carry `action` for the
 *   interface to dispatch, otherwise picking one just closes it.
 *
 * @typedef {object} ModalSpec
 * @property {string} id
 * @property {ModalType} type
 * @property {string} title
 * @property {string} body
 * @property {ModalChoice[]} choices at least one
 * @property {boolean} pending
 * @property {boolean} blocking
 * @property {number} week the week it was raised
 * @property {number} [priority] which blocking modal wins a week (kit.js MODAL_PRIORITY by type)
 * @property {string} [handler] the key of a system's `choiceHandlers` entry (`system/name`)
 * @property {number} [expiresWeek]
 * @property {string} [fallback] the choice taken on expiry (default: the last enabled one)
 * @property {boolean} [sticky] survives the cap on pending modals and never expires
 * @property {string} [art] a picture id for the interface
 * @property {string} [speaker] who is talking ('ray', 'sam', 'nova', an investor id, …)
 * @property {object} [data] plain facts the handler needs
 */
/** @typedef {{ id: string, label: string, hint?: string, tone?: Tone, disabled?: boolean, reason?: string, action?: Action }} ModalChoice  `reason` only when disabled */

// ----------------------------------------------------------------- duels ---

/**
 * The argument of `duel.startDuel(state, spec)`.
 * @typedef {object} DuelSpec
 * @property {DuelKind} kind the move deck and the presentation
 * @property {string} [handler] key of a system's `duelHandlers` entry (default: the kind); called as `(state, duel, result)` when it ends
 * @property {string} title
 * @property {VenueId} [venue]
 * @property {DuelLength} [length] default 'standard'
 * @property {{ id: string, name: string, role?: string, portrait?: number, tastes: Partial<Record<Taste, number>>, known?: Taste[], toughness?: number }} opponent toughness 1..10
 * @property {string} [stakes] what is on the table, in words
 * @property {object} [context] plain facts for the handler
 * @property {{ id: string, label: string, hint?: string, taste?: Taste, stat?: Stat, power?: number }[]} [evidence] extra moves this founder has earned (at most 6)
 * @property {Grade} [floor] the result is never worse than this
 * @property {Grade} [cap] nor better than this (a phone call is capped at 'pass' by the venues system)
 * @property {{ by: string, skill: number }} [delegate] an executive who can finish it (`duel/delegate`)
 * @property {boolean} [call] by phone (set by the venues system for `venue/call`, together with `cap: 'pass'`)
 */
/**
 * A move in the hand.
 * @typedef {{ id: string, label: string, hint: string, stat: Stat, risk: 'safe' | 'bold' | 'shady', taste: Taste, cost: number, odds: number, gain: number,
 *   evidence?: true, input?: true }} DuelMove  `cost`: composure; `odds`: chance it lands; `gain`: expected conviction; `input`: needs `text` (the own-words move)
 */
/**
 * `state.duel` while a conversation is going on (duel.js owns it).
 * @typedef {object} DuelState
 * @property {string} id
 * @property {DuelKind} kind
 * @property {string} handler
 * @property {string} title
 * @property {VenueId} venue
 * @property {DuelLength} length
 * @property {boolean} call by phone
 * @property {{ id: string, name: string, role: string, portrait: number, tastes: Record<Taste, number>, known: Taste[], toughness: number }} opponent show only the `known` tastes
 * @property {string} stakes
 * @property {object} context
 * @property {{ id: string, label: string, hint: string, taste: Taste, stat: Stat, risk: 'safe', power: number }[]} evidence the extra moves of the spec (ids prefixed `evidence:`); each can be played once
 * @property {Grade | null} floor
 * @property {Grade | null} cap
 * @property {{ by: string, skill: number } | null} delegate
 * @property {number} round 1-based
 * @property {number} rounds
 * @property {number} conviction 0..100; the grade follows it
 * @property {number} composure what bold moves cost
 * @property {number} maxComposure
 * @property {'delighted' | 'warming' | 'neutral' | 'cooling'} mood how the last move landed
 * @property {string} line what the opponent just said
 * @property {Taste | null} ask what they are asking about this round
 * @property {DuelMove[]} hand the moves on offer this round
 * @property {string[]} used
 * @property {{ move: string, stat: Stat, delta: number, text: string, hit: boolean } | null} last the last exchange
 * @property {{ round: number, move: string, delta: number, mood: string }[]} history
 * @property {number} shady shady moves played (scrutiny for them is added once, by duel.js)
 * @property {boolean} done
 * @property {Grade | null} grade
 */
/** @typedef {{ grade: Grade, conviction: number, rounds: number, shady: number, abandoned: boolean, delegated: boolean, call: boolean }} DuelResult  what a duel handler receives; it may return `{ text }` for the end card */

// ---------------------------------------------------------------- venues ---

/**
 * @typedef {object} Venue  data/venues.js
 * @property {VenueId} id
 * @property {string} name
 * @property {VenueType} type
 * @property {DistrictId} district
 * @property {[number, number]} at a junction of the street network, world metres [x, z]
 * @property {string} blurb
 * @property {boolean} [home] the founder's house
 * @property {number} [hq] the stage whose headquarters this is
 * @property {RivalId} [rival] the rival whose headquarters this is
 * @property {boolean} [night] opens after dark
 * @property {number} [minStage] offers nothing before this stage
 */

/**
 * One thing to do at a venue, as `selectors.activitiesAt(state, venueId, env)` returns it.
 * @typedef {object} ActivityView
 * @property {string} id the activity id for `venue/do` (`system/name`)
 * @property {VenueId} venue
 * @property {ActivityGroup} group
 * @property {HomeSpot} [spot] at home: where in the house it happens
 * @property {string} label
 * @property {string} hint
 * @property {{ energy: number, cash: number, personal: number }} cost charged by the venues system after `run` succeeds
 * @property {boolean} enabled
 * @property {string} [reason] why not, when disabled
 * @property {Tone} tone
 * @property {string} [badge] a short marker ("new", "3 waiting")
 * @property {{ id: string, label: string, hint?: string, enabled: boolean, reason?: string, cost?: { cash?: number, personal?: number, energy?: number } }[]} [options] pick one with `payload.option`; `reason` says why a disabled one is
 * @property {boolean} [needsOption] `venue/do` is refused without `payload.option` (otherwise the first enabled option is the default)
 * @property {{ energy?: number, stress?: number, text?: string }} [gain] what it gives back: numbers the interface can draw, or a few words (`text`)
 * @property {number} [pushThrough] energy missing: doing it anyway costs this much stress
 * @property {boolean} [call] can also be done by phone (`venue/call`)
 */

/**
 * A venue activity as a system declares it (`export const venueActivities = [...]`).
 * @typedef {object} VenueActivity
 * @property {string} id static, `system/name`, unique across systems
 * @property {ActivityGroup} group static
 * @property {HomeSpot} [spot] static; needed when the activity is offered at home
 * @property {boolean} [call] false: never by phone, even in a phone group (meet, deal, recruit)
 * @property {(state: GameState, venue: Venue, env: Env) => boolean} where is it offered at this venue (pure)
 * @property {(state: GameState, venue: Venue, env: Env) => { label: string, hint?: string, cost?: { energy?: number, cash?: number, personal?: number },
 *   enabled?: boolean, reason?: string, tone?: Tone, badge?: string, options?: object[], needsOption?: boolean, gain?: { energy?: number, stress?: number, text?: string } }} describe pure: no dice, no writes
 * @property {(state: GameState, venue: Venue, payload: { option?: string }, env: Env) => ActionResult | void} run do it; do NOT charge the cost on the label
 */

// ------------------------------------------------- effects and conditions ---

/**
 * An effect is an object with one key (plus arguments), a list of effects, or a function
 * `(state) => void`. `effects.applyEffects(state, effects)` applies them; they never fail and never
 * check affordability. The keys are those of effects.js EFFECTS plus every system's `effects`
 * export (`effects.effectTable()` lists them): cash, cashWeeks, personalCash, rep, scrutiny, stat,
 * xp, energy, stress, morale, hype, awareness, customers, customersPct, quality, bugs, insight,
 * buildPoints, relation, relationship, flag, unflag, choice, warmth, confidence, investor,
 * candidate, angel, join, nova, lab, layoff, ending, mission, event, news, toast, happen, chance,
 * if; from systems: coup, sharePrice (funding), candor (story).
 * @typedef {object | Function} Effect
 */
/** @typedef {number | string | boolean | { gte?: number, gt?: number, lte?: number, lt?: number, eq?: any, ne?: any }} Rule  a bare number means "at least", any other bare value "equals" (effects.js `compare`) */
/**
 * A condition is an object whose keys must all hold, `true`/`false`/`null`, or a function
 * `(state, env) => boolean`. `effects.check(state, condition, env?)`. The keys are those of
 * effects.js CONDITIONS plus every system's `conditions` export (`effects.conditionTable()`):
 * stage, week, cash, personalCash, customers, mrr, pmf, hype, scrutiny, valuation, teamSize,
 * morale, energy, stress, runway, act, round, industry, phase, flag, has, at, night, rival,
 * mission, choice, all, any, not; from systems: candor, warmth (story). `{ path: 'company.market.customers',
 * gte: 100 }` compares any number (or list length) read from the state.
 * @typedef {boolean | null | object | Function} Condition
 */

// ------------------------------------------------------------ the network ---

/**
 * What other players see of a company (`selectors.publicSnapshot(state, where?)`; what arrives is
 * cleaned by public.js `sanitizePublic`, which returns null for anything unusable).
 * @typedef {object} PublicSnapshot
 * @property {number} v [PUBLIC_VERSION]
 * @property {string} company
 * @property {string} founder
 * @property {Industry} industry
 * @property {string} color '#rrggbb'
 * @property {string} glyph
 * @property {string} shape
 * @property {number} stage 1..7
 * @property {number} valuation
 * @property {number} netWorth
 * @property {number} mrr
 * @property {number} week
 * @property {number[]} stageWeeks
 * @property {number[]} netWorthAt one sample per 24 weeks, at most 20
 * @property {string | null} away a venue id, 'road', or null when at home
 * @property {string | null} hq
 * @property {number | null} lab capability when the lab is built
 * @property {EndingId | null} ending
 * @property {string} headline
 * @property {boolean} sandbox
 */

// ------------------------------------------------------- the module shape ---

/**
 * What a system module (systems/*.js) may export. Only `id`, `TUNING` and `migrate` are needed;
 * everything else is collected by the registry when present, and the same key from two modules
 * throws at first use. A system builder adds an action, an activity, a selector, an effect, a
 * modal handler, a duel handler, a happening, a bot step or a phone-app rule by exporting it:
 * no frozen file is edited.
 *
 * @typedef {object} SystemModule
 * @property {SystemId} id
 * @property {object} TUNING every balance number of the system
 * @property {(state: GameState, options: GameOptions) => void} [init] create the system's slices of a new game
 * @property {(state: GameState) => void} migrate fill in what an older save lacks (called by deserialize)
 * @property {(state: GameState, payload: CreateCompanyPayload) => string | void} [checkCreate] a sentence refuses the creation
 * @property {(state: GameState, payload: CreateCompanyPayload) => void} [onCompanyCreated] create the system's slice of the company
 * @property {(state: GameState, kind: 'ngPlus' | 'again') => object | void} [carry] what a restart keeps: every system's fields are merged into one flat object, handed to every `init` as `options.carry` (use distinct field names)
 * @property {(state: GameState, t: TickInfo) => void} [tick] one week, in registry order
 * @property {(state: GameState, batch: Happening[]) => void} [onHappenings] after an action and at the end of a tick
 * @property {(state: GameState, stage: number, options: { headStart?: boolean, debug?: boolean }) => void} [setup] make the slice look like a company at the start of `stage`
 * @property {(state: GameState) => { id: string, tone: Tone, text: string, venue?: VenueId, app?: AppId }[]} [alerts] for `selectors.alerts`
 * @property {Record<string, (state: GameState, action: object, env: Env) => ActionResult | void>} [actions] `system/verb` → handler
 * @property {Record<string, (state: GameState, modal: ModalSpec, choiceId: string) => ActionResult | void>} [choiceHandlers] `system/name` → handler
 * @property {Record<string, (state: GameState, duel: DuelState, result: DuelResult) => { text?: string } | void>} [duelHandlers] `system/name` → handler
 * @property {Record<string, { label: string }>} [duelKinds] extra duel kinds
 * @property {VenueActivity[]} [venueActivities]
 * @property {string[]} [happenings] the happening types this system raises (`domain.verb`)
 * @property {Record<string, (state: GameState, value: any, effect: object) => void>} [effects]
 * @property {Record<string, (state: GameState, value: any, env: Env) => boolean>} [conditions]
 * @property {Record<string, (state: GameState, ...args: any[]) => any>} [selectors] merged into the barrel's `selectors`; must be pure
 * @property {Record<string, number | ((state: GameState) => boolean)>} [unlocks] extra keys for `selectors.unlocked` (a stage, or a rule)
 * @property {Record<string, number | ((state: GameState) => boolean)>} [apps] when a phone app opens (a stage, or a rule); every id of APPS has exactly one
 * @property {object[]} [events] event deck entries (the EventDef shape of data/events.js)
 * @property {Record<string, object[]>} [headlines] happening type → headline templates (the shape of data/news.js HEADLINES)
 * @property {object[]} [tips] Nova's tips (the shape of data/nova.js TIPS)
 * @property {{ competent?: Function, passive?: Function, reckless?: Function, bootstrap?: Function, spare?: Function,
 *   answers?: Record<string, (state: GameState, modal: ModalSpec, policy: Policy) => string> }} [bot] steps `(state, api)` run by bot.js once a week
 */
