import { useState, useEffect, useCallback } from "react";
import type { CredentialStatus } from "../types";
import { getCredentialStatus } from "../lib/api";

interface UseApiKeyStatusReturn {
  status: CredentialStatus | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useApiKeyStatus(): UseApiKeyStatusReturn {
  const [status, setStatus] = useState<CredentialStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await getCredentialStatus();
      setStatus(s);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to fetch API key status"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { status, loading, error, refetch };
}
