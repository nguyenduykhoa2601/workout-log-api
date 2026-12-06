import { type INestApplication, RequestMethod } from "@nestjs/common";

export const API_PREFIX = "api/v1";

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX, { exclude: [{ path: "health", method: RequestMethod.GET }] });
  app.enableShutdownHooks();
}
