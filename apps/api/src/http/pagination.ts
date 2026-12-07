import { z } from "zod";
import { ApiError } from "./api-error.js";

export const uuid = z.uuid().transform(value => value.toLowerCase());
export const revision = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.int().max(2_147_483_647));
export const pageQuery = z.strictObject({
  limit: z.string().regex(/^(?:[1-9]|[1-4]\d|50)$/).transform(Number).default(20),
  cursor: z.string().max(256).optional(),
});

export function readCursor<T>(value: string | undefined, namespace: string, schema: z.ZodType<T>): T | undefined {
  if (value === undefined) return undefined;
  try {
    if (!/^[\w-]+$/.test(value)) throw new Error("Invalid cursor");
    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value) throw new Error("Invalid cursor");
    return z.tuple([z.literal(namespace), schema]).parse(JSON.parse(decoded.toString("utf8")))[1];
  } catch {
    throw new ApiError(400, "INVALID_PAGE", "The cursor is invalid");
  }
}

export function pageOf<Row, Item>(
  rows: readonly Row[], limit: number, namespace: string, toItem: (row: Row) => Item, key: (row: Row) => unknown,
) {
  const last = rows[limit - 1];
  return {
    items: rows.slice(0, limit).map(toItem),
    next_cursor: rows.length > limit && last !== undefined
      ? Buffer.from(JSON.stringify([namespace, key(last)])).toString("base64url")
      : null,
  };
}
