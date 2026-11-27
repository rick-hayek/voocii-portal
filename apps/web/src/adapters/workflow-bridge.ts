import { uploadToR2 } from '@portal/api';
import {
  type AuthPort,
  isWorkflowRoleAllowed,
  parseAllowedRoles,
  WorkflowAuthError,
  type WorkflowUser,
} from '@portal/workflow/core';
import { auth } from '@/auth';

export const uploadWorkflowImageToR2 = uploadToR2;

/**
 * Portal NextAuth v5 adapter implementing @portal/workflow's AuthPort.
 * Keeps all NextAuth / Portal dependencies confined to apps/web.
 */
export const workflowAuthPort: AuthPort = {
  async getCurrentUser(): Promise<WorkflowUser | null> {
    const session = await auth();
    if (!session?.user?.id) {
      return null;
    }

    return {
      id: session.user.id,
      role: session.user.role || 'viewer',
      name: session.user.name ?? null,
      email: session.user.email ?? null,
      image: session.user.image ?? null,
    };
  },

  async requireUser(): Promise<WorkflowUser> {
    const user = await this.getCurrentUser();
    if (!user) {
      throw new WorkflowAuthError('Authentication required to access workflow', 401);
    }
    if (!this.isRoleAllowed(user.role)) {
      throw new WorkflowAuthError('Your role is not permitted to access workflow', 403);
    }
    return user;
  },

  isRoleAllowed(role: string): boolean {
    const allowedRoles = parseAllowedRoles(process.env.WF_ALLOWED_ROLES);
    return isWorkflowRoleAllowed(role, allowedRoles);
  },
};
