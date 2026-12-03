/**
 * Generates a clean, valid, machine-readable PDF 1.4 buffer with standard XRef offsets
 * so pdf-parse extracts text reliably in tests and demo fixtures.
 */
export async function createPdfBuffer(lines = []) {
  const safeLines = lines.map((l) =>
    String(l).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  );

  const textOps = ['BT', '/F1 12 Tf', '50 750 Td', '16 TL'];
  safeLines.forEach((line, idx) => {
    if (idx === 0) {
      textOps.push(`(${line}) Tj`);
    } else {
      textOps.push(`T* (${line}) Tj`);
    }
  });
  textOps.push('ET');
  const streamContent = textOps.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

export function buildValidVendorPayload(overrides = {}) {
  return {
    companyName: 'ABC Technologies Pvt Ltd',
    companyEmail: 'compliance@abctech.demo',
    contactPerson: 'Ananya Verma',
    phoneNumber: '+91 9876543210',
    country: 'IN',
    companyRegistrationNumber: 'DEMO-REG-1001',
    taxRegistrationNumber: 'DEMO-TAX-12345',
    bankDetails: {
      accountHolderName: 'ABC Technologies Pvt Ltd',
      bankName: 'HDFC Corporate Bank',
      accountNumber: '98765432101234',
      ifscOrSwift: 'HDFC0001234',
    },
    ...overrides,
  };
}
