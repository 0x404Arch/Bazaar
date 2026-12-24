"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { parseAuthError, type AuthFormErrors } from "@/features/auth/form-errors";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { useLogin, useMe } from "@/features/auth/hooks";

export function LoginForm() {
  const router = useRouter();
  const { data: user, isPending: sessionPending } = useMe();
  const login = useLogin();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<AuthFormErrors>({ fields: {} });

  // Covers "already signed in" and the redirect right after a successful login.
  useEffect(() => {
    if (user) {
      router.replace("/");
    }
  }, [user, router]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (login.isPending) {
      return;
    }

    const fields: AuthFormErrors["fields"] = {};
    if (!username.trim()) {
      fields.username = "Username is required.";
    }
    if (!password) {
      fields.password = "Password is required.";
    }
    if (Object.keys(fields).length > 0) {
      setErrors({ fields });
      return;
    }

    setErrors({ fields: {} });
    login.mutate(
      { username: username.trim(), password },
      { onError: (error) => setErrors(parseAuthError(error)) },
    );
  };

  if (sessionPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <div className="flex flex-col gap-2">
          <div className="h-4 w-20 animate-pulse rounded bg-muted" />
          <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
        </div>
        <div className="flex flex-col gap-2">
          <div className="h-4 w-20 animate-pulse rounded bg-muted" />
          <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
        </div>
        <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
        <span role="status" className="sr-only">
          Loading your session…
        </span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="login-username">Username</Label>
        <Input
          id="login-username"
          name="username"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          disabled={login.isPending}
          aria-invalid={errors.fields.username ? true : undefined}
          aria-describedby={
            errors.fields.username ? "login-username-error" : undefined
          }
        />
        {errors.fields.username ? (
          <p id="login-username-error" className="text-xs text-destructive">
            {errors.fields.username}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="login-password">Password</Label>
        <div className="relative">
          <Input
            id="login-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={login.isPending}
            aria-invalid={errors.fields.password ? true : undefined}
            aria-describedby={
              errors.fields.password ? "login-password-error" : undefined
            }
            className="pr-10"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute right-1 top-1/2 -translate-y-1/2"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-controls="login-password"
            aria-pressed={showPassword}
            onClick={() => setShowPassword((visible) => !visible)}
          >
            {showPassword ? (
              <EyeOff aria-hidden="true" />
            ) : (
              <Eye aria-hidden="true" />
            )}
          </Button>
        </div>
        {errors.fields.password ? (
          <p id="login-password-error" className="text-xs text-destructive">
            {errors.fields.password}
          </p>
        ) : null}
      </div>

      {errors.form ? (
        <p
          role="alert"
          className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {errors.form}
        </p>
      ) : null}

      <Button type="submit" disabled={login.isPending} className="h-10 w-full">
        {login.isPending ? "Signing in…" : "Sign in"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        New to Bazaar?{" "}
        <Link
          href="/register"
          className="font-medium text-primary hover:underline"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
