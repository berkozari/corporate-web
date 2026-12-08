import type { FormEvent } from "react";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";

import { loginSchema, type LoginFormValues } from "../schemas/login.schema";
import { getLoginErrorMessage, signIn } from "../services/login.service";

interface LoginFormProps {
  onLogin?: (input: LoginFormValues) => Promise<void>;
}

const inputClassName =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function LoginForm({ onLogin = signIn }: LoginFormProps) {
  const submissionLock = useRef(false);
  const [busy, setBusy] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const pending = busy || isSubmitting;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submissionLock.current) return;

    void handleSubmit(async (values) => {
      if (submissionLock.current) return;

      submissionLock.current = true;
      setBusy(true);
      clearErrors("root.server");

      try {
        await onLogin(values);
      } catch (error) {
        setError("root.server", {
          message: getLoginErrorMessage(error),
        });
      } finally {
        resetField("password");
        submissionLock.current = false;
        setBusy(false);
      }
    })(event);
  };

  return (
    <form aria-label="Sign in" noValidate onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="login-email" className="text-sm font-medium">
          Email address
        </label>
        <input
          id="login-email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          readOnly={pending}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "login-email-error" : undefined}
          className={inputClassName}
          {...register("email")}
        />
        {errors.email && (
          <p id="login-email-error" className="text-sm text-destructive">
            {errors.email.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label htmlFor="login-password" className="text-sm font-medium">
          Password
        </label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          maxLength={256}
          readOnly={pending}
          aria-invalid={Boolean(errors.password)}
          aria-describedby={errors.password ? "login-password-error" : undefined}
          className={inputClassName}
          {...register("password")}
        />
        {errors.password && (
          <p id="login-password-error" className="text-sm text-destructive">
            {errors.password.message}
          </p>
        )}
      </div>

      {errors.root?.server?.message && (
        <p role="alert" className="rounded-md border p-3 text-sm text-destructive">
          {errors.root.server.message}
        </p>
      )}

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Signing in..." : "Sign in"}
      </Button>
    </form>
  );
}
