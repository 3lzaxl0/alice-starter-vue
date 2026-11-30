import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import axios from 'axios'
import idpClient from '@core/infrastructure/http/idp.client'
import { APP_CONFIG } from '@core/config/app.config'
import { useAuthStore } from '../stores/auth.store'
import {
  clearAuthToken,
  readAuthToken,
  readCachedRoles,
  readRefreshToken,
  readSkinnyRefreshToken,
  writeCachedRoles,
  writeRefreshToken,
  writeSkinnyRefreshToken,
} from '../services/token.storage'
import { mapIdpErrorMessage } from '../domain/errors/idp-error.mapper'

function createFakeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const body = btoa(JSON.stringify(payload))
  return `${header}.${body}.signature`
}

describe('IdP Auth Flow (two-step skinny -> fat token)', () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600

  const appCode = APP_CONFIG.APP_CODE

  const skinnyToken = createFakeJwt({
    sub: '12345678',
    nombre: 'Juan Perez',
    nroDoc: '12345678',
    appCode,
    exp: futureExp,
  })

  const fatTokenAdmin = createFakeJwt({
    sub: '12345678',
    name: 'Juan Perez',
    department: 'TI',
    language: 'es',
    companyCode: '01',
    appCode,
    appId: 501,
    roleId: 801,
    authority: `ROLE_${appCode}_A`,
    domainCode: 'ADMIN',
    isKiosk: false,
    exp: futureExp,
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('automatically exchanges skinny token for fat token when user has a single role', async () => {
    const postSpy = vi.spyOn(idpClient, 'post')
    postSpy
      .mockResolvedValueOnce({
        data: {
          token: skinnyToken,
          refreshToken: 'skinny-refresh-1',
          refreshExpiresIn: 86400,
          trackingId: 99,
          roles: [
            {
              roleId: 801,
              roleName: 'Administrador',
              roleType: 'A',
              authority: 'ROLE_ABA_A',
              domainCode: 'ADMIN',
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          token: fatTokenAdmin,
          refreshToken: 'fat-refresh-1',
          expiresIn: 7200,
          refreshExpiresIn: 86400,
          trackingId: 99,
        },
      })

    const store = useAuthStore()
    const outcome = await store.login({ username: '12345678', password: 'secret' })

    expect(outcome).toBe('authorized')
    expect(store.isAuthenticated).toBe(true)
    expect(readAuthToken()).toBe(fatTokenAdmin)
    expect(readRefreshToken()).toBe('fat-refresh-1')
    expect(store.user?.sub).toBe('12345678')
    expect(store.user?.name).toBe('Juan Perez')
    expect(store.activeRole?.roleId).toBe(801)
    expect(postSpy).toHaveBeenNthCalledWith(
      2,
      '/auth/login_by_role',
      { appCode, roleId: 801, trackingId: 99 },
      { headers: { Authorization: `Bearer ${skinnyToken}` } },
    )
  })

  it('pauses for explicit role selection when user has multiple roles', async () => {
    const postSpy = vi.spyOn(idpClient, 'post')
    postSpy
      .mockResolvedValueOnce({
        data: {
          token: skinnyToken,
          refreshToken: 'skinny-refresh-2',
          trackingId: 100,
          roles: [
            { roleId: 801, roleName: 'Admin', roleType: 'A', authority: 'ROLE_ABA_A' },
            { roleId: 802, roleName: 'Operador', roleType: 'O', authority: 'ROLE_ABA_O' },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          token: fatTokenAdmin,
          refreshToken: 'fat-refresh-2',
          refreshExpiresIn: 86400,
          trackingId: 100,
        },
      })

    const store = useAuthStore()
    const outcome = await store.login({ username: '12345678', password: 'secret' })

    expect(outcome).toBe('needs-role')
    expect(store.isAuthenticated).toBe(false)
    expect(store.hasPendingLogin).toBe(true)
    expect(store.pendingRoles).toHaveLength(2)

    const activated = await store.activateRole(801)
    expect(activated).toBe(true)
    expect(store.isAuthenticated).toBe(true)
    expect(store.hasPendingLogin).toBe(false)
    expect(readAuthToken()).toBe(fatTokenAdmin)
    expect(readRefreshToken()).toBe('fat-refresh-2')
  })

  it('recovers fat token and cached roles on initializeSession (F5) and supports role switching via skinny refresh', async () => {
    const fatTokenOperador = createFakeJwt({
      sub: '12345678',
      name: 'Juan Perez',
      appCode: 'ABA',
      roleId: 802,
      authority: 'ROLE_ABA_O',
      domainCode: 'OPERADOR',
      exp: futureExp,
    })

    writeRefreshToken('old-fat-refresh', 3600)
    writeSkinnyRefreshToken('old-skinny-refresh', 3600)
    writeCachedRoles(
      [
        {
          roleId: 801,
          roleName: 'ABA_ADMIN',
          roleDescription: 'Administrador del Sistema',
          roleType: 'A',
          authority: 'ROLE_ABA_A',
          domainCode: 'ADMIN',
        },
        {
          roleId: 802,
          roleName: 'ABA_OPE',
          roleDescription: 'Operador de Planta',
          roleType: 'O',
          authority: 'ROLE_ABA_O',
          domainCode: 'OPERADOR',
        },
      ],
      3600,
    )

    const axiosPostSpy = vi
      .spyOn(axios, 'post')
      .mockResolvedValueOnce({
        data: {
          token: fatTokenAdmin,
          refreshToken: 'rotated-fat-refresh',
          refreshExpiresIn: 86400,
        },
      })
      .mockResolvedValueOnce({
        data: {
          token: skinnyToken,
          refreshToken: 'rotated-skinny-refresh',
          refreshExpiresIn: 86400,
        },
      })

    const idpPostSpy = vi.spyOn(idpClient, 'post').mockResolvedValueOnce({
      data: {
        token: fatTokenOperador,
        refreshToken: 'fat-refresh-operador',
        refreshExpiresIn: 86400,
      },
    })

    const store = useAuthStore()
    const restored = await store.initializeSession()

    expect(restored).toBe(true)
    expect(store.isAuthenticated).toBe(true)
    expect(store.roles).toHaveLength(2)
    expect(store.activeRole?.roleDescription).toBe('Administrador del Sistema')
    expect(readRefreshToken()).toBe('rotated-fat-refresh')

    // Switch role after F5 (no in-memory skinny token -> refreshes skinny token first)
    const switched = await store.switchRole('OPERADOR')
    expect(switched).toBe(true)
    expect(store.activeRole?.roleId).toBe(802)
    expect(store.activeRole?.roleDescription).toBe('Operador de Planta')
    expect(readAuthToken()).toBe(fatTokenOperador)
    expect(readSkinnyRefreshToken()).toBe('rotated-skinny-refresh')
    expect(axiosPostSpy).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('/auth/refresh'),
      { refreshToken: 'old-skinny-refresh' },
      expect.any(Object),
    )
    expect(idpPostSpy).toHaveBeenCalledWith(
      '/auth/login_by_role',
      { appCode, roleId: 802 },
      { headers: { Authorization: `Bearer ${skinnyToken}` } },
    )
  })

  it('clears memory, cookies (refresh, skinny, roles) and revokes refreshToken in IdP on logout', async () => {
    const postSpy = vi.spyOn(idpClient, 'post')
    postSpy
      .mockResolvedValueOnce({
        data: {
          token: skinnyToken,
          refreshToken: 'skinny-refresh-logout',
          trackingId: 77,
          roles: [
            {
              roleId: 801,
              roleName: 'ABA_ADMIN',
              roleDescription: 'Administrador',
              roleType: 'A',
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          token: fatTokenAdmin,
          refreshToken: 'fat-refresh-logout',
          refreshExpiresIn: 3600,
          trackingId: 77,
        },
      })
      .mockResolvedValueOnce({ data: {} })
      .mockResolvedValueOnce({ data: {} })

    const store = useAuthStore()
    await store.login({ username: '12345678', password: 'secret' })
    expect(readCachedRoles()).toHaveLength(1)

    await store.logout()

    expect(store.isAuthenticated).toBe(false)
    expect(readAuthToken()).toBeNull()
    expect(readRefreshToken()).toBeNull()
    expect(readSkinnyRefreshToken()).toBeNull()
    expect(readCachedRoles()).toEqual([])
    expect(postSpy).toHaveBeenCalledWith(
      '/auth/logout',
      { refreshToken: 'fat-refresh-logout' },
      { params: { trackingId: 77 } },
    )
    expect(postSpy).toHaveBeenCalledWith(
      '/auth/logout',
      { refreshToken: 'skinny-refresh-logout' },
      { params: undefined },
    )
  })

  it('maps IdP ProblemDetail errors by codigo instead of detail', () => {
    const fakeAxiosError = {
      isAxiosError: true,
      response: {
        status: 403,
        data: { codigo: 'error.app.sin.acceso', detail: 'Different language text' },
      },
    }
    expect(mapIdpErrorMessage(fakeAxiosError)).toContain('No tienes acceso autorizado')

    const deviceRevokedError = {
      isAxiosError: true,
      response: {
        status: 400,
        data: { codigo: 'error.equipo.no.vigente' },
      },
    }
    expect(mapIdpErrorMessage(deviceRevokedError)).toContain('soporte TI')
  })
})
