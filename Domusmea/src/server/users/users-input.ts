import { z } from 'zod';
import {
  CreateUserInput,
  DEFAULT_PASSWORD,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  UpdateUserRoleInput,
  USERNAME_PATTERN,
} from '../../shared/auth';

export const createUserInputSchema = z
  .strictObject({
    username: z
      .string()
      .trim()
      .regex(USERNAME_PATTERN, 'Use 3 to 32 letters, digits, ".", "_" or "-"'),
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH)
      .max(MAX_PASSWORD_LENGTH)
      .regex(/^\P{Cc}*$/u, 'Must not contain control characters'),
    roleId: z.number().int().positive(),
  })
  .refine(
    ({ username, password }) =>
      ![DEFAULT_PASSWORD, username.toLowerCase()].includes(password.toLowerCase()),
    { path: ['password'], message: 'Must differ from the username and the default password' },
  ) satisfies z.ZodType<CreateUserInput, unknown>;

export const updateUserRoleInputSchema = z.strictObject({
  roleId: z.number().int().positive(),
}) satisfies z.ZodType<UpdateUserRoleInput, unknown>;
