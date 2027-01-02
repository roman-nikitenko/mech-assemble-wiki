import { Router } from "express";
import { prisma } from "../lib/prisma";

export const latestRouter = Router();

// "When did this table last get a new row?" — for the newest of several tables.
async function newest(...queries: Promise<{ _max: { createdAt: Date | null } }>[]) {
  const dates = (await Promise.all(queries)).flatMap((q) => q._max.createdAt ?? []);
  return dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;
}

const MAX = { _max: { createdAt: true } } as const;

// GET /api/latest — drives the "something new" mark on the public tabs. One
// small request instead of downloading every catalog just to read its dates.
// Builds are left out: they are players' posts, not new wiki content.
latestRouter.get("/", async (_req, res) => {
  const [mechs, weapons, accessories, pilots, drones, aircraft, finalRaid, modules, chips, calendar] =
    await Promise.all([
      newest(prisma.mech.aggregate(MAX)),
      newest(prisma.weapon.aggregate(MAX)),
      newest(prisma.accessory.aggregate(MAX), prisma.accessorySet.aggregate(MAX)),
      newest(prisma.pilot.aggregate(MAX)),
      newest(prisma.drone.aggregate(MAX)),
      newest(prisma.aircraft.aggregate(MAX)),
      newest(prisma.arsenalSet.aggregate(MAX), prisma.arsenalPiece.aggregate(MAX), prisma.hiddenAchievement.aggregate(MAX)),
      newest(prisma.module.aggregate(MAX)),
      newest(prisma.chip.aggregate(MAX)),
      newest(prisma.event.aggregate(MAX)),
    ]);
  res.json({ mechs, weapons, accessories, pilots, drones, aircraft, finalRaid, modules, chips, calendar });
});
