import fs from 'node:fs';
import path from 'node:path';
import {
  type AuthPort,
  isWorkflowRoleAllowed,
  parseAllowedRoles,
  WorkflowAuthError,
  type WorkflowUser,
} from '@portal/workflow/core';
import { handleGenerateRequest, handleHealthRequest } from '@portal/workflow/server';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const WORKFLOW_DIR = path.join(ROOT, 'workflow');

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.turbo') {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Workflow — Dependency & Isolation Boundaries', () => {
  it('workflow/package.json does not depend on @portal/web or apps/web', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(WORKFLOW_DIR, 'package.json'), 'utf-8')) as {
      name: string;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };

    expect(pkg.name).toBe('@portal/workflow');
    const allDeps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.peerDependencies,
    };
    expect(allDeps['@portal/web']).toBeUndefined();
    expect(Object.values(allDeps).some((v) => v.includes('apps/web'))).toBe(false);
  });

  it('pnpm-workspace.yaml includes workflow and next.config.ts transpiles @portal/workflow', () => {
    const workspaceYaml = fs.readFileSync(path.join(ROOT, 'pnpm-workspace.yaml'), 'utf-8');
    expect(workspaceYaml).toContain('"workflow"');

    const nextConfig = fs.readFileSync(path.join(ROOT, 'apps/web/next.config.ts'), 'utf-8');
    expect(nextConfig).toContain("'@portal/workflow'");
  });

  it('workflow/ source files never import from apps/web or @portal/web', () => {
    const files = collectSourceFiles(path.join(WORKFLOW_DIR, 'src'));
    expect(files.length).toBeGreaterThan(0);

    const forbiddenPatterns = [
      /from\s+['"][^'"]*apps\/web/,
      /from\s+['"]@portal\/web/,
      /from\s+['"]@\//,
      /import\s*\(\s*['"][^'"]*apps\/web/,
      /import\s*\(\s*['"]@portal\/web/,
      /require\s*\(\s*['"][^'"]*apps\/web/,
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const pattern of forbiddenPatterns) {
        expect(
          pattern.test(content),
          `Forbidden cross-boundary import matching ${pattern} in ${path.relative(ROOT, file)}`,
        ).toBe(false);
      }
    }
  });

  it('workflow/src/core/ remains framework-agnostic (no next or react imports)', () => {
    const coreFiles = collectSourceFiles(path.join(WORKFLOW_DIR, 'src/core'));
    expect(coreFiles.length).toBeGreaterThan(0);

    const frameworkPatterns = [
      /from\s+['"]next(?:\/[^'"]*)?['"]/,
      /from\s+['"]react(?:\/[^'"]*)?['"]/,
      /from\s+['"]next-auth/,
    ];

    for (const file of coreFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const pattern of frameworkPatterns) {
        expect(
          pattern.test(content),
          `Framework coupling matching ${pattern} in ${path.relative(ROOT, file)}`,
        ).toBe(false);
      }
    }
  });
});

describe('Workflow — AuthPort & Thin API Guard', () => {
  it('parseAllowedRoles defaults to admin, editor, viewer', () => {
    expect(parseAllowedRoles(undefined)).toEqual(['admin', 'editor', 'viewer']);
    expect(parseAllowedRoles('')).toEqual(['admin', 'editor', 'viewer']);
    expect(parseAllowedRoles('admin, editor')).toEqual(['admin', 'editor']);
  });

  it('isWorkflowRoleAllowed validates against allowed roles', () => {
    expect(isWorkflowRoleAllowed('viewer', ['admin', 'editor', 'viewer'])).toBe(true);
    expect(isWorkflowRoleAllowed('admin', ['admin'])).toBe(true);
    expect(isWorkflowRoleAllowed('viewer', ['admin'])).toBe(false);
    expect(isWorkflowRoleAllowed(null, ['admin', 'editor', 'viewer'])).toBe(false);
  });

  it('API handlers return 401 when unauthenticated and 403 when forbidden', async () => {
    const unauthPort: AuthPort = {
      async getCurrentUser() {
        return null;
      },
      async requireUser() {
        throw new WorkflowAuthError('Authentication required', 401);
      },
      isRoleAllowed: () => false,
    };

    const healthRes = await handleHealthRequest(
      new Request('http://localhost/api/workflow/health'),
      {
        auth: unauthPort,
      },
    );
    expect(healthRes.status).toBe(401);

    const genRes = await handleGenerateRequest(
      new Request('http://localhost/api/workflow/generate', { method: 'POST' }),
      { auth: unauthPort },
    );
    expect(genRes.status).toBe(401);

    const forbiddenPort: AuthPort = {
      async getCurrentUser() {
        return { id: 'u1', role: 'guest' };
      },
      async requireUser() {
        throw new WorkflowAuthError('Forbidden', 403);
      },
      isRoleAllowed: () => false,
    };

    const forbiddenRes = await handleHealthRequest(
      new Request('http://localhost/api/workflow/health'),
      { auth: forbiddenPort },
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it('handleHealthRequest returns 200 with user metadata for authenticated user', async () => {
    const user: WorkflowUser = { id: 'user_123', role: 'viewer', name: 'Alice' };
    const authPort: AuthPort = {
      async getCurrentUser() {
        return user;
      },
      async requireUser() {
        return user;
      },
      isRoleAllowed: (role) => isWorkflowRoleAllowed(role, ['admin', 'editor', 'viewer']),
    };

    const res = await handleHealthRequest(new Request('http://localhost/api/workflow/health'), {
      auth: authPort,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      module: string;
      user: { id: string; role: string };
    };
    expect(json.ok).toBe(true);
    expect(json.module).toBe('@portal/workflow');
    expect(json.user.id).toBe('user_123');
    expect(json.user.role).toBe('viewer');
  });
});
