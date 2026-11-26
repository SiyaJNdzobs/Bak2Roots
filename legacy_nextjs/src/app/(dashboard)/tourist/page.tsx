import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/money";
import Link from "next/link";
import { Calendar, MapPin, Clock, ArrowRight, Bell } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "My Trips" };

export default async function TouristDashboard() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");

  const userId = (session.user as any).id as string;

  const [bookings, notifications] = await Promise.all([
    prisma.booking.findMany({
      where:   { touristId: userId },
      orderBy: { createdAt: "desc" },
      take:    10,
      include: {
        community: { select: { name: true } },
        template:  { select: { name: true } },
      },
    }),
    prisma.notification.count({
      where: { userId, readAt: null },
    }),
  ]);

  const statusColour: Record<string, string> = {
    PENDING_PAYMENT: "badge-orange",
    CONFIRMED:       "badge-green",
    IN_PROGRESS:     "badge-blue",
    COMPLETED:       "badge-gray",
    CANCELLED:       "badge-red",
    DISPUTED:        "badge-red",
  };

  return (
    <main className="min-h-screen bg-gray-50">
      {/* Top bar */}
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <span className="font-display font-bold text-brand-600 text-lg">Bak2Roots</span>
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
          Welcome back, {session.user.name?.split(" ")[0]} 👋
        </h1>
        <p className="text-gray-500 text-sm mb-8">Here are your trips and bookings.</p>

        {/* Quick actions */}
        <div className="grid grid-cols-2 gap-4 mb-10">
          <Link href="/catalog" className="card p-5 hover:shadow-md transition group">
            <MapPin className="text-brand-500 mb-2 group-hover:scale-110 transition" size={22} />
            <p className="font-semibold text-sm">Browse packages</p>
            <p className="text-xs text-gray-400 mt-0.5">Find your next adventure</p>
          </Link>
          <Link href="/sos" className="card p-5 hover:shadow-md transition group border-red-100">
            <span className="text-2xl mb-2 block">🆘</span>
            <p className="font-semibold text-sm text-red-600">SOS Alert</p>
            <p className="text-xs text-gray-400 mt-0.5">Send emergency alert to your crew</p>
          </Link>
        </div>

        {/* Bookings */}
        <h2 className="font-semibold mb-4">Your bookings</h2>
        {bookings.length === 0 ? (
          <div className="card p-10 text-center">
            <Calendar className="mx-auto text-gray-300 mb-3" size={40} />
            <p className="text-gray-500 text-sm">No bookings yet.</p>
            <Link href="/catalog" className="btn-primary mt-4 inline-flex items-center gap-2 text-sm">
              Browse packages <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {bookings.map((b) => (
              <div key={b.id} className="card p-5 flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={statusColour[b.status] ?? "badge-gray"}>{b.status.replace("_", " ")}</span>
                    <span className="text-xs text-gray-400">{b.reference}</span>
                  </div>
                  <p className="font-medium text-sm truncate">{b.template?.name ?? "Custom package"}</p>
                  <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                    <MapPin size={10} /> {b.community.name}
                    <Clock size={10} className="ml-2" />
                    {new Date(b.startDate).toLocaleDateString("en-ZA")} –{" "}
                    {new Date(b.endDate).toLocaleDateString("en-ZA")}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-brand-600">{formatCents(b.totalChargeCents)}</p>
                  <Link href={`/tourist/bookings/${b.id}`}
                    className="text-xs text-brand-500 hover:underline mt-1 inline-block">
                    View details →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
