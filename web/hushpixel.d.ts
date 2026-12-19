/** Pixel data as produced by canvas `getImageData` (RGBA) or a plain RGB buffer. */
export interface ImageLike {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type ProgressStage = 'key' | 'encrypt' | 'embed' | 'decode';

export interface EmbedOptions {
  /** Quantisation step; must match the reader. Defaults to DEFAULT_STRENGTH. */
  strength?: number;
  /** Refinement passes (default 4). */
  iterations?: number;
  /** Models what the reader will see, e.g. a JPEG round trip. */
  simulate?: (image: RGBAImage) => Promise<ImageLike>;
  onProgress?: (stage: ProgressStage, value?: number) => void;
}

export interface ExtractOptions {
  strength?: number;
  onProgress?: (stage: ProgressStage, value?: number) => void;
}

export const VERSION: 1;
/** Maximum encoded message size in bytes. */
export const MAX_MESSAGE: 127;
export const DEFAULT_STRENGTH: number;

/** Encoded size of a message in bytes (ISO-8859-9 when possible, otherwise UTF-8). */
export function messageBytes(message: string): number;

/** Hide an encrypted message in an image. Throws RangeError if the message is too long. */
export function embed(image: ImageLike, passphrase: string, message: string, options?: EmbedOptions): Promise<RGBAImage>;

/** Read a hidden message. Resolves to null if there is none or the passphrase is wrong. */
export function extract(image: ImageLike, passphrase: string, options?: ExtractOptions): Promise<string | null>;
