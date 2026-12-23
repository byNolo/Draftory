// MLB-only, deterministic local computation. No React, fetch, clocks or simulator.
export const POSITIONS = [
  'C',
  '1B',
  '2B',
  '3B',
  'SS',
  'LF',
  'CF',
  'RF',
  'DH',
] as const;
export type Position = (typeof POSITIONS)[number];
export const RULES = 'mlb-protected-draft-v1';
export const REROLL_RULES = 'mlb-protected-draft-rerolls-v1';
export const REROLL_LIMIT = 3;
export const RNG = 'mulberry32-rejection-v1';
export interface DraftPlayer {
  id: string;
  name: string;
  profileId: string;
  positions: Position[];
  games: Record<Position, number | null>;
  pa: number;
  price: number;
  valueTier?: 'low' | 'middle' | 'aboveAverage' | 'elite';
}
export interface Catalog {
  id: string;
  schemaVersion: string;
  datasetId: string;
  year: number;
  sourceId: string;
  profilePolicyId: string;
  contextId: string;
  pricingPolicy: string;
  eligibilityPolicy: string;
  researchMeasurementSha256: string;
  sourceSqlSha256: string;
  attribution: string;
  defaultBudget?: number;
  players: DraftPlayer[];
}
export interface DraftConfig {
  budget: number;
  offers: number;
  order: Position[];
  minGames: number;
  minPa: number;
  universalDh: boolean;
}
export const DEFAULTS: DraftConfig = {
  budget: 90,
  offers: 3,
  order: ['C', 'SS', 'CF', '1B', '2B', '3B', 'LF', 'RF', 'DH'],
  minGames: 10,
  minPa: 50,
  universalDh: true,
};
// Positions in pick order immediately after this round's field edits.
// A snapshot is needed only for rounds that depart from the default assignment.
export interface Pick {
  layout?: Position[];
  position: Position;
  playerId: string;
  price: number;
  offers: string[];
}
export interface DraftState {
  schemaVersion: '1.0.0' | '1.1.0';
  rulesVersion: typeof RULES | typeof REROLL_RULES;
  /** Zero-based round of each reroll, in execution order. Absent in legacy drafts. */
  rerollRounds?: number[];
  rngVersion: typeof RNG;
  catalogId: string;
  seed: string;
  config: DraftConfig;
  rngState: number;
  remainingBudget: number;
  history: Pick[];
  offers: string[];
  excludedUnsafeCandidates: number;
  status: 'drafting' | 'complete';
}
export class DraftError extends Error {}
function frozen<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new DraftError(message);
}
export function eligible(p: DraftPlayer, pos: Position, config: DraftConfig) {
  return (
    p.pa >= config.minPa &&
    ((pos === 'DH' && config.universalDh) ||
      (p.games[pos] !== null && p.games[pos] >= config.minGames))
  );
}
// Integer Hungarian assignment; INF represents absent eligibility edges.
const INF = 1_000_000;
export function minimumAssignment(costs: number[][]): number | null {
  const n = costs.length;
  if (!n) return 0;
  const m = costs[0].length;
  if (m < n) return null;
  const u = Array<number>(n + 1).fill(0),
    v = Array<number>(m + 1).fill(0);
  const p = Array<number>(m + 1).fill(0),
    way = Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const d = Array<number>(m + 1).fill(INF),
      used = Array<boolean>(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF,
        j1 = 0;
      for (let j = 1; j <= m; j++)
        if (!used[j]) {
          const cur = costs[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < d[j]) {
            d[j] = cur;
            way[j] = j0;
          }
          if (d[j] < delta) {
            delta = d[j];
            j1 = j;
          }
        }
      if (delta >= INF) return null;
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else d[j] -= delta;
      }
      j0 = j1;
    } while (p[j0]);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  let total = 0;
  for (let j = 1; j <= m; j++)
    if (p[j]) {
      const c = costs[p[j] - 1][j - 1];
      if (c >= INF) return null;
      total += c;
    }
  return total;
}
export function drawIndex(state: number, bound: number): [number, number] {
  check(
    Number.isInteger(bound) && bound > 0 && bound <= 0xffffffff,
    'Invalid RNG bound',
  );
  const limit = 4294967296 - (4294967296 % bound);
  for (;;) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const value = (t ^ (t >>> 14)) >>> 0;
    if (value < limit) return [value % bound, state];
  }
}

