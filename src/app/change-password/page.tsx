"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, CheckCircle } from "lucide-react";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [current,  setCurrent]  = useState("");
  const [password, setPassword] = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [showPwd,  setShowPwd]  = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);
  const [done,     setDone]     = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) { setError("Passwords do not match."); return; }

    setLoading(true);
    setError(null);

    const res = await fetch("/api/auth/change-password", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ currentPassword: current, newPassword: password }),
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) { setError(data.error ?? "Something went wrong."); return; }

    setDone(true);
    setTimeout(() => router.push("/"), 2000);
  }

  if (done) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 to-earth-50">
        <div className="card p-10 text-center max-w-sm w-full">
          <CheckCircle className="mx-auto text-green-500 mb-4" size={48} />
          <h1 className="text-xl font-semibold">Password updated!</h1>
          <p className="text-sm text-gray-500 mt-2">Redirecting to your dashboard…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-50 to-earth-50 px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <span className="font-display text-3xl font-bold text-brand-600">Bak2Roots</span>
        </div>
        <div className="card p-8">
          <h1 className="text-xl font-semibold mb-2">Set your password</h1>
          <p className="text-sm text-gray-500 mb-6">
            Your account requires a new password before you can continue.
          </p>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-5">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="label">Current / temporary password</label>
              <input required type="password" className="input" value={current}
                onChange={e => setCurrent(e.target.value)} placeholder="••••••••" />
            </div>

            <div>
              <label className="label">New password</label>
              <div className="relative">
                <input required type={showPwd ? "text" : "password"} className="input pr-10"
                  value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
                <button type="button" onClick={() => setShowPwd(!showPwd)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                  {showPwd ? <EyeOff size={16}/> : <Eye size={16}/>}
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                Min 8 chars · uppercase · lowercase · number · special character
              </p>
            </div>

            <div>
              <label className="label">Confirm new password</label>
              <input required type="password" className="input" value={confirm}
                onChange={e => setConfirm(e.target.value)} placeholder="••••••••" />
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? <><Loader2 size={16} className="animate-spin" /> Updating…</> : "Update password"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
