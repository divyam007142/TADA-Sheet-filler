import { Router, type IRouter } from "express";
import { SettingsModel, settingsToJson } from "../models/Settings.js";
import { UpdateSettingsBody } from "@workspace/api-zod";
import { isMongoConnected } from "../lib/mongodb.js";

const router: IRouter = Router();

const DEFAULT_SETTINGS = {
  id: "default",
  bikeRate: 4,
  carRate: 10,
  trainRate: 2,
  busRate: 2,
  dailyLodging: 0,
  dailyDietary: 0,
  updatedAt: new Date().toISOString(),
};

async function ensureSettings() {
  let settings = await SettingsModel.findOne().lean();
  if (!settings) {
    const created = await SettingsModel.create({ bikeRate: 4, carRate: 10, trainRate: 2, busRate: 2, dailyLodging: 0, dailyDietary: 0 });
    settings = created.toObject();
  }
  return settings;
}

router.get("/settings", async (_req, res): Promise<void> => {
  if (!isMongoConnected()) {
    res.json(DEFAULT_SETTINGS);
    return;
  }
  const settings = await ensureSettings();
  res.json(settingsToJson(settings));
});

router.put("/settings", async (req, res): Promise<void> => {
  if (!isMongoConnected()) {
    res.status(503).json({ error: "Database not connected. Please add MONGODB_URI to secrets." });
    return;
  }

  const parsed = UpdateSettingsBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  await ensureSettings();
  const settings = await SettingsModel.findOneAndUpdate({}, { $set: parsed.data }, { new: true }).lean();
  if (!settings) { res.status(500).json({ error: "Settings not found" }); return; }

  res.json(settingsToJson(settings));
});

export default router;
