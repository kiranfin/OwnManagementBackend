import { IsString, IsUrl, Length, Matches } from "class-validator";

export class ConnectFintsDto {
  /** Bankleitzahl, 8 digits. */
  @Matches(/^\d{8}$/, { message: "Die Bankleitzahl hat 8 Ziffern" })
  blz!: string;

  /** FinTS address of the bank. Checked again on the server: https, public host. */
  @IsUrl({ protocols: ["https"], require_protocol: true }, { message: "Die FinTS Adresse muss mit https beginnen" })
  @Length(10, 300)
  bankUrl!: string;

  /** Login name (VR-NetKey, Anmeldename or Legitimations-ID), never stored in clear text. */
  @IsString()
  @Length(1, 64)
  loginName!: string;

  @IsString()
  @Length(1, 64)
  pin!: string;
}
