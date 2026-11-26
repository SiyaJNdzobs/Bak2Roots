/**
 * Bak2Roots – Database Seed Script
 * Run: npm run db:seed
 *
 * Creates:
 *  - 1 community (Port Shepstone)
 *  - 4 admin users (Master Admin + 3 standard)
 *  - 27 operators across all 7 categories
 *  - 5 guides, 4 security crew
 *  - 20 drivers, 5 vehicles per transport operator
 *  - Crew fee tiers (§4.3 of dev plan)
 *  - 2 package templates with items
 *  - Terms versions for all roles
 *
 * All passwords are forced-change on first login.
 * West Coast demo data per dev plan §15.1.
 */

import { PrismaClient, Role, AdminLevel, AccountStatus, ListingCategory, ListingStatus, DocType } from "@prisma/client";
import { hashPassword } from "../src/lib/auth/password";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱  Seeding Bak2Roots database...");

  const adminPwd    = process.env.SEED_PASSWORD_ADMIN    ?? "Admin2026!";
  const operatorPwd = process.env.SEED_PASSWORD_OPERATOR ?? "Operator123!";
  const guidePwd    = process.env.SEED_PASSWORD_GUIDE    ?? "Guide123!";
  const secPwd      = process.env.SEED_PASSWORD_SECURITY ?? "Security123!";

  // ── Community ──────────────────────────────────────────────────────────────
  const community = await prisma.community.upsert({
    where:  { slug: "port-shepstone" },
    update: {},
    create: {
      name:     "Port Shepstone",
      slug:     "port-shepstone",
      province: "KwaZulu-Natal",
      country:  "ZA",
      active:   true,
    },
  });
  console.log(`  ✓ Community: ${community.name}`);

  // ── Terms versions ─────────────────────────────────────────────────────────
  const roles = [Role.TOURIST, Role.GUIDE, Role.SECURITY, Role.OPERATOR];
  for (const role of roles) {
    await prisma.termsVersion.upsert({
      where:  { role_version: { role, version: "1.0" } },
      update: {},
      create: {
        role,
        version:   "1.0",
        content:   `# Bak2Roots Terms & Conditions – ${role}\n\nVersion 1.0 – November 2026\n\nBy creating an account you agree to these terms.`,
        active:    true,
      },
    });
  }
  console.log("  ✓ Terms versions (all roles)");

  // ── Crew fee tiers (§4.3) ─────────────────────────────────────────────────
  // Net fees: 1-3 days R4000, 4-7 days R8000, 8+ days R15000
  await prisma.crewFeeTier.deleteMany();
  await prisma.crewFeeTier.createMany({
    data: [
      { durationDaysMin: 1, durationDaysMax: 3,   baseFeeCents: 400000  },
      { durationDaysMin: 4, durationDaysMax: 7,   baseFeeCents: 800000  },
      { durationDaysMin: 8, durationDaysMax: 999, baseFeeCents: 1500000 },
    ],
  });
  console.log("  ✓ Crew fee tiers");

  // ── Admins ─────────────────────────────────────────────────────────────────
  const admins = [
    {
      email:      "siyajndzobs@gmail.com",
      firstName:  "Siyabonga José",
      lastName:   "Ndzobondzobo",
      adminLevel: AdminLevel.MASTER,
    },
    {
      email:      "admin2@bak2roots.co.za",
      firstName:  "Nomsa",
      lastName:   "Dlamini",
      adminLevel: AdminLevel.STANDARD,
    },
    {
      email:      "admin3@bak2roots.co.za",
      firstName:  "Thabo",
      lastName:   "Mokoena",
      adminLevel: AdminLevel.STANDARD,
    },
    {
      email:      "admin4@bak2roots.co.za",
      firstName:  "Zanele",
      lastName:   "Khumalo",
      adminLevel: AdminLevel.STANDARD,
    },
  ];

  for (const a of admins) {
    await prisma.user.upsert({
      where:  { email: a.email },
      update: {},
      create: {
        email:         a.email,
        passwordHash:  await hashPassword(adminPwd),
        role:          Role.ADMIN,
        adminLevel:    a.adminLevel,
        status:        AccountStatus.ACTIVE,
        firstName:     a.firstName,
        lastName:      a.lastName,
        mustChangePass:true,
        emailVerified: true,
        communityId:   community.id,
      },
    });
  }
  console.log("  ✓ Admins (4)");

  // ── Operators ──────────────────────────────────────────────────────────────
  // 27 operators: 4 transport, 5 accommodation, 4 adventure, 4 cultural,
  //               4 entertainment, 3 dining, 3 nightlife
  const operatorData = [
    // Transport (4)
    { email: "op.transport1@demo.com", firstName: "Lebo",    lastName: "Sithole",   biz: "Roots Ride Transport",       cat: ListingCategory.TRANSPORT },
    { email: "op.transport2@demo.com", firstName: "Patrick", lastName: "Madlala",   biz: "KZN Community Transfers",    cat: ListingCategory.TRANSPORT },
    { email: "op.transport3@demo.com", firstName: "Samuel",  lastName: "Cele",      biz: "Coastal Express Shuttles",   cat: ListingCategory.TRANSPORT },
    { email: "op.transport4@demo.com", firstName: "Bongani", lastName: "Mthembu",   biz: "Ubuntu Wheels Co-op",        cat: ListingCategory.TRANSPORT },
    // Accommodation (5)
    { email: "op.accom1@demo.com", firstName: "Thandi",  lastName: "Nkosi",     biz: "Umhlaba Guesthouse",         cat: ListingCategory.ACCOMMODATION },
    { email: "op.accom2@demo.com", firstName: "Patricia",lastName: "Buthelezi", biz: "Riverside Homestay",         cat: ListingCategory.ACCOMMODATION },
    { email: "op.accom3@demo.com", firstName: "Sibusiso",lastName: "Zulu",      biz: "Bhekani Lodge",              cat: ListingCategory.ACCOMMODATION },
    { email: "op.accom4@demo.com", firstName: "Nompilo", lastName: "Mhlongo",   biz: "Izandla B&B",                cat: ListingCategory.ACCOMMODATION },
    { email: "op.accom5@demo.com", firstName: "Lungelo", lastName: "Hadebe",    biz: "Thula Sleep Eco Rooms",      cat: ListingCategory.ACCOMMODATION },
    // Adventure (4)
    { email: "op.adv1@demo.com", firstName: "Khulekani",lastName: "Ntuli",     biz: "Wild Coast Adventures",      cat: ListingCategory.ADVENTURE },
    { email: "op.adv2@demo.com", firstName: "Ayanda",   lastName: "Mthethwa", biz: "Zipline & Surf Co.",         cat: ListingCategory.ADVENTURE },
    { email: "op.adv3@demo.com", firstName: "Ntokozo",  lastName: "Shabalala", biz: "Amabele Hiking Trails",      cat: ListingCategory.ADVENTURE },
    { email: "op.adv4@demo.com", firstName: "Mthokozisi",lastName:"Majola",    biz: "Sky Dive Margate",           cat: ListingCategory.ADVENTURE },
    // Cultural (4)
    { email: "op.cult1@demo.com", firstName: "Nokukhanya",lastName:"Dube",     biz: "Zulu Heritage Experiences",  cat: ListingCategory.CULTURAL },
    { email: "op.cult2@demo.com", firstName: "Sibonile", lastName: "Ngcobo",   biz: "Isigqi Craft Village",       cat: ListingCategory.CULTURAL },
    { email: "op.cult3@demo.com", firstName: "Thulani",  lastName: "Mabaso",   biz: "Roots & Rhythm Cultural Hub",cat: ListingCategory.CULTURAL },
    { email: "op.cult4@demo.com", firstName: "Nandi",    lastName: "Khoza",    biz: "Beadwork & Beyond Tours",    cat: ListingCategory.CULTURAL },
    // Entertainment (4)
    { email: "op.ent1@demo.com", firstName: "Lwazi",    lastName: "Msweli",   biz: "Marimba Soul Sessions",      cat: ListingCategory.ENTERTAINMENT },
    { email: "op.ent2@demo.com", firstName: "Phiwayinkosi",lastName:"Hlope",  biz: "Izingoma Community Choir",   cat: ListingCategory.ENTERTAINMENT },
    { email: "op.ent3@demo.com", firstName: "Siphesihle",lastName:"Mkhize",   biz: "Gumboot Dance Academy",      cat: ListingCategory.ENTERTAINMENT },
    { email: "op.ent4@demo.com", firstName: "Bongiwe",  lastName: "Nxumalo",  biz: "Afro Jazz Live",             cat: ListingCategory.ENTERTAINMENT },
    // Dining (3)
    { email: "op.din1@demo.com", firstName: "Nompumelelo",lastName:"Mthiyane",biz: "Mama's Kitchen",             cat: ListingCategory.DINING },
    { email: "op.din2@demo.com", firstName: "Thandeka", lastName: "Mabunda",  biz: "Seafood on the Shore",       cat: ListingCategory.DINING },
    { email: "op.din3@demo.com", firstName: "Siphamandla",lastName:"Zondo",   biz: "Braai & Ubuntu Grill",       cat: ListingCategory.DINING },
    // Nightlife (3)
    { email: "op.night1@demo.com", firstName: "Siyanda",  lastName: "Myeni",    biz: "Roots After Dark Lounge",    cat: ListingCategory.NIGHTLIFE },
    { email: "op.night2@demo.com", firstName: "Tebogo",   lastName: "Dlamini",  biz: "The Village Fire Bar",       cat: ListingCategory.NIGHTLIFE },
    { email: "op.night3@demo.com", firstName: "Zinhle",   lastName: "Madlala",  biz: "Moonlight Social Club",      cat: ListingCategory.NIGHTLIFE },
  ];

  const createdOperators: { userId: string; opId: string; cat: ListingCategory }[] = [];
  for (const op of operatorData) {
    const user = await prisma.user.upsert({
      where:  { email: op.email },
      update: {},
      create: {
        email:         op.email,
        passwordHash:  await hashPassword(operatorPwd),
        role:          Role.OPERATOR,
        status:        AccountStatus.ACTIVE,
        firstName:     op.firstName,
        lastName:      op.lastName,
        mustChangePass:true,
        emailVerified: true,
        communityId:   community.id,
      },
    });
    const profile = await prisma.operatorProfile.upsert({
      where:  { userId: user.id },
      update: {},
      create: {
        userId:       user.id,
        communityId:  community.id,
        businessName: op.biz,
        description:  `${op.biz} offers authentic community-based experiences in Port Shepstone, KwaZulu-Natal.`,
      },
    });
    createdOperators.push({ userId: user.id, opId: profile.id, cat: op.cat });
  }
  console.log(`  ✓ Operators (${operatorData.length})`);

  // ── Listings (1 per operator) ──────────────────────────────────────────────
  const listingPrices: Record<ListingCategory, number> = {
    TRANSPORT:     150000,  // R1 500 flat
    ACCOMMODATION: 80000,   // R800/night
    ADVENTURE:     45000,   // R450/person
    CULTURAL:      30000,   // R300/person
    ENTERTAINMENT: 25000,   // R250/person
    DINING:        35000,   // R350/person
    NIGHTLIFE:     20000,   // R200/person
  };

  for (const op of createdOperators) {
    const slugBase = `listing-${op.opId.slice(-6)}`;
    await prisma.listing.upsert({
      where:  { slug: slugBase },
      update: {},
      create: {
        operatorId:          op.opId,
        category:            op.cat,
        status:              ListingStatus.ACTIVE,
        name:                `${op.cat.charAt(0) + op.cat.slice(1).toLowerCase()} Experience`,
        slug:                slugBase,
        description:         "An authentic community experience offered through Bak2Roots.",
        address:             "Port Shepstone, KwaZulu-Natal, South Africa",
        priceFlatCents:
          op.cat === ListingCategory.TRANSPORT ? listingPrices[op.cat] : undefined,
        pricePerNightCents:
          op.cat === ListingCategory.ACCOMMODATION ? listingPrices[op.cat] : undefined,
        pricePerPersonCents:
          op.cat !== ListingCategory.TRANSPORT && op.cat !== ListingCategory.ACCOMMODATION
            ? listingPrices[op.cat]
            : undefined,
      },
    });
  }
  console.log("  ✓ Listings (1 per operator)");

  // ── Guides (5) ────────────────────────────────────────────────────────────
  const guides = [
    { email: "guide1@demo.com", firstName: "Mandla",   lastName: "Sithole"   },
    { email: "guide2@demo.com", firstName: "Ntokozo",  lastName: "Dube"      },
    { email: "guide3@demo.com", firstName: "Phindile", lastName: "Mthembu"   },
    { email: "guide4@demo.com", firstName: "Sakhile",  lastName: "Zulu"      },
    { email: "guide5@demo.com", firstName: "Lungile",  lastName: "Mhlongo"   },
  ];
  for (const g of guides) {
    const user = await prisma.user.upsert({
      where:  { email: g.email },
      update: {},
      create: {
        email:         g.email,
        passwordHash:  await hashPassword(guidePwd),
        role:          Role.GUIDE,
        status:        AccountStatus.ACTIVE,
        firstName:     g.firstName,
        lastName:      g.lastName,
        mustChangePass:true,
        emailVerified: true,
        communityId:   community.id,
      },
    });
    await prisma.crewProfile.upsert({
      where:  { userId: user.id },
      update: {},
      create: { userId: user.id, bio: "Experienced community tour guide.", languages: ["English", "Zulu"] },
    });
  }
  console.log("  ✓ Guides (5)");

  // ── Security (4) ──────────────────────────────────────────────────────────
  const security = [
    { email: "sec1@demo.com", firstName: "Sibonelo", lastName: "Ngema"   },
    { email: "sec2@demo.com", firstName: "Thamsanqa",lastName: "Msweli"  },
    { email: "sec3@demo.com", firstName: "Nkosinathi",lastName:"Buthelezi"},
    { email: "sec4@demo.com", firstName: "Lwandile", lastName: "Majola"  },
  ];
  for (const s of security) {
    const user = await prisma.user.upsert({
      where:  { email: s.email },
      update: {},
      create: {
        email:         s.email,
        passwordHash:  await hashPassword(secPwd),
        role:          Role.SECURITY,
        status:        AccountStatus.ACTIVE,
        firstName:     s.firstName,
        lastName:      s.lastName,
        mustChangePass:true,
        emailVerified: true,
        communityId:   community.id,
      },
    });
    await prisma.crewProfile.upsert({
      where:  { userId: user.id },
      update: {},
      create: { userId: user.id, bio: "PSIRA-registered security officer.", languages: ["English", "Zulu"] },
    });
  }
  console.log("  ✓ Security crew (4)");

  // ── Drivers & Vehicles (for transport operators) ───────────────────────────
  const transportOps = createdOperators.filter(o => o.cat === ListingCategory.TRANSPORT);
  let driverCount = 0;
  for (const top of transportOps) {
    // 5 vehicles per transport operator
    for (let v = 1; v <= 5; v++) {
      await prisma.vehicle.create({
        data: {
          operatorId: top.opId,
          make:  "Toyota",
          model: "Quantum",
          year:  2022,
          plate: `KZN${top.opId.slice(-3).toUpperCase()}${v}`,
          seats: 15,
          status: AccountStatus.ACTIVE,
        },
      });
    }
    // 5 drivers per transport operator
    const driverNames = [
      ["Sipho","Nkosi"],["Bongani","Cele"],["Musa","Dlamini"],
      ["Lungelo","Mthethwa"],["Thabo","Majola"],
    ];
    for (const [fn, ln] of driverNames) {
      await prisma.driver.create({
        data: {
          operatorId: top.opId,
          firstName:  fn,
          lastName:   ln,
          phone:      `+2760${driverCount.toString().padStart(7,"0")}`,
          status:     AccountStatus.ACTIVE,
        },
      });
      driverCount++;
    }
  }
  console.log(`  ✓ Vehicles (${transportOps.length * 5}) and Drivers (${driverCount})`);

  // ── Package templates ──────────────────────────────────────────────────────
  const pkg1 = await prisma.packageTemplate.upsert({
    where:  { slug: "weekend-community-escape" },
    update: {},
    create: {
      communityId:  community.id,
      name:         "Weekend Community Escape",
      slug:         "weekend-community-escape",
      description:  "A 3-day immersive community experience: accommodation, culture, adventure and dining all included.",
      durationDays: 3,
      active:       true,
    },
  });

  const pkg2 = await prisma.packageTemplate.upsert({
    where:  { slug: "extended-roots-journey" },
    update: {},
    create: {
      communityId:  community.id,
      name:         "Extended Roots Journey",
      slug:         "extended-roots-journey",
      description:  "A 7-day deep-dive into rural community life: full board, guided heritage trails, entertainment and adventure.",
      durationDays: 7,
      active:       true,
    },
  });
  console.log("  ✓ Package templates (2)");

  console.log("\n✅  Seed complete!");
  console.log("   Default passwords (all must be changed on first login):");
  console.log(`   Admin:    ${adminPwd}`);
  console.log(`   Operator: ${operatorPwd}`);
  console.log(`   Guide:    ${guidePwd}`);
  console.log(`   Security: ${secPwd}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
