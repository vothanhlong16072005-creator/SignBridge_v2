import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { createMockHandlers, MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import { labelMapSchema, modelManifestSchema } from "@signbridge/ml-contract";
import { preprocessLandmarks } from "@signbridge/landmark-core";
import { mergeProgress, permissionForRole } from "@signbridge/shared-domain";
import { readAndroidToolchain } from "../app.config";
import { createMobileApiClient } from "@/lib/api/client";
import { COLORS, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";

const server = setupServer(...createMockHandlers(MOCK_BASE_URL));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("Task B2.3: Expo mobile foundation, monorepo links, theme tokens, and auth refresh", () => {
  it("reads android-toolchain.properties baseline (SDK 36, buildTools 36.0.0, Java 17)", () => {
    const toolchain = readAndroidToolchain();
    expect(toolchain).toEqual({
      compileSdk: 36,
      targetSdk: 36,
      buildToolsVersion: "36.0.0",
      javaVersion: 17,
    });
  });

  it("wires all 4 workspace packages and style guide tokens", () => {
    expect(COLORS.canvas).toBe("#FAF8F3");
    expect(COLORS.primary).toBe("#07594F");
    expect(COLORS.focus).toBe("#214EAF");
    expect(TOUCH_TARGET.minWidth).toBe(48);
    expect(TOUCH_TARGET.minHeight).toBe(48);
    expect(TYPOGRAPHY.body.fontSize).toBe(16);

    expect(labelMapSchema.parse(["APPLE", "WATER"])).toEqual(["APPLE", "WATER"]);
    expect(typeof modelManifestSchema.parse).toBe("function");
    expect(typeof preprocessLandmarks).toBe("function");
    expect(permissionForRole("reviewer", "publish")).toBe(true);
    expect(
      mergeProgress(
        null,
        { locked_revision: 1, current_position: 1, status: "in_progress" },
        3,
      ),
    ).toEqual({ locked_revision: 1, current_position: 1, status: "in_progress" });
  });

  it("force-refreshes token once on 401 and stops when still unauthorized", async () => {
    let token = "expired-mobile-token";
    const refreshToken = vi.fn(async () => {
      token = "fresh-mobile-token";
      return token;
    });
    const onSessionExpired = vi.fn();

    server.use(
      http.get(`${MOCK_BASE_URL}/me`, ({ request }) => {
        if (request.headers.get("Authorization") === "Bearer expired-mobile-token") {
          return HttpResponse.json(
            {
              error: {
                code: "UNAUTHENTICATED",
                message: "Expired",
                request_id: "mob-401-1",
              },
            },
            { status: 401 },
          );
        }
        return HttpResponse.json({
          id: "1d51725d-915a-4b1f-9449-28151a680b01",
          display_name: "Mobile Learner",
          role: "learner",
          permissions: [],
          settings: { locale: "vi" },
        });
      }),
    );

    const client = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => token,
      refreshToken,
      onSessionExpired,
      sleep: async () => {},
    });

    const profile = await client.me();
    expect(profile.display_name).toBe("Mobile Learner");
    expect(refreshToken).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).not.toHaveBeenCalled();

    server.use(
      http.get(`${MOCK_BASE_URL}/me`, () =>
        HttpResponse.json(
          {
            error: {
              code: "UNAUTHENTICATED",
              message: "Revoked",
              request_id: "mob-401-2",
            },
          },
          { status: 401 },
        ),
      ),
    );
    const refreshFail = vi.fn(async () => "still-bad");
    const failingClient = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "bad-token",
      refreshToken: refreshFail,
      onSessionExpired,
      sleep: async () => {},
    });

    await expect(failingClient.me()).rejects.toMatchObject({ status: 401 });
    expect(refreshFail).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });
});
