import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CalendarEvent, EventAsset, EventImportResult, EventInput, Chip, ChipImportResult, ChipInput, AccessoryInput, AccessorySet, AccessorySetInput, ArsenalPiece, ArsenalPieceInput, ArsenalSet, ArsenalSetInput, AccessorySummary, AdminUser, Aircraft, AircraftAttributeGroup, AircraftInput, AwakeningCostTier, AwakeningLevel, DashboardStats, Drone, DroneInput, DroneType, DroneTypeInput, Feedback, GameType, HiddenAchievement, HiddenAchievementInput, MediaPage, MechDetail, MechInput, MechRank, MechSummary, ModuleDetail, ModuleInput, ModuleQuality, ModuleQualityInput, ModuleSummary, Pilot, PilotInput, PostedBuild, TypeInput, WeaponDetail, WeaponInput, WeaponSummary } from "./types";
import { adminHeaders } from "../auth/adminSession";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

/** Thrown on HTTP 404 so pages can show "not found" instead of a generic error. */
export class NotFoundError extends Error {}

export async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
  if (res.status === 404) throw new NotFoundError(`404 for ${path}`);
  if (!res.ok) throw new Error(`API error ${res.status} for ${path}`);
  return res.json() as Promise<T>;
}

export interface MechFilters {
  typeId?: string;
  rank?: MechRank;
}

/** Browse list. The filters are part of the query KEY, so changing a filter
    is a different cache entry and triggers its own fetch. */
export function useMechs(filters: MechFilters) {
  const params = new URLSearchParams();
  if (filters.typeId) params.set("typeId", filters.typeId);
  if (filters.rank) params.set("rank", filters.rank);
  const qs = params.toString();
  return useQuery({
    queryKey: ["mechs", filters],
    queryFn: () => fetchJson<MechSummary[]>(`/api/mechs${qs ? `?${qs}` : ""}`),
  });
}

/** One mech with everything nested. Doesn't retry 404s — a missing mech
    stays missing; retrying only delays the "not found" screen. */
export function useMech(id: string) {
  return useQuery({
    queryKey: ["mech", id],
    queryFn: () => fetchJson<MechDetail>(`/api/mechs/${id}`),
    // The build editor calls useMech("") before a mech is chosen — don't fetch.
    enabled: id !== "",
    retry: (failureCount, error) =>
      !(error instanceof NotFoundError) && failureCount < 3,
  });
}

/** Absolute URL for an /uploads path — images live on the API server
    (:3000), not the Vite dev server (:5173). */
export function imageSrc(path: string) {
  return `${API_URL}${path}`;
}

// Responsive variant widths the server generates per image (see
// server/src/routes/uploads.ts — these MUST match). The browser picks the
// smallest file that fills the slot, guided by each <img>'s `sizes`.
const VARIANT_WIDTHS = [200, 400, 800, 1200];

/** Build a `srcSet` string for an uploaded image. Swaps the stored file's
    extension for each `-<width>.webp` variant, so it works whether the base
    is .png/.jpg/.webp. Pair with a `sizes` attribute so the browser can pick
    the right width. Falls back to the plain `src` if variants are missing. */
export function srcSet(path: string): string {
  const stem = path.replace(/\.[^./]+$/, "");
  return VARIANT_WIDTHS.map((w) => `${imageSrc(`${stem}-${w}.webp`)} ${w}w`).join(", ");
}

// Default `sizes` for the standard 1/2/3/4-column card grids (mechs, weapons,
// accessories). Roughly: one card's rendered width at each breakpoint.
export const CARD_SIZES =
  "(min-width: 1280px) 270px, (min-width: 1024px) 340px, (min-width: 640px) 48vw, 92vw";

// Shared helper for JSON write requests. The API sends {error: "..."} for
// 400/404/409 — we surface that message so forms can show it to the admin.
export async function sendJson<T>(path: string, method: "POST" | "PUT", body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...adminHeaders() },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function useCreateMech() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: MechInput) => sendJson<MechSummary>("/api/mechs", "POST", input),
    // Invalidating ["mechs"] makes BOTH the admin list and the public browse
    // page refetch — that's how a new mech "appears on the front page".
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mechs"] });
      qc.invalidateQueries({ queryKey: ["pilots"] });
      // Linking a weapon/accessory moves its ownership, so refresh those lists.
      qc.invalidateQueries({ queryKey: ["weapons"] });
      qc.invalidateQueries({ queryKey: ["accessories"] });
    },
  });
}

