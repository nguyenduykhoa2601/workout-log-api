import { type INestApplication, RequestMethod } from "@nestjs/common";
import { type NestExpressApplication } from "@nestjs/platform-express";
import { HttpExceptionFilter } from "./common/errors/http-exception.filter";
import { requireJsonBody } from "./common/request/http-guards";
import { requestIdMiddleware } from "./common/request/request-id";
import { createValidationPipe } from "./common/validation/validation.pipe";

const API_PREFIX = "api/v1";
const JSON_BODY_LIMIT = "1mb";

export function configureApp(app: INestApplication): void {
  const express = app as NestExpressApplication;
  express.disable("x-powered-by");
  express.use(requestIdMiddleware);
  express.use(requireJsonBody);
  express.useBodyParser("json", { limit: JSON_BODY_LIMIT });
  app.setGlobalPrefix(API_PREFIX, { exclude: [{ path: "health", method: RequestMethod.GET }] });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();
}
