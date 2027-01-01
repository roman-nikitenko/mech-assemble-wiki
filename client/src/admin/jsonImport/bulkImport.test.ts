import { describe, expect, it } from "vitest";
import { BULK_FORMAT, EXAMPLE_BULK_JSON, parseBulkFiles, previewBulk, runBulk, type BulkApi } from "./bulkImport";

const parse = (...files: unknown[]) => {
  const result = parseBulkFiles(files);
  if (!result.ok) throw new Error(result.message);
  return result.value;
};
const bulk = (data: Record<string, unknown>) => parse({ format: BULK_FORMAT, ...data });

const emptyMech = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, slug: name.toLowerCase(), rank: "Standard", epithet: null, type: null, specialBonus: null, lore: null,
  imageUrl: null, iconUrl: null, cardSkillIconUrl: null, ssViewerUrl: null, rankUpPreview: [], traits: [], skins: [],
  skillNodes: [], pilot: null, weapon: null, accessory: null, ...extra,
});

/** A stand-in server: lists per path, records every write. */
function fakeApi(seed: Record<string, Record<string, unknown>[]> = {}, failOn = "") {
  const db: Record<string, Record<string, unknown>[]> = {
    types: [], "drone-types": [], mechs: [], weapons: [], pilots: [], accessories: [], aircraft: [], drones: [], ...seed,
  };
  const writes: { method: string; path: string; body: Record<string, unknown> }[] = [];
  let next = 0;
  const api: BulkApi = {
    async get<T>(path: string): Promise<T> {
      if (path.startsWith("/api/awakening/")) return [] as T;
      const [, , table, id] = path.split("/");
      return (id ? db[table].find((r) => r.id === id) : db[table]) as T;
    },
    async send<T>(path: string, method: "POST" | "PUT", body: unknown): Promise<T> {
      const data = body as Record<string, unknown>;
      writes.push({ method, path, body: data });
      if (failOn && data.name === failOn) throw new Error("boom");
      if (method !== "POST") return {} as T;
      const table = path.split("/")[2];
      const id = `new-${++next}`;
      const row = table === "mechs" ? emptyMech(id, data.name as string, { rank: data.rank })
        : { id, name: data.name, tier: data.tier, mech: null, weapon: null, pilot: null, type: null,
            rankUpPreview: [], weaponSkins: [], skillNodes: [], bonusPerLevel: [], attributes: [], levelUpBonuses: [] };
      db[table].push(row);
      return row as T;
    },
    async upload(file: File) {
      return `/uploads/${file.name}`;
    },
  };
  return { api, writes };
}

