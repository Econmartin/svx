/**
 * Tiny client-side API wrapper. Pure fetch, no caching. The dashboard is
 * read-only and polls every few seconds via SWR-like patterns.
 *
 * Two API instances ship by default:
 *   - `api`         → testnet Predict bot (NEXT_PUBLIC_SVX_API)
 *   - `apiMainnet`  → mainnet Polymarket bot (NEXT_PUBLIC_SVX_API_MAINNET)
 *
 * Pages under `/` use `api`; pages under `/mainnet` use `apiMainnet`. Both
 * URLs are baked into the client bundle at build time via Dockerfile.dashboard
 * args + docker-compose.
 */

const TESTNET_BASE = process.env.NEXT_PUBLIC_SVX_API ?? 'http://127.0.0.1:4321';
const MAINNET_BASE = process.env.NEXT_PUBLIC_SVX_API_MAINNET ?? '';

/** Per-(strategy, mode) Predict-side PnL row from GET /status. */
export interface StrategyPnlRow {
  strategy: string;
  mode: string;
  trades: number;
  open: number;
  settled: number;
  wins: number;
  pnlUsdc: number;
  pnl24hUsdc: number;
  trades24h: number;
  lastTradeAtMs: number;
  /** The same totals from status.paperSinceMs (the switchboard's scoring window). */
  sinceStart?: { trades: number; settled: number; wins: number; pnlUsdc: number };
}

/** The strategies of the CURRENT stack generation (SVX V2). Everything else
 *  in the ledger is a legacy era and is labeled as such, not blended in. */
export const V2_STRATEGIES = ['calibration_harvest', 'divergence_mint'] as const;

/** Sum live-mode rows for the current-generation strategies. */
export function v2LivePnl(rows: StrategyPnlRow[] | undefined): {
  pnlUsdc: number;
  pnl24hUsdc: number;
  settled: number;
  wins: number;
  open: number;
  trades24h: number;
} {
  const v2 = (rows ?? []).filter(
    (r) => r.mode === 'live' && (V2_STRATEGIES as readonly string[]).includes(r.strategy),
  );
  return {
    pnlUsdc: v2.reduce((s, r) => s + r.pnlUsdc, 0),
    pnl24hUsdc: v2.reduce((s, r) => s + r.pnl24hUsdc, 0),
    settled: v2.reduce((s, r) => s + r.settled, 0),
    wins: v2.reduce((s, r) => s + r.wins, 0),
    open: v2.reduce((s, r) => s + r.open, 0),
    trades24h: v2.reduce((s, r) => s + r.trades24h, 0),
  };
}

