import fs from 'node:fs';
import path from 'node:path';

/** Where event photos live: Vercel Blob in production, a folder on a laptop and in tests. */
export interface PhotoStore {
  /** Saves an already-checked image under a name chosen by the server; gives back its public URL. */
  save(name: string, data: Buffer, contentType: string): Promise<string>;
  /** True only for a photo URL of this very store (never someone else's link). */
  isOurs(url: string): boolean;
}

export function diskPhotos(dir: string): PhotoStore {
  return {
    async save(name, data) {
      fs.writeFileSync(path.join(dir, name), data);
      return `/uploads/${name}`;
    },
    isOurs: (url) => /^\/uploads\/[\w-]+\.[a-z]+$/.test(url),
  };
}

/** Public host of a Blob store, from its read-write token (vercel_blob_rw_<storeId>_<secret>). */
export function blobHostFromToken(token: string): string | null {
  const m = /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(token);
  return m ? `${m[1].toLowerCase()}.public.blob.vercel-storage.com` : null;
}

export function blobPhotos(token: string): PhotoStore {
  const host = blobHostFromToken(token);
  if (!host) throw new Error('BLOB_READ_WRITE_TOKEN invalide.');
  return {
    async save(name, data, contentType) {
      const { put } = await import('@vercel/blob');
      const blob = await put(`events/${name}`, data, { access: 'public', contentType, token, addRandomSuffix: false, cacheControlMaxAge: 31_536_000 });
      return blob.url;
    },
    isOurs: (url) => {
      try {
        const u = new URL(url);
        return u.protocol === 'https:' && u.host === host && /^\/events\/[\w-]+\.[a-z]+$/.test(u.pathname) && !u.search;
      } catch {
        return false;
      }
    },
  };
}

export function defaultPhotos(uploadDir: string): PhotoStore {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  return token ? blobPhotos(token) : diskPhotos(uploadDir);
}
