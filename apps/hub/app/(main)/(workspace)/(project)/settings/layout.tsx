import { SettingsTabs } from "@/components/settings/settings-tabs";

// Every Settings page (General, Business info, Updates, Templates, Members,
// Speed, Plan) shares the tab strip above its own page header.
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <SettingsTabs />
      {children}
    </div>
  );
}
