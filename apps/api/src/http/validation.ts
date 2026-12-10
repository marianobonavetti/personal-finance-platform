import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

/** Parses untrusted input or answers 400 with the list of problems. */
export function parseOrBadRequest<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new HTTPException(400, {
      res: Response.json(
        {
          error: {
            code: 'invalid_request',
            message: result.error.issues
              .slice(0, 5)
              .map((issue) => `${issue.path.join('.') || '(body)'}: ${issue.message}`)
              .join('; '),
          },
        },
        { status: 400 },
      ),
    });
  }
  return result.data;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
