import type { Request, Response, NextFunction } from "express";
import type { AuthService } from "../services/auth.js";

export interface AuthenticatedRequest extends Request {
  apiKey?: string;
}

export function createAuthMiddleware(authService: AuthService) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const apiKey = req.header("X-API-Key");

    if (!apiKey) {
      res.status(401).json({
        error: "Unauthorized",
        message: "Missing X-API-Key header",
      });
      return;
    }

    if (!authService.validateApiKey(apiKey)) {
      res.status(401).json({
        error: "Unauthorized",
        message: "Invalid API key",
      });
      return;
    }

    req.apiKey = apiKey;
    next();
  };
}
