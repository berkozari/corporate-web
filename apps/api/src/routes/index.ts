import { Router } from "express";

import { API_PREFIX } from "../constants/app.js";
import { v1Router } from "./v1/index.js";

export const apiRouter: Router = Router();

apiRouter.use(API_PREFIX, v1Router);
