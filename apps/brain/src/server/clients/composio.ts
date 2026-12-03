/**
 * AEGIS-gated replacement for the old direct Composio SDK client.
 *
 * The Brain no longer constructs a Composio client or reads COMPOSIO_API_KEY.
 * It discovers provider metadata from the Guardian, exposes only
 * capability-gated tools to the model, and asks the Guardian to create Connect
 * Links when a user connects a toolkit.
 */

import { env } from "~/env";
import {
  createGatedProviderTools,
  createProviderAuthorization,
  listProviderToolkits,
  type ListProviderToolkitsOptions,
  type ProviderAuthorization,
} from "./aegis-guardian";

export function createComposioTools(agentId: string) {
  return createGatedProviderTools({
    baseUrl: env.AEGIS_GUARDIAN_URL,
    token: env.AEGIS_BRAIN_TOKEN,
    agentId,
    provider: env.AEGIS_GUARDIAN_PROVIDER,
  });
}

export function listComposioToolkits(
  options: Omit<ListProviderToolkitsOptions, "baseUrl" | "token">,
) {
  return listProviderToolkits({
    ...options,
    baseUrl: env.AEGIS_GUARDIAN_URL,
    token: env.AEGIS_BRAIN_TOKEN,
  });
}

/**
 * A Connect Link is created by the Guardian with its own provider credential.
 * `userId` must be the stable Better Auth id of the acting user.
 */
export function authorizeComposioToolkit(
  toolkit: string,
  userId: string,
  callbackUrl?: string,
): Promise<ProviderAuthorization> {
  return createProviderAuthorization({
    baseUrl: env.AEGIS_GUARDIAN_URL,
    token: env.AEGIS_BRAIN_TOKEN,
    provider: env.AEGIS_GUARDIAN_PROVIDER,
    toolkit,
    userId,
    callbackUrl,
  });
}
