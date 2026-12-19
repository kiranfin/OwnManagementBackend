import { HttpException, HttpStatus, Injectable, UnauthorizedException } from "@nestjs/common";
import { compare } from "bcryptjs";
import { AttemptLimiter } from "../common/attempt-limiter";
import { PrismaService } from "../prisma/prisma.service";

const MAX_TRIES = 5;
const WINDOW_MS = 10 * 60 * 1000;

/** Checks the password of the signed in user once more, for example before the app lets them set a new Finanzen PIN. */
@Injectable()
export class PasswordCheckService {
  private readonly limiter = new AttemptLimiter(MAX_TRIES, WINDOW_MS);

  constructor(private readonly prisma: PrismaService) {}

  /** Resolves when the password is right. 401 for a wrong one, 429 after 5 wrong tries in 10 minutes. */
  async verify(userId: string, password: string): Promise<void> {
    if (!this.limiter.take(userId)) throw new HttpException("Zu viele Versuche. Bitte warte ein paar Minuten.", HttpStatus.TOO_MANY_REQUESTS);

    const user = await this.prisma.user.findUnique({ select: { passwordHash: true }, where: { id: userId } });

    if (!user || !(await compare(password, user.passwordHash))) throw new UnauthorizedException("Das Passwort stimmt nicht.");

    this.limiter.reset(userId);
  }
}
