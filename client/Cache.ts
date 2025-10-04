import e from "express";
import Client from "./Client";
import { join } from "node:path";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

interface Manifest {
    version: number;
    files: ManifestFile[];
}

interface DeletedManifestFile extends ManifestFile {
    path: null;
}

interface ManifestFile {
    path: string | null;
    name: string;
    date: number;
}

interface ExistingManifestFile extends ManifestFile {
    path: string;
    metadata: Record<string, any>;
}

export default class Cache {
    private client: Client;
    private path: string;

    constructor(client: Client, path: string) {
        this.client = client;
        this.path = path;
    }

    get manifest(): Manifest {
        let path = join(this.path, "manifest.json");
        try {
            return JSON.parse(readFileSync(path, 'utf-8'));
        } catch {
            return { version: 1, files: [] };
        }
    }

    saveManifest(manifest: Manifest) {
        let path = join(this.path, "manifest.json");
        writeFileSync(path, JSON.stringify(manifest, null, 2));
    }

    async start() {
        console.log(`Cache started at ${this.path}`);
        this.client.on('upload_request', this.uploadRequestHandler.bind(this));
    }

    private async uploadRequestHandler(hash: string, callback: (accepted: boolean) => void) {
        console.log(`Upload requested for ${hash}`);
        let manifest = this.manifest;
        let file = manifest.files.find(f => this.isSameFile(f, hash));
        if (file) {
            console.log(`Found existing file: ${file.name}`);
            callback(true);
            this.client.uploadFile(file.name, this.absolutePath(file));
        } else {
            console.log(`No existing file found for hash: ${hash}`);
            callback(false);
        }
    }

    static isExistingFile(file: ManifestFile): file is ExistingManifestFile {
        return file.path !== null;
    }

    static isDeletedFile(file: ManifestFile): file is DeletedManifestFile {
        return file.path === null;
    }

    isSameFile(file: ManifestFile, hash: string): file is ExistingManifestFile {
        return Cache.isExistingFile(file) && this.toHash256(file) === hash;
    }

    absolutePath(file: ExistingManifestFile): string {
        return join(this.path, file.path);
    }

    toHash256(file: ExistingManifestFile): string {
        return createHash('sha256').update(readFileSync(this.absolutePath(file))).digest('hex');
    }

    toSize(file: ExistingManifestFile): number {
        return statSync(this.absolutePath(file)).size;
    }

    async updateFile(file: ExistingManifestFile) {
        return await this.client.updateFile({
            name: file.name,
            metadata: file.metadata,
            hash: this.toHash256(file),
            size: this.toSize(file)
        });
    }

    async deleteFile(file: DeletedManifestFile) {
        return await this.client.deleteFile(file.name);
    }

    async stop() {
        console.log(`Cache stopped`);
        this.client.off('upload_request', this.uploadRequestHandler.bind(this));
    }

    async updateHistory(after: Date) {
        console.log(`Updating history after ${after.toISOString()}`);
        let manifest = this.manifest;

        let files = manifest.files
            .filter(f => f.date > after.getTime())
            .sort((a, b) => b.date - a.date);

        for (let file of files) {
            if (Cache.isExistingFile(file)) {
                if (!await this.updateFile(file))
                    throw new Error(`Failed to update file ${file.name}`);
                console.log(`Added: ${file.name} (at ${new Date(file.date).toISOString()})`);
            } else if (Cache.isDeletedFile(file)) {
                if (!await this.deleteFile(file))
                    throw new Error(`Failed to delete file ${file.name}`);
                console.log(`Deleted: ${file.name} (at ${new Date(file.date).toISOString()})`);
            }
        }

        await this.client.lastSync(new Date(files.reduce((max, f) => Math.max(max, f.date), after.getTime())));
    }
}