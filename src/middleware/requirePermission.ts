import { Request, Response, NextFunction } from 'express';
import { hasPermission, Permission } from '../config/permissions';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

/**
 * Route-level permission guard.
 *
 * Usage:
 *   router.delete('/:id', authenticate, requirePermission('delete'), handler)
 *
 * This middleware only checks the role permission map — never the DB.
 * Ownership checks (ABAC) are done inside the service layer, not here.
 */
export function requirePermission(...permissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }

    const missing = permissions.find(
      (p) => !hasPermission(req.user!.role, p),
    );

    if (missing) {
      return next(
        new ForbiddenError(
          `Permission denied: '${missing}' required, your role is '${req.user.role}'`,
        ),
      );
    }

    next();
  };
}
