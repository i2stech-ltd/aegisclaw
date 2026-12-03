import { Skeleton } from "~/components/ui/skeleton";

export function CompanionTokenListSkeleton() {
  return (
    <ul className="divide-y divide-line" aria-label="Loading companion tokens">
      {[0, 1].map((key) => (
        <li key={key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-48" />
          </div>
          <Skeleton className="h-9 w-24" />
        </li>
      ))}
    </ul>
  );
}
