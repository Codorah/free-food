import "dotenv/config";
import express from "express";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import { registerApi } from "./server/api.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = process.env.DB_PATH || (process.env.VERCEL ? path.join("/tmp", "freefood.db") : "freefood.db");
const port = Number(process.env.PORT) || 3000;
const db = new Database(dbPath);

// Vercel's filesystem is read-only except /tmp (wiped between cold starts: a hosted store is needed for production).
const uploadDir = process.env.VERCEL ? path.join("/tmp", "uploads") : path.join(__dirname, "public", "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Tables, auth and every /api route live in server/api.ts.
const app = express();
registerApi(app, db, uploadDir);

// Seed database from JSON if empty
const eventCount = db.prepare("SELECT COUNT(*) as count FROM events").get() as { count: number };
if (eventCount.count === 0) {
  const possiblePaths = [
    path.join(__dirname, "src", "data", "initial_events.json"),
    path.join(__dirname, "data", "initial_events.json"),
    path.join(process.cwd(), "src", "data", "initial_events.json")
  ];

  let jsonPath = "";
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      jsonPath = p;
      break;
    }
  }

  if (jsonPath) {
    const initialData = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
    const insert = db.prepare(`
      INSERT INTO events (name, location, latitude, longitude, date, time, type, food_certainty, description, poster_url, reporter_email)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Seed events may use `day_offset` (days from today) instead of a fixed date,
    // so the demo data never ends up entirely in the past.
    const isoDay = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };

    for (const event of initialData) {
      insert.run(
        event.name,
        event.location,
        event.latitude,
        event.longitude,
        typeof event.day_offset === "number" ? isoDay(event.day_offset) : event.date,
        event.time,
        event.type,
        event.food_certainty,
        event.description,
        event.poster_url,
        event.reporter_email
      );
    }
    console.log(`Seeded ${initialData.length} events from JSON.`);
  }
}

async function createServer() {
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

const appPromise = createServer();

if (process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
  appPromise.then(app => {
    app.listen(port, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${port}`);
    });
  });
}

export default async (req: any, res: any) => {
  const app = await appPromise;
  return app(req, res);
};
