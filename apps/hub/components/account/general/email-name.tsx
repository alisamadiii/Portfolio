import React, { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert";
import { Button } from "@workspace/ui/components/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { FieldError } from "@workspace/ui/components/field";

import {
  useRequestEmailChange,
  useResendEmailVerification,
} from "@workspace/auth/hooks/use-functions";
import { useCurrentUser, useUpdateUser } from "@workspace/auth/hooks/use-user";

import { useNugsVerifyEmail } from "@/hooks/use-nugs";

import { TextField } from "@/components/ui/form-fields";
import { VerifyEmailDialog } from "@/components/auth/verify-email-dialog";
import { VerifyNewEmailDialog } from "@/components/auth/verify-new-email-dialog";

const schema = z.object({
  name: z.string().min(1, {
    message: "Name is required",
  }),
});

// Email is NOT part of the Save form: it only changes after the code sent to
// the new address is entered (emailOTP changeEmail).
export const EmailName = () => {
  const { data: user } = useCurrentUser();
  const updateUser = useUpdateUser();
  const verifyEmail = useResendEmailVerification(user?.user.email);
  const { setIsOpen, setEmail } = useNugsVerifyEmail();

  const form = useForm<z.infer<typeof schema>>({
    // Same cast as entry-form.tsx — the hoisted zod v4 types leak into the
    // resolver signature while the app itself is on zod v3.
    resolver: zodResolver(
      schema as unknown as Parameters<typeof zodResolver>[0]
    ),
    defaultValues: {
      name: user?.user.name || "",
    },
  });

  const handleSubmit = (values: z.infer<typeof schema>) => {
    updateUser.mutate(
      {
        name: values.name,
      },
      {
        onSuccess: () => {
          form.reset({
            name: values.name,
          });
          toast.success("Name updated successfully");
        },
        onError: (error) => {
          form.setError("root", {
            message: error.message,
          });
        },
      }
    );
  };

  // Email: verified through a code emailed to the new address.
  const currentEmail = user?.user.email ?? "";
  const hasRealEmail = Boolean(currentEmail);
  const [emailInput, setEmailInput] = useState("");
  const [emailEditing, setEmailEditing] = useState(false);
  const [emailPending, setEmailPending] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const requestEmailChange = useRequestEmailChange();
  const showEmailInput = !hasRealEmail || emailEditing;

  const startEmailVerification = () => {
    const parsed = z.string().email().safeParse(emailInput.trim().toLowerCase());
    if (!parsed.success) {
      setEmailError("Enter a valid email address");
      return;
    }
    const newEmail = parsed.data;
    setEmailError(null);
    requestEmailChange.mutate(newEmail, {
      onSuccess: () => setEmailPending(newEmail),
      onError: (error) => setEmailError(error.message),
    });
  };

  const rowButton = "mb-6 rounded-full px-5";

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="card-head">
        <CardTitle className="font-bold">Name & Email</CardTitle>
      </CardHeader>
      <CardContent className="card-body">
        <form
          onSubmit={form.handleSubmit(handleSubmit)}
          className="flex flex-col gap-4.5"
        >
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <TextField
                label="Name"
                error={fieldState.invalid}
                helperText={fieldState.error?.message}
                {...field}
              />
            )}
          />

          <FieldError errors={[form.formState.errors.root]} />
        </form>

        <div className="mt-4.5 flex items-end gap-2">
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@business.com"
            value={showEmailInput ? emailInput : currentEmail}
            onChange={(e) => {
              setEmailInput(e.target.value);
              setEmailError(null);
            }}
            error={Boolean(emailError)}
            helperText={
              emailError ??
              (showEmailInput
                ? "We email a code to confirm the new address."
                : user?.user.emailVerified
                  ? "Verified."
                  : undefined)
            }
            slotProps={{ input: { readOnly: !showEmailInput } }}
            fullWidth
          />
          {showEmailInput ? (
            <>
              <Button
                className={rowButton}
                disabled={requestEmailChange.isPending || !emailInput.trim()}
                onClick={startEmailVerification}
              >
                {hasRealEmail ? "Send code" : "Add"}
              </Button>
              {hasRealEmail && (
                <Button
                  variant="outline"
                  className={rowButton}
                  onClick={() => {
                    setEmailEditing(false);
                    setEmailInput("");
                    setEmailError(null);
                  }}
                >
                  Cancel
                </Button>
              )}
            </>
          ) : (
            <Button
              variant="outline"
              className={rowButton}
              onClick={() => {
                setEmailEditing(true);
                setEmailInput("");
              }}
            >
              Change
            </Button>
          )}
        </div>
        <VerifyNewEmailDialog
          newEmail={emailPending}
          onClose={() => setEmailPending(null)}
          onSuccess={() => {
            setEmailPending(null);
            setEmailEditing(false);
            setEmailInput("");
          }}
        />

        {hasRealEmail && !user?.user.emailVerified && (
          <>
            <VerifyEmailDialog email={currentEmail} />
            <Alert variant="destructive" className="mt-6">
              <AlertTitle>Email not verified</AlertTitle>
              <AlertDescription>
                Your email is not verified. Please verify your email.
              </AlertDescription>
              <Button
                variant={"destructive"}
                className="mt-2 w-48"
                disabled={verifyEmail.isPending}
                onClick={() =>
                  verifyEmail.mutate(undefined, {
                    onSuccess: () => {
                      setIsOpen(true);
                      setEmail(currentEmail);
                    },
                    onError: (error) => {
                      toast.error(
                        error.message || "Failed to send email verification"
                      );
                    },
                  })
                }
              >
                Resend verification email
              </Button>
            </Alert>
          </>
        )}
      </CardContent>
      <CardFooter className="card-band">
        <Button
          className="rounded-full px-6"
          onClick={form.handleSubmit(handleSubmit)}
          disabled={updateUser.isPending || !form.formState.isDirty}
        >
          Save
        </Button>
      </CardFooter>
    </Card>
  );
};
