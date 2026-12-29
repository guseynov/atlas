import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="explorer" aria-label="Loading explorer" role="status">
      <Skeleton className="absolute inset-0 rounded-none opacity-40" />
      <Skeleton className="absolute top-4 left-4 h-11 w-[min(90%,36rem)]" />
      <Skeleton className="absolute bottom-9 left-1/2 h-14 w-[min(90%,40rem)] -translate-x-1/2" />
    </div>
  );
}
