import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { initiateCheckout } from "@/lib/payments/paystack";
import { calculateQuote, crewNetToGross } from "@/lib/money";
import { z } from "zod";
import { nanoid } from "nanoid";

const schema = z.object({
  packageSlug:   z.string(),
  startDate:     z.string(),  // ISO date
  endDate:       z.string(),
  arrivalDetails:z.string().optional(),
  pickupAddress: z.string().optional(),
  guests: z.array(z.object({
    firstName: z.string().min(1),
    lastName:  z.string().min(1),
  })).min(1),
  items: z.array(z.object({
    listingId:      z.string(),
    unitPriceCents: z.number().int().nonnegative(),
    quantity:       z.number().int().positive(),
  })),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Please sign in to book." }, { status: 401 });
  }

  const userId = (session.user as any).id as string;
  const body   = await req.json();
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.errors[0]?.message }, { status: 400 });
  }

  const { packageSlug, startDate, endDate, guests, items, arrivalDetails, pickupAddress } = parsed.data;

  const start = new Date(startDate);
  const end   = new Date(endDate);
  const days  = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) || 1;

  // Get crew tier
  const tier = await prisma.crewFeeTier.findFirst({
    where: { durationDaysMin: { lte: days }, durationDaysMax: { gte: days } },
  });
  if (!tier) return NextResponse.json({ error: "Invalid trip duration." }, { status: 400 });

  const crewGross = crewNetToGross(tier.baseFeeCents) * 2;
  const quote     = calculateQuote({ items, crewGrossFeeCents: crewGross });

  const pkg = await prisma.packageTemplate.findUnique({ where: { slug: packageSlug } });
  if (!pkg) return NextResponse.json({ error: "Package not found." }, { status: 404 });

  const community = await prisma.community.findUnique({ where: { id: pkg.communityId } });
  if (!community) return NextResponse.json({ error: "Community not found." }, { status: 404 });

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  // Generate unique booking reference
  const reference = `B2R-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${nanoid(6).toUpperCase()}`;

  // Create booking in PENDING_PAYMENT
  const booking = await prisma.booking.create({
    data: {
      reference,
      touristId:         userId,
      communityId:       community.id,
      templateId:        pkg.id,
      status:            "PENDING_PAYMENT",
      startDate:         start,
      endDate:           end,
      arrivalDetails:    arrivalDetails ?? null,
      pickupAddress:     pickupAddress  ?? null,
      baseSubtotalCents: quote.baseSubtotalCents,
      touristFeeCents:   quote.touristFeeCents,
      totalChargeCents:  quote.totalChargeCents,
      platformFeeCents:  quote.platformRetainedCents,
      guests: {
        create: guests,
      },
      items: {
        create: items.map((i) => ({
          listingId:          i.listingId,
          dayNumber:          1,
          quantity:           i.quantity,
          unitPriceCents:     i.unitPriceCents,
          totalCents:         i.unitPriceCents * i.quantity,
          operatorShareCents: Math.round(i.unitPriceCents * i.quantity * 0.91),
        })),
      },
    },
  });

  // Initiate Paystack checkout
  const appUrl  = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const checkout = await initiateCheckout({
    email:       user.email,
    amountCents: quote.totalChargeCents,
    reference,
    callbackUrl: `${appUrl}/tourist/bookings/${booking.id}?ref=${reference}`,
    metadata:    { bookingId: booking.id, userId },
  });

  await prisma.auditLog.create({
    data: {
      actorId:  userId,
      action:   "booking.initiated",
      entity:   "Booking",
      entityId: booking.id,
    },
  });

  return NextResponse.json({
    bookingId:        booking.id,
    reference,
    checkoutUrl:      checkout.authorization_url,
    totalChargeCents: quote.totalChargeCents,
  });
}
