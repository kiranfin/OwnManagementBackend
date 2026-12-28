export type JwtPayload = {
  email: string;
  /** The session the token belongs to. Missing in tokens that were issued before sessions existed. */
  sid?: string;
  sub: string;
};
