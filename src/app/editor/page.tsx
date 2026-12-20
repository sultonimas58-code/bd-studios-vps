import type { Metadata } from "next";
import VideoEditor from "@/components/VideoEditor";

export const metadata: Metadata = {
  title: "Editor Video — BD Studios Apps",
  description: "Ruang kerja editor video lokal BD Studios Apps.",
};

export default function EditorPage() {
  return <VideoEditor />;
}
