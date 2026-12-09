import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import type { SignBridgeMobileClient } from "@/lib/api/client";

type ConsentRecord = z.infer<typeof contracts.consent>;
type SignDetail = z.infer<typeof contracts.signDetail>;

export interface MobileReverseCandidate {
  sign: SignDetail;
  score: number;
}

export type ReverseEligibilityResult =
  | { status: "offline"; message: string }
  | { status: "needs_consent"; termsVersion: string }
  | { status: "ready" };

export type GrantConsentResult =
  | { ok: true }
  | { ok: false; termsChangedTo?: string; message: string };

export type ReverseSearchOutcome =
  | {
      status: "matched";
      requestId: string;
      candidates: MobileReverseCandidate[];
      savedIds: string[];
    }
  | { status: "insufficient_signal"; reason: string }
  | { status: "needs_consent"; message: string }
  | { status: "offline"; message: string }
  | { status: "error"; message: string };

export type SubmitFeedbackResult =
  | { ok: true; alreadySubmitted: false }
  | { ok: false; alreadySubmitted: boolean; message: string };

function isConsentActive(record: ConsentRecord | undefined): boolean {
  if (!record?.granted) return false;
  if (!record.expires_at) return true;
  const expiresMs = Date.parse(record.expires_at);
  return Number.isNaN(expiresMs) || expiresMs > Date.now();
}

export async function checkReverseSearchEligibility(params: {
  isOnline: boolean;
  client: SignBridgeMobileClient;
}): Promise<ReverseEligibilityResult> {
  if (!params.isOnline) {
    return {
      status: "offline",
      message:
        "Tra ngược ký hiệu bằng camera cần kết nối mạng. Bạn vẫn có thể tra từ điển ngoại tuyến.",
    };
  }

  const consents = await params.client.consents();
  const reverse = consents.find(
    (c) => c.purpose === "reverse_landmarks" && c.scope_key === "account",
  );
  if (isConsentActive(reverse)) {
    return { status: "ready" };
  }
  return {
    status: "needs_consent",
    termsVersion: reverse?.terms_version || "v1",
  };
}

export async function grantReverseLandmarksConsent(params: {
  client: SignBridgeMobileClient;
  termsVersion: string;
}): Promise<GrantConsentResult> {
  try {
    await params.client.setConsent("reverse_landmarks", {
      scope_key: "account",
      granted: true,
      terms_version: params.termsVersion,
    });
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      const nextVer = err.termsVersion ?? "v2";
      return {
        ok: false,
        termsChangedTo: nextVer,
        message: `Điều khoản cập nhật lên ${nextVer}. Vui lòng xác nhận lại để bật tra ngược.`,
      };
    }
    return {
      ok: false,
      message: "Không thể lưu xác nhận quyền tra ngược. Vui lòng thử lại.",
    };
  }
}

export async function executeReverseSearch(params: {
  isOnline: boolean;
  client: SignBridgeMobileClient;
  landmarks: [number, number, number][][];
  modelVersion?: string;
  schemaVersion?: string;
}): Promise<ReverseSearchOutcome> {
  if (!params.isOnline) {
    return {
      status: "offline",
      message:
        "Đang ở chế độ máy bay hoặc ngoại tuyến. Tra ngược ký hiệu cần kết nối mạng.",
    };
  }

  try {
    const res = await params.client.reverseSearch({
      model_version: params.modelVersion ?? contracts.REVERSE_SEARCH_MODEL_VERSION,
      schema_version: params.schemaVersion ?? contracts.REVERSE_SEARCH_SCHEMA_VERSION,
      landmarks: params.landmarks.slice(0, 300),
    });

    if (res.status === "insufficient_signal" || res.candidates.length === 0) {
      return {
        status: "insufficient_signal",
        reason: "Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại.",
      };
    }

    const topFive = res.candidates.slice(0, 5);
    const [details, savedRes] = await Promise.all([
      Promise.all(topFive.map((c) => params.client.sign(c.sign_id))),
      params.client
        .savedSigns({ limit: 50 })
        .catch(() => ({ items: [], next_cursor: null })),
    ]);

    return {
      status: "matched",
      requestId: res.request_id,
      candidates: topFive.map((cand, idx) => ({
        sign: details[idx]!,
        score: cand.score,
      })),
      savedIds: savedRes.items.map((item) => item.id),
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      return {
        status: "needs_consent",
        message:
          "Quyền gửi tọa độ tra ngược chưa được bật hoặc đã bị thu hồi.",
      };
    }
    if (err instanceof ApiError && (err.status === 429 || err.status === 503)) {
      return {
        status: "error",
        message:
          err.status === 429
            ? "Bạn đang tra ngược quá nhanh. Vui lòng chờ một lát rồi thử lại."
            : "Dịch vụ tra ngược tạm thời bận. Vui lòng thử lại sau.",
      };
    }
    return {
      status: "error",
      message:
        "Không thể gửi yêu cầu tra ngược do lỗi mạng hoặc máy chủ. Vui lòng thử lại.",
    };
  }
}

export async function submitReverseFeedbackOnce(params: {
  client: SignBridgeMobileClient;
  requestId: string;
  selectedSignId: string | null;
  submittedRequestIds: Set<string>;
}): Promise<SubmitFeedbackResult> {
  if (params.submittedRequestIds.has(params.requestId)) {
    return {
      ok: false,
      alreadySubmitted: true,
      message: "Phản hồi cho lượt tra ngược này đã được gửi trước đó.",
    };
  }

  try {
    await params.client.feedback(params.requestId, params.selectedSignId);
    params.submittedRequestIds.add(params.requestId);
    return { ok: true, alreadySubmitted: false };
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      params.submittedRequestIds.add(params.requestId);
      return {
        ok: false,
        alreadySubmitted: true,
        message: "Lượt tra này đã có phản hồi trên máy chủ.",
      };
    }
    return {
      ok: false,
      alreadySubmitted: false,
      message: "Không thể gửi phản hồi lúc này. Vui lòng thử lại.",
    };
  }
}
