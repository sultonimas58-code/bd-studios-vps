import type { Metadata } from "next";
import BackgroundJobs from "@/components/BackgroundJobs";

export const metadata: Metadata = {
  title: "Background Worker — BD Studios Apps",
  description: "Kirim video ke background worker pribadi di VPS.",
};

export default function BackgroundPage() {
  return <BackgroundJobs />;
}
