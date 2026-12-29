-- PostgreSQL extensions for fuzzy station search and GiST exclusion constraints
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- GIN trigram indexes for fast fuzzy station search
CREATE INDEX IF NOT EXISTS "stations_name_trgm_idx"
  ON "stations" USING GIN ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "stations_city_trgm_idx"
  ON "stations" USING GIN ("city" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "stations_code_trgm_idx"
  ON "stations" USING GIN ("code" gin_trgm_ops);

-- Half-open segment exclusion constraint preventing overlapping LOCKED/BOOKED seats
ALTER TABLE "seat_segment_locks"
  ADD CONSTRAINT "no_overlapping_active_segment_locks"
  EXCLUDE USING GIST (
    "scheduleId" WITH =,
    "seatId" WITH =,
    int4range("fromSeq", "toSeq", '[)') WITH &&
  )
  WHERE ("status" IN ('LOCKED'::"SeatStatus", 'BOOKED'::"SeatStatus"));

-- Ensure half-open segment bounds are strictly valid (fromSeq < toSeq)
ALTER TABLE "seat_segment_locks"
  ADD CONSTRAINT "seat_segment_locks_valid_range"
  CHECK ("fromSeq" < "toSeq");

-- Composite index on jobs ("status", "runAt") for fast SKIP LOCKED polling
CREATE INDEX IF NOT EXISTS "jobs_status_runAt_idx"
  ON "jobs" ("status", "runAt");
