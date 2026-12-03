import { Injectable } from '@nestjs/common';
import { parseServerEnv, type ServerEnv } from '@ch/config';

@Injectable()
export class EnvService {
  readonly env: ServerEnv;

  constructor() {
    this.env = parseServerEnv(process.env);
  }

  static fromRaw(rawEnv: Record<string, string | undefined>): EnvService {
    const instance = Object.create(EnvService.prototype) as { env: ServerEnv };
    instance.env = parseServerEnv(rawEnv);
    return instance as EnvService;
  }

  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  get isDevelopment(): boolean {
    return this.env.NODE_ENV === 'development';
  }
}
