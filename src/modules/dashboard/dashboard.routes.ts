import { Router } from 'express';
import * as dashboardController from './dashboard.controller';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/requirePermission';

const router = Router();

// All dashboard routes require auth + read permission (all roles)
router.use(authenticate, requirePermission('read'));

/**
 * @swagger
 * /api/dashboard/summary:
 *   get:
 *     tags: [Dashboard]
 *     summary: Get total income, expenses, net balance, and record count
 *     description: Results cached for 5 minutes. Cache invalidated on any record write.
 *     responses:
 *       200:
 *         description: Financial summary
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 totalIncome: 22500
 *                 totalExpenses: 4010
 *                 netBalance: 18490
 *                 totalRecords: 14
 */
router.get('/summary', dashboardController.getSummary);

/**
 * @swagger
 * /api/dashboard/by-category:
 *   get:
 *     tags: [Dashboard]
 *     summary: Get totals grouped by category and type
 *     description: Results cached for 5 minutes.
 *     responses:
 *       200:
 *         description: Category breakdown
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 - category: Salary
 *                   type: INCOME
 *                   total: 12700
 *                   count: 3
 */
router.get('/by-category', dashboardController.getCategoryBreakdown);

/**
 * @swagger
 * /api/dashboard/trends/monthly:
 *   get:
 *     tags: [Dashboard]
 *     summary: Get income vs expense by month (ordered ASC)
 *     description: Uses DATE_TRUNC('month') SQL aggregation. Results cached for 5 minutes.
 *     responses:
 *       200:
 *         description: Monthly trend data
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 - month: "2024-01"
 *                   income: 5000
 *                   expense: 1200
 *                   net: 3800
 */
router.get('/trends/monthly', dashboardController.getMonthlyTrends);

/**
 * @swagger
 * /api/dashboard/trends/weekly:
 *   get:
 *     tags: [Dashboard]
 *     summary: Get income vs expense by week (ordered ASC)
 *     responses:
 *       200:
 *         description: Weekly trend data
 */
router.get('/trends/weekly', dashboardController.getWeeklyTrends);

/**
 * @swagger
 * /api/dashboard/recent:
 *   get:
 *     tags: [Dashboard]
 *     summary: Get most recent financial activity
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 10, maximum: 50 }
 *     responses:
 *       200:
 *         description: Recent records
 */
router.get('/recent', dashboardController.getRecentActivity);

export default router;
