import express, { Response } from 'express';
import { Router } from 'express';
import {
  DOCUMENT_MEDIA_TYPES,
  DocumentError,
  DocumentList,
  MAX_DOCUMENT_BYTES,
} from '../../shared/documents';
import { jsonErrors, validationError } from '../api-errors';
import { withId } from '../route-params';
import { documentUploadSchema } from './document-input';
import { DocumentRepository, InvalidDocumentReferenceError } from './document-repository';

export function createDocumentsRouter(repository: () => DocumentRepository): Router {
  const router = express.Router();

  router.get('/', (_req, res) => {
    res.json({
      documents: repository().list(),
      items: repository().itemOptions(),
      journal: repository().journalOptions(),
    } satisfies DocumentList);
  });

  router.post(
    '/',
    express.raw({ type: () => true, limit: MAX_DOCUMENT_BYTES + 1 }),
    (req, res, next) => {
      const mediaType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (!DOCUMENT_MEDIA_TYPES.includes(mediaType as (typeof DOCUMENT_MEDIA_TYPES)[number])) {
        res.status(415).json({ error: 'unsupported-media-type' } satisfies DocumentError);
        return;
      }
      const input = documentUploadSchema.safeParse({
        name: decodeName(req.headers['x-document-name']),
        itemId: req.query['itemId'],
        journalEntryId: req.query['journalEntryId'],
      });
      if (!input.success) {
        res.status(400).json(validationError(input.error));
        return;
      }
      const content = req.body as unknown;
      if (!Buffer.isBuffer(content) || content.length === 0) {
        res
          .status(400)
          .json({ error: 'invalid', fields: { content: ['Choose a non-empty file.'] } });
        return;
      }
      if (content.length > MAX_DOCUMENT_BYTES) {
        res.status(413).json({ error: 'document-too-large' } satisfies DocumentError);
        return;
      }
      try {
        const document = repository().create(
          { ...input.data, mediaType: mediaType as (typeof DOCUMENT_MEDIA_TYPES)[number] },
          content,
        );
        res.status(201).json(document);
      } catch (error) {
        if (error instanceof InvalidDocumentReferenceError) {
          res.status(400).json({
            error: 'invalid',
            fields: { [error.field]: ['Unknown linked record'] },
          });
          return;
        }
        next(error);
      }
    },
  );

  router.get('/:id/content', (req, res) => {
    const result = withId(req.params.id, (id) => repository().download(id));
    if (!result) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    res.attachment(result.document.name);
    res.type(result.document.mediaType);
    res.set('Cache-Control', 'no-store');
    res.send(result.content);
  });

  router.delete('/:id', (req, res) => {
    const deleted = withId(req.params.id, (id) => repository().delete(id));
    res.status(deleted ? 204 : 404).end();
  });

  router.use((error: unknown, _req: express.Request, res: Response, next: express.NextFunction) => {
    if ((error as { type?: string })?.type === 'entity.too.large') {
      res.status(413).json({ error: 'document-too-large' } satisfies DocumentError);
      return;
    }
    jsonErrors(error, _req, res, next);
  });
  return router;
}

function decodeName(header: string | string[] | undefined): unknown {
  if (header === undefined) {
    return undefined;
  }
  if (typeof header !== 'string') {
    return null;
  }
  try {
    return decodeURIComponent(header);
  } catch {
    return null;
  }
}
