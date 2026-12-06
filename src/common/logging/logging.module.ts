import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";
import { type AppConfig } from "../../config/configuration";
import { type RequestWithId } from "../request/request-id";

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => ({
        pinoHttp: {
          level: config.get("logLevel", { infer: true }),
          genReqId: (req) => (req as RequestWithId).id ?? "unknown",
          transport:
            config.get("env", { infer: true }) === "development"
              ? { target: "pino-pretty", options: { singleLine: true } }
              : undefined,
          redact: ["req.headers.authorization", "req.headers.cookie"],
          customProps: () => ({ service: "workout-log-api" }),
          autoLogging: { ignore: (req) => req.url === "/health" },
        },
      }),
    }),
  ],
})
export class LoggingModule {}
