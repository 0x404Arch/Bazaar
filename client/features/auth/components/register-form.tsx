"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { parseAuthError, type AuthFormErrors } from "@/features/auth/form-errors";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { useMe, useRegister } from "@/features/auth/hooks";

export function RegisterForm() {
  const router = useRouter();
  const { data: user, isPending: sessionPending } = useMe();
  const register = useRegister();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<AuthFormErrors>({ fields: {} });

  // Covers "already signed in" and the redirect right after a successful signup.
  useEffect(() => {
    if (user) {
      router.replace("/");
    }
  }, [user, router]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (register.isPending) {
      return;
    }

    const fields: AuthFormErrors["fields"] = {};
    if (!username.trim()) {
      fields.username = "Username is required.";
    }
    if (!email.trim()) {
      fields.email = "Email is required.";
    } else if (!email.includes("@")) {
      fields.email = "Enter a valid email address.";
    }
    if (!password) {
      fields.password = "Password is required.";
    } else if (password.length < 8) {
      fields.password = "Password must be at least 8 characters.";
    }
    if (Object.keys(fields).length > 0) {
      setErrors({ fields });
      return;
    }

    setErrors({ fields: {} });
    register.mutate(
      { username: username.trim(), email: email.trim(), password },
      { onError: (error) => setErrors(parseAuthError(error)) },
    );
  };

  if (sessionPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="flex flex-col gap-2">
            <div className="h-4 w-20 animate-pulse rounded bg-muted" />
            <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
          </div>
        ))}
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
        <Label htmlFor="register-username">Username</Label>
        <Input
          id="register-username"
          name="username"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          disabled={register.isPending}
          aria-invalid={errors.fields.username ? true : undefined}
          aria-describedby={
            errors.fields.username ? "register-username-error" : undefined
          }
        />
        {errors.fields.username ? (
          <p id="register-username-error" className="text-xs text-destructive">
            {errors.fields.username}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="register-email">Email</Label>
        <Input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={register.isPending}
          aria-invalid={errors.fields.email ? true : undefined}
          aria-describedby={
            errors.fields.email ? "register-email-error" : undefined
          }
        />
        {errors.fields.email ? (
          <p id="register-email-error" className="text-xs text-destructive">
            {errors.fields.email}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="register-password">Password</Label>
        <div className="relative">
          <Input
            id="register-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={register.isPending}
            aria-invalid={errors.fields.password ? true : undefined}
            aria-describedby={
              errors.fields.password ? "register-password-error" : undefined
            }
            className="pr-10"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute right-1 top-1/2 -translate-y-1/2"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-controls="register-password"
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
          <p id="register-password-error" className="text-xs text-destructive">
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

      <Button
        type="submit"
        disabled={register.isPending}
        className="h-10 w-full"
      >
        {register.isPending ? "Creating account…" : "Create account"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-medium text-primary hover:underline"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
