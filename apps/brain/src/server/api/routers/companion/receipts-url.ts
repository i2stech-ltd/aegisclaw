import { env } from "~/env";

/** Dashboard deep link only; there is no Guardian run-list API in this release. */
export function receiptsUrl(): string {
  return `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/dashboard?tab=receipts`;
}
