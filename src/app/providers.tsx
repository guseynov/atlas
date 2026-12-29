"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { storageUnavailable, subscribeToStorage } from "@/lib/selection-storage";
import { useState, useSyncExternalStore } from "react";
import { retryDelay, shouldRetryRequest } from "@/lib/api/errors";
import { FavoritesProvider } from "@/features/favorites/favorites-context";
import { CompareProvider } from "@/features/compare/compare-context";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [dismissed, setDismissed] = useState(false);
  const temporary = useSyncExternalStore(subscribeToStorage, storageUnavailable, () => false);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: shouldRetryRequest,
            retryDelay,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <FavoritesProvider>
        <CompareProvider>
          {temporary && !dismissed && (
            <p
              className="fixed inset-x-0 top-14 z-50 bg-amber-100 px-3 py-1 text-center text-xs text-amber-950"
              role="status"
            >
              Browser storage unavailable. Saved and Compare changes may be lost on reload.{" "}
              <button
                type="button"
                className="p-1 font-semibold underline"
                onClick={() => setDismissed(true)}
              >
                Dismiss
              </button>
            </p>
          )}
          {children}
        </CompareProvider>
      </FavoritesProvider>
    </QueryClientProvider>
  );
}
