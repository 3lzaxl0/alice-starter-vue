import idpClient from '@core/infrastructure/http/idp.client'
import { APP_CONFIG } from '@core/config/app.config'

export interface IdpRoleDto {
  roleId: number
  roleName?: string
  roleType?: string
  roleDescription?: string
  shortName?: string
  authority?: string
  domainCode?: string
}

export interface IdpLoginResponseDto {
  token: string
  refreshToken?: string
  refreshExpiresIn?: number
  trackingId?: number
  appId?: number
  appName?: string
  appTitle?: string
  roles?: IdpRoleDto[]
}

export interface IdpStandaloneContextDto {
  sub?: string
  appId?: number
  appCode?: string
  appName?: string
  appTitle?: string
  roles?: IdpRoleDto[]
}

export interface IdpLoginByRoleResponseDto {
  token: string
  refreshToken?: string
  expiresIn?: number
  refreshExpiresIn?: number
  trackingId?: number
}

interface LoginContextPayload {
  platform: string
  workstation: string
  appVersionName: string
  latitude?: number
  longitude?: number
}

async function readGrantedCoordinates(): Promise<{ latitude: number; longitude: number } | null> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.permissions ||
      !navigator.geolocation
    ) {
      return null
    }
    const perm = await navigator.permissions.query({ name: 'geolocation' })
    if (perm.state !== 'granted') return null

    return await new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          }),
        () => resolve(null),
        { timeout: 2000, maximumAge: 300000 },
      )
    })
  } catch {
    return null
  }
}

async function buildLoginContext(): Promise<LoginContextPayload> {
  const base: LoginContextPayload = {
    platform: APP_CONFIG.PLATFORM,
    workstation: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 50) : 'node',
    appVersionName: import.meta.env.VITE_APP_VERSION || '1.0.0',
  }
  const coords = await readGrantedCoordinates()
  return coords ? { ...base, ...coords } : base
}

export class AuthRemoteDataSource {
  /**
   * Step 1: Authenticate credentials against IdP to obtain the skinny token (flaco)
   * and available roles for this application ([M4]/[M5]/[M6]).
   */
  async login(username: string, password: string): Promise<IdpLoginResponseDto> {
    const context = await buildLoginContext()
    const { data } = await idpClient.post<IdpLoginResponseDto>('/auth/login', {
      username: username.trim(),
      password,
      appCode: APP_CONFIG.APP_CODE,
      ...context,
    })
    return data
  }

  /**
   * Optional standalone context lookup ([M5]) if /auth/login returned no roles inline.
   */
  async getStandaloneContext(skinnyToken: string): Promise<IdpStandaloneContextDto> {
    const { data } = await idpClient.get<IdpStandaloneContextDto>('/auth/standalone-context', {
      params: { appCode: APP_CONFIG.APP_CODE },
      headers: {
        Authorization: `Bearer ${skinnyToken}`,
      },
    })
    return data
  }

  /**
   * Step 2: Exchange the skinny token for a role-scoped fat token (gordo) ([M4]/[M5]).
   */
  async loginByRole(
    skinnyToken: string,
    roleId: number,
    trackingId?: number,
  ): Promise<IdpLoginByRoleResponseDto> {
    const payload: { appCode: string; roleId: number; trackingId?: number } = {
      appCode: APP_CONFIG.APP_CODE,
      roleId,
      ...(trackingId ? { trackingId } : {}),
    }

    const { data } = await idpClient.post<IdpLoginByRoleResponseDto>(
      '/auth/login_by_role',
      payload,
      {
        headers: {
          Authorization: `Bearer ${skinnyToken}`,
        },
      },
    )
    return data
  }

  /**
   * Revokes the opaque refresh token on the IdP and closes the tracking session ([M14]).
   */
  async logout(trackingId?: number, refreshToken?: string | null): Promise<void> {
    const params = trackingId ? { trackingId } : undefined
    await idpClient.post(
      '/auth/logout',
      { refreshToken: refreshToken || undefined },
      { params },
    )
  }
}
