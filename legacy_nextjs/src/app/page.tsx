import Link from "next/link";
import { MapPin, Shield, Star, ArrowRight, Users, Package } from "lucide-react";
import { prisma } from "@/lib/prisma";

async function getStats() {
  const [packages, operators] = await Promise.all([
    prisma.packageTemplate.count({ where: { active: true } }),
    prisma.operatorProfile.count(),
  ]);
  return { packages, operators };
}

export default async function HomePage() {
  const stats = await getStats();

  return (
    <main className="min-h-screen bg-white">
      {/* ── Nav ─────────────────────────────────────────────── */}
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <span className="font-display text-xl font-bold text-brand-600">Bak2Roots</span>
          <div className="flex items-center gap-3">
            <Link href="/catalog" className="text-sm text-gray-600 hover:text-brand-600 transition">
              Browse packages
            </Link>
            <Link href="/login" className="btn-secondary text-sm py-2 px-4">Sign in</Link>
            <Link href="/register" className="btn-primary text-sm py-2 px-4">Get started</Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative bg-gradient-to-br from-brand-600 via-brand-500 to-earth-500 text-white overflow-hidden">
        <div className="absolute inset-0 bg-black/20" />
        <div className="relative max-w-6xl mx-auto px-4 py-28 md:py-40">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 bg-white/20 rounded-full px-4 py-1.5 text-sm mb-6">
              <MapPin size={14} />
              Port Shepstone, KwaZulu-Natal
            </div>
            <h1 className="font-display text-4xl md:text-6xl font-bold leading-tight mb-6">
              Go back to your roots.
            </h1>
            <p className="text-lg md:text-xl text-white/90 mb-10 leading-relaxed">
              One booking. One payment. A verified guide, security, accommodation,
              transport, food and adventure — all from the community.
            </p>
            <div className="flex flex-wrap gap-4">
              <Link href="/catalog" className="bg-white text-brand-600 font-semibold px-6 py-3 rounded-xl hover:bg-brand-50 transition inline-flex items-center gap-2">
                Browse packages <ArrowRight size={16} />
              </Link>
              <Link href="/register" className="border-2 border-white text-white font-semibold px-6 py-3 rounded-xl hover:bg-white/10 transition">
                Join the community
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── Stats strip ──────────────────────────────────────── */}
      <section className="bg-earth-50 border-y border-earth-100">
        <div className="max-w-6xl mx-auto px-4 py-8 grid grid-cols-3 gap-6 text-center">
          <div>
            <p className="font-display text-3xl font-bold text-brand-600">{stats.packages}+</p>
            <p className="text-sm text-gray-500 mt-1">Curated packages</p>
          </div>
          <div>
            <p className="font-display text-3xl font-bold text-brand-600">{stats.operators}+</p>
            <p className="text-sm text-gray-500 mt-1">Local operators</p>
          </div>
          <div>
            <p className="font-display text-3xl font-bold text-brand-600">1</p>
            <p className="text-sm text-gray-500 mt-1">Booking, everything included</p>
          </div>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-4 py-20">
        <h2 className="font-display text-3xl font-bold text-center mb-4">How it works</h2>
        <p className="text-center text-gray-500 mb-14 max-w-xl mx-auto">
          No complicated bookings. No chasing multiple operators. Just one seamless community experience.
        </p>
        <div className="grid md:grid-cols-3 gap-8">
          {[
            { icon: Package,  title: "1. Pick a package",    desc: "Browse community packages and customise your day-by-day itinerary with the interactive planner." },
            { icon: Shield,   title: "2. Pay once",          desc: "One secure Paystack payment covers everything — accommodation, transport, guide, security and activities." },
            { icon: Users,    title: "3. We handle the rest",desc: "Your verified guide and security crew are assigned. Operators are paid. You just show up and enjoy." },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="card p-8 text-center animate-fade-in">
              <div className="w-14 h-14 rounded-2xl bg-brand-50 flex items-center justify-center mx-auto mb-5">
                <Icon className="text-brand-500" size={24} />
              </div>
              <h3 className="font-semibold text-lg mb-3">{title}</h3>
              <p className="text-gray-500 text-sm leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Trust ────────────────────────────────────────────── */}
      <section className="bg-sage-50 py-20">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="font-display text-3xl font-bold text-center mb-14">
            Built for safety, trust and community
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { title: "Verified operators", desc: "Every listing is reviewed. Business documents and certifications checked before activation." },
              { title: "Dedicated guide & security", desc: "Every booking includes a PSIRA-registered security officer and an experienced guide, pair-assigned." },
              { title: "SOS protection",    desc: "In an emergency, one tap sends your location to your crew. Offline mode shows tap-to-call buttons." },
              { title: "Fair pay, every time", desc: "Operators receive payouts within 48 hours. Guides and security are paid 24 hours after the tour ends." },
            ].map(({ title, desc }) => (
              <div key={title} className="bg-white rounded-2xl p-6 border border-sage-100">
                <Star className="text-sage-500 mb-3" size={20} />
                <h3 className="font-semibold text-sm mb-2">{title}</h3>
                <p className="text-xs text-gray-500 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-4 py-20 text-center">
        <h2 className="font-display text-3xl font-bold mb-4">
          Ready to explore rural South Africa?
        </h2>
        <p className="text-gray-500 mb-8">
          No download needed. Works on any device.
        </p>
        <Link href="/catalog" className="btn-primary text-base px-8 py-3 inline-flex items-center gap-2">
          View all packages <ArrowRight size={16} />
        </Link>
      </section>

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className="border-t border-gray-100 py-10 text-center text-sm text-gray-400">
        <p className="font-display font-semibold text-gray-600 mb-2">Bak2Roots</p>
        <p>Rural Rise · Dept. of Tourism Hackathon 2026 · Port Shepstone, KwaZulu-Natal</p>
        <div className="flex justify-center gap-6 mt-4">
          <Link href="/catalog" className="hover:text-brand-500 transition">Packages</Link>
          <Link href="/register" className="hover:text-brand-500 transition">Join</Link>
          <Link href="/login"    className="hover:text-brand-500 transition">Sign in</Link>
        </div>
      </footer>
    </main>
  );
}
