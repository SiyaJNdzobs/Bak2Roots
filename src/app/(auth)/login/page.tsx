import Link from "next/link";
import type { Metadata } from "next";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign In" };

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 to-earth-50 px-4">
      <div className="w-full max-w-sm">
        {/* Logo / wordmark */}
        <div className="text-center mb-8">
          <span className="font-display text-3xl font-bold text-brand-600">
            Bak2Roots
          </span>
          <p className="text-sm text-gray-500 mt-1">
            Community rural travel
          </p>
        </div>

        <div className="card p-8">
          <h1 className="text-xl font-semibold text-gray-900 mb-6">
            Sign in to your account
          </h1>
          <LoginForm />
        </div>

        <p className="text-center text-sm text-gray-500 mt-6">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="text-brand-600 font-medium hover:underline">
            Sign up
          </Link>
        </p>
        <p className="text-center text-sm text-gray-500 mt-2">
          <Link href="/forgot-password" className="text-gray-400 hover:text-brand-600">
            Forgot password?
          </Link>
        </p>

        {/* Public browse link */}
        <p className="text-center text-sm text-gray-400 mt-6">
          Just browsing?{" "}
          <Link href="/catalog" className="text-brand-500 hover:underline">
            View packages →
          </Link>
        </p>
      </div>
    </main>
  );
}
