/**
 * Dynamic tool discovery. The model sees whatever the Guardian's providers
 * advertise, but every tool is wrapped by guardianGate() — provider breadth
 * never reintroduces direct execution.
 */

import { guardianGate } from "./guardian-gate.mjs";

export async function discoverProviderTools(
  guardian,
  { agentId, onApprovalRequired, provider, policyVersion = "policy-v1" } = {},
) {
  const specs = provider
    ? (await guardian.providerTools(provider)).tools
    : (
        await Promise.all(
          (await guardian.listProviders()).providers.map((item) =>
            guardian.providerTools(item.id),
          ),
        )
      ).flatMap((response) => response.tools);

  return Object.fromEntries(
    specs.map((spec) => [
      spec.name,
      guardianGate({
        guardian,
        tool: spec.name,
        actionClass: spec.action_class,
        riskHint: spec.risk_hint,
        target: `${spec.name}:dynamic`,
        agentId,
        policyVersion,
        onApprovalRequired,
      }),
    ]),
  );
}
