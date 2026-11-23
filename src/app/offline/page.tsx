import { WifiOff, Phone } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "You're offline" };

// This page is served by the service worker when offline
export default function OfflinePage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-sm w-full text-center">
        <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-5">
          <WifiOff className="text-gray-400" size={28} />
        </div>
        <h1 className="font-display text-xl font-bold mb-3">You&apos;re offline</h1>
        <p className="text-gray-500 text-sm leading-relaxed mb-8">
          No internet connection. Your itinerary and emergency contacts are
          available below — no connection needed.
        </p>

        {/* Emergency tap-to-call buttons — rendered offline from cache */}
        <div className="card p-6 text-left mb-4">
          <h2 className="font-semibold text-sm mb-4 flex items-center gap-2">
            <Phone size={14} className="text-red-500" /> Emergency contacts
          </h2>
          <div className="space-y-3">
            <a href="tel:10111" className="btn-danger w-full text-sm">
              🚔  Police — 10111
            </a>
            <a href="tel:10177" className="btn-danger w-full text-sm">
              🚑  Ambulance — 10177
            </a>
            <a href="tel:112" className="btn-danger w-full text-sm">
              🆘  Emergency — 112
            </a>
          </div>
        </div>

        <p className="text-xs text-gray-400">
          Your booked guide and security contacts are in your itinerary, cached on this device.
        </p>
      </div>
    </main>
  );
}
