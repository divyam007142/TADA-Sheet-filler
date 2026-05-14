import { Router, type IRouter } from "express";
import { db, routesTable, generationHistoryTable } from "@workspace/db";
import { desc, count, sum } from "drizzle-orm";

const router: IRouter = Router();

router.get("/stats", async (_req, res): Promise<void> => {
  const [routeCount] = await db.select({ count: count() }).from(routesTable);
  const [genCount] = await db.select({ count: count() }).from(generationHistoryTable);
  const [taSum] = await db.select({ total: sum(generationHistoryTable.totalTA) }).from(generationHistoryTable);

  const recentRoutes = await db
    .select()
    .from(routesTable)
    .orderBy(desc(routesTable.createdAt))
    .limit(5);

  res.json({
    totalRoutes: routeCount?.count ?? 0,
    totalGenerations: genCount?.count ?? 0,
    totalTAProcessed: parseFloat(taSum?.total ?? "0") || 0,
    recentRoutes,
  });
});

export default router;
