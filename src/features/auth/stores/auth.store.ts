import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { LoginCredentials } from '../domain/models/credentials.model'
import type { AppRole, AuthSession, PendingLogin, User } from '../domain/models/user.model'
import { LoginUseCase } from '../domain/usecases/login.usecase'
import { ActivateRoleUseCase } from '../domain/usecases/activate-role.usecase'
import { LogoutUseCase } from '../domain/usecases/logout.usecase'
import { AuthRepositoryImpl, buildUserFromToken } from '../data/repositories/auth.repository.impl'
import { mapIdpErrorMessage } from '../domain/errors/idp-error.mapper'
import {
  authTokenVersion,
  clearAuthToken,
  readAuthToken,
  readCachedRoles,
  readRefreshToken,
  readSkinnyRefreshToken,
  writeAuthToken,
  writeCachedRoles,
  writeRefreshToken,
  writeSkinnyRefreshToken,
} from '../services/token.storage'
import { isTokenValid } from '../services/claims.service'
import {
  executeFatRefresh,
  executeSkinnyRefresh,
  resetRefreshState,
} from '@core/infrastructure/http/idp.client'
import { APP_CONFIG } from '@core/config/app.config'
import { ROLE_PERMISSIONS } from '@features/main/constants/role-permissions'
import type { RoutePermission } from '@features/main/constants/role-permissions'

export type LoginActionResult = 'authorized' | 'needs-role' | 'no-roles' | null

