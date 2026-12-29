"use client";

import { RetryState } from "@/components/retry-state";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const message = error.digest
    ? `The server couldn't load this page. Please try again in a moment. Reference ${error.digest}.`
    : "Please try loading this page again.";

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <RetryState message={message} onRetry={reset} />
    </div>
  );
}
