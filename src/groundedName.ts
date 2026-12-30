const ADDRESSES = /\S+@\S+|@\S+|https?:\/\/\S+|www\.\S+/gu;
// Without spaces, so that a name split over two lines or spelled "P R I Y A" is still found.
const squash = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");

/**
 * A name guessed from an email address is not a fact from the resume. Every word of the name
 * must also be in the text outside of addresses, otherwise the name is unknown.
 * Single letters are ignored: they are found in any text.
 */
export function groundedName(name: string | null, resumeText: string): string | null {
  if (name === null) return null;
  const text = squash(resumeText.replace(ADDRESSES, " "));
  const words = name.match(/[\p{L}\p{M}]{2,}/gu) ?? [];
  return words.every((word) => text.includes(squash(word))) ? name : null;
}
