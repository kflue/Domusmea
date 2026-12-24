# ADR 0020: Encrypted house-file documents

- Status: accepted
- Date: 2026-12-24
- Extends [ADR 0019](0019-field-encryption-and-shared-data.md) for document content and portable exports

## Context

Home owners need a central place for manuals, invoices, warranties and photos. Some of these
documents are useful independently, while others belong to an appliance, building part or journal
entry. Document names and contents can be sensitive even though ordinary building data and
statistics remain plaintext under ADR 0019.

The existing shared-data export must not silently lose documents or leave links pointing at the
wrong records after a restore. Exports created before documents existed must remain readable.

## Decision

- **Storage**: migration 10 adds a `documents` table to the existing SQLite database. Document names
  use the ADR 0019 string encryption. Contents use AES-256-GCM in a binary versioned envelope with a
  random 12-byte IV and a 16-byte authentication tag. The row id and purpose are authenticated as
  context, preventing ciphertext from being moved to another document or field unnoticed.
- **Plaintext metadata**: media type, byte size, optional item and journal links, and timestamps
  remain plaintext so lists and links can be queried without decrypting every file. Deleting a
  linked item or journal entry sets only that link to null and keeps the document.
- **Uploads**: the API accepts PDF, PNG, JPEG and WebP files up to 10 MiB each. The original name is
  transported in an encoded header; optional links are query parameters. Downloads are authenticated
  attachments with `Cache-Control: no-store`.
- **Permissions**: migration 10 derives `documents:read` and `documents:write` from the corresponding
  item permissions. Owner and Member can upload and delete; Viewer can search, list and download.
  Shared-data export additionally requires `documents:read`, and restore requires `documents:write`,
  so settings permission alone never exposes document contents.
- **User interface**: `/documents` provides search, upload, optional item and journal links,
  download and confirmed deletion. Write controls are hidden from read-only users and the API
  enforces the same permissions.
- **Portable exports**: current shared-data exports add a `documents` array to the existing
  version-1 format. Each entry contains metadata and base64 content decrypted for transport.
  Restore validates ids, references, media types and exact decoded sizes, then re-encrypts every
  document in the same transaction as the other shared collections.
- **Older exports**: the new array is optional when parsing. If it is absent, existing documents are
  preserved rather than deleted. After the other collections are restored, only document links whose
  target no longer exists are cleared. Current exports, including an empty array, replace the
  document collection.

## Consequences

- Portable exports contain document contents in decryptable base64 form. They must be stored and
  transmitted as confidential files, separately from `SETTINGS_KEY`.
- A SQLite backup without the key cannot restore document names or contents. Key rotation remains a
  separate migration and is not implemented here.
- Documents increase the SQLite file and can make a portable export exceed the existing 32 MiB UI
  file limit. Individual download remains available; chunked or streaming portfolio export is
  follow-up work rather than a reason to store documents unencrypted.
- The deployment remains single-writer. Multi-instance document upload and restore would require the
  same shared maintenance and migration lock discussed in ADR 0019.
