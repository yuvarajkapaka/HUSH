-- AlterTable
ALTER TABLE "Track" ADD COLUMN "isrc" TEXT;
ALTER TABLE "Track" ADD COLUMN "spotifyId" TEXT;

-- CreateTable
CREATE TABLE "TrackMatch" (
    "spotifyId" TEXT NOT NULL PRIMARY KEY,
    "videoId" TEXT,
    "score" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