export interface BotStatus {
  startedAtMs: number;
  paused: boolean;
  pauseReason?: string;
  liveTradingEnabled: boolean;
  /** Operator wallet dUSDC balance. */
  navUsdc: number;
  /** dUSDC sitting inside the PredictManager (payouts from auto-redeem). */
  managerBalanceUsdc?: number;
  /** When manager balance was last refreshed from chain (ms). */
  managerBalanceAtMs?: number | null;
  /** wallet + manager — the operator's full bankroll. */
  totalBalanceUsdc?: number;
  v2WrapperId?: string | null;
  v2WrapperBalanceUsdc?: number | null;
  /** Settled Predict winners not yet claimed into the account (USD). */
  predictUnclaimedUsdc?: number | null;
  v2WrapperBalanceAtMs?: number | null;
  /** Operator SUI gas (testnet) — live mints fail silently when it runs dry. */
  operatorSuiGas?: number | null;
  operatorSuiGasAtMs?: number | null;
  predictV2?: boolean;
  predictV2LiveEnabled?: boolean;
  /** HARVEST_V2_ENABLED master switch — drives the Divergence nav dot. */
  harvestV2Enabled?: boolean;
  /** All-time realized PnL across every settled trade (survives restarts).
   *  Blends every strategy era — prefer `strategyPnl` for headlines. */
  realizedPnlUsdc: number;
  /** Realized PnL over the last rolling 24h — ties to the daily loss limit. */
  realizedPnl24hUsdc?: number;
  /** Predict-side PnL per (strategy, mode) — the honest headline source. */
  strategyPnl?: StrategyPnlRow[];
  /** strategyPnl with its 24h columns counted from the requested local
   *  midnight (only when /status was asked with dayStartMs). */
  strategyPnlToday?: StrategyPnlRow[];
  /** First live trade by the current Predict strategies — "mainnet trading began". */
  liveStartMs?: number | null;
  /** Start of the sinceStart totals: the later of live start and the
   *  switchboard's scoring window (2026-10-20 relaunch). */
  paperSinceMs?: number | null;
  /** Cost sitting in open positions (money at risk; not a mark-to-market).
   *  Replaced the old hardcoded `unrealizedPnlUsdc: 0`. */
  openCostUsdc?: number;
  openPositionCount: number;
  signalsLast24h: number;
  tradesLast24h: number;
  spotBtc: number | null;
  spotBtcAtMs: number | null;
  predictPackageId: string;
  /** Human label for this bot ("testnet", "mainnet", etc.) — null when unset. */
  instanceLabel?: string | null;
  // Polymarket execution leg.
  polyExecutionEnabled?: boolean;
  polyNetwork?: 'amoy' | 'polygon' | null;
  /** Funder address — where pUSD lives. Safe address in POLY_GNOSIS_SAFE mode. */
  polyAddress?: `0x${string}` | null;
  /** Signer address — the EOA whose private key the bot holds. */
  polySignerAddress?: `0x${string}` | null;
  polySignatureMode?: 'EOA' | 'POLY_PROXY' | 'POLY_GNOSIS_SAFE' | 'POLY_1271' | null;
  polyPusdBalance?: number | null;
  polyGasPol?: number | null;
  polyBalanceAtMs?: number | null;
  /** Cumulative HL taker fees deducted from PnL. */
  hlFeesUsdc?: number;
  /** Cumulative HL funding paid (positive) or received (negative). */
  hlFundingUsdc?: number;
  /** Realized Polymarket-leg PnL across all settled trades (pUSD). */
  realizedPolyPnlUsdc?: number;
  /** Rolling 24h realized Polymarket-leg PnL (pUSD) — feeds the daily limit. */
  realizedPolyPnl24hUsdc?: number;
  /** Configured daily loss limit (pUSD) for the Polymarket leg. */
  dailyPolyLossLimitUsdc?: number;
  // Hyperliquid hedge leg.
  hlExecutionEnabled?: boolean;
  hlNetwork?: 'mainnet' | 'testnet';
  hlHedgeAsset?: string;
  hlAddress?: `0x${string}` | null;
  hlAccountValueUsdc?: number | null;
  hlWithdrawableUsdc?: number | null;
  hlBalanceAtMs?: number | null;
  maxHlPerTradeUsdc?: number;
  maxHlOpenUsdc?: number;
  hlRequiredForPoly?: boolean;
  openHlExposureUsdc?: number;
  realizedHlPnlUsdc?: number;
  realizedHlPnl24hUsdc?: number;
  dailyHlLossLimitUsdc?: number;
  // Cross-venue combined (poly + hl) — the pure-vol PnL story.
  realizedCombinedPnlUsdc?: number;
  realizedCombinedPnl24hUsdc?: number;
  // Last-attempt timestamps + risk thresholds for the health panel.
  lastPolyAttemptAtMs?: number | null;
  lastHlAttemptAtMs?: number | null;
  maxPolyPositionUsdc?: number;
  maxOpenPolyPositions?: number;
  polyMinBookDepthShares?: number;
  spreadThreshold?: number;
}

export interface SignalRecord {
  id: string;
  timestampMs: number;
  oracleId: string;
  underlyingAsset: string;
  expiryMs: number;
  strike: number;
  predictDirection: 'up' | 'down';
  predictProb: number;
  predictIv: number;
  polyProb: number;
  polyIv: number;
  spread: number;
  ivSpread: number;
  action: string;
  filterReason?: string;
  notional?: number;
  costUsdc?: number;
}

