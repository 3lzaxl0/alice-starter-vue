import type { UseCase } from '@core/domain/use-case'
import type { AuthSession, PendingLogin } from '../models/user.model'
import type { AuthRepository } from '../repositories/auth.repository'

export interface ActivateRoleParams {
  pending: PendingLogin
  roleId: number
}

export class ActivateRoleUseCase implements UseCase<ActivateRoleParams, AuthSession> {
  constructor(private readonly repository: AuthRepository) {}

  execute({ pending, roleId }: ActivateRoleParams): Promise<AuthSession> {
    return this.repository.activateRole(pending, roleId)
  }
}
