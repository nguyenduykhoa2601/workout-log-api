import { Global, Module } from "@nestjs/common";
import { WeightUnitConverter } from "./weight-unit.converter";

@Global()
@Module({
  providers: [WeightUnitConverter],
  exports: [WeightUnitConverter],
})
export class UnitsModule {}
