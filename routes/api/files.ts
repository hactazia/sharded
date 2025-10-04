import { Router, Response, Request } from "express";
import { authenticate, send, validate } from ".";
import ApiError from "./ApiError";
import { AuthData } from "./shards";
import UploadingFileManager, { UploadingFile } from "@/UploadingFileManager";
import File, { Status } from "@/File";
import { Shard } from "@/Shard";
import Express from "express";

export default function FileRoutes() {
    var router = Router();
    // router.get("/", searchFilesHandler);

    router.post("/@me/:name/file", authenticate, uploadOwnFileHandler as any);
    router.get("/@me/:name/file", authenticate, downloadOwnFileHandler as any);

    router.get("/@me/:name", authenticate, getOwnFileHandler as any);
    router.delete("/@me/:name", authenticate, deleteOwnFileHandler as any);
    
    router.put("/@me", authenticate, validate("files/update"), updateOwnFileHandler as any);
    // router.get("/@me", authenticate, searchOwnFilesHandler as any);

    router.use("/:fingerprint/:name/file", validate("files/download"));
    router.get("/:fingerprint/:name/file", downloadFileHandler);

    router.get("/:fingerprint/:name", getFileHandler);

    // router.get('/:fingerprint', searchFilesHandler);


    return router;
}

export interface ApiFile {
    shard: string;
    name: string;
    hash: string;
    metadata: Record<string, string>;
    created_at: number;
    status: Status;
    uploaded?: number;
}

export interface ApiUpdateFile {
    name: string;
    metadata?: Record<string, string>;
    hash: string;
    size: number;
}

async function getFileHandler(req: Request<{ fingerprint: string; name: string }>, res: Response) {
    const { fingerprint, name } = req.params;
    return getFileHandlerInternal(fingerprint, name, req, res);
}

async function getFileHandlerInternal(fingerprint: string, name: string, req: Request, res: Response) {
    const file = await File.fromFingerprint(fingerprint, name);
    if (!file)
        return send(new ApiError("not_found", 404, "File not found"), req, res);

    return send<ApiFile>({
        shard: file.shard_id,
        name: file.name,
        hash: file.hash,
        metadata: strToJson(file.metadata),
        created_at: file.created_at.getTime(),
        status: file.status,
        uploaded: file.uploadingFile?.progress
    }, req, res);
}

export function strToJson(str: string | null): Record<string, string> {
    if (!str) return {};
    try {
        const obj = JSON.parse(str);
        if (typeof obj === 'object' && obj !== null)
            for (const key in obj)
                if (typeof obj[key] !== 'string' || obj[key].length > 255)
                    delete obj[key];
        return obj;
    } catch {
        return {};
    }
}

async function getOwnFileHandler(req: Request<{ name: string }> & AuthData, res: Response) {
    const { name } = req.params;
    const user = req.data.user;
    return getFileHandlerInternal(user.fingerprint, name, req, res);
}

async function deleteOwnFileHandler(req: Request<{ name: string }> & AuthData, res: Response) {
    const { name } = req.params;
    const user = req.data.user;
    const file = await File.fromFingerprint(user.fingerprint, name);
    if (!file)
        return send(new ApiError("not_found", 404, "File not found"), req, res);
    await file.delete();
    return send({ success: true }, req, res);
}

async function updateOwnFileHandler(req: Request & AuthData, res: Response) {
    const body = req.body as ApiUpdateFile;

    const user = req.data.user;
    let file = await File.fromFingerprint(user.fingerprint, body.name);

    if (file) {
        if (file.hash !== body.hash)
            file.clear();
        file = await file.save({
            metadata: body.metadata ? JSON.stringify(body.metadata) : null,
            hash: body.hash,
            size: body.size
        });
    } else {
        file = await File.create({
            name: body.name,
            metadata: body.metadata ? JSON.stringify(body.metadata) : null,
            hash: body.hash,
            shard_id: user.fingerprint,
            size: body.size
        });
    }

    return send<ApiFile>({
        shard: file.shard_id,
        name: file.name,
        metadata: strToJson(file.metadata),
        hash: file.hash,
        created_at: file.created_at.getTime(),
        status: file.status,
        uploaded: file.uploadingFile?.progress
    }, req, res);
}

