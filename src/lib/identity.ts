/** Same list as the server (server/identity.ts). */
export const DOC_TYPES = [
  { id: 'cni', label: "Carte nationale d'identité" },
  { id: 'passeport', label: 'Passeport' },
  { id: 'electeur', label: "Carte d'électeur" },
  { id: 'permis', label: 'Permis de conduire' },
] as const;
export type DocType = (typeof DOC_TYPES)[number]['id'];

export const docLabel = (id: string | undefined) => DOC_TYPES.find((d) => d.id === id)?.label ?? 'Pièce';

export type IdentityStatus = { status: 'none' } | { status: 'pending'; doc_type: DocType } | { status: 'refused'; doc_type: DocType; reason: string | null } | { status: 'approved'; doc_type?: DocType };

/** Why the team refuses (admin list). The user sees the chosen sentence. */
export const REFUSE_REASONS = [
  'Photo floue ou illisible',
  'Le nom ne correspond pas à ton compte',
  'Document non accepté ou expiré',
  'Le selfie ne correspond pas à la photo de la pièce',
  'Il manque une partie de la pièce',
] as const;

/** Size that fits inside `max`×`max`, same proportions, never enlarged. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** A phone photo is often 4–12 MB: make it a ~300 KB JPEG before sending (sharp enough to read a card). */
export async function shrinkPhoto(file: File, max = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const size = fitWithin(bitmap.width, bitmap.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) throw new Error("Cette photo n'a pas pu être lue, prends-en une autre.");
  return blob;
}
