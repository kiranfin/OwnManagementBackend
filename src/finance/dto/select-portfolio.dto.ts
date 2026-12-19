import { IsString, Length } from "class-validator";

export class SelectPortfolioDto {
  @IsString()
  @Length(1, 100)
  portfolioId!: string;
}
