import "dotenv/config";
import express from "express";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import { registerApi } from "./server/api.js";
import { type Db, pgDb, sqliteDb } from "./server/db.js";
import { seedIfEmpty } from "./server/seed.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const port = Number(process.env.PORT) || 3000;

// Production: Supabase Postgres (DATABASE_URL). Laptop: a SQLite file, created on first run.
function openDb(): Db {
  if (process.env.DATABASE_URL) return pgDb(process.env.DATABASE_URL);
  if (process.env.VERCEL) console.warn("DATABASE_URL manquant : données dans /tmp, effacées au redémarrage.");
  const dbPath = process.env.DB_PATH || (process.env.VERCEL ? path.join("/tmp", "freefood.db") : "freefood.db");
  return sqliteDb(new Database(dbPath));
}
const db = openDb();

// Vercel's filesystem is read-only except /tmp (wiped between cold starts: photos need a hosted store).
const uploadDir = process.env.VERCEL ? path.join("/tmp", "uploads") : path.join(__dirname, "public", "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

async function createServer() {
  // Tables, auth and every /api route live in server/api.ts.
  const app = express();
  await registerApi(app, db, uploadDir);

  // Demo events on a fresh laptop database (Postgres is seeded once with scripts/seed.ts).
  if (db.dialect === "sqlite") {
    const n = await seedIfEmpty(db, __dirname);
    if (n) console.log(`Seeded ${n} events from JSON.`);
  }

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
    // Loaded only in development: Vite is not part of the production server.
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.HMR_PORT ? { port: Number(process.env.HMR_PORT) } : undefined },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  return app;
}

let appPromise = createServer();
appPromise.catch((err) => console.error("Démarrage impossible :", err?.message ?? err));

if (process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
  appPromise.then(app => {
    app.listen(port, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${port}`);
    });
  });
}

export default async (req: any, res: any) => {
  let app: express.Express;
  try {
    app = await appPromise;
  } catch {
    // First connection failed (cold start, network blip): try once more right away.
    appPromise = createServer();
    appPromise.catch(() => {});
    try {
      app = await appPromise;
      return app(req, res);
    } catch {
      /* still down: answer cleanly, the next request tries again */
    }
    appPromise = createServer();
    appPromise.catch(() => {});
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Service momentanément indisponible, réessaie dans un instant." }));
    return;
  }
  return app(req, res);
};
