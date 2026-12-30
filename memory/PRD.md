# Bak2Roots PRD (living)
Original: finish the Bak2Roots MVP from the 70-page Development Plan (community tourism marketplace, Port Shepstone pilot, Weskus operators). User approved the switch to React (Vite) + FastAPI + MongoDB. No icons or emojis, distinctive design, tour video replaceable but not deletable, full security and POPIA.
Personas: Tourist, Guide, Security, Operator, Admin (Master and Standard).
Architecture: backend/{server,core,pricing,seed,media,routes_public,routes_booking,routes_work}.py; frontend/src/{App.jsx,api.js,styles.css,pages/*}. Object storage for documents and media; fal (Kling v3 Pro video, Nano Banana Pro image); whisper-1 and tts-1 through the Universal Key; Resend and WhatsApp drivers; Paystack real when the sk_ key is valid, otherwise SIMULATED.
Implemented (Nov 2026): every role flow in the plan, money rules, ledger and payouts job, SOS, reviews, POPIA, audit, CSV, AI media, voice.
Backlog: P0 save a valid Paystack sk_test key; P1 real Paystack transfers and recipients, Google Maps pins, verified Resend domain; P2 multi-community, analytics charts, push notifications.
Report: /app/REPORT_Bak2Roots_Changes.md
