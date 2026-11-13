import type { RequestHandler } from "express";
import type { ZodTypeAny } from "zod";

type Source = "body" | "query" | "params";

// Validated data res.locals[source] me milta hai. Hamesha wahin se padhna, req.body se nahi.
export const validate =
  (schema: ZodTypeAny, source: Source = "body"): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      res.status(400).json({ error: "Validation failed", issues: result.error.flatten() });
      return;
    }
    res.locals[source] = result.data;
    next();
  };