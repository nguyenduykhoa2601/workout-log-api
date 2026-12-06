import { Global, Module } from "@nestjs/common";
import { EpleyFormula, ONE_REP_MAX_FORMULA } from "./one-rep-max";

@Global()
@Module({
  providers: [{ provide: ONE_REP_MAX_FORMULA, useClass: EpleyFormula }],
  exports: [ONE_REP_MAX_FORMULA],
})
export class RecordsModule {}
