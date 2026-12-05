-- The owner's one access key (spec S-AUTH-2): its id and the SHA-256 hash of its
-- secret, never the secret. `single_row` allows a single row.
CREATE TABLE ips_access_key (
    single_row boolean PRIMARY KEY DEFAULT true CHECK (single_row),
    id text NOT NULL,
    hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
