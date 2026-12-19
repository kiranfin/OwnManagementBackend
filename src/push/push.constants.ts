export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

/** The Expo push API takes at most 100 messages per request. */
export const PUSH_BATCH_SIZE = 100;

/** Android notification channel the app creates for these messages, the two must match. */
export const SHARED_PUSH_CHANNEL_ID = "shared-household";

/** Android notification channel of the Uni module (new deadlines, sync problems), must match the app. */
export const UNI_PUSH_CHANNEL_ID = "uni";

/** Android notification channel of the finance module (reminders about connections), must match the app. */
export const FINANCE_PUSH_CHANNEL_ID = "finance";

/** Expo push tokens look like `ExponentPushToken[xxxx]`. */
export const EXPO_PUSH_TOKEN_PATTERN = /^(Exponent|Expo)PushToken\[[^\]\s]+\]$/;
