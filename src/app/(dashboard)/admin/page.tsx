import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/money";
import Link from "next/link";
import { Users, ShoppingBag, TrendingUp, AlertCircle, FileText, Bell } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Admin Dashboard" };

export default async function AdminDashboard() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");

  const user = session.user as any;
  if (user.role !== "ADMIN") redirect("/");

  const [
    totalUsers, totalBookings, pendingDocs,
    recentBookings, openSos, pendingOperators,
    notifications,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.booking.count(),
    prisma.document.count({ where: { status: "PENDING_REVIEW" } }),
    prisma.booking.findMany({
      orderBy: { createdAt: "desc" },
      take:    10,
      include: { tourist: { select: { firstName: true, lastName: true } }, community: { select: { name: true } } },
    }),
    prisma.sosAlert.count({ where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } } }),
    prisma.user.count({ where: { role: { in: ["OPERATOR", "GUIDE", "SECURITY"] }, status: "PENDING" } }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  // Revenue: sum all COLLECTION ledger entries
  const revenue = await prisma.ledgerEntry.aggregate({
    where:  { type: "COLLECTION" },
    _sum:   { amountCents: true },
  });
  const totalRevenue = revenue._sum.amountCents ?? 0;

  const statusColour: Record<string, string> = {
    PENDING_PAYMENT: "badge-orange",
    CONFIRMED:       "badge-green",
    IN_PROGRESS:     "badge-blue",
    COMPLETED:       "badge-gray",
    CANCELLED:       "badge-red",
  };

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <span className="font-display font-bold text-brand-600 text-lg">
            Bak2Roots · Admin {user.adminLevel === "MASTER" && <span className="badge-orange ml-2">Master</span>}
          </span>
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

      <div className="max-w-6xl mx-auto px-4 py-8">
        <h1 className="font-display text-2xl font-bold mb-1">Admin Dashboard</h1>
        <p className="text-gray-500 text-sm mb-8">Operations overview · Port Shepstone</p>

        {/* Alerts */}
        {(pendingDocs > 0 || openSos > 0 || pendingOperators > 0) && (
          <div className="space-y-3 mb-8">
            {openSos > 0 && (
              <div className="card p-4 bg-red-50 border-red-200 flex items-center gap-3 text-sm">
                <AlertCircle className="text-red-600 shrink-0" size={18} />
                <span className="text-red-700 font-medium">
                  {openSos} open SOS alert{openSos > 1 ? "s" : ""} require attention.{" "}
                  <Link href="/admin/sos" className="underline">View now →</Link>
                </span>
              </div>
            )}
            {pendingDocs > 0 && (
              <div className="card p-4 bg-orange-50 border-orange-100 flex items-center gap-3 text-sm">
                <FileText className="text-orange-500 shrink-0" size={18} />
                <span className="text-orange-700">
                  {pendingDocs} document{pendingDocs > 1 ? "s" : ""} pending review.{" "}
                  <Link href="/admin/documents" className="underline">Review →</Link>
                </span>
              </div>
            )}
            {pendingOperators > 0 && (
              <div className="card p-4 bg-blue-50 border-blue-100 flex items-center gap-3 text-sm">
                <Users className="text-blue-500 shrink-0" size={18} />
                <span className="text-blue-700">
                  {pendingOperators} new operator/crew account{pendingOperators > 1 ? "s" : ""} pending approval.{" "}
                  <Link href="/admin/users" className="underline">Review →</Link>
                </span>
              </div>
            )}
          </div>
        )}

        {/* KPI stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
          {[
            { label: "Total users",     value: totalUsers,              icon: Users,      colour: "text-brand-500" },
            { label: "Total bookings",  value: totalBookings,           icon: ShoppingBag,colour: "text-sage-500"  },
            { label: "Total revenue",   value: formatCents(totalRevenue),icon: TrendingUp, colour: "text-earth-500" },
            { label: "Pending docs",    value: pendingDocs,             icon: FileText,   colour: "text-orange-500"},
          ].map(({ label, value, icon: Icon, colour }) => (
            <div key={label} className="card p-5">
              <Icon className={`${colour} mb-2`} size={20} />
              <p className="text-2xl font-bold">{value}</p>
              <p className="text-xs text-gray-400">{label}</p>
            </div>
          ))}
        </div>

        {/* Admin nav */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-10">
          {[
            { href: "/admin/users",      label: "Users" },
            { href: "/admin/bookings",   label: "Bookings" },
            { href: "/admin/documents",  label: "Documents" },
            { href: "/admin/financials", label: "Financials" },
            { href: "/admin/sos",        label: "SOS Alerts" },
            { href: "/admin/reviews",    label: "Reviews" },
            { href: "/admin/feedback",   label: "App Feedback" },
            { href: "/admin/audit",      label: "Audit Log" },
          ].map(({ href, label }) => (
            <Link key={href} href={href} className="card p-4 text-sm font-medium text-center hover:bg-brand-50 hover:text-brand-600 transition">
              {label}
            </Link>
          ))}
        </div>

        {/* Recent bookings */}
        <h2 className="font-semibold mb-4">Recent bookings</h2>
        <div className="space-y-3">
          {recentBookings.map((b) => (
            <div key={b.id} className="card p-4 flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-0.5">
                  <span className={statusColour[b.status] ?? "badge-gray"}>{b.status.replace("_", " ")}</span>
                  <span className="text-xs text-gray-400">{b.reference}</span>
                </div>
                <p className="text-sm font-medium">
                  {b.tourist.firstName} {b.tourist.lastName} · {b.community.name}
                </p>
                <p className="text-xs text-gray-400">{new Date(b.startDate).toLocaleDateString("en-ZA")}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-brand-600">{formatCents(b.totalChargeCents)}</p>
                <Link href={`/admin/bookings/${b.id}`} className="text-xs text-brand-500 hover:underline">View →</Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
