/**
 * Commentary ticker: short broadcast lines driven by what the director and the world report (DESIGN 7.1c).
 * Variety memory: a line is never repeated inside the last RECENT lines of its pool, a pool is not reused back to back, and lines are spaced
 * out (a big moment - knockdown, limb off, KO - may cut in front of a quiet one but never of another big one).
 */

type Say = (tag: string, text: string) => void;

/** `{a}` is the subject bot, `{b}` the other one, `{m}` the move */
const POOLS: Record<string, string[]> = {
  openFirst: ['{a} and {b} touch gloves and the first round is on.', 'Round one. Both bots feeling for the range.', 'Here we go. {a} against {b}, three rounds, no mercy.'],
  openLater: ['Round {r}. {a} looks fresh, {b} will want this one.', 'Round {r} is underway, and somebody has to take it.', 'Back to the center for round {r}.'],
  feel: ['{a} is probing with the jab.', '{a} measures {b} from the outside.', 'Feeling out the distance, {a} tests the guard.', '{a} keeps {b} honest with the lead hand.'],
  exch: ['{a} lets the hands go!', 'Here comes a flurry from {a}!', '{a} steps in and throws a combination.', '{a} commits, {b} has to answer!', 'Heavy traffic in the middle, {a} swinging.'],
  counter: ['{a} counters the moment {b} opens up!', 'Beautiful counter by {a}.', '{b} walks into it, {a} was waiting.', '{a} slips and fires right back!'],
  swingFor: ['{a} takes over the round.', 'The momentum is all {a} now.', '{b} is on the back foot, {a} smells it.'],
  pressure: ['{a} has {b} pinned in the corner.', '{b} is backed into the ropes, {a} walks him down.', 'No room to run for {b}.'],
  clinch: ['They tie up in the clinch.', '{a} grabs hold, the ref is watching.', 'Clinch! Both bots catch their breath.'],
  grapple: ['{a} gets the hold, and this is going to hurt!', '{a} wraps {b} up, nowhere to go!', '{a} turns the clinch into a wrestling match.', 'Hands on! {a} has {b} locked in.'],
  shove: ['{a} shoves {b} off and resets.', 'Pushed away. Back to the outside.'],
  stalemate: ['Not much happening. The crowd wants action.', 'Both bots circling, waiting for a mistake.', 'A staring contest in the center of the ring.'],
  taunt: ['{a} is showing off now.', '{a} taunts {b}, that is confidence.', 'Disrespect from {a}, and {b} does not like it.'],
  hitHead: ['{m} to the head! {b} rocks back.', 'That {m} snapped the head of {b} around!', 'A clean {m} on the helmet of {b}.'],
  hitBody: ['{m} to the body, you can hear the plating ring.', '{a} lands the {m} on the chest plate.', 'Solid {m} to the midsection.'],
  hitLeg: ['{a} chops the leg with a {m}.', '{b} is wobbling after that {m} to the leg.', "Low {m}! The knee of {b} buckles."],
  hitArm: ['{b} catches the {m} on the forearm.', 'The {m} is half-blocked by the arm of {b}, that guard is taking a beating.'],
  crit: ['CRITICAL! {a} found the weak spot.', 'That one hurt. {a} lands a crushing {m}!', 'Huge {m} from {a}!'],
  combo3: ['{a} strings together a {n} hit combination!', '{n} straight from {a}, {b} cannot get out!'],
  block: ['{b} absorbs it on the guard.', 'Blocked cleanly by {b}.', '{b} soaks up the {m}, slides back.'],
  evade: ['{b} slips it, the {m} whistles past.', 'Nothing there, {b} was gone.', '{b} reads it perfectly.'],
  parry: ['Parried! {b} turns the {m} aside!', '{b} deflects it, wide open now.'],
  knock: ['DOWN! {b} goes down!', 'And {b} hits the canvas!', '{a} drops {b} with that {m}!'],
  count: ['The ref is counting over {b}.', '{b} is trying to get up.'],
  getup: ['{a} beats the count and is back up.', 'Back on its feet, {a} is still in this.', '{a} climbs up, wobbling.'],
  head: ['HEAD OFF! The crowd goes wild!', 'The head goes flying!'],
  limb: ['{p} OFF! {b} is missing a piece.', 'That {p} is gone! Somebody get a wrench.', '{p} torn away, {b} is in trouble.'],
  reactor: ['The reactor of {b} is going critical!', 'Reactor alarm on {b}, this is it!'],
  hurt: ['{a} is badly hurt, covering up.', '{a} is in survival mode.', '{a} is running on fumes.'],
  roundEnd: ['End of round {r}.', 'The bell saves a few circuits. Round {r} is done.'],
  ko: ['It is over! {a} wins by knockout!', 'That is the fight! {a} stands victorious.'],
  koCount: ['The ten count! {a} wins it!', '{b} could not beat the count.'],
  sp_piston: ['{a} loads the PISTON PUNCH!', 'The hydraulic ram on {a} is cocked and ready!', '{a} winds up the piston fist!'],
  sp_jet: ['{a} lights the thrusters, JET FIST incoming!', 'Rocket wrists! {a} is flying across the ring!', '{a} blasts off with the jet fist!'],
  sp_saw: ['{a} spins up the BUZZSAW KNUCKLES!', 'The saw blades are screaming on {a}!', '{a} shows the {b} the saw blades.'],
  sp_tesla: ['{a} is charging the TESLA PUNCH!', 'Lightning crawls over the fists of {a}!', '{a} powers up, the air is crackling!'],
  sp_bash: ['{a} raises the shield for the BASH!', '{a} sets the shield, daring {b} to try it.'],
  sp_wreck: ['{a} swings the WRECKING BALL!', 'Here comes the scrap wrecking ball from {a}!', 'The chain rattles, {a} hauls the ball over the top!'],
  sp_quake: ['{a} lifts a leg for the EARTHQUAKE STOMP!', 'The ring is about to shake, {a} is stomping!', '{a} raises the piledriver foot!'],
  sp_knee: ['{a} fires the knee boosters, ROCKET KNEE!', '{a} launches itself, knee first!', 'Flying knee from {a}!'],
  sp_blade: ['{a} spins into the BLADE KICK!', 'The heel blade of {a} flashes!', '{a} whirls, razor heel out!'],
  sp_sweep: ['{a} goes low with the ARC SWEEP!', 'An electrified sweep from {a}!', '{a} sweeps at the legs, the floor is sparking!'],
  sp_ram: ['{a} lowers the shoulder and RAM CHARGES!', 'Charging bull! {a} is driving {b} backwards!', '{a} is coming through like a battering ram!'],
  sp_flame: ['{a} fires up the exhaust, FLAME KICK!', 'The leg exhaust of {a} roars into a flame!', '{a} breathes fire!'],
  sp_quake_hit: ['The whole ring shakes! EARTHQUAKE!', 'That stomp rattled every bolt in the building!'],
  sp_wall: ['WALL SLAM! {b} is crushed against the barrier!', '{a} drives {b} straight into the wall!', 'Pinned against the ropes with full force!'],
  sp_ignite: ['{b} is on FIRE!', 'Flames on {b}, and it keeps burning!', 'Smoke and flames pouring off {b}!'],
  sp_trip: ['{a} takes the legs out from under {b}!', 'Swept! {b} is on the canvas!'],
  sp_parry: ['{b} catches the strike on the shield!', 'Perfect parry by {b}!'],
  coach_attack: ["{a}'s corner screams ATTACK!", "'Get after him!' shouts the corner.", 'The corner wants {a} to push forward!'],
  coach_defend: ["'Cover up! Defend!' the corner yells at {a}.", "{a}'s corner calls for the guard to stay up."],
  coach_head: ["'Go for the head!' yells the corner.", "{a}'s corner points up: the head!"],
  coach_body: ["'Work the body!' shouts the corner.", "{a}'s corner wants the plating cracked, body shots!"],
  coach_legs: ["'Take the legs!' the corner yells.", "{a}'s corner calls for low kicks!"],
  coach_arms: ["'Take his arms away!' shouts the corner.", "{a}'s corner wants the arms taken apart."],
  coach_special: ["'Use the special!' yells the corner.", "{a}'s corner demands the big one!"],
  coach_enemy: ["The corner of {a} is shouting instructions.", "{a} hears the corner and changes tack."],
  decision: ['Going to the judges.', 'Three rounds in the books, the cards will decide it.'],
};

