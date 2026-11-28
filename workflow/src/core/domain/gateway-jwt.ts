import { jwtVerify, SignJWT } from 'jose';
import { AIGatewayError, type AIGatewayRole } from '../ports/ai-gateway';

/**
 * Map Portal roles (admin | editor | viewer) to AI Gateway roles (admin | vip | user).
 */
export function mapPortalRoleToGatewayRole(role: string | undefined | null): AIGatewayRole {
  const normalized = (role ?? '').trim().toLowerCase();
  if (normalized === 'admin') return 'admin';
  if (normalized === 'editor') return 'vip';
  return 'user';
}

/**
 * Normalize AI Gateway base URL by stripping trailing slashes.
 * Expects the value configured by an admin in `/admin/workflow` (e.g. `https://ai.voocii.com/v1`).
 */
export function normalizeGatewayBaseUrl(baseUrl?: string | null): string {
  const value = (baseUrl ?? '').trim();
  if (!value) {
    throw new AIGatewayError(
      'AI Gateway Base URL is not configured. Please configure it in /admin/workflow.',
      400,
      'CONFIG_ERROR',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new AIGatewayError('Invalid AI Gateway Base URL format', 400, 'CONFIG_ERROR');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AIGatewayError('AI Gateway Base URL must use HTTP or HTTPS', 400, 'CONFIG_ERROR');
  }

  return value.replace(/\/+$/, '');
}

export interface SignGatewayJwtInput {
  userId: string;
  role: string;
  secret?: string;
  issuer?: string | null;
  audience?: string | null;
  expiresIn?: string;
}

/**
 * Sign a short-lived HS256 JWT for AI Gateway authentication.
 * Only writes `iss` / `aud` claims when the corresponding values are non-empty.
 */
export async function signGatewayJwt(input: SignGatewayJwtInput): Promise<string> {
  const secret = (input.secret ?? process.env.WF_AI_GATEWAY_JWT_SECRET ?? '').trim();
  if (!secret) {
    throw new AIGatewayError('WF_AI_GATEWAY_JWT_SECRET is not configured', 500, 'CONFIG_ERROR');
  }

  const gatewayRole = mapPortalRoleToGatewayRole(input.role);
  const jwt = new SignJWT({ role: gatewayRole })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(input.userId)
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(input.expiresIn ?? '5m');

  const issuer = (input.issuer ?? '').trim();
  if (issuer) {
    jwt.setIssuer(issuer);
  }

  const audience = (input.audience ?? '').trim();
  if (audience) {
    jwt.setAudience(audience);
  }

  return jwt.sign(new TextEncoder().encode(secret));
}

export async function verifyGatewayJwt(
  token: string,
  options: { secret: string; issuer?: string; audience?: string },
) {
  return jwtVerify(token, new TextEncoder().encode(options.secret), {
    algorithms: ['HS256'],
    ...(options.issuer ? { issuer: options.issuer } : {}),
    ...(options.audience ? { audience: options.audience } : {}),
  });
}
