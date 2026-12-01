import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";

import { queryClient, useTRPC } from "@workspace/trpc/client";
import { RouterOutputs } from "@workspace/trpc/routers/_app";
import { authClient } from "@workspace/auth/auth-client";
import { useCurrentUser } from "@workspace/auth/hooks/use-user";

/**
 * Custom hook for user sign-in functionality
 * Handles email/password authentication and session management
 * @returns UseMutationResult for sign-in operation
 */
const useSignin = () => {
  const router = useRouter();
  const trpc = useTRPC();

  return useMutation({
    mutationFn: async (values: { email: string; password: string }) => {
      const response = await authClient.signIn.email({
        email: values.email,
        password: values.password,
      });

      if (response.error) {
        throw new Error(response.error.message || response.error.statusText);
      }

      const { data, error } = await authClient.getSession();

      if (error) {
        throw new Error(error.message || error.statusText);
      }

      return data;
    },
    onSuccess: (response) => {
      router.refresh();
      if (response) {
        queryClient.setQueryData(trpc.users.getCurrent.queryKey(), () => {
          const data: RouterOutputs["users"]["getCurrent"] = {
            session: {
              id: response.session.id,
              createdAt: response.session.createdAt.toISOString(),
              updatedAt: response.session.updatedAt.toISOString(),
              userId: response.session.userId,
              expiresAt: response.session.expiresAt.toISOString(),
              token: response.session.token,
              ipAddress: response.session.ipAddress,
              userAgent: response.session.userAgent,
            },
            user: {
              id: response.user.id,
              createdAt: response.user.createdAt.toISOString(),
              updatedAt: response.user.updatedAt.toISOString(),
              email: response.user.email,
              emailVerified: response.user.emailVerified,
              name: response.user.name,
              image: response.user.image,
              metadata: response.user.metadata,
            },
          };

          return data;
        });
      }
    },
    onError: () => {},
  });
};

/**
 * Phone sign-in / sign-up (Better Auth phoneNumber plugin): texts a 6-digit
 * code to the number. Server rate limit: 3 sends per minute.
 */
const usePhoneSendOtp = () => {
  return useMutation({
    mutationFn: async (phoneNumber: string) => {
      const { data, error } = await authClient.phoneNumber.sendOtp({
        phoneNumber,
      });
      if (error) {
        throw new Error(error.message || error.statusText);
      }
      return data;
    },
  });
};

/**
 * Verifies the texted code. Without a session this signs the user in (or
 * creates the account on a new number). With `updatePhoneNumber` it sets the
 * number on the signed-in user instead (account page).
 */
const usePhoneVerify = () => {
  const router = useRouter();
  const trpc = useTRPC();

  return useMutation({
    mutationFn: async (values: {
      phoneNumber: string;
      code: string;
      updatePhoneNumber?: boolean;
    }) => {
      const { error } = await authClient.phoneNumber.verify({
        phoneNumber: values.phoneNumber,
        code: values.code,
        updatePhoneNumber: values.updatePhoneNumber,
      });
      if (error) {
        throw new Error(error.message || error.statusText);
      }
      const session = await authClient.getSession();
      if (session.error) {
        throw new Error(session.error.message || session.error.statusText);
      }
      return session.data;
    },
    onSuccess: () => {
      router.refresh();
      // A fresh session (or a changed number) invalidates whatever the app
      // cached, including the UNAUTHORIZED entry from before sign-in.
      queryClient.invalidateQueries({
        queryKey: trpc.users.getCurrent.queryKey(),
      });
    },
  });
};

/** Account page: texts nothing, emails a code to the NEW address (emailOTP changeEmail). */
const useRequestEmailChange = () => {
  return useMutation({
    mutationFn: async (newEmail: string) => {
      const { data, error } = await authClient.emailOtp.requestEmailChange({
        newEmail,
      });
      if (error) {
        throw new Error(error.message || error.statusText);
      }
      return data;
    },
  });
};

/** Verifies the code sent to the new address; the email changes and is marked verified. */
const useChangeEmailWithOtp = () => {
  const router = useRouter();
  const trpc = useTRPC();
  return useMutation({
    mutationFn: async (values: { newEmail: string; otp: string }) => {
      const { data, error } = await authClient.emailOtp.changeEmail(values);
      if (error) {
        throw new Error(error.message || error.statusText);
      }
      return data;
    },
    onSuccess: () => {
      router.refresh();
      queryClient.invalidateQueries({
        queryKey: trpc.users.getCurrent.queryKey(),
      });
    },
  });
};

/** Clears the sign-in phone number (frees it for another account). */
const usePhoneRemove = () => {
  const trpc = useTRPC();
  return useMutation({
    mutationFn: async () => {
      const { error } = await authClient.updateUser({ phoneNumber: null });
      if (error) {
        throw new Error(error.message || error.statusText);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: trpc.users.getCurrent.queryKey(),
      });
    },
  });
};

