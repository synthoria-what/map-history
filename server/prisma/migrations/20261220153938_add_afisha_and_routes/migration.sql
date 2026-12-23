-- CreateTable
CREATE TABLE "afisha_events" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "venue" TEXT NOT NULL DEFAULT '',
    "place_id" TEXT,
    "category" TEXT NOT NULL DEFAULT 'other',
    "price" TEXT NOT NULL DEFAULT '',
    "image" TEXT,
    "starts_at" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'published',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "cultural_routes" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "duration" TEXT NOT NULL DEFAULT '',
    "budget" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'published',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "route_stops" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "route_id" INTEGER NOT NULL,
    "num" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "desc" TEXT NOT NULL DEFAULT '',
    "place_id" TEXT,
    "lat" REAL,
    "lon" REAL,
    CONSTRAINT "route_stops_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "cultural_routes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "afisha_events_status_starts_at_idx" ON "afisha_events"("status", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "cultural_routes_slug_key" ON "cultural_routes"("slug");

-- CreateIndex
CREATE INDEX "cultural_routes_status_idx" ON "cultural_routes"("status");

-- CreateIndex
CREATE INDEX "route_stops_route_id_num_idx" ON "route_stops"("route_id", "num");