const MOVE_NAME: Record<string, string> = {
  jab: 'jab', cross: 'cross', hook: 'hook', uppercut: 'uppercut', haymaker: 'haymaker', frontKick: 'front kick', lowKick: 'low kick', roundhouse: 'roundhouse kick',
  jet: 'jet punch', piston: 'piston strike', buzzsaw: 'buzzsaw', tesla: 'tesla coil', parryCounter: 'counter', shove: 'shove',
  sp_piston: 'piston punch', sp_jet: 'jet fist', sp_saw: 'buzzsaw', sp_tesla: 'tesla punch', sp_wreck: 'wrecking haymaker', sp_quake: 'earthquake stomp', sp_knee: 'rocket knee',
  sp_blade: 'blade kick', sp_sweep: 'arc sweep', sp_ram: 'ram charge', sp_ramslam: 'wall slam', sp_flame: 'flame kick',
  clinchBody: 'short hook', clinchUpper: 'short uppercut', clinchKnee: 'knee',
};
const PART_NAME: Record<string, string> = { armL: 'ARM', armR: 'ARM', legL: 'LEG', legR: 'LEG', head: 'HEAD' };

const RECENT = 6;
/** line weights: bigger = may interrupt a quiet line; 0 = filler */
const PRIO: Record<string, number> = {
  openFirst: 2, openLater: 2, feel: 0, exch: 1, counter: 2, swingFor: 1, pressure: 1, clinch: 1, grapple: 3, shove: 0, stalemate: 1, taunt: 1, hitHead: 1, hitBody: 0, hitLeg: 1, hitArm: 1,
  crit: 2, sp_piston: 3, sp_jet: 3, sp_saw: 3, sp_tesla: 3, sp_bash: 2, sp_wreck: 3, sp_quake: 3, sp_knee: 3, sp_blade: 3, sp_sweep: 3, sp_ram: 3, sp_flame: 3, sp_quake_hit: 3, sp_wall: 4, sp_ignite: 2, sp_trip: 3, sp_parry: 2, coach_attack: 3, coach_defend: 3, coach_head: 3, coach_body: 3, coach_legs: 3, coach_arms: 3, coach_special: 3, coach_enemy: 0, combo3: 2, block: 0, evade: 0, parry: 2, knock: 4, count: 1, getup: 2, head: 5, limb: 4, reactor: 4, hurt: 1, roundEnd: 3, ko: 5, koCount: 5, decision: 3,
};

