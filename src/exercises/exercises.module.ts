import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { type AppConfig } from "../config/configuration";
import { EXERCISE_CATALOG } from "./exercise-catalog";
import { ExercisesController } from "./exercises.controller";
import { InMemoryExerciseCatalog } from "./in-memory-exercise-catalog";

@Global()
@Module({
  controllers: [ExercisesController],
  providers: [
    {
      provide: EXERCISE_CATALOG,
      inject: [ConfigService],
      useFactory: async (config: ConfigService<AppConfig, true>) => {
        const path = resolve(config.get("exerciseCatalogPath", { infer: true }));
        const document: unknown = JSON.parse(await readFile(path, "utf8"));
        return new InMemoryExerciseCatalog(document);
      },
    },
  ],
  exports: [EXERCISE_CATALOG],
})
export class ExercisesModule {}
