import EventEmitter from "node:events";
import Database from "@/Database";
import WebServer from "@/WebServer";
import TemporaryFileManager from "./TemporaryFileManager";

export default class Main extends EventEmitter {
    static instance: Main | null = null;
    public readyAt: Date | null = null;

    constructor() {
        super();
    }

    async start() {
        if (Main.instance)
            throw new Error("Main is a singleton class, use Main.instance");
        Main.instance = this;
        console.log("Main started");
        await Database.start();
        await WebServer.start();
        TemporaryFileManager.start();
        this.readyAt = new Date();
    }

    async stop() {
        console.log("Main stopped");
        TemporaryFileManager.stop();
        await WebServer.stop();
        await Database.stop();
        this.readyAt = null;
        Main.instance = null;
    }
}