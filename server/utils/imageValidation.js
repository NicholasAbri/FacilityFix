const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1"]);

function hasHeifSignature(buffer) {
  // HEIF files use the ISO Base Media File Format file-type box. Confirm the
  // box header and a known HEIF major/compatible brand instead of trusting MIME.
  if (
    buffer.length < 16 ||
    buffer.toString("ascii", 4, 8) !== "ftyp"
  ) {
    return false;
  }

  const boxSize = buffer.readUInt32BE(0);
  if (boxSize < 16 || boxSize > buffer.length) return false;

  for (let offset = 8; offset + 4 <= boxSize; offset += 4) {
    if (offset === 12) continue; // Minor version is not a brand.
    const brand = buffer.toString("ascii", offset, offset + 4);
    if (HEIF_BRANDS.has(brand)) return true;
  }

  return false;
}

function isAllowedImageBuffer(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer)) return false;

  if (mimeType === "image/jpeg") {
    return (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
  }

  if (mimeType === "image/png") {
    return (
      buffer.length >= PNG_SIGNATURE.length &&
      buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
    );
  }

  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    );
  }

  if (mimeType === "image/heic" || mimeType === "image/heif") {
    return hasHeifSignature(buffer);
  }

  return false;
}

module.exports = { isAllowedImageBuffer };
