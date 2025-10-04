import { existsSync, readFileSync } from "node:fs";
import Certificate from "./Certificate";
import { join } from "node:path";

export default class CertFiles extends Certificate {

    constructor(cert: Buffer, key: Buffer) {
        super(cert, key);
    }

    static fromFolder(folder: string = './certs'): CertFiles {
        const certPath = join(folder, 'cert.pem');
        const keyPath = join(folder, 'key.pem');

        if (!existsSync(certPath) || !existsSync(keyPath))
            throw new Error(`Certificats non trouvés dans le dossier: ${folder}`);

        return new CertFiles(
            readFileSync(certPath),
            readFileSync(keyPath)
        );
    }
}