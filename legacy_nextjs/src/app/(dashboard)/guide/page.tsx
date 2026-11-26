import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/money";
import Link from "next/link";
import { Briefcase, Clock, CheckCircle, Bell } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Guide Dashboard" };

export default async function GuideDashboard() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const userId = (session.user as any).id as string;

  const [openGigs, myGigs, notifications] = await Promise.all([
    // Open gigs available to accept
    prisma.gig.findMany({
      where:   { status: "OPEN", role: "GUIDE" },
      orderBy: { createdAt: "desc" },
      take:    5,
      include: { booking: { include: { community: { select: { name: true } }, template: { select: { name: true } } } } },
    }),
    // My accepted/completed gigs
    prisma.gig.findMany({
      where:   { assigneeId: userId },
      orderBy: { createdAt: "desc" },
      take:    10,
      include: { booking: { include: { community: { select: { name: true } } } } },
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);

  const gigColour: Record<string, string> = {
    OPEN:      "badge-orange",
    ACCEPTED:  "badge-green",
    COMPLETED: "badge-gray",
    DROPPED:   "badge-red",
    EXPIRED:   "badge-red",
  };

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <span className="font-display font-bold text-brand-600 text-lg">Bak2Roots · Guide</span>
          <div className="flex items-center gap-4">
            <Link href="/notifications" className="relative text-gray-500 hover:text-brand-600">
              <Bell size={20} />
              {notifications > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center">
                  {notifications}
                </span>
              )}
            </Link>
            <Link href="/api/auth/signout" className="text-sm text-gray-500 hover:text-red-500">Sign out</Link>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 py-8">
        <h1 className="font-display text-2xl font-bold mb-1">
          Guide Dashboard
        </h1>
        <p className="text-gray-500 text-sm mb-8">Accept gigs and manage your tours.</p>

        {/* Open gigs */}
        <h2 className="font-semibold mb-4 flex items-center gap-2">
          <Briefcase size={16} className="text-brand-500" /> Available gigs
        </h2>
        {openGigs.length === 0 ? (
          <div className="card p-8 text-center text-gray-400 mb-8">
            <Clock size={32} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">No open gigs right now. Check back soon.</p>
          </div>
        ) : (
          <div className="space-y-3 mb-10">
            {openGigs.map((gig) => (
              <div key={gig.id} className="card p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-sm">{gig.booking.template?.name ?? "Custom tour"}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{gig.booking.community.name}</p>
                  <p className="text-xs text-gray-400">
                    {new Date(gig.booking.startDate).toLocaleDateString("en-ZA")} –{" "}
                    {new Date(gig.booking.endDate).toLocaleDateString("en-ZA")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-brand-600 text-sm">{formatCents(gig.netFeeCents)}</p>
                  <p className="text-xs text-gray-400">your payout</p>
                  <Link href={`/guide/gigs/${gig.id}`}
                    className="btn-primary text-xs py-1.5 px-3 mt-2 inline-flex">
                    View & accept
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* My gigs */}
        <h2 className="font-semibold mb-4 flex items-center gap-2">
          <CheckCircle size={16} className="text-sage-500" /> My gigs
        </h2>
        {myGigs.length === 0 ? (
          <div className="card p-8 text-center text-gray-400">
            <p className="text-sm">No gigs accepted yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {myGigs.map((gig) => (
              <div key={gig.id} className="card p-4 flex items-center justify-between">
                <div>
                  <span className={`${gigColour[gig.status] ?? "badge-gray"} mb-1`}>{gig.status}</span>
                  <p className="text-sm font-medium">{gig.booking.community.name}</p>
                  <p className="text-xs text-gray-400">{new Date(gig.booking.startDate).toLocaleDateString("en-ZA")}</p>
                </div>
                <p className="font-bold text-brand-600">{formatCents(gig.netFeeCents)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
