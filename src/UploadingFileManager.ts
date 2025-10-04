import { createHash } from "node:crypto";
import TemporaryFileManager from "./TemporaryFileManager";

export class UploadingFile {
    size: number;
    hash: string;
    bytes: Buffer[];
    cancelled: boolean = false;

    constructor(size: number, hash: string) {
        if (size <= 0) throw new Error("File size must be greater than zero.");
        this.size = size;
        this.hash = hash;
        this.bytes = [];
    }

    get uploadedSize(): number {
        return this.bytes.reduce((acc, buf) => acc + buf.length, 0);
    }

    get isComplete(): boolean {
        return this.uploadedSize >= this.size;
    }

    appendChunk(chunk: Buffer) {
        this.bytes.push(chunk);
    }

    get fileBuffer(): Buffer {
        return Buffer.concat(this.bytes);
    }

    get progress(): number {
        return Math.min(this.uploadedSize / this.size, 1);
    }

    async process(): Promise<Error | null> {
        if (!this.isComplete)
            return new Error("File upload is not complete.");
        if (this.uploadedSize !== this.size)
            return new Error("Uploaded file size does not match expected size.");
        let computedHash = createHash('sha256').update(this.fileBuffer).digest('hex');
        if (computedHash !== this.hash)
            return new Error("File hash does not match.");

        // Save intro TemporaryFileManager
        TemporaryFileManager.save(this.hash, this.fileBuffer);

        return null;
    }

    cancel() {
        this.cancelled = true;
        this.bytes = [];
    }
}

export default class UploadingFileManager {
    private static Map: Map<string, UploadingFile> = new Map();

    static addFile(file: UploadingFile) {
        this.Map.set(file.hash, file);
    }

    static removeFile(hash: string) {
        this.Map.delete(hash);
    }

    static getFile(hash: string): UploadingFile | null {
        return this.Map.get(hash) || null;
    }
}