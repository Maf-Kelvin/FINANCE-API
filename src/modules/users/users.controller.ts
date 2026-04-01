import { Request, Response, NextFunction } from 'express';
import * as usersService from './users.service';
import {
  createUserSchema,
  updateUserSchema,
  updateRoleSchema,
  updateStatusSchema,
  userIdParamSchema,
  listUsersSchema,
} from './users.schema';
import { sendSuccess } from '../../utils/response';
import { UnauthorizedError } from '../../utils/errors';

export async function listUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const { query } = listUsersSchema.parse({ query: req.query });
    const result = await usersService.listUsers(query);
    sendSuccess(res, result.users, { meta: result.meta });
  } catch (err) { next(err); }
}

export async function getUser(req: Request, res: Response, next: NextFunction) {
  try {
    const { params } = userIdParamSchema.parse({ params: req.params });
    const user = await usersService.getUserById(params.id);
    sendSuccess(res, { user });
  } catch (err) { next(err); }
}

export async function createUser(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { body } = createUserSchema.parse({ body: req.body });
    const user = await usersService.createUser(body, req.user.id);
    sendSuccess(res, { user }, { statusCode: 201, message: 'User created' });
  } catch (err) { next(err); }
}

export async function updateUser(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { params, body } = updateUserSchema.parse({ params: req.params, body: req.body });
    const user = await usersService.updateUser(params.id, body, req.user.id);
    sendSuccess(res, { user }, { message: 'User updated' });
  } catch (err) { next(err); }
}

export async function updateRole(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { params, body } = updateRoleSchema.parse({ params: req.params, body: req.body });
    const user = await usersService.updateRole(params.id, body, req.user.id);
    sendSuccess(res, { user }, { message: 'Role updated' });
  } catch (err) { next(err); }
}

export async function updateStatus(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { params, body } = updateStatusSchema.parse({ params: req.params, body: req.body });
    const user = await usersService.updateStatus(params.id, body, req.user.id);
    sendSuccess(res, { user }, { message: 'Status updated' });
  } catch (err) { next(err); }
}

export async function deleteUser(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { params } = userIdParamSchema.parse({ params: req.params });
    await usersService.deleteUser(params.id, req.user.id);
    sendSuccess(res, null, { message: 'User deleted' });
  } catch (err) { next(err); }
}
