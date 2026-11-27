import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Account Paused" };

export default function AccountPausedPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="card p-10 max-w-md w-full text-center">
        <div className="w-16 h-16 rounded-2xl bg-orange-100 flex items-center justify-center mx-auto mb-5">
          <AlertTriangle className="text-orange-500" size={28} />
        </div>
        <h1 className="font-display text-xl font-bold mb-3">Account paused</h1>
        <p className="text-gray-500 text-sm leading-relaxed mb-6">
          Your account has been temporarily paused. This usually happens when a
          required document has expired or is pending review. Please check your
          email for instructions, or contact support.
        </p>
        <div className="flex flex-col gap-3">
          <a href="mailto:support@bak2roots.co.za" className="btn-primary">
            Contact support
          </a>
          <Link href="/login" className="btn-secondary">
            Sign in with a different account
          </Link>
        </div>
      </div>
    </main>
  );
}
