import { Router, type IRouter } from "express";
import { db, settingsTable } from "@workspace/db";
import { UpdateSettingsBody } from "@workspace/api-zod";

const router: IRouter = Router();

async function ensureSettings() {
  const existing = await db.select().from(settingsTable).limit(1);
  if (existing.length === 0) {
    await db.insert(settingsTable).values({
      bikeRate: 4,
      carRate: 10,
      trainRate: 2,
      busRate: 2,
    });
  }
  return db.select().from(settingsTable).limit(1).then((r) => r[0]);
}

router.get("/settings", async (_req, res): Promise<void> => {
  const settings = await ensureSettings();
  res.json(settings);
});

router.put("/settings", async (req, res): Promise<void> => {
  const parsed = UpdateSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  await ensureSettings();
  const settings = await db.select().from(settingsTable).limit(1);
  if (settings.length === 0) {
    res.status(500).json({ error: "Settings not found" });
    return;
  }

  const updateData: Partial<typeof settingsTable.$inferInsert> = {};
  if (parsed.data.bikeRate !== undefined) updateData.bikeRate = parsed.data.bikeRate;
  if (parsed.data.carRate !== undefined) updateData.carRate = parsed.data.carRate;
  if (parsed.data.trainRate !== undefined) updateData.trainRate = parsed.data.trainRate;
  if (parsed.data.busRate !== undefined) updateData.busRate = parsed.data.busRate;

  const [updated] = await db
    .update(settingsTable)
    .set(updateData)
    .returning();

  res.json(updated);
});

export default router;
