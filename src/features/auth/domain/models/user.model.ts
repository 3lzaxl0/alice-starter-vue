/**
 * Authenticated user profile decoded from the IdP fat token (or skinny token fallback).
 *
 * Fat token claims ([M2.2]):
 *   sub, name, department, language, companyCode, appCode, appId,
 *   roleId, authority, domainCode, isKiosk, iat, exp
 */
export interface User {
  sub: string
  name: string
  /** Alias kept for compatibility with views reading `nombre` */
  nombre?: string
  department?: string
  language?: string
  companyCode?: string
  appCode?: string
  appId?: number
  roleId?: number
  authority?: string
  domainCode?: string | null
  isKiosk?: boolean
  /** Legacy / skinny-token optional fields */
  nroDoc?: string
  tipoDoc?: string
  codUser?: string
  flagCambio?: string
  iat?: number
  exp?: number
  [key: string]: unknown
}

/**
 * Represents a role returned by the IdP for this application.
 */
export interface AppRole {
  roleId: number
  roleName: string
  roleType?: string
  roleDescription?: string
  shortName?: string
  authority?: string
  domainCode: string
}

/**
 * Intermediate login state after obtaining the skinny token when the user
 * has multiple roles and must explicitly select one ([M6] / [M16]).
 */
export interface PendingLogin {
  skinnyToken: string
  refreshToken?: string
  refreshExpiresIn?: number
  trackingId?: number
  appId?: number
  appName?: string
  appTitle?: string
  roles: AppRole[]
}

/**
 * Complete authenticated session backed by a fat token.
 */
export interface AuthSession {
  token: string
  refreshToken?: string
  refreshExpiresIn?: number
  skinnyToken?: string
  skinnyRefreshToken?: string
  skinnyRefreshExpiresIn?: number
  trackingId?: number
  appId?: number
  appName?: string
  appTitle?: string
  roles: AppRole[]
  activeRole: AppRole
  profile: User
}

export type LoginOutcome =
  | { kind: 'authorized'; session: AuthSession }
  | { kind: 'needs-role'; pending: PendingLogin }
  | { kind: 'no-roles' }