export function useUpdateMech(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: MechInput) => sendJson<MechSummary>(`/api/mechs/${id}`, "PUT", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mechs"] });
      qc.invalidateQueries({ queryKey: ["mech", id] });
      qc.invalidateQueries({ queryKey: ["pilots"] });
      // Linking a weapon/accessory moves its ownership, so refresh those lists.
      qc.invalidateQueries({ queryKey: ["weapons"] });
      qc.invalidateQueries({ queryKey: ["accessories"] });
    },
  });
}

export function useDeleteMech() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/mechs/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mechs"] }),
  });
}

/** Uploads an image file; resolves to the public URL for imageUrl. */
export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("image", file);
  // NOTE: no Content-Type header — the browser sets the multipart boundary.
  const res = await fetch(`${API_URL}/api/uploads`, { method: "POST", headers: adminHeaders(), body: form });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Upload failed (${res.status})`);
  }
  const data = (await res.json()) as { url: string };
  return data.url;
}

/** Upload a preview video (mp4/webm); returns its "/uploads/..." URL. Stored
    as-is by the server (no processing), unlike images. */
export async function uploadVideo(file: File): Promise<string> {
  const form = new FormData();
  form.append("video", file);
  const res = await fetch(`${API_URL}/api/uploads/video`, { method: "POST", headers: adminHeaders(), body: form });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Upload failed (${res.status})`);
  }
  const data = (await res.json()) as { url: string };
  return data.url;
}

/** Upload a 3D viewer zip; returns the url of its unpacked index.html. */
export async function uploadViewer(file: File): Promise<string> {
  const form = new FormData();
  form.append("viewer", file);
  const res = await fetch(`${API_URL}/api/uploads/viewer`, { method: "POST", headers: adminHeaders(), body: form });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Upload failed (${res.status})`);
  }
  const data = (await res.json()) as { url: string };
  return data.url;
}

export function usePilots() {
  return useQuery({ queryKey: ["pilots"], queryFn: () => fetchJson<Pilot[]>("/api/pilots") });
}

export function useCreatePilot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PilotInput) => sendJson<Pilot>("/api/pilots", "POST", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pilots"] });
      // linking/unlinking can change which mech "has" a pilot
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["weapons"] });
    },
  });
}

export function useUpdatePilot(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PilotInput) => sendJson<Pilot>(`/api/pilots/${id}`, "PUT", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pilots"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["weapons"] });
    },
  });
}

export function useDeletePilot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/pilots/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pilots"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["weapons"] });
    },
  });
}

export function useTypes() {
  return useQuery({ queryKey: ["types"], queryFn: () => fetchJson<GameType[]>("/api/types") });
}

export function useCreateType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TypeInput) => sendJson<GameType>("/api/types", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["types"] }),
  });
}

export function useUpdateType(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TypeInput) => sendJson<GameType>(`/api/types/${id}`, "PUT", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["types"] });
      // a renamed type / new icon shows on mech cards too
      qc.invalidateQueries({ queryKey: ["mechs"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
    },
  });
}

export function useDeleteType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/types/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["types"] }),
  });
}

export function useDrones() {
  return useQuery({ queryKey: ["drones"], queryFn: () => fetchJson<Drone[]>("/api/drones") });
}

export function useCreateDrone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DroneInput) => sendJson<Drone>("/api/drones", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["drones"] }),
  });
}

export function useUpdateDrone(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DroneInput) => sendJson<Drone>(`/api/drones/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["drones"] }),
  });
}

export function useDeleteDrone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/drones/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["drones"] }),
  });
}

// "aircraft" is both singular and plural — this is the LIST hook (the drone
// equivalent is useDrones). There is no "aircrafts" anywhere in the codebase.
export function useAircraft() {
  return useQuery({ queryKey: ["aircraft"], queryFn: () => fetchJson<Aircraft[]>("/api/aircraft") });
}

export function useCreateAircraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AircraftInput) => sendJson<Aircraft>("/api/aircraft", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["aircraft"] }),
  });
}

