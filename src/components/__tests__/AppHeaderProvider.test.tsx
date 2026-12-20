import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { AppHeaderProvider } from "../AppHeader";
import { LanguageProvider } from "../LanguageProvider";
import { ThemeProvider } from "../ThemeProvider";

describe("AppHeaderProvider", () => {
  it("keeps route content isolated; each route renders its own header", () => {
    render(
      <LanguageProvider>
        <ThemeProvider>
          <AppHeaderProvider>
            <div data-testid="route-content">Editor BD Cut 3</div>
          </AppHeaderProvider>
        </ThemeProvider>
      </LanguageProvider>,
    );

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByTestId("route-content")).toHaveTextContent("Editor BD Cut 3");
  });
});
