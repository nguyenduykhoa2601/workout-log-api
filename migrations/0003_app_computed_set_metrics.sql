ALTER TABLE workout_sets ALTER COLUMN volume_kg DROP EXPRESSION;
ALTER TABLE workout_sets ALTER COLUMN estimated_1rm_kg DROP EXPRESSION;

ALTER TABLE workout_sets ALTER COLUMN volume_kg SET NOT NULL;
ALTER TABLE workout_sets ALTER COLUMN estimated_1rm_kg SET NOT NULL;

ALTER TABLE workout_sets
  ADD CONSTRAINT workout_sets_metrics_non_negative CHECK (volume_kg >= 0 AND estimated_1rm_kg >= 0);
