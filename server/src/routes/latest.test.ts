import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../app";
import { prisma } from "../lib/prisma";

afterAll(async () => {
  await prisma.pilot.deleteMany({ where: { name: { startsWith: "[test:latest] " } } });
  await prisma.$disconnect();
});

describe("GET /api/latest", () => {
  it("reports, per section, when the newest item was added", async () => {
    const pilot = await prisma.pilot.create({ data: { name: "[test:latest] Rookie" } });
    const res = await request(app).get("/api/latest");
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(
      ["accessories", "aircraft", "calendar", "chips", "drones", "finalRaid", "mechs", "modules", "pilots", "weapons"],
    );
    // >= : other test files may add rows at the same time.
    expect(Date.parse(res.body.pilots)).toBeGreaterThanOrEqual(pilot.createdAt.getTime());
  });
});
