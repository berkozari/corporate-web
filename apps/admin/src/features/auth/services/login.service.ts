import { sessionService } from "./session.service";
import { authStore } from "@/stores/auth.store";
import { ApiError, normalizeApiError } from "@/services/api/api-error";

import { loginSchema, type LoginFormValues } from "../schemas/login.schema";
import { authApi } from "./auth.api";

export function createLoginAction(
  api: Pick<typeof authApi, "getCsrfToken" | "login"> = authApi,
  store = authStore,
) {
  let inFlight = false;

  return async function signIn(input: LoginFormValues): Promise<void> {
    if (
      inFlight ||
      store.getState().status === "pending" ||
      store.getState().status === "authenticated"
    ) {
      throw new ApiError({
        kind: "unexpected",
        code: "AUTH_TRANSITION_BLOCKED",
        message: "An authentication operation is already active.",
      });
    }

    const parsed = loginSchema.safeParse(input);

    if (!parsed.success) {
      throw new ApiError({
        kind: "unexpected",
        code: "INVALID_LOGIN_INPUT",
        message: "Please check your email and password.",
      });
    }

    inFlight = true;
    const generation = store.getState().beginTransition();

    try {
      const csrfToken = await api.getCsrfToken("login");

      if (store.getState().generation !== generation) {
        throw new ApiError({
          kind: "cancelled",
          code: "AUTH_STATE_CHANGED",
          message: "The authentication state has changed.",
        });
      }

      const issuedAt = Date.now();
      const data = await api.login(parsed.data, csrfToken);

      if (!store.getState().acceptSession(generation, data, issuedAt)) {
        throw new ApiError({
          kind: "cancelled",
          code: "AUTH_STATE_CHANGED",
          message: "The authentication state has changed.",
        });
      }
    } catch (error) {
      const normalized = normalizeApiError(error);

      const unavailable =
        normalized.kind === "network" ||
        normalized.kind === "timeout" ||
        normalized.kind === "invalid-response" ||
        normalized.kind === "unexpected" ||
        (normalized.status ?? 0) >= 500;

      store.getState().clearSession(generation, unavailable ? "unavailable" : "anonymous");

      throw normalized;
    } finally {
      inFlight = false;
    }
  };
}

const loginAction = createLoginAction();

export function signIn(input: LoginFormValues): Promise<void> {
  return sessionService.coordinatedLogin(() => loginAction(input));
}

export function getLoginErrorMessage(error: unknown): string {
  const normalized = normalizeApiError(error);

  if (normalized.status === 401) {
    return "Invalid email or password.";
  }

  if (normalized.status === 429) {
    return "Too many attempts. Please try again later.";
  }

  if (normalized.status === 403) {
    return "Security verification failed. Please try again.";
  }

  if (normalized.status === 400) {
    return "Please check your email and password.";
  }

  if (normalized.code === "AUTH_TRANSITION_BLOCKED") {
    return "An authentication operation is already active.";
  }

  if (normalized.kind === "cancelled") {
    return "The sign-in operation was cancelled.";
  }

  return "Unable to sign in. Please try again.";
}
