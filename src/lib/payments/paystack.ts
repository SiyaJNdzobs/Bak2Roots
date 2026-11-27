/**
 * Paystack integration helpers
 * - initiate checkout (hosted)
 * - verify webhook signature
 * - create transfer recipient
 * - initiate transfer (payout)
 */

import crypto from "crypto";

const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY!;
const BASE            = "https://api.paystack.co";

function headers() {
  return {
    Authorization: `Bearer ${PAYSTACK_SECRET}`,
    "Content-Type": "application/json",
  };
}

/** Verify Paystack webhook HMAC-SHA512 signature */
export function verifyWebhookSignature(payload: string, signature: string): boolean {
  const hash = crypto
    .createHmac("sha512", PAYSTACK_SECRET)
    .update(payload)
    .digest("hex");
  return hash === signature;
}

export interface InitiateCheckoutParams {
  email:        string;
  amountCents:  number;   // in kobo (ZAR cents = kobo for ZAR)
  reference:    string;   // booking reference
  callbackUrl:  string;
  metadata?:    Record<string, unknown>;
}

export async function initiateCheckout(params: InitiateCheckoutParams) {
  const res = await fetch(`${BASE}/transaction/initialize`, {
    method:  "POST",
    headers: headers(),
    body: JSON.stringify({
      email:        params.email,
      amount:       params.amountCents, // Paystack uses kobo for ZAR
      reference:    params.reference,
      callback_url: params.callbackUrl,
      currency:     "ZAR",
      metadata:     params.metadata ?? {},
    }),
  });

  const data = await res.json();
  if (!data.status) throw new Error(data.message ?? "Paystack init failed");
  return data.data as { authorization_url: string; access_code: string; reference: string };
}

export async function verifyTransaction(reference: string) {
  const res  = await fetch(`${BASE}/transaction/verify/${encodeURIComponent(reference)}`, { headers: headers() });
  const data = await res.json();
  if (!data.status) throw new Error(data.message ?? "Verification failed");
  return data.data as {
    status:    string;   // "success" | "failed"
    amount:    number;   // in kobo
    reference: string;
    fees:      number;
  };
}

export async function createTransferRecipient(params: {
  name:          string;
  accountNumber: string;
  bankCode:      string;
}) {
  const res = await fetch(`${BASE}/transferrecipient`, {
    method:  "POST",
    headers: headers(),
    body: JSON.stringify({
      type:           "nuban",
      name:           params.name,
      account_number: params.accountNumber,
      bank_code:      params.bankCode,
      currency:       "ZAR",
    }),
  });
  const data = await res.json();
  if (!data.status) throw new Error(data.message ?? "Recipient creation failed");
  return data.data as { recipient_code: string };
}

export async function initiateTransfer(params: {
  recipientCode: string;
  amountCents:   number;
  reference:     string;
  reason:        string;
}) {
  const res = await fetch(`${BASE}/transfer`, {
    method:  "POST",
    headers: headers(),
    body: JSON.stringify({
      source:         "balance",
      recipient:      params.recipientCode,
      amount:         params.amountCents,
      reference:      params.reference,
      reason:         params.reason,
      currency:       "ZAR",
    }),
  });
  const data = await res.json();
  if (!data.status) throw new Error(data.message ?? "Transfer failed");
  return data.data as { transfer_code: string; status: string };
}
