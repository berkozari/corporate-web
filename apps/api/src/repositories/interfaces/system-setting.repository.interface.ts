import type {
  CreateSystemSettingInput,
  SystemSettingEntity,
  SystemSettingFilters,
  UpdateSystemSettingInput,
  SystemSettingPaginationInput,
  SystemSettingPage,
} from "../../types/system-setting.types.js";

export interface SystemSettingRepository {
  findByKey(key: string): Promise<SystemSettingEntity | null>;

  findMany(filters: SystemSettingFilters): Promise<SystemSettingEntity[]>;

  create(input: CreateSystemSettingInput): Promise<SystemSettingEntity>;

  updateByKey(key: string, input: UpdateSystemSettingInput): Promise<SystemSettingEntity>;

  deleteByKey(key: string): Promise<void>;

  findPage(input: SystemSettingPaginationInput): Promise<SystemSettingPage>;
}
