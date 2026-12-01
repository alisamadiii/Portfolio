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
  useChangeEmailWithOtp,
  useRequestEmailChange,
} from "@workspace/auth/hooks/use-functions";

interface VerifyNewEmailDialogProps {
  /** Address a code was already emailed to; null closes the dialog. */
  newEmail: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

/** Account page: the new email only replaces the old one once its code is entered. */
export const VerifyNewEmailDialog = ({
  newEmail,
  onClose,
  onSuccess,
}: VerifyNewEmailDialogProps) => {
  const change = useChangeEmailWithOtp();
  const resend = useRequestEmailChange();
  const busy = change.isPending || resend.isPending;

  return (
    <AlertDialog
      open={newEmail !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Verify new email</AlertDialogTitle>
          <AlertDialogDescription>
            Enter the 6-digit code we emailed to{" "}
            <span className="text-primary">{newEmail ?? ""}</span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="my-4 flex justify-center">
          <InputOTP
            maxLength={6}
            disabled={busy}
            onComplete={(otp) =>
              newEmail &&
              change.mutate(
                { newEmail, otp },
                {
                  onSuccess: () => {
                    toast.success("Email updated");
                    onSuccess();
                  },
                  onError: (error) => toast.error(error.message),
                }
              )
            }
          >
            <InputOTPGroup>
              <InputOTPSlot index={0} aria-invalid={change.isError} />
              <InputOTPSlot index={1} aria-invalid={change.isError} />
              <InputOTPSlot index={2} aria-invalid={change.isError} />
            </InputOTPGroup>
            <InputOTPSeparator />
            <InputOTPGroup>
              <InputOTPSlot index={3} aria-invalid={change.isError} />
              <InputOTPSlot index={4} aria-invalid={change.isError} />
              <InputOTPSlot index={5} aria-invalid={change.isError} />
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
              newEmail &&
              resend.mutate(newEmail, {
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
