import { ImapFlow } from 'imapflow';
import { writeFileSync, mkdirSync } from 'fs';
import { join, extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import logger from '../config/logger.js';

const VALID_EXTS = new Set(['.xml', '.pdf']);
const BASE_PATH = process.env.ATTACHMENTS_PATH || '/app/facturas';

function getMonthFolder() {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export async function fetchNewEmails() {
  const results = [];
  const client = new ImapFlow({
    host: process.env.IMAP_HOST,
    port: Number(process.env.IMAP_PORT) || 993,
    secure: true,
    auth: { user: process.env.IMAP_USER, pass: process.env.IMAP_PASSWORD },
    logger: false,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock(process.env.IMAP_FOLDER_INBOX || 'INBOX');

    try {
      // Buscar mensajes no leídos
      const uids = await client.search({ seen: false });
      logger.info(`Correos no leídos: ${uids.length}`);

      for (const uid of uids) {
        const emailData = await processMessage(client, uid);
        if (emailData) {
          results.push(emailData);
          await moveMessage(client, uid, process.env.IMAP_FOLDER_PROCESSED || 'Procesados');
        } else {
          await moveMessage(client, uid, process.env.IMAP_FOLDER_ERROR || 'Errores');
        }
      }
    } finally {
      lock.release();
    }

    await client.logout();
  } catch (err) {
    logger.error(`Error IMAP: ${err.message}`);
    try { await client.logout(); } catch {}
  }

  return results;
}

async function processMessage(client, uid) {
  const attachments = [];
  const msgFolder = join(BASE_PATH, getMonthFolder(), uuidv4().slice(0, 8));

  const msg = await client.fetchOne(uid, {
    envelope: true,
    bodyStructure: true,
  });

  // Descargar partes con adjuntos
  const parts = flattenParts(msg.bodyStructure);
  let emailFrom = msg.envelope?.from?.[0]?.address || '';

  for (const part of parts) {
    const filename = part.disposition?.parameters?.filename || part.parameters?.name || '';
    const ext = extname(filename).toLowerCase();
    if (!VALID_EXTS.has(ext)) continue;

    const { content } = await client.download(uid, part.part);
    const chunks = [];
    for await (const chunk of content) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);

    mkdirSync(msgFolder, { recursive: true });
    const destPath = join(msgFolder, filename);
    writeFileSync(destPath, buffer);
    attachments.push({ filename, path: destPath, ext });
    logger.debug(`Adjunto guardado: ${destPath}`);
  }

  if (!attachments.length) {
    logger.info(`Sin adjuntos válidos en correo de: ${emailFrom}`);
    return null;
  }

  return {
    emailFrom,
    emailSubject: msg.envelope?.subject || '',
    emailDate: msg.envelope?.date,
    attachments,
  };
}

function flattenParts(structure, parts = [], partNum = '') {
  if (!structure) return parts;
  const num = partNum || '1';
  if (structure.childNodes?.length) {
    structure.childNodes.forEach((child, i) =>
      flattenParts(child, parts, partNum ? `${partNum}.${i + 1}` : `${i + 1}`)
    );
  } else if (structure.disposition?.value === 'attachment' || structure.parameters?.name) {
    parts.push({ ...structure, part: num });
  }
  return parts;
}

async function moveMessage(client, uid, folder) {
  try {
    await client.messageMove(uid, folder, { uid: true });
  } catch (e) {
    logger.warn(`No se pudo mover mensaje ${uid} a '${folder}': ${e.message}`);
  }
}
