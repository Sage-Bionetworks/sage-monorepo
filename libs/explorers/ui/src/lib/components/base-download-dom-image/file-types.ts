import { ImageMimeType, JPEG_MIME_TYPE, PNG_MIME_TYPE } from '@sagebionetworks/explorers/util';

export const FILE_TYPE_CSV = '.csv';
export const FILE_TYPE_PNG = '.png';
export const FILE_TYPE_JPEG = '.jpeg';

export const IMAGE_FILE_TYPE_MIME_TYPES = {
  [FILE_TYPE_PNG]: PNG_MIME_TYPE,
  [FILE_TYPE_JPEG]: JPEG_MIME_TYPE,
} as const satisfies Record<string, ImageMimeType>;

export type ImageFileType = keyof typeof IMAGE_FILE_TYPE_MIME_TYPES;

export function isImageFileType(fileType: string): fileType is ImageFileType {
  return Object.hasOwn(IMAGE_FILE_TYPE_MIME_TYPES, fileType);
}
