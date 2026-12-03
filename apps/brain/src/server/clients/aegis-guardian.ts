/** Typed server adapter around the dependency-free AEGIS Guardian gate. */

import { env } from "~/env";
import { zodSchema, type ToolSet } from "ai";
import { z } from "zod";
import {
  GuardianClient,
  GuardianError,
  type GuardianIdentityOptions,
} from "../../guardian-client.mjs";
import { discoverProviderTools } from "../../provider-catalog.mjs";
import { GuardianRevocationError } from "./guardian-revocation-error";
import type { JsonValue } from "../api/routers/trustclaw/agent/types";

const gatedToolInput = z.object({
  args: z.custom<Record<string, JsonValue>>(
    (value) =>
      typeof value === "object" && value !== null && !Array.isArray(value),
    { message: "args must be a JSON object" },
  ),
});

const providerSummary = z.object({
  id: z.string(),
  type: z.string(),
  configured: z.boolean(),
  tools: z.number(),
});

const providerList = z.object({ providers: z.array(providerSummary) });

const providerAuthorization = z.object({
  provider: z.string().min(1),
  toolkit: z.string().min(1),
  redirect_url: z.string().url(),
  expires_at: z.string().nullable().optional(),
});

type GatedToolInput = z.infer<typeof gatedToolInput>;

export interface GuardianConnection {
  baseUrl: string;
  token: string;
  identity?: GuardianIdentityOptions;
}

export interface GatedProviderToolOptions extends GuardianConnection {
  agentId: string;
  provider?: string;
}

export interface ListProviderToolkitsOptions extends GuardianConnection {
  search?: string;
  toolkits?: readonly string[];
  isConnected?: boolean;
  limit?: number;
  cursor?: string | null;
}

export interface ProviderToolkit {
  slug: string;
  name: string;
  logo: string;
  isNoAuth: boolean;
  connection: { isActive: boolean };
}

export interface ProviderToolkitPage {
  items: ProviderToolkit[];
  nextCursor: string | null;
}

export interface CreateProviderAuthorizationOptions extends GuardianConnection {
  provider: string;
  toolkit: string;
  userId: string;
  callbackUrl?: string;
}

export interface ProviderAuthorization {
  redirectUrl: string;
  expiresAt: string | null;
  provider: string;
  toolkit: string;
}

function envGuardianIdentity(): GuardianIdentityOptions | undefined {
  const principal = env.AEGIS_GUARDIAN_IDENTITY;
  const cert = env.AEGIS_GUARDIAN_TLS_CERT;
  const key = env.AEGIS_GUARDIAN_TLS_KEY;
  const ca = env.AEGIS_GUARDIAN_TLS_CA;
  if (!principal || !cert || !key || !ca) return undefined;
  return { principal, cert, key, ca };
}

export function createGuardianClient({
  baseUrl,
  token,
  identity,
}: GuardianConnection): GuardianClient {
  return new GuardianClient({
    baseUrl,
    token,
    identity: identity ?? envGuardianIdentity(),
  });
}

