UPDATE workout_entries
SET exercise_key = lower(btrim(regexp_replace(
  regexp_replace(normalize(exercise_name, NFKC), '[' || chr(173) || chr(8203) || chr(8204) || chr(8205) || chr(8288) || chr(65279) || ']', '', 'g'),
  '[[:space:]_-]+', ' ', 'g'
)));

UPDATE workout_sets s
SET exercise_key = e.exercise_key
FROM workout_entries e
WHERE s.entry_id = e.id AND s.exercise_key <> e.exercise_key;
