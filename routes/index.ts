import { Router } from "express";
import ApiRoutes from "./api";

export default function RootRoutes() {
    var router = Router();
    router.use("/api", ApiRoutes());
    return router;
}