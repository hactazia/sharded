import { Router, Request, Response } from "express";
import ApiError from "./ApiError";
import HealthRoute from "./health";
import ShardRoutes from "./shards";
import Schemas from "@/Schemas";
import Ajv from "ajv";
import WebServer from "@/WebServer";
import { Shard } from "@/Shard";
import FileRoutes from "./files";
import Express from "express";

export default function ApiRoutes() {
    var router = Router();
    router.use("/health", HealthRoute());
    router.use("/shards", ShardRoutes());
    router.use("/files", FileRoutes());
    router.use("*", fallback);
    return router;
}

export function send<T>(data: T | ApiError, req: Request, res: Response) {
    if (data instanceof ApiError) {
        console.warn(`API Error: ${data.code} - ${data.message}`);
        res.status(data.status).json({
            data: null,
            error: data,
            request: req.originalUrl,
            time: Date.now()
        });
        return;
    }

    res.status(200).json({
        data: data,
        error: null,
        request: req.originalUrl,
        time: Date.now()
    });
}

export function validate(schema: string) {
    return [
        Express.json(),
        async function (req: Request, res: Response, next: Function) {
            const s = await Schemas.load(schema);
            if (!s) return send(new ApiError("internal_error", 500, "Schema not found"), req, res);
            const ajv = new Ajv();
            const validate = ajv.compile(s);
            const valid = validate(req.body);
            if (!valid) return send(new ApiError(
                "invalid_request", 400,
                validate.errors?.map(e => e.message).join(", ") || "Invalid request"
            ), req, res);
            next();
        }
    ]
}

export async function authenticate(req: any, res: Response, next: Function) {
    var fingerprint = WebServer.requestFingerprint(req);
    if (!fingerprint)
        return send(new ApiError("unauthorized", 401, "No fingerprint provided"), req, res);
    var user = await Shard.fromFingerprint(fingerprint);
    if (!user)
        return send(new ApiError("unauthorized", 401, "User not found"), req, res);
    req.data = {
        ...(req.data || {}),
        user
    };
    next();
}

function fallback(req: Request, res: Response) {
    return send(new ApiError("not_found", 404, "Endpoint not found"), req, res);
}