"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound, Mail } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { authClient } from "@workspace/auth/auth-client";
import {
  useMagicLink,
  usePhoneSendOtp,
  useSignInWithProvider,
} from "@workspace/auth/hooks/use-functions";
import { parseIdentifier } from "@workspace/auth/phone";

import { Button } from "../components/button";
import {
  Field,
  FieldContent,
  FieldError,
  FieldLabel,
} from "../components/field";
import { Input } from "../components/input";
import { AuthPhoneCodeStep } from "./auth-phone-code-step";
import {
  AuthSentScreen,
  EmailPreview,
  ResendButton,
  useResendCooldown,
} from "./auth-sent-screen";
import { GitHubIcon, GoogleIcon } from "./provider-icons";

// One input takes an email or a phone number. A phone sign-up verifies an
// SMS code instead of setting a password (the account is created on verify).
const identifierSchema = z
  .string()
  .refine((value) => parseIdentifier(value) !== null, {
    message: "Enter your email or phone number",
  });

const signupSchema = z
  .object({
    name: z.string().min(1),
    identifier: identifierSchema,
    password: z.string(),
  })
  .superRefine((values, ctx) => {
    if (
      parseIdentifier(values.identifier)?.kind === "email" &&
      values.password.length < 8
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["password"],
        message: "Password must be at least 8 characters",
      });
    }
  });

const magicSchema = z.object({
  identifier: identifierSchema,
});

const inputClassName = "bg-background h-12 rounded-full px-5 text-base";

type SignUpFormProps = {
  /** Email sign-up: the account exists, verify-email dialog comes next. */
  onSuccess: (email: string) => void;
  /** Phone sign-up: the code was verified, the user is signed in. */
  onPhoneSuccess: () => void;
  onSignIn: () => void;
  socialRedirectUrl: string;
  onMagicSentChange?: (sent: boolean) => void;
  defaultEmail?: string;
};

