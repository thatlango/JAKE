CREATE TABLE IF NOT EXISTS private_email_followups (
    owner_id TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL,
    due_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    PRIMARY KEY (owner_id,id)
);
CREATE INDEX IF NOT EXISTS private_email_followups_open_idx
ON private_email_followups(owner_id,due_at) WHERE completed_at IS NULL;
