export type WorkflowUserRole = 'admin' | 'editor' | 'viewer';

export const DEFAULT_WF_ALLOWED_ROLES: readonly WorkflowUserRole[] = [
  'admin',
  'editor',
  'viewer',
] as const;

export interface WorkflowUser {
  id: string;
  role: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

export class WorkflowAuthError extends Error {
  readonly status: 401 | 403;
  readonly code: 'UNAUTHORIZED' | 'FORBIDDEN';

  constructor(message: string, status: 401 | 403) {
    super(message);
    this.name = 'WorkflowAuthError';
    this.status = status;
    this.code = status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN';
  }
}

/**
 * Parse comma-separated allowed roles from WF_ALLOWED_ROLES.
 * Falls back to ['admin', 'editor', 'viewer'] when unset or empty.
 */
export function parseAllowedRoles(raw?: string | null): string[] {
  if (!raw || !raw.trim()) {
    return [...DEFAULT_WF_ALLOWED_ROLES];
  }
  const parsed = raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : [...DEFAULT_WF_ALLOWED_ROLES];
}

/**
 * Check whether a user role is permitted to access the workflow module.
 */
export function isWorkflowRoleAllowed(
  role: string | undefined | null,
  allowedRoles?: string[],
): boolean {
  if (!role) return false;
  const normalized = role.trim().toLowerCase();
  const list = allowedRoles ?? parseAllowedRoles(process.env.WF_ALLOWED_ROLES);
  return list.includes(normalized);
}

/**
 * Hexagonal AuthPort separating @portal/workflow from the host auth implementation (e.g. NextAuth v5).
 */
export interface AuthPort {
  getCurrentUser(req?: Request): Promise<WorkflowUser | null>;
  requireUser(req?: Request): Promise<WorkflowUser>;
  isRoleAllowed(role: string): boolean;
}
