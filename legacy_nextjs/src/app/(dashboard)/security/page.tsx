import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/money";
import Link from "next/link";
import { Shield, Briefcase, CheckCircle, Bell } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Security Dashboard" };

export default async function SecurityDashboard() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const userId = (session.user as any).id as string;

  const [openGigs, myGigs, notifications] = await Promise.all([
    prisma.gig.findMany({
      where:   { status: "OPEN", role: "SECURITY" },
      orderBy: { createdAt: "desc" },
      take:    5,
      include: { booking: { include: { community: { select: { name: true } }, template: { select: { name: true } } } } },
    }),
    prisma.gig.findMany({
      where:   { assigneeId: userId },
      orderBy: { createdAt: "desc" },
      take:    10,
      include: { booking: { include: { community: { select: { name: true } } } } },
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <span className="font-display font-bold text-brand-600 text-lg">Bak2Roots · Security</span>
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
        <h1 className="font-display text-2xl font-bold mb-1">Security Dashboard</h1>
        <p className="text-gray-500 text-sm mb-8">Accept gigs and keep your group safe.</p>

        <div className="card p-4 bg-red-50 border-red-100 mb-8 text-sm flex items-center gap-3">
          <Shield className="text-red-500 shrink-0" size={18} />
          <span className="text-red-700">If you receive an SOS, call police on <strong>10111</strong> or EMS on <strong>112</strong> immediately.</span>
        </div>

        <h2 className="font-semibold mb-4 flex items-center gap-2">
          <Briefcase size={16} className="text-brand-500" /> Available gigs
        </h2>
        {openGigs.length === 0 ? (
          <div className="card p-8 text-center text-gray-400 mb-8">
            <p className="text-sm">No open security gigs right now.</p>
          </div>
        ) : (
          <div className="space-y-3 mb-10">
            {openGigs.map((gig) => (
              <div key={gig.id} className="card p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-sm">{gig.booking.template?.name ?? "Custom tour"}</p>
                  <p className="text-xs text-gray-400">{gig.booking.community.name}</p>
                  <p className="text-xs text-gray-400">
                    {new Date(gig.booking.startDate).toLocaleDateString("en-ZA")} –{" "}
                    {new Date(gig.booking.endDate).toLocaleDateString("en-ZA")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-brand-600">{formatCents(gig.netFeeCents)}</p>
                  <Link href={`/security/gigs/${gig.id}`} className="btn-primary text-xs py-1.5 px-3 mt-2 inline-flex">
                    View & accept
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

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
