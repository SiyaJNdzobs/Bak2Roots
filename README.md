# Bak2Roots

A community-based rural inclusion travel Progressive Web App (PWA) connecting tourists to customizable local tour packages across **Port Shepstone, KwaZulu-Natal** — complete with verified local guides, security officers, operators, live Google Maps routing, and automated split payouts.

**Live App:** https://bak2roots.onrender.com

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend (PWA)** | React 18, React Router 6, Vite 5, Web App Manifest & Service Worker (installable on mobile & desktop) |
| **Backend API** | Python 3.12, FastAPI, Uvicorn, Pydantic v2, ReportLab (receipt & itinerary PDFs), `qrcode` (SVG QR generation) |
| **Database** | MongoDB Atlas (`motor` / `pymongo`) |
| **Security & Auth** | Argon2id password hashing (`argon2-cffi`), JWT HTTP-only cookies (`PyJWT`), Fernet field-level encryption (`cryptography`), POPIA data export & anonymisation workflows |
| **Integrations** | Paystack & Stripe checkout flow, Google Maps Geocoding & Directions, Resend (email), Meta WhatsApp Cloud API (1-to-1 route & safety alerts), Cloudflare R2 / S3 object storage (`boto3`) |
| **Deployment & Jobs** | Single-container Docker service on Render + GitHub Actions scheduled cron (`POST /api/cron/run`) |

---

## Key Capabilities

- **One-Tap Trip Planning & Live Pricing:** Bundle transport, accommodation, adventure, cultural experiences, live entertainment, dining, and nightlife into a single booking with automatic crew pairing and split calculations.
- **Community Safety & Verification:** Document verification for guides, security, and operators; community-boundary address verification via Google Maps; SOS & Distress alerts to crew, admins, and emergency contacts.
- **Informal (Tier 2) Operator Inclusion:** Scannable WhatsApp group QR code at operator sign-up plus privacy-safe route notices (dates, visitor type, estimated stop times, requirements, and full Google Maps route link — with no personal guest details).
- **Branded Trip Documents:** Downloadable Receipt PDF and Full Itinerary & Stop Guide PDF for every confirmed booking.
- **Admin Operations:** Manage communities, verification queues, bookings, finance/payout ledgers, feedback, SOS/Distress logs, POPIA requests, and communication logs.

---

## Team Members

| Name | Discipline | Project Role | GitHub Profile |
| --- | --- | --- | --- |
| **Siyabonga José Ndzobondzobo (Sya)** | Software Development | Software Developer and Master Admin | `[Add GitHub Profile Link]` |
| **Musi** | Cybersecurity | Security & Cybersecurity and Admin | `[Add GitHub Profile Link]` |
| **Reabetswe Ncube** | Tourism | Onboarding Officer and Admin| — |
| **Ngimphiwe Nolwazi Sabela** | Tourism | Compliance Officer and Admin | — |
| **Asathi Mafundityala** | Tourism | Tourism Coordinator and Admin | — |

---

## 6-Month Pilot & Impact Measurement Plan

Bak2Roots will pilot in **Port Shepstone, KwaZulu-Natal** using a structured before-and-after evaluation across participating local operators:

1. **Baseline Collection (6 Months Pre-App):** Gather the prior **6 months** of each participating operator's:
   - **Revenue records** (monthly turnover)
   - **Number of bookings** (completed trips/reservations)
   - **Foot traffic count** (visitor volume where tracked/available)
2. **Active Usage Period (6 Months on Bak2Roots):** Onboard verified Tier 1 and informal Tier 2 operators, process bookings through the platform, and record live booking, payout, and visitor activity data inside Bak2Roots.
3. **Comparison & Evaluation (Post-6 Months):** Compare the same three metrics — **revenue, booking counts, and foot traffic** — against the 6-month baseline to measure economic growth, operator reach, and tourism inclusion impact.

---

## Repository Structure

```text
├── backend/          # FastAPI server, MongoDB models, PDF generator, pricing & routes
├── frontend/         # React + Vite PWA source, manifest, service worker & icons
├── .github/          # Scheduled cron workflow
├── Dockerfile        # Single-service build (frontend dist served by FastAPI)
└── render.yaml       # Render deployment blueprint
```

## License

See [LICENSE](LICENSE).
