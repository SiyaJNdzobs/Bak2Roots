import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatCents } from "@/lib/money";
import { MapPin, Clock, ArrowRight, Search } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Browse Packages" };

async function getPackages() {
  return prisma.packageTemplate.findMany({
    where:   { active: true },
    orderBy: { createdAt: "asc" },
    include: {
      community: { select: { name: true } },
      items: {
        include: {
          listing: {
            select: { pricePerNightCents: true, pricePerPersonCents: true, priceFlatCents: true, category: true },
          },
        },
      },
    },
  });
}

function estimatePrice(pkg: Awaited<ReturnType<typeof getPackages>>[0]) {
  // Rough base price from items (no crew yet — shown as "from")
  const total = pkg.items.reduce((sum, item) => {
    const p = item.listing.pricePerNightCents
           ?? item.listing.pricePerPersonCents
           ?? item.listing.priceFlatCents
           ?? 0;
    return sum + p;
  }, 0);
  // Add 11% tourist fee
  return Math.round(total * 1.11);
}

export default async function CatalogPage() {
  const packages = await getPackages();

  return (
    <main className="min-h-screen bg-gray-50">
      {/* Nav */}
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="font-display text-xl font-bold text-brand-600">Bak2Roots</Link>
          <div className="flex items-center gap-3">
            <Link href="/login"    className="btn-secondary text-sm py-2 px-4">Sign in</Link>
            <Link href="/register" className="btn-primary  text-sm py-2 px-4">Get started</Link>
          </div>
        </div>
      </nav>

      {/* Header */}
      <section className="bg-white border-b border-gray-100 py-10">
        <div className="max-w-6xl mx-auto px-4">
          <h1 className="font-display text-3xl font-bold mb-2">Community packages</h1>
          <p className="text-gray-500">
            Everything included — guide, security, transport, accommodation and activities.
          </p>
        </div>
      </section>

      {/* Package grid */}
      <section className="max-w-6xl mx-auto px-4 py-10">
        {packages.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <Search size={40} className="mx-auto mb-4 opacity-30" />
            <p>No packages available yet. Check back soon.</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {packages.map((pkg) => {
              const fromPrice = estimatePrice(pkg);
              return (
                <Link
                  key={pkg.id}
                  href={`/packages/${pkg.slug}`}
                  className="card group hover:shadow-md transition-shadow overflow-hidden"
                >
                  {/* Cover image placeholder */}
                  <div className="h-48 bg-gradient-to-br from-brand-400 to-earth-400 relative overflow-hidden">
                    {pkg.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={pkg.coverUrl} alt={pkg.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                    ) : (
                      <div className="absolute inset-0 flex items-end p-4">
                        <span className="text-white/80 text-xs font-medium bg-black/20 rounded-full px-3 py-1">
                          {pkg.community.name}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-5">
                    <h2 className="font-semibold text-gray-900 mb-1 group-hover:text-brand-600 transition">
                      {pkg.name}
                    </h2>
                    <p className="text-sm text-gray-500 line-clamp-2 mb-4">
                      {pkg.description}
                    </p>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3 text-xs text-gray-400">
                        <span className="flex items-center gap-1">
                          <Clock size={12} /> {pkg.durationDays} day{pkg.durationDays !== 1 ? "s" : ""}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin size={12} /> {pkg.community.name}
                        </span>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-gray-400">from</p>
                        <p className="font-bold text-brand-600 text-sm">
                          {fromPrice > 0 ? formatCents(fromPrice) : "Contact us"}
                        </p>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* CTA for operators */}
      <section className="max-w-6xl mx-auto px-4 pb-20 text-center">
        <div className="card p-10 bg-brand-50 border-brand-100">
          <h3 className="font-display text-xl font-bold mb-2">Are you a local operator?</h3>
          <p className="text-gray-600 text-sm mb-6">
            List your business and get booked by tourists visiting your community.
          </p>
          <Link href="/register" className="btn-primary inline-flex items-center gap-2">
            Join as an Operator <ArrowRight size={16} />
          </Link>
        </div>
      </section>
    </main>
  );
}
