/**
 * Email driver — swappable between Resend and Brevo.
 * Set EMAIL_PROVIDER="resend" or "brevo" in env.
 * Both providers share the same interface.
 */

export interface EmailPayload {
  to:      string | string[];
  subject: string;
  html:    string;
  text?:   string;
}

async function sendViaResend(payload: EmailPayload): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method:  "POST",
    headers: {
      Authorization:  `Bearer ${process.env.EMAIL_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from:    process.env.EMAIL_FROM ?? "noreply@bak2roots.co.za",
      to:      Array.isArray(payload.to) ? payload.to : [payload.to],
      subject: payload.subject,
      html:    payload.html,
      text:    payload.text,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
}

async function sendViaBrevo(payload: EmailPayload): Promise<void> {
  const toList = (Array.isArray(payload.to) ? payload.to : [payload.to])
    .map((email) => ({ email }));

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method:  "POST",
    headers: {
      "api-key":      process.env.EMAIL_API_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender:      { email: process.env.EMAIL_FROM ?? "noreply@bak2roots.co.za", name: "Bak2Roots" },
      to:          toList,
      subject:     payload.subject,
      htmlContent: payload.html,
      textContent: payload.text,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Brevo error: ${err}`);
  }
}

export async function sendEmail(payload: EmailPayload): Promise<void> {
  const provider = process.env.EMAIL_PROVIDER ?? "resend";

  if (provider === "brevo") {
    await sendViaBrevo(payload);
  } else {
    await sendViaResend(payload);
  }
}

// ── Email templates ────────────────────────────────────────────────────────

export function bookingConfirmedHtml(params: {
  touristName:   string;
  reference:     string;
  packageName:   string;
  startDate:     string;
  endDate:       string;
  totalFormatted:string;
}) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  body { font-family: Arial, sans-serif; color: #1a1a1a; background: #f9f9f9; margin:0; padding:0; }
  .container { max-width: 560px; margin: 32px auto; background: #fff; border-radius: 16px; padding: 32px; }
  .brand { font-size: 22px; font-weight: 700; color: #ee8e1a; margin-bottom: 24px; }
  h1 { font-size: 20px; margin: 0 0 16px; }
  .detail { background: #fef9f0; border-radius: 10px; padding: 16px; margin: 16px 0; }
  .detail p { margin: 4px 0; font-size: 14px; }
  .label { color: #888; }
  .total { font-size: 20px; font-weight: 700; color: #ee8e1a; }
  .footer { font-size: 12px; color: #aaa; margin-top: 32px; }
</style></head>
<body>
<div class="container">
  <div class="brand">Bak2Roots</div>
  <h1>Booking Confirmed ✅</h1>
  <p>Hi ${params.touristName}, your booking is confirmed. Here are your details:</p>
  <div class="detail">
    <p><span class="label">Reference</span><br><strong>${params.reference}</strong></p>
    <p><span class="label">Package</span><br>${params.packageName}</p>
    <p><span class="label">Dates</span><br>${params.startDate} – ${params.endDate}</p>
    <p><span class="label">Total paid</span><br><span class="total">${params.totalFormatted}</span></p>
  </div>
  <p>Your guide and security crew will be in touch. Keep this email — your itinerary PDF is attached.</p>
  <div class="footer">Bak2Roots · Port Shepstone, KwaZulu-Natal · support@bak2roots.co.za</div>
</div>
</body></html>`;
}

export function gigAvailableHtml(params: {
  crewName:    string;
  role:        string;
  bookingRef:  string;
  startDate:   string;
  endDate:     string;
  feeFmt:      string;
  acceptUrl:   string;
}) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  body { font-family: Arial, sans-serif; color: #1a1a1a; background: #f9f9f9; margin:0; padding:0; }
  .container { max-width: 560px; margin: 32px auto; background: #fff; border-radius: 16px; padding: 32px; }
  .brand { font-size: 22px; font-weight: 700; color: #ee8e1a; margin-bottom: 24px; }
  .btn { display:inline-block; background:#ee8e1a; color:#fff; text-decoration:none; padding:12px 24px; border-radius:10px; font-weight:700; margin-top:16px; }
</style></head>
<body>
<div class="container">
  <div class="brand">Bak2Roots</div>
  <h1>New ${params.role} gig available 🎒</h1>
  <p>Hi ${params.crewName}, a new gig is available. First to accept gets it.</p>
  <p><strong>Booking:</strong> ${params.bookingRef}<br>
     <strong>Dates:</strong> ${params.startDate} – ${params.endDate}<br>
     <strong>Your payout:</strong> ${params.feeFmt}</p>
  <a href="${params.acceptUrl}" class="btn">View & Accept Gig</a>
  <p style="font-size:12px;color:#aaa;margin-top:24px;">
    Gigs are first-come, first-served. Log in to accept before it's taken.
  </p>
</div>
</body></html>`;
}

export function sosAlertHtml(params: {
  crewName:    string;
  touristName: string;
  bookingRef:  string;
  message:     string;
  latLng?:     string;
}) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  body { font-family: Arial, sans-serif; color: #1a1a1a; background: #f9f9f9; }
  .container { max-width:560px; margin:32px auto; background:#fff; border-radius:16px; padding:32px; }
  .alert { background:#fef2f2; border:2px solid #fca5a5; border-radius:10px; padding:16px; }
  h1 { color: #dc2626; }
</style></head>
<body>
<div class="container">
  <div class="alert">
    <h1>🆘 SOS ALERT</h1>
    <p><strong>Tourist:</strong> ${params.touristName}</p>
    <p><strong>Booking:</strong> ${params.bookingRef}</p>
    <p><strong>Message:</strong> ${params.message}</p>
    ${params.latLng ? `<p><strong>Location:</strong> <a href="https://maps.google.com/?q=${params.latLng}">View on map</a></p>` : ""}
  </div>
  <p style="margin-top:16px;">Hi ${params.crewName}, call <strong>Police 10111</strong> or <strong>EMS 112</strong> immediately if needed.</p>
</div>
</body></html>`;
}
