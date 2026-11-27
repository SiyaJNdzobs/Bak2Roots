import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { initiateTransfer } from "@/lib/payments/paystack";
import { LedgerEntryType } from "@prisma/client";

/**
 * Payout cron — called every 15 minutes by GitHub Actions.
 * Processes ledger entries where:
 *  - payoutStatus = PENDING
 *  - scheduledFor <= now
 *  - user has a Paystack recipient code
 *
 * Protected by CRON_SECRET header.
 */
export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-cron-secret");
  if (secret !== process.env.CRON_SECRET) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const now = new Date();

  // Fetch due entries
  const dueEntries = await prisma.ledgerEntry.findMany({
    where: {
      payoutStatus: "PENDING",
      scheduledFor: { lte: now },
      userId:       { not: null },
      amountCents:  { lt: 0 }, // negative = payout
    },
    include: {
      user: { select: { firstName: true, lastName: true, email: true } },
      booking: { select: { reference: true } },
    },
    take: 50, // process max 50 per run
  });

  const results = { processed: 0, failed: 0, skipped: 0 };

  for (const entry of dueEntries) {
    // Get recipient code
    const recipient = await prisma.payoutRecipient.findUnique({
      where: { userId: entry.userId! },
    });

    if (!recipient) {
      results.skipped++;
      continue;
    }

    const transferRef = `${entry.booking.reference}-${entry.type}-${entry.id.slice(-6)}`;
    const amount      = Math.abs(entry.amountCents);

    try {
      await prisma.ledgerEntry.update({
        where: { id: entry.id },
        data:  { payoutStatus: "QUEUED" },
      });

      const transfer = await initiateTransfer({
        recipientCode: recipient.recipientCode,
        amountCents:   amount,
        reference:     transferRef,
        reason:        `Bak2Roots payout — ${entry.booking.reference}`,
      });

      await prisma.ledgerEntry.update({
        where: { id: entry.id },
        data: {
          payoutStatus:       "SENT",
          paystackTransferId: transfer.transfer_code,
          processedAt:        new Date(),
        },
      });

      results.processed++;
    } catch (err) {
      console.error(`[cron/payout] Failed for entry ${entry.id}:`, err);

      await prisma.ledgerEntry.update({
        where: { id: entry.id },
        data:  { payoutStatus: "FAILED" },
      });

      results.failed++;
    }
  }

  // Purge SOS GPS data older than 30 days (privacy requirement)
  await prisma.sosAlert.updateMany({
    where: {
      latLng:    { not: null },
      createdAt: { lte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    },
    data: { latLng: null },
  });

  return NextResponse.json({ ...results, timestamp: now.toISOString() });
}
