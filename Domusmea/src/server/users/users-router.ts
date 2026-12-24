import express, { Router } from 'express';
import { UserList } from '../../shared/auth';
import { jsonErrors, validationError } from '../api-errors';
import { accountOf } from '../auth/access-control';
import { AuthRepository, DuplicateUsernameError } from '../auth/auth-repository';
import { hashPassword } from '../auth/passwords';
import { withId } from '../route-params';
import { createUserInputSchema, updateUserRoleInputSchema } from './users-input';

export function createUsersRouter(repository: () => AuthRepository): Router {
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));

  router.get('/', (_req, res) => {
    res.json({
      users: repository().listUsers(),
      roles: repository().listRoles(),
    } satisfies UserList);
  });

  router.post('/', async (req, res, next) => {
    const input = createUserInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    if (!roleExists(repository(), input.data.roleId)) {
      res.status(400).json({ error: 'invalid', fields: { roleId: ['Unknown role'] } });
      return;
    }
    try {
      const passwordHash = await hashPassword(input.data.password);
      res
        .status(201)
        .json(repository().createUser(input.data.username, passwordHash, input.data.roleId));
    } catch (error) {
      if (error instanceof DuplicateUsernameError) {
        res.status(400).json({ error: 'invalid', fields: { username: ['Already in use'] } });
        return;
      }
      next(error);
    }
  });

  router.put('/:id/role', (req, res) => {
    const input = updateUserRoleInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    if (!roleExists(repository(), input.data.roleId)) {
      res.status(400).json({ error: 'invalid', fields: { roleId: ['Unknown role'] } });
      return;
    }
    const result = withId(req.params.id, (id) => {
      const target = repository().getUser(id);
      if (!target) {
        return 'not-found' as const;
      }
      if (id === accountOf(res).id) {
        return 'own-role' as const;
      }
      if (input.data.roleId === target.roleId) {
        return target;
      }
      if (target.role === 'Owner' && repository().countOwners() <= 1) {
        return 'last-owner' as const;
      }
      return repository().updateUserRole(id, input.data.roleId);
    });
    if (result === 'not-found') {
      res.status(404).json({ error: 'not-found' });
    } else if (result === 'own-role' || result === 'last-owner') {
      res.status(409).json({ error: result });
    } else if (result) {
      res.json(result);
    } else {
      res.status(404).json({ error: 'not-found' });
    }
  });

  router.delete('/:id', (req, res) => {
    const result = withId(req.params.id, (id) => {
      const target = repository().getUser(id);
      if (!target) {
        return 'not-found' as const;
      }
      if (id === accountOf(res).id) {
        return 'own-account' as const;
      }
      if (target.role === 'Owner' && repository().countOwners() <= 1) {
        return 'last-owner' as const;
      }
      return repository().deleteUser(id);
    });
    if (result === 'not-found') {
      res.status(404).json({ error: 'not-found' });
    } else if (result === 'own-account' || result === 'last-owner') {
      res.status(409).json({ error: result });
    } else {
      res.status(result ? 204 : 404).end();
    }
  });

  router.use(jsonErrors);
  return router;
}

function roleExists(repository: AuthRepository, roleId: number): boolean {
  return repository.listRoles().some((role) => role.id === roleId);
}
