// Single source of truth for all role-based permissions.
// Adding a new permission = one line here, nothing else changes.

export const PERMISSIONS = {
  READ: 'read',
  WRITE: 'write',
  DELETE: 'delete',
  MANAGE_USERS: 'manage_users',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  VIEWER: ['read'],
  ANALYST: ['read', 'write'],
  ADMIN: ['read', 'write', 'delete', 'manage_users'],
};

/**
 * Returns true if the given role has the given permission.
 */
export function hasPermission(role: string, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role] ?? [];
  return perms.includes(permission);
}
