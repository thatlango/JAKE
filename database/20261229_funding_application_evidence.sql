-- Additive extension to canonical Opportunities. No duplicate pipeline or seed records.
-- Rollback by restoring application code; retain evidence and audit records.
CREATE TABLE IF NOT EXISTS funding_application_evidence (
  opportunity_id TEXT PRIMARY KEY REFERENCES opportunities(id),
  owner_core_id TEXT NOT NULL CHECK(length(owner_core_id) BETWEEN 1 AND 200),
  initiative TEXT NOT NULL DEFAULT '',
  responsible_owner TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','internal_review','ready','submitted_unverified','submitted_verified','under_review','shortlisted','awarded','rejected','withdrawn','missed')),
  submitted_at TIMESTAMPTZ,
  submission_channel TEXT NOT NULL DEFAULT '',
  submission_reference TEXT NOT NULL DEFAULT '',
  receipt_url TEXT NOT NULL DEFAULT '',
  verified_at TIMESTAMPTZ,
  verified_by TEXT NOT NULL DEFAULT '',
  next_action_due TIMESTAMPTZ,
  follow_up_at TIMESTAMPTZ,
  work_item_id TEXT REFERENCES work_items(id) ON DELETE SET NULL,
  version BIGINT NOT NULL DEFAULT 1 CHECK(version>0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT funding_evidence_verification_gate CHECK (
    state NOT IN ('submitted_verified','under_review','shortlisted','awarded','rejected') OR
    (submitted_at IS NOT NULL AND btrim(submission_channel)<>'' AND (btrim(submission_reference)<>'' OR btrim(receipt_url)<>'')
      AND verified_at IS NOT NULL AND btrim(verified_by)<>'')
  )
);
CREATE INDEX IF NOT EXISTS funding_evidence_owner_idx ON funding_application_evidence(owner_core_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS funding_application_evidence_events (
  id BIGSERIAL PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES funding_application_evidence(opportunity_id),
  actor_core_id TEXT NOT NULL CHECK(length(actor_core_id) BETWEEN 1 AND 200),
  old_state TEXT,
  new_state TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('created','updated','work_linked')),
  reason TEXT NOT NULL DEFAULT '',
  changed_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS funding_evidence_events_idx ON funding_application_evidence_events(opportunity_id,recorded_at DESC);
