import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import {
  getSignInstruction,
  RICH_CATALOG_SIGNS,
  RICH_SIGN_BY_GLOSS,
} from "@/lib/api/rich-browser-catalog";

type AssistantChatResult = z.infer<typeof contracts.assistantChatResult>;
type ReferencedSign = z.infer<typeof contracts.assistantReferencedSign>;

function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\u0111/g, "d");
}

function toReferencedSign(
  s: (typeof RICH_CATALOG_SIGNS)[number],
): ReferencedSign {
  return {
    id: s.id,
    gloss: s.gloss,
    meaning_vi: s.meaning_vi,
    topic: s.topic,
  };
}

function findMatchingSigns(normalizedQuery: string): (typeof RICH_CATALOG_SIGNS)[number][] {
  const queryTokens = normalizedQuery
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const scored: Array<{ sign: (typeof RICH_CATALOG_SIGNS)[number]; score: number }> = [];

  for (const sign of RICH_CATALOG_SIGNS) {
    const glossNorm = normalizeText(sign.gloss);
    const meaningNorm = normalizeText(sign.meaning_vi);
    const topicNorm = normalizeText(sign.topic);
    const synonymsNorm = (sign.synonyms ?? []).map(normalizeText);

    let score = 0;

    if (queryTokens.includes(glossNorm)) {
      score += 100;
    } else if (glossNorm.length >= 2 && normalizedQuery.includes(glossNorm)) {
      score += 70;
    }

    if (meaningNorm.length >= 2 && normalizedQuery.includes(meaningNorm)) {
      score += 85;
    }

    for (const syn of synonymsNorm) {
      if (syn.length >= 2 && (queryTokens.includes(syn) || normalizedQuery.includes(syn))) {
        score += 75;
        break;
      }
    }

    if (topicNorm.length >= 3 && normalizedQuery.includes(topicNorm)) {
      score += 30;
    }

    if (score > 0) {
      scored.push({ sign, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || b.sign.media.length - a.sign.media.length)
    .slice(0, 5)
    .map((item) => item.sign);
}

export function answerAslQuestion(
  message: string,
  locale: "en" | "vi" = "vi",
): AssistantChatResult {
  const q = normalizeText(message.trim());
  const matches = findMatchingSigns(q);
  const requestId =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : "00000000-0000-4000-8000-000000000001";

  const isNegation =
    q.includes("phu dinh") ||
    q.includes("negation") ||
    q.includes("negative") ||
    /\bnot\b/.test(q);
  const isQuestionGrammar =
    q.includes("cau hoi") ||
    q.includes("nghi van") ||
    q.includes("question") ||
    q.includes("wh-");
  const isWordOrder =
    q.includes("ngu phap") ||
    q.includes("ghep cau") ||
    q.includes("word order") ||
    q.includes("grammar") ||
    q.includes("cau truc");
  const isFingerspell =
    q.includes("danh van") ||
    q.includes("fingerspell") ||
    q.includes("alphabet") ||
    q.includes("bang chu cai");
  const isStudioOrAi =
    q.includes("studio") ||
    q.includes("camera") ||
    q.includes("nhan dien") ||
    q.includes("onnx") ||
    q.includes("dich");

  if (matches.length > 0 && !isNegation && !isQuestionGrammar && !isWordOrder) {
    const primary = matches[0]!;
    const hasVideo = primary.media.length > 0;
    if (locale === "en") {
      const details = matches
        .slice(0, 3)
        .map(
          (s) =>
            `• ${s.gloss.toUpperCase()}: ${getSignInstruction(s.gloss, "en", s.instructions_vi)}${s.media.length > 0 ? " [Video ready]" : ""}`,
        )
        .join("\n");
      return {
        request_id: requestId,
        provider: "llm",
        reply: `Here is how to sign ${primary.gloss.toUpperCase()}:\n${details}\n\nOpen the sign card below to watch the demo or practice in Studio.`,
        referenced_signs: matches.map(toReferencedSign),
      };
    }

    const details = matches
      .slice(0, 3)
      .map(
        (s) =>
          `• ${s.gloss.toUpperCase()} (${s.meaning_vi}): ${s.instructions_vi}${s.media.length > 0 ? " (Có video mẫu)" : ""}`,
      )
      .join("\n");
    return {
      request_id: requestId,
      provider: "llm",
      reply: `Hướng dẫn ký hiệu ${primary.gloss.toUpperCase()}:\n${details}\n\n${hasVideo ? "Bạn bấm vào thẻ bên dưới để xem video mẫu tốc độ 0.5× và luyện tập." : "Bạn có thể mở thẻ bên dưới để xem mô tả chi tiết."}`,
      referenced_signs: matches.map(toReferencedSign),
    };
  }

  if (isNegation) {
    const noSign = RICH_SIGN_BY_GLOSS.get("no");
    const understandSign = RICH_SIGN_BY_GLOSS.get("understand");
    const refs = [noSign, understandSign, ...matches]
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .slice(0, 4);
    return {
      request_id: requestId,
      provider: "llm",
      reply:
        locale === "en"
          ? "In ASL, negation uses TWO synchronized cues:\n1. Non-manual marker: shake your head gently side-to-side during the negated sign or end of clause.\n2. Lexical sign: place NOT / NO after the verb or at the end (e.g., I UNDERSTAND NOT).\nYou can try this in Studio (/studio) with 'Preserve negation' checked!"
          : "Trong ASL, câu phủ định kết hợp 2 yếu tố:\n1. Biểu cảm (NMM): lắc đầu nhẹ sang hai bên trong khi ký hiệu từ phủ định hoặc cuối mệnh đề.\n2. Thứ tự từ: đặt NO / NOT ngay sau động từ hoặc ở cuối câu (ví dụ: I UNDERSTAND NOT — Tôi không hiểu).\nHãy bật tùy chọn 'Giữ phủ định' tại Studio (/studio) để thử ghép câu ngay!",
      referenced_signs: refs.map(toReferencedSign),
    };
  }

  if (isQuestionGrammar) {
    const refs = ["help", "want", "need", "home"]
      .map((g) => RICH_SIGN_BY_GLOSS.get(g))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    return {
      request_id: requestId,
      provider: "llm",
      reply:
        locale === "en"
          ? "ASL distinguishes question types via eyebrow expression:\n• Yes/No questions: Raise eyebrows UP and lean forward slightly (e.g., COFFEE YOU WANT?).\n• WH-questions (WHO, WHAT, WHERE, WHEN): Furrow eyebrows DOWN and place the WH word at the end (e.g., SCHOOL WHERE?)."
          : "ASL phân biệt câu hỏi bằng biểu cảm lông mày:\n• Câu hỏi Có/Không: Nhướng lông mày LÊN và hơi nghiêng người tới trước (ví dụ: WATER YOU WANT?).\n• Câu hỏi Có từ hỏi (Ai/Cái gì/Ở đâu/Khi nào): Cau nhẹ lông mày XUỐNG và thường đặt từ hỏi ở cuối câu.",
      referenced_signs: refs.map(toReferencedSign),
    };
  }

  if (isWordOrder) {
    const refs = ["tomorrow", "school", "friend", "home"]
      .map((g) => RICH_SIGN_BY_GLOSS.get(g))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    return {
      request_id: requestId,
      provider: "llm",
      reply:
        locale === "en"
          ? "Natural ASL grammar follows TIME + TOPIC + COMMENT (no 'is/am/are/the'):\n• Example: 'I go to school tomorrow' → TOMORROW SCHOOL I GO.\nUse Studio (/studio) to record glosses or compose natural English/Vietnamese sentences!"
          : "Ngữ pháp ASL chuẩn đi theo trật tự THỜI GIAN + CHỦ ĐỀ + BÌNH LUẬN (lược bỏ 'thì/là/mạo từ'):\n• Ví dụ: 'Ngày mai tôi đi học' → TOMORROW SCHOOL I GO.\nBạn có thể vào Studio (/studio) để ghép các từ khóa ASL thành câu tự nhiên.",
      referenced_signs: refs.map(toReferencedSign),
    };
  }

  if (isFingerspell) {
    const refs = ["a", "b", "d", "e", "f"]
      .map((g) => RICH_SIGN_BY_GLOSS.get(g))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    return {
      request_id: requestId,
      provider: "llm",
      reply:
        locale === "en"
          ? "Fingerspelling spells proper names or rare words letter-by-letter using the 26 ASL handshapes (saved as FS:NAME). Check Bài 6 & Bài 7 or watch the alphabet cards below!"
          : "Fingerspelling là cách đánh vần tên riêng hoặc từ mới theo từng chữ cái ASL (lưu dạng FS:TÊN). Xem Bài 6 & Bài 7 hoặc bấm vào bảng chữ cái bên dưới để xem video từng chữ!",
      referenced_signs: refs.map(toReferencedSign),
    };
  }

  if (isStudioOrAi) {
    const refs = ["hello", "drink", "friend", "school"]
      .map((g) => RICH_SIGN_BY_GLOSS.get(g))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    return {
      request_id: requestId,
      provider: "llm",
      reply:
        locale === "en"
          ? "Open Studio (/studio) to run our real on-device 28-class ONNX model + MediaPipe hand tracking directly on your webcam frames, or switch to Text → Sign Video to render any sentence using 51 native sign clips!"
          : "Hãy mở trang Studio (/studio) để bật mô hình AI 28 lớp (ONNX + MediaPipe) nhận diện ký hiệu trực tiếp từ webcam, hoặc chuyển sang tab Văn bản → Video để ghép câu thành chuỗi video mẫu thật!",
      referenced_signs: refs.map(toReferencedSign),
    };
  }

  const starter = ["hello", "thankyou", "please", "drink", "friend"]
    .map((g) => RICH_SIGN_BY_GLOSS.get(g))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return {
    request_id: requestId,
    provider: "llm",
    reply:
      locale === "en"
        ? "I can help with any of our 66 ASL signs & 51 real videos, ASL grammar (negation, questions, word order), or AI Studio tips.\nTry asking: \"How do I sign thankyou?\", \"How does negation work in ASL?\", or click a starter sign below:"
        : "Mình có thể hướng dẫn toàn bộ 66 ký hiệu ASL (51 video mẫu), ngữ pháp câu phủ định/nghi vấn/trật tự từ, hoặc cách dùng Studio AI.\nThử hỏi: \"Ký hiệu hello làm thế nào?\", \"Cách thể hiện phủ định trong ASL?\" hoặc bấm vào từ gợi ý bên dưới:",
    referenced_signs: starter.map(toReferencedSign),
  };
}

