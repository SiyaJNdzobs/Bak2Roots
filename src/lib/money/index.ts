/**
 * Bak2Roots Money Module
 *
 * ALL monetary values are stored and computed as INTEGER CENTS.
 * Never use floating-point arithmetic for money.
 *
 * Fee structure (option C from dev plan §4.2):
 *  - Tourist fee:   11% added ON TOP of the base subtotal
 *  - Operator fee:   9% deducted FROM the operator listed price
 *  - Crew fee:       9% deducted FROM the crew gross listed price
 *  - Crew gross-up:  listed price = net fee / 0.91  → crew receives exact flat fee
 *  - Crew pool split: 60% guides, 40% security, divided equally within each group
 *
 * Payout timing:
 *  - Operators: 48 hours after booking confirmed
 *  - Guides & Security: 24 hours after tour end date
 *
 * Cancellation (within 48h only):
 *  - Platform keeps 20% of total collected
 *  - Each operator keeps 10% of their share
 *  - Accepted crew keeps 10% of their share
 *  - Tourist refunded the rest
 */

/** Convert ZAR rands (float) to integer cents – use ONLY for input parsing */
export function randsToCents(rands: number): number {
  return Math.round(rands * 100);
}

/** Format integer cents to a ZAR display string e.g. "R 1,234.56" */
export function formatCents(cents: number): string {
  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

/** Platform fee rate charged TO the tourist (on top of base) */
export const TOURIST_FEE_RATE = 0.11;

/** Platform fee rate deducted FROM operators / crew share */
export const PLATFORM_DEDUCTION_RATE = 0.09;

/** Crew pool: 60% to guides pool, 40% to security pool */
export const CREW_GUIDE_SHARE = 0.6;
export const CREW_SECURITY_SHARE = 0.4;

/**
 * Gross-up a crew net fee to arrive at the listed price.
 * crew receives net; tourist sees gross.
 * gross = net / (1 - PLATFORM_DEDUCTION_RATE) = net / 0.91
 */
export function crewNetToGross(netCents: number): number {
  return Math.round(netCents / (1 - PLATFORM_DEDUCTION_RATE));
}

/**
 * Calculate the operator share after platform deduction.
 * operatorShare = listedPrice × (1 - 0.09)
 */
export function operatorShare(listedPriceCents: number): number {
  return Math.round(listedPriceCents * (1 - PLATFORM_DEDUCTION_RATE));
}

export interface QuoteInput {
  items: Array<{
    listingId: string;
    unitPriceCents: number;
    quantity: number;
  }>;
  crewGrossFeeCents: number; // total gross crew fee (guides + security)
}

export interface QuoteResult {
  itemsSubtotalCents: number;      // sum of item prices
  crewGrossFeeCents: number;       // passed through
  baseSubtotalCents: number;       // items + crew (what platform collects before tourist fee)
  touristFeeCents: number;         // 11% of baseSubtotal
  totalChargeCents: number;        // what tourist pays
  platformRetainedCents: number;   // platform's gross revenue
  operatorPayoutsTotalCents: number;
  crewPayoutsTotalCents: number;
}

export function calculateQuote(input: QuoteInput): QuoteResult {
  const itemsSubtotalCents = input.items.reduce(
    (sum, i) => sum + i.unitPriceCents * i.quantity,
    0,
  );

  const baseSubtotalCents = itemsSubtotalCents + input.crewGrossFeeCents;

  // Tourist pays 11% on top
  const touristFeeCents = Math.round(baseSubtotalCents * TOURIST_FEE_RATE);
  const totalChargeCents = baseSubtotalCents + touristFeeCents;

  // Platform retains 9% from operators + 9% from crew + 11% tourist fee
  const operatorDeductionCents = Math.round(
    itemsSubtotalCents * PLATFORM_DEDUCTION_RATE,
  );
  const crewDeductionCents = Math.round(
    input.crewGrossFeeCents * PLATFORM_DEDUCTION_RATE,
  );
  const platformRetainedCents =
    operatorDeductionCents + crewDeductionCents + touristFeeCents;

  const operatorPayoutsTotalCents = itemsSubtotalCents - operatorDeductionCents;
  const crewPayoutsTotalCents = input.crewGrossFeeCents - crewDeductionCents;

  return {
    itemsSubtotalCents,
    crewGrossFeeCents: input.crewGrossFeeCents,
    baseSubtotalCents,
    touristFeeCents,
    totalChargeCents,
    platformRetainedCents,
    operatorPayoutsTotalCents,
    crewPayoutsTotalCents,
  };
}

/**
 * Distribute crew pool to individual crew members.
 * 60% of crewPoolCents → split equally among guideCount
 * 40% of crewPoolCents → split equally among securityCount
 */
export function distributeCrewPool(
  crewNetCents: number,
  guideCount: number,
  securityCount: number,
): { perGuideCents: number; perSecurityCents: number } {
  const guidePoolCents = Math.round(crewNetCents * CREW_GUIDE_SHARE);
  const securityPoolCents = crewNetCents - guidePoolCents; // remainder avoids rounding drift

  return {
    perGuideCents: guideCount > 0 ? Math.floor(guidePoolCents / guideCount) : 0,
    perSecurityCents:
      securityCount > 0 ? Math.floor(securityPoolCents / securityCount) : 0,
  };
}

/**
 * Cancellation fee split (within 48h of booking only).
 * Platform keeps 20% of totalCollected.
 * Operator keeps 10% of their original share.
 * Accepted crew keeps 10% of their share.
 * Tourist gets the rest.
 */
export interface CancellationSplit {
  platformCents: number;
  operatorKeepCents: number; // per operator (multiply by count)
  crewKeepCents: number;     // total crew retained
  touristRefundCents: number;
}

export function calculateCancellation(
  totalCollectedCents: number,
  operatorSharesCents: number[],  // each operator's original share
  crewNetCents: number,
): CancellationSplit {
  const platformCents = Math.round(totalCollectedCents * 0.2);
  const operatorKeepCents = operatorSharesCents.reduce(
    (sum, s) => sum + Math.round(s * 0.1),
    0,
  );
  const crewKeepCents = Math.round(crewNetCents * 0.1);
  const touristRefundCents =
    totalCollectedCents - platformCents - operatorKeepCents - crewKeepCents;

  return { platformCents, operatorKeepCents, crewKeepCents, touristRefundCents };
}
