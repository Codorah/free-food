import type express from 'express';
import type { Db } from './db.js';

/** What can be reported, and what can get reactions. */
export type TargetType = 'event' | 'comment' | 'chat';
const TARGETS: TargetType[] = ['event', 'comment', 'chat'];
const REACTABLE: TargetType[] = ['comment', 'chat'];

/** Always shown in this order, so the chips never jump around. */
export const REACTIONS = ['👍', '❤️', '😂', '🙏'] as const;
/** A comment or chat message is hidden as soon as this many different people report it. */
export const HIDE_AFTER = 3;

export interface Reaction {
  emoji: string;
  count: number;
  mine: boolean;
}

const TABLE: Record<'comment' | 'chat', string> = { comment: 'comments', chat: 'chat_messages' };

/** The thing reported: who wrote it, and the event it belongs to (kept so deleting the event removes its reports). */
async function findTarget(db: Db, type: TargetType, id: number): Promise<{ author: string | null; event_id: number | null } | undefined> {
  if (type === 'event') return db.get('SELECT reporter_email AS author, id AS event_id FROM events WHERE id = ?', id);
  if (type === 'comment') return db.get('SELECT user_email AS author, event_id FROM comments WHERE id = ?', id);
  return db.get('SELECT user_email AS author, NULL AS event_id FROM chat_messages WHERE id = ?', id);
}

type ReportResult = { status: 201 } | { status: 400 | 404 | 409; error: string };

export async function reportTarget(db: Db, type: TargetType, id: number, userId: string, reasonRaw: unknown): Promise<ReportResult> {
  const target = await findTarget(db, type, id);
  if (!target) return { status: 404, error: 'Ce contenu n’existe plus.' };
  if (target.author === userId) return { status: 400, error: 'Tu ne peux pas signaler ce que tu as publié toi-même.' };
  const already = await db.get(
    "SELECT 1 AS x FROM reports WHERE user_email = ? AND target_type = ? AND (target_id = ? OR (target_type = 'event' AND target_id IS NULL AND event_id = ?))",
    userId, type, id, id,
  );
  if (already) return { status: 409, error: 'Tu as déjà signalé ce contenu. Merci, l’équipe regarde.' };
  const reason = typeof reasonRaw === 'string' && reasonRaw.trim() ? reasonRaw.trim().slice(0, 300) : 'Autre';
  await db.run('INSERT INTO reports (event_id, user_email, reason, target_type, target_id) VALUES (?, ?, ?, ?, ?)', target.event_id, userId, reason, type, id);
  if (type !== 'event') {
    const n = await db.get<{ n: number }>('SELECT COUNT(DISTINCT user_email) AS n FROM reports WHERE target_type = ? AND target_id = ?', type, id);
    if (Number(n?.n) >= HIDE_AFTER) await db.run(`UPDATE ${TABLE[type]} SET hidden = 1 WHERE id = ?`, id);
  }
  return { status: 201 };
}

/** Removes a comment or chat message with its reactions and reports. */
export async function deleteContent(db: Db, type: 'comment' | 'chat', id: number): Promise<void> {
  await db.tx(async (t) => {
    await t.run('DELETE FROM reactions WHERE target_type = ? AND target_id = ?', type, id);
    await t.run('DELETE FROM reports WHERE target_type = ? AND target_id = ?', type, id);
    await t.run(`DELETE FROM ${TABLE[type]} WHERE id = ?`, id);
  });
}

/** Adds `reactions` to each item: counts per emoji, in the fixed order, and whether I gave it. */
export async function withReactions<T extends { id: number }>(db: Db, type: 'comment' | 'chat', items: T[], userId: string | undefined): Promise<(T & { reactions: Reaction[] })[]> {
  if (!items.length) return [];
  const ids = items.map((i) => i.id);
  const rows = await db.all<{ target_id: number; emoji: string; user_id: string }>(
    `SELECT target_id, emoji, user_id FROM reactions WHERE target_type = ? AND target_id IN (${ids.map(() => '?').join(', ')})`,
    type, ...ids,
  );
  return items.map((item) => {
    const mine = rows.filter((r) => r.target_id === item.id);
    const reactions = REACTIONS.map((emoji) => {
      const these = mine.filter((r) => r.emoji === emoji);
      return { emoji, count: these.length, mine: these.some((r) => r.user_id === userId) };
    }).filter((r) => r.count > 0);
    return { ...item, reactions };
  });
}

const numericId = (raw: string) => (/^\d{1,9}$/.test(raw) ? Number(raw) : 0);

