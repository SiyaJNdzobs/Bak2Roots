import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatCents, crewNetToGross, calculateQuote } from "@/lib/money";
import TourRouteMap from "@/components/maps/TourRouteMap";
import { geocodeAddress } from "@/lib/geocode";
import { MapPin, Clock, Shield, Users, ArrowRight, CheckCircle } from "lucide-react";
import type { Metadata } from "next";

type Props = { params: { slug: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pkg = await prisma.packageTemplate.findUnique({ where: { slug: params.slug } });
  return { title: pkg?.name ?? "Package" };
}

async function getPackage(slug: string) {
  return prisma.packageTemplate.findUnique({
    where: { slug, active: true },
    include: {
      community: true,
      items: {
        orderBy: [{ dayNumber: "asc" }, { sortOrder: "asc" }],
        include: {
          listing: {
            include: { operator: { include: { user: { select: { firstName: true, lastName: true } } } } },
          },
        },
      },
    },
  });
}

async function getCrewTier(days: number) {
  return prisma.crewFeeTier.findFirst({
    where: { durationDaysMin: { lte: days }, durationDaysMax: { gte: days } },
  });
}

export default async function PackageDetailPage({ params }: Props) {
  const pkg = await getPackage(params.slug);
  if (!pkg) notFound();

  const stops = pkg.items.map((item) => ({
  label: item.listing.name,
  address: item.listing.address ?? '',
  day: item.dayNumber,
}));
  // 1 guide pair + 1 security pair (2 people total for base price)
  const crewTier  = await getCrewTier(pkg.durationDays);
  const crewTier = await getCrewTier(pkg.durationDays);
  const crewGross = crewTier ? crewNetToGross(crewTier.baseFeeCents) * 2 : 0;

  const quote = calculateQuote({
    items: pkg.items.map((i) => ({
      listingId:      i.listingId,
      unitPriceCents: i.listing.pricePerNightCents
                   ?? i.listing.pricePerPersonCents
                   ?? i.listing.priceFlatCents
                   ?? 0,
      quantity: 1,
    })),
    crewGrossFeeCents: crewGross,
  });

  // Group items by day
  const byDay = pkg.items.reduce<Record<number, typeof pkg.items>>((acc, item) => {
    if (!acc[item.dayNumber]) acc[item.dayNumber] = [];
    acc[item.dayNumber].push(item);
    return acc;
  }, {});

  return (
    <main className="min-h-screen bg-gray-50">
      {/* Nav */}
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/catalog" className="font-display text-xl font-bold text-brand-600">← Packages</Link>
          <div className="flex items-center gap-3">
            <Link href="/login"    className="btn-secondary text-sm py-2 px-4">Sign in</Link>
            <Link href="/register" className="btn-primary  text-sm py-2 px-4">Get started</Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="bg-gradient-to-br from-brand-600 to-earth-500 text-white">
        <div className="max-w-6xl mx-auto px-4 py-16">
          <div className="flex items-center gap-2 text-white/70 text-sm mb-4">
            <MapPin size={14} /> {pkg.community.name}, KwaZulu-Natal
            <span className="mx-2">·</span>
            <Clock size={14} /> {pkg.durationDays} day{pkg.durationDays !== 1 ? "s" : ""}
          </div>
          <h1 className="font-display text-4xl font-bold mb-4">{pkg.name}</h1>
          <p className="text-white/90 text-lg max-w-2xl">{pkg.description}</p>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 py-10 grid lg:grid-cols-3 gap-8">
        {/* Left: itinerary */}
        <div className="lg:col-span-2 space-y-8">
          {/* What's included banner */}
          <div className="card p-6 bg-sage-50 border-sage-100">
            <h2 className="font-semibold mb-4 flex items-center gap-2">
              <CheckCircle size={16} className="text-sage-500" /> Everything included
            </h2>
            <div className="grid grid-cols-2 gap-3 text-sm text-gray-600">
              {["Verified tour guide", "PSIRA security officer", "Dedicated transport", "All activities listed below"].map(f => (
                <span key={f} className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-sage-400 shrink-0" /> {f}
                </span>
              ))}
            </div>
          </div>

          {/* Day-by-day */}
          <div>
            <h2 className="font-display text-xl font-bold mb-5">Day-by-day itinerary</h2>
            <div className="space-y-6">
              {Object.entries(byDay).map(([day, items]) => (
                <div key={day} className="card p-6">
                  <h3 className="font-semibold text-brand-600 mb-4">Day {day}</h3>
                  <div className="space-y-4">
                    {items.map((item) => {
                      const price = item.listing.pricePerNightCents
                                 ?? item.listing.pricePerPersonCents
                                 ?? item.listing.priceFlatCents ?? 0;
                      return (
                        <div key={item.id} className="flex justify-between items-start gap-4">
                          <div>
                            <p className="font-medium text-sm">{item.listing.name}</p>
                            <p className="text-xs text-gray-500 mt-0.5">
                              {item.listing.operator.businessName} · {item.listing.category.toLowerCase()}
                            </p>
                          </div>
                          <span className="text-sm font-semibold text-gray-700 shrink-0">
                            {formatCents(price)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Safety */}
          <div className="card p-6">
            <h2 className="font-semibold mb-4 flex items-center gap-2">
              <Shield size={16} className="text-brand-500" /> Safety & support
            </h2>
            <div className="space-y-3 text-sm text-gray-600">
              <p>• A PSIRA-registered security officer is assigned to your group throughout the trip.</p>
              <p>• Your guide carries emergency contacts and community coordination links.</p>
              <p>• The Bak2Roots SOS button sends your location to your crew instantly.</p>
              <p>• Offline mode shows tap-to-call buttons for Police (10111) and EMS (112).</p>
            </div>
          </div>
        </div>

        {/* Right: pricing & book CTA */}
{/* Tour route map */}
<div className="mt-6">
  <TourRouteMap stops={stops.map((item) => ({
    label: item.listing.name,
    address: item.listing.address ?? '',
    day: item.dayNumber,
  }))} />
</div>
{/* End map */}
        <div className="lg:col-span-1">
          <div className="card p-6 sticky top-24">
            <p className="text-xs text-gray-400 mb-1">Total price (1 person)</p>
            <p className="font-display text-3xl font-bold text-brand-600 mb-1">
              {formatCents(quote.totalChargeCents)}
            </p>
            <p className="text-xs text-gray-400 mb-5">Incl. 11% platform fee · VAT excl.</p>

            <div className="space-y-2 text-sm mb-6">
              <div className="flex justify-between text-gray-600">
                <span>Activities & accommodation</span>
                <span>{formatCents(quote.itemsSubtotalCents)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Guide & security</span>
                <span>{formatCents(quote.crewGrossFeeCents)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Platform fee (11%)</span>
                <span>{formatCents(quote.touristFeeCents)}</span>
              </div>
              <div className="border-t border-gray-100 pt-2 flex justify-between font-semibold">
                <span>Total</span>
                <span className="text-brand-600">{formatCents(quote.totalChargeCents)}</span>
              </div>
            </div>

            <Link href={`/register?next=/plan?pkg=${pkg.slug}`} className="btn-primary w-full text-center mb-3">
              Book this package <ArrowRight size={16} />
            </Link>
            <Link href={`/plan?pkg=${pkg.slug}`} className="btn-secondary w-full text-center text-sm">
              Customise itinerary
            </Link>

            <div className="mt-5 pt-5 border-t border-gray-100 space-y-2 text-xs text-gray-400">
              <p className="flex items-center gap-2"><Users size={12} /> Guide + security crew included</p>
              <p className="flex items-center gap-2"><Shield size={12} /> Cancel within 48 hours for a partial refund</p>
              <p className="flex items-center gap-2"><CheckCircle size={12} /> Secure payment via Paystack</p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