export interface TradeRecord {
  id: string;
  signalId: string;
  timestampMs: number;
  mode: 'paper' | 'live';
  oracleId: string;
  underlyingAsset: string;
  expiryMs: number;
  strike: number;
  /** 'range' pays when settlement lands in (strike, rangeUpper]. */
  direction: 'up' | 'down' | 'range';
  rangeUpper?: number;
  quantityDusdc: number;
  costPrice: number;
  costUsdc: number;
  txDigest?: string;
  settled: boolean;
  payoutUsdc?: number;
  pnlUsdc?: number;
  // Analytics — captured at execution time for math-validation / calibration.
  msToExpiryAtExec?: number;
  predictProbAtExec?: number;
  polyAskAtExec?: number;
  predictIvAtExec?: number;
  /** Predict-vs-Polymarket spread the bot saw when it pulled the trigger. */
  edgeAtExec?: number;
  // Polymarket execution leg (populated when POLY_EXECUTION_ENABLED).
  polyNetwork?: 'amoy' | 'polygon';
  polyTokenId?: string;
  polyConditionId?: string;
  polySide?: 'buy' | 'sell';
  polyOutcome?: 'yes' | 'no';
  polyOrderId?: string;
  polyFilledShares?: number;
  polyFillPrice?: number;
  polyCostUsdc?: number;
  polyTxHash?: string;
  polyStatus?: 'submitted' | 'filled' | 'failed' | 'partial';
  // Polymarket settlement (populated once UMA resolves the market).
  polySettled?: boolean;
  polySettledAtMs?: number;
  /** 'yes'/'no' = UMA resolution; 'early_exit' = mid-life sell-back
   *  (ratchet or stop — sign of polyPnlUsdc tells which); 'abandoned' =
   *  14-day stale backstop. */
  polySettlementOutcome?: 'yes' | 'no' | 'early_exit' | 'abandoned';
  polyPayoutUsdc?: number;
  polyPnlUsdc?: number;
  polyRedeemTxHash?: string;
  polyRedeemStatus?: 'pending' | 'success' | 'failed';
  // Hyperliquid hedge leg.
  hlAsset?: string;
  hlOrderId?: string;
  hlSize?: number;
  hlSide?: 'long' | 'short';
  hlOpenPrice?: number;
  hlClosePrice?: number;
  hlStatus?: 'open' | 'closed' | 'failed';
  hlPnlUsdc?: number;
  hlFundingPaidUsdc?: number;
  hlClosedAtMs?: number;
  /** Strategy that opened the trade. 'poly_arb' (original cross-venue),
   *  'vol_arb' (standalone HL vol strategy), 'convergence' (near-expiry
   *  Polymarket certainty-discount buyer), or 'divergence_mint' (Predict
   *  favored-side mint at ≥8pp divergence). Defaults to 'poly_arb' on rows
   *  that pre-date the strategy tag (May 2026). */
  strategy?:
    | 'poly_arb'
    | 'vol_arb'
    | 'convergence'
    | 'divergence_mint'
    | 'calibration_harvest'
    | 'fade_spike'
    | 'auto_shadow'
    | 'edge_jump'
    | 'edge_vol';
  /** High-water mark of the poly leg's P&L fraction (trailing ratchet). */
  polyHighWaterFrac?: number;
}

/**
 * Response of `GET /backtest` — the bot replays its own recorded signal
 * stream against recorded oracle settlements, server-side. `data_window`
 * bounds how far back retention lets the replay see.
 */
export interface BacktestSummary {
  threshold: number;
  side: 'predict' | 'flip' | 'favored';
  dedupe: boolean;
  fee: number;
  notional_per_trade: number;
  signals_with_spread: number;
  would_fire: number;
  fire_rate: number;
  settled_trades: number;
  still_open: number;
  wins: number;
  losses: number;
  win_rate: number | null;
  avg_cost_price: number | null;
  total_cost_usdc: number;
  total_pnl_usdc: number;
  roi: number | null;
  data_window: { firstTsIso: string | null; lastTsIso: string | null };
}

/** Response of `GET /range-sim` — the range-ladder vault simulation. */
export interface RangeSimSummary {
  policy: 'sigma' | 'fixed_bps';
  rungs: number;
  width: { z: number | null; bps: number | null };
  fee: number;
  notional_per_rung: number;
  oracles_simulated: number;
  rungs_minted: number;
  total_cost_usdc: number;
  total_payout_usdc: number;
  total_pnl_usdc: number;
  roi: number | null;
  ladder_hit_rate: number | null;
  by_offset: Array<{
    offset: number;
    n: number;
    hits: number;
    hit_rate: number | null;
    avg_fair_price: number | null;
    cost_usdc: number;
    payout_usdc: number;
    pnl_usdc: number;
    roi: number | null;
  }>;
  data_window: { firstTsIso: string | null; lastTsIso: string | null };
}

