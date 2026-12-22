import express from 'express';
import multer from 'multer';
import type { Db } from './db.js';
import { notify } from './notifications.js';
import { imageExtension } from './photos.js';

/**
 * « Vérifier mon identité »: a photo of an ID document and a selfie, checked by
 * hand by the admin. The photos never go to the public photo store: they stay in
 * the database, only the admin can see them, and they are erased as soon as the
 * team has decided (approved or refused).
 */

export const DOC_TYPES = ['cni', 'passeport', 'electeur', 'permis'] as const;
export type DocType = (typeof DOC_TYPES)[number];

/** The photos are made smaller on the phone first: 2 MB each leaves plenty of room. */
const MAX_PHOTO = 2 * 1024 * 1024;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;

type Status = 'pending' | 'approved' | 'refused';

const photos = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PHOTO, files: 2, fields: 2 } }).fields([
  { name: 'document', maxCount: 1 },
  { name: 'selfie', maxCount: 1 },
]);

export function registerIdentity(app: express.Express, deps: { db: Db; requireUser: express.RequestHandler; writeLimit: express.RequestHandler }) {
  const { db, requireUser, writeLimit } = deps;

  /** Where my request stands: none, pending, refused (with why) or approved. */
  app.get('/api/identity', requireUser, async (req, res) => {
    const last = await db.get<{ status: Status; doc_type: string; reason: string | null }>(
      'SELECT status, doc_type, reason FROM identity_checks WHERE user_id = ? ORDER BY id DESC LIMIT 1',
      req.userId,
    );
    const user = await db.get<{ verified: number }>('SELECT verified FROM users WHERE id = ?', req.userId);
    res.setHeader('Cache-Control', 'no-store');
    if (user?.verified) return res.json({ status: 'approved', ...(last ? { doc_type: last.doc_type } : {}) });
    if (!last || last.status === 'approved') return res.json({ status: 'none' });
    res.json(last.status === 'refused' ? { status: 'refused', doc_type: last.doc_type, reason: last.reason } : { status: 'pending', doc_type: last.doc_type });
  });

  app.post('/api/identity', requireUser, writeLimit, (req, res) => {
    photos(req, res, async (err: unknown) => {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Photo trop lourde (2 Mo maximum). Reprends-la.' });
      if (err) return res.status(400).json({ error: "Envoi des photos impossible." });
      const files = req.files as Record<string, Express.Multer.File[] | undefined> | undefined;
      const document = files?.document?.[0];
      const selfie = files?.selfie?.[0];
      const docType = req.body?.doc_type;
      if (!DOC_TYPES.includes(docType)) return res.status(400).json({ error: 'Choisis le type de pièce.' });
      if (!document || !selfie) return res.status(400).json({ error: 'Il faut la photo de la pièce et un selfie.' });
      const docExt = imageExtension(document.buffer);
      const selfieExt = imageExtension(selfie.buffer);
      if (!docExt || !selfieExt) return res.status(400).json({ error: 'Seules les photos JPEG, PNG ou WebP sont acceptées.' });

      const user = await db.get<{ verified: number }>('SELECT verified FROM users WHERE id = ?', req.userId);
      if (user?.verified) return res.status(409).json({ error: 'Ton identité est déjà vérifiée.' });
      const pending = await db.get('SELECT 1 AS x FROM identity_checks WHERE user_id = ? AND status = ?', req.userId, 'pending');
      if (pending) return res.status(409).json({ error: 'Ta demande est déjà en cours de vérification.' });

      try {
        await db.insert(
          'INSERT INTO identity_checks (user_id, doc_type, document, document_mime, selfie, selfie_mime) VALUES (?, ?, ?, ?, ?, ?)',
          req.userId,
          docType,
          document.buffer,
          MIME[docExt],
          selfie.buffer,
          MIME[selfieExt],
        );
      } catch (e) {
        // Sent twice at the same moment: the database keeps the first one.
        if (await db.get('SELECT 1 AS x FROM identity_checks WHERE user_id = ? AND status = ?', req.userId, 'pending')) {
          return res.status(409).json({ error: 'Ta demande est déjà en cours de vérification.' });
        }
        throw e;
      }
      res.status(201).json({ status: 'pending', doc_type: docType });
    });
  });
}

/** Admin side, mounted on the admin router after its session check. */
export function registerIdentityAdmin(router: express.Router, db: Db) {
  router.get('/identity', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(
      await db.all(
        `SELECT i.id, i.user_id, i.doc_type, i.created_at, u.pseudo, u.first_name, u.last_name, u.real_name, u.phone
          FROM identity_checks i JOIN users u ON u.id = i.user_id
          WHERE i.status = 'pending' ORDER BY i.id ASC`,
      ),
    );
  });

  router.get('/identity/:id/:which', async (req, res) => {
    const which = req.params.which;
    if (which !== 'document' && which !== 'selfie') return res.status(404).json({ error: 'Introuvable.' });
    const row = await db.get<{ data: Buffer | null; mime: string | null }>(
      `SELECT ${which} AS data, ${which}_mime AS mime FROM identity_checks WHERE id = ? AND status = 'pending'`,
      Number(req.params.id),
    );
    if (!row?.data || !row.mime) return res.status(404).json({ error: 'Introuvable.' });
    // Sensitive: never kept by a browser or a proxy, never run as a page.
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.type(row.mime).send(Buffer.from(row.data));
  });

  /** The photos are erased whatever the decision: we keep only the result. */
  const decide = async (id: number, status: 'approved' | 'refused', reason: string | null) => {
    const row = await db.get<{ user_id: string }>("SELECT user_id FROM identity_checks WHERE id = ? AND status = 'pending'", id);
    if (!row) return false;
    await db.tx(async (t) => {
      await t.run('UPDATE identity_checks SET status = ?, reason = ?, document = NULL, selfie = NULL, decided_at = ? WHERE id = ?', status, reason, Date.now(), id);
      if (status === 'approved') await t.run('UPDATE users SET verified = 1 WHERE id = ?', row.user_id);
      await notify(
        t,
        status === 'approved'
          ? { user_id: row.user_id, title: 'Ton identité est vérifiée ✅', body: 'Le badge « Vérifié » apparaît sur ton profil. Tes photos ont été effacées.' }
          : { user_id: row.user_id, title: "Ta vérification d'identité n'a pas abouti", body: `${reason ?? ''} Tu peux renvoyer tes photos depuis ton profil.`.trim() },
      );
    });
    return true;
  };

  router.post('/identity/:id/approve', async (req, res) => {
    if (!(await decide(Number(req.params.id), 'approved', null))) return res.status(404).json({ error: 'Demande introuvable ou déjà traitée.' });
    res.json({ success: true });
  });

  router.post('/identity/:id/refuse', async (req, res) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
    if (!reason) return res.status(400).json({ error: 'Indique pourquoi la demande est refusée.' });
    if (!(await decide(Number(req.params.id), 'refused', reason))) return res.status(404).json({ error: 'Demande introuvable ou déjà traitée.' });
    res.json({ success: true });
  });
}
