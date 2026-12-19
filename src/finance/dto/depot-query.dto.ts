import { IsIn, IsOptional } from "class-validator";
import { CHART_RANGES, ChartRange } from "../finance-snapshot";

export class DepotQueryDto {
  @IsOptional()
  @IsIn(CHART_RANGES)
  range?: ChartRange;
}
