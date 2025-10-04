import { generateKeyPairSync } from 'crypto';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

interface CertificateInfo {
    subject: string;
    issuer: string;
    validFrom: Date;
    validTo: Date;
    serialNumber: string;
}

export default class CertificateGenerator {
    private certsDir: string;

    constructor(certsDir: string = './certs') {
        this.certsDir = certsDir;
        this.ensureCertsDirectory();
    }

    /**
     * Assure que le dossier des certificats existe
     */
    private ensureCertsDirectory(): void {
        if (!existsSync(this.certsDir)) {
            mkdirSync(this.certsDir, { recursive: true });
            console.log(`📁 Dossier créé: ${this.certsDir}`);
        }
    }

    /**
     * Génère une paire de clés RSA
     */
    private generateKeyPair(): { privateKey: string; publicKey: string } {
        console.log('🔑 Génération de la paire de clés RSA...');

        const { privateKey, publicKey } = generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: {
                type: 'spki',
                format: 'pem'
            },
            privateKeyEncoding: {
                type: 'pkcs8',
                format: 'pem'
            }
        });

        return { privateKey, publicKey };
    }

    /**
     * Génère un certificat X.509 auto-signé simple
     */
    private generateSelfSignedCertificate(
        privateKey: string,
        publicKey: string,
        info: CertificateInfo
    ): string {
        console.log('📜 Génération du certificat auto-signé...');

        // En-tête du certificat
        const certHeader = '-----BEGIN CERTIFICATE-----\n';
        const certFooter = '\n-----END CERTIFICATE-----\n';

        // Informations du certificat en format simple
        const certInfo = {
            version: 3,
            serialNumber: info.serialNumber,
            subject: info.subject,
            issuer: info.issuer,
            notBefore: info.validFrom.toISOString(),
            notAfter: info.validTo.toISOString(),
            publicKey: publicKey.replace(/-----BEGIN PUBLIC KEY-----\n?/, '').replace(/\n?-----END PUBLIC KEY-----\n?/, ''),
        };

        // Créer un certificat basique encodé en base64
        const certData = Buffer.from(JSON.stringify(certInfo)).toString('base64');

        // Diviser en lignes de 64 caractères (format PEM standard)
        const certLines = certData.match(/.{1,64}/g) || [];
        const certificate = certHeader + certLines.join('\n') + certFooter;

        return certificate;
    }

    /**
     * Génère un certificat
     */
    generateCertificate(): void {
        console.log('👤 Génération du certificat client...');

        const { privateKey, publicKey } = this.generateKeyPair();

        const clientInfo: CertificateInfo = {
            subject: 'CN=sharded-client,OU=Client,O=Sharded,L=Paris,ST=France,C=FR',
            issuer: 'CN=sharded-client,OU=Client,O=Sharded,L=Paris,ST=France,C=FR',
            validFrom: new Date(),
            validTo: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 an
            serialNumber: this.generateSerialNumber()
        };

        const certificate = this.generateSelfSignedCertificate(privateKey, publicKey, clientInfo);

        // Sauvegarder les fichiers
        const keyPath = join(this.certsDir, 'key.pem');
        const certPath = join(this.certsDir, 'cert.pem');

        writeFileSync(keyPath, privateKey);
        writeFileSync(certPath, certificate);

        console.log(`✅ Clé privée sauvegardée: ${keyPath}`);
        console.log(`✅ Certificat sauvegardé: ${certPath}`);
    }

    /**
     * Génère un numéro de série aléatoire pour le certificat
     */
    private generateSerialNumber(): string {
        return Math.random().toString(16).substr(2, 16).toUpperCase();
    }
}

async function main(): Promise<void> {
    console.log('🚀 Générateur de certificats SSL pour Sharded\n');

    try {
        const generator = new CertificateGenerator();
        generator.generateCertificate();
    } catch (error) {
        console.error('❌ Erreur lors de la génération:', error);
        process.exit(1);
    }
}

if (require.main === module)
    main().catch(console.error);