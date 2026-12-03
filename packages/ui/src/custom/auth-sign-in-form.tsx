"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, KeyRound, Mail } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import {
  useMagicLink,
  usePhoneSendOtp,
  useSignin,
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

// One input takes an email or a phone number. Phone users get an SMS code
// instead of a password, so the password is only required for emails.
const identifierSchema = z
  .string()
  .refine((value) => parseIdentifier(value) !== null, {
    message: "Enter your email or phone number",
  });

const loginSchema = z
  .object({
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

type SignInFormProps = {
  onSuccess: () => void;
  onSignUp: () => void;
  forgotPasswordHref: string;
  socialRedirectUrl: string;
  onMagicSentChange?: (sent: boolean) => void;
};

export function SignInForm({
  onSuccess,
  onSignUp,
  forgotPasswordHref,
  socialRedirectUrl,
  onMagicSentChange,
}: SignInFormProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"magic" | "password">("password");
  const [magicSent, setMagicSent] = useState(false);
  // E.164 number a code was just texted to; shows the code step.
  const [phoneStep, setPhoneStep] = useState<string | null>(null);
  const magicCooldown = useResendCooldown();

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });

  const magicForm = useForm<z.infer<typeof magicSchema>>({
    resolver: zodResolver(magicSchema),
    defaultValues: { identifier: "" },
  });

  const signin = useSignin();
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

  const handleLogin = (values: z.infer<typeof loginSchema>) => {
    const parsed = parseIdentifier(values.identifier);
    if (parsed?.kind === "phone") {
      sendPhoneCode(parsed.e164, (message) =>
        form.setError("root", { message })
      );
      return;
    }
    signin.mutate(
      { email: values.identifier.trim(), password: values.password },
      {
        onSuccess: () => onSuccess(),
        onError: (error) => {
          form.setError("root", { message: error.message });
        },
      }
    );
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
        onVerified={onSuccess}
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
            it to log in.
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

  return (
    <div className="flex flex-col gap-4">
      {mode === "magic" ? (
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
            {magicTypedIsPhone ? "Send code" : "Send magic link"}
          </Button>
        </form>
      ) : (
        <form
          key="password"
          onSubmit={form.handleSubmit(handleLogin)}
          className="flex flex-col gap-3"
        >
          <Controller
            control={form.control}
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
            isLoading={signin.isPending || phoneSend.isPending}
          >
            {typedIsPhone ? "Send code" : "Log in"}
          </Button>
        </form>
      )}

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
          onClick={() => setMode(mode === "magic" ? "password" : "magic")}
        >
          {mode === "magic" ? (
            <KeyRound className="size-4" />
          ) : (
            <Mail className="size-4" />
          )}
          {mode === "magic" ? "Password" : "Magic link"}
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

      <div className="mt-2 flex flex-col gap-2 text-sm">
        {mode === "password" && !typedIsPhone && (
          <a
            href={forgotPasswordHref}
            className="text-foreground w-fit font-medium transition-opacity hover:opacity-70"
          >
            Forgot password?
          </a>
        )}
        <p className="text-muted-foreground">
          Don&apos;t have an account?{" "}
          <button
            type="button"
            onClick={onSignUp}
            className="text-foreground font-medium"
          >
            Sign up
          </button>
        </p>
      </div>
    </div>
  );
}
