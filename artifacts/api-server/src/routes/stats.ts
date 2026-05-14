import { Router, type IRouter } from "express";
import { RouteModel, routeToJson } from "../models/Route.js";
import { GenerationHistoryModel } from "../models/GenerationHistory.js";
import { isMongoConnected } from "../lib/mongodb.js";

const router: IRouter = Router();

router.get("/stats", async (_req, res): Promise<void> => {
  if (!isMongoConnected()) {
    res.json({ totalRoutes: 0, totalGenerations: 0, totalTAProcessed: 0, recentRoutes: [] });
    return;
  }

  const [totalRoutes, totalGenerations, taAgg, recentRoutes] = await Promise.all([
    RouteModel.countDocuments(),
    GenerationHistoryModel.countDocuments(),
    GenerationHistoryModel.aggregate([
      { $group: { _id: null, total: { $sum: "$totalTA" } } },
    ]),
    RouteModel.find().sort({ createdAt: -1 }).limit(5).lean(),
  ]);

  res.json({
    totalRoutes,
    totalGenerations,
    totalTAProcessed: taAgg[0]?.total ?? 0,
    recentRoutes: recentRoutes.map(routeToJson),
  });
});

export default router;
