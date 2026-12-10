import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PILOT_LESSON_ID } from "@signbridge/api-sdk/mock";
import { ApiProvider, useApi } from "@/components/providers/ApiProvider";
import { getWebEnvConfig } from "@/lib/env";
import { DESIGN_TOKENS } from "@/styles/tokens";

function ApiProbe() {
  const { client, useMockApi } = useApi();
  return (
    <div>
      <span data-testid="mock-flag">{String(useMockApi)}</span>
      <button
        type="button"
        onClick={() => {
          void client.lesson(PILOT_LESSON_ID);
        }}
      >
        Load Lesson
      </button>
    </div>
  );
}

describe("Web foundation: design tokens & MSW SDK integration", () => {
  it("defines the required SignBridge v2 design tokens", () => {
    expect(DESIGN_TOKENS.colors.canvas).toBe("#F4F9FD");
    expect(DESIGN_TOKENS.colors.surface).toBe("#FFFFFF");
    expect(DESIGN_TOKENS.colors.ink).toBe("#0F172A");
    expect(DESIGN_TOKENS.colors.primary).toBe("#0369A1");
    expect(DESIGN_TOKENS.colors.focus).toBe("#0284C7");
    expect(DESIGN_TOKENS.colors.cameraSurround).toBe("#0B1520");
    expect(DESIGN_TOKENS.focusRing).toEqual({
      widthPx: 3,
      offsetPx: 2,
      color: "#0284C7",
    });
    expect(DESIGN_TOKENS.radiiPx).toEqual({
      input: 10,
      panel: 16,
      video: 16,
    });
    expect(DESIGN_TOKENS.typography.fontFamily).toContain("Be Vietnam Pro");
  });

  it("connects @signbridge/api-sdk with MSW mock handlers", async () => {
    const env = getWebEnvConfig();
    expect(env.useMockApi).toBe(true);

    let capturedTitle = "";
    function LessonFetcher() {
      const { client } = useApi();
      return (
        <button
          type="button"
          onClick={async () => {
            const lesson = await client.lesson(PILOT_LESSON_ID);
            capturedTitle = lesson.title;
          }}
        >
          Fetch
        </button>
      );
    }

    render(
      <ApiProvider>
        <ApiProbe />
        <LessonFetcher />
      </ApiProvider>,
    );

    expect(screen.getByTestId("mock-flag").textContent).toBe("true");
    screen.getByText("Fetch").click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(capturedTitle).toBe("ASL Pilot");
  });
});