/** Response of `GET /plp-sim` — PLP yield minus surface-priced crash insurance. */
export interface PlpSimSummary {
  plp: {
    events: number;
    window_days: number | null;
    share_price_first: number | null;
    share_price_last: number | null;
    realized_apy: number | null;
  };
  hedge: {
    z: number;
    coverage_frac: number;
    fee: number;
    oracles_priced: number;
    avg_premium_frac: number | null;
    crash_hits: number;
    crash_hit_rate: number | null;
    avg_cycle_hours: number | null;
    annualized_drag_frac: number | null;
  };
  net_apy: number | null;
  data_window: { firstTsIso: string | null; lastTsIso: string | null };
}

/** Response of `GET /margin-loop` — the three-protocol margin-loop sim. */
export interface MarginLoopSummary {
  strategy: {
    trades: number;
    window_days: number | null;
    roi_per_trade: number | null;
    win_rate: number | null;
    avg_hold_hours: number | null;
    typical_open_exposure_usdc: number | null;
    daily_pnl_usdc: number | null;
    annualized_pnl_usdc: number | null;
    worst_day_pnl_usdc: number | null;
  };
  loop: {
    collateral_usdc: number;
    ltv: number;
    borrowed_usdc: number;
    borrow_apr_assumed: number;
    interest_per_year_usdc: number;
    utilization: number | null;
    levered_net_apy: number | null;
    unlevered_apy: number | null;
  };
  note: string;
  data_window: { firstTsIso: string | null; lastTsIso: string | null };
}

/** Response of `GET /butterfly` — digital-monotonicity violations found on
 *  the fitted SVI surface (butterfly-harvester telemetry). */
export interface ButterflyReport {
  stats: {
    scans: number;
    violations: number;
    tradeable: number;
    bestMarginFrac: number | null;
    lastEventTsMs: number | null;
  };
  recent: Array<{
    tsMs: number;
    oracleId: string;
    expiryMs: number;
    lowerStrike: number;
    higherStrike: number;
    upLower: number;
    upHigher: number;
    marginFrac: number;
    tradeable: boolean;
  }>;
}

/** One quoted-price band of the SVI calibration report. */
export interface CalibrationBucket {
  lo: number;
  hi: number;
  n: number;
  wins: number;
  avg_quoted: number | null;
  realized: number | null;
  /** realized − quoted: positive = surface underconfident in this band. */
  gap_pp: number | null;
}

export interface CalibrationGroup {
  n: number;
  wins: number;
  avg_quoted: number | null;
  realized: number | null;
  gap_pp: number | null;
  buckets: CalibrationBucket[];
}

/** Response of `GET /calibration` — quoted vs realized for Predict's favorite,
 *  measured against recorded oracle settlements (deduped observations). */
export interface CalibrationReport {
  divergence_threshold: number;
  all: CalibrationGroup;
  divergent: CalibrationGroup;
  data_window: { firstTsIso: string | null; lastTsIso: string | null };
}

/** Response of `GET /calibration-v2` — Predict V2's own near-expiry quoted
 *  probabilities vs settlement outcomes, favored-side buckets. Accrues from
 *  the probe recorder (9 strikes per market, markets settle every ~3 min). */
export interface CalibrationV2Report {
  n: number;
  wins: number;
  avg_quoted: number;
  realized: number;
  buckets: Array<{
    lo: number;
    hi: number;
    n: number;
    wins: number;
    avg_quoted: number;
    realized: number;
    gap_pp: number;
  }>;
}

/** Response of `GET /board-comparison` — the protocol's own board quote vs
 *  our surface-derived model price, both resolved against the same
 *  settlements, overall and per tenor slot. */
export interface BoardComparison {
  n: number;
  withBoard: number;
  model: { avg_quoted: number; realized: number; gap_pp: number };
  /** Model stats restricted to the rows that ALSO have a board quote — the
   *  only model number comparable to `board` (same rows, same settlements). */
  modelMatched?: { avg_quoted: number; realized: number; gap_pp: number };
  board: { avg_quoted: number; realized: number; gap_pp: number };
  bySlot: Array<{
    slot: string;
    n: number;
    model_gap_pp: number;
    board_gap_pp: number | null;
    board_minus_model_pp: number | null;
  }>;
}

