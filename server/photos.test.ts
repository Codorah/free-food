import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blobHostFromToken, diskPhotos } from './photos.ts';
import { validateEvent } from './api.ts';

/** YYYY-MM-DD, n days from today: tests never go stale with the calendar. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const TOKEN = 'vercel_blob_rw_USGagjZTmwd6Tmwk_0123456789abcdefABCDEF';

test('the public host of our Blob store comes from its token', () => {
  assert.equal(blobHostFromToken(TOKEN), 'usgagjztmwd6tmwk.public.blob.vercel-storage.com');
  assert.equal(blobHostFromToken('not-a-token'), null);
});

test('disk store: only /uploads/<file> counts as ours', () => {
  const disk = diskPhotos('/tmp/nowhere');
  assert.equal(disk.isOurs('/uploads/1-abc.png'), true);
  assert.equal(disk.isOurs('/uploads/../secret'), false);
  assert.equal(disk.isOurs('https://evil.example/x.png'), false);
});

test('an event poster must be a photo of our own store', async () => {
  const { blobPhotos } = await import('./photos.ts');
  const blob = blobPhotos(TOKEN);
  const event = { name: 'Mariage', location: 'Bè', date: inDays(30) };
  const ours = 'https://usgagjztmwd6tmwk.public.blob.vercel-storage.com/events/1797-ab12.jpg';
  assert.ok('value' in validateEvent({ ...event, poster_url: ours }, blob.isOurs));
  for (const bad of [
    'https://otherstore.public.blob.vercel-storage.com/events/1.jpg',
    'https://usgagjztmwd6tmwk.public.blob.vercel-storage.com/other/1.jpg',
    'http://usgagjztmwd6tmwk.public.blob.vercel-storage.com/events/1.jpg',
    'https://usgagjztmwd6tmwk.public.blob.vercel-storage.com.evil.example/events/1.jpg',
    '/uploads/1.png',
  ]) {
    assert.ok('error' in validateEvent({ ...event, poster_url: bad }, blob.isOurs), bad);
  }
});
