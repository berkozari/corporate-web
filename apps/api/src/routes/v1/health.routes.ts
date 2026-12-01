import { Router } from "express";

import { livenessController } from "../../controllers/health.controller.js";

export const healthRouter: Router = Router();

healthRouter.get("/", livenessController);

healthRouter.get("/live", livenessController);
