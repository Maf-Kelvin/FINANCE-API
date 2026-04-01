import { Request, Response, NextFunction } from 'express';
import * as recordsService from './records.service';
import {
  createRecordSchema,
  updateRecordSchema,
  recordIdParamSchema,
  listRecordsSchema,
} from './records.schema';
import { sendSuccess } from '../../utils/response';
import { UnauthorizedError } from '../../utils/errors';

export async function listRecords(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { query } = listRecordsSchema.parse({ query: req.query });
    const result = await recordsService.listRecords(query, req.user);
    sendSuccess(res, result.records, { meta: result.meta });
  } catch (err) { next(err); }
}

export async function getRecord(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { params } = recordIdParamSchema.parse({ params: req.params });
    const record = await recordsService.getRecord(params.id, req.user);
    sendSuccess(res, { record });
  } catch (err) { next(err); }
}

export async function createRecord(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { body } = createRecordSchema.parse({ body: req.body });
    const record = await recordsService.createRecord(body, req.user);
    sendSuccess(res, { record }, { statusCode: 201, message: 'Record created' });
  } catch (err) { next(err); }
}

export async function updateRecord(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { params, body } = updateRecordSchema.parse({ params: req.params, body: req.body });
    const record = await recordsService.updateRecord(params.id, body, req.user);
    sendSuccess(res, { record }, { message: 'Record updated' });
  } catch (err) { next(err); }
}

export async function deleteRecord(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const { params } = recordIdParamSchema.parse({ params: req.params });
    await recordsService.deleteRecord(params.id, req.user);
    sendSuccess(res, null, { message: 'Record deleted' });
  } catch (err) { next(err); }
}