export function registerCommunity(
  app: express.Express,
  { db, requireUser, requireActive, writeLimit }: { db: Db; requireUser: express.RequestHandler; requireActive: express.RequestHandler; writeLimit: express.RequestHandler },
) {
  app.post('/api/reports', requireUser, writeLimit, async (req, res) => {
    const type = req.body?.target_type as TargetType;
    const id = Number(req.body?.target_id);
    if (!TARGETS.includes(type) || !Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Signalement invalide.' });
    const result = await reportTarget(db, type, id, req.userId!, req.body?.reason);
    if ('error' in result) return res.status(result.status).json({ error: result.error });
    res.status(201).json({ success: true });
  });

  // Same emoji again takes it back; another emoji replaces mine.
  app.post('/api/reactions', requireUser, requireActive, writeLimit, async (req, res) => {
    const type = req.body?.target_type as 'comment' | 'chat';
    const id = Number(req.body?.target_id);
    const emoji = req.body?.emoji;
    if (!REACTABLE.includes(type) || !Number.isInteger(id) || id <= 0 || !REACTIONS.includes(emoji)) return res.status(400).json({ error: 'Réaction invalide.' });
    if (!(await db.get(`SELECT 1 AS x FROM ${TABLE[type]} WHERE id = ? AND hidden = 0`, id))) return res.status(404).json({ error: 'Ce message n’existe plus.' });
    const current = await db.get<{ emoji: string }>('SELECT emoji FROM reactions WHERE target_type = ? AND target_id = ? AND user_id = ?', type, id, req.userId);
    await db.tx(async (t) => {
      await t.run('DELETE FROM reactions WHERE target_type = ? AND target_id = ? AND user_id = ?', type, id, req.userId);
      if (current?.emoji !== emoji) await t.run('INSERT INTO reactions (target_type, target_id, user_id, emoji) VALUES (?, ?, ?, ?)', type, id, req.userId, emoji);
    });
    res.json({ mine: current?.emoji === emoji ? null : emoji });
  });

  // My own message only. Someone else's answers « introuvable », like a missing one.
  app.delete('/api/chat/:messageId', requireUser, async (req, res) => {
    const id = numericId(req.params.messageId);
    if (!id || !(await db.get('SELECT 1 AS x FROM chat_messages WHERE id = ? AND user_email = ?', id, req.userId))) return res.status(404).json({ error: 'Message introuvable.' });
    await deleteContent(db, 'chat', id);
    res.json({ success: true });
  });

  // The author, or the host of the event (they look after their page).
  app.delete('/api/comments/:commentId', requireUser, async (req, res) => {
    const id = numericId(req.params.commentId);
    const row = id ? await db.get<{ author: string; host: string | null }>('SELECT c.user_email AS author, e.reporter_email AS host FROM comments c LEFT JOIN events e ON e.id = c.event_id WHERE c.id = ?', id) : undefined;
    if (!row || (row.author !== req.userId && row.host !== req.userId)) return res.status(404).json({ error: 'Commentaire introuvable.' });
    await deleteContent(db, 'comment', id);
    res.json({ success: true });
  });
}

/* ---------- Admin ---------- */

export interface ReportGroup {
  target_type: TargetType;
  target_id: number;
  count: number;
  reasons: string[];
  reporters: string[];
  last_at: string;
  content: string;
  event_id: number | null;
  author_id: string | null;
  author_name: string | null;
  author_suspended_until: number | null;
  hidden: boolean;
}

/** One line per reported thing, most reported first, with what it says and who wrote it. */
export async function reportGroups(db: Db): Promise<ReportGroup[]> {
  const rows = await db.all<{ target_type: TargetType; target_id: number; reason: string | null; created_at: string; reporter_name: string | null }>(
    `SELECT r.target_type, COALESCE(r.target_id, r.event_id) AS target_id, r.reason, r.created_at, u.pseudo AS reporter_name
      FROM reports r LEFT JOIN users u ON u.id = r.user_email ORDER BY r.id DESC`,
  );
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = `${r.target_type}:${r.target_id}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out = await Promise.all(
    [...groups.values()].map(async (list): Promise<ReportGroup | null> => {
      const { target_type, target_id } = list[0];
      const t =
        target_type === 'event'
          ? await db.get<{ content: string; author: string | null; event_id: number; hidden: number }>('SELECT name AS content, reporter_email AS author, id AS event_id, 0 AS hidden FROM events WHERE id = ?', target_id)
          : target_type === 'comment'
            ? await db.get<{ content: string; author: string | null; event_id: number; hidden: number }>('SELECT content, user_email AS author, event_id, hidden FROM comments WHERE id = ?', target_id)
            : await db.get<{ content: string; author: string | null; event_id: null; hidden: number }>('SELECT content, user_email AS author, NULL AS event_id, hidden FROM chat_messages WHERE id = ?', target_id);
      if (!t) return null;
      const author = t.author ? await db.get<{ pseudo: string; suspended_until: number | null }>('SELECT pseudo, suspended_until FROM users WHERE id = ?', t.author) : undefined;
      const until = Number(author?.suspended_until ?? 0);
      return {
        target_type,
        target_id: Number(target_id),
        count: list.length,
        reasons: [...new Set(list.map((r) => r.reason || 'Autre'))],
        reporters: [...new Set(list.map((r) => r.reporter_name ?? 'compte supprimé'))],
        last_at: list[0].created_at,
        content: t.content,
        event_id: t.event_id == null ? null : Number(t.event_id),
        author_id: t.author,
        author_name: author?.pseudo ?? null,
        author_suspended_until: until > Date.now() ? until : null,
        hidden: Boolean(Number(t.hidden)),
      };
    }),
  );
  return out.filter((g): g is ReportGroup => g != null).sort((a, b) => b.count - a.count || (a.last_at < b.last_at ? 1 : -1));
}

/** « Rien à redire »: the reports go, the content is shown again. */
export async function dismissReports(db: Db, type: TargetType, id: number): Promise<void> {
  await db.tx(async (t) => {
    await t.run("DELETE FROM reports WHERE target_type = ? AND (target_id = ? OR (target_type = 'event' AND target_id IS NULL AND event_id = ?))", type, id, id);
    if (type !== 'event') await t.run(`UPDATE ${TABLE[type]} SET hidden = 0 WHERE id = ?`, id);
  });
}

export const isTarget = (v: unknown): v is TargetType => TARGETS.includes(v as TargetType);