export function SignUpForm({
  onSuccess,
  onPhoneSuccess,
  onSignIn,
  socialRedirectUrl,
  onMagicSentChange,
  defaultEmail,
}: SignUpFormProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"magic" | "password">("password");
  const [magicSent, setMagicSent] = useState(false);
  // E.164 number a code was just texted to; shows the code step.
  const [phoneStep, setPhoneStep] = useState<string | null>(null);
  const magicCooldown = useResendCooldown();

  const form = useForm<z.infer<typeof signupSchema>>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: "", identifier: defaultEmail ?? "", password: "" },
  });

  const magicForm = useForm<z.infer<typeof magicSchema>>({
    resolver: zodResolver(magicSchema),
    defaultValues: { identifier: defaultEmail ?? "" },
  });

  const magicLink = useMagicLink();
  const phoneSend = usePhoneSendOtp();
  const onSignInWithGoogle = useSignInWithProvider("google");
  const onSignInWithGitHub = useSignInWithProvider("github");

  const typedIsPhone =
    parseIdentifier(form.watch("identifier"))?.kind === "phone";
  const magicTypedIsPhone =
    parseIdentifier(magicForm.watch("identifier"))?.kind === "phone";

  const sendPhoneCode = (e164: string, setError: (message: string) => void) => {
    phoneSend.mutate(e164, {
      onSuccess: () => {
        setPhoneStep(e164);
        onMagicSentChange?.(true);
      },
      onError: (error) => setError(error.message),
    });
  };

  // The plugin names a phone sign-up after its number; apply the typed name.
  const finishPhoneSignUp = async () => {
    const name = form.getValues("name").trim();
    if (name) await authClient.updateUser({ name });
    onPhoneSuccess();
  };

  const handleMagicLink = (values: z.infer<typeof magicSchema>) => {
    const parsed = parseIdentifier(values.identifier);
    if (parsed?.kind === "phone") {
      sendPhoneCode(parsed.e164, (message) =>
        magicForm.setError("root", { message })
      );
      return;
    }
    magicLink.mutate(
      { email: values.identifier.trim(), callbackURL: socialRedirectUrl },
      {
        onSuccess: () => {
          setMagicSent(true);
          onMagicSentChange?.(true);
        },
        onError: (error) => {
          magicForm.setError("root", { message: error.message });
        },
      }
    );
  };

  const signup = useMutation({
    mutationFn: async (values: {
      email: string;
      name: string;
      password: string;
    }) => {
      const response = await authClient.signUp.email({
        email: values.email,
        name: values.name,
        password: values.password,
        metadata: {},
      });

      if (response.error) {
        throw new Error(response.error.message || response.error.statusText);
      }

      const emailOtpResponse = await authClient.emailOtp.sendVerificationOtp({
        email: values.email,
        type: "email-verification",
      });

      if (emailOtpResponse.error) {
        throw new Error(
          emailOtpResponse.error.message || emailOtpResponse.error.statusText
        );
      }

      return response;
    },
  });

  const handleSubmit = (values: z.infer<typeof signupSchema>) => {
    const parsed = parseIdentifier(values.identifier);
    if (parsed?.kind === "phone") {
      sendPhoneCode(parsed.e164, (message) =>
        form.setError("root", { message })
      );
      return;
    }
    const email = values.identifier.trim();
    signup.mutate(
      { email, name: values.name, password: values.password },
      {
        onSuccess: () => onSuccess(email),
        onError: (error) => {
          form.setError("root", { message: error.message });
        },
      }
    );
  };

  const handleSocialLogin = (provider: "google" | "github") => {
    const mutation =
      provider === "google" ? onSignInWithGoogle : onSignInWithGitHub;
    mutation.mutate(
      { redirectUrl: socialRedirectUrl },
      {
        onError: (error) => {
          form.setError("root", { message: error.message });
        },
      }
    );
  };

  if (phoneStep) {
    return (
      <AuthPhoneCodeStep
        phoneNumber={phoneStep}
        onVerified={finishPhoneSignUp}
        onChangeNumber={() => {
          setPhoneStep(null);
          onMagicSentChange?.(false);
        }}
      />
    );
  }

  if (magicSent) {
    const email = magicForm.getValues("identifier").trim();
    const resendMagic = () =>
      magicLink.mutate(
        { email, callbackURL: socialRedirectUrl },
        { onSuccess: () => magicCooldown.restart() }
      );
    return (
      <AuthSentScreen
        title="Check your email"
        description={
          <>
            We sent a sign-in link to{" "}
            <span className="text-foreground font-medium">{email}</span>. Click
            it to finish creating your account.
          </>
        }
        notice="Our emails have been landing in spam lately. Please check your spam folder too."
        preview={
          <EmailPreview
            to={email}
            subject="Your Ali Samadii Client Hub sign-in link"
            snippet="Use the button below to sign in. The link works once."
          />
        }
        steps={[
          { title: "Open your inbox", text: "Check spam if it's not there." },
          { title: "Click the link", text: "It works once, for 5 minutes." },
          { title: "You're in", text: "No password to remember." },
        ]}
      >
        <div className="flex flex-col items-start gap-2 text-sm">
          {magicLink.isError && (
            <FieldError errors={[{ message: magicLink.error.message }]} />
          )}
          <div className="flex items-center gap-4">
            <ResendButton
              left={magicCooldown.left}
              pending={magicLink.isPending}
              label="Send again"
              onClick={resendMagic}
            />
            <span className="text-muted-foreground">·</span>
            <button
              type="button"
              onClick={() => {
                setMagicSent(false);
                onMagicSentChange?.(false);
                magicForm.reset();
              }}
              className="text-muted-foreground hover:text-foreground font-medium transition-colors"
            >
              Use a different email
            </button>
          </div>
        </div>
      </AuthSentScreen>
    );
  }

  if (mode === "magic") {
    return (
      <div className="flex flex-col gap-4">
        <form
          key="magic"
          onSubmit={magicForm.handleSubmit(handleMagicLink)}
          className="flex flex-col gap-3"
        >
          <Controller
            control={magicForm.control}
            name="identifier"
            render={({ field, fieldState }) => (
              <Field aria-invalid={fieldState.invalid}>
                <FieldLabel className="sr-only">
                  Email or phone number
                </FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    type="text"
                    inputMode="email"
                    autoComplete="username"
                    placeholder="Email or phone number"
                    aria-invalid={fieldState.invalid}
                    size="lg"
                    className={inputClassName}
                  />
                </FieldContent>
                <FieldError
                  errors={fieldState.error ? [fieldState.error] : undefined}
                />
              </Field>
            )}
          />

          <FieldError
            errors={
              magicForm.formState.errors.root
                ? [magicForm.formState.errors.root]
                : undefined
            }
          />

          <Button
            type="submit"
            size="lg"
            className="mt-1 h-12 w-full rounded-full"
            isLoading={magicLink.isPending || phoneSend.isPending}
          >
            {magicTypedIsPhone ? "Send code" : "Continue with magic link"}
          </Button>
        </form>

        <div className="flex items-center">
          <div className="flex-1 border-t" />
          <span className="text-muted-foreground px-3 text-xs">
            Or authorize with
          </span>
          <div className="flex-1 border-t" />
        </div>

        <div className="flex flex-col gap-3">
          <Button
            variant="outline"
            size="lg"
            className="h-12 w-full rounded-full"
            onClick={() => setMode("password")}
          >
            <KeyRound className="size-4" />
            Password
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="h-12 w-full rounded-full"
            onClick={() => handleSocialLogin("google")}
            isLoading={onSignInWithGoogle.isPending}
          >
            <GoogleIcon className="size-4" />
            Google
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="h-12 w-full rounded-full"
            onClick={() => handleSocialLogin("github")}
            isLoading={onSignInWithGitHub.isPending}
          >
            <GitHubIcon className="size-4" />
            GitHub
          </Button>
        </div>

        <p className="text-muted-foreground mt-2 text-sm">
          Already have an account?{" "}
          <button
            type="button"
            onClick={onSignIn}
            className="text-foreground font-medium"
          >
            Sign in
          </button>
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        key="password"
        onSubmit={form.handleSubmit(handleSubmit)}
        className="flex flex-col gap-3"
      >
        <Controller
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <Field aria-invalid={fieldState.invalid}>
              <FieldLabel className="sr-only">Name</FieldLabel>
              <FieldContent>
                <Input
                  {...field}
                  placeholder="Full name"
                  aria-invalid={fieldState.invalid}
                  size="lg"
                  className={inputClassName}
                />
              </FieldContent>
              <FieldError
                errors={fieldState.error ? [fieldState.error] : undefined}
              />
            </Field>
          )}
        />

        <Controller
          control={form.control}
          name="identifier"
          render={({ field, fieldState }) => (
            <Field aria-invalid={fieldState.invalid}>
              <FieldLabel className="sr-only">Email or phone number</FieldLabel>
              <FieldContent>
                <Input
                  {...field}
                  type="text"
                  inputMode="email"
                  autoComplete="username"
                  placeholder="Email or phone number"
                  aria-invalid={fieldState.invalid}
                  size="lg"
                  className={inputClassName}
                />
              </FieldContent>
              <FieldError
                errors={fieldState.error ? [fieldState.error] : undefined}
              />
            </Field>
          )}
        />

        {!typedIsPhone && (
          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <Field aria-invalid={fieldState.invalid}>
                <FieldLabel className="sr-only">Password</FieldLabel>
                <FieldContent className="relative">
                  <Input
                    {...field}
                    type={showPassword ? "text" : "password"}
                    placeholder="Password"
                    aria-invalid={fieldState.invalid}
                    size="lg"
                    className={`${inputClassName} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="text-muted-foreground hover:text-foreground absolute inset-y-0 right-4 flex items-center transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </FieldContent>
                <FieldError
                  errors={fieldState.error ? [fieldState.error] : undefined}
                />
              </Field>
            )}
          />
        )}

        <FieldError
          errors={
            form.formState.errors.root
              ? [form.formState.errors.root]
              : undefined
          }
        />

        <Button
          type="submit"
          size="lg"
          className="mt-1 h-12 w-full rounded-full"
          isLoading={signup.isPending || phoneSend.isPending}
        >
          {typedIsPhone ? "Send code" : "Create account"}
        </Button>
      </form>

      <div className="flex items-center">
        <div className="flex-1 border-t" />
        <span className="text-muted-foreground px-3 text-xs">
          Or authorize with
        </span>
        <div className="flex-1 border-t" />
      </div>

      <div className="flex flex-col gap-3">
        <Button
          variant="outline"
          size="lg"
          className="h-12 w-full rounded-full"
          onClick={() => setMode("magic")}
        >
          <Mail className="size-4" />
          Magic link
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-12 w-full rounded-full"
          onClick={() => handleSocialLogin("google")}
          isLoading={onSignInWithGoogle.isPending}
        >
          <GoogleIcon className="size-4" />
          Google
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-12 w-full rounded-full"
          onClick={() => handleSocialLogin("github")}
          isLoading={onSignInWithGitHub.isPending}
        >
          <GitHubIcon className="size-4" />
          GitHub
        </Button>
      </div>

      <p className="text-muted-foreground mt-2 text-sm">
        Already have an account?{" "}
        <button
          type="button"
          onClick={onSignIn}
          className="text-foreground font-medium"
        >
          Sign in
        </button>
      </p>
    </div>
  );
}
