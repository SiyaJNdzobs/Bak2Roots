import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, validatePasswordStrength } from "@/lib/auth/password";
import { AccountStatus, Role } from "@prisma/client";
import { z } from "zod";

const schema = z.object({
  role:       z.enum(["TOURIST", "GUIDE", "SECURITY", "OPERATOR"]),
  firstName:  z.string().min(1).max(50),
  lastName:   z.string().min(1).max(50),
  email:      z.string().email(),
  phone:      z.string().optional(),
  password:   z.string().min(8).max(128),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid input." },
        { status: 400 },
      );
    }

    const { role, firstName, lastName, email, phone, password } = parsed.data;

    // Password strength check
    const pwError = validatePasswordStrength(password);
    if (pwError) return NextResponse.json({ error: pwError }, { status: 400 });

    // Check duplicate
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    // Find default community (Port Shepstone)
    const community = await prisma.community.findFirst({
      where: { active: true },
    });
    if (!community) {
      return NextResponse.json({ error: "No active community found." }, { status: 500 });
    }

    const hash = await hashPassword(password);

    // New accounts start PENDING until documents verified (guides, security, operators)
    const initialStatus: AccountStatus =
      role === Role.TOURIST ? AccountStatus.ACTIVE : AccountStatus.PENDING;

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash:  hash,
        role:          role as Role,
        status:        initialStatus,
        firstName,
        lastName,
        phone:         phone ?? null,
        mustChangePass:false, // self-registered — they set their own password
        communityId:   community.id,
      },
    });

    // Create linked profile for crew/operator
    if (role === Role.GUIDE || role === Role.SECURITY) {
      await prisma.crewProfile.create({ data: { userId: user.id } });
    }
    if (role === Role.OPERATOR) {
      await prisma.operatorProfile.create({
        data: {
          userId:       user.id,
          communityId:  community.id,
          businessName: `${firstName} ${lastName}`,
        },
      });
    }

    // Log the registration
    await prisma.auditLog.create({
      data: {
        actorId:  user.id,
        action:   "user.registered",
        entity:   "User",
        entityId: user.id,
        ipAddress: req.headers.get("x-forwarded-for") ?? undefined,
      },
    });

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (err) {
    console.error("[register]", err);
    return NextResponse.json({ error: "Server error. Please try again." }, { status: 500 });
  }
}
