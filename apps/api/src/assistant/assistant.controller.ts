import { Body, Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { contracts } from "@signbridge/api-sdk";
import type { z } from "zod";
import { AuthGuard } from "../auth/auth.guard.js";
import { ZodPipe } from "../http/zod.pipe.js";
import { AssistantService } from "./assistant.service.js";

@Controller("assistant")
@UseGuards(AuthGuard)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post("chat")
  @HttpCode(200)
  chat(@Body(new ZodPipe(contracts.assistantChatInput)) body: z.infer<typeof contracts.assistantChatInput>) {
    return this.assistant.chat(body.message, body.locale);
  }
}

