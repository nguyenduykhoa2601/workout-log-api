import { Global, Logger, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { type AppConfig } from "../config/configuration";
import { PG_POOL } from "./database.constants";
import { DatabaseService } from "./database.service";
import { createPool } from "./pool";

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => {
        const database = config.get("database", { infer: true });
        const logger = new Logger("DatabasePool");
        return createPool({
          url: database.url,
          max: database.poolMax,
          statementTimeoutMs: database.statementTimeoutMs,
          onError: (error) => logger.warn({ err: error }, "idle database client failed"),
        });
      },
    },
    DatabaseService,
  ],
  exports: [DatabaseService],
})
export class DatabaseModule {}
