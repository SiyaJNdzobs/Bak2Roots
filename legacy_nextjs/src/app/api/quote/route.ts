import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { calculateQuote, crewNetToGross } from "@/lib/money";
import { z } from "zod";

const schema = z.object({
  packageSlug: z.string(),
  items: z.array(z.object({
    listingId:      z.string(),
    unitPriceCents: z.number().int().nonnegative(),
    quantity:       z.number().int().positive(),
  })),
  durationDays: z.number().int().positive(),
  guideCount:   z.number().int().min(1).default(1),
  securityCount:z.number().int().min(1).default(1),
});

export async function POST(req: NextRequest) {
  try {
    const body   = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input." }, { status: 400 });
    }

    const { items, durationDays, guideCount, securityCount } = parsed.data;

    // Fetch crew fee tier for this duration
    const tier = await prisma.crewFeeTier.findFirst({
      where: { durationDaysMin: { lte: durationDays }, durationDaysMax: { gte: durationDays } },
    });

    if (!tier) {
      return NextResponse.json({ error: "No crew fee tier found for this duration." }, { status: 400 });
    }

    // Base pair = 1 guide + 1 security = 2 × gross fee
    // Extra pairs cost 75% of the first pair
    const basePairGross = crewNetToGross(tier.baseFeeCents) * 2;
    const guidePairs    = Math.ceil(guideCount / 1);
    const secPairs      = Math.ceil(securityCount / 1);
    const extraPairs    = Math.max(0, guidePairs + secPairs - 2);
    const crewGrossFeeCents = basePairGross + Math.round(extraPairs * basePairGross * 0.75);

    const quote = calculateQuote({ items, crewGrossFeeCents });

    return NextResponse.json({
      ...quote,
      crewTierDays:   `${tier.durationDaysMin}–${tier.durationDaysMax}`,
      crewNetFeeCents: tier.baseFeeCents,
      guideCount,
      securityCount,
    });
  } catch (err) {
    console.error("[quote]", err);
    return NextResponse.json({ error: "Server error." }, { status: 500 });
  }
}
