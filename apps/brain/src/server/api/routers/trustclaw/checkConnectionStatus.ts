import { protectedProcedure } from "~/server/api/trpc";
import { listComposioToolkits } from "~/server/clients/composio";
import { checkConnectionStatusInput } from "./checkConnectionStatus.schema";

export const checkConnectionStatus = protectedProcedure
  .input(checkConnectionStatusInput)
  .query(async ({ input }) => {
    const result = await listComposioToolkits({ toolkits: input.toolkits });

    const statuses = input.toolkits.map((toolkit) => {
      const info = result.items.find((item) => item.slug === toolkit);
      return {
        toolkit,
        connected: !!info?.connection.isActive,
      };
    });

    return { statuses };
  });
