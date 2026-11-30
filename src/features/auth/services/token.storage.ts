import { ref } from 'vue'
import { APP_CONFIG } from '@core/config/app.config'
import type { AppRole } from '../domain/models/user.model'

/**
 * In-memory fat access token storage + SameSite=Strict cookies for:
 * - Fat refresh token (`<app>_refresh`)
 * - Skinny refresh token (`<app>_skinny_refresh`) for in-session role switching after F5 ([M8])
 * - Cached role list (`<app>_roles`) so the sidebar role selector survives F5
 *
 * Follows IdP Manual [M13] & @desarolloaipsa/ft_vue_mfe_child_sdk:
 * - Access token lives strictly in memory (never in localStorage).
 */
let accessToken: string | null = null

/** Reactive counter bumped whenever the in-memory access token changes. */
export const authTokenVersion = ref(0)

function bumpVersion() {
  authTokenVersion.value += 1
}

function cookieKey(suffix: string): string {
  return `${APP_CONFIG.APP_CODE.toLowerCase()}_${suffix}`
}

function cookieAttributes(): string {
  const basePath = import.meta.env.BASE_URL || '/'
  const secure =
    typeof window !== 'undefined' && window.location.protocol === 'https:' ? ';Secure' : ''
  return `;Path=${basePath};SameSite=Strict${secure}`
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  try {
    const prefix = `${name}=`
    const entry = document.cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(prefix))
      ?.slice(prefix.length)
    return entry ? decodeURIComponent(entry) : null
  } catch {
    return null
  }
}

function writeCookie(name: string, value: string, expiresInSeconds?: number): void {
  if (typeof document === 'undefined') return
  const expires =
    expiresInSeconds && expiresInSeconds > 0
      ? `;Expires=${new Date(Date.now() + expiresInSeconds * 1000).toUTCString()}`
      : ''
  document.cookie = `${name}=${encodeURIComponent(value)}${expires}${cookieAttributes()}`
}

function deleteCookie(name: string): void {
  if (typeof document === 'undefined') return
  document.cookie = `${name}=;Expires=Thu, 01 Jan 1970 00:00:00 GMT${cookieAttributes()}`
}

// --- In-memory fat access token ---

export function readAuthToken(): string | null {
  return accessToken
}

export function writeAuthToken(token: string | null): void {
  accessToken = token?.trim() || null
  bumpVersion()
}

// --- Fat refresh token cookie ---

export function readRefreshToken(): string | null {
  return readCookie(cookieKey('refresh'))
}

export function writeRefreshToken(refreshToken: string, expiresInSeconds?: number): void {
  writeCookie(cookieKey('refresh'), refreshToken, expiresInSeconds)
}

export function clearRefreshToken(): void {
  deleteCookie(cookieKey('refresh'))
}

// --- Skinny refresh token cookie (for switching roles after F5, [M8]) ---

export function readSkinnyRefreshToken(): string | null {
  return readCookie(cookieKey('skinny_refresh'))
}

export function writeSkinnyRefreshToken(refreshToken: string, expiresInSeconds?: number): void {
  writeCookie(cookieKey('skinny_refresh'), refreshToken, expiresInSeconds)
}

export function clearSkinnyRefreshToken(): void {
  deleteCookie(cookieKey('skinny_refresh'))
}

// --- Cached roles cookie ---

export function readCachedRoles(): AppRole[] {
  const raw = readCookie(cookieKey('roles'))
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as AppRole[]) : []
  } catch {
    return []
  }
}

export function writeCachedRoles(roles: AppRole[], expiresInSeconds?: number): void {
  if (!roles.length) {
    clearCachedRoles()
    return
  }
  const compact = roles.map((r) => ({
    roleId: r.roleId,
    roleName: r.roleName,
    roleType: r.roleType,
    roleDescription: r.roleDescription,
    shortName: r.shortName,
    authority: r.authority,
    domainCode: r.domainCode,
  }))
  writeCookie(cookieKey('roles'), JSON.stringify(compact), expiresInSeconds)
}

export function clearCachedRoles(): void {
  deleteCookie(cookieKey('roles'))
}

// --- Full cleanup ---

export function clearAuthToken(): void {
  accessToken = null
  clearRefreshToken()
  clearSkinnyRefreshToken()
  clearCachedRoles()
  bumpVersion()
}
