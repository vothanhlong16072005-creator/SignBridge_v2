import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AppShell } from "@/components/layout/AppShell";
import { PreferencesProvider } from "@/components/providers/PreferencesProvider";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";
import { answerAslQuestion } from "@/lib/api/asl-assistant-engine";
import {
  RICH_CATALOG_LESSONS,
  RICH_CATALOG_SIGNS,
  SIGNS_WITH_REAL_VIDEO,
  YOUTUBE_EMBED_BY_GLOSS,
} from "@/lib/api/rich-browser-catalog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/learn",
}));

describe("Real media catalog (100% 66/66 videos), YouTube fallback, smart ASL assistant, and footer", () => {
  it("exposes 66 signs with 100% video coverage (51 .mp4 + 15 YouTube embeds) across 8 lessons", () => {
    expect(RICH_CATALOG_SIGNS.length).toBe(66);
    expect(RICH_CATALOG_LESSONS.length).toBe(8);
    expect(SIGNS_WITH_REAL_VIDEO.size).toBe(51);
    expect(Object.keys(YOUTUBE_EMBED_BY_GLOSS).length).toBe(15);

    for (const sign of RICH_CATALOG_SIGNS) {
      expect(sign.media.length).toBeGreaterThanOrEqual(1);
    }

    const hello = RICH_CATALOG_SIGNS.find((s) => s.gloss === "hello");
    expect(hello?.media[0]?.url).toBe("/videos/hello.mp4");

    const apple = RICH_CATALOG_SIGNS.find((s) => s.gloss === "apple");
    expect(apple?.media[0]?.url).toContain("https://www.youtube.com/embed/");
  });

  it("renders YouTube iframe for YouTube-backed signs and HTML5 video for local MP4 clips", () => {
    const { rerender } = render(
      <PreferencesProvider>
        <SignVideoPlayer
          title="apple"
          gloss="apple"
          videoUrl="https://www.youtube.com/embed/9BAh6tlKzMw?rel=0"
        />
      </PreferencesProvider>,
    );
    expect(screen.getByTitle("ASL demo: APPLE").tagName).toBe("IFRAME");

    rerender(
      <PreferencesProvider>
        <SignVideoPlayer
          title="hello"
          gloss="hello"
          videoUrl="/videos/hello.mp4"
        />
      </PreferencesProvider>,
    );
    expect(screen.getByLabelText(/Video mẫu ký hiệu HELLO/i).tagName).toBe("VIDEO");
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
