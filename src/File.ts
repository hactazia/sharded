import { File as PrismaFile } from '@prisma/client';
import Database from '@/Database';
import TemporaryFileManager, { TemporaryFile } from './TemporaryFileManager';
import UploadingFileManager, { UploadingFile } from './UploadingFileManager';
import { Shard } from './Shard';

export interface CreateFileArgs {
    name: string;
    metadata: string | null;
    hash: string;
    shard_id: string;
    size: number;
}

export interface UpdateFileArgs {
    metadata?: string | null;
    hash?: string;
    size?: number;
}


export enum Status {
    UPLOADING = "uploading",
    AVAILABLE = "available",
    NOT_AVAILABLE = "not_available",
    NONE = "none"
}

export default class File implements PrismaFile {
    public readonly created_at: Date;
    public readonly updated_at: Date;
    public readonly name: string;
    public readonly metadata: string | null;
    public readonly hash: string;
    public readonly shard_id: string;
    public readonly size: number;

    constructor(data: PrismaFile) {
        this.created_at = data.created_at;
        this.updated_at = data.updated_at;
        this.name = data.name;
        this.metadata = data.metadata;
        this.hash = data.hash;
        this.shard_id = data.shard_id;
        this.size = data.size;
    }

    static async create(data: CreateFileArgs): Promise<File> {
        const prisma = Database.getInstance();
        let file = new File(await prisma.file.create({ data }));
        let shard = await file.findShard();
        shard = await shard.save({ last_seen_at: new Date() });
        shard.socket?.emit('upload_file', file.name);
        return file;
    }

    static async fromFingerprint(shard_id: string, name: string): Promise<File | null> {
        const prisma = Database.getInstance();
        const file = await prisma.file.findUnique({ where: { name_shard_id: { name, shard_id } } });
        return file ? new File(file) : null;
    }

    async delete() {
        const prisma = Database.getInstance();
        await prisma.file.delete({ where: { name_shard_id: this } });
        let shard = await this.findShard();
        shard = await shard.save({ last_seen_at: new Date() });
        shard.socket?.emit('delete_file', this.name);
        this.clear();
        return this;
    }

    async save(data: UpdateFileArgs): Promise<File> {
        const prisma = Database.getInstance();
        let file = new File(await prisma.file.update({
            where: { name_shard_id: this },
            data: data
        }));
        let shard = await this.findShard();
        shard = await shard.save({ last_seen_at: new Date() });
        shard.socket?.emit('upload_file', file.name);
        return file;
    }

    async findShard(): Promise<Shard> {
        let shard = await Shard.fromFingerprint(this.shard_id);
        if (!shard) throw new Error("Shard not found");
        return shard;
    }

    get tmpFile(): TemporaryFile | null {
        return TemporaryFileManager.getFile(this.hash);
    }

    get uploadingFile(): UploadingFile | null {
        return UploadingFileManager.getFile(this.hash);
    }


    get status(): Status {
        if (this.uploadingFile)
            return Status.UPLOADING;
        else if (this.tmpFile)
            return Status.AVAILABLE;
        else if (!Shard.findSocket(this.shard_id))
            return Status.NOT_AVAILABLE;
        return Status.NONE;
    }

    clear() {
        this.tmpFile?.remove();
        this.uploadingFile?.cancel();
    }
}