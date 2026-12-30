import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhookSignature } from "@/lib/payments/paystack";
import { sendEmail, bookingConfirmedHtml, gigAvailableHtml } from "@/lib/email";
import { formatCents, crewNetToGross, operatorShare } from "@/lib/money";
import { BookingStatus, GigStatus, LedgerEntryType, Role } from "@prisma/client";

// Paystack webhooks arrive as POST with x-paystack-signature header
export async function POST(req: NextRequest) {
  const rawBody  = await req.text();
  const signature = req.headers.get("x-paystack-signature") ?? "";

  // Verify signature
  if (!verifyWebhookSignature(rawBody, signature)) {
    console.warn("[webhook] Invalid Paystack signature");
    return new NextResponse("Unauthorized", { status: 401 });
  }

  let event: { event: string; data: Record<string, any> };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Bad JSON", { status: 400 });
  }

  // Store raw event (idempotency)
  const existing = await prisma.paystackEvent.findFirst({
    where: { reference: event.data?.reference ?? "", event: event.event },
  });
  if (existing?.processed) {
    return NextResponse.json({ received: true }); // already handled
  }

  await prisma.paystackEvent.create({
    data: {
      event:     event.event,
      reference: event.data?.reference ?? "",
      payload:   event as any,
      processed: false,
    },
  });

  // Handle charge.success
  if (event.event === "charge.success") {
    await handleChargeSuccess(event.data);
  }

  // Handle transfer.success (payout confirmed)
  if (event.event === "transfer.success") {
    await handleTransferSuccess(event.data);
  }

  // Handle transfer.failed
  if (event.event === "transfer.failed") {
    await handleTransferFailed(event.data);
  }

  return NextResponse.json({ received: true });
}

// ── charge.success ─────────────────────────────────────────────────────────

async function handleChargeSuccess(data: Record<string, any>) {
  const reference = data.reference as string;

  const booking = await prisma.booking.findUnique({
    where:   { reference },
    include: {
      tourist:  { select: { email: true, firstName: true, lastName: true } },
      template: { select: { name: true } },
      items:    { include: { listing: { include: { operator: true } } } },
      community:{ select: { name: true } },
    },
  });

  if (!booking || booking.status !== "PENDING_PAYMENT") return;

  const paystackFees = data.fees as number ?? 0;

  // 1. Update booking to CONFIRMED
  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      status:           BookingStatus.CONFIRMED,
      paystackRef:      reference,
      paystackFeesCents:paystackFees,
    },
  });

  // 2. Write ledger entries
  await prisma.ledgerEntry.create({
    data: {
      bookingId:   booking.id,
      type:        LedgerEntryType.COLLECTION,
      amountCents: booking.totalChargeCents,
    },
  });

  // Operator entries (one per booking item operator, 48h payout)
  const payoutAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
  for (const item of booking.items) {
    const share = operatorShare(item.unitPriceCents * item.quantity);
    await prisma.ledgerEntry.create({
      data: {
        bookingId:    booking.id,
        type:         LedgerEntryType.OPERATOR_PAYOUT,
        amountCents:  -share,
        userId:       item.listing.operator.userId,
        scheduledFor: payoutAt,
      },
    });
  }

  // 3. Create gigs (guide + security) — first-to-accept
  const durationDays = Math.ceil(
    (new Date(booking.endDate).getTime() - new Date(booking.startDate).getTime()) /
    (1000 * 60 * 60 * 24),
  ) || 1;

  const crewTier = await prisma.crewFeeTier.findFirst({
    where: {
      durationDaysMin: { lte: durationDays },
      durationDaysMax: { gte: durationDays },
    },
  });

  if (crewTier) {
    const gigExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h to accept
    const grossFee  = crewNetToGross(crewTier.baseFeeCents);
    const netFee    = crewTier.baseFeeCents;

    for (const role of [Role.GUIDE, Role.SECURITY]) {
      await prisma.gig.create({
        data: {
          bookingId:  booking.id,
          role,
          status:     GigStatus.OPEN,
          feeCents:   grossFee,
          netFeeCents:netFee,
          expiresAt:  gigExpiry,
        },
      });
    }

    // Notify all available crew via email
    const crew = await prisma.user.findMany({
      where: { role: { in: [Role.GUIDE, Role.SECURITY] }, status: "ACTIVE" },
      select:{ email: true, firstName: true, role: true },
    });

    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

    for (const c of crew) {
      await sendEmail({
        to:      c.email,
        subject: `New ${c.role} gig available — ${booking.reference}`,
        html:    gigAvailableHtml({
          crewName:   c.firstName,
          role:       c.role,
          bookingRef: booking.reference,
          startDate:  new Date(booking.startDate).toLocaleDateString("en-ZA"),
          endDate:    new Date(booking.endDate).toLocaleDateString("en-ZA"),
          feeFmt:     formatCents(netFee),
          acceptUrl:  `${appUrl}/${c.role.toLowerCase()}/gigs`,
        }),
      }).catch(console.error); // non-blocking
    }
  }

  // 4. Send confirmation email to tourist
  await sendEmail({
    to:      booking.tourist.email,
    subject: `Booking confirmed — ${booking.reference}`,
    html:    bookingConfirmedHtml({
      touristName:    booking.tourist.firstName,
      reference:      booking.reference,
      packageName:    booking.template?.name ?? "Custom package",
      startDate:      new Date(booking.startDate).toLocaleDateString("en-ZA"),
      endDate:        new Date(booking.endDate).toLocaleDateString("en-ZA"),
      totalFormatted: formatCents(booking.totalChargeCents),
    }),
  }).catch(console.error);

  // 5. Create in-app notification
  await prisma.notification.create({
    data: {
      userId:    booking.touristId,
      bookingId: booking.id,
      channel:   "IN_APP",
      title:     "Booking confirmed!",
      body:      `Your trip ${booking.reference} is confirmed. Your crew will be assigned shortly.`,
      actionUrl: `/tourist/bookings/${booking.id}`,
    },
  });

  // 6. Audit log
  await prisma.auditLog.create({
    data: {
      action:   "booking.confirmed",
      entity:   "Booking",
      entityId: booking.id,
    },
  });

  // 7. Mark event processed
  await prisma.paystackEvent.updateMany({
    where: { reference, event: "charge.success" },
    data:  { processed: true },
  });
}

// ── transfer.success ───────────────────────────────────────────────────────

async function handleTransferSuccess(data: Record<string, any>) {
  const transferCode = data.transfer_code as string;
  await prisma.ledgerEntry.updateMany({
    where: { paystackTransferId: transferCode },
    data:  { payoutStatus: "SENT", processedAt: new Date() },
  });
}

// ── transfer.failed ────────────────────────────────────────────────────────

async function handleTransferFailed(data: Record<string, any>) {
  const transferCode = data.transfer_code as string;
  await prisma.ledgerEntry.updateMany({
    where: { paystackTransferId: transferCode },
    data:  { payoutStatus: "FAILED" },
  });
}

// Needed for Paystack webhook (no CSRF check on this route)
export const runtime = "nodejs";
