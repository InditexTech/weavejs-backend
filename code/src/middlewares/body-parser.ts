// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import express, { NextFunction, Request, Response, Router } from "express";
import { getLogger } from "../logger/logger.js";

// Names of the functions returned by express.json() and express.raw().
const BODY_PARSER_NAMES = new Set(["jsonParser", "rawParser"]);

type RouteLayer = {
  match: (path: string) => boolean;
  route?: {
    methods: Record<string, boolean>;
    stack: { name: string }[];
  };
};

// True when the route this request will reach declares its own body parser,
// and so its own size limit.
const hasRouteBodyParser = (router: Router, req: Request): boolean => {
  const method = req.method.toLowerCase();

  return (router.stack as unknown as RouteLayer[]).some(
    (layer) =>
      layer.route !== undefined &&
      (layer.route.methods[method] || layer.route.methods._all) &&
      layer.match(req.path) &&
      layer.route.stack.some((handler) => BODY_PARSER_NAMES.has(handler.name)),
  );
};

export function setupBodyParserMiddleware(router: Router, path: string) {
  const logger = getLogger().child({ module: "middlewares.body-parser" });

  // Setup HTTP body parser to JSON with a conservative default limit.
  // Routes that accept large payloads (images, room data) apply a route-level
  // express.json({ limit: "..." }) middleware before their handler. Those
  // routes are skipped here, otherwise this limit would reject the request
  // before the route-level one runs.
  const defaultJsonParser = express.json({ limit: "1mb" });

  router.use((req: Request, res: Response, next: NextFunction) => {
    if (hasRouteBodyParser(router, req)) {
      next();
      return;
    }

    defaultJsonParser(req, res, next);
  });

  logger.info(`Body parser configured on path: ${path}`);
}
