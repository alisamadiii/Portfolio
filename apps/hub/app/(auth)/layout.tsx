import { HubTheme } from "@/components/theme/hub-theme";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <HubTheme>
      <div className="bg-muted/50 dark:bg-background flex min-h-dvh items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </HubTheme>
  );
}
