import { Router, type IRouter } from "express";
import healthRouter from "./health";
import routesRouter from "./routes";
import settingsRouter from "./settings";
import sheetsRouter from "./sheets";
import statsRouter from "./stats";

const router: IRouter = Router();

router.use(healthRouter);
router.use(routesRouter);
router.use(settingsRouter);
router.use(sheetsRouter);
router.use(statsRouter);

export default router;
