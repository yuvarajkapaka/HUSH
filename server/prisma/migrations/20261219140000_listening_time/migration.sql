-- CreateTable
CREATE TABLE "Listening" (
    "userId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL,
    "cleared" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("userId", "deviceId"),
    CONSTRAINT "Listening_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Plays from before listening was measured: a song can't have been heard for longer than its own length,
-- nor past the moment the next one started. That drops skipped songs, which used to count in full.
INSERT INTO "Listening" ("userId", "deviceId", "seconds")
SELECT "userId", 'earlier', CAST(ROUND(SUM(MIN("dur", COALESCE("gap", "dur")))) AS INTEGER)
FROM (
    SELECT h."userId" AS "userId",
           t."durationSec" AS "dur",
           (julianday(LEAD(h."playedAt") OVER (PARTITION BY h."userId" ORDER BY h."playedAt")) - julianday(h."playedAt")) * 86400.0 AS "gap"
    FROM "History" h
    JOIN "Track" t ON t."videoId" = h."videoId"
)
GROUP BY "userId";
