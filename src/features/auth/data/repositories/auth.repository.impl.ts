import { APP_CONFIG } from '@core/config/app.config'
import type { AuthRepository } from '../../domain/repositories/auth.repository'
import type { LoginCredentials } from '../../domain/models/credentials.model'
import type {
  AppRole,
  AuthSession,
  LoginOutcome,
  PendingLogin,
  User,
} from '../../domain/models/user.model'
import {
  AuthRemoteDataSource,
  type IdpLoginByRoleResponseDto,
  type IdpLoginResponseDto,
  type IdpRoleDto,
} from '../datasources/auth.remote.datasource'
import {
  readAuthorities,
  readClaims,
  readLanguage,
  readName,
  readSubject,
} from '../../services/claims.service'

function mapIdpRole(dto: IdpRoleDto): AppRole {
  const authority =
    dto.authority ||
    (dto.roleType ? `ROLE_${APP_CONFIG.APP_CODE}_${dto.roleType}` : undefined)
  return {
    roleId: Number(dto.roleId),
    roleName: dto.roleName || '',
    roleType: dto.roleType,
    roleDescription: dto.roleDescription,
    shortName: dto.shortName,
    authority,
    domainCode: dto.domainCode || authority || String(dto.roleId),
  }
}

export function buildUserFromToken(token: string, fallbackRole?: AppRole): User {
  const claims = readClaims(token) ?? {}
  const name = readName(token) ?? ''
  const sub = readSubject(token) ?? ''
  const authority = readAuthorities(token)[0] ?? fallbackRole?.authority

  return {
    ...claims,
    sub,
    name,
    nombre: name,
    department: typeof claims.department === 'string' ? claims.department : undefined,
    language: readLanguage(token) ?? undefined,
    companyCode: typeof claims.companyCode === 'string' ? claims.companyCode : undefined,
    appCode: typeof claims.appCode === 'string' ? claims.appCode : APP_CONFIG.APP_CODE,
    appId: typeof claims.appId === 'number' ? claims.appId : undefined,
    roleId: typeof claims.roleId === 'number' ? claims.roleId : fallbackRole?.roleId,
    authority,
    domainCode:
      typeof claims.domainCode === 'string'
        ? claims.domainCode
        : (fallbackRole?.domainCode ?? authority ?? null),
    isKiosk: Boolean(claims.isKiosk),
    codUser: sub,
    exp: typeof claims.exp === 'number' ? claims.exp : undefined,
    iat: typeof claims.iat === 'number' ? claims.iat : undefined,
  }
}

function toPendingLogin(dto: IdpLoginResponseDto, roles: AppRole[]): PendingLogin {
  return {
    skinnyToken: dto.token,
    refreshToken: dto.refreshToken,
    refreshExpiresIn: dto.refreshExpiresIn,
    trackingId: dto.trackingId,
    appId: dto.appId,
    appName: dto.appName,
    appTitle: dto.appTitle,
    roles,
  }
}

function toSession(
  pending: PendingLogin,
  fatResponse: IdpLoginByRoleResponseDto,
  selectedRole: AppRole,
): AuthSession {
  const profile = buildUserFromToken(fatResponse.token, selectedRole)
  return {
    token: fatResponse.token,
    refreshToken: fatResponse.refreshToken,
    refreshExpiresIn: fatResponse.refreshExpiresIn,
    skinnyToken: pending.skinnyToken,
    skinnyRefreshToken: pending.refreshToken,
    skinnyRefreshExpiresIn: pending.refreshExpiresIn,
    trackingId: fatResponse.trackingId ?? pending.trackingId,
    appId: pending.appId,
    appName: pending.appName,
    appTitle: pending.appTitle,
    roles: pending.roles,
    activeRole: selectedRole,
    profile,
  }
}

export class AuthRepositoryImpl implements AuthRepository {
  private readonly remoteDataSource: AuthRemoteDataSource

  constructor(remoteDataSource?: AuthRemoteDataSource) {
    this.remoteDataSource = remoteDataSource || new AuthRemoteDataSource()
  }

  /**
   * Two-step IdP login:
   * - Single role -> automatically exchanges skinny token for fat token.
   * - Multiple roles -> returns `needs-role` so the user explicitly chooses ([M6]/[M16]).
   * - Zero roles -> returns `no-roles`.
   */
  async login(credentials: LoginCredentials): Promise<LoginOutcome> {
    const response = await this.remoteDataSource.login(
      credentials.username,
      credentials.password,
    )

    if (!response.token) {
      throw new Error('Token vacío')
    }

    let rawRoles = Array.isArray(response.roles) ? response.roles : []

    // Standalone fallback ([M5]): if /auth/login didn't include roles inline, query standalone-context
    if (rawRoles.length === 0) {
      try {
        const ctx = await this.remoteDataSource.getStandaloneContext(response.token)
        if (Array.isArray(ctx.roles)) {
          rawRoles = ctx.roles
        }
      } catch {
        // Keep rawRoles empty; caller will handle no-roles
      }
    }

    const roles = rawRoles.map(mapIdpRole)
    if (roles.length === 0) {
      return { kind: 'no-roles' }
    }

    const pending = toPendingLogin(response, roles)

    if (roles.length > 1) {
      return { kind: 'needs-role', pending }
    }

    const firstRole = roles[0]!
    const session = await this.activateRole(pending, firstRole.roleId)
    return { kind: 'authorized', session }
  }

  async activateRole(pending: PendingLogin, roleId: number): Promise<AuthSession> {
    const selectedRole = pending.roles.find((r) => r.roleId === roleId)
    if (!selectedRole) {
      throw new Error('El rol seleccionado no pertenece a esta sesión.')
    }

    const fatResponse = await this.remoteDataSource.loginByRole(
      pending.skinnyToken,
      roleId,
      pending.trackingId,
    )

    if (!fatResponse.token) {
      throw new Error('No se recibió el token de rol desde el IdP.')
    }

    return toSession(pending, fatResponse, selectedRole)
  }

  async logout(trackingId?: number, refreshToken?: string | null): Promise<void> {
    if (!trackingId && !refreshToken) return
    try {
      await this.remoteDataSource.logout(trackingId, refreshToken)
    } catch (error) {
      console.warn('AuthRepository: No se pudo revocar la sesión en el IdP:', error)
    }
  }
}
