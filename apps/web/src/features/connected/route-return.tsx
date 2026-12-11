"use client";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { routeReturnTo } from "./mode";

/** The open route, including its query and fragment, after open-redirect checks. */
export function useRouteReturn(pathname?: string) {
  const currentPath = usePathname() || "/";
  const path = pathname || currentPath;
  const search = useSearchParams();
  const [hash, setHash] = useState("");
  useEffect(() => {
    const sync = () => setHash(location.hash);
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [path, search]);
  return routeReturnTo(path, search.toString(), hash);
}