export class Commentator {
  private last: Record<string, number[]> = {};
  private lastPool = '';
  private cooldown = 0;
  private curPrio = 0;
  private tag = 0;
  /** lines said, for the tools */
  said = 0;
  readonly log: string[] = [];
  muted = false;

  constructor(private readonly names: [string, string], private readonly out: Say, private readonly pick: () => number) {}

  /** a new beat of the show: whatever was being said is over */
  cooldown0(): void {
    this.cooldown = 0;
    this.curPrio = 0;
    this.lastPool = '';
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown -= dt;
  }

  /** the pool tag shown in front of a line */
  private tagOf(pool: string): string {
    if (pool === 'knock' || pool === 'count' || pool === 'getup' || pool === 'ko' || pool === 'koCount' || pool === 'decision' || pool === 'roundEnd') return 'REF';
    if (pool === 'stalemate' || pool === 'swingFor' || pool === 'pressure' || pool === 'hurt' || pool === 'counter') return 'ANALYSIS';
    return this.tag++ % 5 === 4 ? 'ANALYSIS' : 'CALL';
  }

  /** a = the bot the line is about (index), vars fill the placeholders */
  say(pool: string, a: number, vars: { m?: string; n?: number; r?: number; p?: string } = {}): boolean {
    if (this.muted) return false;
    const prio = PRIO[pool] ?? 0;
    if (this.cooldown > 0 && !(prio >= 3 && prio > this.curPrio)) return false;
    if (pool === this.lastPool && prio < 3) return false;
    const lines = POOLS[pool];
    if (!lines) return false;
    const mem = (this.last[pool] ??= []);
    let i = Math.floor(this.pick() * lines.length) % lines.length;
    for (let k = 0; k < lines.length && mem.includes(i) && mem.length < lines.length; k++) i = (i + 1) % lines.length;
    mem.push(i);
    if (mem.length > Math.min(RECENT, lines.length - 1)) mem.shift();
    const A = this.names[a === 0 ? 0 : 1], B = this.names[a === 0 ? 1 : 0];
    const line = lines[i]
      .replace(/\{a\}/g, A)
      .replace(/\{b\}/g, B)
      .replace(/\{m\}/g, vars.m ? (MOVE_NAME[vars.m.replace('~', '')] ?? vars.m) : 'strike')
      .replace(/\{n\}/g, String(vars.n ?? 3))
      .replace(/\{r\}/g, String(vars.r ?? 1))
      .replace(/\{p\}/g, vars.p ? (PART_NAME[vars.p] ?? vars.p.toUpperCase()) : 'PART');
    this.lastPool = pool;
    this.curPrio = prio;
    this.cooldown = 2.1 + prio * 0.35;
    this.said++;
    if (this.log.length < 40) this.log.push(line);
    this.out(this.tagOf(pool), line);
    return true;
  }

  /** a clean hit: choose a pool from where it landed */
  hit(att: number, part: string, moveId: string, crit: boolean, combo: number): void {
    const m = moveId;
    if (combo >= 3 && this.say('combo3', att, { n: combo })) return;
    if (crit && this.say('crit', att, { m })) return;
    const pool = part === 'head' ? 'hitHead' : part === 'legL' || part === 'legR' ? 'hitLeg' : part === 'armL' || part === 'armR' ? 'hitArm' : 'hitBody';
    this.say(pool, att, { m });
  }

  partOff(owner: number, part: string): void {
    // lines are written from the attacker's side
    const att = owner === 0 ? 1 : 0;
    this.say(part === 'head' ? 'head' : 'limb', att, { p: part });
  }
}
