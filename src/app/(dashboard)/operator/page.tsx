import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/money";
import Link from "next/link";
import { Package, TrendingUp, AlertCircle, Bell, PlusCircle } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Operator Dashboard" };

export default async function OperatorDashboard() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const userId = (session.user as any).id as string;

  const profile = await prisma.operatorProfile.findUnique({ where: { userId } });
  if (!profile) redirect("/register");

  const [listings, recentBookingItems, documents, notifications] = await Promise.all([
    prisma.listing.findMany({
      where:   { operatorId: profile.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.bookingItem.findMany({
      where:   { listing: { operatorId: profile.id } },
      orderBy: { booking: { createdAt: "desc" } },
      take:    5,
      include: { booking: { select: { reference: true, status: true, startDate: true } }, listing: { select: { name: true } } },
    }),
    prisma.document.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);

  const totalRevenue = recentBookingItems.reduce((s, i) => s + i.operatorShareCents, 0);
  const expiredDocs  = documents.filter(d => d.status === "EXPIRED" || d.status === "REJECTED");

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <span className="font-display font-bold text-brand-600 text-lg">Bak2Roots · Operator</span>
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

      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="font-display text-2xl font-bold">{profile.businessName}</h1>
            <p className="text-gray-500 text-sm mt-0.5">Operator dashboard</p>
          </div>
          <Link href="/operator/listings/new" className="btn-primary inline-flex items-center gap-2 text-sm">
            <PlusCircle size={15} /> Add listing
          </Link>
        </div>

        {/* Alerts */}
        {expiredDocs.length > 0 && (
          <div className="card p-4 bg-red-50 border-red-100 mb-6 flex items-center gap-3 text-sm">
            <AlertCircle className="text-red-500 shrink-0" size={18} />
            <span className="text-red-700">
              {expiredDocs.length} document{expiredDocs.length > 1 ? "s" : ""} expired or rejected.{" "}
              <Link href="/operator/documents" className="underline font-medium">Upload now →</Link>
            </span>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 mb-10">
          <div className="card p-5">
            <Package className="text-brand-500 mb-2" size={20} />
            <p className="text-2xl font-bold">{listings.length}</p>
            <p className="text-xs text-gray-400">Total listings</p>
          </div>
          <div className="card p-5">
            <TrendingUp className="text-sage-500 mb-2" size={20} />
            <p className="text-2xl font-bold">{formatCents(totalRevenue)}</p>
            <p className="text-xs text-gray-400">Recent revenue (after fee)</p>
          </div>
          <div className="card p-5">
            <p className="text-2xl font-bold">{recentBookingItems.length}</p>
            <p className="text-xs text-gray-400">Recent bookings</p>
          </div>
        </div>

        {/* Listings */}
        <h2 className="font-semibold mb-4">My listings</h2>
        {listings.length === 0 ? (
          <div className="card p-10 text-center text-gray-400 mb-8">
            <Package size={32} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm mb-4">No listings yet. Add your first one to appear in the catalog.</p>
            <Link href="/operator/listings/new" className="btn-primary text-sm inline-flex items-center gap-2">
              <PlusCircle size={14} /> Add listing
            </Link>
          </div>
        ) : (
          <div className="space-y-3 mb-10">
            {listings.map((l) => (
              <div key={l.id} className="card p-4 flex items-center justify-between">
                <div>
                  <p className="font-medium text-sm">{l.name}</p>
                  <p className="text-xs text-gray-400 capitalize">{l.category.toLowerCase()} · {l.status.toLowerCase()}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={l.status === "ACTIVE" ? "badge-green" : "badge-orange"}>{l.status}</span>
                  <Link href={`/operator/listings/${l.id}`} className="text-xs text-brand-500 hover:underline">Edit →</Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Recent bookings */}
        <h2 className="font-semibold mb-4">Recent booking activity</h2>
        {recentBookingItems.length === 0 ? (
          <div className="card p-8 text-center text-gray-400">
            <p className="text-sm">No bookings yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {recentBookingItems.map((item) => (
              <div key={item.id} className="card p-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{item.listing.name}</p>
                  <p className="text-xs text-gray-400">{item.booking.reference} · {new Date(item.booking.startDate).toLocaleDateString("en-ZA")}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-brand-600 text-sm">{formatCents(item.operatorShareCents)}</p>
                  <p className="text-xs text-gray-400">your share</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
