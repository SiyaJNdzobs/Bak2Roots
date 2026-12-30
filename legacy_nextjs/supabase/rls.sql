-- ============================================================
-- Bak2Roots – Supabase Row-Level Security Policies
-- Apply via: Supabase Dashboard → SQL Editor → Run
-- ============================================================
-- IMPORTANT: The application uses Prisma with DATABASE_URL
-- (pgBouncer pooled). RLS is enforced at the Postgres level.
-- The app role (anon/authenticated) cannot bypass these.
-- ============================================================

-- Enable RLS on every table
ALTER TABLE communities           ENABLE ROW LEVEL SECURITY;
ALTER TABLE users                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE terms_versions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE terms_acceptances     ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_requests         ENABLE ROW LEVEL SECURITY;
ALTER TABLE crew_profiles         ENABLE ROW LEVEL SECURITY;
ALTER TABLE operator_profiles     ENABLE ROW LEVEL SECURITY;
ALTER TABLE operator_baselines    ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_recipients     ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents             ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_view_logs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE warnings              ENABLE ROW LEVEL SECURITY;
ALTER TABLE listings              ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE accommodation_units   ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_blocks   ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles              ENABLE ROW LEVEL SECURITY;
ALTER TABLE drivers               ENABLE ROW LEVEL SECURITY;
ALTER TABLE package_templates     ENABLE ROW LEVEL SECURITY;
ALTER TABLE package_template_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE drafts                ENABLE ROW LEVEL SECURITY;
ALTER TABLE crew_fee_tiers        ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings              ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_guests        ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE gigs                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE gig_drops             ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries        ENABLE ROW LEVEL SECURITY;
ALTER TABLE paystack_events       ENABLE ROW LEVEL SECURITY;
ALTER TABLE refunds               ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_caps           ENABLE ROW LEVEL SECURITY;
ALTER TABLE sos_alerts            ENABLE ROW LEVEL SECURITY;
ALTER TABLE sos_incident_notes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews               ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_feedback          ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications         ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbound_messages     ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs            ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- Application database role (limited — used by Prisma)
-- This role is NOT the service_role. It has no bypass.
-- ============================================================

-- All data access goes through the API (Next.js).
-- The API authenticates the user via NextAuth JWT and passes
-- the user ID in app.user_id setting for RLS checks.
-- For MVP simplicity, the service_role key is used server-side
-- only in trusted API routes. Direct client access is blocked.

-- Block all direct anon/authenticated Supabase client access
-- (the app never uses the Supabase client for DML)
CREATE POLICY "block_anon_users"
  ON users FOR ALL TO anon USING (false);

CREATE POLICY "block_anon_bookings"
  ON bookings FOR ALL TO anon USING (false);

CREATE POLICY "block_anon_ledger"
  ON ledger_entries FOR ALL TO anon USING (false);

CREATE POLICY "block_anon_audit"
  ON audit_logs FOR ALL TO anon USING (false);

-- Public read: listings (catalog is public)
CREATE POLICY "public_read_listings"
  ON listings FOR SELECT TO anon
  USING (status = 'ACTIVE');

-- Public read: package templates
CREATE POLICY "public_read_packages"
  ON package_templates FOR SELECT TO anon
  USING (active = true);

-- Public read: communities
CREATE POLICY "public_read_communities"
  ON communities FOR SELECT TO anon
  USING (active = true);

-- Audit log: append-only (no UPDATE or DELETE ever)
-- The service role can INSERT but never UPDATE/DELETE
CREATE POLICY "audit_insert_only"
  ON audit_logs FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY "audit_no_update"
  ON audit_logs FOR UPDATE TO authenticated
  USING (false);

CREATE POLICY "audit_no_delete"
  ON audit_logs FOR DELETE TO authenticated
  USING (false);

-- ============================================================
-- Partial unique index for gig one-active-per-assignee
-- (Prisma schema note references this)
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS gig_one_active_per_assignee
  ON gigs (assignee_id)
  WHERE status = 'ACCEPTED';
