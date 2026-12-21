import { API_URL } from "@/lib/api";
import { OrgRef, UserRef } from "@/types";

export const userAvatarUrl = (u: UserRef) => (u.avatar_v ? `${API_URL}/api/users/${u.id}/avatar?v=${u.avatar_v}` : null);
export const orgAvatarUrl = (o: OrgRef & { avatar_v?: number }) =>
  o.avatar_v ? `${API_URL}/api/orgs/${o.id}/avatar?v=${o.avatar_v}` : null;

export const MAX_AVATAR_BYTES = 256 * 1024;

export async function cropToSquare(file: File, size = 256): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  const encode = (type: string, q?: number) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, q));
  let blob = await encode("image/webp", 0.9);
  if (!blob || blob.type !== "image/webp") blob = await encode("image/png");
  if (!blob || blob.size > MAX_AVATAR_BYTES) blob = await encode("image/jpeg", 0.85);
  if (!blob) throw new Error("Could not read this image");
  return blob;
}
