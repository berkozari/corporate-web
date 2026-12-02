import { prisma } from "../lib/prisma.js";

import { PrismaSystemSettingRepository } from "../repositories/system-setting.repository.js";

import { SystemSettingService } from "../services/system-setting.service.js";

export const systemSettingRepository = new PrismaSystemSettingRepository(prisma);

export const systemSettingService = new SystemSettingService(systemSettingRepository);
