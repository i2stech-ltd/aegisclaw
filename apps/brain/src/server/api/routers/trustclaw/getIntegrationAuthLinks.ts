import { protectedProcedure } from "~/server/api/trpc";
import { listComposioToolkits } from "~/server/clients/composio";

const ONBOARDING_TOOLKITS = [
  {
    slug: "gmail",
    name: "Gmail",
    logo: "https://logos.composio.dev/api/gmail",
  },
  {
    slug: "github",
    name: "GitHub",
    logo: "https://logos.composio.dev/api/github",
  },
  {
    slug: "slack",
    name: "Slack",
    logo: "https://logos.composio.dev/api/slack",
  },
] as const;

export const getIntegrationAuthLinks = protectedProcedure.query(async () => {
  const result = await listComposioToolkits({
    toolkits: ONBOARDING_TOOLKITS.map((toolkit) => toolkit.slug),
  });

  const integrations = ONBOARDING_TOOLKITS.map((toolkit) => {
    const info = result.items.find((item) => item.slug === toolkit.slug);
    return {
      toolkit: toolkit.slug,
      name: toolkit.name,
      logo: toolkit.logo,
      connected: !!info?.connection.isActive,
      redirectUrl: null,
    };
  });

  return { integrations };
});
