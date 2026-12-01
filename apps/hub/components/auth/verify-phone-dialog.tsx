"use client";

import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import { Button } from "@workspace/ui/components/button";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@workspace/ui/components/input-otp";

import {
  usePhoneSendOtp,
  usePhoneVerify,
} from "@workspace/auth/hooks/use-functions";
import { formatPhone } from "@workspace/auth/phone";

interface VerifyPhoneDialogProps {
  /** E.164 number a code was already texted to; null closes the dialog. */
  phoneNumber: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

/** Account page: confirms a new sign-in phone number with the texted code. */
export const VerifyPhoneDialog = ({
  phoneNumber,
  onClose,
  onSuccess,
}: VerifyPhoneDialogProps) => {
  const verify = usePhoneVerify();
  const resend = usePhoneSendOtp();
  const busy = verify.isPending || resend.isPending;

  return (
    <AlertDialog
      open={phoneNumber !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Verify phone number</AlertDialogTitle>
          <AlertDialogDescription>
            Enter the 6-digit code we texted to{" "}
            <span className="text-primary">
              {phoneNumber ? formatPhone(phoneNumber) : ""}
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="my-4 flex justify-center">
          <InputOTP
            maxLength={6}
            disabled={busy}
            onComplete={(code) =>
              phoneNumber &&
              verify.mutate(
                { phoneNumber, code, updatePhoneNumber: true },
                {
                  onSuccess: () => {
                    toast.success("Phone number verified");
                    onSuccess();
                  },
                  onError: (error) => toast.error(error.message),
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
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel
            render={
              <Button variant="outline" disabled={busy}>
                Cancel
              </Button>
            }
          />
          <Button
            disabled={busy}
            onClick={() =>
              phoneNumber &&
              resend.mutate(phoneNumber, {
                onSuccess: () => toast.success("New code sent"),
                onError: (error) => toast.error(error.message),
              })
            }
          >
            Resend Code
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
