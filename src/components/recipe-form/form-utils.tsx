import type { ReactFormExtendedApi } from "@tanstack/react-form";
import * as z from "zod";

const minutesSchema = z
  .number()
  .int("Usa un número entero")
  .min(0, "No puede ser negativo");

export const recipeFormSchema = z.object({
  title: z.string().min(5, "El título debe tener al menos 5 caracteres"),
  description: z
    .string()
    .min(10, "La descripción debe tener al menos 10 caracteres"),
  cuisine: z.string().min(1, "El tipo de cocina es obligatorio"),
  difficulty: z.enum(["Easy", "Medium", "Hard"]),
  cookTime: minutesSchema,
  prepTime: minutesSchema,
  servings: z
    .number()
    .int("Usa un número entero")
    .min(1, "Tiene que haber al menos una ración"),
  ingredients: z
    .array(z.string())
    .min(1, "Se requiere al menos un ingrediente"),
  instructions: z
    .array(z.string())
    .min(1, "Se requiere al menos una instrucción"),
  image: z.string().min(1, "La imagen es obligatoria"),
  tags: z.array(z.string()),
  videoSource: z
    .object({
      platform: z.enum(["YouTube", "Instagram", "TikTok"], {
        error: "Elige la plataforma del vídeo",
      }),
      // Left blank means "no video"; the form drops it before saving
      url: z.union([
        z.literal(""),
        z.url("Pega el enlace completo, con https://"),
      ]),
    })
    .optional(),
});

export type RecipeFormValues = z.infer<typeof recipeFormSchema>;

// The form instance is shared between RecipeForm and its extracted field
// sections. Typing every validator generic here would require repeating
// `ReactFormExtendedApi`'s 11-parameter validator signature at each call
// site, so we widen those to `any` (per TanStack Form's own guidance for
// this case) while keeping `RecipeFormValues` so field names stay checked.
export type RecipeFormApi = ReactFormExtendedApi<
  RecipeFormValues,
  any,
  any,
  any,
  any,
  any,
  any,
  any,
  any,
  any,
  any,
  any
>;

const getFormErrorMessage = (error: unknown): string | null => {
  if (typeof error === "string") {
    return error;
  }

  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return null;
};

const formatFieldErrors = (errors: unknown[] | undefined): string | null => {
  if (!errors?.length) {
    return null;
  }

  const messages = errors.map(getFormErrorMessage).filter(Boolean);

  if (!messages.length) {
    return null;
  }

  return [...new Set(messages)].join(", ");
};

type FieldWithErrors = {
  name: string;
  state: {
    meta: { errors: unknown[]; isBlurred: boolean; isDirty: boolean };
  };
};

// Errors show once someone has filled a field in and left it, or tried to save.
// Before that an empty form would greet people with a wall of red.
export function fieldFeedback(field: FieldWithErrors, submitted: boolean) {
  const { errors, isBlurred, isDirty } = field.state.meta;
  const message =
    submitted || (isBlurred && isDirty) ? formatFieldErrors(errors) : null;
  const errorId = `${field.name}-error`;

  return {
    // Spread on the control, so assistive tech reads the message with it
    controlProps: {
      "aria-invalid": Boolean(message),
      "aria-describedby": message ? errorId : undefined,
    },
    error: message ? (
      <p id={errorId} className="text-destructive text-sm">
        {message}
      </p>
    ) : null,
  };
}

export function RequiredMark() {
  return (
    <span aria-hidden="true" className="text-destructive">
      *
    </span>
  );
}
