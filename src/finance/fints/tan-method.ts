import { FintsTanMethod } from "./readonly-fints";

/**
 * The TAN method the module uses: one where the approval happens in the bank's app (decoupled, pushTAN). A method
 * that needs a code typed in would need a person at every sync. `null` when the bank offers none.
 */
export function pickTanMethod(methods: FintsTanMethod[]): FintsTanMethod | null {
  const decoupled = methods.filter((method) => method.decoupled);

  return decoupled.find((method) => /push/i.test(method.name)) ?? decoupled[0] ?? null;
}
