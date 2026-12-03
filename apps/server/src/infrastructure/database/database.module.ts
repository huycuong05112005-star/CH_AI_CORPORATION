import { Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import {
  createDatabasePool,
  createDrizzleDb,
  type AppDatabase,
  type DatabasePool
} from '@ch/database';
import { EnvService } from '../../bootstrap/env.service.js';

export const DATABASE_POOL = Symbol('DATABASE_POOL');
export const DRIZZLE_DB = Symbol('DRIZZLE_DB');

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_POOL,
      inject: [EnvService],
      useFactory: (envService: EnvService): DatabasePool =>
        createDatabasePool(envService.env.DATABASE_URL)
    },
    {
      provide: DRIZZLE_DB,
      inject: [DATABASE_POOL],
      useFactory: (pool: DatabasePool): AppDatabase => createDrizzleDb(pool)
    }
  ],
  exports: [DATABASE_POOL, DRIZZLE_DB]
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(DATABASE_POOL) private readonly pool: DatabasePool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
