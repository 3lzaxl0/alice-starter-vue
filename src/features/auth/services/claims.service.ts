import { jwtDecode } from 'jwt-decode'

export interface JwtClaims {
  sub?: string
  name?: string
  nombre?: string
  nroDoc?: string
  tipoDoc?: string
  department?: string
  language?: string
  idioma?: string
  companyCode?: string
  appCode?: string
  appId?: number
  roleId?: number
  authority?: string
  domainCode?: string | null
  isKiosk?: boolean
  flagCambio?: string
  funcion?: string
  originCode?: string
  timeout?: number
  iat?: number
  exp?: number
  [key: string]: unknown
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

export function readClaims(token: string | null): JwtClaims | null {
  if (!token) return null
  try {
    return jwtDecode<JwtClaims>(token)
  } catch {
    return null
  }
}

export function isTokenValid(token: string | null, skewSeconds = 30): boolean {
  const exp = readClaims(token)?.exp
  if (!exp) return false
  return exp > Math.floor(Date.now() / 1000) + skewSeconds
}

export function readSubject(token: string | null): string | null {
  return nonEmptyString(readClaims(token)?.sub)
}

export function readName(token: string | null): string | null {
  const claims = readClaims(token)
  return nonEmptyString(claims?.name) ?? nonEmptyString(claims?.nombre)
}

export function readAuthorities(token: string | null): string[] {
  const authority = nonEmptyString(readClaims(token)?.authority)
  return authority ? [authority] : []
}

export function readLanguage(token: string | null): string | null {
  const claims = readClaims(token)
  return nonEmptyString(claims?.language) ?? nonEmptyString(claims?.idioma)
}

export function readRoleId(token: string | null): number | null {
  const roleId = readClaims(token)?.roleId
  return typeof roleId === 'number' && Number.isFinite(roleId) ? roleId : null
}
