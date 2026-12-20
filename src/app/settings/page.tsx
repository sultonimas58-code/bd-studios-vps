import type { Metadata } from "next";
import SettingsPageContent from "@/components/SettingsPageContent";

export const metadata: Metadata = { title: "Pengaturan — BD Studios Apps" };

export default function LegacySettingsPage() {
  return <SettingsPageContent />;
}
