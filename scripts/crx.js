// ZIP'i imzalayıp CRX3 dosyasına çevirir. Biçim: "Cr24" | sürüm | başlık boyu | başlık | ZIP
// Başlık bir protobuf mesajıdır (Chromium: components/crx_file/crx3.proto).
const crypto = require("crypto");

const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const varint = (n) => {
  const out = [];
  for (; n > 127; n >>>= 7) out.push((n & 127) | 128);
  return Buffer.from([...out, n]);
};
// Protobuf'ta "uzunluk + bayt" türünde alan (wire type 2)
const field = (number, data) => Buffer.concat([varint((number << 3) | 2), varint(data.length), data]);

const publicDer = (privateKey) =>
  crypto.createPublicKey(privateKey).export({ type: "spki", format: "der" });
const idBytes = (der) => crypto.createHash("sha256").update(der).digest().subarray(0, 16);

// Eklenti kimliği açık anahtardan türer: anahtar değişirse kimlik de değişir
function extensionId(privateKey) {
  return idBytes(publicDer(privateKey))
    .toString("hex")
    .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}

function crx(zip, privateKey) {
  const der = publicDer(privateKey);
  const signedData = field(1, idBytes(der)); // SignedData.crx_id
  const signature = crypto
    .createSign("sha256")
    .update(Buffer.concat([Buffer.from("CRX3 SignedData\0"), u32(signedData.length), signedData, zip]))
    .sign(privateKey);
  const header = Buffer.concat([
    field(2, Buffer.concat([field(1, der), field(2, signature)])), // sha256_with_rsa
    field(10000, signedData), // signed_header_data
  ]);
  return Buffer.concat([Buffer.from("Cr24"), u32(3), u32(header.length), header, zip]);
}

module.exports = { crx, extensionId };
