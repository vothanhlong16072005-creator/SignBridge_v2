import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { normalizeSearch } from "../../prisma/search-text.js";
import { Database } from "../auth/database.js";
import { AiClient } from "../reverse-search/ai-client.js";
import { publicSign } from "../signs/published-content.js";

const STOPWORDS = new Set([
  "la", "gi", "nhu", "the", "nao", "toi", "ban", "cho", "hoi", "ve", "ky", "hieu",
  "hoc", "trong", "asl", "va", "co", "duoc", "khong", "what", "is", "how", "to", "sign",
]);

const aiAssistantReply = z.object({
  reply: z.string().min(1),
  provider: z.enum(["llm", "fallback"]),
});

@Injectable()
export class AssistantService {
  constructor(
    private readonly database: Database,
    private readonly ai: AiClient,
  ) {}

  async chat(message: string, locale: "vi" | "en") {
    const normalized = normalizeSearch(message);
    const terms = normalized
      .split(/\s+/)
      .filter(token => token.length >= 2 && !STOPWORDS.has(token))
      .slice(0, 8);

    const rows = terms.length > 0
      ? await this.database.sign.findMany({
          where: {
            ...publicSign,
            OR: terms.flatMap(term => [
              { published: { is: { normalized_search: { contains: term } } } },
              { aliases: { some: { normalized_alias: { contains: term } } } },
            ]),
          },
          orderBy: { id: "asc" },
          take: 5,
          select: {
            id: true,
            published: {
              select: {
                gloss: true,
                meaning_vi: true,
                topic: true,
                instructions_vi: true,
              },
            },
          },
        })
      : [];

    const fallbackRows = rows.length > 0
      ? rows
      : await this.database.sign.findMany({
          where: publicSign,
          orderBy: { id: "asc" },
          take: 3,
          select: {
            id: true,
            published: {
              select: {
                gloss: true,
                meaning_vi: true,
                topic: true,
                instructions_vi: true,
              },
            },
          },
        });

    const contextSigns = fallbackRows
      .filter(row => row.published !== null)
      .map(row => ({
        id: row.id,
        gloss: row.published!.gloss,
        meaning_vi: row.published!.meaning_vi,
        topic: row.published!.topic,
        instructions_vi: row.published!.instructions_vi,
      }));

    let reply: string;
    let provider: "llm" | "fallback" = "fallback";
    try {
      const raw = await this.ai.post("/internal/assistant/chat", {
        message,
        locale,
        context_signs: contextSigns,
      });
      const parsed = aiAssistantReply.parse(raw);
      reply = parsed.reply;
      provider = parsed.provider;
    } catch {
      if (contextSigns.length > 0) {
        const list = contextSigns
          .map(s => `${s.gloss.toUpperCase()} (${s.meaning_vi})`)
          .join(", ");
        reply = locale === "en"
          ? `Dictionary matches: ${list}. Tap any linked sign card below to inspect video speed and cues.`
          : `Gợi ý từ danh mục từ điển: ${list}. Hãy bấm vào thẻ ký hiệu bên dưới để xem video mẫu rõ từng động tác.`;
      } else {
        reply = locale === "en"
          ? "No published sign matched yet. Try asking with a word such as water, hello, or school."
          : "Chưa có ký hiệu khớp trực tiếp. Bạn có thể hỏi về các từ như nước, xin chào, học tập hoặc chủ đề đồ ăn.";
      }
    }

    return {
      request_id: randomUUID(),
      reply,
      provider,
      referenced_signs: contextSigns.map(({ id, gloss, meaning_vi, topic }) => ({
        id,
        gloss,
        meaning_vi,
        topic,
      })),
    };
  }
}

