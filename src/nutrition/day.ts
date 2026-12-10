import { BadRequestException, PipeTransform } from "@nestjs/common";
import { registerDecorator, ValidationOptions } from "class-validator";

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** True for a real calendar day in "YYYY-MM-DD" format (so "2026-02-31" is rejected). */
export function isValidDay(value: unknown): value is string {
  if (typeof value !== "string" || !DAY_PATTERN.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Adds days to a "YYYY-MM-DD" string with plain UTC math, so the server time zone never shifts a day. */
export function addDays(day: string, days: number) {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Number of days from `from` to `to` (0 for the same day). */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / MS_PER_DAY);
}

/** Every day from `from` to `to`, both included. */
export function listDays(from: string, to: string) {
  const count = daysBetween(from, to);
  return Array.from({ length: count + 1 }, (_, index) => addDays(from, index));
}

/** class-validator decorator for a calendar day string. */
export function IsDay(options?: ValidationOptions) {
  return (target: object, propertyName: string) => {
    registerDecorator({
      name: "isDay",
      options: { message: "Ungültiges Datum", ...options },
      propertyName,
      target: target.constructor,
      validator: { validate: (value: unknown) => isValidDay(value) }
    });
  };
}

/** Route parameter pipe for a calendar day. */
export class DayPipe implements PipeTransform<string, string> {
  transform(value: string) {
    if (!isValidDay(value)) throw new BadRequestException("Ungültiges Datum");
    return value;
  }
}
