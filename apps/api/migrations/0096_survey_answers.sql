-- Quick questions: answers (M-134, 21 December 2026). Additive only.
-- One row per person and question: a choice, or a skip ("Not now"). Answers are used only
-- in totals: members see shares once RESULTS_FLOOR people answered, staff see counts, and
-- nothing names who answered. They are kept as long as analytics events (63 months, M-125)
-- and deleted with the account.
--   account_id    the signed-in account, or null for a visitor
--   visitor_hash  a visitor's daily hash of address and browser (as analytics_events); null when signed in
--   placement     where it was answered
--   subject_id    the post, ranking or order it followed, when there was one
--   plan, kind, country  the member's plan, account kind and country when they answered,
--                 so answers can be split by group without joining back to the account
CREATE TABLE IF NOT EXISTS survey_answers (
  id uuid PRIMARY KEY,
  question_id uuid NOT NULL REFERENCES survey_questions(id) ON DELETE CASCADE,
  choice text CHECK (choice ~ '^[a-z0-9_]{1,24}$'),
  skipped boolean NOT NULL DEFAULT false,
  account_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
  visitor_hash text CHECK (visitor_hash ~ '^[a-f0-9]{32}$'),
  placement text NOT NULL CHECK (placement ~ '^[a-z_]{2,20}$'),
  subject_id uuid,
  plan text,
  kind text,
  country text CHECK (country ~ '^[A-Z]{2}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (account_id IS NOT NULL OR visitor_hash IS NOT NULL),
  CHECK (skipped = (choice IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS survey_answers_member ON survey_answers(question_id, account_id) WHERE account_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS survey_answers_visitor ON survey_answers(question_id, visitor_hash) WHERE account_id IS NULL;
CREATE INDEX IF NOT EXISTS survey_answers_question ON survey_answers(question_id, choice) WHERE NOT skipped;
CREATE INDEX IF NOT EXISTS survey_answers_time ON survey_answers(created_at);
