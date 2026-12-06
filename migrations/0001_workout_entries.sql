CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE workout_entries (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       text        NOT NULL,
  exercise_name text        NOT NULL,
  exercise_key  text        NOT NULL,
  performed_at  timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workout_entries_user_id_length CHECK (char_length(user_id) BETWEEN 1 AND 128),
  CONSTRAINT workout_entries_exercise_name_length CHECK (char_length(exercise_name) BETWEEN 1 AND 100)
);

CREATE INDEX workout_entries_user_performed_idx
  ON workout_entries (user_id, performed_at DESC, id DESC);

CREATE INDEX workout_entries_user_exercise_performed_idx
  ON workout_entries (user_id, exercise_key, performed_at DESC, id DESC);

CREATE INDEX workout_entries_exercise_key_trgm_idx
  ON workout_entries USING gin (exercise_key gin_trgm_ops);

CREATE TABLE workout_sets (
  entry_id         uuid          NOT NULL REFERENCES workout_entries (id) ON DELETE CASCADE,
  position         smallint      NOT NULL,
  user_id          text          NOT NULL,
  exercise_key     text          NOT NULL,
  performed_at     timestamptz   NOT NULL,
  reps             integer       NOT NULL,
  weight           numeric(10,3) NOT NULL,
  unit             text          NOT NULL,
  weight_kg        numeric(12,4) NOT NULL,
  volume_kg        numeric(16,4) GENERATED ALWAYS AS (reps * weight_kg) STORED,
  estimated_1rm_kg numeric(16,4) GENERATED ALWAYS AS (weight_kg * (1 + reps / 30.0)) STORED,
  PRIMARY KEY (entry_id, position),
  CONSTRAINT workout_sets_reps_positive CHECK (reps > 0),
  CONSTRAINT workout_sets_weight_non_negative CHECK (weight >= 0 AND weight_kg >= 0)
);

CREATE INDEX workout_sets_pr_weight_idx
  ON workout_sets (user_id, exercise_key, weight_kg DESC, performed_at);

CREATE INDEX workout_sets_pr_volume_idx
  ON workout_sets (user_id, exercise_key, volume_kg DESC, performed_at);

CREATE INDEX workout_sets_pr_1rm_idx
  ON workout_sets (user_id, exercise_key, estimated_1rm_kg DESC, performed_at);

CREATE INDEX workout_sets_user_exercise_performed_idx
  ON workout_sets (user_id, exercise_key, performed_at);
