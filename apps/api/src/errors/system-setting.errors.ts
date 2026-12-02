export class SystemSettingNotFoundError extends Error {
  readonly code = "SYSTEM_SETTING_NOT_FOUND";

  constructor() {
    super("System setting not found");

    this.name = "SystemSettingNotFoundError";
  }
}

export class SystemSettingConflictError extends Error {
  readonly code = "SYSTEM_SETTING_CONFLICT";

  constructor() {
    super("A system setting with this key already exists");

    this.name = "SystemSettingConflictError";
  }
}
