import { HydrateClient, trpcServer } from "~/clients/trpc/server";
import { ApprovalsClient } from "./_components/approvals-client";

export default function Page() {
  void trpcServer.api.trust.pendingApprovals.prefetch();

  return (
    <HydrateClient>
      <ApprovalsClient />
    </HydrateClient>
  );
}
