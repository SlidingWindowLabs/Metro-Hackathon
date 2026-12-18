import { PublicShell } from '@/components/common/PublicShell';
import { Skeleton } from '@/components/ui/skeleton';

export default function RunnerPassLoading() {
  return (
    <PublicShell desktop>
      <div className="space-y-4">
        <Skeleton className="h-44 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </div>
    </PublicShell>
  );
}
