import { Skeleton } from "~/components/ui/skeleton";

export function ApprovalsClientSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-6">
      <div className="space-y-2">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-full max-w-md" />
      </div>
      <div className="aegis-clip border border-line bg-panel">
        <div className="border-b border-line px-4 py-3">
          <Skeleton className="h-3 w-32" />
        </div>
        <div className="divide-y divide-line">
          {[0, 1, 2].map((row) => (
            <div key={row} className="space-y-3 px-4 py-4">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-8 w-56" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
