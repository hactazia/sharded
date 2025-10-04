import { Router, Response, Request } from "express";
import { send } from ".";
import Main from "@/Main";

export default function HealthRoute() {
    var router = Router();
    router.get("/", handler);
    return router;
}

function handler(req: Request, res: Response) {
    return send<ApiHealth>({
        status: "ok",
        ready_at: Main.instance?.readyAt?.getTime() || 0,
        version: process.env.npm_package_version || "unknown"
    }, req, res);
}

export interface ApiHealth {
    status: "ok" | "maintenance" | "error";
    ready_at: number;
    version: string;
}