import type { UseCase } from '@core/domain/use-case'
import type { LoginCredentials } from '../models/credentials.model'
import type { LoginOutcome } from '../models/user.model'
import type { AuthRepository } from '../repositories/auth.repository'

export class LoginUseCase implements UseCase<LoginCredentials, LoginOutcome> {
  constructor(private readonly repository: AuthRepository) {}

  execute(credentials: LoginCredentials): Promise<LoginOutcome> {
    return this.repository.login(credentials)
  }
}
