import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";

export function QueryErrorAlert({
  label,
  error,
  onRetry,
  isFetching,
}: {
  label: string;
  error: unknown;
  onRetry: () => void;
  isFetching?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <span>
        Failed to load {label}: {extractApiErrorMessage(error)}
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={isFetching}
        onClick={onRetry}
      >
        <RefreshCw className="mr-1 h-3 w-3" />
        {isFetching ? "Retrying..." : "Retry"}
      </Button>
    </div>
  );
}

export function DisabledReasonsHint({
  reasons,
  isPending,
}: {
  reasons: string[];
  isPending?: boolean;
}) {
  if (isPending || reasons.length === 0) return null;
  return (
    <p role="note" aria-live="polite" className="text-xs text-muted-foreground">
      Button disabled: {reasons.join(" ")}
    </p>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1 text-xs text-destructive">
      {message}
    </p>
  );
}
