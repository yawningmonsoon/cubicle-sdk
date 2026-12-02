// A key in an answer (join, rotate, coord register) is handed to the transport and kept off the answer's enumerable fields, so
// logging or serialising the answer never prints it; the caller who persists it reads it by name.
export function hideKeys(body, fields) {
  const out = { ...body };
  for (const f of fields) if (f in out) { const v = out[f]; delete out[f]; Object.defineProperty(out, f, { value: v, enumerable: false }); }
  return out;
}
