"use client";
import { useEffect, useState } from "react";
import { openStore, storeName } from "../studio/local-db.ts";
import { empty, type Commercial } from "./model.ts";
const key = "commercial-preview-v1";
const refreshEvent = "matlao:commercial-changed";
export async function transact(
  change?: (current: Commercial) => Commercial,
): Promise<Commercial> {
  const db = await openStore("commercial-shared");
  try {
    return await new Promise<Commercial>((resolve, reject) => {
      const tx = db.transaction(storeName, change ? "readwrite" : "readonly");
      const store = tx.objectStore(storeName);
      const read = store.get(key);
      let value = empty;
      let cause: unknown;
      read.onsuccess = () => {
        try {
          value = read.result ?? empty;
          if (change) {
            value = change(value);
            store.put(value, key);
          }
        } catch (error) {
          cause = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => {
        if (change) {
          window.dispatchEvent(new Event(refreshEvent));
          try {
            const channel = new BroadcastChannel(refreshEvent);
            channel.postMessage("refresh");
            channel.close();
          } catch {}
        }
        resolve(value);
      };
      tx.onabort = tx.onerror = () =>
        reject(
          cause ??
            tx.error ??
            new Error("Device storage could not save the change."),
        );
    });
  } finally {
    db.close();
  }
}
export function useCommercial() {
  const [state, setState] = useState<Commercial>(empty);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true,
      seq = 0;
    const sync = () => {
      const version = ++seq;
      transact()
        .then((result) => {
          if (alive && version === seq) {
            setState(result);
            setError("");
            setReady(true);
          }
        })
        .catch(() => {
          if (alive)
            setError(
              "Device storage could not be opened. Allow local storage and reload.",
            );
        });
    };
    sync();
    window.addEventListener(refreshEvent, sync);
    window.addEventListener("pageshow", sync);
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(refreshEvent);
      channel.onmessage = sync;
    } catch {}
    return () => {
      alive = false;
      channel?.close();
      window.removeEventListener(refreshEvent, sync);
      window.removeEventListener("pageshow", sync);
    };
  }, []);
  return { state, error, ready };
}
