import { randomUUID } from "node:crypto";
import { Catch, HttpException } from "@nestjs/common";
import type { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import { ApiError } from "./api-error.js";

const errors = new Map<number, readonly [string, string]>([
  [400, ["INVALID_REQUEST", "The request is invalid"]],
  [401, ["UNAUTHENTICATED", "A valid ID token is required"]],
  [403, ["FORBIDDEN", "Access denied"]],
  [404, ["NOT_FOUND", "The resource is unavailable"]],
  [409, ["CONFLICT", "The request conflicts with the current state"]],
  [413, ["PAYLOAD_TOO_LARGE", "The request is too large"]],
  [422, ["UNPROCESSABLE_ENTITY", "The request could not be processed"]],
  [429, ["TOO_MANY_REQUESTS", "Too many requests"]],
  [503, ["UNAVAILABLE", "The service is temporarily unavailable"]],
]);

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = randomUUID();
    const parserStatus = typeof exception === "object" && exception !== null && "status" in exception
      ? exception.status
      : undefined;
    const status = exception instanceof HttpException ? exception.getStatus()
      : parserStatus === 400 || parserStatus === 413 ? parserStatus
      : 500;
    const [code, message] = errors.get(status) ?? ["INTERNAL_ERROR", "An internal error occurred"];
    const error = exception instanceof ApiError
      ? { code: exception.code, message: exception.publicMessage, ...exception.details, request_id: requestId }
      : { code, message, request_id: requestId };
    response.setHeader("X-Request-Id", requestId);
    response.status(status).json({ error });
  }
}
