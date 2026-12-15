import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

const S3_ENDPOINT = (process.env.AWS_ENDPOINT_URL_S3 || '').replace(/\/$/, '');
const S3_REGION = process.env.AWS_REGION || 'us-east-1';
const S3_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID || '';
const S3_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY || '';
export const STORAGE_BUCKET = process.env.STORAGE_BUCKET || 'imagens';

let client: S3Client | null = null;

export function isStorageConfigured(): boolean {
  return Boolean(S3_ENDPOINT && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY);
}

function getStorageClient(): S3Client {
  if (!isStorageConfigured()) {
    throw new Error(
      'Armazenamento não configurado. Defina AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID e AWS_SECRET_ACCESS_KEY (Neon Object Storage).',
    );
  }
  if (!client) {
    client = new S3Client({
      region: S3_REGION,
      endpoint: S3_ENDPOINT,
      credentials: {
        accessKeyId: S3_ACCESS_KEY_ID,
        secretAccessKey: S3_SECRET_ACCESS_KEY,
      },
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return client;
}

export interface ObjetoEnviado {
  path: string;
  etag: string | null;
}

export async function uploadObject(path: string, body: Buffer, contentType: string): Promise<ObjetoEnviado> {
  const resposta = await getStorageClient().send(
    new PutObjectCommand({
      Bucket: STORAGE_BUCKET,
      Key: path,
      Body: body,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  );
  const etag = resposta.ETag ? resposta.ETag.replace(/"/g, '') : null;
  return { path, etag };
}

export async function removeObject(path: string): Promise<void> {
  await getStorageClient().send(new DeleteObjectCommand({ Bucket: STORAGE_BUCKET, Key: path }));
}

export function getPublicUrl(path: string): string {
  const chave = path.split('/').map(encodeURIComponent).join('/');
  return `${S3_ENDPOINT}/${STORAGE_BUCKET}/${chave}`;
}
