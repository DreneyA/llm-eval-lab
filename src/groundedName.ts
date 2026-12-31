// Pieces of text between spaces and common separators: "Priya Holmqvist|priya@example.com" is
// three of them. Checked one by one, because a single pattern for an address anywhere in the
// text takes quadratic time on a long line without spaces.
const PIECES = /[^\s|,;<>()[\]]+/gu;
const WORDS = /[\p{L}\p{M}]+/gu;
// linkedin.com/in/..., or a bare domain with a common ending. Not every "a.b": "P.Holmqvist" is a name.
const DOMAIN = /^[^/]+\.[a-z]{2,}\/|\.(?:com|net|org|info|io|dev|me|app)\W*$/iu;
// These scripts are written without spaces between words.
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

const isAddress = (piece: string) =>
  piece.includes("@") || piece.includes("://") || /^www\./iu.test(piece) || DOMAIN.test(piece);
const wordsOf = (text: string) => text.match(WORDS) ?? [];
const normalize = (text: string) => text.normalize("NFKC").toLowerCase();

/**
 * A name guessed from an email address is not a fact from the resume. Every word of the name
 * must also be in the text outside of addresses, otherwise the name is unknown.
 */
export function groundedName(name: string | null, resumeText: string): string | null {
  if (name === null) return null;
  const words = wordsOf(normalize(name));
  if (words.length === 0) return null;

  const text = normalize(resumeText).replace(PIECES, (piece) => (isAddress(piece) ? " " : piece));
  const inText = new Set(wordsOf(text));
  // Without spaces a word is also found in "P R I Y A" and "PriyaHolmqvist". Only for longer
  // words: "Al" is a part of "Specialist".
  const squashed = text.replace(/\s+/gu, "");
  const found = (word: string) =>
    inText.has(word) || ((word.length >= 4 || NO_SPACES.test(word)) && squashed.includes(word));

  // An initial does not decide: the resume may say "John Smith" and the model "J. Smith".
  const long = words.filter((word) => word.length > 1);
  return (long.length > 0 ? long : words).every(found) ? name : null;
}
