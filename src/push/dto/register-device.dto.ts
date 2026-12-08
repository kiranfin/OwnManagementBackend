import { IsIn, IsString, Matches, MaxLength } from "class-validator";
import { EXPO_PUSH_TOKEN_PATTERN } from "../push.constants";

export class RegisterDeviceDto {
  /** Expo push token of the device, from `getExpoPushTokenAsync`. */
  @IsString()
  @MaxLength(200)
  @Matches(EXPO_PUSH_TOKEN_PATTERN, { message: "token must be an Expo push token" })
  token!: string;

  @IsIn(["android", "ios"])
  platform!: "android" | "ios";
}
