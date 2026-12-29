export type AuthenticatedUser = {
  email: string;
  id: string;
  /** The signed in device, missing for access tokens that were issued before sessions existed. */
  sessionId?: string;
};