export interface OracleSummary {
  oracleId: string;
  underlyingAsset: string;
  expiryMs: number;
  minStrike: number;
  tickSize: number;
  status: string;
  settlementPrice?: number;
}

export interface SurfacePoint {
  strike: number;
  /** Log-moneyness ln(K/F). Omitted by older bot versions. */
  k?: number;
  iv: number;
  up: number;
  /** Butterfly-arb density g(k). ≥ 0 ⇒ implied density is non-negative. */
  density?: number;
  butterflyOk?: boolean;
}

export interface SurfaceArbReport {
  butterfly: { ok: boolean; worst: number; worstIndex: number };
  wing: { ok: boolean; bound: number; actual: number; tYears: number };
  calendar?: {
    ok: boolean;
    worstDeficit: number;
    worstK: number;
    longerOracleId: string;
    longerTYears: number;
  };
}

export interface SurfaceHistoryPoint {
  tsMs: number;
  spot: number;
  forward: number;
  a: number;
  b: number;
  rho: number;
  m: number;
  sigma: number;
}

export interface SurfaceHistoryResponse {
  oracleId: string;
  points: SurfaceHistoryPoint[];
}

export interface SurfaceResponse {
  oracleId: string;
  forward: number;
  spot: number;
  expiryMs: number;
  timestampMs: number;
  /** Time-to-expiry in years. Omitted by older bot versions. */
  tYears?: number;
  svi: { a: number; b: number; rho: number; m: number; sigma: number };
  points: SurfacePoint[];
  /** Arbitrage-free diagnostics. Omitted by older bot versions. */
  arb?: SurfaceArbReport;
}

/**
 * Truth-from-chain snapshot for the three operator wallets. Returned by
 * `GET /wallets`. Each block is null when the corresponding venue isn't
 * configured for this bot instance.
 */
/**
 * Vol-arb strategy state. Returned by `GET /strategy/vol-arb/state`.
 * The dashboard's /vol-arb page renders this end to end.
 */
export interface VolArbDecisionLog {
  ts: number;
  action: 'hold' | 'open_long' | 'open_short' | 'close';
  reason: string;
  predictIv: number;
  realizedVol: number;
  ivSpread: number;
  predictUpAtSpot: number;
  acted: boolean;
}

export interface VolArbStateResponse {
  enabled: boolean;
  thresholds: {
    openSpread: number;
    closeSpread: number;
    directionBias: number;
    timeStopMinutes: number;
    minSamples: number;
  };
  caps: {
    perTradeUsdc: number;
    totalUsdc: number;
    dailyLossUsdc: number;
  };
  state: {
    midHistory: Array<{ ts: number; price: number }>;
    lastPredictIv: number | null;
    lastRealizedVol: number | null;
    lastDecision: VolArbDecisionLog | null;
    recentDecisions: VolArbDecisionLog[];
  } | null;
  openPositions: TradeRecord[];
  closedPositions: TradeRecord[];
  openExposureUsdc: number;
  realizedPnl24hUsdc: number;
  realizedPnlUsdc: number;
}

export interface MarginLeverDecision {
  ts: number;
  action: 'hold' | 'open_long' | 'open_short' | 'close';
  reason: string;
  predictUpAtSpot: number;
  biasMagnitude: number;
  spot: number;
}

export interface MarginLeverOpenPosition {
  id: string;
  openedAtMs: number;
  side: 'long' | 'short';
  notionalUsdc: number;
  entryPrice: number;
  openPredictUp: number;
  oracleId: string;
  openReason: string;
}

export interface MarginLeverClosedPosition extends MarginLeverOpenPosition {
  closedAtMs: number;
  exitPrice: number;
  pnlUsdc: number;
  closeReason: string;
}

export interface MarginLeverStateResponse {
  enabled: boolean;
  mode: 'paper';
  thresholds: {
    openBias: number;
    closeBias: number;
    maxHoldMinutes: number;
  };
  caps: {
    perTradeNotionalUsdc: number;
    maxBorrowNotionalUsdc: number;
    dailyLossLimitUsdc: number;
  };
  open: MarginLeverOpenPosition | null;
  closed: MarginLeverClosedPosition[];
  recentDecisions: MarginLeverDecision[];
  lastDecision: MarginLeverDecision | null;
  simulatedPnlUsdc: number;
  simulatedPnl24hUsdc: number;
}

