/** Common misspellings of the big email providers. Exact matches only, so real domains are never flagged. */
const TYPOS: Record<string, string> = {
  "gmai.com": "gmail.com", "gmal.com": "gmail.com", "gmial.com": "gmail.com", "gamil.com": "gmail.com", "gnail.com": "gmail.com",
  "gmail.co": "gmail.com", "gmail.con": "gmail.com", "gmail.cm": "gmail.com", "gmaill.com": "gmail.com", "gmail.in": "gmail.com",
  "yaho.com": "yahoo.com", "yahoo.con": "yahoo.com", "hotmal.com": "hotmail.com", "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com", "outlook.con": "outlook.com", "iclod.com": "icloud.com", "icloud.con": "icloud.com",
};

/** The address the user probably meant, or null if it looks fine. */
export function suggestEmail(email: string): string | null {
  const at = email.lastIndexOf("@");
  const fixed = TYPOS[email.slice(at + 1).toLowerCase()];
  return at > 0 && fixed ? `${email.slice(0, at)}@${fixed}` : null;
}
