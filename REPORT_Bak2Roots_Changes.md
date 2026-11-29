# Bak2Roots MVP: build report and changes from the Development Plan

## 1. What was built
A complete, working Bak2Roots marketplace for the Port Shepstone pilot community with the 27 Weskus operators, 5 guides, 5 security officers, 4 admins, 20 drivers and 20 vehicles seeded.

Roles and their screens:
- Public: home with the aerial video slot, two featured packages, how it works, reviews; full catalog in 7 categories; package pages; virtual tour; operator and guide profiles; terms and POPIA notice; offline emergency page.
- Tourist: package planner (guests, days, start date, tap to add, live price, crew pairs, seat and availability checks, day by day view, drafts), 3-step checkout (arrival by air or road, guest names, confirm), Paystack payment, booking page (driver, guide and security contacts, timeline, itinerary, receipt PDF), 48-hour cancellation with refund preview, reviews after the trip, SOS with 5-second countdown and GPS, alerts, profile.
- Guide and security: document upload and verification status, gig board with eligibility reasons, first-to-accept claiming, my gig (itinerary, guests, contacts, I have arrived, share route), drop with replacement, SOS response and incident notes, earnings, reviews and private warnings.
- Operator: bookings with acknowledge, driver and vehicle assignment (transport), fleet and driver management, blocked dates (accommodation), price change requests, earnings, six-month revenue baseline.
- Admin: overview metrics, verification queue (documents, accounts, drivers, vehicles), users (pause, suspend, reactivate, warn, reset password), bookings, gigs, SOS, ledger and payouts, price requests, review moderation, feedback, POPIA requests, email and WhatsApp log, audit log, CSV exports, tour video replace and AI generation, add admins (Master Admin only), run scheduled jobs.

Money rules match the plan exactly: 11% tourist fee, 9% provider fee, crew tiers R4,000 / R8,000 / R15,000 with extra pairs at 75%, 60/40 guide and security split, operators paid 48 hours after booking, crew 24 hours after the tour, 10% kept by operators and accepted crew on cancellation. The plan's worked example (R20,200 transport) gives exactly R27,301.12.

## 2. Security and POPIA
- Passwords hashed with Argon2id; minimum 10 characters with letters and numbers.
- Seeded accounts use random default passwords kept only in the server environment, with forced password change at first login. No hints on the login page.
- Lockout after 5 failed logins for 15 minutes; rate limits on login, sign-up and voice.
- Sessions in httpOnly, secure cookies; sessions end on password change or suspension.
- Role checks on every API request; private documents visible only to the owner and admins, and every admin view is audit logged.
- Phone numbers and addresses encrypted at rest (Fernet).
- Bank details never stored; only a payout recipient code.
- Consent recorded per sign-up with the terms version; POPIA export, correction and anonymisation requests; accounts are never deleted, only anonymised.
- SOS GPS purged after 30 days. No race, background, ID, passport or flight numbers collected.
- Webhooks verified with HMAC SHA-512. All keys in environment settings; .env and the credentials file are git-ignored and never pushed to GitHub.
- Security headers (HSTS, no-sniff, frame deny, no-store on API).

## 3. Changes from the Development Plan
| Plan | Built | Why |
|---|---|---|
| Next.js, Prisma, Supabase Postgres, Cloudflare R2, Upstash, Vercel Cron | React (Vite), FastAPI, MongoDB, Emergent object storage, in-app rate limiter, "Run jobs" button plus a secured /api/cron/run endpoint | You approved the switch; everything runs and deploys here without five outside accounts |
| Live Paystack payments | Paystack code is built (initialize, verify, signed webhook, refunds). It runs SIMULATED right now | The saved PAYSTACK_SECRET_KEY is a public key (pk_test_). Save the sk_test_ key and real Paystack test mode turns on by itself |
| Paystack transfer recipients and transfers | SIMULATED payout recipients and transfers, with the same approval check and retry logic | Real test transfers need real bank codes and a funded Paystack balance |
| Google Maps pins | Location links open in Google Maps | No Maps key was supplied |
| Real WhatsApp and email | Both are built. Email uses Resend with your key; WhatsApp uses the Cloud API with your keys. Every message is logged on the admin Email and WhatsApp log page | The free Resend plan only sends to your own address until a domain is verified |
| Stripe (asked later) | Not added | Stripe does not support South African accounts here; Paystack is the right provider |
| Google sign-in (asked later) | Not added | It would replace the plan's email and password login and seeded admins |
| Real community video | A 10-second AI aerial "drone" video (Kling v3 Pro) fills the 16:9 slot. Admins can replace it with an upload or a new generation, but can never delete it | Your request |
| Extras you asked for | Voice notes on every text box (Whisper), Listen buttons on packages, the tour and itineraries (text to speech), AI package photos (Nano Banana Pro) | Your requests; they also help travellers who read less easily |
| Package 1 items | Langebaan couples itinerary of 6 operators; the total comes from live catalog prices, so it is about R27,690 all in, not exactly R20,200 | The plan doesn't list the package items |
| Demo tourist | One seeded tourist account was added for demos | Makes the demo faster |

## 4. Testing
- Backend: 15 of 15 API tests passed (pricing example, auth lockout, forced password change, sign-up and consent, document privacy, booking, simulated payment, atomic gig claiming, operator assignment, admin actions, POPIA, cancellation).
- Frontend: end to end on desktop and mobile. 2 high bugs were found and fixed (admin lists crashed when switching pages; the mobile planner overflowed). Minor navigation highlight and loading issues were also fixed.
- Regression test: backend/tests/test_t1_iteration1.py
