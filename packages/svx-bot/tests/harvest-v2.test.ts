import { describe, expect, it } from 'vitest';
import { decideHarvestV2, paperClipCost, type HarvestV2Gates } from '../src/strategy/harvest-v2.js';
import type { OracleSnapshot } from 'svx-shared/types';

const NOW = 1_785_200_000_000;

const gates: HarvestV2Gates = {
  minTtmMs: 45_000,
  maxTtmMs: 150_000,
  minCostPrice: 0.6,
  maxCostPrice: 0.9,
  targetProb: 0.75,
  maxSnapshotAgeMs: 30_000,
  maxOpen: 10,
  dailyLossLimitDusdc: 20,
};

function snap(over: Partial<OracleSnapshot> = {}): OracleSnapshot {
  return {
    oracleId: 'mkt',
    underlyingAsset: 'BTC',
    expiryMs: NOW + 90_000,
    spot: 64_500,
    forward: 64_500,
    svi: { a: 2e-7, b: 1e-5, rho: -0.5, m: 0, sigma: 0.02 },
    timestampMs: NOW - 3_000,
    isSettled: false,
    ...over,
  };
}

const base = {
  nowMs: NOW,
  hasOpenForMarket: false,
  openStrategyCount: 0,
  dailyStrategyPnlUsdc: 0,
};

describe('harvest-v2 surface-only decision', () => {
  it('enters a favored strike inside the 60-90c band near the target', () => {
    const d = decideHarvestV2({ ...base, snap: snap() }, gates);
    expect(d.enter).toBe(true);
    expect(d.costPrice).toBeGreaterThanOrEqual(0.6);
    expect(d.costPrice).toBeLessThanOrEqual(0.9);
    expect(d.strike).toBeGreaterThan(0);
  });

  it('refuses outside the time window and on stale surfaces', () => {
    expect(
      decideHarvestV2({ ...base, snap: snap({ expiryMs: NOW + 600_000 }) }, gates).enter,
    ).toBe(false);
    expect(
      decideHarvestV2({ ...base, snap: snap({ timestampMs: NOW - 90_000 }) }, gates).enter,
    ).toBe(false);
  });

  it('respects dedupe, max-open and daily loss gates', () => {
    expect(decideHarvestV2({ ...base, snap: snap(), hasOpenForMarket: true }, gates).enter).toBe(
      false,
    );
    expect(decideHarvestV2({ ...base, snap: snap(), openStrategyCount: 10 }, gates).enter).toBe(
      false,
    );
    expect(
      decideHarvestV2({ ...base, snap: snap(), dailyStrategyPnlUsdc: -25 }, gates).enter,
    ).toBe(false);
  });
});

describe('protocol minimum net premium', () => {
  it('refuses candidates whose premium would abort on-chain', () => {
    // min_net_premium = $1.00; a $1 clip at 0.6-0.9 gives $0.60-$0.90 net.
    const d = decideHarvestV2({ ...base, snap: snap() }, { ...gates, quantityDusdc: 1 });
    expect(d.enter).toBe(false);
    expect(d.reason).toBe('no_strike_in_band');
  });

  it('accepts the standard $5 clip, which clears the floor', () => {
    const d = decideHarvestV2({ ...base, snap: snap() }, { ...gates, quantityDusdc: 5 });
    expect(d.enter).toBe(true);
    expect(d.costPrice * 5).toBeGreaterThanOrEqual(1.1);
  });
});

describe('paperClipCost', () => {
  // The relaunched mainnet markets' policy, read off a live market 2026-10-25.
  const fees = {
    baseFee: 204_000_000n,
    minFee: 22_000_000n,
    expiryFeeWindowMs: 60_000n,
    expiryFeeMaxMultiplier: 3_000_000_000n,
    minEntryProbability: 250_000_000n, // 25¢
    maxEntryProbability: 750_000_000n, // 75¢
    inventoryImpactMaxRate: 0n,
    inventoryImpactScale: 1_000_000_000n,
    backingBufferLambda: 310_000_000n,
  } as never;
  const clip = (costPrice: number, direction: 'up' | 'down', withFees = true) =>
    paperClipCost({
      fees: withFees ? fees : undefined,
      expiryMs: NOW + 90_000,
      nowMs: NOW,
      costPrice,
      direction,
      quantity: 5,
    });

  it('books premium plus fee inside the entry band', () => {
    const cost = clip(0.7, 'up')!;
    // base fee × √(p(1−p)) ≈ 9.3¢ a contract on top of the 70¢ premium
    expect(cost / 5).toBeGreaterThan(0.75);
    expect(cost / 5).toBeLessThan(0.85);
  });

  it('refuses a favourite above the band on either side, as the chain does', () => {
    expect(clip(0.77, 'up')).toBeNull();
    expect(clip(0.77, 'down')).toBeNull();
  });

  it('falls back to premium alone when the fee policy is unknown', () => {
    expect(clip(0.77, 'up', false)).toBeCloseTo(3.85, 9);
  });
});