export const useAuthStore = defineStore('auth', () => {
  // --- DEPENDENCIES ---
  const authRepository = new AuthRepositoryImpl()
  const loginUseCase = new LoginUseCase(authRepository)
  const activateRoleUseCase = new ActivateRoleUseCase(authRepository)
  const logoutUseCase = new LogoutUseCase(authRepository)

  // --- STATE (in-memory only, never localStorage for tokens [M13]) ---
  const user = ref<User | null>(null)
  const roles = ref<AppRole[]>([])
  const activeRole = ref<AppRole | null>(null)
  const pendingLogin = ref<PendingLogin | null>(null)
  const skinnyToken = ref<string | null>(null)
  const trackingId = ref<number | undefined>(undefined)
  const loading = ref(false)
  const error = ref('')
  const isInitialized = ref(false)

  // --- GETTERS ---
  const token = computed<string | null>(() => {
    void authTokenVersion.value
    return readAuthToken()
  })

  const isAuthenticated = computed(() => {
    void authTokenVersion.value
    const currentToken = readAuthToken()
    return isTokenValid(currentToken, 30)
  })

  const tokenExpiresAt = computed(() =>
    user.value?.exp ? new Date(user.value.exp * 1000) : null,
  )

  const roleIds = computed(() => roles.value.map((r) => r.roleId))

  const pendingRoles = computed<AppRole[]>(() => pendingLogin.value?.roles ?? [])
  const hasPendingLogin = computed(() => pendingLogin.value !== null)

  const activeRoleDomainCode = computed<string | null>(
    () => activeRole.value?.domainCode ?? user.value?.domainCode ?? user.value?.authority ?? null,
  )

  const authority = computed<string | undefined>(
    () => activeRole.value?.authority ?? user.value?.authority,
  )

  const activePermissions = computed<RoutePermission[]>(() => {
    const code = activeRoleDomainCode.value
    if (!code) return []
    return ROLE_PERMISSIONS[code]?.routes ?? []
  })

  const allowedPaths = computed(() => activePermissions.value.map((r) => r.path))

  // --- INTERNAL HELPERS ---
  function cleanupLegacyStorage() {
    if (typeof localStorage === 'undefined') return
    const ns = APP_CONFIG.APP_CODE
    localStorage.removeItem('authToken')
    localStorage.removeItem(`${ns}:authRoles`)
    localStorage.removeItem(`${ns}:authActiveRole`)
    localStorage.removeItem(`${ns}:authWorker`)
  }

  function clearLocalSession() {
    clearAuthToken()
    user.value = null
    roles.value = []
    activeRole.value = null
    pendingLogin.value = null
    skinnyToken.value = null
    trackingId.value = undefined
  }

  function applySession(session: AuthSession) {
    writeAuthToken(session.token)
    if (session.refreshToken) {
      writeRefreshToken(session.refreshToken, session.refreshExpiresIn)
    }
    if (session.skinnyRefreshToken) {
      writeSkinnyRefreshToken(session.skinnyRefreshToken, session.skinnyRefreshExpiresIn)
    }
    writeCachedRoles(session.roles, session.refreshExpiresIn ?? session.skinnyRefreshExpiresIn)

    user.value = session.profile
    roles.value = session.roles
    activeRole.value = session.activeRole
    skinnyToken.value = session.skinnyToken ?? null
    trackingId.value = session.trackingId
    pendingLogin.value = null
    error.value = ''
  }

  function hydrateFromToken(fatToken: string) {
    const profile = buildUserFromToken(fatToken)
    user.value = profile

    const cachedRoles = readCachedRoles()
    const matchedRole =
      cachedRoles.find((r) => profile.roleId && r.roleId === profile.roleId) ??
      cachedRoles.find((r) => profile.authority && r.authority === profile.authority) ??
      null

    const reconstructedRole: AppRole = matchedRole ?? {
      roleId: profile.roleId ?? 0,
      roleName: profile.authority || 'Rol activo',
      roleDescription: profile.authority || 'Rol activo',
      authority: profile.authority,
      domainCode: profile.domainCode || profile.authority || String(profile.roleId ?? ''),
    }

    activeRole.value = reconstructedRole
    roles.value = cachedRoles.length > 0 ? cachedRoles : [reconstructedRole]
  }

  // --- ROLE & ROUTE UTILITIES ---
  function hasRole(roleId: number): boolean {
    return roleIds.value.includes(roleId) || user.value?.roleId === roleId
  }

  function hasAnyRole(ids: number[]): boolean {
    return ids.some((id) => hasRole(id))
  }

  function canAccessRoute(path: string): boolean {
    if (path === '/' || path === '') {
      return true
    }
    return allowedPaths.value.some((allowed) => path.startsWith(allowed))
  }

  function canActIn(path: string): boolean {
    const perm = activePermissions.value.find((r) => path.startsWith(r.path))
    if (!perm) return false
    return perm.canActions !== false
  }

  function shouldFilterByCencos(path: string): boolean {
    const perm = activePermissions.value.find((r) => path.startsWith(r.path))
    if (!perm) return false
    return perm.filterByCencos === true
  }

  // --- ACTIONS ---

  /**
   * Startup session bootstrap (equivalent to StandaloneSessionManager.initialize):
   * After a page reload (F5), the in-memory token is gone. If the SameSite=Strict
   * refresh cookie is present, silently requests a new fat token via /auth/login_by_role/refresh.
   */
  async function initializeSession(): Promise<boolean> {
    cleanupLegacyStorage()

    let currentToken = readAuthToken()
    if (!currentToken && readRefreshToken()) {
      try {
        currentToken = (await executeFatRefresh()).token
      } catch {
        clearLocalSession()
        isInitialized.value = true
        return false
      }
    }

    if (currentToken && isTokenValid(currentToken, 30)) {
      hydrateFromToken(currentToken)
      isInitialized.value = true
      return true
    }

    clearLocalSession()
    isInitialized.value = true
    return false
  }

  async function login(credentials: LoginCredentials): Promise<LoginActionResult> {
    loading.value = true
    error.value = ''

    try {
      const outcome = await loginUseCase.execute(credentials)

      if (outcome.kind === 'no-roles') {
        error.value = 'Tu cuenta no tiene roles asignados para esta aplicación.'
        clearLocalSession()
        return 'no-roles'
      }

      if (outcome.kind === 'needs-role') {
        pendingLogin.value = outcome.pending
        return 'needs-role'
      }

      applySession(outcome.session)
      return 'authorized'
    } catch (err) {
      error.value = mapIdpErrorMessage(err)
      clearLocalSession()
      return null
    } finally {
      loading.value = false
    }
  }

  async function activateRole(roleId: number): Promise<boolean> {
    if (!pendingLogin.value) return false
    loading.value = true
    error.value = ''

    try {
      const session = await activateRoleUseCase.execute({
        pending: pendingLogin.value,
        roleId,
      })
      applySession(session)
      return true
    } catch (err) {
      error.value = mapIdpErrorMessage(err)
      return false
    } finally {
      loading.value = false
    }
  }

  /**
   * Switches to another role in-session by exchanging the skinny token for a new fat token.
   * After a page reload (F5), silently renews the skinny token via /auth/refresh first ([M8]).
   */
  async function switchRole(domainCodeOrRoleId: string | number): Promise<boolean> {
    const target = roles.value.find(
      (r) => r.domainCode === domainCodeOrRoleId || r.roleId === Number(domainCodeOrRoleId),
    )
    if (!target) return false

    loading.value = true
    error.value = ''
    try {
      let currentSkinny = skinnyToken.value
      if (!isTokenValid(currentSkinny, 30)) {
        if (!readSkinnyRefreshToken()) return false
        currentSkinny = (await executeSkinnyRefresh()).token
        skinnyToken.value = currentSkinny
      }

      if (!currentSkinny) return false

      const session = await activateRoleUseCase.execute({
        pending: {
          skinnyToken: currentSkinny,
          trackingId: trackingId.value,
          roles: roles.value,
        },
        roleId: target.roleId,
      })
      applySession(session)
      return true
    } catch (err) {
      error.value = mapIdpErrorMessage(err)
      return false
    } finally {
      loading.value = false
    }
  }

  function clearError() {
    error.value = ''
  }

  function cancelPendingLogin() {
    pendingLogin.value = null
    error.value = ''
  }

  function handleForceLogout() {
    resetRefreshState()
    clearLocalSession()
  }

  async function logout(): Promise<void> {
    const currentTrackingId = trackingId.value
    const currentRefreshToken = readRefreshToken()
    const currentSkinnyRefreshToken = readSkinnyRefreshToken()

    resetRefreshState()
    clearLocalSession()
    cleanupLegacyStorage()

    await logoutUseCase.execute({
      trackingId: currentTrackingId,
      refreshToken: currentRefreshToken,
    })

    if (currentSkinnyRefreshToken && currentSkinnyRefreshToken !== currentRefreshToken) {
      await logoutUseCase.execute({
        refreshToken: currentSkinnyRefreshToken,
      })
    }
  }

  return {
    token,
    user,
    roles,
    roleIds,
    activeRole,
    activeRoleDomainCode,
    authority,
    activePermissions,
    allowedPaths,
    isAuthenticated,
    tokenExpiresAt,
    pendingRoles,
    hasPendingLogin,
    loading,
    error,
    isInitialized,
    initializeSession,
    login,
    activateRole,
    switchRole,
    clearError,
    cancelPendingLogin,
    handleForceLogout,
    logout,
    hasRole,
    hasAnyRole,
    canAccessRoute,
    canActIn,
    shouldFilterByCencos,
  }
})