export interface WalletsSnapshot {
  sui: null | {
    address: string;
    managerId: string | null;
    navUsdc: number;
    managerBalanceUsdc: number;
    v2WrapperId?: string | null;
    v2WrapperBalanceUsdc?: number | null;
    /** Operator SUI gas — live mints fail silently without it. */
    gasSui?: number | null;
    managerBalanceAtMs: number | null;
    predictPackageId: string;
    paperTrading: boolean;
    openPositions: Array<{
      tradeId: string;
      oracleId: string;
      strike: number;
      direction: 'up' | 'down';
      quantity: number;
      cost: number;
      txDigest?: string;
    }>;
  };
  polygon: null | {
    address: `0x${string}`;
    signerAddress?: `0x${string}`;
    signatureMode?: 'EOA' | 'POLY_PROXY' | 'POLY_GNOSIS_SAFE' | 'POLY_1271';
    network: 'amoy' | 'polygon';
    pUsdBalance: number;
    polBalance: number;
    balanceAtMs: number;
    executionEnabled: boolean;
    openPositions: Array<{
      tradeId: string;
      conditionId?: string;
      outcome?: 'yes' | 'no';
      tokenId?: string;
      shares?: number;
      fillPrice?: number;
      costUsdc?: number;
      openedAtMs: number;
      polyTxHash?: string;
    }>;
  };
  hyperliquid: null | {
    address: `0x${string}`;
    network: 'mainnet' | 'testnet';
    accountValueUsdc: number;
    withdrawableUsdc: number;
    balanceAtMs: number;
    executionEnabled: boolean;
    ledgerHedges: Array<{
      tradeId: string;
      asset?: string;
      side?: 'long' | 'short';
      size?: number;
      openPrice?: number;
      orderId?: string;
      openedAtMs: number;
    }>;
    chainPositions: null | Array<{
      asset: string;
      side: 'long' | 'short';
      szi: number;
      entryPx: number;
      unrealizedPnlUsd: number;
      cumFundingUsdc: number;
    }>;
  };
}

function makeGet(base: string) {
  return async function get<T>(path: string): Promise<T> {
    if (!base) throw new Error(`API base URL not configured for ${path}`);
    const res = await fetch(`${base}${path}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${res.statusText}`);
    return res.json();
  };
}

/**
 * Build an API client for the given bot base URL. Each route group on the
 * dashboard wires up its own client (testnet predict bot, mainnet polymarket
 * bot, etc.) so a single Next.js deployment can poll multiple bots.
 */
