import { BadRequestException } from "@nestjs/common";

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Why the date does not exist, or null. Feb 29 is allowed without a year, with a year it must be a leap year. */
export function birthdayDateError(day: number, month: number, year: number | null | undefined): string | null {
  if (day > DAYS_IN_MONTH[month - 1]) return `Invalid date: day ${day} does not exist in month ${month}`;
  if (month === 2 && day === 29 && year != null && !isLeapYear(year)) return `Invalid date: ${year} is not a leap year`;

  return null;
}

export function assertValidDate(day: number, month: number, year: number | null | undefined) {
  const error = birthdayDateError(day, month, year);

  if (error) throw new BadRequestException(error);
}
