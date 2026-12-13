"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "./api";

export function useResource<T>(path: string | null, scope = "public") {
  const key = scope + "|" + path;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; data: T | null; error: string; loading: boolean }>({ key, data: null, error: "", loading: Boolean(path) });
  const reload = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    if (!path) { setState({ key, data: null, error: "", loading: false }); return; }
    setState(previous => ({ key, data: previous.key === key ? previous.data : null, error: "", loading: true }));
    api<T>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ key, data, error: "", loading: false });
    }).catch(error => {
      // A failed background refresh keeps what is already on screen (M-076); only a first
      // load with nothing to show becomes an error.
      if (!controller.signal.aborted) setState(previous => previous.key === key && previous.data !== null
        ? { key, data: previous.data, error: "", loading: false }
        : { key, data: null, error: errorText(error), loading: false });
    });
    return () => controller.abort();
  }, [path, key, revision]);
  return { ...(state.key === key ? state : { data: null, error: "", loading: Boolean(path) }), reload };
}
