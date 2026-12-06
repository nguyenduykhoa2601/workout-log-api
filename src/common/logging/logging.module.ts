import { randomUUID } from "node:crypto";
import { type IncomingMessage } from "node:http";
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";
import { type AppConfig } from "../../config/configuration";

export const REQUEST_ID_HEADER = "x-request-id";

function resolveRequestId(req: IncomingMessage): string {
  const incoming = req.headers[REQUEST_ID_HEADER];
  if (typeof incoming === "string" && /^[\w-]{1,128}$/.test(incoming)) return incoming;
  return randomUUID();
}

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => ({
        pinoHttp: {
          level: config.get("logLevel", { infer: true }),
          genReqId: (req, res) => {
            const id = resolveRequestId(req);
            res.setHeader(REQUEST_ID_HEADER, id);
            return id;
          },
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
