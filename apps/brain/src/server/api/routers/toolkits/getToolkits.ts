import { protectedProcedure } from "~/server/api/trpc";
import { listComposioToolkits } from "~/server/clients/composio";
import { getToolkitsInput } from "./getToolkits.schema";

export const getToolkits = protectedProcedure
  .input(getToolkitsInput)
  .query(async ({ input }) => {
    const result = await listComposioToolkits({
      ...(input.search && input.search.length >= 3
        ? { search: input.search }
        : {}),
      ...(input.isConnected !== undefined
        ? { isConnected: input.isConnected }
        : {}),
      limit: input.limit,
      cursor: input.cursor,
    });

    return {
      items: result.items.map((toolkit) => ({
        slug: toolkit.slug,
        name: toolkit.name,
        logo: toolkit.logo,
        noAuth: toolkit.isNoAuth,
        connected: toolkit.connection.isActive,
      })),
      nextCursor: result.nextCursor,
    };
  });
