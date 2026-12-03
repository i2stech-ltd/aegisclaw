import { env } from "~/env";
import type { GuardianConnection } from "~/server/clients/aegis-guardian";

export function brainGuardianConnection(): GuardianConnection {
  return {
    baseUrl: env.AEGIS_GUARDIAN_URL,
    token: env.AEGIS_BRAIN_TOKEN,
  };
}
