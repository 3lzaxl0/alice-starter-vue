import type { UseCase } from '@core/domain/use-case'
import type { AuthRepository } from '../repositories/auth.repository'

export interface LogoutParams {
  trackingId?: number
  refreshToken?: string | null
}

export class LogoutUseCase implements UseCase<LogoutParams, void> {
  constructor(private readonly repository: AuthRepository) {}

  execute(params: LogoutParams = {}): Promise<void> {
    return this.repository.logout(params.trackingId, params.refreshToken)
  }
}
