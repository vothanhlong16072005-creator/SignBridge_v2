import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AppShell } from "@/components/layout/AppShell";
import { PreferencesProvider } from "@/components/providers/PreferencesProvider";
import { answerAslQuestion } from "@/lib/api/asl-assistant-engine";
import {
  RICH_CATALOG_LESSONS,
  RICH_CATALOG_SIGNS,
  SIGNS_WITH_REAL_VIDEO,
} from "@/lib/api/rich-browser-catalog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/learn",
}));

describe("Real media catalog, smart ASL assistant, and global footer", () => {
  it("exposes 66 bilingual signs, 8 lessons, and 51 real .mp4 demos", () => {
    expect(RICH_CATALOG_SIGNS.length).toBe(66);
    expect(RICH_CATALOG_LESSONS.length).toBe(8);
    expect(SIGNS_WITH_REAL_VIDEO.size).toBe(51);

    const hello = RICH_CATALOG_SIGNS.find((s) => s.gloss === "hello");
    expect(hello?.media[0]?.url).toBe("/videos/hello.mp4");
  });

  it("answers ASL vocabulary and grammar questions accurately in both VI and EN", () => {
    const helloRes = answerAslQuestion("hello", "en");
    expect(helloRes.provider).toBe("llm");
    expect(helloRes.referenced_signs[0]?.gloss).toBe("hello");
    expect(helloRes.reply).toMatch(/HELLO/i);

    const negationRes = answerAslQuestion("Cách thể hiện phủ định trong ASL?", "vi");
    expect(negationRes.provider).toBe("llm");
    expect(negationRes.reply).toMatch(/lắc đầu/i);
    expect(negationRes.referenced_signs.some((s) => s.gloss === "no")).toBe(true);
  });

  it("renders a full footer and quick search form inside AppShell", () => {
    render(
      <PreferencesProvider>
        <AppShell>
          <div>Main body</div>
        </AppShell>
      </PreferencesProvider>,
    );

    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(screen.getByText(/Ocean Sky Edition/i)).toBeInTheDocument();
  });
});

