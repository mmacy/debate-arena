// Shared by the download link and the server so both use the name shown in the UI.
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export function suggestedName(topic) {
  const words = topic.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) || [];
  // Keep whole words when shortening a resolution. Leave space for a timestamp
  // and a collision suffix even for names with multibyte characters.
  const encoder = new TextEncoder();
  let slug = "";
  for (const word of words) {
    const next = slug ? slug + "-" + word : word;
    if (next.length > 80 || encoder.encode(next).length > 200) {
      if (!slug) slug = Array.from(word).slice(0, 50).join("");
      break;
    }
    slug = next;
  }
  return reserved.test(slug) ? "debate-" + slug : slug || "debate";
}

export function transcriptName(input) {
  const stem = String(input).trim().replace(/(?:\.md)+$/i, "").trim();
  if (!stem) throw new Error("Enter a file name.");
  if (/^[.]|[.]$|[<>:"/\\|?*\x00-\x1f]/.test(stem)) {
    throw new Error("Remove path separators, special characters and any dots at the start or end.");
  }
  if (reserved.test(stem)) {
    throw new Error("This file name is reserved. Choose another name.");
  }
  if (new TextEncoder().encode(stem).length > 230) {
    throw new Error("This file name is too long. Shorten it and try again.");
  }
  return stem + ".md";
}