export function useUpdateAircraft(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AircraftInput) => sendJson<Aircraft>(`/api/aircraft/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["aircraft"] }),
  });
}

export function useDeleteAircraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/aircraft/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["aircraft"] }),
  });
}

/** The aircraft Reset-Effect attribute catalog, grouped by shared caps. Seeded
    server-side and read-only, so there is no create/update/delete counterpart. */
export function useAircraftAttributes() {
  return useQuery({
    queryKey: ["aircraft-attributes"],
    queryFn: () => fetchJson<AircraftAttributeGroup[]>("/api/aircraft-attributes"),
  });
}

export function useDroneTypes() {
  return useQuery({ queryKey: ["drone-types"], queryFn: () => fetchJson<DroneType[]>("/api/drone-types") });
}

export function useCreateDroneType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DroneTypeInput) => sendJson<DroneType>("/api/drone-types", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["drone-types"] }),
  });
}

export function useUpdateDroneType(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DroneTypeInput) => sendJson<DroneType>(`/api/drone-types/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["drone-types"] }),
  });
}

export function useDeleteDroneType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/drone-types/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["drone-types"] }),
  });
}

export function useArsenalSets() {
  return useQuery({ queryKey: ["arsenal-sets"], queryFn: () => fetchJson<ArsenalSet[]>("/api/arsenal-sets") });
}

export function useCreateArsenalSet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ArsenalSetInput) => sendJson<ArsenalSet>("/api/arsenal-sets", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["arsenal-sets"] }),
  });
}

export function useUpdateArsenalSet(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ArsenalSetInput) => sendJson<ArsenalSet>(`/api/arsenal-sets/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["arsenal-sets"] }),
  });
}

export function useDeleteArsenalSet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/arsenal-sets/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["arsenal-sets"] }),
  });
}

export function useArsenalPieces() {
  return useQuery({ queryKey: ["arsenal-pieces"], queryFn: () => fetchJson<ArsenalPiece[]>("/api/arsenal-pieces") });
}

// Piece writes also invalidate "arsenal-sets": each set shows a pieceCount,
// which changes whenever a piece joins, leaves or is deleted.
function useInvalidateArsenal() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["arsenal-pieces"] }),
      qc.invalidateQueries({ queryKey: ["arsenal-sets"] }),
    ]);
}

export function useCreateArsenalPiece() {
  const invalidate = useInvalidateArsenal();
  return useMutation({
    mutationFn: (input: ArsenalPieceInput) => sendJson<ArsenalPiece>("/api/arsenal-pieces", "POST", input),
    onSuccess: invalidate,
  });
}

export function useUpdateArsenalPiece(id: string) {
  const invalidate = useInvalidateArsenal();
  return useMutation({
    mutationFn: (input: ArsenalPieceInput) => sendJson<ArsenalPiece>(`/api/arsenal-pieces/${id}`, "PUT", input),
    onSuccess: invalidate,
  });
}

export function useDeleteArsenalPiece() {
  const invalidate = useInvalidateArsenal();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/arsenal-pieces/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: invalidate,
  });
}

export function useHiddenAchievements() {
  return useQuery({
    queryKey: ["hidden-achievements"],
    queryFn: () => fetchJson<HiddenAchievement[]>("/api/hidden-achievements"),
  });
}

export function useCreateHiddenAchievement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HiddenAchievementInput) =>
      sendJson<HiddenAchievement>("/api/hidden-achievements", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hidden-achievements"] }),
  });
}

export function useUpdateHiddenAchievement(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HiddenAchievementInput) =>
      sendJson<HiddenAchievement>(`/api/hidden-achievements/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hidden-achievements"] }),
  });
}

