import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { AccountStatus, Role } from "@prisma/client";

// Route → allowed roles
const ROLE_ROUTES: Record<string, string[]> = {
  "/tourist":  ["TOURIST"],
  "/guide":    ["GUIDE"],
  "/security": ["SECURITY"],
  "/operator": ["OPERATOR"],
  "/admin":    ["ADMIN"],
};

const AUTH_REQUIRED = ["/profile", "/notifications", "/sos", "/change-password"];
const GUEST_ONLY    = ["/login", "/register", "/forgot-password"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });

  // ── Guest-only routes ────────────────────────────────────────────────────
  if (GUEST_ONLY.some((p) => pathname.startsWith(p))) {
    if (token) {
      return NextResponse.redirect(
        new URL(dashboardFor(token.role as string), request.url),
      );
    }
    return NextResponse.next();
  }

  // ── Role-gated routes ────────────────────────────────────────────────────
  const matchedPrefix = Object.keys(ROLE_ROUTES).find((prefix) =>
    pathname.startsWith(prefix),
  );

  if (matchedPrefix) {
    if (!token) {
      const url = new URL("/login", request.url);
      url.searchParams.set("callbackUrl", pathname);
      return NextResponse.redirect(url);
    }

    if (
      token.status === AccountStatus.PAUSED ||
      token.status === AccountStatus.SUSPENDED
    ) {
      return NextResponse.redirect(new URL("/account-paused", request.url));
    }

    if (token.mustChangePass && !pathname.startsWith("/change-password")) {
      return NextResponse.redirect(new URL("/change-password", request.url));
    }

    const allowed = ROLE_ROUTES[matchedPrefix];
    if (!allowed.includes(token.role as string)) {
      return NextResponse.redirect(
        new URL(dashboardFor(token.role as string), request.url),
      );
    }
  }

  // ── Auth-required routes ──────────────────────────────────────────────────
  if (AUTH_REQUIRED.some((p) => pathname.startsWith(p)) && !token) {
    const url = new URL("/login", request.url);
    url.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

function dashboardFor(role: string): string {
  const map: Record<string, string> = {
    TOURIST:  "/tourist",
    GUIDE:    "/guide",
    SECURITY: "/security",
    OPERATOR: "/operator",
    ADMIN:    "/admin",
  };
  return map[role] ?? "/";
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons|sw.js|manifest.json|api/webhooks|api/auth).*)",
  ],
};
