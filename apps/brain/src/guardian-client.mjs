/** Typed client for the Guardian. Holds no provider credentials or signing key. */

import { readFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";

export class GuardianError extends Error {
  constructor(message, { status, reason, extra } = {}) {
    super(message);
    this.name = "GuardianError";
    this.status = status;
    this.reason = reason ?? message;
    this.extra = extra ?? {};
  }
}

function safeErrorExtra(payload) {
  const source =
    payload && typeof payload.extra === "object" && payload.extra !== null
      ? payload.extra
      : payload;
  const candidates = source?.candidates;
  if (!Array.isArray(candidates)) return {};
  return {
    candidates: candidates
      .filter(
        (candidate) =>
          candidate && typeof candidate.connected_account_id === "string",
      )
      .map((candidate) => ({
        connected_account_id: candidate.connected_account_id,
        alias: typeof candidate.alias === "string" ? candidate.alias : null,
      })),
  };
}

function readIdentityMaterial(value) {
  if (typeof value !== "string" || value.length === 0) {
    throw new GuardianError("guardian identity material is missing", {
      reason: "guardian_identity_incomplete",
    });
  }
  if (value.includes("-----BEGIN")) return value;
  try {
    return readFileSync(value, "utf8");
  } catch {
    throw new GuardianError("guardian identity material is unreadable", {
      reason: "guardian_identity_material_unreadable",
    });
  }
}

function responseLike(status, text) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => JSON.parse(text),
  };
}

function httpsJsonRequest(url, { method, headers, body, tls }) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      { method, headers, key: tls.key, cert: tls.cert, ca: tls.ca },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("aborted", () => reject(new Error("guardian response aborted")));
        res.on("error", reject);
        res.on("end", () =>
          resolve(
            responseLike(
              res.statusCode ?? 500,
              Buffer.concat(chunks).toString("utf8"),
            ),
          ),
        );
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

export class GuardianClient {
  constructor({ baseUrl, token, identity } = {}) {
    this.baseUrl = (baseUrl ?? "http://127.0.0.1:8787").replace(/\/$/, "");
    this.token = token ?? null;
    this.identity = identity ?? null;
    this.tlsOptions = null;
    this.calls = [];
  }

  identityTlsOptions() {
    if (!this.tlsOptions) {
      this.tlsOptions = {
        key: readIdentityMaterial(this.identity.key),
        cert: readIdentityMaterial(this.identity.cert),
        ca: readIdentityMaterial(this.identity.ca),
      };
    }
    return this.tlsOptions;
  }

  requestWithIdentity(method, path, headers, bodyText) {
    if (!this.baseUrl.startsWith("https://")) {
      throw new GuardianError("guardian identity auth requires an https base URL", {
        reason: "guardian_identity_requires_https",
      });
    }
    const requestHeaders =
      bodyText === undefined
        ? headers
        : {
            ...headers,
            "Content-Length": String(Buffer.byteLength(bodyText, "utf8")),
          };
    return httpsJsonRequest(`${this.baseUrl}${path}`, {
      method,
      headers: requestHeaders,
      body: bodyText,
      tls: this.identityTlsOptions(),
    });
  }

  async request(method, path, body) {
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const bodyText = body === undefined ? undefined : JSON.stringify(body);

    let response;
    try {
      response = this.identity
        ? await this.requestWithIdentity(method, path, headers, bodyText)
        : await fetch(`${this.baseUrl}${path}`, {
            method,
            headers,
            body: bodyText,
          });
    } catch (cause) {
      if (cause instanceof GuardianError) throw cause;
      throw new GuardianError(`guardian unreachable: ${cause.message}`, {
        reason: "guardian_unreachable",
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new GuardianError("guardian returned non-JSON", {
        status: response.status,
        reason: "invalid_guardian_response",
      });
    }
    if (!response.ok) {
      throw new GuardianError(payload.detail ?? payload.error ?? "guardian error", {
        status: response.status,
        reason: payload.reason ?? payload.error,
        extra: safeErrorExtra(payload),
      });
    }
    return payload;
  }

  health() {
    return this.request("GET", "/healthz");
  }

  compile(proposal) {
    return this.request("POST", "/intents/compile", proposal);
  }

  approve(intentHash, { approver, decision = "approved", rationale } = {}) {
    return this.request("POST", "/approvals", {
      intent_hash: intentHash,
      approver,
      decision,
      rationale,
    });
  }

  verify(capability, intent) {
    return this.request("POST", "/capabilities/verify", { capability, intent });
  }

  execute(capability, intent) {
    return this.request("POST", "/execute", { capability, intent });
  }

  ledger() {
    return this.request("GET", "/ledger");
  }

  verifyLedger() {
    return this.request("GET", "/ledger/verify");
  }

  getRun(runId) {
    return this.request("GET", `/runs/${encodeURIComponent(runId)}`);
  }

  listMissions() {
    return this.request("GET", "/missions");
  }

  getMission(missionId) {
    return this.request("GET", `/missions/${encodeURIComponent(missionId)}`);
  }

  createMission(id, name, graph) {
    return this.request("POST", "/missions", { id, name, graph });
  }

  replayRun(runId) {
    return this.request("GET", `/runs/${encodeURIComponent(runId)}/replay`);
  }

  pendingApprovals() {
    return this.request("GET", "/approvals");
  }

  missionControlState() {
    return this.request("GET", "/mission-control/state");
  }

  anchorLedger() {
    return this.request("POST", "/ledger/anchor", {});
  }

  anchorStatus() {
    return this.request("GET", "/anchors");
  }

  listProviders() {
    return this.request("GET", "/providers");
  }

  providerTools(providerId) {
    return this.request("GET", `/providers/${encodeURIComponent(providerId)}/tools`);
  }

  authorizeProvider(providerId, { toolkit, userId, callbackUrl }) {
    return this.request("POST", `/providers/${encodeURIComponent(providerId)}/authorize`, {
      toolkit,
      user_id: userId,
      callback_url: callbackUrl,
    });
  }

  autonomyStatus(agentId, tool) {
    return this.request(
      "GET",
      `/autonomy/${encodeURIComponent(agentId)}/${encodeURIComponent(tool)}`,
    );
  }

  attest(payload) {
    return this.request("POST", "/attest", { payload });
  }

  verifyAttestation(attestation) {
    return this.request("POST", "/attest/verify", { attestation });
  }

  revokeCapability(body) {
    return this.request("POST", "/revocations/capability", body);
  }

  revokeApproval(body) {
    return this.request("POST", "/revocations/approval", body);
  }

  revokeAutonomy(body) {
    return this.request("POST", "/revocations/autonomy", body);
  }

  syncConnections(body) {
    return this.request("POST", "/connections/sync", body);
  }

  revokeConnection(body) {
    return this.request("POST", "/connections/revoke", body);
  }

  listConnections(agentId) {
    return this.request(
      "GET",
      `/connections?agent_id=${encodeURIComponent(agentId)}`,
    );
  }
}