export function useDeleteHiddenAchievement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/hidden-achievements/${id}`, {
        method: "DELETE",
        headers: adminHeaders(),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hidden-achievements"] }),
  });
}

export function useWeapons() {
  return useQuery({ queryKey: ["weapons"], queryFn: () => fetchJson<WeaponSummary[]>("/api/weapons") });
}

export function useWeapon(id: string) {
  return useQuery({
    queryKey: ["weapon", id],
    queryFn: () => fetchJson<WeaponDetail>(`/api/weapons/${id}`),
    retry: (failureCount, error) =>
      !(error instanceof NotFoundError) && failureCount < 3,
  });
}

export function useCreateWeapon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: WeaponInput) => sendJson<WeaponSummary>("/api/weapons", "POST", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["weapons"] });
      // owner/pilot links may have moved
      qc.invalidateQueries({ queryKey: ["mechs"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["pilots"] });
    },
  });
}

export function useUpdateWeapon(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: WeaponInput) => sendJson<WeaponSummary>(`/api/weapons/${id}`, "PUT", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["weapons"] });
      qc.invalidateQueries({ queryKey: ["mechs"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["pilots"] });
    },
  });
}

export function useDeleteWeapon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/weapons/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["weapons"] });
      qc.invalidateQueries({ queryKey: ["mechs"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["pilots"] });
    },
  });
}

export function useAccessories() {
  return useQuery({ queryKey: ["accessories"], queryFn: () => fetchJson<AccessorySummary[]>("/api/accessories") });
}

export function useCreateAccessory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AccessoryInput) => sendJson<AccessorySummary>("/api/accessories", "POST", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accessories"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["mechs"] });
    },
  });
}

export function useUpdateAccessory(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AccessoryInput) => sendJson<AccessorySummary>(`/api/accessories/${id}`, "PUT", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accessories"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["mechs"] });
    },
  });
}

export function useDeleteAccessory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/accessories/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accessories"] });
      qc.invalidateQueries({ queryKey: ["mech"] });
      qc.invalidateQueries({ queryKey: ["mechs"] });
    },
  });
}

export function useAccessorySets() {
  return useQuery({ queryKey: ["accessory-sets"], queryFn: () => fetchJson<AccessorySet[]>("/api/accessory-sets") });
}

export function useCreateAccessorySet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AccessorySetInput) => sendJson<AccessorySet>("/api/accessory-sets", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["accessory-sets"] }),
  });
}

export function useUpdateAccessorySet(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AccessorySetInput) => sendJson<AccessorySet>(`/api/accessory-sets/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["accessory-sets"] }),
  });
}

export function useDeleteAccessorySet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/accessory-sets/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["accessory-sets"] }),
  });
}

/** Community build feed — all posted builds, newest first. Public, no auth. */
export function usePostedBuilds() {
  return useQuery({
    queryKey: ["posted-builds"],
    queryFn: () => fetchJson<PostedBuild[]>("/api/builds"),
  });
}

/** Single posted build by id — used by the detail page. */
export function usePostedBuild(id: string) {
  return useQuery({
    queryKey: ["posted-builds", id],
    queryFn: () => fetchJson<PostedBuild>(`/api/builds/${id}`),
    retry: (failureCount, error) => !(error instanceof NotFoundError) && failureCount < 3,
  });
}

// ---------- Admin: user management ----------
// GET /api/admin/users returns PII and is guarded, so (unlike the public
// catalogs) this GET must carry the admin token.
async function adminFetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { headers: adminHeaders() });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

/** Every registered user, newest first — admin Users page. */
export function useAdminUsers() {
  return useQuery({
    queryKey: ["admin-users"],
    queryFn: () => adminFetchJson<AdminUser[]>("/api/admin/users"),
  });
}

/** Admin Dashboard metrics — users + posts from our DB, visitors from GA4. */
export function useDashboardStats() {
  return useQuery({
    queryKey: ["admin-stats"],
    queryFn: () => adminFetchJson<DashboardStats>("/api/admin/stats"),
  });
}

/** Delete a user (cascades their builds + hearts). */
export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/admin/users/${id}`, {
        method: "DELETE",
        headers: adminHeaders(),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
  });
}

// ---------- Feedback (public form + admin Messages) ----------

export interface FeedbackInput {
  name: string;
  message: string;
  website: string; // honeypot — real users leave this empty
}

/** Public submit. Surfaces the server's message (e.g. the 429 "Too fast,
    slow down :)" or a 400 validation message) so the form can show it. */
export function useSubmitFeedback() {
  return useMutation({
    mutationFn: async (input: FeedbackInput) => {
      const res = await fetch(`${API_URL}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
      return res.json() as Promise<{ ok: true }>;
    },
  });
}

const FEEDBACK_KEY = ["admin-feedback"] as const;
const FEEDBACK_UNREAD_KEY = ["feedback-unread-count"] as const;

/** Admin Messages list — newest first (server-ordered). */
export function useAdminFeedback() {
  return useQuery({
    queryKey: FEEDBACK_KEY,
    queryFn: () => adminFetchJson<Feedback[]>("/api/feedback"),
  });
}

/** Unread count for the admin header bell. */
export function useUnreadFeedbackCount() {
  return useQuery({
    queryKey: FEEDBACK_UNREAD_KEY,
    queryFn: () => adminFetchJson<{ count: number }>("/api/feedback/unread-count"),
  });
}

