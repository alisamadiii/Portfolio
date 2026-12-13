import { HubTheme } from "@/components/theme/hub-theme";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <HubTheme>{children}</HubTheme>;
}
