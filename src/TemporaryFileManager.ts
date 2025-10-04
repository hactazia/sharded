import { existsSync, mkdirSync, watch, FSWatcher, unlinkSync, readdirSync, statSync, WatchEventType, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cwd } from "node:process";
import File from "@/File";
import { createHash } from "node:crypto";

export class TemporaryFile {
    public hash: string;
    public lastAccess: Date;
    constructor(hash: string) {
        this.hash = hash;
        this.lastAccess = new Date();
    }

    get path(): string {
        return join(TemporaryFileManager.tmpDir, this.hash);
    }

    get size(): number {
        if (!existsSync(this.path)) return 0;
        return statSync(this.path).size;
    }

    write(data: Buffer) {
        writeFileSync(this.path, data);
        this.touch();
    }

    touch() {
        this.lastAccess = new Date();
    }

    remove() {
        if (existsSync(this.path))
            unlinkSync(this.path);
    }
}

export default class TemporaryFileManager {
    public static expiration: number = 5 * 60 * 1000;
    public static Map: Map<string, TemporaryFile> = new Map();
    private static watcher?: FSWatcher;
    private static cleanupInterval?: NodeJS.Timeout;

    static get tmpDir(): string {
        var path = join(cwd(), 'tmp');
        if (!existsSync(path))
            mkdirSync(path, { recursive: true });
        return path;
    }

    static getFile(hash: string): TemporaryFile | null {
        return this.Map.get(hash) || null;
    }

    private static setupWatcher() {
        const tmpDir = TemporaryFileManager.tmpDir;
        this.watcher = watch(tmpDir, this.watchEvent.bind(this));
        this.syncExistingFiles();
    }

    private static watchEvent(eventType: WatchEventType, filename: string | null) {
        if (!filename) return;

        const filePath = join(this.tmpDir, filename);

        if (eventType !== 'rename') return;

        if (existsSync(filePath)) {
            this.processFile(filename);
        } else if (this.Map.has(filename))
            this.removeFile(filename);
    }

    private static processFile(filename: string) {
        if (this.Map.has(filename)) {
            this.Map.get(filename)?.touch();
            return;
        }

        const tempFile = new TemporaryFile(filename);
        this.Map.set(filename, tempFile);
        console.log(`Temporary file added: ${filename}`);
        tempFile.touch();
    }

    private static removeFile(filename: string) {
        this.Map.get(filename)?.remove();
        this.Map.delete(filename);
        console.log(`Temporary file removed: ${filename}`);
    }

    private static syncExistingFiles() {
        const tmpDir = TemporaryFileManager.tmpDir;

        try {
            const files = readdirSync(tmpDir);
            for (const filename of files)
                if (statSync(join(tmpDir, filename)).isFile() && !this.Map.has(filename))
                    this.processFile(filename);
        } catch (error) {
            console.error('Error syncing existing files:', error);
        }
    }

    private static cleanup() {
        const now = new Date();
        const expiredFiles: string[] = [];

        for (const [filename, tempFile] of this.Map.entries()) {
            const timeDiff = now.getTime() - tempFile.lastAccess.getTime();
            if (timeDiff > TemporaryFileManager.expiration)
                expiredFiles.push(filename);
        }

        for (const filename of expiredFiles)
            this.removeFile(filename);
    }

    static async start() {
        console.log('Starting TemporaryFileManager...');
        console.log(`Temporary files directory: ${TemporaryFileManager.tmpDir}`);

        this.setupWatcher();

        this.cleanupInterval = setInterval(this.cleanup.bind(this), 60 * 1000);
        this.cleanup();

        console.log('TemporaryFileManager started successfully');
    }

    static save(hash: string, fileBuffer: Buffer<ArrayBufferLike>) {
        const tempFile = new TemporaryFile(hash);
        tempFile.write(fileBuffer);
        this.Map.set(hash, tempFile);
    }

    static async stop() {
        console.log('Stopping TemporaryFileManager...');

        if (this.watcher) {
            this.watcher.close();
            this.watcher = undefined;
        }

        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
            this.cleanupInterval = undefined;
        }

        console.log('TemporaryFileManager stopped successfully');
    }
}