-- CloutScore leaderboard (Cloudflare D1)
CREATE TABLE IF NOT EXISTS leaderboard (
  key       TEXT PRIMARY KEY,   -- handle in lower case
  handle    TEXT NOT NULL,      -- handle as written
  score     INTEGER NOT NULL,
  tier      INTEGER NOT NULL,
  followers INTEGER NOT NULL,
  at        INTEGER NOT NULL    -- last update, ms since 1970
);
CREATE INDEX IF NOT EXISTS leaderboard_score ON leaderboard (score DESC, followers DESC);
