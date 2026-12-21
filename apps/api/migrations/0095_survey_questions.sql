-- Quick questions: the question bank (M-134, 21 December 2026). Additive only.
-- Short tap-answer questions placed around Matlao guide early product and price decisions
-- and feed the aggregated research reports (owner, 21 December 2026; monetisation doc
-- section 11 "Surveys and questions across Matlao"). Staff run the bank from Admin >
-- Questions: wording, choices, where a question shows, who sees it and an on/off switch.
--   prompt        the question, at most 140 characters
--   choices       2 to 6 tap answers: [{"key":"a","label":"…"}]; keys never change once answered
--   placements    where it may show (see SURVEY_PLACEMENTS in apps/api/src/surveys/surveys.ts)
--   audience      everyone (visitors too), members, businesses (organisation accounts or
--                 members with an active product or service) or visitors (signed out only)
--   sensitive     shown only to members who opted in to sensitive questions
--   show_results  members see the share for each answer once enough people answered
--   active        the on/off switch
CREATE TABLE IF NOT EXISTS survey_questions (
  id uuid PRIMARY KEY,
  prompt text NOT NULL CHECK (length(prompt) BETWEEN 5 AND 140),
  choices jsonb NOT NULL CHECK (jsonb_typeof(choices) = 'array' AND jsonb_array_length(choices) BETWEEN 2 AND 6),
  placements text[] NOT NULL CHECK (cardinality(placements) BETWEEN 1 AND 9),
  audience text NOT NULL DEFAULT 'everyone' CHECK (audience IN ('everyone','members','businesses','visitors')),
  topic text NOT NULL DEFAULT 'general' CHECK (topic ~ '^[a-z]+(_[a-z]+){0,3}$'),
  sensitive boolean NOT NULL DEFAULT false,
  show_results boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 100,
  created_by uuid REFERENCES identities(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS survey_questions_active ON survey_questions USING gin(placements) WHERE active;
