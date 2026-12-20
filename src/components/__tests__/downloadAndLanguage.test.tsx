import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import DownloadOnlyResult from "../DownloadOnlyResult";
import ExportOverlay from "../ExportOverlay";
import { LanguageProvider } from "../LanguageProvider";
import { LanguageToggle } from "../LanguageToggle";
import type { ExportResult } from "@/lib/types";

const result: ExportResult = {
  blob: new Blob(["video"], { type: "video/mp4" }),
  blobUrl: "blob:https://bd-cut.test/video",
  size: 5,
  width: 1280,
  height: 720,
  format: "mp4",
  dispose: () => undefined,
};

function renderWithLanguage(child: React.ReactNode) {
  return render(<LanguageProvider>{child}</LanguageProvider>);
}

describe("language and post-render download", () => {
  beforeEach(() => localStorage.clear());

  it("persists English and localizes the download-only result", () => {
    renderWithLanguage(
      <>
        <LanguageToggle />
        <DownloadOnlyResult result={result} soundOnCompletion={false} />
      </>
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Language / Bahasa" }), {
      target: { value: "en" },
    });

    expect(localStorage.getItem("bd-cut-language")).toBe("en");
    expect(screen.getByRole("heading", { name: "Your video is ready" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download video" })).toHaveAttribute("download", "bd-cut-1280x720.mp4");
    expect(screen.getByRole("button", { name: "Back to the editor" })).toBeInTheDocument();
  });

  it("shows the exact Indonesian screen-on and download reminder while rendering", () => {
    renderWithLanguage(<ExportOverlay status="exporting" progress={8} exportStartedAt={Date.now()} />);

    expect(screen.getByText(
      "Segera DOWNLOAD hasil video karena tidak tersimpan di SERVER, pastikan layar tetap menyala selama proses rendering berlangsung"
    )).toBeInTheDocument();
  });
});
