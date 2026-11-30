import type { LoginCredentials } from '../models/credentials.model'
import type { AuthSession, LoginOutcome, PendingLogin } from '../models/user.model'

export interface AuthRepository {
  login(credentials: LoginCredentials): Promise<LoginOutcome>
  activateRole(pending: PendingLogin, roleId: number): Promise<AuthSession>
  logout(trackingId?: number, refreshToken?: string | null): Promise<void>
}
