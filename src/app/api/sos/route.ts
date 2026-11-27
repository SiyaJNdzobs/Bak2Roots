import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendEmail, sosAlertHtml } from "@/lib/email";
import { z } from "zod";

const schema = z.object({
  bookingId: z.string(),
  message:   z.string().optional(),
  latLng:    z.string().optional(), // "lat,lng"
});

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorised." }, { status: 401 });
  }

  const userId = (session.user as any).id as string;
  const body   = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input." }, { status: 400 });
  }

  const { bookingId, message, latLng } = parsed.data;

  const booking = await prisma.booking.findUnique({
    where:   { id: bookingId, touristId: userId },
    include: {
      tourist: { select: { firstName: true, lastName: true, email: true } },
      gigs: {
        where:   { status: "ACCEPTED" },
        include: { assignee: { select: { email: true, firstName: true, role: true } } },
      },
    },
  });

  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  // Create SOS alert
  const sos = await prisma.sosAlert.create({
    data: {
      bookingId,
      creatorId: userId,
      status:    "OPEN",
      message:   message ?? "SOS triggered.",
      latLng:    latLng ?? null,
    },
  });

  // Notify assigned guide and security via email
  const touristName = `${booking.tourist.firstName} ${booking.tourist.lastName}`;
  const assignees   = booking.gigs.map((g) => g.assignee).filter(Boolean);

  for (const crew of assignees) {
    if (!crew) continue;
    await sendEmail({
      to:      crew.email,
      subject: `🆘 SOS ALERT — ${booking.reference}`,
      html:    sosAlertHtml({
        crewName:    crew.firstName,
        touristName,
        bookingRef:  booking.reference,
        message:     message ?? "SOS triggered by tourist.",
        latLng,
      }),
    }).catch(console.error);
  }

  // Also notify all admins
  const admins = await prisma.user.findMany({
    where:  { role: "ADMIN", status: "ACTIVE" },
    select: { email: true, firstName: true },
  });

  for (const admin of admins) {
    await sendEmail({
      to:      admin.email,
      subject: `🆘 SOS ALERT — ${booking.reference}`,
      html:    sosAlertHtml({
        crewName:    admin.firstName,
        touristName,
        bookingRef:  booking.reference,
        message:     message ?? "SOS triggered by tourist.",
        latLng,
      }),
    }).catch(console.error);
  }

  await prisma.auditLog.create({
    data: {
      actorId:  userId,
      action:   "sos.triggered",
      entity:   "SosAlert",
      entityId: sos.id,
      ipAddress:req.headers.get("x-forwarded-for") ?? undefined,
    },
  });

  return NextResponse.json({ sosId: sos.id, notified: assignees.length + admins.length });
}
