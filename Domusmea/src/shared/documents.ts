export const DOCUMENT_MEDIA_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type DocumentMediaType = (typeof DOCUMENT_MEDIA_TYPES)[number];
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_NAME_MAX_LENGTH = 180;

export interface DocumentLinkInput {
  itemId: number | null;
  journalEntryId: number | null;
}

export interface DocumentInput extends DocumentLinkInput {
  name: string;
  mediaType: DocumentMediaType;
}

export interface DocumentSummary extends DocumentInput {
  id: number;
  sizeBytes: number;
  itemName: string | null;
  journalTitle: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PortableDocument extends DocumentInput {
  id: number;
  sizeBytes: number;
  contentBase64: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentItemOption {
  id: number;
  name: string;
}

export interface DocumentJournalOption {
  id: number;
  title: string;
  date: string;
}

export interface DocumentList {
  documents: DocumentSummary[];
  items: DocumentItemOption[];
  journal: DocumentJournalOption[];
}

export type DocumentErrorCode = 'document-too-large' | 'unsupported-media-type';

export interface DocumentError {
  error: DocumentErrorCode;
}