export function createApi(base: string) {
  const get = makeGet(base);
  return {
    /** True when this client has a configured base URL — false for the mainnet
     *  client when NEXT_PUBLIC_SVX_API_MAINNET wasn't set at build time. */
    enabled: !!base,
    base,
    /** `dayStartMs`: the viewer's local midnight, for a calendar "today". */
    status: (dayStartMs?: number) =>
      get<BotStatus>(dayStartMs != null ? `/status?dayStartMs=${Math.floor(dayStartMs)}` : '/status'),
    signals: (limit = 100) => get<SignalRecord[]>(`/signals?limit=${limit}`),
    positionsOpen: () => get<TradeRecord[]>('/positions/open'),
    positionsClosed: (limit = 500) => get<TradeRecord[]>(`/positions/closed?limit=${limit}`),
    positionsClosedPoly: (limit = 500) =>
      get<TradeRecord[]>(`/positions/closed-poly?limit=${limit}`),
    positionsHlOpen: () => get<TradeRecord[]>('/positions/hl-open'),
    wallets: () => get<WalletsSnapshot>('/wallets'),
    volArbState: () => get<VolArbStateResponse>('/strategy/vol-arb/state'),
    oracles: () => get<OracleSummary[]>('/oracles'),
    marginLeverState: () => get<MarginLeverStateResponse>('/strategy/margin-lever/state'),
    backtest: (
      q: {
        threshold?: number;
        maxThreshold?: number;
        maxCost?: number;
        side?: 'predict' | 'flip' | 'favored';
        dedupe?: boolean;
        fee?: number;
      } = {},
    ) =>
      get<BacktestSummary>(
        `/backtest?threshold=${q.threshold ?? 0.08}&side=${q.side ?? 'favored'}&dedupe=${q.dedupe ?? true}&fee=${q.fee ?? 0.02}` +
          (q.maxThreshold != null ? `&maxThreshold=${q.maxThreshold}` : '') +
          (q.maxCost != null ? `&maxCost=${q.maxCost}` : ''),
      ),
    calibration: (threshold = 0.08) =>
      get<CalibrationReport>(`/calibration?threshold=${threshold}`),
    calibrationV2: (sinceMs?: number) =>
      get<CalibrationV2Report>(
        sinceMs != null ? `/calibration-v2?sinceMs=${sinceMs}` : `/calibration-v2`,
      ),
    boardComparison: (sinceMs?: number) =>
      get<BoardComparison>(
        sinceMs != null ? `/board-comparison?sinceMs=${sinceMs}` : `/board-comparison`,
      ),
    butterfly: (limit = 50) => get<ButterflyReport>(`/butterfly?limit=${limit}`),
    rangeSim: (q: { policy?: 'sigma' | 'fixed_bps'; rungs?: number; width?: number } = {}) =>
      get<RangeSimSummary>(
        `/range-sim?policy=${q.policy ?? 'sigma'}&rungs=${q.rungs ?? 5}&width=${q.width ?? 0.5}`,
      ),
    plpSim: (z = 2) => get<PlpSimSummary>(`/plp-sim?z=${z}`),
    marginLoop: (q: { collateral?: number; ltv?: number; borrowApr?: number } = {}) =>
      get<MarginLoopSummary>(
        `/margin-loop?collateral=${q.collateral ?? 100}&ltv=${q.ltv ?? 0.5}&borrowApr=${q.borrowApr ?? 0.1}`,
      ),
    shadowSignals: (sinceMs?: number) =>
      get<ShadowSignalsReport>(`/shadow-signals${sinceMs ? `?sinceMs=${sinceMs}` : ''}`),
    watch: () => get<WatchReport>('/watch'),
    fadeSpikeState: () => get<FadeSpikeState>('/strategy/fade-spike/state'),
    switchboard: () => get<SwitchboardState>('/strategy/switchboard'),
    bankGauge: () => get<BankGauge>('/strategy/bank-gauge'),
    surface: (oracleId: string) => get<SurfaceResponse>(`/surface/${oracleId}`),
    surfaceHistory: (oracleId: string, limit = 200) =>
      get<SurfaceHistoryResponse>(`/surface/${oracleId}/history?limit=${limit}`),
  };
}

export type ApiClient = ReturnType<typeof createApi>;

/** Default — used by every page under `/` (testnet Predict bot). */
export const api = createApi(TESTNET_BASE);

/** Used by every page under `/mainnet/*` (mainnet Polymarket bot). */
export const apiMainnet = createApi(MAINNET_BASE);

/** GET /shadow-signals — every signal scored against settlements (read-only). */
export interface ShadowSignalScore {
  signal: string;
  slot: string;
  n: number;
  hitRate: number;
  noise: number;
  avgCost: number;
  pnlPerContract: number;
}
export interface ShadowSignalsReport {
  network: string;
  decisions: number;
  scores: ShadowSignalScore[];
}

/** GET /strategy/switchboard — green strategies trade, red ones don't. */
export interface SwitchboardState {
  rules: {
    maxCostUsd: number;
    dailyLossLimitUsd: number;
    maxHarvestCostUsd?: number;
    maxLongshotCostUsd?: number;
    longshotMaxCostPerContract?: number;
  };
  live: boolean;
  paused: boolean;
  strategies: Array<{
    key: string;
    signal: string;
    slot: string;
    n: number;
    pnlPerContract: number;
    /** Last up-to-10 shadow results, oldest first (1 won, 0 lost). */
    recent?: number[];
    /** Per `recent` result: 1 when we traded it live. */
    recentCaptured?: number[];
    /** Per `recent` result: when it was known, epoch ms (0 = unknown). */
    recentAtMs?: number[];
    /** Scored only — never trades, even when on. */
    paperOnly?: boolean;
    /** +n wins / −n losses in a row, most recent. */
    streak?: number;
    /** Average profit per contract over the last up-to-20 decisions. */
    recentPnl?: number;
    status: 'on' | 'off';
    sinceMs: number;
  }>;
}

