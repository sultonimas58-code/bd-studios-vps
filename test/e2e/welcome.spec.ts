import { test, expect } from "@playwright/test";

const ONBOARDING_KEY = "bd_cut_studio_onboarding_complete";

test("first visit shows BD Cut Studio welcome and owner Instagram contact", async ({ page }) => {
  await page.addInitScript((key) => localStorage.removeItem(key), ONBOARDING_KEY);
  await page.goto("/");

  const welcome = page.getByRole("dialog", { name: /Selamat datang di BD Cut Studio/ });
  await expect(welcome).toBeVisible();
  await expect(welcome.getByText(/Web editing video asli Indonesia/)).toBeVisible();
  await expect(welcome.locator('img[alt="Logo BD Cut Studio"]')).toHaveAttribute("src", "/icons/bd-cut-512.png");

  const instagram = page.getByRole("link", { name: "Instagram BD Cut Studio: bangdjack.real" });
  await expect(instagram).toHaveAttribute("href", "https://www.instagram.com/bangdjack.real");

  await welcome.getByRole("button", { name: "Skip tour" }).click();
  await expect(welcome).toHaveCount(0);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), ONBOARDING_KEY)).toBe("1");
});
