-- M-047. A drawn waveform for each processed voice note: up to 200 bar heights from
-- 0 to 100, measured by the worker from the rendered audio. Empty until measured.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS waveform smallint[]
  CHECK (waveform IS NULL OR (cardinality(waveform) BETWEEN 1 AND 200 AND 0 <= ALL(waveform) AND 100 >= ALL(waveform)));