/** Mark every unread message read (called when the Messages page opens). */
export function useMarkFeedbackRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`${API_URL}/api/feedback/mark-read`, {
        method: "POST",
        headers: adminHeaders(),
      });
      if (!res.ok) throw new Error(`API error ${res.status}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: FEEDBACK_UNREAD_KEY }),
  });
}

/** Delete one message. */
export function useDeleteFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/feedback/${id}`, {
        method: "DELETE",
        headers: adminHeaders(),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: FEEDBACK_KEY });
      qc.invalidateQueries({ queryKey: FEEDBACK_UNREAD_KEY });
    },
  });
}

// ---- Module qualities (catalog) ----

export function useModuleQualities() {
  return useQuery({ queryKey: ["module-qualities"], queryFn: () => fetchJson<ModuleQuality[]>("/api/module-qualities") });
}

export function useCreateModuleQuality() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ModuleQualityInput) => sendJson<ModuleQuality>("/api/module-qualities", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["module-qualities"] }),
  });
}

export function useUpdateModuleQuality(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ModuleQualityInput) => sendJson<ModuleQuality>(`/api/module-qualities/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["module-qualities"] }),
  });
}

export function useDeleteModuleQuality() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/module-qualities/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["module-qualities"] }),
  });
}

/** Create-or-update a module quality: PUT when an id is given, else POST. Lets
    callers (e.g. the module form's per-tier attribute editor) save a tier
    without knowing up front whether its catalog row already exists. */
export function useUpsertModuleQuality() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ModuleQualityInput & { id?: string }) =>
      id
        ? sendJson<ModuleQuality>(`/api/module-qualities/${id}`, "PUT", body)
        : sendJson<ModuleQuality>("/api/module-qualities", "POST", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["module-qualities"] }),
  });
}

// ---- Modules ----

export function useModules() {
  return useQuery({ queryKey: ["modules"], queryFn: () => fetchJson<ModuleSummary[]>("/api/modules") });
}

export function useModule(id: string) {
  return useQuery({
    queryKey: ["module", id],
    queryFn: () => fetchJson<ModuleDetail>(`/api/modules/${id}`),
    enabled: id !== "",
    retry: (failureCount, error) =>
      !(error instanceof NotFoundError) && failureCount < 3,
  });
}

export function useCreateModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ModuleInput) => sendJson<ModuleDetail>("/api/modules", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useUpdateModule(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ModuleInput) => sendJson<ModuleDetail>(`/api/modules/${id}`, "PUT", input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["modules"] });
      qc.invalidateQueries({ queryKey: ["module", id] });
    },
  });
}

export function useDeleteModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/modules/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["modules"] }),
  });
}

// ---- Awakening ----

/** One mech's awakening tree. Admin-facing, but the GET itself is public. */
export function useAwakening(mechId: string) {
  return useQuery({
    queryKey: ["awakening", mechId],
    queryFn: () => fetchJson<AwakeningLevel[]>(`/api/awakening/mechs/${mechId}`),
    enabled: mechId !== "",
  });
}

/** Replace-the-set save: the editor always submits the whole tree. */
export function useSaveAwakening(mechId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (levels: unknown[]) =>
      sendJson<AwakeningLevel[]>(`/api/awakening/mechs/${mechId}`, "PUT", { levels }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["awakening", mechId] });
      // The mech detail read embeds awakeningLevels, so it is stale now too.
      qc.invalidateQueries({ queryKey: ["mech"] });
    },
  });
}

export function useAwakeningCostTiers() {
  return useQuery({
    queryKey: ["awakening-cost-tiers"],
    queryFn: () => fetchJson<AwakeningCostTier[]>("/api/awakening/cost-tiers"),
  });
}

export function useSaveAwakeningCostTiers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tiers: AwakeningCostTier[]) =>
      sendJson<AwakeningCostTier[]>("/api/awakening/cost-tiers", "PUT", { tiers }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["awakening-cost-tiers"] }),
  });
}

// ── Media library (admin) ────────────────────────────────────────────────

export interface MediaParams {
  search?: string;
  sort?: "newest" | "oldest";
  type?: "image" | "video" | "all";
  /** "unused" = files no record points at (the clean-up view). */
  usage?: "all" | "used" | "unused";
  page?: number;
  limit?: number;
}

/** One page of the uploads folder. The params are part of the query KEY, so
    each search/sort/page is its own cache entry. keepPreviousData keeps the old
    grid on screen while the next page loads instead of flashing a skeleton. */
export function useMedia(params: MediaParams) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.sort) qs.set("sort", params.sort);
  if (params.type) qs.set("type", params.type);
  if (params.usage && params.usage !== "all") qs.set("usage", params.usage);
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  return useQuery({
    queryKey: ["media", params],
    queryFn: () => adminFetchJson<MediaPage>(`/api/media?${qs.toString()}`),
    placeholderData: keepPreviousData,
  });
}

/** Delete an uploaded file (and its resized copies) by file name. */
export function useDeleteMedia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch(`${API_URL}/api/media/${name}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    // Deleting a file also empties the image field of every record that used
    // it (mechs, weapons, ...), so refresh ALL cached data, not just the media
    // list — otherwise those pages keep showing the old, now-missing image.
    onSuccess: () => qc.invalidateQueries(),
  });
}