/**
 * Custom hook for social provider sign-in (GitHub or Google)
 * @param provider - The social provider to use for authentication
 * @returns UseMutationResult for social sign-in operation
 */
export function useSignInWithProvider(provider: "github" | "google") {
  return useMutation({
    mutationFn: async ({ redirectUrl }: { redirectUrl: string }) => {
      const { data, error } = await authClient.signIn.social({
        provider,
        callbackURL: redirectUrl,
      });

      if (error) {
        throw new Error(error.message);
      }

      return data;
    },
  });
}

/**
 * Custom hook for sending password reset email
 * @returns UseMutationResult for password reset email operation
 */
const useSendResetEmail = () => {
  return useMutation({
    mutationFn: async ({
      email,
      redirectTo,
    }: {
      email: string;
      redirectTo: string;
    }) => {
      const { data, error } = await authClient.requestPasswordReset({
        email,
        redirectTo,
      });

      if (error) {
        throw new Error(error.message || error.statusText);
      }

      return data;
    },
  });
};

/**
 * Custom hook for resetting user password
 * @returns UseMutationResult for password reset operation
 */
const useResetPassword = () => {
  const router = useRouter();

  return useMutation({
    mutationFn: async ({
      newPassword,
      token,
    }: {
      newPassword: string;
      token: string;
    }) => {
      const { data, error } = await authClient.resetPassword({
        newPassword, // required
        token, // required
      });

      if (error) {
        throw new Error(error.message || error.statusText);
      }

      return data;
    },
    onSuccess: () => {
      router.push("/login");
    },
  });
};

/**
 * Custom hook for email verification using OTP
 * @returns UseMutationResult for email verification operation
 */
const useVerifyEmail = (options?: {
  email?: string;
  onSuccess?: () => void;
}) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: user } = useCurrentUser();

  const trpc = useTRPC();

  return useMutation({
    mutationFn: async (otp: string) => {
      // During signup there is no session yet, so the caller passes the address
      // it collected. Signed-in callers fall back to the session.
      const { data, error } = await authClient.emailOtp.verifyEmail({
        email: options?.email || user?.user?.email || "",
        otp: otp,
      });

      if (error) {
        throw new Error(error.message || error.statusText);
      }

      return data;
    },
    onSuccess: async () => {
      queryClient.setQueryData(trpc.users.getCurrent.queryKey(), (old) => {
        if (!old) return old;
        return {
          ...old,
          user: { ...old.user, emailVerified: true },
        };
      });

      // On the signup path the cached entry is an UNAUTHORIZED error from
      // before the account existed, so the optimistic update above no-ops.
      // Refetch so the app picks up the now-valid session.
      queryClient.invalidateQueries({
        queryKey: trpc.users.getCurrent.queryKey(),
      });

      if (options?.onSuccess) {
        options.onSuccess();
      } else {
        // Relative paths only — an absolute value here would be an open
        // redirect. Cross-app returns are handled by the signup page instead.
        const raw = searchParams.get("redirectUrl");
        const redirectUrl =
          raw?.startsWith("/") && !raw.startsWith("//") ? raw : "/";
        setTimeout(() => {
          router.push(redirectUrl);
        }, 2000);
      }
    },
    onError: () => {},
  });
};

/**
 * Custom hook for resending email verification OTP
 * @returns UseMutationResult for resending email verification operation
 */
const useResendEmailVerification = (email?: string) => {
  const { data: currentUser } = useCurrentUser();
  return useMutation({
    mutationFn: async () => {
      // Same as useVerifyEmail: no session during signup, so prefer the
      // address the caller already has.
      const { data, error } = await authClient.emailOtp.sendVerificationOtp({
        email: email || currentUser?.user?.email || "",
        type: "email-verification",
      });

      if (error) {
        throw new Error(error.message || error.statusText);
      }

      return data;
    },
  });
};

/**
 * Custom hook for user logout functionality
 * Clears user session and invalidates related queries
 * @returns UseMutationResult for logout operation
 */
const useMagicLink = () => {
  return useMutation({
    mutationFn: async ({
      email,
      callbackURL,
    }: {
      email: string;
      callbackURL: string;
    }) => {
      const { data, error } = await authClient.signIn.magicLink({
        email,
        callbackURL,
      });

      if (error) {
        throw new Error(error.message || error.statusText);
      }

      return data;
    },
  });
};

export {
  useSignin,
  useMagicLink,
  useSendResetEmail,
  useResetPassword,
  useVerifyEmail,
  useResendEmailVerification,
  usePhoneSendOtp,
  usePhoneVerify,
  usePhoneRemove,
  useRequestEmailChange,
  useChangeEmailWithOtp,
};
