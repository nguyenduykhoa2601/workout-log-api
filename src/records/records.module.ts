import { Global, Module } from "@nestjs/common";
import { EpleyFormula, ONE_REP_MAX_FORMULA } from "./one-rep-max";
import { RecordsController } from "./records.controller";
import { RecordsPresenter } from "./records.presenter";
import { RecordsRepository } from "./records.repository";
import { RecordsService } from "./records.service";

@Global()
@Module({
  controllers: [RecordsController],
  providers: [
    { provide: ONE_REP_MAX_FORMULA, useClass: EpleyFormula },
    RecordsRepository,
    RecordsService,
    RecordsPresenter,
  ],
  exports: [ONE_REP_MAX_FORMULA],
})
export class RecordsModule {}
