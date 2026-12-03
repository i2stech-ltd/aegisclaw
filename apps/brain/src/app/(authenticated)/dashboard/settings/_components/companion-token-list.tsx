"use client";

import { trpc } from "~/clients/trpc";
import { ErrorDisplay } from "~/components/core/error-display";
import { CompanionTokenListSkeleton } from "./companion-token-list.skeleton";
import { CompanionTokenRow } from "./companion-token-row";

export function CompanionTokenList() {
  const utils = trpc.useUtils();
  const { data, isLoading, error } = trpc.companion.listTokens.useQuery(undefined, {
    refetchOnWindowFocus: true,
  });

  if (isLoading) return <CompanionTokenListSkeleton />;

  if (error) {
    return (
      <ErrorDisplay
        message={error.message}
        retryText="Try again"
        onRetry={() => void utils.companion.listTokens.invalidate()}
      />
    );
  }

  if (data === undefined || data.length === 0) {
    return (
      <p className="text-muted-foreground px-4 py-3 text-sm">
        No companion tokens yet.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-line">
      {data.map((token) => (
        <CompanionTokenRow key={token.id} token={token} />
      ))}
    </ul>
  );
}
