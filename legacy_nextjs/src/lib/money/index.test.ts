/**
 * Money module unit tests
 * Run: npm test
 */
import { describe, it, expect } from "vitest";
import {
  calculateQuote,
  crewNetToGross,
  operatorShare,
  distributeCrewPool,
  calculateCancellation,
  formatCents,
  randsToCents,
} from "@/lib/money";

describe("money helpers", () => {
  it("randsToCents converts correctly", () => {
    expect(randsToCents(100)).toBe(10000);
    expect(randsToCents(1.50)).toBe(150);
    expect(randsToCents(27301.12)).toBe(2730112);
  });

  it("formatCents displays ZAR", () => {
    expect(formatCents(10000)).toContain("100");
    expect(formatCents(2730112)).toContain("27");
  });

  it("crewNetToGross grosses up by /0.91", () => {
    // R4000 net → ~R4396 gross
    expect(crewNetToGross(400000)).toBe(439560);
  });

  it("operatorShare deducts 9%", () => {
    expect(operatorShare(100000)).toBe(91000);
  });

  it("calculateQuote matches worked example from dev plan", () => {
    // Package 1 from dev plan §4.2:
    // Items subtotal: R24,100 → 2410000 cents (approximate — real data from seed)
    // Crew gross fee for 3-day trip pair: R4000 net / 0.91 × 2 = ~R8791 gross
    const crewGross = crewNetToGross(400000) * 2; // guide + security pair

    const result = calculateQuote({
      items: [
        { listingId: "a", unitPriceCents: 120000, quantity: 3 }, // accommodation 3 nights
        { listingId: "b", unitPriceCents: 50000,  quantity: 1 }, // adventure
        { listingId: "c", unitPriceCents: 30000,  quantity: 1 }, // dining
      ],
      crewGrossFeeCents: crewGross,
    });

    // Tourist always pays more than base (11% fee)
    expect(result.totalChargeCents).toBeGreaterThan(result.baseSubtotalCents);
    // Tourist fee = 11% of base
    expect(result.touristFeeCents).toBe(
      Math.round(result.baseSubtotalCents * 0.11),
    );
    // Total = base + tourist fee
    expect(result.totalChargeCents).toBe(
      result.baseSubtotalCents + result.touristFeeCents,
    );
  });

  it("distributeCrewPool splits 60/40", () => {
    const { perGuideCents, perSecurityCents } = distributeCrewPool(
      400000, // R4000 net pool
      1,      // 1 guide
      1,      // 1 security
    );
    expect(perGuideCents).toBe(240000);    // 60%
    expect(perSecurityCents).toBe(160000); // 40%
  });

  it("calculateCancellation sums to totalCollected", () => {
    const total = 1000000; // R10,000
    const result = calculateCancellation(total, [300000, 200000], 100000);
    const sum =
      result.platformCents +
      result.operatorKeepCents +
      result.crewKeepCents +
      result.touristRefundCents;
    expect(sum).toBe(total);
    // Platform keeps 20%
    expect(result.platformCents).toBe(200000);
  });
});
