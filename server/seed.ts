import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db.js';

/** Demo events from src/data/initial_events.json, added only when there is no event at all. */
export async function seedIfEmpty(db: Db, rootDir: string): Promise<number> {
  const row = await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM events');
  if (Number(row?.n) > 0) return 0;
  const jsonPath = [path.join(rootDir, 'src', 'data', 'initial_events.json'), path.join(rootDir, 'data', 'initial_events.json'), path.join(process.cwd(), 'src', 'data', 'initial_events.json')].find((p) => fs.existsSync(p));
  if (!jsonPath) return 0;
  const initialData = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as Record<string, any>[];

  // Seed events may use `day_offset` (days from today) instead of a fixed date,
  // so the demo data never ends up entirely in the past.
  const isoDay = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  await db.tx(async (t) => {
    for (const e of initialData) {
      await t.run(
        `INSERT INTO events (name, location, latitude, longitude, date, time, type, food_certainty, description, poster_url, reporter_email)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        e.name, e.location, e.latitude, e.longitude, typeof e.day_offset === 'number' ? isoDay(e.day_offset) : e.date, e.time, e.type, e.food_certainty, e.description, e.poster_url, e.reporter_email,
      );
    }
  });
  return initialData.length;
}
