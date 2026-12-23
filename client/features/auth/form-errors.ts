import { ApiError } from "@/shared/lib/api";

export type AuthField = "username" | "email" | "password";

export type AuthFormErrors = {
  fields: Partial<Record<AuthField, string>>;
  form?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function firstMessage(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0];
  }
  return undefined;
}

/** Maps a DRF error response (field lists or detail) onto auth form messages. */
export function parseAuthError(error: unknown): AuthFormErrors {
  if (!(error instanceof ApiError)) {
    return { fields: {}, form: "Something went wrong. Please try again." };
  }

  const fields: Partial<Record<AuthField, string>> = {};
  let form: string | undefined;

  if (isRecord(error.data)) {
    for (const field of ["username", "email", "password"] as const) {
      const message = firstMessage(error.data[field]);
      if (message) {
        fields[field] = message;
      }
    }
    form =
      firstMessage(error.data.non_field_errors) ??
      firstMessage(error.data.detail);
  }

  if (!form && Object.keys(fields).length === 0) {
    form = error.message;
  }

  return { fields, form };
}