async function uploadOwnFileHandler(req: Request<{ name: string }> & AuthData, res: Response) {
    if (!req.is('application/octet-stream'))
        return send(new ApiError("invalid_request", 400, "Invalid content type, expected application/octet-stream"), req, res);

    const { name } = req.params;
    const user = req.data.user;

    let file = await File.fromFingerprint(user.fingerprint, name);
    if (!file)
        return send(new ApiError("not_found", 404, "File not found"), req, res);

    if (![Status.NONE, Status.NOT_AVAILABLE].includes(file.status))
        return send(new ApiError("conflict", 409, "File upload already in progress"), req, res);

    let size = req.headers['content-length'] ? parseInt(req.headers['content-length'], 10) : null;
    let hash = req.headers['x-file-hash'] ? String(req.headers['x-file-hash']) : null;
    if (size === null || isNaN(size) || size < 0)
        return send(new ApiError("invalid_request", 400, "Invalid content length"), req, res);
    if (!hash || !/^[a-f0-9]{64}$/.test(hash))
        return send(new ApiError("invalid_request", 400, "Invalid or missing file hash"), req, res);

    let upload = new UploadingFile(size, hash);
    UploadingFileManager.addFile(upload);

    req.on('data', (chunk) => {
        if (upload.cancelled) return;
        upload.appendChunk(chunk);
    });

    req.on('end', async () => {
        if (upload.cancelled) return;
        let result = await upload.process();
        UploadingFileManager.removeFile(upload.hash);
        console.log("Upload result:", result);
        if (result) {
            upload.cancel();
            return send(new ApiError("invalid_request", 400, result.message), req, res);
        }
        return send({ success: true }, req, res);
    });

    req.on('error', (err) => {
        console.error("Error receiving file:", err);
        upload.cancel();
        UploadingFileManager.removeFile(upload.hash);
        return send(new ApiError("internal_error", 500, err.message), req, res);
    });

    return;
}

async function downloadFileHandler(req: Request<{ fingerprint: string; name: string }>, res: Response) {
    const { fingerprint, name } = req.params;
    return downloadFileHandlerInternal(fingerprint, name, req, res);
}

async function downloadOwnFileHandler(req: Request<{ name: string }> & AuthData, res: Response) {
    const { name } = req.params;
    const user = req.data.user;
    return downloadFileHandlerInternal(user.fingerprint, name, req, res);
}

async function downloadFileHandlerInternal(fingerprint: string, name: string, req: Request, res: Response) {

    const file = await File.fromFingerprint(fingerprint, name);
    if (!file)
        return send(new ApiError("not_found", 404, "File not found"), req, res);

    if (file.status === Status.NOT_AVAILABLE)
        return send(new ApiError("not_available", 404, "File not available"), req, res);

    if (file.status === Status.AVAILABLE) {
        let tmp = file.tmpFile?.path;
        if (!tmp)
            return send(new ApiError("internal_error", 500, "Temporary file not found"), req, res);
        return res.status(200).header({
            'Content-Type': 'application/octet-stream',
            'Content-Length': file.size,
            'X-File-Hash': file.hash,
            'Content-Disposition': `attachment; filename="${file.name}"`
        }).sendFile(tmp);
    }

    if (file.status === Status.UPLOADING) {
        res.header({
            'Retry-After': '5',
            'X-Progress': (file.uploadingFile?.progress || 0).toString()
        });

        return send(new ApiError("preparing", 409, `File is still uploading: ${(file.uploadingFile?.progress || 0) * 100}%`), req, res);
    }

    let shard = await Shard.fromFingerprint(file.shard_id);
    if (!shard)
        return send(new ApiError("not_found", 404, "Shard not found"), req, res);

    let request = shard.requestFileUpload(file.hash);
    if (!request)
        return send(new ApiError("internal_error", 500, "Failed to request file upload from shard"), req, res);

    res.header({
        'Retry-After': '5',
        'X-Progress': (file.uploadingFile?.progress || 0).toString()
    });

    return send(new ApiError("preparing", 409, "File is being prepared, please retry in a few seconds"), req, res);
}