describe("parseBulkFiles", () => {
  it("accepts its own example", () => {
    const data = parse(JSON.parse(EXAMPLE_BULK_JSON));
    expect([
      data.mechs.length, data.weapons.length, data.pilots.length, data.accessories.length, data.aircraft.length,
      data.drones.length,
    ]).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("merges several files, including single-record exports", () => {
    const data = parse(
      { format: "mech-assemble-mech", name: "A" },
      { format: BULK_FORMAT, pilots: [{ name: "P" }] },
    );
    expect(data.mechs[0].name).toBe("A");
    expect(data.pilots[0].name).toBe("P");
  });

  it.each([
    ["an unknown format", { format: "chips" }],
    ["a bad entry", { format: BULK_FORMAT, mechs: [{ name: "A" }, { rank: "S" }] }],
    ["the same name twice", { format: BULK_FORMAT, weapons: [{ name: "A" }, { name: "a" }] }],
    ["nothing to import", { format: BULK_FORMAT }],
  ])("rejects %s", (_label, json) => {
    expect(parseBulkFiles([json]).ok).toBe(false);
  });
});

describe("previewBulk", () => {
  it("says what is created, updated and skipped", async () => {
    const { api, writes } = fakeApi({
      mechs: [emptyMech("m1", "Old")],
      weapons: [{ id: "w1", name: "Twin" }, { id: "w2", name: "twin" }],
    });
    const rows = await previewBulk(bulk({
      mechs: [{ name: "old" }, { name: "New", weapon: "Brand Gun", pilot: "Ghost" }],
      weapons: [{ name: "Twin" }, { name: "Brand Gun" }],
    }), api);

    expect(rows.map((r) => [r.name, r.action])).toEqual([
      ["old", "update"], ["New", "create"], ["Twin", "skip"], ["Brand Gun", "create"],
    ]);
    // A weapon created by this same file is not "missing"; the pilot is.
    expect(rows[1].warnings.join(" ")).not.toContain("Brand Gun");
    expect(rows[1].warnings.join(" ")).toContain("Ghost");
    expect(writes).toEqual([]);
  });
});

describe("runBulk", () => {
  it("creates a drone, then fills its type and keeps what the file omits on update", async () => {
    const { api, writes } = fakeApi({
      "drone-types": [{ id: "d1", name: "Battle" }],
      drones: [{ id: "old", name: "Old", tier: "S", atk: "5", previewVideoUrl: "/uploads/v.mp4", levelUpBonuses: ["a"] }],
    });
    const result = await runBulk(bulk({ drones: [{ name: "Old", type: "Battle" }, { name: "New", tier: "S" }] }), api, []);

    expect(result.failed).toEqual([]);
    expect(writes[0]).toMatchObject({ method: "POST", path: "/api/drones", body: { name: "New", tier: "S" } });
    expect(writes[1].body).toMatchObject({
      droneTypeId: "d1", atk: "5", previewVideoUrl: "/uploads/v.mp4", levelUpBonuses: ["a", "", "", ""],
    });
  });

  it("creates everything first, then links records to each other", async () => {
    const { api, writes } = fakeApi();
    const result = await runBulk(bulk({
      mechs: [{ name: "Shadow", rank: "S", weapon: "Gun" }],
      weapons: [{ name: "Gun", tier: "S", mech: "Shadow" }],
    }), api, []);

    expect(result.failed).toEqual([]);
    expect(writes.map((w) => w.method)).toEqual(["POST", "POST", "PUT", "PUT"]);
    expect(writes[2].body).toMatchObject({ name: "Shadow", weaponId: "new-2" });
    expect(writes[3].body).toMatchObject({ name: "Gun", mechId: "new-1" });
  });

  it("keeps what the file does not mention when updating", async () => {
    const { api, writes } = fakeApi({
      mechs: [emptyMech("m1", "Old", { lore: "keep me", rankUpPreview: ["a"], traits: [{ trait: { name: "Fast" } }] })],
    });
    await runBulk(bulk({ mechs: [{ name: "Old", specialBonus: "ATK +1%" }] }), api, []);

    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ method: "PUT", path: "/api/mechs/m1" });
    expect(writes[0].body).toMatchObject({ lore: "keep me", specialBonus: "ATK +1%", traitNames: ["Fast"] });
    expect((writes[0].body.rankUpPreview as string[])[0]).toBe("a");
  });

  it("saves all six awakening levels for an S mech", async () => {
    const { api, writes } = fakeApi();
    await runBulk(bulk({ mechs: [{ name: "A", rank: "S", awakening: [{ n: 2, live: true }] }] }), api, []);
    const save = writes.find((w) => w.path.startsWith("/api/awakening/"))!;
    expect((save.body.levels as unknown[]).length).toBe(6);
  });

  it("uploads images by file name and carries on past a failed record", async () => {
    const { api, writes } = fakeApi({}, "Bad");
    const result = await runBulk(
      bulk({ aircraft: [{ name: "Bad" }, { name: "Good", image: "art/good.png" }] }),
      api,
      [new File(["x"], "good.webp")],
    );
    expect(result.failed).toEqual(["aircraft Bad: boom"]);
    expect(result.created).toBe(1);
    expect(writes.at(-1)!.body).toMatchObject({ name: "Good", imageUrl: "/uploads/good.webp" });
  });
});
