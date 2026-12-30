// Reads a web reply as text, but never an endless one.
module.exports = async (r, most = 8 << 20) => {
  let text = '', size = 0; const words = new TextDecoder();
  for await (const part of r.body || []) { if ((size += part.length) > most) throw new Error('The answer was far too big'); text += words.decode(part, { stream: true }); }
  return text + words.decode();
};
