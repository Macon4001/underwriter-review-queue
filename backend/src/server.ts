import express from "express";
import { sql } from "./db/client";
import { errorHandler, router } from "./routes";
import { extractionProvider } from "./lib/extraction";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

// Minimal CORS for direct browser calls; in dev the Next.js app proxies /api instead.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

app.get("/api/health", async (_req, res) => {
  await sql`select 1`;
  res.json({ ok: true, extraction: extractionProvider() });
});

app.use("/api", router);
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});
app.use(errorHandler);

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port} (extraction: ${extractionProvider()})`);
});