function displayName(providerId: string): string {
  return providerId
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function parseOffset(cursor: string | null | undefined): number {
  const parsed = Number(cursor ?? 0);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
}

/**
 * Build Vercel AI SDK tools from Guardian-advertised provider metadata.
 * Every returned tool is a name boundary: no provider implementation or
 * credential is loaded into the Brain process.
 */
export async function createGatedProviderTools({
  baseUrl,
  token,
  agentId,
  provider,
}: GatedProviderToolOptions): Promise<ToolSet> {
  const guardian = createGuardianClient({ baseUrl, token });
  const gated = await discoverProviderTools(guardian, { agentId, provider });

  const tools = Object.entries(gated).map(([name, gatedTool]) => {
    return [
      name,
      {
        description: gatedTool.description,
        inputSchema: zodSchema(gatedToolInput),
        execute: async ({ args }: GatedToolInput) => gatedTool.execute({ args }),
      },
    ];
  });

  return Object.fromEntries(tools) as ToolSet;
}

/**
 * Adapt Guardian `/providers` metadata to the existing toolkit UI contract.
 * The Guardian owns credentials; `configured` is the only connection fact the
 * Brain is allowed to learn from this endpoint.
 */
export async function listProviderToolkits({
  baseUrl,
  token,
  search,
  toolkits,
  isConnected,
  limit,
  cursor,
}: ListProviderToolkitsOptions): Promise<ProviderToolkitPage> {
  const guardian = createGuardianClient({ baseUrl, token });
  const listed = providerList.parse(await guardian.listProviders());
  const wanted = toolkits ? new Set(toolkits) : null;
  const query = search?.trim().toLowerCase();

  const filtered = listed.providers.filter((provider) => {
    if (wanted && !wanted.has(provider.id)) return false;
    if (isConnected !== undefined && provider.configured !== isConnected) {
      return false;
    }
    if (!query) return true;
    const label = displayName(provider.id).toLowerCase();
    return provider.id.toLowerCase().includes(query) || label.includes(query);
  });

  const offset = parseOffset(cursor);
  const pageSize = limit && limit > 0 ? limit : filtered.length;
  const page = filtered.slice(offset, offset + pageSize);
  const nextCursor =
    offset + pageSize < filtered.length ? String(offset + pageSize) : null;

  return {
    items: page.map((provider) => ({
      slug: provider.id,
      name: displayName(provider.id),
      logo: `https://logos.composio.dev/api/${provider.id}`,
      isNoAuth: true,
      connection: { isActive: provider.configured },
    })),
    nextCursor,
  };
}

/**
 * Ask the Guardian to create a provider Connect Link. The Brain supplies only
 * a stable user id and a toolkit slug; the provider credential and the hosted
 * OAuth flow remain inside the Guardian boundary.
 */
export async function createProviderAuthorization({
  baseUrl,
  token,
  provider,
  toolkit,
  userId,
  callbackUrl,
}: CreateProviderAuthorizationOptions): Promise<ProviderAuthorization> {
  const guardian = createGuardianClient({ baseUrl, token });
  const result = providerAuthorization.parse(
    await guardian.authorizeProvider(provider, { toolkit, userId, callbackUrl }),
  );
  return {
    redirectUrl: result.redirect_url,
    expiresAt: result.expires_at ?? null,
    provider: result.provider,
    toolkit: result.toolkit,
  };
}

const revocationBase = z.object({
  ok: z.literal(true),
  agent_id: z.string(),
  ledger_seq: z.number().int(),
});

const capabilityRevocation = revocationBase.extend({
  target: z.literal("capability"),
  intent_hash: z.string(),
  status: z.literal("revoked"),
});

const approvalRevocation = revocationBase.extend({
  target: z.literal("approval"),
  intent_hash: z.string(),
  status: z.literal("cancelled"),
});

const autonomyRevocation = revocationBase.extend({
  target: z.literal("autonomy"),
  tool: z.string(),
  reset_at: z.number().int(),
});

const syncedConnection = z.object({
  connected_account_id: z.string(),
  status: z.string().nullable(),
  alias: z.string().nullable().optional(),
  toolkit: z.string(),
  user_id: z.string(),
});

const connectionSync = z.object({
  ok: z.literal(true),
  provider: z.string(),
  toolkit: z.string(),
  agent_id: z.string(),
  count: z.number().int(),
  connections: z.array(syncedConnection),
});

const connectionRevocation = revocationBase.extend({
  target: z.literal("connection"),
  provider: z.string(),
  toolkit: z.string(),
  connected_account_id: z.string(),
  upstream_revoked: z.boolean().nullable(),
  revoke_job_id: z.string().nullable().optional(),
});

const listedConnection = z.object({
  connected_account_id: z.string(),
  provider: z.string(),
  toolkit: z.string(),
  agent_id: z.string(),
  status: z.string(),
  alias: z.string().nullable(),
  upstream_revoked: z.boolean().nullable(),
  revoke_job_id: z.string().nullable(),
  updated_at: z.number().int(),
});

const connectionList = z.object({ connections: z.array(listedConnection) });

export interface RevokeCapabilityOptions extends GuardianConnection {
  agentId: string;
  intentHash: string;
  reason?: string;
}

export interface ResetAutonomyOptions extends GuardianConnection {
  agentId: string;
  tool?: string;
}

export interface SyncConnectionsOptions extends GuardianConnection {
  agentId: string;
  provider: string;
  toolkit: string;
}

export interface RevokeConnectionOptions extends GuardianConnection {
  agentId: string;
  provider: string;
  toolkit: string;
  connectedAccountId?: string;
  reason?: string;
}

export async function revokeCapability({
  baseUrl,
  token,
  agentId,
  intentHash,
  reason,
}: RevokeCapabilityOptions) {
  const guardian = createGuardianClient({ baseUrl, token });
  try {
    const result = capabilityRevocation.parse(
      await guardian.revokeCapability({
        agent_id: agentId,
        intent_hash: intentHash,
        ...(reason === undefined ? {} : { reason }),
      }),
    );
    return { ledgerSeq: result.ledger_seq, status: result.status };
  } catch (error) {
    if (error instanceof GuardianError) throw GuardianRevocationError.from(error);
    throw error;
  }
}

export async function cancelApproval({
  baseUrl,
  token,
  agentId,
  intentHash,
  reason,
}: RevokeCapabilityOptions) {
  const guardian = createGuardianClient({ baseUrl, token });
  try {
    const result = approvalRevocation.parse(
      await guardian.revokeApproval({
        agent_id: agentId,
        intent_hash: intentHash,
        ...(reason === undefined ? {} : { reason }),
      }),
    );
    return { ledgerSeq: result.ledger_seq, status: result.status };
  } catch (error) {
    if (error instanceof GuardianError) throw GuardianRevocationError.from(error);
    throw error;
  }
}

export async function resetAutonomy({
  baseUrl,
  token,
  agentId,
  tool,
}: ResetAutonomyOptions) {
  const guardian = createGuardianClient({ baseUrl, token });
  try {
    const result = autonomyRevocation.parse(
      await guardian.revokeAutonomy({ agent_id: agentId, tool: tool ?? "*" }),
    );
    return {
      tool: result.tool,
      resetAt: result.reset_at,
      ledgerSeq: result.ledger_seq,
    };
  } catch (error) {
    if (error instanceof GuardianError) throw GuardianRevocationError.from(error);
    throw error;
  }
}

export async function syncConnections({
  baseUrl,
  token,
  agentId,
  provider,
  toolkit,
}: SyncConnectionsOptions) {
  const guardian = createGuardianClient({ baseUrl, token });
  try {
    const result = connectionSync.parse(
      await guardian.syncConnections({
        provider,
        toolkit,
        agent_id: agentId,
      }),
    );
    return {
      count: result.count,
      connections: result.connections.map((connection) => ({
        connectedAccountId: connection.connected_account_id,
        status: connection.status,
        alias: connection.alias ?? null,
        toolkit: connection.toolkit,
        userId: connection.user_id,
      })),
    };
  } catch (error) {
    if (error instanceof GuardianError) throw GuardianRevocationError.from(error);
    throw error;
  }
}

export async function revokeConnection({
  baseUrl,
  token,
  agentId,
  provider,
  toolkit,
  connectedAccountId,
  reason,
}: RevokeConnectionOptions) {
  const guardian = createGuardianClient({ baseUrl, token });
  try {
    const result = connectionRevocation.parse(
      await guardian.revokeConnection({
        provider,
        toolkit,
        agent_id: agentId,
        ...(connectedAccountId === undefined
          ? {}
          : { connected_account_id: connectedAccountId }),
        ...(reason === undefined ? {} : { reason }),
      }),
    );
    return {
      connectedAccountId: result.connected_account_id,
      upstreamRevoked: result.upstream_revoked,
      revokeJobId: result.revoke_job_id ?? null,
      ledgerSeq: result.ledger_seq,
    };
  } catch (error) {
    if (error instanceof GuardianError) throw GuardianRevocationError.from(error);
    throw error;
  }
}

export async function listConnections({
  baseUrl,
  token,
  agentId,
}: GuardianConnection & { agentId: string }) {
  const guardian = createGuardianClient({ baseUrl, token });
  try {
    const result = connectionList.parse(await guardian.listConnections(agentId));
    return {
      connections: result.connections
        .filter((connection) => connection.agent_id === agentId)
        .map((connection) => ({
          connectedAccountId: connection.connected_account_id,
          provider: connection.provider,
          toolkit: connection.toolkit,
          status: connection.status,
          alias: connection.alias,
          upstreamRevoked: connection.upstream_revoked,
          revokeJobId: connection.revoke_job_id,
          updatedAt: connection.updated_at,
        })),
    };
  } catch (error) {
    if (error instanceof GuardianError) throw GuardianRevocationError.from(error);
    throw error;
  }
}
