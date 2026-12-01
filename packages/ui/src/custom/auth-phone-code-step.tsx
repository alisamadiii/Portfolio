"use client";

import { useState } from "react";

import {
  usePhoneSendOtp,
  usePhoneVerify,
} from "@workspace/auth/hooks/use-functions";
import { formatPhone } from "@workspace/auth/phone";

import { FieldError } from "../components/field";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "../components/input-otp";
import {
  AuthSentScreen,
  ResendButton,
  SmsPreview,
  useResendCooldown,
} from "./auth-sent-screen";

type AuthPhoneCodeStepProps = {
  /** E.164; the code was already sent to it. */
  phoneNumber: string;
  onVerified: () => void;
  onChangeNumber: () => void;
};

/** "Check your texts": SMS mock, 6-slot code input, resend, change number. */
export function AuthPhoneCodeStep({
  phoneNumber,
  onVerified,
  onChangeNumber,
}: AuthPhoneCodeStepProps) {
  const verify = usePhoneVerify();
  const resend = usePhoneSendOtp();
  const cooldown = useResendCooldown();
  const [key, setKey] = useState(0);

  const error = verify.error?.message ?? resend.error?.message;
  const display = formatPhone(phoneNumber);

  return (
    <AuthSentScreen
      title="Check your texts"
      description={
        <>
          We sent a 6-digit code to{" "}
          <span className="text-foreground font-medium">{display}</span>. Enter
          it below to continue.
        </>
      }
      preview={<SmsPreview to={display} from="Ali Samadii" />}
      steps={[
        { title: "Open Messages", text: "The text arrives in seconds." },
        { title: "Copy the code", text: "Six digits, nothing else." },
        { title: "Enter it here", text: "You're signed in right away." },
      ]}
    >
      <div className="flex flex-col items-center gap-4">
        <InputOTP
          key={key}
          maxLength={6}
          autoFocus
          disabled={verify.isPending || resend.isPending}
          onComplete={(code) =>
            verify.mutate(
              { phoneNumber, code },
              {
                onSuccess: () => onVerified(),
                onError: () => setKey((k) => k + 1),
              }
            )
          }
        >
          <InputOTPGroup>
            <InputOTPSlot index={0} aria-invalid={verify.isError} />
            <InputOTPSlot index={1} aria-invalid={verify.isError} />
            <InputOTPSlot index={2} aria-invalid={verify.isError} />
          </InputOTPGroup>
          <InputOTPSeparator />
          <InputOTPGroup>
            <InputOTPSlot index={3} aria-invalid={verify.isError} />
            <InputOTPSlot index={4} aria-invalid={verify.isError} />
            <InputOTPSlot index={5} aria-invalid={verify.isError} />
          </InputOTPGroup>
        </InputOTP>

        {error && <FieldError errors={[{ message: error }]} />}

        <div className="flex items-center gap-4 text-sm">
          <ResendButton
            left={cooldown.left}
            pending={resend.isPending}
            label="Send a new code"
            onClick={() =>
              resend.mutate(phoneNumber, {
                onSuccess: () => {
                  verify.reset();
                  setKey((k) => k + 1);
                  cooldown.restart();
                },
              })
            }
          />
          <span className="text-muted-foreground">·</span>
          <button
            type="button"
            onClick={onChangeNumber}
            className="text-muted-foreground hover:text-foreground font-medium transition-colors"
          >
            Use a different number
          </button>
        </div>
      </div>
    </AuthSentScreen>
  );
}
