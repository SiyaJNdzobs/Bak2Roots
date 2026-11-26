"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, ChevronDown } from "lucide-react";

const ROLES = [
  { value: "TOURIST",  label: "Tourist",       desc: "Browse & book community packages" },
  { value: "GUIDE",    label: "Tour Guide",     desc: "Lead tourists through the community" },
  { value: "SECURITY", label: "Security",       desc: "Provide safety for tour groups" },
  { value: "OPERATOR", label: "Operator",       desc: "List your business in the community" },
];

export default function RegisterForm() {
  const router = useRouter();

  const [step,      setStep]      = useState<1 | 2>(1);
  const [role,      setRole]      = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName,  setLastName]  = useState("");
  const [email,     setEmail]     = useState("");
  const [phone,     setPhone]     = useState("");
  const [password,  setPassword]  = useState("");
  const [confirm,   setConfirm]   = useState("");
  const [showPwd,   setShowPwd]   = useState(false);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState<string | null>(null);
  const [agreed,    setAgreed]    = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) { setError("Passwords do not match."); return; }
    if (!agreed) { setError("You must accept the terms to continue."); return; }

    setLoading(true);
    setError(null);

    const res = await fetch("/api/auth/register", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ role, firstName, lastName, email, phone, password }),
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) { setError(data.error ?? "Something went wrong."); return; }

    router.push(`/login?registered=1&email=${encodeURIComponent(email)}`);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {step === 1 && (
        <>
          <p className="text-sm font-medium text-gray-700">I am joining as a…</p>
          <div className="grid grid-cols-1 gap-3">
            {ROLES.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => setRole(r.value)}
                className={`text-left rounded-xl border-2 px-4 py-3 transition ${
                  role === r.value
                    ? "border-brand-500 bg-brand-50"
                    : "border-gray-200 hover:border-gray-300"
                }`}
              >
                <span className="font-medium text-gray-900 text-sm">{r.label}</span>
                <span className="block text-xs text-gray-500 mt-0.5">{r.desc}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!role}
            onClick={() => setStep(2)}
            className="btn-primary w-full"
          >
            Continue
          </button>
        </>
      )}

      {step === 2 && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">First name</label>
              <input required className="input" value={firstName}
                onChange={e => setFirstName(e.target.value)} placeholder="Siya" />
            </div>
            <div>
              <label className="label">Last name</label>
              <input required className="input" value={lastName}
                onChange={e => setLastName(e.target.value)} placeholder="Ndzobondzobo" />
            </div>
          </div>

          <div>
            <label className="label">Email address</label>
            <input required type="email" className="input" value={email}
              onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          </div>

          <div>
            <label className="label">Phone (optional)</label>
            <input type="tel" className="input" value={phone}
              onChange={e => setPhone(e.target.value)} placeholder="+27 60 000 0000" />
          </div>

          <div>
            <label className="label">Password</label>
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
            <label className="label">Confirm password</label>
            <input required type="password" className="input" value={confirm}
              onChange={e => setConfirm(e.target.value)} placeholder="••••••••" />
          </div>

          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-600" />
            <span className="text-sm text-gray-600">
              I have read and agree to the{" "}
              <a href="/terms" target="_blank" className="text-brand-600 underline">
                Bak2Roots Terms & Conditions
              </a>{" "}
              for {ROLES.find(r => r.value === role)?.label}s.
            </span>
          </label>

          <div className="flex gap-3">
            <button type="button" onClick={() => setStep(1)} className="btn-secondary flex-1">
              Back
            </button>
            <button type="submit" disabled={loading} className="btn-primary flex-1">
              {loading ? <><Loader2 size={16} className="animate-spin"/> Creating…</> : "Create account"}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
