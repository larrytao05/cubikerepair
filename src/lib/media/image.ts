import "server-only";
import sharp from "sharp";
import { IMAGE_INPUT_SIZE_MESSAGE, MAX_IMAGE_INPUT_BYTES } from "./limits";

const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 20_000_000;
const formats = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" } as const;

export type ProcessedImage = { kind: "valid"; bytes: Buffer } | { kind: "invalid"; message: string };

export async function processUploadedImage(file: { type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<ProcessedImage> {
  if (file.size > MAX_IMAGE_INPUT_BYTES) return { kind: "invalid", message: IMAGE_INPUT_SIZE_MESSAGE };
  const expectedFormat = Object.entries(formats).find(([mime]) => mime === file.type)?.[1];
  if (!expectedFormat) return { kind: "invalid", message: "Choose a JPEG, PNG, or WebP image." };

  try {
    const input = Buffer.from(await file.arrayBuffer());
    if (input.length > MAX_IMAGE_INPUT_BYTES) return { kind: "invalid", message: IMAGE_INPUT_SIZE_MESSAGE };
    const decoder = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "warning" });
    const metadata = await decoder.metadata();
    if (metadata.format !== expectedFormat) return { kind: "invalid", message: "The file type does not match its image content." };
    if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_PIXELS || (metadata.pages ?? 1) > 1)
      return { kind: "invalid", message: "Choose a still image with at most 20 megapixels." };
    const { data, info } = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "warning" })
      .rotate()
      .webp({ quality: 85, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    if (info.format !== "webp" || data.length > MAX_OUTPUT_BYTES)
      return { kind: "invalid", message: "The validated image is too large to store." };
    return { kind: "valid", bytes: data };
  } catch {
    return { kind: "invalid", message: "This image could not be decoded. Choose a valid JPEG, PNG, or WebP file." };
  }
}
