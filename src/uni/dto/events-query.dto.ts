import { IsDateString } from "class-validator";

export class EventsQueryDto {
  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;
}
