import { Router, type IRouter } from "express";
import { RouteModel, routeToJson } from "../models/Route.js";
import { isMongoConnected } from "../lib/mongodb.js";
import {
  ListRoutesQueryParams,
  CreateRouteBody,
  GetRouteParams,
  UpdateRouteParams,
  UpdateRouteBody,
  DeleteRouteParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

const mongoRequired = (_req: import("express").Request, res: import("express").Response): boolean => {
  if (!isMongoConnected()) {
    res.status(503).json({ error: "Database not connected. Please add MONGODB_URI to secrets." });
    return false;
  }
  return true;
};

router.get("/routes", async (req, res): Promise<void> => {
  if (!isMongoConnected()) { res.json([]); return; }

  const query = ListRoutesQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: query.error.message }); return; }

  const { search } = query.data;
  const filter = search?.trim()
    ? { $or: [{ from: { $regex: search, $options: "i" } }, { to: { $regex: search, $options: "i" } }] }
    : {};

  const routes = await RouteModel.find(filter).sort({ usageCount: -1 }).lean();
  res.json(routes.map(routeToJson));
});

router.post("/routes", async (req, res): Promise<void> => {
  if (!mongoRequired(req, res)) return;

  const parsed = CreateRouteBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const route = await RouteModel.create({
    from: parsed.data.from,
    to: parsed.data.to,
    distance: parsed.data.distance,
    formula: parsed.data.formula ?? null,
    notes: parsed.data.notes ?? null,
  });

  res.status(201).json(routeToJson(route.toObject()));
});

router.get("/routes/:id", async (req, res): Promise<void> => {
  if (!mongoRequired(req, res)) return;
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetRouteParams.safeParse({ id: raw });
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const route = await RouteModel.findById(params.data.id).lean();
  if (!route) { res.status(404).json({ error: "Route not found" }); return; }

  res.json(routeToJson(route));
});

router.put("/routes/:id", async (req, res): Promise<void> => {
  if (!mongoRequired(req, res)) return;
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = UpdateRouteParams.safeParse({ id: raw });
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const parsed = UpdateRouteBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const route = await RouteModel.findByIdAndUpdate(params.data.id, { $set: parsed.data }, { new: true }).lean();
  if (!route) { res.status(404).json({ error: "Route not found" }); return; }

  res.json(routeToJson(route));
});

router.delete("/routes/:id", async (req, res): Promise<void> => {
  if (!mongoRequired(req, res)) return;
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = DeleteRouteParams.safeParse({ id: raw });
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const route = await RouteModel.findByIdAndDelete(params.data.id).lean();
  if (!route) { res.status(404).json({ error: "Route not found" }); return; }

  res.sendStatus(204);
});

export default router;