export function openPositions(state: DraftState) {
  const filled = new Set(state.history.map((p) => p.position));
  return state.config.order.filter((pos) => !filled.has(pos));
}
export class DraftEngine {
  readonly catalog: Catalog;
  readonly config: DraftConfig;
  private readonly players: Map<string, DraftPlayer>;
  private readonly pools: Record<Position, DraftPlayer[]>;
  private readonly relevant: Set<string>;
  private readonly costs = new Map<string, number | null>();
  constructor(
    catalog: Catalog,
    config: DraftConfig = {
      ...DEFAULTS,
      budget: catalog.defaultBudget ?? DEFAULTS.budget,
    },
  ) {
    check(
      Number.isInteger(config.budget) &&
        config.budget >= 0 &&
        config.budget <= 180,
      'Budget must be 0..180',
    );
    check(
      Number.isInteger(config.offers) &&
        config.offers >= 1 &&
        config.offers <= 10,
      'Offer count must be 1..10',
    );
    check(
      config.order.length === 9 &&
        new Set(config.order).size === 9 &&
        config.order.every((p) => POSITIONS.includes(p)),
      'Order must contain each position once',
    );
    check(
      Number.isInteger(config.minGames) &&
        config.minGames >= 1 &&
        Number.isInteger(config.minPa) &&
        config.minPa >= 50 &&
        typeof config.universalDh === 'boolean',
      'Invalid eligibility settings (published floor is 50 PA)',
    );
    check(
      catalog.players.length > 0 && catalog.players.length <= 2000,
      'Invalid catalog size',
    );
    check(
      new Set(catalog.players.map((p) => p.id)).size ===
        catalog.players.length &&
        new Set(catalog.players.map((p) => p.profileId)).size ===
          catalog.players.length,
      'Duplicate player/profile identity',
    );
    for (const p of catalog.players) {
      check(
        typeof p.id === 'string' &&
          typeof p.profileId === 'string' &&
          typeof p.name === 'string' &&
          Number.isInteger(p.price) &&
          p.price >= 1 &&
          p.price <= (catalog.schemaVersion === '2.0.0' ? 30 : 20) &&
          Number.isInteger(p.pa) &&
          p.pa >= 50 &&
          POSITIONS.every(
            (pos) =>
              p.games[pos] === null ||
              (Number.isInteger(p.games[pos]) && p.games[pos]! >= 0),
          ),
        'Invalid draft player',
      );
    }
    this.catalog = frozen(structuredClone(catalog));
    this.config = frozen(structuredClone(config));
    this.players = new Map(this.catalog.players.map((p) => [p.id, p]));
    this.pools = Object.fromEntries(
      POSITIONS.map((pos) => [
        pos,
        this.catalog.players
          .filter((p) => eligible(p, pos, this.config))
          .sort(
            (a, b) =>
              a.price - b.price || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
          ),
      ]),
    ) as Record<Position, DraftPlayer[]>;
    // Only first 18/slot can affect nine choices with at most nine excluded IDs.
    this.relevant = new Set(
      Object.values(this.pools).flatMap((pool) =>
        pool.slice(0, 18).map((p) => p.id),
      ),
    );
  }
  player(id: string) {
    const p = this.players.get(id);
    check(p, 'Unknown player');
    return structuredClone(p);
  }
  minimum(
    positions: Position[],
    selected: readonly string[] = [],
  ): number | null {
    check(
      positions.length <= 9 &&
        new Set(positions).size === positions.length &&
        selected.length <= 9,
      'Matching supports nine distinct slots and at most nine excluded identities',
    );
    const banned = new Set(selected);
    const key =
      positions.join(',') +
      ':' +
      selected
        .filter((p) => this.relevant.has(p))
        .sort()
        .join(',');
    if (this.costs.has(key)) return this.costs.get(key)!;
    const candidates = new Map<string, DraftPlayer>();
    for (const pos of positions)
      for (const p of this.pools[pos]
        .filter((p) => !banned.has(p.id))
        .slice(0, positions.length))
        candidates.set(p.id, p);
    const value = minimumAssignment(
      positions.map((pos) =>
        [...candidates.values()].map((p) =>
          eligible(p, pos, this.config) ? p.price : INF,
        ),
      ),
    );
    if (this.costs.size >= 8192) this.costs.clear();
    this.costs.set(key, value);
    return value;
  }
  private board?: string[][];
  get daily() {
    return !!this.board;
  }
  // Unique identities make the cheapest remaining path exact.
  dailyBoard(seed: string) {
    let rng = Number(seed);
    for (let attempt = 0; attempt < 500; attempt++) {
      const used = new Set<string>();
      const rounds = this.config.order.map((pos) => {
        const pool = this.pools[pos]
          .filter((p) => !used.has(p.id))
          .sort((a, b) => (a.id < b.id ? -1 : 1));
        const picks: string[] = [];
        while (pool.length && picks.length < 3) {
          const [i, next] = drawIndex(rng, pool.length);
          rng = next;
          const id = pool.splice(i, 1)[0].id;
          used.add(id);
          picks.push(id);
        }
        return picks;
      });
      if (rounds.some((r) => r.length !== 3)) continue;
      const prices = rounds.map((r) => r.map((id) => this.player(id).price));
      const min = prices.reduce((s, r) => s + Math.min(...r), 0);
      const max = prices.reduce((s, r) => s + Math.max(...r), 0);
      if (
        max <= this.config.budget ||
        prices.some(
          (r) => min + Math.max(...r) - Math.min(...r) > this.config.budget,
        )
      )
        continue;
      // Count legal paths by spend. Reject boards where the cap barely matters
      // or leaves too few ways to finish.
      let totals = [1];
      for (const round of prices) {
        const next = Array<number>(this.config.budget + 1).fill(0);
        totals.forEach((count, spent) => {
          for (const price of round)
            if (spent + price <= this.config.budget)
              next[spent + price] += count;
        });
        totals = next;
      }
      const fraction = totals.reduce((sum, n) => sum + n, 0) / 3 ** 9;
      if (fraction < 0.4 || fraction > 0.8) continue;
      this.board = rounds;
      return this;
    }
    throw new DraftError('Daily offers unavailable');
  }
  start(seed: string): DraftState {
    check(
      /^(0|[1-9][0-9]{0,9})$/.test(seed) && BigInt(seed) <= 4294967295n,
      'Draft seed must be a canonical unsigned 32-bit decimal',
    );
    const cost = this.minimum(this.config.order);
    check(
      cost !== null && cost <= this.config.budget,
      'No legal continuation: initial budget or eligible pool is infeasible',
    );
    return this.next({
      schemaVersion: '1.0.0',
      rulesVersion: RULES,
      rngVersion: RNG,
      catalogId: this.catalog.id,
      seed,
      config: structuredClone(this.config),
      rngState: Number(seed),
      remainingBudget: this.config.budget,
      history: [],
      offers: [],
      excludedUnsafeCandidates: 0,
      status: 'drafting',
    });
  }
  private safeCandidates(state: DraftState) {
    const [pos, ...remaining] = openPositions(state);
    const selected = state.history.map((p) => p.playerId);
    const candidates = this.pools[pos]
      .filter((p) => !selected.includes(p.id))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const safe = candidates.filter((p) => {
      if (p.price > state.remainingBudget) return false;
      const cost = this.minimum(remaining, [...selected, p.id]);
      return cost !== null && p.price + cost <= state.remainingBudget;
    });
    return { candidates, safe };
  }
  private next(
    state: DraftState,
    excluded: readonly string[] = [],
  ): DraftState {
    if (this.board)
      return frozen({
        ...state,
        offers: [...this.board[state.history.length]],
      });
    const { candidates, safe: allSafe } = this.safeCandidates(state);
    const safe = allSafe.filter((p) => !excluded.includes(p.id));
    check(safe.length, 'No legal continuation: no safe offer');
    // Uniform without replacement on safe eligible identities. Protection conditions
    // the distribution on affordability and completion, not the unfiltered pool.
    let rng = state.rngState;
    const offers: string[] = [];
    for (let i = 0; i < Math.min(this.config.offers, safe.length); i++) {
      let offset: number;
      [offset, rng] = drawIndex(rng, safe.length - i);
      [safe[i], safe[i + offset]] = [safe[i + offset], safe[i]];
      offers.push(safe[i].id);
    }
    return frozen({
      ...state,
      rngState: rng,
      offers,
      excludedUnsafeCandidates:
        state.excludedUnsafeCandidates + candidates.length - allSafe.length,
    });
  }
  private validate(state: DraftState) {
    // States are values from this engine. Imported histories must use replay().
    check(
      ((state.schemaVersion === '1.0.0' &&
        state.rulesVersion === RULES &&
        state.rerollRounds === undefined) ||
        (state.schemaVersion === '1.1.0' &&
          state.rulesVersion === REROLL_RULES &&
          Array.isArray(state.rerollRounds) &&
          state.rerollRounds.length > 0 &&
          state.rerollRounds.length <= REROLL_LIMIT &&
          state.rerollRounds.every(
            (round, i, rounds) =>
              Number.isInteger(round) &&
              round >= 0 &&
              round <= Math.min(state.history.length, 8) &&
              (i === 0 || round >= rounds[i - 1]),
          ))) &&
        state.catalogId === this.catalog.id &&
        state.config.budget === this.config.budget &&
        state.config.offers === this.config.offers &&
        state.config.minGames === this.config.minGames &&
        state.config.minPa === this.config.minPa &&
        state.config.universalDh === this.config.universalDh &&
        state.config.order.length === this.config.order.length &&
        state.config.order.every(
          (position, i) => position === this.config.order[i],
        ) &&
        state.rngVersion === RNG,
      'Draft versions/configuration differ',
    );
    const selected = state.history.map((p) => p.playerId);
    check(
      new Set(selected).size === selected.length &&
        new Set(state.history.map((p) => p.position)).size ===
          selected.length &&
        state.history.every(
          (pick) =>
            POSITIONS.includes(pick.position) &&
            pick.price === this.player(pick.playerId).price &&
            eligible(this.player(pick.playerId), pick.position, this.config),
        ) &&
        state.remainingBudget ===
          this.config.budget -
            state.history.reduce((sum, p) => sum + p.price, 0),
      'Invalid history or remaining budget; import drafts through replay',
    );
  }
  canReroll(state: DraftState): boolean {
    if (this.board) return false;
    if (
      state.status !== 'drafting' ||
      (state.rerollRounds?.length ?? 0) >= REROLL_LIMIT
    )
      return false;
    this.validate(state);
    return (
      this.safeCandidates(state).safe.filter(
        (p) => !state.offers.includes(p.id),
      ).length >= state.offers.length
    );
  }
  reroll(state: DraftState): DraftState {
    check(
      this.canReroll(state),
      'No rerolls remaining or too few alternative safe players',
    );
    return this.next(
      {
        ...state,
        schemaVersion: '1.1.0',
        rulesVersion: REROLL_RULES,
        rerollRounds: [...(state.rerollRounds ?? []), state.history.length],
      },
      state.offers,
    );
  }
  private feasible(history: Pick[], budget: number) {
    const occupied = new Set(history.map((p) => p.position));
    if (
      occupied.size !== history.length ||
      !history.every(
        (p) =>
          POSITIONS.includes(p.position) &&
          eligible(this.players.get(p.playerId)!, p.position, this.config),
      )
    )
      return false;
    if (this.board) {
      if (
        this.config.order
          .slice(0, history.length)
          .some((pos) => !occupied.has(pos))
      )
        return false;
      return (
        this.board
          .slice(history.length)
          .reduce(
            (s, r) => s + Math.min(...r.map((id) => this.player(id).price)),
            0,
          ) <= budget
      );
    }
    const cost = this.minimum(
      this.config.order.filter((pos) => !occupied.has(pos)),
      history.map((p) => p.playerId),
    );
    return cost !== null && cost <= budget;
  }
  // Moving onto an occupied base is a two-way swap. The other player
  // must qualify for the originating position too.
  private relocate(history: Pick[], index: number, to: Position): Pick[] {
    const from = history[index].position;
    return history.map((p, i) => ({
      ...p,
      position: i === index ? to : p.position === to ? from : p.position,
    }));
  }
  destinations(state: DraftState, id: string): Position[] {
    this.validate(state);
    const player = this.player(id);
    const existing = state.history.findIndex((p) => p.playerId === id);
    const picking = existing < 0;
    if (picking && !state.offers.includes(id)) return [];
    const history = picking
      ? [
          ...state.history,
          {
            position: openPositions(state)[0],
            playerId: id,
            price: player.price,
            offers: state.offers,
          },
        ]
      : state.history;
    const index = picking ? history.length - 1 : existing;
    return this.config.order.filter((pos) =>
      this.feasible(
        this.relocate(history, index, pos),
        state.remainingBudget - (picking ? player.price : 0),
      ),
    );
  }
  move(state: DraftState, id: string, to: Position): DraftState {
    const index = state.history.findIndex((p) => p.playerId === id);
    check(
      index >= 0 && this.destinations(state, id).includes(to),
      'Illegal move or unaffordable lineup',
    );
    if (state.history[index].position === to) return state;
    const layouts = state.history.map((p) => p.layout);
    layouts[layouts.length - 1] = this.relocate(state.history, index, to).map(
      (p) => p.position,
    );
    // Replay from the same draw so toggling a position never advances the RNG.
    return this.replay(
      state.seed,
      state.history.map((p) => p.playerId),
      state.rerollRounds,
      layouts,
    );
  }
  select(state: DraftState, id: string, to?: Position): DraftState {
    if (to === undefined) return this.advance(state, id);
    check(
      state.offers.includes(id) && this.destinations(state, id).includes(to),
      'Illegal draft position',
    );
    const history = [
      ...state.history,
      {
        position: openPositions(state)[0],
        playerId: id,
        price: this.player(id).price,
        offers: state.offers,
      },
    ];
    return this.advance(
      state,
      id,
      this.relocate(history, history.length - 1, to).map((p) => p.position),
    );
  }
  private advance(
    state: DraftState,
    id: string,
    layout?: readonly Position[],
  ): DraftState {
    this.validate(state);
    check(
      state.status === 'drafting' &&
        state.history.length < 9 &&
        state.offers.includes(id),
      'Selection is not a current selectable offer',
    );
    const player = this.player(id),
      position = openPositions(state)[0];
    check(
      !state.history.some((p) => p.playerId === id) &&
        eligible(player, position, this.config),
      'Duplicate or ineligible selection',
    );
    const budget = state.remainingBudget - player.price;
    const history: Pick[] = [
      ...structuredClone(state.history),
      {
        position,
        playerId: id,
        price: player.price,
        offers: [...state.offers],
      },
    ];
    if (layout !== undefined) {
      check(
        Array.isArray(layout) && layout.length === history.length,
        'Invalid fielding layout',
      );
      if (history.some((p, i) => p.position !== layout[i])) {
        history.forEach((p, i) => {
          p.position = layout[i];
        });
        history[history.length - 1].layout = [...layout];
      }
    }
    check(
      this.feasible(history, budget),
      'Selection would leave no legal continuation',
    );
    const next: DraftState = {
      ...state,
      remainingBudget: budget,
      history,
      offers: [],
      status: history.length === 9 ? 'complete' : 'drafting',
    };
    return next.status === 'complete' ? frozen(next) : this.next(next);
  }
  replay(
    seed: string,
    picks: readonly string[],
    rerollRounds: readonly number[] = [],
    layouts: readonly (readonly Position[] | undefined | null)[] = [],
  ): DraftState {
    check(
      layouts.length === 0 || layouts.length === picks.length,
      'Invalid layout history',
    );
    check(
      rerollRounds.length <= REROLL_LIMIT &&
        rerollRounds.every(
          (round, i) =>
            Number.isInteger(round) &&
            round >= 0 &&
            round <= Math.min(picks.length, 8) &&
            (i === 0 || round >= rerollRounds[i - 1]),
        ),
      'Invalid reroll history',
    );
    let state = this.start(seed);
    for (let round = 0; round <= picks.length; round++) {
      for (const rerollRound of rerollRounds)
        if (rerollRound === round) state = this.reroll(state);
      if (round < picks.length)
        state = this.advance(state, picks[round], layouts[round] ?? undefined);
    }
    return state;
  }
}
