// Headline templates (starter set; the news builder owns and deepens this
// file). Keys are happening types (see types.js); `{slots}` are filled from
// the happening's data plus {company}, {founder}, {product}, {industry}.

/**
 * @typedef {object} Headline
 * @property {'techcrunchy'|'chirper'|'nova'|'system'} source
 * @property {string} text
 * @property {import('../types.js').Tone} [tone]
 */

/** @type {Object<string, Headline[]>} */
export const HEADLINES = {
  'company.created': [
    { source: 'chirper', text: 'New in the Garage Belt: {company}. Mission statement pending. Wifi password: also pending.', tone: 'info' },
    { source: 'chirper', text: '{founder} just founded {company} in a garage. The garage is reportedly "fine with it".', tone: 'info' },
  ],
  'product.built': [
    { source: 'chirper', text: '{company} has a working MVP of {product}. "Working" is carrying a lot there.', tone: 'good' },
  ],
  'product.launched': [
    { source: 'techcrunchy', text: '{company} launches {product}: "It is like nothing else," says founder who has seen several things like it.', tone: 'good' },
    { source: 'techcrunchy', text: '{product} is live. {company} calls it "a paradigm"; early users call it "pretty good, actually".', tone: 'good' },
  ],
  'product.shipped': [
    { source: 'chirper', text: '{company} shipped {feature}. Changelog readers (all nine) rejoice.', tone: 'info' },
  ],
  'stage.up': [
    { source: 'techcrunchy', text: '{company} graduates to {stageName} and moves to {hqName}. Movers were paid in equity. (They declined.)', tone: 'good' },
  ],
  'round.closed': [
    { source: 'techcrunchy', text: '{company} raises {amountText} from {investor} at a {postText} valuation. The deck had a hockey stick.', tone: 'good' },
    { source: 'techcrunchy', text: '{investor} leads {amountText} into {company}. "We back founders, not spreadsheets," says spreadsheet owner.', tone: 'good' },
  ],
  'pitch.lost': [
    { source: 'chirper', text: 'Overheard on Sand Ridge Road: "{company}? Love the founder. Not for us. Let\u2019s stay close."', tone: 'bad' },
  ],
  'team.hired': [
    { source: 'chirper', text: '{name} joins {company} as {title}. Their old team sends a cake shaped like a resignation letter.', tone: 'info' },
  ],
  'team.layoffs': [
    { source: 'techcrunchy', text: '{company} lays off {count} people, citing "focus". The focus was on the bank balance.', tone: 'bad' },
  ],
  'team.poached': [
    { source: 'chirper', text: '{name} has left {company} for {rival}. The farewell card was signed "traitor (affectionate)".', tone: 'bad' },
  ],
  'rival.appeared': [
    { source: 'techcrunchy', text: '{rivalFounder} of {rival} enters the market. {company} "welcomes the validation", through gritted teeth.', tone: 'warn' },
  ],
  'conflict.started': [
    { source: 'techcrunchy', text: '{attackerName} opens a {conflictName} against {defenderName}. Popcorn sales rise across SoMarket.', tone: 'warn' },
  ],
  'conflict.ended': [
    { source: 'techcrunchy', text: 'The {conflictName} between {attackerName} and {defenderName} is over. Winner: {winnerName}. Loser: everyone\u2019s weekend.', tone: 'info' },
  ],
  'scrutiny.level': [
    { source: 'techcrunchy', text: 'Questions mount over {company}: status now "{levelName}". A spokesperson declined to stop sweating.', tone: 'bad' },
  ],
  'scrutiny.cleared': [
    { source: 'chirper', text: '{company} is back to a clean bill of health. Regulators have moved on to somebody juicier.', tone: 'good' },
  ],
  'economy.phase': [
    { source: 'techcrunchy', text: 'Markets enter a {phase}. Analysts who predicted it: all of them, they say, in hindsight.', tone: 'info' },
  ],
  'deal.won': [
    { source: 'techcrunchy', text: '{company} signs {name}. The procurement process took {weeks} weeks and one very long lunch.', tone: 'good' },
  ],
  'company.public': [
    { source: 'techcrunchy', text: 'DING. {company} rings The Bell and goes public at {priceText} a share.', tone: 'good' },
  ],
  'insolvency.started': [
    { source: 'chirper', text: 'Rumour: {company} is "exploring strategic alternatives". Translation: the card got declined.', tone: 'bad' },
  ],
  'lab.built': [
    { source: 'techcrunchy', text: '{company} opens a frontier AI lab on the bay. The race to the Singularity has another runner.', tone: 'good' },
  ],
  'lab.incident': [
    { source: 'techcrunchy', text: 'Incident at {company}\u2019s lab: the model did something nobody asked for. Regulators ask who was watching.', tone: 'bad' },
  ],
  'lab.milestone': [
    { source: 'techcrunchy', text: '{who} reports Capability {capability}. The Singularity is "{distance}", say people paid to say that.', tone: 'info' },
  ],
  'mission.done': [
    { source: 'nova', text: 'Done: "{title}". I have updated the board.', tone: 'good' },
  ],
  'mission.failed': [
    { source: 'nova', text: 'We missed "{title}". I have filed it under "lessons".', tone: 'bad' },
  ],
  'founder.burnout': [
    { source: 'chirper', text: '{founder} of {company} is "taking a few days". Friends say: finally.', tone: 'warn' },
  ],
  'life.bought': [
    { source: 'chirper', text: 'Spotted: {founder} with {name}. Ramen days officially over?', tone: 'info' },
  ],
  'life.donated': [
    { source: 'techcrunchy', text: '{founder} gives {amountText} to {cause}. Cynics check for a product launch; there is none.', tone: 'good' },
  ],
  'peer.milestone': [
    { source: 'techcrunchy', text: 'Also in the bay: {peerFounder}\u2019s {peerCompany} reaches the {stageName} stage.', tone: 'info' },
  ],
  'game.ended': [
    { source: 'system', text: '{title}', tone: 'info' },
  ],
};

/** Filler satire for quiet weeks. */
export const AMBIENT = [
  { source: 'chirper', text: 'Local startup pivots to AI. Product unchanged. Valuation doubled.' },
  { source: 'techcrunchy', text: 'Study: 9 in 10 founders describe their startup as "the one that is different".' },
  { source: 'chirper', text: 'Billboard on the freeway now advertises a company that sells billboards on the freeway.' },
  { source: 'techcrunchy', text: 'Sand Ridge Road VC announces he is "long humans". Humans cautiously flattered.' },
  { source: 'chirper', text: 'Fog rolled in over the Golden Span this morning. Three founders took it as a sign.' },
  { source: 'techcrunchy', text: 'Omnicorp cafeteria adds a ninth cuisine. Retention up 2%.' },
  { source: 'chirper', text: 'Overheard at Burn Rate Coffee: "We are pre-revenue, but post-vibes."' },
  { source: 'techcrunchy', text: 'Demo Dome announces next demo day. Sixty startups, fifty-eight of them "the operating system for" something.' },
  { source: 'chirper', text: 'A sea lion at the pier has more followers than your company. Do not check.' },
  { source: 'techcrunchy', text: 'Rent in SoMarket rises again. Landlords cite "the ecosystem".' },
];
