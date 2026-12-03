import { env } from "~/env";

/** Guardian's Mission Control is a separate UI; the Brain never proxies it. */
export function guardianUiUrl(): string {
  return `${env.AEGIS_GUARDIAN_URL.replace(/\/$/, "")}/ui`;
}