/** Every file matching the filters (no paging) as name + how many records use
    it. Powers "select all N" — the grid itself only ever loads one page. */
export async function fetchMediaNames(params: Omit<MediaParams, "page" | "limit">) {
  const qs = new URLSearchParams({ names: "1" });
  if (params.search) qs.set("search", params.search);
  if (params.type) qs.set("type", params.type);
  if (params.usage && params.usage !== "all") qs.set("usage", params.usage);
  return adminFetchJson<{ files: { name: string; usageCount: number }[]; total: number }>(
    `/api/media?${qs.toString()}`,
  );
}

/** Delete many files at once (and clear the records that used them). */
export function useDeleteMediaBulk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (names: string[]) => {
      const res = await fetch(`${API_URL}/api/media`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...adminHeaders() },
        body: JSON.stringify({ names }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
      return (await res.json()) as { deleted: number; missing: number };
    },
    // Same reasoning as useDeleteMedia: records lose their image too.
    onSuccess: () => qc.invalidateQueries(),
  });
}

// ---- Chips ------------------------------------------------------------------

export function useChips() {
  return useQuery({ queryKey: ["chips"], queryFn: () => fetchJson<Chip[]>("/api/chips") });
}

export function useCreateChip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ChipInput) => sendJson<Chip>("/api/chips", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chips"] }),
  });
}

export function useUpdateChip(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ChipInput) => sendJson<Chip>(`/api/chips/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chips"] }),
  });
}

export function useDeleteChip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/chips/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chips"] }),
  });
}

/** Upserts many chips by name in one request (the Import JSON button). */
export function useImportChips() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (chips: ChipInput[]) => sendJson<ChipImportResult>("/api/chips/import", "POST", { chips }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chips"] }),
  });
}


// ---- Event calendar ---------------------------------------------------------

/** Events overlapping an optional date range. The range is part of the query KEY,
    so each month the popup shows is its own cache entry. */
export function useEvents(range?: { from: string; to: string }) {
  const qs = range ? `?from=${range.from}&to=${range.to}` : "";
  return useQuery({
    queryKey: ["events", range?.from ?? null, range?.to ?? null],
    queryFn: () => fetchJson<CalendarEvent[]>(`/api/events${qs}`),
  });
}

// Every events mutation invalidates the ["events"] prefix: all ranges refetch.
export function useCreateEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EventInput) => sendJson<CalendarEvent>("/api/events", "POST", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["events"] }),
  });
}

export function useUpdateEvent(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EventInput) => sendJson<CalendarEvent>(`/api/events/${id}`, "PUT", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["events"] }),
  });
}

export function useDeleteEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_URL}/api/events/${id}`, { method: "DELETE", headers: adminHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `API error ${res.status}`);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["events"] }),
  });
}

/** Upserts many events by game id in one request (the Import JSON button). */
export function useImportEvents() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (events: EventInput[]) => sendJson<EventImportResult>("/api/events/import", "POST", { events }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["events"] }),
  });
}

/** The image registry (game image name -> uploaded url). Admin-only. */
export function useEventAssets(enabled = true) {
  return useQuery({
    queryKey: ["event-assets"],
    enabled,
    queryFn: async () => {
      const res = await fetch(`${API_URL}/api/event-assets`, { headers: adminHeaders() });
      if (!res.ok) throw new Error(`API error ${res.status} for /api/event-assets`);
      return (await res.json()) as EventAsset[];
    },
  });
}

/** Registers freshly uploaded import images under their game names. */
export function saveEventAssets(assets: EventAsset[]) {
  return sendJson<{ saved: number }>("/api/event-assets/bulk", "POST", { assets });
}