/** GET /strategy/bank-gauge — ledger vs what the strategies expected, and
 *  account-vs-ledger drift (svx-bot ops/bank-gauge.ts). */
export interface BankGauge {
  liveStartMs: number | null;
  ledger: { pnlUsdc: number; settled: number; wins: number; open: number; openCostUsdc: number };
  expected: {
    pnlUsdc: number;
    actualUsdc: number;
    luckUsdc: number;
    sigmaUsdc: number;
    z: number | null;
    trades: number;
  };
  unscored: { trades: number; pnlUsdc: number };
  byStrategy: Array<{ key: string; trades: number; actualUsdc: number; expectedUsdc: number }>;
  series: Array<{ atMs: number; actual: number; expected: number; sigma: number }>;
  bank: {
    balanceUsdc: number | null;
    sinceBaselineUsdc: number | null;
    driftUsdc: number | null;
    baselineAtMs: number | null;
    checkedAtMs: number | null;
  };
}

/** GET /strategy/fade-spike/state — live radar state (read-only). */
export interface FadeHuntMarket {
  marketId: string;
  cadenceSec: number | null;
  expiryMs: number;
  reference: number;
  forward: number;
  forwardVsRef: number;
  boardUp: number;
  farSide: 'up' | 'down';
  farPrice: number;
  farCost: number | null;
  updatedAtMs: number;
}
export interface FadeSpikeState {
  rule: {
    minMoveUsd: number;
    maxFarPrice: number;
    minFarPrice: number;
    lastWindowMs: number;
    noTradeWindowMs: number;
    maxCostUsd: number;
    maxLongshotCostUsd?: number;
    longshotMaxCostPerContract?: number;
    tradeSlots?: string[];
    checkWindowsMs?: Record<string, [number, number]>;
  };
  enabled: boolean;
  liveArmed: boolean;
  liveRequested: boolean;
  paused: boolean;
  pauseReason: string | null;
  hunt: {
    updatedAtMs: number;
    btcMid: number | null;
    basis: number | null;
    mom30s: number | null;
    markets: FadeHuntMarket[];
    upcoming?: Array<{
      marketId: string;
      cadenceSec: number | null;
      expiryMs: number;
      opensAtMs: number | null;
    }>;
  } | null;
  /** Executor checks per market × strategy checkpoint, newest first. */
  evaluations?: Array<{
    marketId: string;
    slot: string;
    atMs: number;
    outcome: 'entered' | 'skipped' | 'no_signal' | 'not_filled' | string;
    detail: string;
    /** Switchboard key the check belongs to (absent on generic fade notes). */
    key?: string;
  }>;
  /** Every strategy the switchboard currently has ON. */
  strategiesOn?: Array<{ key: string; signal: string; slot: string; pnlPerContract: number; n: number }>;
  trades: TradeRecord[];
}

/** GET /watch — running record of watched mainnet wallets. */
export interface WatchedWallet {
  owner: string;
  positions: number;
  lastTradeMs: number | null;
  earlyExitRate: number;
  held: { n: number; wins: number; expectedWins: number; z: number | null };
  cashPnl: number;
  spent: number;
  avgEntryProb: number;
  avgSecondsToExpiryAtEntry: number | null;
}
export interface WatchReport {
  wallets: WatchedWallet[];
}

export function formatUsdc(x: number | undefined | null, places = 2): string {
  if (x == null || !isFinite(x)) return '—';
  return x.toLocaleString(undefined, {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });
}
export function formatPct(x: number | undefined | null, places = 2): string {
  if (x == null || !isFinite(x)) return '—';
  return `${(x * 100).toFixed(places)}%`;
}
export function formatTime(ms: number): string {
  return new Date(ms).toLocaleString();
}
export function formatRelative(ms: number, nowMs = Date.now()): string {
  const sec = Math.round((nowMs - ms) / 1000);
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.round(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h ago`;
  return `${Math.round(sec / 86400)}d ago`;
}
