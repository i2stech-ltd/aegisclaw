import { Skeleton } from "~/components/ui/skeleton";

export function ConnectionListSkeleton() {
  return (
    <div className="space-y-3 p-4" aria-hidden="true">
      {[0, 1].map((item) => (
        <div key={item} className="border border-line p-3">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-7 w-24" />
          </div>
          <Skeleton className="mt-3 h-3 w-full max-w-xs" />
          <Skeleton className="mt-2 h-3 w-2/3 max-w-xs" />
        </div>
      ))}
    </div>
  );
}
