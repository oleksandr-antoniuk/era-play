"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { unreachable, type ApiResult, type Failure } from "./failure";

type Request<T> = () => Promise<ApiResult<T>>;

/** One request at a time. `run`, `retry` and `reset` keep their identity so hide cleanups depending on them run only on hide. */
export function useRequest<T>(onSuccess: (data: T) => void, onFailure?: (failure: Failure) => void) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const inFlight = useRef(false);
  const generation = useRef(0);
  const lastRequest = useRef<Request<T> | null>(null);
  const onSuccessRef = useRef(onSuccess);
  const onFailureRef = useRef(onFailure);

  useLayoutEffect(() => {
    onSuccessRef.current = onSuccess;
    onFailureRef.current = onFailure;
  }, [onSuccess, onFailure]);

  const start = useCallback(async (request: Request<T>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    lastRequest.current = request;
    const mine = generation.current;
    setFailure(null);
    setPending(true);
    let result: ApiResult<T>;
    try {
      result = await request();
    } catch {
      result = { ok: false, failure: unreachable };
    }
    if (mine !== generation.current) return;
    inFlight.current = false;
    setPending(false);
    if (result.ok) onSuccessRef.current(result.data);
    else {
      setFailure(result.failure);
      onFailureRef.current?.(result.failure);
    }
  }, []);

  const retry = useCallback(() => {
    if (lastRequest.current) void start(lastRequest.current);
  }, [start]);

  const reset = useCallback(() => {
    generation.current += 1;
    inFlight.current = false;
    setPending(false);
    setFailure(null);
  }, []);

  return { pending, failure, run: start, retry, reset };
}
