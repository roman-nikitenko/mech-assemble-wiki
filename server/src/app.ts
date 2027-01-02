// The Express app, WITHOUT .listen(). Splitting app from listener lets
// tests import the app and make requests against it directly (Supertest)
// with no port or running server involved.
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { mechsRouter } from "./routes/mechs";
import { traitsRouter } from "./routes/traits";
import { uploadsDir, uploadsRouter } from "./routes/uploads";
import { createViewerUploadRouter } from "./routes/viewer-uploads";
import { mediaRouter } from "./routes/media";
import { pilotsRouter } from "./routes/pilots";
import { typesRouter } from "./routes/types";
import { dronesRouter } from "./routes/drones";
import { droneTypesRouter } from "./routes/drone-types";
import { aircraftRouter } from "./routes/aircraft";
import { aircraftAttributesRouter } from "./routes/aircraft-attributes";
import { weaponsRouter } from "./routes/weapons";
import { accessoriesRouter } from "./routes/accessories";
import { accessorySetsRouter } from "./routes/accessory-sets";
import { arsenalSetsRouter } from "./routes/arsenal-sets";
import { arsenalPiecesRouter } from "./routes/arsenal-pieces";
import { hiddenAchievementsRouter } from "./routes/hidden-achievements";
import { chipsRouter } from "./routes/chips";
import { eventsRouter } from "./routes/events";
import { eventAssetsRouter } from "./routes/event-assets";
import { moduleQualitiesRouter } from "./routes/module-qualities";
import { modulesRouter } from "./routes/modules";
import { meRouter } from "./routes/me";
import { buildsRouter } from "./routes/builds";
import { adminRouter } from "./routes/admin";
import { authRouter } from "./routes/auth";
import { sitemapRouter } from "./routes/sitemap";
import { pageMetaRouter } from "./routes/pageMeta";
import { feedbackRouter } from "./routes/feedback";
import { latestRouter } from "./routes/latest";
import { awakeningRouter } from "./routes/awakening";

export const app = express();

// Behind nginx, trust the first proxy hop so req.ip is the real client IP
// (used by the feedback per-IP cooldown), not 127.0.0.1.
app.set("trust proxy", 1);

// CORS: locally (no CLIENT_ORIGIN set) we allow any origin so the Vite dev
// server on :5173 can call the API on :3000. In production set CLIENT_ORIGIN
// to the site URL (e.g. https://mech-assemble-wiki.online) to lock it down.
// Behind nginx the site and API share one origin, so this is belt-and-suspenders.
const clientOrigin = process.env.CLIENT_ORIGIN;
app.use(cors(clientOrigin ? { origin: clientOrigin } : {}));
// 1mb (default is 100kb): a chips import is the game's whole chips_data.json (~90kb).
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use("/api/auth", authRouter);
app.use("/api/latest", latestRouter);
app.use("/api/mechs", mechsRouter);
app.use("/api/traits", traitsRouter);
app.use("/api/pilots", pilotsRouter);
app.use("/api/types", typesRouter);
app.use("/api/drones", dronesRouter);
app.use("/api/drone-types", droneTypesRouter);
app.use("/api/aircraft", aircraftRouter);
app.use("/api/aircraft-attributes", aircraftAttributesRouter);
app.use("/api/weapons", weaponsRouter);
app.use("/api/accessories", accessoriesRouter);
app.use("/api/accessory-sets", accessorySetsRouter);
app.use("/api/arsenal-sets", arsenalSetsRouter);
app.use("/api/arsenal-pieces", arsenalPiecesRouter);
app.use("/api/hidden-achievements", hiddenAchievementsRouter);
app.use("/api/chips", chipsRouter);
app.use("/api/events", eventsRouter);
app.use("/api/event-assets", eventAssetsRouter);
app.use("/api/module-qualities", moduleQualitiesRouter);
app.use("/api/modules", modulesRouter);
app.use("/api/me", meRouter);
app.use("/api/builds", buildsRouter);
app.use("/api/feedback", feedbackRouter);
app.use("/api/awakening", awakeningRouter);
app.use("/api/admin", adminRouter);
// 3D viewer packs (zip). Mounted before /api/uploads, the image/video router.
app.use("/api/uploads/viewer", createViewerUploadRouter());
app.use("/api/uploads", uploadsRouter);
// Admin Media library: list / search / delete what is in the uploads folder.
app.use("/api/media", mediaRouter);
// GET /api/sitemap.xml — generated from the DB for search engines.
// Also at the conventional /sitemap.xml that crawlers and SEO tools try first
// (in production nginx must proxy this exact path to Node — see docs).
app.use("/api/sitemap.xml", sitemapRouter);
app.use("/sitemap.xml", sitemapRouter);
// Serve uploaded images as plain static files: GET /uploads/<name>.
// Uploaded filenames are immutable UUIDs (a re-upload always gets a NEW
// name — see routes/uploads.ts), so the bytes at a given URL never change.
// That lets us cache them aggressively: `immutable` tells browsers never to
// revalidate, and a 1-year max-age means repeat page views skip the network
// entirely (no more 304 round-trips per image).
app.use(
  "/uploads",
  express.static(uploadsDir, { immutable: true, maxAge: "1y" })
);

// Server-rendered <head> for detail pages so social scrapers (which don't run
// JS) get item-specific link previews. In production nginx proxies only these
// path prefixes to Node; all other routes serve the static SPA build.
app.use(pageMetaRouter);

// Fallthrough for unknown routes — keep API errors as JSON, not HTML.
app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Final error handler. The FOUR parameters are how Express recognizes an
// error handler. Express 5 forwards rejected promises from async handlers
// here automatically (Express 4 needed manual try/catch + next(err)).
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error(err); // real cause goes to the server log...
    res.status(500).json({ error: "Internal server error" }); // ...not to the client
  }
);
