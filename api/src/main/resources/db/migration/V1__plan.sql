-- A plan is always read, validated and saved as a whole, so its input is one document.
CREATE TABLE plan (
    id          uuid PRIMARY KEY,
    name        text        NOT NULL,
    input       jsonb       NOT NULL,
    status      text        NOT NULL,
    -- Identifies the current solver run; results of any other run are ignored.
    run_id      uuid,
    placements  jsonb,
    hard_score  bigint,
    soft_score  bigint,
    error       text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'SOLVING') = (run_id IS NOT NULL))
);
