-- Isolated test DDL until a deployment migration has been assigned.
CREATE TABLE brand_fonts (
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  slot smallint NOT NULL,
  version uuid NOT NULL DEFAULT gen_random_uuid(),
  content_type text NOT NULL,
  bytes bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organisation_id, slot),
  CONSTRAINT brand_fonts_slot CHECK (slot BETWEEN 1 AND 8),
  CONSTRAINT brand_fonts_type CHECK (content_type IN ('font/woff2', 'font/woff', 'font/ttf', 'font/otf')),
  CONSTRAINT brand_fonts_size CHECK (octet_length(bytes) BETWEEN 1 AND 2097152)
);
