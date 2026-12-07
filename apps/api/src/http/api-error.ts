import { HttpException } from "@nestjs/common";

export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    readonly publicMessage: string,
    readonly details?: object,
  ) {
    super(publicMessage, status);
  }
}
