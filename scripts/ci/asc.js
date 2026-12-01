#!/usr/bin/env node
// Chamadas mínimas à API do App Store Connect usadas pela CI do iOS (sem dependências).
// Precisa de ASC_KEY_ID, ASC_ISSUER_ID e ASC_KEY_PATH (arquivo .p8) no ambiente.
//
//   node scripts/ci/asc.js create-cert <csr.pem> <saida.cer>   → imprime o ID do certificado
//   node scripts/ci/asc.js revoke-cert <id>
'use strict';

const crypto = require('crypto');
const fs = require('fs');

const API = 'https://api.appstoreconnect.apple.com/v1';

function token() {
  const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH } = process.env;
  if (!ASC_KEY_ID || !ASC_ISSUER_ID || !ASC_KEY_PATH) {
    throw new Error('Faltam ASC_KEY_ID, ASC_ISSUER_ID ou ASC_KEY_PATH');
  }
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' })}.${b64({
    iss: ASC_ISSUER_ID,
    iat: now,
    exp: now + 15 * 60,
    aud: 'appstoreconnect-v1',
  })}`;
  const sig = crypto.sign('sha256', Buffer.from(data), {
    key: fs.readFileSync(ASC_KEY_PATH, 'utf8'),
    dsaEncoding: 'ieee-p1363',
  });
  return `${data}.${sig.toString('base64url')}`;
}

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 1500)}`);
  return text ? JSON.parse(text) : null;
}

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'create-cert') {
    const csr = fs
      .readFileSync(a, 'utf8')
      .replace(/-----[^-]+-----/g, '')
      .replace(/\s+/g, '');
    const out = await call('POST', '/certificates', {
      data: { type: 'certificates', attributes: { certificateType: 'DEVELOPMENT', csrContent: csr } },
    });
    fs.writeFileSync(b, Buffer.from(out.data.attributes.certificateContent, 'base64'));
    process.stdout.write(out.data.id);
  } else if (cmd === 'revoke-cert') {
    await call('DELETE', `/certificates/${a}`);
    console.log(`Certificado ${a} revogado`);
  } else {
    throw new Error(`Comando desconhecido: ${cmd}`);
  }
}

main().catch((e) => {
  console.error(`::error::${e.message}`);
  process.exit(1);
});
