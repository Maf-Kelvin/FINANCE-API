import { Request, Response, NextFunction } from 'express';
import * as dashboardService from './dashboard.service';
import { sendSuccess } from '../../utils/response';
import { z } from 'zod';

export async function getSummary(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await dashboardService.getSummary();
    sendSuccess(res, data);
  } catch (err) { next(err); }
}

export async function getCategoryBreakdown(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await dashboardService.getCategoryBreakdown();
    sendSuccess(res, data);
  } catch (err) { next(err); }
}

export async function getMonthlyTrends(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await dashboardService.getMonthlyTrends();
    sendSuccess(res, data);
  } catch (err) { next(err); }
}

export async function getWeeklyTrends(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await dashboardService.getWeeklyTrends();
    sendSuccess(res, data);
  } catch (err) { next(err); }
}

export async function getRecentActivity(req: Request, res: Response, next: NextFunction) {
  try {
    const { limit } = z.object({
      limit: z.coerce.number().int().min(1).max(50).default(10),
    }).parse(req.query);

    const data = await dashboardService.getRecentActivity(limit);
    sendSuccess(res, data);
  } catch (err) { next(err); }
}
