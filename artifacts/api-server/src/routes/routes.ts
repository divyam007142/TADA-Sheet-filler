import { Router, type IRouter } from "express";
import { eq, ilike, or } from "drizzle-orm";
import { db, routesTable } from "@workspace/db";
import {
  ListRoutesQueryParams,
  CreateRouteBody,
  GetRouteParams,
  UpdateRouteParams,
  UpdateRouteBody,
  DeleteRouteParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/routes", async (req, res): Promise<void> => {
  const query = ListRoutesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const { search } = query.data;

  let routes;
  if (search && search.trim()) {
    routes = await db
      .select()
      .from(routesTable)
      .where(
        or(
          ilike(routesTable.from, `%${search}%`),
          ilike(routesTable.to, `%${search}%`)
        )
      )
      .orderBy(routesTable.usageCount);
  } else {
    routes = await db.select().from(routesTable).orderBy(routesTable.usageCount);
  }

  res.json(routes);
});

router.post("/routes", async (req, res): Promise<void> => {
  const parsed = CreateRouteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { from: fromLoc, to: toLoc, distance, formula, notes } = parsed.data;

  const [route] = await db
    .insert(routesTable)
    .values({ from: fromLoc, to: toLoc, distance, formula: formula ?? null, notes: notes ?? null })
    .returning();

  res.status(201).json(route);
});

router.get("/routes/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetRouteParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [route] = await db
    .select()
    .from(routesTable)
    .where(eq(routesTable.id, params.data.id));

  if (!route) {
    res.status(404).json({ error: "Route not found" });
    return;
  }

  res.json(route);
});

router.put("/routes/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = UpdateRouteParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateRouteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const updateData: Partial<typeof routesTable.$inferInsert> = {};
  if (parsed.data.from !== undefined) updateData.from = parsed.data.from;
  if (parsed.data.to !== undefined) updateData.to = parsed.data.to;
  if (parsed.data.distance !== undefined) updateData.distance = parsed.data.distance;
  if (parsed.data.formula !== undefined) updateData.formula = parsed.data.formula;
  if (parsed.data.notes !== undefined) updateData.notes = parsed.data.notes;

  const [route] = await db
    .update(routesTable)
    .set(updateData)
    .where(eq(routesTable.id, params.data.id))
    .returning();

  if (!route) {
    res.status(404).json({ error: "Route not found" });
    return;
  }

  res.json(route);
});

router.delete("/routes/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = DeleteRouteParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [route] = await db
    .delete(routesTable)
    .where(eq(routesTable.id, params.data.id))
    .returning();

  if (!route) {
    res.status(404).json({ error: "Route not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
