import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { API_URL } from "../api/client";
import { isNewItem } from "./isNewItem";

const KEY = "seen-sections";

type Dates = Record<string, string | null>;

// Per browser: the newest item date each section had when it was last opened.
function readSeen(): Dates {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {}; // storage blocked or garbled: treat as never visited
  }
}

/** Says which sections have something added recently that this visitor has not
    opened yet. `current` is the section on screen — it counts as seen. */
export function useSectionNews(current: string | undefined) {
  const latest = useQuery({
    queryKey: ["latest"],
    queryFn: async (): Promise<Dates> => {
      const res = await fetch(`${API_URL}/api/latest`);
      if (!res.ok) throw new Error(`API error ${res.status}`);
      return res.json();
    },
  }).data;

  const currentDate = current ? latest?.[current] : undefined;
  useEffect(() => {
    if (!current || !currentDate) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...readSeen(), [current]: currentDate }));
    } catch {
      // storage blocked: the mark simply comes back next time
    }
  }, [current, currentDate]);

  const seen = readSeen();
  return (section: string | undefined) => {
    const date = section ? latest?.[section] : undefined;
    if (!section || !date || section === current || !isNewItem(date)) return false;
    // Server dates on both sides, so the visitor's clock doesn't matter here.
    const last = seen[section];
    return !last || Date.parse(date) > Date.parse(last);
  };
}
